import { Effect, EffectAttribute } from 'postprocessing'
import { CanvasTexture, LinearFilter, Uniform, Vector3, SRGBColorSpace } from 'three'
import { buildGlyphGrid, renderAtlas, COVERAGE_ROWS, DIRECTION_COLS } from './glyphAtlas.js'
import { PALETTES, MAX_PALETTE } from './palettes.js'

// ASCII post-process built for this project.
//
// - GPU fragment shader, not three's AsciiEffect, which reads every frame back
//   to the CPU and rebuilds DOM innerHTML.
// - Glyph chosen by SHAPE as well as darkness. The atlas is a grid: luminance
//   picks the row, the local image gradient picks the column. A ramp indexed by
//   brightness alone gives every cell at a given tone the same character, which
//   turns flat surfaces into wallpaper.
// - Four-tap cell averaging, because the scene is full of thin vertical poles
//   that a single centre sample drops whenever they fall between cell centres.
// - postprocessing's inputBuffer is LINEAR, so luminance is taken after an
//   approximate sRGB transfer.
// - Tone mapping order is load-bearing: exposure and gamma lift the darks
//   BEFORE contrast, which pivots on 0.5 and otherwise crushes a night scene
//   onto the two sparsest glyphs.

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uCellSize;
uniform vec3 uBackground;
uniform float uExposure;
uniform float uGamma;
uniform float uContrast;
uniform float uSaturation;
uniform float uFloor;
uniform float uEdgeStrength;
uniform float uEdgeThreshold;
uniform float uEdgeBoost;
uniform vec3 uPalette[8];
uniform int uPaletteSize;
uniform float uDither;
uniform float uHueMix;
uniform float uRampFloor;
uniform sampler2D uNormalBuffer;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uDepthEdge;
uniform float uNormalEdge;

const float ROWS = ${COVERAGE_ROWS}.0;
const float COLS = ${DIRECTION_COLS}.0;

vec3 toSRGB(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

// 4x4 ordered dither. Mixing two palette entries in a regular pattern gives a
// flat surface visible structure, which is the whole point of quantising here.
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16];
  m[0]=0.0;  m[1]=8.0;  m[2]=2.0;  m[3]=10.0;
  m[4]=12.0; m[5]=4.0;  m[6]=14.0; m[7]=6.0;
  m[8]=3.0;  m[9]=11.0; m[10]=1.0; m[11]=9.0;
  m[12]=15.0;m[13]=7.0; m[14]=13.0;m[15]=5.0;
  float v = 0.0;
  for (int k = 0; k < 16; k++) { if (k == i) v = m[k]; }
  return (v + 0.5) / 16.0 - 0.5;
}

// The palette is a tonal RAMP, not a colour lookup. Nearest-colour matching on
// an already luminance-scaled tint snapped every dark cell to the darkest entry
// and the image went black. Indexing the ramp by luminance, with an ordered
// dither between adjacent steps, is how the reference images work: flat regions
// break into a visible pattern instead of a single flat colour.
vec3 rampColour(float level, vec2 cellPos, vec3 hue) {
  if (uPaletteSize <= 0) return hue;

  // Lift the ramp so even the darkest cells pick a visible colour. The glyph
  // already encodes luminance through its density; darkening the colour as
  // well makes dark regions doubly invisible.
  float lifted = mix(uRampFloor, 1.0, level);
  float f = lifted * float(uPaletteSize - 1) + bayer4(cellPos) * uDither * 2.0;
  int idx = int(clamp(floor(f + 0.5), 0.0, float(uPaletteSize - 1)));

  vec3 ramp = uPalette[0];
  for (int i = 0; i < 8; i++) {
    if (i == idx) ramp = uPalette[i];
  }
  // Let the scene's hue through at a controllable strength, so signboards stay
  // distinguishable by colour while the ramp governs brightness structure.
  return mix(ramp, ramp * hue * 1.8, uHueMix);
}

// Linearised eye-space depth. Raw depth is non-linear and bunches almost
// everything near 1.0, so differences between distant objects vanish.
float linearDepth(vec2 uvp) {
  float d = readDepth(uvp);
  return (2.0 * uCameraNear) /
         (uCameraFar + uCameraNear - d * (uCameraFar - uCameraNear));
}

vec3 normalAt(vec2 uvp) {
  return normalize(texture2D(uNormalBuffer, uvp).rgb * 2.0 - 1.0);
}

float lumaAt(vec2 uvp) {
  return dot(toSRGB(texture2D(inputBuffer, uvp).rgb), vec3(0.2126, 0.7152, 0.0722));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec2 gridSize = resolution / vec2(uCellSize);
  vec2 cell = floor(uv * gridSize);
  vec2 cellUV = (cell + 0.5) / gridSize;
  vec2 step = 1.0 / gridSize;

  // Four taps inside the cell so thin geometry survives.
  vec2 q = vec2(uCellSize) * 0.25 / resolution;
  vec3 lin =
    texture2D(inputBuffer, cellUV + vec2(-q.x, -q.y)).rgb +
    texture2D(inputBuffer, cellUV + vec2( q.x, -q.y)).rgb +
    texture2D(inputBuffer, cellUV + vec2(-q.x,  q.y)).rgb +
    texture2D(inputBuffer, cellUV + vec2( q.x,  q.y)).rgb;
  lin *= 0.25;

  vec3 srgb = toSRGB(lin);
  float l = dot(srgb, vec3(0.2126, 0.7152, 0.0722));

  l = pow(clamp(l * uExposure, 0.0, 1.0), uGamma);
  l = clamp((l - 0.5) * uContrast + 0.5, 0.0, 1.0);

  if (l < uFloor) {
    outputColor = vec4(uBackground, inputColor.a);
    return;
  }

  // Full 3x3 Sobel sampled at CELL spacing. Sampling at cell centres is itself
  // a downsample, which supplies the low-pass that a difference-of-gaussians
  // normally provides before Sobel — a two-tap gradient on raw pixels was
  // firing on sensor-level noise and scattered diagonals across flat sky.
  float tl = lumaAt(cellUV + vec2(-step.x,  step.y));
  float tc = lumaAt(cellUV + vec2(    0.0,  step.y));
  float tr = lumaAt(cellUV + vec2( step.x,  step.y));
  float ml = lumaAt(cellUV + vec2(-step.x,     0.0));
  float mr = lumaAt(cellUV + vec2( step.x,     0.0));
  float bl = lumaAt(cellUV + vec2(-step.x, -step.y));
  float bc = lumaAt(cellUV + vec2(    0.0, -step.y));
  float br = lumaAt(cellUV + vec2( step.x, -step.y));

  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
  float lumaGradient = length(vec2(gx, gy)) * 0.25;

  // Luminance alone cannot separate two objects of similar brightness that
  // touch — adjacent pale chess pieces merge into one blob, and a crowded
  // scene loses all depth. A depth discontinuity marks an object boundary
  // regardless of colour, and a normal discontinuity marks a crease within
  // one object.
  float dC = linearDepth(cellUV);
  float depthDiff = 0.0;
  depthDiff = max(depthDiff, abs(linearDepth(cellUV + vec2(step.x, 0.0)) - dC));
  depthDiff = max(depthDiff, abs(linearDepth(cellUV - vec2(step.x, 0.0)) - dC));
  depthDiff = max(depthDiff, abs(linearDepth(cellUV + vec2(0.0, step.y)) - dC));
  depthDiff = max(depthDiff, abs(linearDepth(cellUV - vec2(0.0, step.y)) - dC));
  // Relative to the centre depth, so distant silhouettes still register.
  float depthGradient = depthDiff / max(dC, 0.0015);

  vec3 nC = normalAt(cellUV);
  float normalDiff = 0.0;
  normalDiff = max(normalDiff, 1.0 - dot(nC, normalAt(cellUV + vec2(step.x, 0.0))));
  normalDiff = max(normalDiff, 1.0 - dot(nC, normalAt(cellUV - vec2(step.x, 0.0))));
  normalDiff = max(normalDiff, 1.0 - dot(nC, normalAt(cellUV + vec2(0.0, step.y))));
  normalDiff = max(normalDiff, 1.0 - dot(nC, normalAt(cellUV - vec2(0.0, step.y))));

  float gradient = max(
    lumaGradient,
    max(depthGradient * uDepthEdge, normalDiff * uNormalEdge)
  );

  float col = 0.0;
  if (gradient * uEdgeStrength > uEdgeThreshold) {
    // Prefer the depth gradient's direction when depth is what found the
    // edge, so silhouettes get glyphs aligned to the real boundary.
    float ddx = linearDepth(cellUV + vec2(step.x, 0.0)) - linearDepth(cellUV - vec2(step.x, 0.0));
    float ddy = linearDepth(cellUV + vec2(0.0, step.y)) - linearDepth(cellUV - vec2(0.0, step.y));
    bool depthLed = depthGradient * uDepthEdge > lumaGradient;
    float angle = depthLed ? atan(-ddy, -ddx) : atan(gy, gx);
    col = 1.0 + floor(((angle + 3.14159265) / 6.28318531) * (COLS - 1.0) + 0.5);
    col = min(col, COLS - 1.0);
  }

  // Edge emphasis. A strong gradient not only picks a directional glyph, it
  // pushes the cell toward a denser one, so silhouettes and panel seams read as
  // lines instead of dissolving into their surroundings.
  float emphasised = clamp(l + gradient * uEdgeBoost, 0.0, 1.0);
  float row = floor(emphasised * (ROWS - 0.001));

  vec2 local = fract(uv * gridSize);
  vec2 atlasUV = vec2((col + local.x) / COLS, (row + 1.0 - local.y) / ROWS);
  float mask = texture2D(uAtlas, atlasUV).r;

  vec3 hue = srgb;
  float grey = dot(hue, vec3(0.2126, 0.7152, 0.0722));
  hue = mix(vec3(grey), hue, uSaturation);
  hue = normalize(max(hue, vec3(0.001))) * 1.45;

  vec3 tint;
  if (uPaletteSize > 0) {
    tint = rampColour(emphasised, cell, hue);
  } else {
    tint = hue * clamp(0.4 + l * 0.85, 0.0, 1.4);
  }
  outputColor = vec4(mix(uBackground, tint, mask), inputColor.a);
}
`

export class AsciiPass extends Effect {
  constructor({
    cellSize = 9,
    glyphPx = 48,
    // True black. A tinted background means no cell is ever actually empty, and
    // emptiness is what gives ASCII art its contrast and depth.
    background = new Vector3(0.0, 0.0, 0.0),
    exposure = 1.45,
    gamma = 1.05,
    contrast = 1.15,
    saturation = 1.45,
    floorLevel = 0.13,
    edgeStrength = 1.0,
    edgeThreshold = 0.22,
    depthEdge = 0.6,
    normalEdge = 0.9,
    edgeBoost = 0.9,
    palette = 'none',
    dither = 0.35,
    hueMix = 0.55,
    rampFloor = 0.45,
  } = {}) {
    const paletteEntries = PALETTES[palette] ?? []
    const paletteVectors = Array.from({ length: MAX_PALETTE }, (_, i) =>
      new Vector3(...(paletteEntries[i] ?? [0, 0, 0]))
    )

    const grid = buildGlyphGrid(glyphPx)
    const atlas = new CanvasTexture(renderAtlas(grid, glyphPx))
    atlas.minFilter = LinearFilter
    atlas.magFilter = LinearFilter
    atlas.colorSpace = SRGBColorSpace
    atlas.flipY = false

    super('AsciiPass', FRAGMENT, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uAtlas', new Uniform(atlas)],
        ['uCellSize', new Uniform(cellSize)],
        ['uBackground', new Uniform(background)],
        ['uExposure', new Uniform(exposure)],
        ['uGamma', new Uniform(gamma)],
        ['uContrast', new Uniform(contrast)],
        ['uSaturation', new Uniform(saturation)],
        ['uFloor', new Uniform(floorLevel)],
        ['uEdgeStrength', new Uniform(edgeStrength)],
        ['uEdgeThreshold', new Uniform(edgeThreshold)],
        ['uEdgeBoost', new Uniform(edgeBoost)],
        ['uPalette', new Uniform(paletteVectors)],
        ['uPaletteSize', new Uniform(paletteEntries.length)],
        ['uDither', new Uniform(dither)],
        ['uHueMix', new Uniform(hueMix)],
        ['uRampFloor', new Uniform(rampFloor)],
        ['uNormalBuffer', new Uniform(null)],
        ['uCameraNear', new Uniform(0.1)],
        ['uCameraFar', new Uniform(100)],
        ['uDepthEdge', new Uniform(depthEdge)],
        ['uNormalEdge', new Uniform(normalEdge)],
      ]),
    })

    this.glyphGrid = grid
  }

  get cellSize() { return this.uniforms.get('uCellSize').value }
  set cellSize(v) { this.uniforms.get('uCellSize').value = v }
  set exposure(v) { this.uniforms.get('uExposure').value = v }
  set gamma(v) { this.uniforms.get('uGamma').value = v }
  set contrast(v) { this.uniforms.get('uContrast').value = v }
  set floorLevel(v) { this.uniforms.get('uFloor').value = v }
  set edgeStrength(v) { this.uniforms.get('uEdgeStrength').value = v }
  set edgeThreshold(v) { this.uniforms.get('uEdgeThreshold').value = v }
  set edgeBoost(v) { this.uniforms.get('uEdgeBoost').value = v }
  set dither(v) { this.uniforms.get('uDither').value = v }
  set hueMix(v) { this.uniforms.get('uHueMix').value = v }
  set rampFloor(v) { this.uniforms.get('uRampFloor').value = v }
  set depthEdge(v) { this.uniforms.get('uDepthEdge').value = v }
  set normalEdge(v) { this.uniforms.get('uNormalEdge').value = v }
  set normalBuffer(t) { this.uniforms.get('uNormalBuffer').value = t }

  // Depth linearisation needs the camera's own clip planes.
  setCamera(camera) {
    this.uniforms.get('uCameraNear').value = camera.near
    this.uniforms.get('uCameraFar').value = camera.far
  }

  dispose() {
    this.uniforms.get('uAtlas').value.dispose()
    super.dispose()
  }
}

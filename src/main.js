import * as THREE from 'three'
import { EffectComposer, RenderPass, EffectPass, NormalPass } from 'postprocessing'
import { createScene } from './scenes/street.js'
import { createModelScene } from './scenes/model.js'
import { AsciiPass } from './ascii/AsciiPass.js'

// Benchmark harness. Same scene, same camera path, four render paths, one
// measurement method. Switch with ?mode=none|three|morph|own
const mode = new URLSearchParams(location.search).get('mode') ?? 'own'
const cellSize = Number(new URLSearchParams(location.search).get('cell') ?? 10)

const params = new URLSearchParams(location.search)
const modelName = params.get('model')
const { scene, camera, update } = modelName
  ? await createModelScene({
      file: `/models/${modelName}.glb`,
      angleDeg: Number(params.get('angle') ?? 0),
      elevationDeg: Number(params.get('elev') ?? 12),
    })
  : createScene()

const renderer = new THREE.WebGLRenderer({ antialias: mode === 'none' })
renderer.setPixelRatio(1) // pinned: comparing effects, not device pixel ratios
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping

let composer = null
let normalPass = null
let asciiPass = null
let asciiDom = null
let threeAscii = null

if (mode === 'none') {
  document.body.appendChild(renderer.domElement)
} else if (mode === 'three') {
  const { AsciiEffect } = await import('three/addons/effects/AsciiEffect.js')
  threeAscii = new AsciiEffect(renderer, ' .:-=+*#%@', { invert: true, resolution: 0.18 })
  threeAscii.setSize(window.innerWidth, window.innerHeight)
  asciiDom = threeAscii.domElement
  asciiDom.id = 'ascii-dom'
  document.body.appendChild(asciiDom)
} else {
  document.body.appendChild(renderer.domElement)
  composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))

  if (mode === 'morph') {
    // Comparison baseline only, and an optional dependency: the repo must build
    // and run without it.
    try {
      const { AsciiEffect: MorphAscii } = await import('@niccolofanton/morphing-ascii-shader')
      composer.addPass(new EffectPass(camera, new MorphAscii({ cellSize, colorMode: 1, edges: true })))
    } catch {
      console.warn('morph mode needs @niccolofanton/morphing-ascii-shader; falling back to ours')
      composer.addPass(new EffectPass(camera, new AsciiPass({ cellSize })))
    }
  } else {
    const q = new URLSearchParams(location.search)
    const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d)

    // Scene normals in their own pass. Depth arrives free via the effect's
    // DEPTH attribute, but normals have to be rendered separately.
    normalPass = new NormalPass(scene, camera)
    composer.addPass(normalPass)
    asciiPass = new AsciiPass({
      cellSize,
      exposure: num('exp', 1.45),
      gamma: num('gam', 1.05),
      contrast: num('con', 1.15),
      floorLevel: num('flr', 0.13),
      edgeBoost: num('edge', 0.9),
      dither: num('dit', 0.35),
      palette: q.get('pal') ?? 'none',
      hueMix: num('hue', 0.55),
      rampFloor: num('rf', 0.45),
      depthEdge: num('de', 0.6),
      normalEdge: num('ne', 0.9),
    })
    asciiPass.normalBuffer = normalPass.texture
    asciiPass.setCamera(camera)
    composer.addPass(new EffectPass(camera, asciiPass))
  }
}

function resize() {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h)
  composer?.setSize(w, h)
  threeAscii?.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

const hud = document.getElementById('hud')
const samples = []
let last = performance.now()
const start = last

renderer.setAnimationLoop(() => {
  const now = performance.now()
  samples.push(now - last)
  last = now
  if (samples.length > 600) samples.shift()

  update((now - start) / 1000)

  if (mode === 'three') threeAscii.render(scene, camera)
  else if (composer) composer.render()
  else renderer.render(scene, camera)

  if (samples.length % 30 === 0) {
    const s = stats()
    hud.textContent = `${mode}  cell ${cellSize}  ${s.fps} fps  median ${s.medianMs}ms  p95 ${s.p95Ms}ms`
  }
})

function stats() {
  // Drop the first 120 frames: shader compilation and texture upload land there
  // and would flatter whichever path warms up fastest.
  const warm = samples.slice(120)
  const sorted = [...warm].sort((a, b) => a - b)
  if (!sorted.length) return { fps: 0, medianMs: 0, p95Ms: 0, frames: 0 }
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
  const median = at(0.5)
  return {
    mode,
    cellSize,
    frames: sorted.length,
    medianMs: +median.toFixed(2),
    p95Ms: +at(0.95).toFixed(2),
    fps: +(1000 / median).toFixed(1),
    triangles: renderer.info.render.triangles,
    calls: renderer.info.render.calls,
  }
}

window.__bench = stats

// Liveness probe: force a render, then read the pixels back inside the same
// task. Sampling the canvas with drawImage returns empty, because a WebGL
// drawing buffer is cleared after compositing unless preserveDrawingBuffer is
// set. Used by the pre-push sanity check to prove a path is not blank.
window.__ink = () => {
  const gl = renderer.getContext()
  const w = renderer.domElement.width
  const h = renderer.domElement.height
  if (mode === 'three') return -1
  if (composer) composer.render()
  else renderer.render(scene, camera)
  const px = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
  let sum = 0
  const stride = Math.max(4, Math.floor((w * h) / 20000) * 4)
  let n = 0
  for (let i = 0; i < px.length; i += stride) {
    sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255
    n++
  }
  return n ? +(sum / n).toFixed(5) : -1
}

document.body.dataset.sceneReady = 'true'

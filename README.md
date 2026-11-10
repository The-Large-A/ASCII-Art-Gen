# ASCII Art Gen

A real-time ASCII post-process for three.js scenes, plus the measurement
harness used to develop it.

Glyphs are selected by **shape as well as darkness**. The atlas is a grid built
by measuring every candidate character's ink coverage and directional
asymmetry; luminance picks the row, the local image gradient picks the column.
A ramp indexed on brightness alone gives every cell at a given tone the same
character, which turns flat surfaces into wallpaper.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5190
npm run fetch-models # optional: ~55MB of third-party test models
```

## URL parameters

| Parameter | Default | Meaning |
|---|---|---|
| `mode` | `own` | `own`, `three`, `morph`, `none` |
| `cell` | `10` | Cell size in pixels. The main resolution dial. |
| `model` | – | `helmet`, `soldier`, `tokyo`, `toycar`, `city`, `world`, `chess` |
| `angle` / `elev` | `0` / `12` | Turntable azimuth and elevation, degrees |
| `pal` | `none` | `none`, `cyber`, `terminal`, `amber`, `muted` |
| `edge` | `0.9` | Edge emphasis: how far a gradient pushes a cell toward a denser glyph |
| `dit` | `0.35` | Ordered dither strength between adjacent palette steps |
| `hue` | `0.55` | How much of the scene's own colour survives the palette |
| `rf` | `0.45` | Ramp floor — keeps dark cells on a visible colour |
| `exp` `gam` `con` `flr` | | Exposure, gamma, contrast, empty-cell cutoff |

## Scripts

- `npm run sanity` — every render path must compile and produce a non-blank frame
- `npm run bench` — frame-time comparison across render paths
- `npm run shot` — single capture
- `npm run models` / `npm run compare` — model turntables and treatment comparisons

## What this renderer is good and bad at

Measured against seven test scenes. The constraint is **information density per
cell**, and it fails at *both* extremes.

| Content | Result |
|---|---|
| Single large form, mid-frequency detail (helmet, figure) | Reads well |
| Objects ~10+ cells across (chess pieces) | Forms resolve, inner detail lost |
| Dense fine detail (city, diorama) | Silhouette only, interior is noise |
| Large smooth low-contrast panels (car body) | Wallpaper — one glyph repeating |

Practical consequences:

- Subjects want to be **close and large**. Wide establishing shots of complex
  geometry do not survive.
- **True black matters.** A tinted background means no cell can ever be empty,
  and emptiness is what gives ASCII art contrast. A reference image measured
  73% empty cells; a scene with ambient light and grey fog measured 0%.
- Flat shading produces uniform glyph fields. Curvature, raking light and
  mid-frequency surface detail are what the glyph grid can actually express.

## Edge detection

Edges come from three signals, combined by taking the strongest:

- **Luminance** — a Sobel gradient sampled at cell spacing. Sampling at cell
  centres is itself a downsample, which supplies the low-pass a
  difference-of-gaussians would normally provide before Sobel.
- **Depth** — a depth discontinuity marks an object boundary regardless of
  colour. Luminance alone cannot separate two objects of similar brightness
  that touch.
- **Normals** — a normal discontinuity marks a crease within a single object.

Tuned with `de` and `ne`. Depth and normals made a large difference on scenes
with overlapping objects at different distances, which is the case this was
built for.

**Depth precision is a prerequisite.** Depth is hyperbolic, so with near 0.01
and far 100 for a subject roughly one unit across, nearly every value clusters
near 1.0 and adjacent objects become indistinguishable. Clip planes have to be
fitted to the subject or depth edges find nothing. The model rig does this.

## Known limitation

Dense scenes remain unreadable, and edge detection does not fix them. A city
or a diorama at a 7px cell gives individual buildings two to five cells; there
is no room to draw a boundary into. Measured: adding depth and normal edges
raised ink by about 25% on a city scene with no gain in legibility, against
about 57% and a clear gain on a street scene whose objects span 10+ cells.

The limit is cell resolution, not edge quality. Subjects need roughly ten cells
across to read.

## Credits

Technique informed by Acerola's difference-of-gaussians then Sobel pipeline,
and by `@niccolofanton/morphing-ascii-shader` and `emilwidlund/ASCII`, both MIT.
Test models are from the Khronos glTF-Sample-Assets and three.js example sets,
under their own licences, and are downloaded rather than vendored.

// Glyph atlas built by MEASURING characters, not by hand-ordering them.
//
// A ten-character ramp mapped purely by brightness produces wallpaper: every
// cell at a given luminance gets the identical glyph, so flat surfaces become
// uniform fields and the image reads flat. Dense ASCII art works because the
// glyph is chosen by SHAPE as well as darkness — a cell with a diagonal edge
// gets a diagonal character, a top-heavy cell gets an apostrophe.
//
// So the atlas is a 2D grid: rows are ink coverage, columns are local
// structure. The shader picks the row from luminance and the column from the
// image gradient, which is a single texture lookup — no per-pixel search.

const POOL =
  " .'`^\",:;Il!i~+_-?][}{1)(|\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$"

export const COVERAGE_ROWS = 14
export const DIRECTION_COLS = 8

function measure(ch, px) {
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, px, px)
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${Math.round(px * 0.86)}px ui-monospace, Menlo, Consolas, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(ch, px / 2, px * 0.54)

  const { data } = ctx.getImageData(0, 0, px, px)
  let total = 0
  const quad = [0, 0, 0, 0] // tl, tr, bl, br
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const v = data[(y * px + x) * 4] / 255
      total += v
      const qi = (y < px / 2 ? 0 : 2) + (x < px / 2 ? 0 : 1)
      quad[qi] += v
    }
  }

  const coverage = total / (px * px)
  // Asymmetry of ink gives the glyph a direction: '/' leans one way, '\' the
  // other, '|' is vertical, '-' horizontal, '.' bottom-heavy.
  const horizontal = quad[0] + quad[2] - (quad[1] + quad[3])
  const vertical = quad[0] + quad[1] - (quad[2] + quad[3])
  const magnitude = Math.hypot(horizontal, vertical) / (total || 1)
  const angle = Math.atan2(vertical, horizontal)

  return { ch, coverage, angle, magnitude }
}

export function buildGlyphGrid(px) {
  const glyphs = [...POOL].map((ch) => measure(ch, px))

  const maxCoverage = Math.max(...glyphs.map((g) => g.coverage)) || 1
  for (const g of glyphs) g.coverage /= maxCoverage

  // Column 0 is the neutral/symmetric column; 1..n-1 are directions.
  const grid = []
  for (let row = 0; row < COVERAGE_ROWS; row++) {
    const targetCoverage = row / (COVERAGE_ROWS - 1)
    for (let col = 0; col < DIRECTION_COLS; col++) {
      let best = null
      let bestCost = Infinity

      for (const g of glyphs) {
        const coverageCost = Math.abs(g.coverage - targetCoverage) * 3

        let directionCost
        if (col === 0) {
          // Neutral slot wants a symmetric glyph.
          directionCost = g.magnitude * 1.5
        } else {
          const targetAngle = ((col - 1) / (DIRECTION_COLS - 1)) * Math.PI * 2 - Math.PI
          let delta = Math.abs(g.angle - targetAngle)
          if (delta > Math.PI) delta = Math.PI * 2 - delta
          // Weight by how strongly directional the glyph is: a symmetric glyph
          // is a poor answer for a directional slot however close its angle.
          directionCost = (delta / Math.PI) * 1.2 + (1 - Math.min(g.magnitude * 4, 1)) * 0.8
        }

        const cost = coverageCost + directionCost
        if (cost < bestCost) {
          bestCost = cost
          best = g
        }
      }
      grid.push(best.ch)
    }
  }
  return grid
}

export function renderAtlas(grid, px) {
  const canvas = document.createElement('canvas')
  canvas.width = DIRECTION_COLS * px
  canvas.height = COVERAGE_ROWS * px
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#fff'
  ctx.font = `700 ${Math.round(px * 0.86)}px ui-monospace, Menlo, Consolas, monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let row = 0; row < COVERAGE_ROWS; row++) {
    for (let col = 0; col < DIRECTION_COLS; col++) {
      const ch = grid[row * DIRECTION_COLS + col]
      ctx.fillText(ch, (col + 0.5) * px, (row + 0.54) * px)
    }
  }
  return canvas
}

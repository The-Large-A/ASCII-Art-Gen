// Restricted colour palettes.
//
// Free RGB tinting works against the medium. A large smooth panel — the ToyCar
// body — varies so little that every cell resolves to the same colour AND the
// same glyph, which is the wallpaper failure. Quantising to a few colours and
// dithering between them turns that flat region into structure, because the
// dither pattern itself carries information the surface does not.

export const PALETTES = {
  // Free tinting, for comparison.
  none: null,

  // Magenta/cyan on deep navy.
  cyber: [
    [0.04, 0.02, 0.12],
    [0.55, 0.08, 0.38],
    [0.91, 0.21, 0.50],
    [0.13, 0.62, 0.82],
    [0.45, 0.90, 0.95],
    [0.90, 0.96, 1.00],
  ],

  // Green phosphor.
  terminal: [
    [0.02, 0.05, 0.03],
    [0.05, 0.25, 0.10],
    [0.10, 0.50, 0.20],
    [0.25, 0.80, 0.35],
    [0.60, 1.00, 0.65],
    [0.90, 1.00, 0.92],
  ],

  // Sodium street lighting, closest to the site's night-street idea.
  amber: [
    [0.03, 0.02, 0.02],
    [0.25, 0.10, 0.03],
    [0.55, 0.26, 0.06],
    [0.88, 0.52, 0.14],
    [1.00, 0.78, 0.42],
    [1.00, 0.95, 0.85],
  ],

  // Keeps hue but collapses to six steps — useful for judging whether
  // quantisation alone helps, independent of an artistic palette.
  muted: [
    [0.03, 0.03, 0.04],
    [0.22, 0.24, 0.30],
    [0.45, 0.48, 0.55],
    [0.70, 0.72, 0.78],
    [0.88, 0.90, 0.94],
    [1.00, 1.00, 1.00],
  ],
}

export const MAX_PALETTE = 8

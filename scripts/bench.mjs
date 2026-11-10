// Runs every render path against the identical scene and camera path, then
// reports frame-time stats and writes a screenshot of each.
//
// Caveat stated up front: headless Chrome renders on SwiftShader, so everything
// is CPU-bound and the GPU paths lose their biggest advantage. The comparison is
// therefore CONSERVATIVE — a shader path that wins here wins by more on real
// hardware. For absolute numbers open the URLs in a real browser; the HUD shows
// live stats.

import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 5190
const MODES = [
  { mode: 'none', cell: 10, label: 'baseline, no effect' },
  { mode: 'three', cell: 10, label: 'three AsciiEffect (CPU+DOM)' },
  { mode: 'morph', cell: 10, label: 'morphing-ascii-shader' },
  { mode: 'own', cell: 10, label: 'ours' },
  { mode: 'own', cell: 6, label: 'ours, finer cells' },
]

mkdirSync('shots', { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  shell: true,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLog = ''
server.stdout.on('data', (d) => (serverLog += d))
server.stderr.on('data', (d) => (serverLog += d))
const stop = () => { try { server.kill() } catch {} }
process.on('exit', stop)

// Poll until the server answers. A fixed sleep raced it and the first
// navigation got ERR_CONNECTION_REFUSED.
const deadline = Date.now() + 60000
let up = false
while (Date.now() < deadline) {
  try {
    const res = await fetch(`http://localhost:${PORT}/`, { method: 'HEAD' })
    if (res.ok || res.status === 404) { up = true; break }
  } catch {}
  await new Promise((r) => setTimeout(r, 400))
}
if (!up) {
  console.error('preview server never came up. output:')
  console.error(serverLog)
  stop()
  process.exit(1)
}
console.log(`preview up on :${PORT}`)

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--use-gl=angle',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--no-sandbox',
  ],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
})

const results = []

for (const { mode, cell, label } of MODES) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })

  const url = `http://localhost:${PORT}/?mode=${mode}&cell=${cell}`
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  try {
    await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 60000 })
  } catch {}

  // Long enough to collect frames past the 120-frame warmup window.
  await new Promise((r) => setTimeout(r, 22000))

  const stats = await page.evaluate(() => (window.__bench ? window.__bench() : null))
  const shot = `shots/${mode}-${cell}.png`
  await page.screenshot({ path: shot })
  await page.close()

  results.push({ label, mode, cell, ...(stats ?? {}), errors: errors.slice(0, 2), shot })
  const m = String(stats?.medianMs ?? '?').padStart(7)
  const f = String(stats?.fps ?? '?').padStart(6)
  console.log(`${label.padEnd(30)} median ${m}ms  ${f} fps  frames ${stats?.frames ?? 0}`)
}

await browser.close()
stop()

console.log('')
console.log(JSON.stringify(results, null, 2))

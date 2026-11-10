// Renders test models through the ASCII pass. Each job is isolated: a scene
// heavy enough to crash the software renderer must not take the run with it.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const PORT = 5193
const JOBS = []
for (const model of ['city', 'world']) {
  for (const angle of [25, 160]) JOBS.push({ model, angle })
}
JOBS.push({ model: 'chess', angle: 40 })

mkdirSync('shots/models', { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  shell: true, stdio: ['ignore', 'pipe', 'pipe'],
})
process.on('exit', () => { try { server.kill() } catch {} })
const dl = Date.now() + 60000
while (Date.now() < dl) {
  try { const r = await fetch(`http://localhost:${PORT}/`, { method: 'HEAD' }); if (r.ok || r.status === 404) break } catch {}
  await new Promise((r) => setTimeout(r, 400))
}

for (const { model, angle } of JOBS) {
  // Fresh browser per job so a crash cannot poison the next one.
  let browser
  try {
    browser = await puppeteer.launch({
      executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true,
      args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader',
             '--no-sandbox', '--hide-scrollbars', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=3072'],
      defaultViewport: { width: 760, height: 760, deviceScaleFactor: 1 },
    })
    const page = await browser.newPage()
    const q = `mode=own&cell=7&model=${model}&angle=${angle}&edge=1.8&pal=amber&dit=0.45&rf=0.5`
    await page.goto(`http://localhost:${PORT}/?${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    try { await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 110000 }) } catch {}
    await new Promise((r) => setTimeout(r, 15000))
    await page.screenshot({ path: `shots/models/${model}-${angle}.png` })
    console.log(`ok   ${model} @ ${angle}`)
  } catch (err) {
    console.log(`FAIL ${model} @ ${angle}  ${String(err).split('\n')[0].slice(0, 90)}`)
  } finally {
    try { await browser?.close() } catch {}
  }
}
process.exit(0)

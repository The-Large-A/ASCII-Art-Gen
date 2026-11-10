import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const PORT = 5194
const JOBS = [
  // ToyCar: the wallpaper failure, four treatments.
  { out: 'A-toycar-baseline',  q: 'model=toycar&angle=55&cell=7&edge=0&pal=none' },
  { out: 'B-toycar-edgeonly',  q: 'model=toycar&angle=55&cell=7&edge=1.8&pal=none' },
  { out: 'C-toycar-muted',     q: 'model=toycar&angle=55&cell=7&edge=1.8&pal=muted&dit=0.45' },
  { out: 'D-toycar-amber',     q: 'model=toycar&angle=55&cell=7&edge=1.8&pal=amber&dit=0.45' },
  // Helmet with the new treatment, to check it does not hurt what worked.
  { out: 'E-helmet-treated',   q: 'model=helmet&angle=0&cell=7&edge=1.8&pal=muted&dit=0.45' },
]

mkdirSync('shots/compare', { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  shell: true, stdio: ['ignore', 'pipe', 'pipe'],
})
process.on('exit', () => { try { server.kill() } catch {} })
const dl = Date.now() + 60000
while (Date.now() < dl) {
  try { const r = await fetch(`http://localhost:${PORT}/`, { method: 'HEAD' }); if (r.ok || r.status === 404) break } catch {}
  await new Promise((r) => setTimeout(r, 400))
}

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
  defaultViewport: { width: 900, height: 900, deviceScaleFactor: 1 },
})

for (const job of JOBS) {
  const page = await browser.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)))
  await page.goto(`http://localhost:${PORT}/?mode=own&${job.q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  try { await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 90000 }) } catch {}
  await new Promise((r) => setTimeout(r, 9000))
  await page.screenshot({ path: `shots/compare/${job.out}.png` })
  await page.close()
  console.log(`${job.out}${errs.length ? '   ERR ' + errs[0] : ''}`)
}
await browser.close()
process.exit(0)

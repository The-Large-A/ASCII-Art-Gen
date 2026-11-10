import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const PORT = 5197
const JOBS = [
  { out: 'street-depthOFF', q: 'cell=8&de=0&ne=0&edge=1.8&pal=amber&rf=0.5' },
  { out: 'street-depthON',  q: 'cell=8&de=2.5&ne=1.6&edge=1.8&pal=amber&rf=0.5' },
  { out: 'helmet-depthON',  q: 'model=helmet&angle=0&cell=7&de=2.5&ne=1.6&edge=1.8&pal=amber&rf=0.5' },
]
mkdirSync('shots/depth', { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: ['ignore','pipe','pipe'] })
process.on('exit', () => { try { server.kill() } catch {} })
const dl = Date.now() + 60000
while (Date.now() < dl) { try { const r = await fetch(`http://localhost:${PORT}/`, {method:'HEAD'}); if (r.ok||r.status===404) break } catch {} await new Promise(r=>setTimeout(r,400)) }

for (const job of JOBS) {
  let browser
  try {
    browser = await puppeteer.launch({
      executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
      args: ['--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--no-sandbox','--hide-scrollbars','--disable-dev-shm-usage'],
      defaultViewport: { width: 760, height: 760 },
    })
    const page = await browser.newPage()
    const errs = []
    page.on('console', (m) => { if (/ERROR: 0:|Shader Error/.test(m.text())) errs.push(m.text().split('\n')[0].slice(0,90)) })
    await page.goto(`http://localhost:${PORT}/?mode=own&${job.q}`, { waitUntil:'domcontentloaded', timeout:120000 })
    try { await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 110000 }) } catch {}
    await new Promise(r => setTimeout(r, 15000))
    const ink = await page.evaluate(() => (window.__ink ? window.__ink() : -1))
    await page.screenshot({ path: `shots/depth/${job.out}.png` })
    console.log(`${job.out.padEnd(18)} ink=${ink}${errs.length ? '  ' + errs[0] : ''}`)
  } catch (e) {
    console.log(`FAIL ${job.out}  ${String(e).split('\n')[0].slice(0,70)}`)
  } finally { try { await browser?.close() } catch {} }
}
process.exit(0)

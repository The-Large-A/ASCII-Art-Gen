import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const PORT = 5195
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: ['ignore','pipe','pipe'] })
process.on('exit', () => { try { server.kill() } catch {} })
const dl = Date.now() + 60000
while (Date.now() < dl) { try { const r = await fetch(`http://localhost:${PORT}/`, {method:'HEAD'}); if (r.ok||r.status===404) break } catch {} await new Promise(r=>setTimeout(r,400)) }
const browser = await puppeteer.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true,
  args:['--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--no-sandbox'], defaultViewport:{width:600,height:600} })
const page = await browser.newPage()
page.on('console', m => console.log(`[${m.type()}] ${m.text().slice(0, 900)}`))
page.on('pageerror', e => console.log('[pageerror] ' + String(e).slice(0, 900)))
await page.goto(`http://localhost:${PORT}/?mode=own&model=toycar&angle=55&cell=7&pal=amber`, { waitUntil:'domcontentloaded' })
await new Promise(r => setTimeout(r, 12000))
await browser.close(); process.exit(0)

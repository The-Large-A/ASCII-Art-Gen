import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'

const PORT = 5191
const mode = process.argv[2] ?? 'own'
const cell = process.argv[3] ?? '10'

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  shell: true, stdio: ['ignore', 'pipe', 'pipe'],
})
process.on('exit', () => { try { server.kill() } catch {} })

const deadline = Date.now() + 60000
while (Date.now() < deadline) {
  try { const r = await fetch(`http://localhost:${PORT}/`, { method: 'HEAD' }); if (r.ok || r.status === 404) break } catch {}
  await new Promise((r) => setTimeout(r, 400))
}

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--no-sandbox', '--hide-scrollbars'],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.error('PAGEERROR', String(e).slice(0, 200)))
await page.goto(`http://localhost:${PORT}/?mode=${mode}&cell=${cell}`, { waitUntil: 'domcontentloaded' })
try { await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 40000 }) } catch {}
await new Promise((r) => setTimeout(r, 14000))
await page.screenshot({ path: `shots/${mode}-${cell}.png` })
console.log(JSON.stringify(await page.evaluate(() => window.__bench?.()), null, 1))
await browser.close()
process.exit(0)

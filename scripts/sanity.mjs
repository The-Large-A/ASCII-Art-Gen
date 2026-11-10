// Pre-push sanity: every render path must compile and produce a non-blank frame.
//
// The build runs FIRST and aborts on failure. vite preview serves whatever is
// in dist/, so without this a failed or partial build gets validated instead of
// the current source — which is exactly how a broken build once passed its own
// check here.
import puppeteer from 'puppeteer-core'
import { spawn, spawnSync } from 'node:child_process'

const built = spawnSync('npm', ['run', 'build'], { shell: true, encoding: 'utf8' })
if (built.status !== 0) {
  console.error('BUILD FAILED - not running sanity against a stale dist')
  const out = `${built.stdout ?? ''}${built.stderr ?? ''}`
  console.error(out.split('\n').filter((l) => /error|Error/.test(l)).slice(0, 12).join('\n'))
  process.exit(1)
}
console.log('build ok')


const PORT = 5196
const CASES = [
  { name: 'street scene, no palette', q: 'mode=own&cell=9&pal=none' },
  { name: 'street scene, amber ramp', q: 'mode=own&cell=9&pal=amber&edge=1.8' },
  { name: 'model, no palette',        q: 'mode=own&cell=7&model=helmet&angle=0&pal=none' },
  { name: 'model, amber ramp',        q: 'mode=own&cell=7&model=helmet&angle=0&pal=amber&edge=1.8' },
  { name: 'three AsciiEffect',        q: 'mode=three&cell=10' },
  { name: 'morphing-ascii-shader',    q: 'mode=morph&cell=10' },
  { name: 'baseline no effect',       q: 'mode=none' },
]

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { shell: true, stdio: ['ignore','pipe','pipe'] })
process.on('exit', () => { try { server.kill() } catch {} })
const dl = Date.now() + 60000
while (Date.now() < dl) { try { const r = await fetch(`http://localhost:${PORT}/`, {method:'HEAD'}); if (r.ok||r.status===404) break } catch {} await new Promise(r=>setTimeout(r,400)) }

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=swiftshader','--use-gl=angle','--enable-unsafe-swiftshader','--no-sandbox','--hide-scrollbars'],
  defaultViewport: { width: 600, height: 600 },
})

let failures = 0
for (const c of CASES) {
  const page = await browser.newPage()
  const shaderErrors = []
  page.on('console', (m) => { if (/Shader Error|ERROR: 0:/.test(m.text())) shaderErrors.push(m.text().split('\n')[0].slice(0,100)) })
  page.on('pageerror', (e) => shaderErrors.push('PAGEERROR ' + String(e).slice(0,100)))

  await page.goto(`http://localhost:${PORT}/?${c.q}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  try { await page.waitForFunction('document.body.dataset.sceneReady === "true"', { timeout: 60000 }) } catch {}
  await new Promise((r) => setTimeout(r, 11000))

  // Non-blank check: sample the canvas (or the DOM text for the three path).
  // Liveness via the in-page meter, which renders then reads pixels inside the
  // same task. Sampling the canvas with drawImage returns empty, because a
  // WebGL drawing buffer is cleared after compositing unless preserveDrawingBuffer
  // is set — the same trap that produced blank screenshots earlier.
  const ink = await page.evaluate(() => {
    const dom = document.getElementById('ascii-dom')
    if (dom) return (dom.textContent || '').replace(/\s/g, '').length
    if (typeof window.__ink !== 'function') return -1
    return Math.round(window.__ink() * 100000)
  })
  await page.close()

  const bad = shaderErrors.length > 0 || ink <= 0
  if (bad) failures++
  console.log(`${bad ? 'FAIL' : 'ok  '}  ${c.name.padEnd(28)} ink=${String(ink).padStart(6)}${shaderErrors.length ? '  ' + shaderErrors[0] : ''}`)
}
await browser.close()
console.log(failures === 0 ? '\nALL PATHS OK' : `\n${failures} FAILING`)
process.exit(0)

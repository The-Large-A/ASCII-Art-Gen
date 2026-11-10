// Downloads the third-party test models. They are not committed: together they
// are roughly 55MB, and they belong to their respective sample repositories.
import { mkdirSync, createWriteStream, existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const KHRONOS = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models'
const THREE = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf'

const MODELS = {
  helmet:  `${KHRONOS}/DamagedHelmet/glTF-Binary/DamagedHelmet.glb`,
  toycar:  `${KHRONOS}/ToyCar/glTF-Binary/ToyCar.glb`,
  chess:   `${KHRONOS}/ABeautifulGame/glTF-Binary/ABeautifulGame.glb`,
  city:    `${KHRONOS}/VirtualCity/glTF-Binary/VirtualCity.glb`,
  soldier: `${THREE}/Soldier.glb`,
  tokyo:   `${THREE}/LittlestTokyo.glb`,
  world:   `${THREE}/collision-world.glb`,
}

mkdirSync('public/models', { recursive: true })

for (const [name, url] of Object.entries(MODELS)) {
  const out = `public/models/${name}.glb`
  if (existsSync(out)) { console.log(`skip  ${name}`); continue }
  const res = await fetch(url)
  if (!res.ok) { console.log(`FAIL  ${name}  HTTP ${res.status}`); continue }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(out))
  console.log(`got   ${name}`)
}

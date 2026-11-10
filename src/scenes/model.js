import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'

// Neutral turntable rig for testing the ASCII renderer against real content.
//
// Lighting is deliberately plain three-point studio, not art-directed: the
// point is to see how the renderer copes with each model, not how well I can
// light one. Background is true black, since a tinted background means no cell
// can ever be empty.

export async function createModelScene({ file, angleDeg = 0, elevationDeg = 12 }) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x000000)

  const loader = new GLTFLoader()
  const draco = new DRACOLoader()
  draco.setDecoderPath('/draco/')
  loader.setDRACOLoader(draco)

  const gltf = await loader.loadAsync(file)
  const model = gltf.scene

  // Imported models arrive at arbitrary scale and origin, so normalise before
  // framing: centre on the bounding box and scale the largest axis to 1.
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const largest = Math.max(size.x, size.y, size.z) || 1

  model.position.sub(center)
  const rig = new THREE.Group()
  rig.add(model)
  rig.scale.setScalar(1 / largest)
  scene.add(rig)

  // Three-point studio.
  const key = new THREE.DirectionalLight(0xffffff, 3.0)
  key.position.set(3, 4, 4)
  scene.add(key)

  const fill = new THREE.DirectionalLight(0x9ec4ff, 0.9)
  fill.position.set(-4, 1, 2)
  scene.add(fill)

  const rim = new THREE.DirectionalLight(0xffd9a8, 2.0)
  rim.position.set(-2, 3, -5)
  scene.add(rim)

  scene.add(new THREE.HemisphereLight(0x33405c, 0x000000, 0.35))

  // Frame the normalised unit-ish model.
  // Clip planes fitted to the subject. Depth precision is hyperbolic: with
  // near 0.01 and far 100 for a model roughly one unit across, almost every
  // depth value clusters near 1.0 and adjacent objects become indistinguishable,
  // which is why depth-based edges found nothing between touching chess pieces.
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100)
  const azimuth = THREE.MathUtils.degToRad(angleDeg)
  const elevation = THREE.MathUtils.degToRad(elevationDeg)
  const distance = 1.55

  camera.position.set(
    Math.sin(azimuth) * Math.cos(elevation) * distance,
    Math.sin(elevation) * distance,
    Math.cos(azimuth) * Math.cos(elevation) * distance
  )
  camera.near = Math.max(0.05, distance - 1.1)
  camera.far = distance + 1.6
  camera.updateProjectionMatrix()
  camera.lookAt(0, 0, 0)

  function update() {}

  return { scene, camera, update }
}

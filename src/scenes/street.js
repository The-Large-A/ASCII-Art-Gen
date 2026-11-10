import * as THREE from 'three'

// A signboard at reading distance — the frame the real site actually shows.
//
// This replaces a wide shot down a street, which was the wrong test. ASCII at a
// 9px cell gives roughly 140 columns; a signboard 25m away occupies about 20 of
// them and cannot resolve at any tone setting. The earlier whack-a-mole —
// adding ink turned it to noise, removing ink erased the subject — was that
// mismatch, not a bad curve.
//
// Scroll-driven navigation means the board you are reading is close and large.
// So: one dominant form filling much of the frame, curved so its shading sweeps
// across many cells, on black, with the street falling away behind it.

export function createScene() {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x000000)
  scene.fog = new THREE.Fog(0x000000, 9, 34)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)

  scene.add(new THREE.HemisphereLight(0x24324c, 0x000000, 0.18))

  // Key light raking across the board so brightness sweeps left to right
  // instead of sitting flat — a gradient across many cells is what produces
  // glyph variety rather than one repeated character.
  const key = new THREE.DirectionalLight(0xffd2a0, 2.6)
  key.position.set(-5, 6, 7)
  scene.add(key)

  const rim = new THREE.PointLight(0x6fa8ff, 40, 14, 2)
  rim.position.set(4.5, 3.0, 2.5)
  scene.add(rim)

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 120),
    new THREE.MeshStandardMaterial({ color: 0x323a45, roughness: 0.95 })
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.z = -40
  scene.add(ground)

  // The hero board: large, slightly curved, close.
  const boardGroup = new THREE.Group()

  const board = new THREE.Mesh(
    // A cylinder segment, not a box. A flat face shades uniformly; a curved one
    // gives a continuous falloff across its width.
    new THREE.CylinderGeometry(7.5, 7.5, 1.7, 48, 1, true, -0.30, 0.60),
    new THREE.MeshStandardMaterial({
      color: 0xf0bf00,
      roughness: 0.42,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  )
  board.rotation.y = Math.PI
  board.position.set(0, 2.5, -7.0)
  boardGroup.add(board)

  const frame = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.07, 12, 48),
    new THREE.MeshStandardMaterial({ color: 0xc9d2dc, metalness: 0.9, roughness: 0.25 })
  )
  frame.position.set(0, 2.5, 0.42)
  frame.scale.set(1.0, 0.42, 1.0)
  boardGroup.add(frame)

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.2, 5.4, 24),
    new THREE.MeshStandardMaterial({ color: 0xb2bcc8, metalness: 0.88, roughness: 0.28 })
  )
  pole.position.set(0, 1.0, 0)
  boardGroup.add(pole)

  scene.add(boardGroup)

  // Smaller boards receding, so depth still reads behind the hero.
  const palette = [0xd21f16, 0x2f7ff0, 0x24b062]
  for (let i = 0; i < 3; i++) {
    const z = -9 - i * 8
    const side = i % 2 === 0 ? 1 : -1
    const far = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.0, 0.1),
      new THREE.MeshStandardMaterial({ color: palette[i], roughness: 0.5 })
    )
    far.position.set(side * 4.2, 3.0, z)
    far.rotation.y = side * -0.5
    scene.add(far)

    const lamp = new THREE.PointLight(0xffc98a, 30, 13, 2)
    lamp.position.set(side * 3.6, 4.4, z)
    scene.add(lamp)
  }

  function update(t) {
    // Slow drift past the hero board, as a scroll would carry you.
    camera.position.set(Math.sin(t * 0.18) * 1.1, 2.4, 4.6)
    camera.lookAt(0, 2.5, -1)
    boardGroup.rotation.y = Math.sin(t * 0.22) * 0.18
  }

  return { scene, camera, update }
}

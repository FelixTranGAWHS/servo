import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import RAPIER from '@dimforge/rapier3d-compat'

await RAPIER.init()

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(devicePixelRatio)
renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x20232a)
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.5))
const sun = new THREE.DirectionalLight(0xffffff, 2)
sun.position.set(5, 10, 5)
scene.add(sun)

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100)
camera.position.set(6, 5, 8)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 0.5, 0)
controls.update()

const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })

// Floor: 20x20 plane, collider is a thin static cuboid with its top at y=0.
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x556677 }))
floor.rotation.x = -Math.PI / 2
scene.add(floor)
scene.add(new THREE.GridHelper(20, 20, 0x888888, 0x666666))
world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0))

// Falling box, 1x1x1, dropped from 5m with a slight tilt so the landing is visible.
const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff8833 }))
scene.add(box)
const boxBody = world.createRigidBody(
  RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 5, 0).setRotation({ x: 0.2, y: 0, z: 0.1, w: 0.97 })
)
world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), boxBody)

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

// shortcut: one physics step per frame (assumes ~60fps), use a fixed-timestep accumulator when timing matters.
renderer.setAnimationLoop(() => {
  world.step()
  box.position.copy(boxBody.translation())
  box.quaternion.copy(boxBody.rotation())
  controls.update()
  renderer.render(scene, camera)
})

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Assembly } from './parts/assembly'
import { Simulation } from './physics/simulation'
import { BuildTool, type Tool } from './ui/build-tool'

// Settings that cost performance, in one place so a lighter build can turn them down.
const GRAPHICS = { antialias: true, maxPixelRatio: 2 }

const renderer = new THREE.WebGLRenderer({ antialias: GRAPHICS.antialias })
renderer.setPixelRatio(Math.min(devicePixelRatio, GRAPHICS.maxPixelRatio))
renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
const BACKGROUND = 0xffffff
scene.background = new THREE.Color(BACKGROUND)
// A soft studio "room" reflected in every part: gives plastic a sheen and metal its shine, computed once at start.
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
scene.environmentIntensity = 0.8
const sun = new THREE.DirectionalLight(0xffffff, 1.2)
sun.position.set(5, 10, 5)
scene.add(sun)

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 50)
camera.position.set(0.5, 0.45, 0.6)
const controls = new OrbitControls(camera, renderer.domElement)
controls.update()

// Floor is unlit and the same white as the background, so it reads as a clean, endless slate.
// It still exists so the build tool can click on it.
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: BACKGROUND }))
floor.rotation.x = -Math.PI / 2
scene.add(floor)
const studGrid = new THREE.GridHelper(2, 50, 0xe4e7eb, 0xe4e7eb) // 2 m / 50 = one cell per stud
const majorGrid = new THREE.GridHelper(2, 5, 0xc3c8cf, 0xc3c8cf) // a darker line every 10 studs
studGrid.position.y = 0.0005 // just above the floor so it doesn't flicker
majorGrid.position.y = 0.0006
scene.add(studGrid, majorGrid)

const assembly = new Assembly()
const meshes = new Map<number, THREE.Object3D>()
const status = document.getElementById('status')!
const showStatus = () => (status.textContent = `Parts: ${assembly.parts.length + assembly.wheels.length} · Mates: ${assembly.mates.length}`)
const tool = new BuildTool(scene, camera, renderer.domElement, floor, assembly, meshes, showStatus)
showStatus()

const partButtons = document.querySelectorAll<HTMLButtonElement>('[data-part]')
partButtons.forEach((b) =>
  b.addEventListener('click', () => {
    tool.setTool(b.dataset.part as Tool)
    partButtons.forEach((o) => o.classList.toggle('active', o === b))
  })
)

let sim: Simulation | null = null
const playButton = document.getElementById('play')!
function togglePlay(): void {
  if (sim) { sim.dispose(); sim = null } else sim = new Simulation(assembly, meshes)
  tool.setEnabled(!sim)
  document.getElementById('hint')!.hidden = !sim || assembly.looseMotors().length === 0
  playButton.textContent = sim ? '■ Stop (Space)' : '▶ Play (Space)'
}
playButton.addEventListener('click', togglePlay)
document.getElementById('rotate')!.addEventListener('click', () => tool.rotate())
// Unfocus buttons after a click, so Space doesn't also "press" the last clicked button.
document.getElementById('toolbar')!.addEventListener('click', () => (document.activeElement as HTMLElement).blur())
// shortcut: arrow keys run every motor together, until block code drives each motor (milestone 4).
let motorPower = 0
addEventListener('keydown', (e) => {
  if (e.code === 'Space') togglePlay()
  if (e.code === 'KeyR') tool.rotate()
  if (e.code === 'ArrowUp') motorPower = 1
  if (e.code === 'ArrowDown') motorPower = -1
})
addEventListener('keyup', (e) => {
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') motorPower = 0
})

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

const clock = new THREE.Clock()
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta() // seconds since last frame
  sim?.setMotorPower(motorPower)
  sim?.step(dt)
  controls.update()
  renderer.render(scene, camera)
})

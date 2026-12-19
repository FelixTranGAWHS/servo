import * as THREE from 'three'
import './ui/styles.css'
import { Assembly } from './parts/assembly'
import { Simulation } from './physics/simulation'
import { ProgramRunner } from './coding/runner'
import { createScene } from './ui/scene'
import { BuildTool, type Tool } from './ui/build-tool'
import { setupPartMenu } from './ui/part-menu'
import { resetRunButton, setupCodePanel } from './ui/code-panel'
import { buildLibrary } from './ui/part-library'
import { createBuildTree } from './ui/build-tree'
import { setupPortHover } from './ui/port-hover'

// Wires the app together: the 3D scene, the build (assembly), the build tool, physics, and the student's program.
const viewport = document.getElementById('viewport')!
const view = createScene(viewport)
const assembly = new Assembly()
const meshes = new Map<number, THREE.Object3D>()
const runner = new ProgramRunner()

const status = document.getElementById('status')!
const changed = () => {
  const count = assembly.parts.length + assembly.wheels.length
  status.textContent = `${count} part${count === 1 ? '' : 's'} · ${assembly.mates.length} mate${assembly.mates.length === 1 ? '' : 's'}`
  tree?.refresh()
}
const tool = new BuildTool(view.scene, view.camera, view.renderer.domElement, view.floor, assembly, meshes, changed)
const menu = setupPartMenu(tool, assembly)
const tree = createBuildTree(document.getElementById('build-tree')!, assembly, tool, { open: menu.showProperties })
changed()

// Picking a part card or the Delete tool: highlight it and switch the build tool.
function pickTool(next: Tool): void {
  tool.setTool(next)
  document.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => el.classList.toggle('active', el.dataset.part === next))
}
buildLibrary(document.getElementById('library')!, pickTool)
for (const t of ['delete', 'select'] as const) document.querySelector(`[data-part=${t}]`)!.addEventListener('click', () => pickTool(t))
pickTool('select')
tool.onSelect = menu.showProperties

// Play / Stop: physics runs only while playing. Stopping puts every part back where it was built.
let sim: Simulation | null = null
setupPortHover(view.scene, view.camera, view.renderer.domElement, assembly, meshes, () => !sim && tool.tool === 'select')
const playButton = document.getElementById('play')!
function togglePlay(): void {
  if (sim) {
    sim.dispose()
    sim = null
    runner.stop() // a program can't keep running once its robot is put back
    resetRunButton()
  } else sim = new Simulation(assembly, meshes)
  tool.setEnabled(!sim)
  document.getElementById('hint')!.hidden = !sim || assembly.looseMotors().length === 0
  playButton.classList.toggle('running', !!sim)
  playButton.querySelector('.icon')!.textContent = sim ? '■' : '▶'
  playButton.querySelector('.label')!.textContent = sim ? 'Stop' : 'Play'
}
playButton.addEventListener('click', togglePlay)
document.getElementById('rotate')!.addEventListener('click', () => tool.rotate())
document.getElementById('reset-view')!.addEventListener('click', view.resetView)
document.getElementById('toggle-code')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).classList.toggle('active', document.getElementById('code-panel')!.hidden === true) // runs before the panel toggles itself
})
// Unfocus buttons after a click, so Space doesn't also "press" the last clicked button.
addEventListener('click', (e) => { if ((e.target as Element).closest?.('#topbar, #sidebar')) (document.activeElement as HTMLElement).blur() })
const workspace = setupCodePanel(assembly, runner, () => { if (!sim) togglePlay() })

addEventListener('keydown', (e) => {
  // Typing code (or in a menu) must not start the physics or rotate a part.
  if ((e.target as Element).closest?.('#code-panel, #properties, input, textarea, select')) return
  if (e.code === 'Space') { e.preventDefault(); togglePlay() }
  if (e.code === 'KeyR') tool.rotate()
  if (e.code === 'Delete' || e.code === 'Backspace') pickTool('delete')
  if (e.code === 'Escape') pickTool('select')
})

// Dev builds only: lets test scripts build robots and inspect the app from the console. Not in the installed app.
if (import.meta.env.DEV) Object.assign(window, { servo: { tool, assembly, runner, meshes, workspace, view } })

const clock = new THREE.Clock()
view.renderer.setAnimationLoop(() => {
  const dt = clock.getDelta() // seconds since last frame
  sim?.setMotorPowers((motor) => runner.motorPower(motor))
  sim?.step(dt)
  view.render()
})

import * as THREE from 'three'
import { Cables } from '../electricity/cables'
import { Assembly } from '../parts/assembly'
import { CATALOG, partSize } from '../parts/catalog'
import { parseSave } from '../parts/save-file'
import { BuildTool } from './build-tool'
import { drawScreen } from './oled-screen'
import { createScene } from './scene'
import SHOWCASE from './showcase.servo?raw'

const SCREEN = { status: ['SERVO', '100%'] as [string, string], error: null, text: 'Hello!', lines: [], idle: '' }

/**
 * The main menu's robot (ui/showcase.servo): its own small 3D view that turns slowly by itself; drag to look around, scroll
 * to zoom. Its lights chase, its wires glow, its fan spins and its screen says hello. Made once; drawn only while shown.
 */
export function createShowcase() {
  const el = Object.assign(document.createElement('div'), { className: 'sm-view' })
  const view = createScene(el)
  const assembly = new Assembly(), meshes = new Map<number, THREE.Object3D>()
  const file = parseSave(SHOWCASE, (type) => (type in CATALOG ? partSize(type as keyof typeof CATALOG) : null))
  if (typeof file !== 'string') assembly.load(file.build)
  const tool = new BuildTool(view.scene, view.camera, view.renderer.domElement, view.floor, assembly, meshes, () => {})
  tool.setEnabled(false) // to look at, not to build on
  tool.reload()
  const cables = new Cables(view.scene, assembly, meshes)

  // Look at the build from the front corner, close: its arching wires make its bounds bigger than it looks.
  const box = new THREE.Box3()
  for (const m of meshes.values()) box.expandByObject(m)
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  view.controls.target.copy(sphere.center)
  view.camera.position.set(1, 0.7, 1.15).normalize().multiplyScalar(sphere.radius * 1.75).add(sphere.center)
  view.controls.autoRotate = true
  view.controls.autoRotateSpeed = 1.2
  let resume = 0
  view.controls.addEventListener('start', () => { view.controls.autoRotate = false; clearTimeout(resume) })
  view.controls.addEventListener('end', () => { resume = window.setTimeout(() => (view.controls.autoRotate = true), 3000) }) // turns again after a rest

  const leds = assembly.parts.filter((p) => p.gpio !== undefined || p.red !== undefined).map((p) => [p.gpio, p.red, p.green, p.blue])
  const blades = assembly.parts.filter((p) => p.type === 'fan').map((p) => meshes.get(p.id)?.children[0]?.userData.blades as THREE.Object3D | undefined)
  for (const p of assembly.parts.filter((q) => q.type === 'oled')) {
    const screen = meshes.get(p.id)?.children[0]?.userData.screen as { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | undefined
    if (screen) { drawScreen(screen.canvas.getContext('2d')!, SCREEN); screen.texture.needsUpdate = true }
  }

  const clock = new THREE.Clock()
  function frame(): void {
    const dt = clock.getDelta(), t = clock.elapsedTime
    const lit = Math.floor(t * 3) % Math.max(1, leds.length) // one part's lights at a time, round and round
    cables.update({ power: () => 0.6, pin: (g) => (leds[lit]?.includes(g) ? 1 : 0), amps: 1 })
    for (const b of blades) if (b) b.rotation.z -= dt * 30
    view.render()
  }

  return {
    el,
    /** Draws it while it's on screen. */
    run(on: boolean): void { view.renderer.setAnimationLoop(on ? frame : null); if (on) clock.getDelta() },
  }
}

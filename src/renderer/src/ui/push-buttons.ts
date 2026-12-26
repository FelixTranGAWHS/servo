import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'

/**
 * Pressing Push Buttons while Play is on: click one and hold (it's pressed until you let go), or hold B to press every
 * button. A pressed button's cap moves down. Building, a click on a button selects it as usual.
 */
export function createPushButtons(o: {
  dom: HTMLElement; camera: THREE.Camera; assembly: Assembly; meshes: Map<number, THREE.Object3D>
  playing: () => boolean
  /** A button went down or up: the program should hear it now, not at the next sensor reading. */
  changed: () => void
}) {
  const held = new Set<number>() // pressed with the mouse
  let keyHeld = false // B
  let storyHeld: boolean | number = false // pressed by a story's character: every button, or the nth from the left
  const raycaster = new THREE.Raycaster()
  const buttons = () => o.assembly.parts.filter((p) => p.type === 'button')
  const fromLeft = () => buttons().sort((a, b) => a.x - b.x || a.z - b.z).map((b) => b.id)
  const pressed = (id: number) => o.playing() && (keyHeld || storyHeld === true || held.has(id) || (typeof storyHeld === 'number' && fromLeft()[storyHeld] === id))

  /** Moves each cap down while its button is pressed, and tells the program. */
  function show(): void {
    for (const b of buttons()) {
      const model = o.meshes.get(b.id)?.children[0]
      const cap = model?.userData.cap as THREE.Mesh | undefined
      if (!cap) continue
      cap.userData.up ??= cap.position.y
      cap.position.y = cap.userData.up - (pressed(b.id) ? (model!.userData.travel as number) : 0)
    }
    o.changed()
  }

  /** The button under the pointer (its whole box counts, so it's easy to hit), or null. */
  function buttonAt(e: PointerEvent): number | null {
    const r = o.dom.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), o.camera)
    const targets = buttons().map((b) => o.meshes.get(b.id)).filter((m): m is THREE.Object3D => !!m?.visible)
    return (raycaster.intersectObjects(targets, false)[0]?.object.userData.id as number | undefined) ?? null
  }

  // Capture, so a press on a button doesn't also start orbiting the camera.
  o.dom.addEventListener('pointerdown', (e) => {
    if (!o.playing() || e.button !== 0) return
    const id = buttonAt(e)
    if (id === null) return
    e.stopImmediatePropagation()
    e.preventDefault()
    held.add(id)
    show()
  }, { capture: true })
  o.dom.addEventListener('pointermove', (e) => { o.dom.style.cursor = o.playing() && !e.buttons && buttonAt(e) !== null ? 'pointer' : '' })
  addEventListener('pointerup', () => { if (held.size) { held.clear(); show() } })
  const typing = (e: KeyboardEvent) => !!(e.target as Element).closest?.('#code-panel, #properties, dialog, input, textarea, select')
  addEventListener('keydown', (e) => { if (e.code === 'KeyB' && !e.repeat && o.playing() && !typing(e)) { keyHeld = true; show() } })
  addEventListener('keyup', (e) => { if (e.code === 'KeyB' && keyHeld) { keyHeld = false; show() } })
  addEventListener('blur', () => { if (keyHeld || held.size) { keyHeld = false; held.clear(); show() } }) // a key or button let go in another window

  return {
    /** Each Push Button's GPIO pin, and whether it's pressed: for the program (SensorReadings.buttons). */
    pins: (): Record<number, boolean> => Object.fromEntries(buttons().filter((b) => b.gpio !== undefined).map((b) => [b.gpio!, pressed(b.id)])),
    /** Play stopped: every button pops back up. */
    /** A story's character presses every button (true: the visitor rings the doorbell), the nth from the left (typing a code), or lets go. */
    storyPress(on: boolean | number): void { if (on !== storyHeld) { storyHeld = on; show() } },
    reset(): void { held.clear(); keyHeld = storyHeld = false; o.dom.style.cursor = ''; show() },
  }
}

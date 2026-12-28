import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'

/** How far to drag (px) to turn a knob end to end, or push a joystick all the way over. */
const KNOB_DRAG = 160, STICK_DRAG = 50
/** How far a knob turns end to end (270°, like a real one) and a joystick tilts (each way). */
const KNOB_TURN = 1.5 * Math.PI, STICK_TILT = 0.45

/**
 * Turning Knobs and moving Joysticks while Play is on: drag a knob up or down to turn it (it stays where you leave it), or
 * drag a joystick around (it springs back to the middle when you let go). The program reads them through the MCP3008 chip.
 */
export function createDials(o: { dom: HTMLElement; camera: THREE.Camera; assembly: Assembly; meshes: Map<number, THREE.Object3D>; playing: () => boolean; changed: () => void }) {
  const value = new Map<number, { x: number; y: number }>() // a knob's value is x; a joystick's are x and y (0–1, 0.5 in the middle)
  const raycaster = new THREE.Raycaster()
  const dials = () => o.assembly.parts.filter((p) => p.type === 'knob' || p.type === 'joystick')
  const get = (id: number) => value.get(id) ?? { x: 0.5, y: 0.5 }
  let drag: { id: number; joystick: boolean; x0: number; y0: number; from: { x: number; y: number } } | null = null

  /** Turns each knob and tilts each stick to what it reads. */
  function show(): void {
    for (const p of dials()) {
      const model = o.meshes.get(p.id)?.children[0]
      const v = get(p.id)
      const cap = model?.userData.cap as THREE.Object3D | undefined
      if (cap) cap.rotation.y = (0.5 - v.x) * KNOB_TURN
      const stick = model?.userData.stick as THREE.Object3D | undefined
      if (stick) stick.rotation.set((0.5 - v.y) * 2 * STICK_TILT, 0, (0.5 - v.x) * 2 * STICK_TILT)
    }
    o.changed()
  }

  function dialAt(e: PointerEvent): number | null {
    const r = o.dom.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), o.camera)
    const targets = dials().map((p) => o.meshes.get(p.id)).filter((m): m is THREE.Object3D => !!m?.visible)
    return (raycaster.intersectObjects(targets, false)[0]?.object.userData.id as number | undefined) ?? null
  }
  const clamp = (v: number) => Math.max(0, Math.min(1, v))

  // Capture, so dragging a dial doesn't also turn the camera.
  o.dom.addEventListener('pointerdown', (e) => {
    if (!o.playing() || e.button !== 0) return
    const id = dialAt(e)
    if (id === null) return
    e.stopImmediatePropagation()
    e.preventDefault()
    drag = { id, joystick: o.assembly.parts.find((p) => p.id === id)?.type === 'joystick', x0: e.clientX, y0: e.clientY, from: get(id) }
  }, { capture: true })
  addEventListener('pointermove', (e) => {
    if (!drag) { o.dom.style.cursor = o.playing() && !e.buttons && e.target === o.dom && dialAt(e) !== null ? 'grab' : o.dom.style.cursor === 'grab' ? '' : o.dom.style.cursor; return }
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0
    value.set(drag.id, drag.joystick
      ? { x: clamp(0.5 + dx / (2 * STICK_DRAG)), y: clamp(0.5 - dy / (2 * STICK_DRAG)) } // up is +y, like a game controller
      : { x: clamp(drag.from.x - dy / KNOB_DRAG), y: 0.5 }) // drag up to turn it up
    show()
  })
  const letGo = () => {
    if (!drag) return
    if (drag.joystick) value.delete(drag.id) // springs back to the middle
    drag = null
    show()
  }
  addEventListener('pointerup', letGo)
  addEventListener('blur', letGo)

  return {
    /** What the MCP3008's channels read (a joystick's y is on the channel after its x), or null with no chip. */
    analog(): Record<number, number> | null {
      if (!o.assembly.parts.some((p) => p.type === 'adc')) return null
      const out: Record<number, number> = {}
      for (const p of dials()) {
        if (p.channel === undefined) continue
        const v = get(p.id)
        out[p.channel] = Math.round(v.x * 1000) / 1000
        if (p.type === 'joystick') out[p.channel + 1] = Math.round(v.y * 1000) / 1000
      }
      return out
    },
    /** Play stopped: joysticks go back to the middle (knobs stay where they were turned). */
    reset(): void {
      drag = null
      for (const p of dials()) if (p.type === 'joystick') value.delete(p.id)
      o.dom.style.cursor = ''
      show()
    },
  }
}

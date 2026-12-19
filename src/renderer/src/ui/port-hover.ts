import * as THREE from 'three'
import type { Assembly, Part, WireEnd } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { PINOUT, type PortInfo } from '../parts/servo-pi'
import { pinTop, type Cables, type PlugInfo } from '../electricity/cables'
import { GLOW, Glow } from './glow'

/**
 * The Servo Pi and its wires, up close (Select tool only):
 * - Hovering lights up the port, chip or pin under the mouse and shows what it is.
 * - Every wire has a plug at both ends. Hover a plug and click it to unplug that end: it hangs loose.
 * - Click a loose plug to pick it up, then click a gold GPIO pin (Pi end) or its motor (motor end) to plug it in.
 *   Click empty space or press Esc to let go of it.
 * Returns the click handler, which the build tool calls before its own, and whether the mouse is on a plug or port.
 */
export function setupPortHover(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement, assembly: Assembly,
  meshes: Map<number, THREE.Object3D>, cables: Cables, isActive: () => boolean, onWire: () => void): { click: (e: PointerEvent) => boolean; busy: () => boolean } {
  const label = document.getElementById('hover-label')!
  const glow = new Glow(scene)
  const ray = new THREE.Raycaster()
  const mouse = new THREE.Vector2()
  const carryPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) // the height a held plug floats at

  const marker = new THREE.Mesh(undefined, GLOW.port)
  marker.matrixAutoUpdate = false
  marker.raycast = () => {}
  marker.visible = false
  scene.add(marker)
  const hide = () => { glow.clear(); label.hidden = true; marker.visible = false }

  function aimAt(e: PointerEvent): void {
    const rect = dom.getBoundingClientRect()
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
  }

  /** The port, chip or pin under the mouse on any Servo Pi. */
  function portUnder(): { target: THREE.Object3D; info: PortInfo } | null {
    // Only the boards' models (the part's own invisible click box would always be hit first).
    const boards = assembly.parts.filter((p) => p.type === 'pi').flatMap((p) => meshes.get(p.id)?.visible ? meshes.get(p.id)!.children : [])
    const hit = ray.intersectObjects(boards, true).find((h) => h.object instanceof THREE.Mesh) // outlines are lines, which "hit" from far away
    let target: THREE.Object3D | null = hit?.object ?? null
    while (target && !target.userData.port) target = target.parent
    return target ? { target, info: target.userData.port as PortInfo } : null
  }
  const plugUnder = () => ray.intersectObjects(cables.plugs(), false)[0]?.object ?? null
  /** Is the mouse over this motor (any part of it)? */
  const overMotor = (motor: Part) => { const m = meshes.get(motor.id); return !!m && ray.intersectObject(m, true).some((h) => h.object instanceof THREE.Mesh) }

  function showLabel(e: PointerEvent, title: string, sub: string): void {
    const rect = dom.getBoundingClientRect()
    label.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
      Object.assign(document.createElement('span'), { className: 'sub', textContent: sub }))
    label.style.left = `${e.clientX - rect.left}px`
    label.style.top = `${e.clientY - rect.top}px`
    label.hidden = false
  }

  const motorName = (motor: Part) => `${CATALOG.motor.name} #${motor.id}`
  const wireName = (motor: Part, end: WireEnd) => `${end === 'forward' ? 'Red' : 'Black'} wire · ${motorName(motor)}`
  const gpioOf = (pin: number) => (PINOUT[pin].startsWith('GPIO') ? Number(PINOUT[pin].slice(4)) : null)
  const partOf = (id: number) => assembly.parts.find((p) => p.id === id)
  const isIn = (w: PlugInfo, motor: Part) => (w.side === 'pi' ? assembly.piEndIn(motor, w.end) : assembly.motorEndIn(motor, w.end))
  const otherIn = (w: PlugInfo, motor: Part) => (w.side === 'pi' ? assembly.motorEndIn(motor, w.end) : assembly.piEndIn(motor, w.end))
  const held = () => {
    const c = cables.carry, motor = c && partOf(c.motorId)
    if (c && !motor) cables.carry = null // its motor was deleted
    return c && motor ? { ...c, motor } : null
  }

  function hover(e: PointerEvent): void {
    aimAt(e)
    const holding = held()
    hide()
    if (holding) {
      ray.ray.intersectPlane(carryPlane, cables.carry!.point) // the held plug follows the mouse
      if (holding.side === 'motor') {
        const over = overMotor(holding.motor)
        if (over) glow.show(meshes.get(holding.motor.id)!, GLOW.hover)
        return showLabel(e, wireName(holding.motor, holding.end), over ? `Click to plug this end into ${motorName(holding.motor)}` : `Click ${motorName(holding.motor)} to plug this end back in · click empty space to let go`)
      }
    } else {
      // A plug under the mouse wins over the pin below it: show exactly which end a click would unplug.
      const plug = plugUnder()
      if (plug) {
        const w = plug.userData.wire as PlugInfo, motor = partOf(w.motorId)!
        glow.show(plug, GLOW.hover)
        const where = w.side === 'pi' ? 'Servo Pi end' : 'motor end'
        if (!isIn(w, motor)) return showLabel(e, wireName(motor, w.end), `Loose ${where} · click to pick it up and plug it in`)
        if (!otherIn(w, motor)) return showLabel(e, wireName(motor, w.end), 'The other end is loose: plug it in first')
        return showLabel(e, wireName(motor, w.end), `Click to unplug the ${where}`)
      }
    }
    const port = portUnder()
    if (!port) {
      if (holding) showLabel(e, wireName(holding.motor, holding.end), 'Click a gold GPIO pin to plug this end in · click empty space to let go')
      return
    }
    const { target, info } = port
    // A pin is too thin to see lit up, so its whole (invisible) pin-sized hit box is drawn as a blue cube.
    if (info.pin) {
      marker.geometry = (target as THREE.Mesh).geometry
      marker.matrix.copy(target.matrixWorld)
      marker.visible = true
    }
    glow.show(target, GLOW.port)
    if (!info.pin) return showLabel(e, info.name, info.detail)
    const gpio = gpioOf(info.pin)
    if (holding) return showLabel(e, info.name, gpio === null ? 'Motor wires go on gold GPIO pins: this one has no signal for your code to switch' : 'Click to plug this end in here')
    const on = gpio === null ? null : assembly.wireAt(gpio)
    showLabel(e, info.name, on ? `${wireName(on.motor, on.end)} (${on.end})` : info.detail)
  }

  dom.addEventListener('pointerleave', hide)
  // Capture phase, so this runs before the build tool's own hover and can tell it the mouse is taken.
  dom.addEventListener('pointermove', (e) => {
    if (!isActive() || e.buttons) return hide() // not while dragging the camera or simulating
    hover(e)
  }, { capture: true })

  /** Let go of the plug in your hand: that end stays unplugged and hangs loose. */
  function drop(): void {
    cables.carry = null
    hide()
    onWire()
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cables.carry) drop() })

  const busy = () => !label.hidden || !!cables.carry
  return { busy, click: (e: PointerEvent) => {
    if (!isActive()) return false
    aimAt(e)
    const holding = held()
    if (holding) {
      if (holding.side === 'motor') {
        if (overMotor(holding.motor)) assembly.attachWire(holding.motor, holding.end)
        drop()
        return true
      }
      const port = portUnder()
      const gpio = port?.info.pin ? gpioOf(port.info.pin) : null
      if (port?.info.pin && gpio === null) return true // not a signal pin: keep holding (the label explains why)
      if (gpio !== null) assembly.plugWire(holding.motor, holding.end, gpio)
      drop() // the cables redraw next frame; the label comes back on the next mouse move
      return true
    }
    const plug = plugUnder()
    if (!plug) return false
    const w = plug.userData.wire as PlugInfo, motor = partOf(w.motorId)!
    if (isIn(w, motor)) {
      if (!otherIn(w, motor)) return true // can't pull out both ends: the wire would be lying nowhere
      if (w.side === 'pi') assembly.unplugWire(motor, w.end); else assembly.detachWire(motor, w.end)
      onWire()
      hide()
      return true
    }
    // Pick up a loose plug. It floats a little above the header (Pi end) or where it lies (motor end).
    const pi = assembly.parts.find((p) => p.type === 'pi')
    const top = w.side === 'pi' ? (pi && pinTop(meshes.get(pi.id)!, 1))?.y ?? 0 : plug.getWorldPosition(new THREE.Vector3()).y
    carryPlane.constant = -(top + 0.012)
    cables.carry = { ...w, point: new THREE.Vector3() }
    ray.ray.intersectPlane(carryPlane, cables.carry.point)
    onWire()
    hover(e)
    return true
  } }
}

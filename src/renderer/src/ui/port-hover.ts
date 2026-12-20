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
 * - Click a loose plug to pick it up, then click a gold GPIO pin or a Motor Driver's OUT terminal (Pi end), or its
 *   motor (motor end), to plug it in.
 * Motor Drivers light up their terminals and pins the same way.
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
  // While a plug is in hand: every free place it can go, lit up in teal.
  const spots = new THREE.Group()
  const spotMat = new THREE.MeshBasicMaterial({ color: 0x2ee6c8, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  scene.add(spots)
  const hide = () => { glow.clear(); label.hidden = true; marker.visible = false; spots.clear() }

  function aimAt(e: PointerEvent): void {
    const rect = dom.getBoundingClientRect()
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
  }

  /** The port, chip or pin under the mouse on any Servo Pi or Motor Driver, and the board it's on. */
  function portUnder(): { target: THREE.Object3D; info: PortInfo; board: Part } | null {
    // Only the boards' models (the part's own invisible click box would always be hit first).
    const boards = assembly.parts.filter((p) => p.type === 'pi' || p.type === 'driver').flatMap((p) => meshes.get(p.id)?.visible ? meshes.get(p.id)!.children : [])
    const hit = ray.intersectObjects(boards, true).find((h) => h.object instanceof THREE.Mesh) // outlines are lines, which "hit" from far away
    let target: THREE.Object3D | null = hit?.object ?? null
    while (target && !target.userData.port) target = target.parent
    let owner: THREE.Object3D | null = target
    while (owner && owner.userData.id === undefined) owner = owner.parent
    const board = owner && partOf(owner.userData.id as number)
    return target && board ? { target, info: target.userData.port as PortInfo, board } : null
  }
  /** The GPIO a motor wire plugged here would be driven by: a Pi signal pin no driver uses, or a driver's OUT terminal. */
  function gpioAt(port: { info: PortInfo; board: Part }): number | null {
    if (port.info.terminal) {
      const pins = assembly.driverPins(port.board.id)
      return pins ? pins[port.info.terminal.channel][port.info.terminal.out === 1 ? 'forward' : 'backward'] : null
    }
    const gpio = port.info.pin ? gpioOf(port.info.pin) : null
    return gpio !== null && !assembly.terminalFor(gpio) ? gpio : null
  }
  /** On the Servo Pi: the driver signal wire on this pin, if any, as a label line. */
  function signalOn(pin: number): string | null {
    const gpio = gpioOf(pin), t = gpio === null ? null : assembly.terminalFor(gpio)
    if (t) return `Signal wire to ${CATALOG.driver.name} #${t.driver.id} (IN${(t.channel === 'A' ? 0 : 2) + t.out}, channel ${t.channel})`
    const powering = assembly.powerDriver()
    if (pin === 2 && powering) return `Power comes in here from ${CATALOG.driver.name} #${powering.id}`
    const slot = [6, 9, 14, 20, 25, 30, 34, 39].indexOf(pin)
    const grounded = assembly.parts.find((p) => p.type === 'driver' && p.slot === slot && assembly.driverPins(p.id))
    if (slot >= 0 && grounded) return `Ground wire to ${CATALOG.driver.name} #${grounded.id}`
    return null
  }
  /** Label for a Motor Driver's terminal or signal pin, which depends on the pins the driver was given. */
  function driverDetail(info: PortInfo, board: Part): string {
    const pins = assembly.driverPins(board.id)
    if (!pins) return assembly.hasPi() ? 'Extra driver: the Servo Pi can only run 4' : 'Add a Servo Pi to wire this driver to'
    if (info.terminal) {
      const gpio = pins[info.terminal.channel][info.terminal.out === 1 ? 'forward' : 'backward']
      const on = assembly.wireAt(gpio)
      return `The ${info.terminal.out === 1 ? 'red' : 'black'} motor wire goes here · run by GPIO ${gpio}${on ? ` · ${wireName(on.motor, on.end)}` : ''}`
    }
    if (info.signal !== undefined && info.signal < 4) {
      const gpio = [pins.A.forward, pins.A.backward, pins.B.forward, pins.B.backward][info.signal]
      return `${info.detail} · from GPIO ${gpio} (pin ${PINOUT.indexOf(`GPIO${gpio}`)})`
    }
    return info.detail
  }
  const plugUnder = () => cables.plugAt(ray)
  /** Lights up every pin and OUT slot a held Pi-end plug could go in: ones with a signal for code, and no other wire. */
  function showSpots(motor: Part, end: WireEnd): void {
    for (const board of assembly.parts.filter((p) => p.type === 'pi' || p.type === 'driver')) {
      const mesh = meshes.get(board.id)
      if (!mesh?.visible) continue
      mesh.updateWorldMatrix(true, true)
      mesh.traverse((o) => {
        const info = o.userData.port as PortInfo | undefined
        if (!(o instanceof THREE.Mesh) || !info || !(info.pin || info.terminal)) return
        const gpio = gpioAt({ info, board })
        const on = gpio === null ? null : assembly.wireAt(gpio)
        if (gpio === null || (on && !(on.motor === motor && on.end === end))) return
        const spot = new THREE.Mesh(o.geometry, spotMat)
        spot.matrixAutoUpdate = false
        spot.matrix.copy(o.matrixWorld)
        spot.raycast = () => {}
        spots.add(spot)
      })
    }
  }
  /** Is the mouse over this motor (any part of it)? */
  const overMotor = (motor: Part) => { const m = meshes.get(motor.id); return !!m && ray.intersectObject(m, true).some((h) => h.object instanceof THREE.Mesh) }

  function showLabel(e: PointerEvent, title: string, sub: string): void {
    const rect = dom.getBoundingClientRect()
    label.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
      Object.assign(document.createElement('span'), { className: 'sub', textContent: sub }))
    label.hidden = false
    // Beside the mouse, but pushed back inside the view near its edges (14 px is the label's offset from the mouse).
    label.style.left = `${Math.max(0, Math.min(e.clientX - rect.left, rect.width - label.offsetWidth - 22))}px`
    const y = e.clientY - rect.top
    label.style.top = `${y + label.offsetHeight + 22 > rect.height ? y - label.offsetHeight - 28 : y}px`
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
        glow.show(meshes.get(holding.motor.id)!, GLOW.hover) // the only place this end can go
        return showLabel(e, wireName(holding.motor, holding.end), over ? `Click to plug this end into ${motorName(holding.motor)}` : `Click ${motorName(holding.motor)} to plug this end back in · click empty space to let go`)
      }
      showSpots(holding.motor, holding.end)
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
      if (holding) showLabel(e, wireName(holding.motor, holding.end), 'Click a gold pin or a Motor Driver\'s green OUT slot to plug it in · click empty space to let go')
      return
    }
    const { target, info, board } = port
    // A pin is too thin to see lit up, so its whole (invisible) pin-sized hit box is drawn as a blue cube.
    if (info.pin || info.signal !== undefined || info.terminal) {
      marker.geometry = (target as THREE.Mesh).geometry
      marker.matrix.copy(target.matrixWorld)
      marker.visible = true
    }
    glow.show(target, GLOW.port)
    const onDriver = board.type === 'driver'
    if (holding) {
      const gpio = gpioAt(port)
      if (gpio !== null) return showLabel(e, info.name, `Click to plug this end in here (GPIO ${gpio})`)
      const why = info.pin && gpioOf(info.pin) !== null ? 'A Motor Driver uses this pin. Plug the motor into the driver instead'
        : 'Motor wires can\'t go here. Use a gold pin or a Motor Driver\'s green OUT slot'
      return showLabel(e, info.name, why)
    }
    if (onDriver) return showLabel(e, info.name, driverDetail(info, board))
    if (!info.pin) return showLabel(e, info.name, info.detail)
    const gpio = gpioOf(info.pin)
    const on = gpio === null ? null : assembly.wireAt(gpio)
    showLabel(e, info.name, signalOn(info.pin) ?? (on ? `${wireName(on.motor, on.end)} (${on.end})` : info.detail))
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
      const gpio = port ? gpioAt(port) : null
      if (port && gpio === null && (port.info.pin || port.info.terminal || port.info.signal !== undefined)) return true // not a place for it: keep holding (the label explains why)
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

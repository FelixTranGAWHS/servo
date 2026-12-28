import * as THREE from 'three'
import { isLed, onOnePin, onRelay, type Assembly, type Part, type WireEnd } from '../parts/assembly'
import { physicalPin } from '../parts/servo-pi'

const WHITE = new THREE.Color(0xffffff)
const NEON = 3 // how bright a lit LED is: the 3D view's bloom (ui/scene.ts) makes anything past 2.5 glow

// Each motor has two wires: red from its forward terminal, black from its backward terminal. Their other ends plug into
// the GPIO pins the motor is driven by, just like Motor(forward=17, backward=18) in code; or, when a Motor Driver uses
// those pins, into that driver's OUT1/OUT2 screw terminals (the safe way: see electricity/power.ts). Every motor wire
// has a plug at both ends that students unplug and plug back in (see ui/port-hover.ts).
// Also drawn here, but fixed in place: each Motor Driver's signal wires to the Servo Pi, the battery's power lead, and
// each LED's two wires (its GPIO pin and a ground pin), each Distance Sensor's four (5V, trigger, echo, ground), and each
// Color Sensor's four (3V3, and the I2C pins SDA and SCL that every I2C sensor shares, and ground).
// LEDs light up here too, when their pin is on.

const RADIUS = 0.0011
const COLORS: Record<WireEnd, number> = { forward: 0xe53935, backward: 0x2b2b2b }
const SIGNAL_COLORS = [0xff9f1c, 0xffd43b, 0x2fbf71, 0x4f7cff, 0xe53935, 0x2b2b2b] // IN1–IN4, 5V, GND, like a rainbow jumper set
const GND_PINS = [6, 9, 14, 20, 25, 30, 34, 39] // one ground pin per driver
const piPlugGeo = new THREE.BoxGeometry(0.0028, 0.0068, 0.0028) // a jumper-wire plug, standing up on its pin
const motorPlugGeo = new THREE.BoxGeometry(0.0034, 0.0034, 0.0042) // the small connector at the motor's terminal
const leadPlugGeo = new THREE.BoxGeometry(0.0045, 0.004, 0.0045)
// Wires and plugs are a few millimeters thick: too small to click. Each gets a bigger invisible shape that catches the mouse.
const HIT_RADIUS = 0.004
const hitMat = new THREE.MeshBasicMaterial({ visible: false })
const plugHitGeo = new THREE.BoxGeometry(0.008, 0.01, 0.008)

/** Which end of a wire: the one at the Servo Pi pin (or driver terminal), or the one at the motor. */
export type Side = 'pi' | 'motor'
/** Clickable plugs carry this in userData.wire. */
export interface PlugInfo { motorId: number; end: WireEnd; side: Side }
interface Cable { tube: THREE.Mesh; hit: THREE.Mesh; plugs: Record<Side, THREE.Mesh>; key: string }
/** A fixed wire: no clicking, just drawn. */
interface Strand { tube: THREE.Mesh; plugs: THREE.Mesh[]; key: string }
/** A plug the student picked up: it follows the mouse. */
export interface Carry extends PlugInfo { point: THREE.Vector3 }

/** What's flowing, for lighting up wires: each motor's power, each GPIO pin's value, and the battery current. */
export interface Flow { power: (motor: Part) => number; pin: (gpio: number) => number; amps: number }

export class Cables {
  carry: Carry | null = null
  private cables = new Map<string, Cable>() // "motorId:forward"
  private strands = new Map<string, Strand>() // "sig:driverId:0", "lead:0" …
  private group = new THREE.Group()
  private assembly: Assembly
  private meshes: Map<number, THREE.Object3D>

  constructor(scene: THREE.Scene, assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
    this.assembly = assembly
    this.meshes = meshes
    scene.add(this.group)
  }

  /**
   * The motor-wire plug a ray points at: aimed at a plug, that plug; aimed anywhere along a wire, its nearer end.
   * Plugs have userData.wire: PlugInfo.
   */
  plugAt(ray: THREE.Raycaster): THREE.Object3D | null {
    const visible = [...this.cables.values()].filter((c) => c.tube.visible)
    const hits = ray.intersectObjects(visible.flatMap((c) => [c.plugs.pi, c.plugs.motor, c.hit]), true)
    // Hit areas overlap where wires run side by side: take the plug or wire whose real middle is closest to the mouse.
    let best: THREE.Object3D | null = null, bestDist = Infinity
    for (const h of hits) {
      const cable = visible.find((c) => c.hit === h.object)
      const plug = cable ? null : h.object.userData.wire ? h.object : h.object.parent!
      const points = cable ? (cable.hit.geometry as THREE.TubeGeometry).parameters.path.getPoints(20) : [plug!.position]
      const dist = Math.min(...points.map((q) => ray.ray.distanceSqToPoint(q)))
      if (dist >= bestDist) continue
      bestDist = dist
      const near = (p: THREE.Object3D) => p.position.distanceToSquared(h.point)
      best = plug ?? (near(cable!.plugs.pi) < near(cable!.plugs.motor) ? cable!.plugs.pi : cable!.plugs.motor)
    }
    return best
  }

  /** Call every frame: re-routes wires whose ends moved, and lights up wires that carry current. */
  update(flow: Flow): void {
    const pi = this.assembly.parts.find((p) => p.type === 'pi') // shortcut: wires go to the first Servo Pi only; fine until builds have two
    const piMesh = pi && this.meshes.get(pi.id)
    piMesh?.updateWorldMatrix(true, true)
    const seen = new Set<string>()
    if (piMesh) {
      this.motorWires(piMesh, flow, seen)
      this.signalWires(piMesh, flow, seen)
      this.batteryLead(piMesh, flow, seen)
      this.ledWires(piMesh, flow, seen)
      this.rgbWires(piMesh, flow, seen)
      this.adcWires(piMesh, seen)
      this.oledWires(piMesh, seen)
      this.relayWires(seen)
      this.sensorWires(piMesh, seen)
      this.colorWires(piMesh, seen)
    }
    // An LED glows as brightly as its pin is on (PWM dims it), and only while the Servo Pi has power.
    for (const led of this.assembly.parts) {
      const model = isLed(led.type) ? this.meshes.get(led.id)?.children[0] : undefined
      const lens = model?.userData.lens as THREE.Mesh | undefined
      const on = piMesh && led.gpio !== undefined ? flow.pin(led.gpio) : 0
      if (lens) {
        // Every color glows equally bright (red looks far darker than green at the same strength), past the bloom's threshold.
        const m = lens.material as THREE.MeshStandardMaterial, e = m.emissive
        m.emissiveIntensity = on * NEON / (0.2126 * e.r + 0.7152 * e.g + 0.0722 * e.b)
        m.opacity = on > 0 ? 1 : 0.85 // lit, the white behind it mustn't show through and pale it
      }
      if (model?.userData.core) (model.userData.core as THREE.Mesh).visible = on > 0
    }
    // An RGB LED glows the mix of its three pins (each one's brightness), so red + blue looks purple.
    for (const p of this.assembly.parts.filter((q) => q.type === 'rgb')) {
      const model = this.meshes.get(p.id)?.children[0]
      const lens = model?.userData.lens as THREE.Mesh | undefined
      if (!lens) continue
      const [r, g, b] = [p.red, p.green, p.blue].map((n) => (piMesh && n !== undefined ? flow.pin(n) : 0))
      const m = lens.material as THREE.MeshStandardMaterial, on = Math.max(r, g, b)
      if (on > 0) m.emissive.setRGB(r / on, g / on, b / on)
      m.emissiveIntensity = on > 0 ? on * NEON / (0.2126 * m.emissive.r + 0.7152 * m.emissive.g + 0.0722 * m.emissive.b) : 0
      m.opacity = on > 0 ? 1 : 0.85
      const core = model!.userData.core as THREE.Mesh | undefined
      if (core) { core.visible = on > 0; if (on > 0) (core.material as THREE.MeshBasicMaterial).color.setRGB(r / on, g / on, b / on).lerp(WHITE, 0.6) }
    }
    // A Buzzer's body shakes while it beeps, so you can see it too (school computers often have no speakers).
    for (const buzzer of this.assembly.parts.filter((p) => p.type === 'buzzer')) {
      const body = this.meshes.get(buzzer.id)?.children[0]?.userData.body as THREE.Mesh | undefined
      const on = piMesh && buzzer.gpio !== undefined && flow.pin(buzzer.gpio) > 0
      body?.scale.set(1, on ? 1 + 0.06 * Math.sin(performance.now() / 9) : 1, 1)
    }
    for (const [id, cable] of this.cables) {
      if (seen.has(id)) continue
      this.group.remove(cable.tube, cable.hit, cable.plugs.pi, cable.plugs.motor)
      cable.tube.geometry.dispose()
      cable.hit.geometry.dispose()
      this.cables.delete(id)
    }
    for (const [id, strand] of this.strands) {
      if (seen.has(id)) continue
      this.group.remove(strand.tube, ...strand.plugs)
      strand.tube.geometry.dispose()
      this.strands.delete(id)
    }
  }

  private motorWires(piMesh: THREE.Object3D, flow: Flow, seen: Set<string>): void {
    for (const motor of this.assembly.parts) {
      const motorMesh = this.meshes.get(motor.id)
      const model = motorMesh?.children[0]
      const terminals = model?.userData.terminals as Record<WireEnd, THREE.Vector3> | undefined
      if (!model || !terminals || !motor.pins) continue
      motorMesh!.updateWorldMatrix(true, true)
      const p = this.assembly.isPlugged(motor) ? flow.power(motor) : 0
      for (const end of ['forward', 'backward'] as const) {
        const socket = this.socket(piMesh, motor.pins[end])
        if (!socket) continue
        const id = `${motor.id}:${end}`
        seen.add(id)
        const held = this.carry?.motorId === motor.id && this.carry.end === end ? this.carry.side : null
        const piIn = this.assembly.piEndIn(motor, end), motorIn = this.assembly.motorEndIn(motor, end)
        const terminal = model.localToWorld(terminals[end].clone())
        // Where each end is: plugged in, in the student's hand, or hanging loose next to whatever still holds the wire.
        const motorEnd = held === 'motor' ? this.carry!.point.clone()
          : motorIn ? terminal
          : socket.obj.localToWorld(new THREE.Vector3(0, -0.006, -0.011)) // fallen off the edge
        const piEnd = held === 'pi' ? this.carry!.point.clone()
          : piIn ? socket.at
          : model.localToWorld(terminals[end].clone().add(new THREE.Vector3(end === 'forward' ? -0.006 : 0.006, -0.004, -0.028)))
        const curve = !piIn && !held ? droop(motorEnd, piEnd) : !motorIn && !held ? arc(piEnd, motorEnd) : arc(motorEnd, piEnd)

        const cable = this.cable(id, motor.id, end)
        const visible = motorMesh!.visible && piMesh.visible && socket.mesh.visible
        cable.tube.visible = cable.hit.visible = cable.plugs.pi.visible = cable.plugs.motor.visible = visible
        const key = [...motorEnd.toArray(), ...piEnd.toArray()].map((v) => v.toFixed(4)).join()
        if (key !== cable.key) {
          cable.key = key
          cable.tube.geometry.dispose()
          cable.tube.geometry = new THREE.TubeGeometry(curve, 40, RADIUS, 6)
          cable.hit.geometry.dispose()
          cable.hit.geometry = new THREE.TubeGeometry(curve, 20, HIT_RADIUS, 5)
          cable.plugs.pi.position.copy(piEnd).add(new THREE.Vector3(0, 0.0034, 0))
          cable.plugs.pi.quaternion.identity()
          cable.plugs.motor.position.copy(motorEnd)
          cable.plugs.motor.quaternion.identity()
          // A loose or held end: its plug points the way the wire runs, with the wire going into its back.
          if (!piIn || held === 'pi') onWireEnd(cable.plugs.pi, curve, piEnd, Y, 0.0034)
          if (!motorIn || held === 'motor') onWireEnd(cable.plugs.motor, curve, motorEnd, Z, 0.0021)
        }
        // Current flows through the wire whose pin is switched on: it glows warm yellow.
        const on = end === 'forward' ? Math.max(p, 0) : Math.max(-p, 0)
        ;(cable.tube.material as THREE.MeshStandardMaterial).emissiveIntensity = on * 1.2
      }
    }
  }

  /** Each Motor Driver's signal wires: IN1–IN4 to its GPIO pins, GND to a ground pin, and (the battery's driver) 5V to pin 2. */
  private signalWires(piMesh: THREE.Object3D, flow: Flow, seen: Set<string>): void {
    const powering = this.assembly.powerDriver()
    for (const driver of this.assembly.parts) {
      const pins = driver.type === 'driver' ? this.assembly.driverPins(driver.id) : null
      const mesh = this.meshes.get(driver.id)
      const signals = mesh?.children[0]?.children[1]?.userData.signals as THREE.Object3D[] | undefined
      if (!pins || !mesh || !signals) continue
      mesh.updateWorldMatrix(true, true)
      const gpios = [pins.A.forward, pins.A.backward, pins.B.forward, pins.B.backward]
      const targets = [...gpios.map(physicalPin), driver === powering ? 2 : null, GND_PINS[driver.slot!]]
      targets.forEach((pin, k) => {
        if (pin === null) return
        const top = pinTop(piMesh, pin)
        if (!top) return
        const from = signals[k].localToWorld(new THREE.Vector3(0, 0.0031, 0))
        const id = `sig:${driver.id}:${k}`
        seen.add(id)
        const glow = k < 4 ? flow.pin(gpios[k]) : k === 4 ? Math.min(1, flow.amps) * 0.6 : 0
        this.strand(id, SIGNAL_COLORS[k], from, top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, glow)
      })
    }
  }

  /** The battery's red and black lead: to the first Motor Driver's power terminal, or else to the Servo Pi's power in. */
  private batteryLead(piMesh: THREE.Object3D, flow: Flow, seen: Set<string>): void {
    const battery = this.assembly.battery()
    const mesh = battery && this.meshes.get(battery.id)
    const lead = mesh?.children[0]?.children[1]?.userData.lead as THREE.Vector3 | undefined
    if (!battery || !mesh || !lead) return
    const driver = this.assembly.powerDriver()
    const targetMesh = driver ? this.meshes.get(driver.id)! : piMesh
    const target = driver ? targetMesh.children[0]?.children[1]?.userData.power as THREE.Object3D | undefined : findPort(piMesh, (port) => !!port.power)
    if (!target) return
    mesh.updateWorldMatrix(true, true)
    targetMesh.updateWorldMatrix(true, true)
    const from = mesh.children[0].children[1].localToWorld(lead.clone())
    const to = driver ? target.localToWorld((target.userData.plugAt as THREE.Vector3).clone()) : target.localToWorld(new THREE.Vector3(0, 0, 0.004))
    // Two wires side by side, each a little off the middle line.
    const side = to.clone().sub(from).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(0.0014)
    const on = battery.off ? 0 : Math.min(1, flow.amps / 1.5)
    for (const [k, color, s] of [[0, 0xe53935, 1], [1, 0x2b2b2b, -1]] as const) {
      const id = `lead:${k}`
      seen.add(id)
      const shift = side.clone().multiplyScalar(s)
      this.strand(id, color, from.clone().add(shift), to.clone().add(shift), [leadPlugGeo], mesh.visible && targetMesh.visible, k === 0 ? on : 0)
    }
  }

  /** Each LED's, Push Button's and Buzzer's yellow signal wire to its GPIO pin and black wire to a ground pin (the far end of the header, away from the drivers'). */
  private ledWires(piMesh: THREE.Object3D, flow: Flow, seen: Set<string>): void {
    this.assembly.parts.filter((p) => onOnePin(p.type) && p.gpio !== undefined).forEach((led, k) => {
      const mesh = this.meshes.get(led.id)
      const model = mesh?.children[0]
      const pins = model?.userData.pins as { signal: THREE.Vector3; ground: THREE.Vector3 } | undefined
      if (!mesh || !model || !pins) return
      mesh.updateWorldMatrix(true, true)
      for (const [end, color, pin, glow] of [['signal', 0xffd43b, physicalPin(led.gpio!), flow.pin(led.gpio!)], ['ground', 0x2b2b2b, GND_PINS[7 - (k % 4)], 0]] as const) {
        const top = pinTop(piMesh, pin)
        if (!top) continue
        const id = `led:${led.id}:${end}`
        seen.add(id)
        this.strand(id, color, model.localToWorld(pins[end].clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, glow)
      }
    })
  }

  /** Each RGB LED's red, green and blue wires to their GPIO pins, and a black wire from its long leg to a ground pin. */
  private rgbWires(piMesh: THREE.Object3D, flow: Flow, seen: Set<string>): void {
    this.assembly.parts.filter((p) => p.type === 'rgb' && p.red !== undefined).forEach((led, k) => {
      const mesh = this.meshes.get(led.id)
      const model = mesh?.children[0]
      const pins = model?.userData.pins as Record<'red' | 'green' | 'blue' | 'ground', THREE.Vector3> | undefined
      if (!mesh || !model || !pins) return
      mesh.updateWorldMatrix(true, true)
      const wires = [['red', 0xe53935, led.red!], ['green', 0x2fbf71, led.green!], ['blue', 0x3b82f6, led.blue!]] as const
      for (const [end, color, gpio] of wires) {
        const top = pinTop(piMesh, physicalPin(gpio))
        if (!top) continue
        seen.add(`rgb:${led.id}:${end}`)
        this.strand(`rgb:${led.id}:${end}`, color, model.localToWorld(pins[end].clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, flow.pin(gpio))
      }
      const top = pinTop(piMesh, GND_PINS[k % 4])
      if (top) { seen.add(`rgb:${led.id}:ground`); this.strand(`rgb:${led.id}:ground`, 0x2b2b2b, model.localToWorld(pins.ground.clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, 0) }
    })
  }

  /**
   * The MCP3008 chip's six wires to the Pi's SPI pins (power, clock, MISO, MOSI, chip select, ground), and each Knob's and
   * Joystick's signal wires to the chip's channels. shortcut: a knob's own 3V3 and ground wires aren't drawn; add them if students ask.
   */
  private adcWires(piMesh: THREE.Object3D, seen: Set<string>): void {
    const chip = this.assembly.parts.find((p) => p.type === 'adc')
    const chipMesh = chip && this.meshes.get(chip.id)
    const chipModel = chipMesh?.children[0]
    const chipPins = chipModel?.userData.pins as Record<string, THREE.Vector3> | undefined
    if (!chip || !chipMesh || !chipModel || !chipPins) return
    chipMesh.updateWorldMatrix(true, true)
    const spi = [['vdd', 0xe53935, 17], ['clk', 0xff9f1c, 23], ['miso', 0x2fbf71, 21], ['mosi', 0x3b82f6, 19], ['cs', 0xb06ad9, 24], ['gnd', 0x2b2b2b, 25]] as const
    for (const [end, color, pin] of spi) {
      const top = pinTop(piMesh, pin)
      if (!top) continue
      seen.add(`adc:${end}`)
      this.strand(`adc:${end}`, color, chipModel.localToWorld(chipPins[end].clone()), top, [piPlugGeo, piPlugGeo], chipMesh.visible && piMesh.visible, 0)
    }
    for (const dial of this.assembly.parts.filter((p) => (p.type === 'knob' || p.type === 'joystick' || p.type === 'moisture') && p.channel !== undefined)) {
      const mesh = this.meshes.get(dial.id)
      const model = mesh?.children[0]
      const pins = model?.userData.pins as Record<string, THREE.Vector3> | undefined
      if (!mesh || !model || !pins) continue
      mesh.updateWorldMatrix(true, true)
      const ends: [string, number][] = dial.type !== 'joystick' ? [['signal', dial.channel!]] : [['x', dial.channel!], ['y', dial.channel! + 1]]
      for (const [end, channel] of ends) {
        const at = chipPins[`ch${channel}`]
        if (!at) continue
        seen.add(`dial:${dial.id}:${end}`)
        this.strand(`dial:${dial.id}:${end}`, 0xffd43b, model.localToWorld(pins[end].clone()), chipModel.localToWorld(at.clone()), [piPlugGeo, piPlugGeo], mesh.visible && chipMesh.visible, 0)
      }
    }
  }

  /**
   * Each Fan's and Water Pump's two wires (red +, black −) to its Relay's screw terminal. shortcut: the terminal's lead to the
   * battery isn't drawn (the power meter counts it); add it if students ask where the power comes from.
   */
  private relayWires(seen: Set<string>): void {
    for (const load of this.assembly.parts.filter((p) => onRelay(p.type))) {
      const relay = this.assembly.relayOf(load)
      const mesh = this.meshes.get(load.id), relayMesh = relay && this.meshes.get(relay.id)
      const pins = mesh?.children[0]?.userData.pins as Record<'plus' | 'minus', THREE.Vector3> | undefined
      const out = relayMesh?.children[0]?.userData.out as THREE.Vector3 | undefined
      if (!mesh || !relayMesh || !pins || !out) continue
      mesh.updateWorldMatrix(true, true)
      relayMesh.updateWorldMatrix(true, true)
      for (const [end, color, dx] of [['plus', 0xe53935, -0.003], ['minus', 0x2b2b2b, 0.003]] as const) {
        const id = `relay:${load.id}:${end}`
        seen.add(id)
        this.strand(id, color, mesh.children[0].localToWorld(pins[end].clone()), relayMesh.children[0].localToWorld(out.clone().setX(dx)), [piPlugGeo, piPlugGeo], mesh.visible && relayMesh.visible, 0)
      }
    }
  }

  /** Each OLED Screen's wires, on the I2C pins like the Color Sensor: power to 3V3 (pin 17), SDA (pin 3), SCL (pin 5), ground. */
  private oledWires(piMesh: THREE.Object3D, seen: Set<string>): void {
    this.assembly.parts.filter((p) => p.type === 'oled').forEach((d, k) => {
      const mesh = this.meshes.get(d.id)
      const model = mesh?.children[0]
      const pins = model?.userData.pins as Record<'gnd' | 'vcc' | 'scl' | 'sda', THREE.Vector3> | undefined
      if (!mesh || !model || !pins) return
      mesh.updateWorldMatrix(true, true)
      const wires = [['vcc', 0xe53935, 17], ['sda', 0x4f7cff, 3], ['scl', 0xffd43b, 5], ['gnd', 0x2b2b2b, GND_PINS[(k + 2) % 8]]] as const
      for (const [end, color, pin] of wires) {
        const top = pinTop(piMesh, pin)
        if (!top) continue
        seen.add(`oled:${d.id}:${end}`)
        this.strand(`oled:${d.id}:${end}`, color, model.localToWorld(pins[end].clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, 0)
      }
    })
  }

  /** Each Distance Sensor's wires: red to 5V (pin 4), orange to its trigger pin, green to its echo pin, black to a ground pin. */
  private sensorWires(piMesh: THREE.Object3D, seen: Set<string>): void {
    this.assembly.parts.filter((p) => p.type === 'distance' && p.echo !== undefined).forEach((sensor, k) => {
      const mesh = this.meshes.get(sensor.id)
      const model = mesh?.children[0]
      const pins = model?.userData.pins as Record<'vcc' | 'trigger' | 'echo' | 'ground', THREE.Vector3> | undefined
      if (!mesh || !model || !pins) return
      mesh.updateWorldMatrix(true, true)
      const wires = [['vcc', 0xe53935, 4], ['trigger', 0xff9f1c, physicalPin(sensor.trigger!)], ['echo', 0x2fbf71, physicalPin(sensor.echo!)], ['ground', 0x2b2b2b, GND_PINS[4 + (k % 4)]]] as const
      for (const [end, color, pin] of wires) {
        const top = pinTop(piMesh, pin)
        if (!top) continue
        const id = `sensor:${sensor.id}:${end}`
        seen.add(id)
        this.strand(id, color, model.localToWorld(pins[end].clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, 0)
      }
    })
  }

  /** Each Color Sensor's wires: red to 3V3 (pin 1), blue to SDA (pin 3), yellow to SCL (pin 5), black to ground (pin 9). */
  private colorWires(piMesh: THREE.Object3D, seen: Set<string>): void {
    for (const sensor of this.assembly.parts) {
      const mesh = sensor.type === 'color' ? this.meshes.get(sensor.id) : undefined
      const pins = mesh?.children[0]?.userData.pins as Record<'vcc' | 'sda' | 'scl' | 'ground', THREE.Vector3> | undefined
      if (!mesh || !pins) continue
      mesh.updateWorldMatrix(true, true)
      for (const [end, color, pin] of [['vcc', 0xe53935, 1], ['sda', 0x4f7cff, 3], ['scl', 0xffd43b, 5], ['ground', 0x2b2b2b, 9]] as const) {
        const top = pinTop(piMesh, pin)
        if (!top) continue
        const id = `color:${sensor.id}:${end}`
        seen.add(id)
        this.strand(id, color, mesh.children[0].localToWorld(pins[end].clone()), top, [piPlugGeo, piPlugGeo], mesh.visible && piMesh.visible, 0)
      }
    }
  }

  /** Where a motor wire on this GPIO plugs in: a Motor Driver's terminal if a driver uses the pin, else the Servo Pi's pin. */
  private socket(piMesh: THREE.Object3D, gpio: number): { obj: THREE.Object3D; mesh: THREE.Object3D; at: THREE.Vector3 } | null {
    const t = this.assembly.terminalFor(gpio)
    const driverMesh = t && this.meshes.get(t.driver.id)
    if (t && driverMesh) {
      driverMesh.updateWorldMatrix(true, true)
      const obj = (driverMesh.children[0]?.children[1]?.userData.terminals as Record<string, THREE.Object3D> | undefined)?.[`${t.channel}${t.out}`]
      if (obj) return { obj, mesh: driverMesh, at: obj.localToWorld((obj.userData.plugAt as THREE.Vector3).clone()).add(new THREE.Vector3(0, -0.0034, 0)) }
    }
    const obj = pinObject(piMesh, physicalPin(gpio))
    return obj ? { obj, mesh: piMesh, at: obj.localToWorld(new THREE.Vector3(0, 0.0031, 0)).add(new THREE.Vector3(0, -0.0028, 0)) } : null // slid down over the pin
  }

  private cable(id: string, motorId: number, end: WireEnd): Cable {
    let cable = this.cables.get(id)
    if (cable) return cable
    const material = new THREE.MeshStandardMaterial({ color: COLORS[end], roughness: 0.5, emissive: 0xffc93c, emissiveIntensity: 0 })
    const plug = (side: Side, geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, material)
      m.userData.wire = { motorId, end, side } satisfies PlugInfo
      m.add(new THREE.Mesh(plugHitGeo, hitMat))
      return m
    }
    cable = { tube: new THREE.Mesh(new THREE.BufferGeometry(), material), hit: new THREE.Mesh(new THREE.BufferGeometry(), hitMat), plugs: { pi: plug('pi', piPlugGeo), motor: plug('motor', motorPlugGeo) }, key: '' }
    cable.tube.raycast = () => {} // the fatter invisible hit tube catches clicks instead
    this.cables.set(id, cable)
    this.group.add(cable.tube, cable.hit, cable.plugs.pi, cable.plugs.motor)
    return cable
  }

  /** Draws (or re-routes) a fixed wire arching from one point down onto another, with plugs at the ends given. */
  private strand(id: string, color: number, from: THREE.Vector3, to: THREE.Vector3, plugGeos: THREE.BufferGeometry[], visible: boolean, glow: number): void {
    let s = this.strands.get(id)
    if (!s) {
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: 0xffc93c, emissiveIntensity: 0 })
      s = { tube: new THREE.Mesh(new THREE.BufferGeometry(), material), plugs: plugGeos.map((g) => new THREE.Mesh(g, material)), key: '' }
      for (const m of [s.tube, ...s.plugs]) m.raycast = () => {} // fixed wires never get in the way of clicks
      this.strands.set(id, s)
      this.group.add(s.tube, ...s.plugs)
    }
    const key = [...from.toArray(), ...to.toArray()].map((v) => v.toFixed(4)).join()
    if (key !== s.key) {
      s.key = key
      s.tube.geometry.dispose()
      s.tube.geometry = new THREE.TubeGeometry(arc(from, to), 40, RADIUS * 0.8, 6)
      // The last plug sits on the end the wire arrives at; with two plugs the first sits on the start.
      s.plugs.at(-1)!.position.copy(to).add(new THREE.Vector3(0, 0.0006, 0))
      if (s.plugs.length > 1) s.plugs[0].position.copy(from).add(new THREE.Vector3(0, 0.0006, 0))
    }
    s.tube.visible = visible
    for (const p of s.plugs) p.visible = visible
    ;(s.tube.material as THREE.MeshStandardMaterial).emissiveIntensity = glow * 1.2
  }
}

/** A loose wire flopping down from where it's still held. */
function droop(from: THREE.Vector3, to: THREE.Vector3): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.006, 0)), to])
}

/** A soft arch: up out of the motor, over, and down onto the pin from above. */
function arc(from: THREE.Vector3, to: THREE.Vector3): THREE.CatmullRomCurve3 {
  const lift = 0.015 + from.distanceTo(to) * 0.25
  const up = (v: THREE.Vector3, h: number) => v.clone().add(new THREE.Vector3(0, h, 0))
  const top = Math.max(from.y, to.y) + lift
  const mid = from.clone().lerp(to, 0.5).setY(top)
  return new THREE.CatmullRomCurve3([from, up(from, 0.012), mid, up(to, 0.014), up(to, 0.006)])
}

/** The first object in a mesh whose port info passes the test. */
function findPort(mesh: THREE.Object3D, test: (port: { pin?: number; power?: boolean }) => boolean): THREE.Object3D | null {
  let hit: THREE.Object3D | null = null
  mesh.traverse((o) => { if (!hit && o.userData.port && test(o.userData.port)) hit = o })
  return hit
}

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
/** Puts a plug on the end of a wire: turned so its long side (axis) follows the wire, moved out so the wire ends in its back. */
function onWireEnd(plug: THREE.Object3D, curve: THREE.Curve<THREE.Vector3>, end: THREE.Vector3, axis: THREE.Vector3, halfLength: number): void {
  const atStart = curve.getPoint(0).distanceToSquared(end) < curve.getPoint(1).distanceToSquared(end)
  const out = atStart ? curve.getTangent(0).negate() : curve.getTangent(1)
  plug.quaternion.setFromUnitVectors(axis, out)
  plug.position.copy(curve.getPoint(atStart ? 0 : 1)).addScaledVector(out, halfLength) // the wire's real end: arc() stops a little above its target
}

/** The header pin (by physical pin number) on a Servo Pi mesh: its pin-sized hit box. */
const pinObject = (piMesh: THREE.Object3D, pin: number) => findPort(piMesh, (port) => port.pin === pin)

/** World position of the top of a header pin on a Servo Pi mesh. */
export function pinTop(piMesh: THREE.Object3D, pin: number): THREE.Vector3 | null {
  return pinObject(piMesh, pin)?.localToWorld(new THREE.Vector3(0, 0.0031, 0)) ?? null
}

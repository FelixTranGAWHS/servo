// The build's electricity, kept simple: one battery powers the Servo Pi, its Motor Drivers and their motors.
// No circuit simulation, just the few rules that matter when building a real robot:
// - the battery's voltage falls as it empties, and sags while motors pull hard (its internal resistance);
// - a motor draws more current the harder it pushes (most when stalled), and runs faster on more volts;
// - a GPIO pin can't power a motor: wired straight to one, the motor burns the pin out (safe to fail: Stop gives a fresh board).
// No Three.js or DOM here, so it can be unit tested on its own.

import { BATTERIES, ELECTRIC, PHYSICS, type BatteryType } from '../physics/config.ts'
import { hasHorn, isBattery, isLed, onOnePin, onRelay, type Assembly, type Part, type WireEnd } from '../parts/assembly.ts'

/** What the program asks of one motor this step. speed: how fast its wheels turn (rad/s), or null if it turns none. */
export interface MotorDemand { motor: Part; power: number; speed: number | null }
/** One thing drawing current, for the power meter's list. */
export interface Load { id: number; kind: 'pi' | 'driver' | 'motor' | 'led' | 'buzzer' | 'servo' | 'relay' | 'fan' | 'pump'; amps: number }
export type PowerState = 'unlimited' | 'ok' | 'no-battery' | 'off' | 'empty'
export interface PowerReading {
  state: PowerState
  /** The battery's voltage right now (sagging under load), and its voltage with nothing drawing current. */
  volts: number; openVolts: number
  amps: number; watts: number
  /** 0–1 */
  charge: number
  /** Seconds until empty at the current draw (smoothed), or null if nothing drains (unlimited power, or no battery). */
  timeLeft: number | null
  usedMah: number
  loads: Load[]
  /** The battery has sagged below what the Servo Pi likes: it shows the under-voltage warning, like a real Pi. */
  low: boolean
  /** Motors that really run: power -1–1 from the program, and the volts they get. */
  drive: Map<number, { power: number; volts: number }>
  /** Current the Solar Panels put back into the battery now (A). */
  solar: number
  /** Pins that burnt out this step. */
  burnt: { motor: Part; end: WireEnd; gpio: number }[]
}

const RATED = ELECTRIC.motorRatedVolts
const OHMS = RATED / ELECTRIC.motorStallAmps // the motor's winding resistance: stall current is volts / ohms
/** Back-EMF constant: a spinning motor makes its own voltage against the supply, which is why it draws less as it speeds up. */
const KE = (RATED - ELECTRIC.motorNoLoadAmps * OHMS) / PHYSICS.motorNoLoadSpeed

/** A battery's voltage with no load, at a charge from 1 (full) to 0 (empty): read off its discharge curve. */
export function openVolts(type: BatteryType, charge: number): number {
  const v = BATTERIES[type].volts, x = (1 - Math.max(0, Math.min(1, charge))) * (v.length - 1)
  const i = Math.min(Math.floor(x), v.length - 2)
  return v[i] + (v[i + 1] - v[i]) * (x - i)
}

/**
 * Current from the battery for one motor: (volts it gets − back-EMF) / winding resistance, times the PWM duty,
 * and less again at low power (ELECTRIC.fullPowerPenalty: going slow saves energy, going flat out costs it).
 * speed null means nothing holds it back, so it spins freely at the speed those volts give.
 * shortcut: averages PWM instead of simulating it; good to about 10%, which is closer than real motors match each other.
 */
export function motorAmps(power: number, volts: number, speed: number | null): number {
  const p = Math.min(1, Math.abs(power))
  const applied = p * volts
  const w = speed ?? (applied / RATED) * PHYSICS.motorNoLoadSpeed
  return p ** (1 + ELECTRIC.fullPowerPenalty) * Math.max(0, (applied - KE * w) / OHMS)
}

/** A Servo Motor's current: a little to hold still, up to its stall current as it pushes harder (effort 0–1, see Simulation.servoEffort). */
export const servoAmps = (effort: number) => ELECTRIC.servoIdleAmps + Math.max(0, Math.min(1, effort)) * (ELECTRIC.servoStallAmps - ELECTRIC.servoIdleAmps)

/** Draw of the Servo Pi (through its regulator) at this battery voltage. */
const piAmps = (volts: number) => ELECTRIC.piWatts / (ELECTRIC.regulatorEfficiency * Math.max(volts, 1))

/** One Play's worth of electricity. Made on Play (the battery starts at the charge set in its Properties), dropped on Stop. */
export class PowerSystem {
  unlimited = false
  charge: number
  usedAh = 0
  /** GPIO pins burnt out this run. */
  burnt = new Set<number>()
  private smoothAmps = 0
  private assembly: Assembly

  constructor(assembly: Assembly, unlimited = false) {
    this.assembly = assembly
    this.unlimited = unlimited
    this.charge = assembly.battery()?.charge ?? 1
  }

  /** Advances dt seconds with these demands from the program, and says what the robot gets. */
  /** Whether a Fan or Water Pump's Relay is switched on (its pin set by the program). It needs a Servo Pi to switch it. */
  running(p: Part, pin: (gpio: number) => number): boolean {
    const relay = this.assembly.relayOf(p)
    return relay?.gpio !== undefined && this.assembly.hasPi() && pin(relay.gpio) > 0
  }

  /** solar: how much sun the Solar Panels catch, added up (each 0–1: the light, times how straight they face the sun). */
  step(dt: number, demands: MotorDemand[], pin: (gpio: number) => number = () => 0, servoEffort: (servo: Part) => number = () => 0, solar = 0): PowerReading {
    const battery = this.assembly.battery()
    const type = battery?.type as BatteryType | undefined
    const state: PowerState = this.unlimited ? 'unlimited' : !battery ? 'no-battery' : battery.off ? 'off' : this.charge <= 0 ? 'empty' : 'ok'
    const open = this.unlimited ? RATED : type ? openVolts(type, this.charge) : 0
    const reading: PowerReading = {
      state, volts: open, openVolts: open, amps: 0, watts: 0, charge: this.unlimited ? 1 : this.charge, timeLeft: null,
      usedMah: this.usedAh * 1000, loads: [], low: false, drive: new Map(), burnt: [], solar: 0,
    }
    if (state !== 'ok' && state !== 'unlimited') return reading // the Servo Pi is off: nothing runs and no pin can burn

    // Which motors run, and which burn a pin. Only motors with a whole circuit (both wires in at both ends) draw current.
    const running: MotorDemand[] = []
    for (const d of demands) {
      if (d.power === 0 || !this.assembly.isPlugged(d.motor)) continue
      const direct = (['forward', 'backward'] as const).filter((e) => !this.assembly.onDriver(d.motor, e))
      for (const end of direct) {
        const gpio = d.motor.pins![end]
        if (!this.burnt.has(gpio)) { this.burnt.add(gpio); reading.burnt.push({ motor: d.motor, end, gpio }) }
      }
      if (!direct.length) running.push(d)
    }

    const drivers = this.assembly.parts.filter((p) => p.type === 'driver' && this.assembly.driverPins(p.id))
    // LEDs and Buzzers on their pins (a Push Button only reads its pin: it draws nothing).
    const leds = this.assembly.parts.filter((p) => onOnePin(p.type) && p.type !== 'button' && !hasHorn(p.type) && p.type !== 'claw' && p.type !== 'temp' && p.gpio !== undefined && pin(p.gpio) > 0)
    // A Servo Motor takes its power from the battery (its signal pin only tells it where to go), so it needs no Motor Driver.
    const servos = this.assembly.parts.filter((p) => (hasHorn(p.type) || p.type === 'claw') && this.assembly.hasPi()) // a Claw has a servo inside
    const ledAmps = (p: Part) => pin(p.gpio!) * (p.type === 'buzzer' ? ELECTRIC.buzzerAmps : p.type === 'relay' ? ELECTRIC.relayAmps : ELECTRIC.ledAmps) // shortcut: counted straight at the battery, not through the Pi's regulator; it's tiny
    const motorVolts = (v: number) => (this.unlimited ? RATED : Math.max(0, v - ELECTRIC.driverDropVolts))
    // An RGB LED is three LEDs: each lit leg draws like one.
    const rgbs = this.assembly.parts.filter((p) => p.type === 'rgb').map((p) => ({ id: p.id, amps: [p.red, p.green, p.blue].reduce<number>((s, n) => s + (n === undefined ? 0 : pin(n)), 0) * ELECTRIC.ledAmps })).filter((r) => r.amps > 0)
    // Fans and Water Pumps run from the battery while their Relay is on.
    const switched = this.assembly.parts.filter((p) => onRelay(p.type) && this.running(p, pin)).map((p) => ({ id: p.id, kind: p.type as 'fan' | 'pump', amps: p.type === 'fan' ? ELECTRIC.fanAmps : ELECTRIC.pumpAmps }))
    const total = (v: number) => piAmps(v) + drivers.length * ELECTRIC.driverAmps + leds.reduce((sum, p) => sum + ledAmps(p), 0) + rgbs.reduce((s, r) => s + r.amps, 0) + switched.reduce((s, r) => s + r.amps, 0)
      + running.reduce((sum, d) => sum + motorAmps(d.power, motorVolts(v), d.speed), 0) + servos.reduce((sum, p) => sum + servoAmps(servoEffort(p)), 0)
    // The battery's voltage sags by current × internal resistance, but the current depends on the voltage: settle it in a few rounds.
    let volts = open
    if (!this.unlimited) {
      const r = BATTERIES[type!].resistance
      for (let i = 0; i < 12; i++) volts = 0.5 * volts + 0.5 * Math.max(0, open - total(volts) * r)
    }
    const amps = total(volts)
    reading.volts = volts
    reading.amps = amps
    reading.watts = amps * volts
    reading.low = volts < ELECTRIC.piLowVolts
    reading.loads = [
      ...this.assembly.parts.filter((p) => p.type === 'pi').slice(0, 1).map((p) => ({ id: p.id, kind: 'pi' as const, amps: piAmps(volts) })),
      ...drivers.map((p) => ({ id: p.id, kind: 'driver' as const, amps: ELECTRIC.driverAmps })),
      ...leds.map((p) => ({ id: p.id, kind: isLed(p.type) ? 'led' as const : p.type === 'relay' ? 'relay' as const : 'buzzer' as const, amps: ledAmps(p) })),
      ...rgbs.map((r) => ({ id: r.id, kind: 'led' as const, amps: r.amps })),
      ...switched,
      ...running.map((d) => ({ id: d.motor.id, kind: 'motor' as const, amps: motorAmps(d.power, motorVolts(volts), d.speed) })),
      ...servos.map((p) => ({ id: p.id, kind: 'servo' as const, amps: servoAmps(servoEffort(p)) })),
    ]
    for (const d of running) reading.drive.set(d.motor.id, { power: Math.max(-1, Math.min(1, d.power)), volts: motorVolts(volts) })

    // Drain the battery, and guess the time left from the current smoothed over a few seconds (so it doesn't jump around).
    // Solar Panels charge the battery: what drains it is the draw less what they give (more sun than draw: it fills up).
    reading.solar = this.unlimited ? 0 : solar * ELECTRIC.solarAmps
    const net = amps - reading.solar
    this.smoothAmps += (net - this.smoothAmps) * Math.min(1, dt / 2 + (this.smoothAmps === 0 ? 1 : 0))
    if (!this.unlimited) {
      const capacityAh = BATTERIES[type!].capacityMah / 1000
      this.usedAh += (amps * dt) / 3600
      this.charge = Math.max(0, Math.min(1, this.charge - (net * dt) / 3600 / capacityAh))
      reading.charge = this.charge
      reading.usedMah = this.usedAh * 1000
      reading.timeLeft = this.smoothAmps > 0 ? (this.charge * capacityAh / this.smoothAmps) * 3600 : null
    }
    return reading
  }
}

/** A power budget for the build as it stands, before pressing Play: what it draws idle, driving, and with every motor stalled. */
export interface Budget {
  battery: Part | null
  volts: number
  charge: number
  capacityMah: number
  /** Motors that can run (wired to a Motor Driver), and motors wired straight to the Pi (they'd burn a pin). */
  motors: number; direct: number
  rows: { label: string; amps: number; hours: number | null }[]
}

export function powerBudget(assembly: Assembly): Budget {
  const battery = assembly.battery()
  const type = battery?.type as BatteryType | undefined
  const charge = battery?.charge ?? 1
  const volts = type ? openVolts(type, charge) : RATED
  const capacityMah = type ? BATTERIES[type].capacityMah : 0
  const motors = assembly.parts.filter((p) => p.type === 'motor' && assembly.isPlugged(p))
  const onDriver = motors.filter((m) => assembly.onDriver(m, 'forward') && assembly.onDriver(m, 'backward'))
  const drivers = assembly.parts.filter((p) => p.type === 'driver' && assembly.driverPins(p.id)).length
  const servos = assembly.hasPi() ? assembly.parts.filter((p) => hasHorn(p.type) || p.type === 'claw').length : 0
  const base = (assembly.hasPi() ? piAmps(volts) : 0) + drivers * ELECTRIC.driverAmps + servos * ELECTRIC.servoIdleAmps
  const mv = Math.max(0, volts - ELECTRIC.driverDropVolts)
  const free = (mv / RATED) * PHYSICS.motorNoLoadSpeed
  // Driving on a flat floor, where a light robot's wheels turn at about 3/4 of their free speed at that power.
  const row = (label: string, perMotor: number) => {
    const amps = base + onDriver.length * perMotor
    return { label, amps, hours: battery && amps > 0 ? (capacityMah / 1000) * charge / amps : null }
  }
  return {
    battery, volts, charge, capacityMah, motors: onDriver.length, direct: motors.length - onDriver.length,
    rows: [
      row('Just the Servo Pi', 0),
      row('Driving at 50%', motorAmps(0.5, mv, free * 0.5 * 0.75)),
      row('Driving at 100%', motorAmps(1, mv, free * 0.75)),
      row('Stuck (stalled)', motorAmps(1, mv, 0)),
    ],
  }
}

/** Is this part a battery the build isn't using? (Only the first battery's lead reaches the Servo Pi.) */
export const isSpareBattery = (assembly: Assembly, part: Part) => isBattery(part.type) && assembly.battery() !== part

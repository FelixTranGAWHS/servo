import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assembly, LAYER_U, STUD_U, type Box } from '../parts/assembly.ts'
import { PowerSystem, motorAmps, openVolts, powerBudget } from './power.ts'
import { BATTERIES, ELECTRIC } from '../physics/config.ts'

const S = (b: Box): Box => ({ x: b.x * STUD_U, y: b.y * LAYER_U, z: b.z * STUD_U, w: b.w * STUD_U, h: b.h * LAYER_U, d: b.d * STUD_U }) // studs and layers → grid steps

/** A plate with a Servo Pi, and optionally a Motor Driver and a 4 × AA battery, plus one motor (on pins 17/18). */
function build({ driver = true, battery = true } = {}) {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  a.place('pi', S({ x: 0, y: 1, z: 0, w: 3, h: 2, d: 2 }))
  if (driver) a.place('driver', S({ x: 3, y: 1, z: 0, w: 2, h: 2, d: 2 }))
  if (battery) a.place('battery', S({ x: 0, y: 1, z: 2, w: 2, h: 2, d: 2 }))
  const motor = a.place('motor', S({ x: 0, y: 1, z: 5, w: 1, h: 2, d: 2 }))!
  return { a, motor }
}

test('battery voltage follows its discharge curve', () => {
  assert.equal(openVolts('battery', 1), 6.2)
  assert.equal(openVolts('battery', 0), 4.0)
  assert.ok(Math.abs(openVolts('battery', 0.95) - 6.0) < 1e-9) // halfway between the 100% and 90% points
  assert.equal(openVolts('battery2s', 1), 8.4)
})

test('a motor draws its no-load current spinning free and its stall current held still (at 6 V)', () => {
  assert.ok(Math.abs(motorAmps(1, 6, null) - 0.16) < 1e-9)
  assert.ok(Math.abs(motorAmps(1, 6, 0) - 1.5) < 1e-9)
  assert.equal(motorAmps(0, 6, 0), 0)
})

test('Motor Drivers take motor pin pairs in order; their terminals carry those pins', () => {
  const { a, motor } = build()
  const d1 = a.parts.find((p) => p.type === 'driver')!
  const d2 = a.place('driver', S({ x: 3, y: 1, z: 2, w: 2, h: 2, d: 2 }))!
  assert.deepEqual(a.driverPins(d1.id), { A: { forward: 17, backward: 18 }, B: { forward: 22, backward: 23 } })
  assert.deepEqual(a.driverPins(d2.id), { A: { forward: 24, backward: 25 }, B: { forward: 5, backward: 6 } })
  assert.deepEqual(a.terminalFor(18), { driver: d1, channel: 'A', out: 2 })
  assert.equal(a.terminalFor(4), null)
  assert.ok(a.onDriver(motor, 'forward') && a.onDriver(motor, 'backward'))
})

test('build tree: battery and driver under the Servo Pi, a motor on a driver under the driver', () => {
  const { a, motor } = build()
  const pi = a.parts.find((p) => p.type === 'pi')!, driver = a.parts.find((p) => p.type === 'driver')!, battery = a.parts.find((p) => p.type === 'battery')!
  assert.equal(a.parentOf(driver.id), pi.id)
  assert.equal(a.parentOf(battery.id), pi.id)
  assert.equal(a.parentOf(motor.id), driver.id)
  const spare = a.place('battery2s', S({ x: 2, y: 1, z: 2, w: 1, h: 2, d: 2 }))!
  assert.equal(a.parentOf(spare.id), a.parts[0].id) // a spare battery just sits on its plate
})

test('no battery: the Servo Pi is off, so nothing runs and no pin burns', () => {
  const { a, motor } = build({ battery: false, driver: false })
  const r = new PowerSystem(a).step(0.01, [{ motor, power: 1, speed: 0 }])
  assert.equal(r.state, 'no-battery')
  assert.equal(r.drive.size, 0)
  assert.equal(r.burnt.length, 0)
})

test('a motor wired straight to the Servo Pi burns out the pin it is driven from, and does not run', () => {
  const { a, motor } = build({ driver: false })
  const power = new PowerSystem(a)
  const r = power.step(0.01, [{ motor, power: 0.5, speed: 0 }])
  assert.deepEqual(r.burnt.map((b) => b.gpio), [17, 18]) // current would go out of one pin and back into the other
  assert.equal(r.drive.size, 0)
  assert.equal(power.step(0.01, [{ motor, power: 0.5, speed: 0 }]).burnt.length, 0) // already burnt: no second pop-up
})

test('through a Motor Driver the motor runs on the battery, which sags under load and drains', () => {
  const { a, motor } = build()
  const power = new PowerSystem(a)
  const idle = power.step(0.01, [])
  const stalled = power.step(0.01, [{ motor, power: 1, speed: 0 }])
  assert.equal(stalled.state, 'ok')
  assert.ok(stalled.volts < idle.volts, 'stalling pulls the voltage down')
  const drive = stalled.drive.get(motor.id)!
  assert.ok(Math.abs(drive.volts - (stalled.volts - 0.3)) < 1e-9, 'the motor gets the battery volts minus the driver drop')
  assert.ok(stalled.amps > 1 && stalled.amps < 2)
  // An hour at that draw takes amps × 1 h out of the 1500 mAh pack.
  const before = power.charge
  power.step(3600, [{ motor, power: 1, speed: 0 }])
  assert.ok(power.charge < before && power.charge >= 0)
})

test('a flat battery stops everything; unlimited power is a perfect 6 V supply', () => {
  const { a, motor } = build()
  a.parts.find((p) => p.type === 'battery')!.charge = 0
  assert.equal(new PowerSystem(a).step(0.01, [{ motor, power: 1, speed: 0 }]).state, 'empty')
  const r = new PowerSystem(a, true).step(0.01, [{ motor, power: 1, speed: 0 }])
  assert.equal(r.state, 'unlimited')
  assert.deepEqual(r.drive.get(motor.id), { power: 1, volts: 6 })
  assert.equal(r.timeLeft, null)
})

test('power budget: the Servo Pi alone runs for hours; stalled motors empty the pack fastest', () => {
  const { a } = build()
  const b = powerBudget(a)
  assert.equal(b.motors, 1)
  assert.equal(b.capacityMah, BATTERIES.battery.capacityMah)
  const [idle, half, full, stalled] = b.rows
  assert.ok(idle.hours! > 5 && idle.hours! < 8) // about 0.23 A from 1.5 Ah
  assert.ok(idle.amps < half.amps && half.amps < full.amps && full.amps < stalled.amps)
  // Half power goes half as fast, so per meter it must use well under half the motor energy of full power.
  const motor = (r: typeof half) => r.amps - idle.amps
  assert.ok(motor(half) / 0.5 < 0.3 * motor(full) / 1)
})

test('a Motor Driver keeps its pins when another one is deleted, and the freed pins go to the next new driver', () => {
  const { a } = build()
  const d1 = a.parts.find((p) => p.type === 'driver')!
  const d2 = a.place('driver', S({ x: 3, y: 1, z: 2, w: 2, h: 2, d: 2 }))!
  a.remove(d1.id)
  assert.deepEqual(a.driverPins(d2.id)!.A, { forward: 24, backward: 25 })
  assert.equal(a.powerDriver(), d2) // the battery now plugs into the one that's left
  const d3 = a.place('driver', S({ x: 3, y: 1, z: 0, w: 2, h: 2, d: 2 }))!
  assert.deepEqual(a.driverPins(d3.id)!.A, { forward: 17, backward: 18 })
})

test('a lit LED shows on the power meter and adds its current; an unlit one draws nothing', () => {
  const { a } = build({ driver: false })
  const led = a.place('ledGreen', S({ x: 4, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const off = new PowerSystem(a, false).step(0.1, [])
  const on = new PowerSystem(a, false).step(0.1, [], (g) => (g === led.gpio ? 1 : 0))
  assert.equal(off.loads.some((l) => l.kind === 'led'), false)
  assert.deepEqual(on.loads.find((l) => l.kind === 'led'), { id: led.id, kind: 'led', amps: ELECTRIC.ledAmps })
  assert.ok(on.amps > off.amps)
})

test('a sounding Buzzer draws its current; a Push Button never draws any; each gets its own free pin', () => {
  const { a } = build({ driver: false })
  const buzzer = a.place('buzzer', S({ x: 4, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const button = a.place('button', S({ x: 5, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.ok(buzzer.gpio !== undefined && button.gpio !== undefined && buzzer.gpio !== button.gpio)
  const on = new PowerSystem(a, false).step(0.1, [], () => 1) // every pin on, the button's too
  assert.deepEqual(on.loads.find((l) => l.kind === 'buzzer'), { id: buzzer.id, kind: 'buzzer', amps: ELECTRIC.buzzerAmps })
  assert.equal(on.loads.some((l) => l.id === button.id), false)
})

test('a Servo Motor draws a little holding still and up to its stall current pushing hard; it is not counted as an LED', () => {
  const { a } = build({ driver: false })
  const servo = a.place('servo', S({ x: 4, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const step = (effort: number) => new PowerSystem(a, true).step(0.1, [], () => 0.075, () => effort).loads.filter((l) => l.id === servo.id)
  assert.deepEqual(step(0), [{ id: servo.id, kind: 'servo', amps: ELECTRIC.servoIdleAmps }])
  assert.deepEqual(step(1), [{ id: servo.id, kind: 'servo', amps: ELECTRIC.servoStallAmps }])
})

test('Solar Panels give back what they catch: less drain, and a battery charges when they give more than the build draws', () => {
  const { a } = build({ driver: false })
  const dark = new PowerSystem(a), sunny = new PowerSystem(a), lots = new PowerSystem(a)
  dark.charge = sunny.charge = lots.charge = 0.5
  const draw = dark.step(60, []).amps
  const r = sunny.step(60, [], () => 0, () => 0, 0.5)
  assert.ok(Math.abs(r.solar - 0.5 * ELECTRIC.solarAmps) < 1e-9)
  assert.ok(sunny.charge < 0.5 && sunny.charge > dark.charge) // the Pi alone draws more than half a panel gives
  const share = (draw / ELECTRIC.solarAmps) * 2 // more sun than it draws
  lots.step(60, [], () => 0, () => 0, share)
  assert.ok(lots.charge > 0.5)
  assert.equal(lots.step(1, [], () => 0, () => 0, share).timeLeft, null) // nothing drains it
})

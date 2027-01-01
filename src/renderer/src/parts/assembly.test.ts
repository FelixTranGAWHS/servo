import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assembly, LAYER_U, STACK_U, STUD_U, cellsOf, pinsBetween, pinsOf, ratioWords, shaftAxis, wheelName, type Box } from './assembly.ts'
import { orientation, worldSize } from './orientation.ts'

/** Tests are written in studs (x, z, w, d) and plate layers (y, h): this turns them into grid steps. */
const S = (b: Box): Box => ({ x: b.x * STUD_U, y: b.y * LAYER_U, z: b.z * STUD_U, w: b.w * STUD_U, h: b.h * LAYER_U, d: b.d * STUD_U })
const plateAt = (x: number, z: number) => S({ x, y: 0, z, w: 4, h: 1, d: 6 })

test('a brick on a plate gets a fixed mate and they form one group', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const brick = a.place('brick1x4', S({ x: 3, y: 1, z: 0, w: 1, h: 3, d: 4 }))!
  assert.deepEqual(a.mates, [{ kind: 'fixed', a: brick.id, b: plate.id }])
  assert.equal(a.groups().length, 1)
})

test('overlapping, floating and below-floor parts are refused', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  assert.equal(a.place('plate', plateAt(2, 2)), null) // overlaps
  assert.equal(a.place('brick1x4', S({ x: 0, y: 5, z: 0, w: 1, h: 3, d: 4 })), null) // floating
  assert.equal(a.place('plate', { ...plateAt(10, 0), y: -1 }), null) // under floor
})

test('a brick overhanging the edge still mates; a part on the floor stays separate', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  a.place('brick1x4', S({ x: 2, y: 1, z: 0, w: 4, h: 3, d: 1 })) // half off the plate
  a.place('plate', plateAt(10, 0))
  assert.equal(a.mates.length, 1)
  assert.equal(a.groups().length, 2)
})

test('a brick bridging two plates mates to both, joining them', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  a.place('plate', plateAt(5, 0)) // a stud apart: not touching
  a.place('brick1x4', S({ x: 2, y: 1, z: 0, w: 4, h: 3, d: 1 }))
  assert.equal(a.mates.length, 2)
  assert.equal(a.groups().length, 1)
})

test('a wheel attaches once per shaft end, only to motors, and spins freely (not in the rigid group)', () => {
  const a = new Assembly()
  const plate = a.place('bar1x8', S({ x: 0, y: 0, z: 0, w: 1, h: 1, d: 8 }))! // as narrow as the motor: both its wheels are clear
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  assert.ok(a.attachWheel(motor.id, -1))
  assert.equal(a.attachWheel(motor.id, -1), null) // that end is taken
  assert.ok(a.attachWheel(motor.id, 1))
  assert.equal(a.attachWheel(plate.id, 1), null) // plates have no shaft
  const axle = a.place('axle', S({ x: 0, y: 1, z: 4, w: 1, h: 2, d: 2 }))!
  assert.ok(a.attachWheel(axle.id, -1)) // axles take wheels too
  assert.equal(a.mates.filter((m) => m.kind === 'concentric').length, 3)
  assert.equal(a.groups().length, 1) // plate + motor + axle; wheels are separate bodies on hinges
})

test('a wheeled motor with no plate, brick or bar is flagged as loose; one on a plate is not', () => {
  const a = new Assembly()
  const lone = a.place('motor', S({ x: 10, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  a.place('plate', plateAt(0, 0))
  const mounted = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  assert.deepEqual(a.looseMotors(), []) // no wheels yet, so nothing to warn about
  a.attachWheel(lone.id, 1)
  a.attachWheel(mounted.id, -1)
  assert.deepEqual(a.looseMotors().map((p) => p.id), [lone.id])
})

test('deleting a part also removes what only it held up, and wheels on deleted motors', () => {
  const a = new Assembly()
  const left = a.place('plate', plateAt(0, 0))!
  const right = a.place('plate', plateAt(4, 0))!
  const bridge = a.place('brick1x4', S({ x: 2, y: 1, z: 0, w: 4, h: 3, d: 1 }))! // rests on both plates
  const motor = a.place('motor', S({ x: 0, y: 1, z: 4, w: 1, h: 2, d: 2 }))! // only on the left plate
  const wheel = a.attachWheel(motor.id, -1)!
  assert.deepEqual(a.remove(left.id).sort(), [left.id, motor.id, wheel.id].sort())
  assert.deepEqual(a.parts.map((p) => p.id), [right.id, bridge.id]) // the bridge still rests on the right plate
  assert.deepEqual(a.wheels, [])
  assert.deepEqual(a.mates, [{ kind: 'fixed', a: bridge.id, b: right.id }])
  assert.deepEqual(a.remove(bridge.id), [bridge.id])
})

test('deleting just a wheel leaves its motor', () => {
  const a = new Assembly()
  const motor = a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  const wheel = a.attachWheel(motor.id, 1)!
  assert.deepEqual(a.remove(wheel.id), [wheel.id])
  assert.equal(a.parts.length, 1)
  assert.ok(a.canAttachWheel(motor.id, 1)) // that shaft end is free again
})

test('each new motor gets its own pair of GPIO pins; deleting a motor frees its pins', () => {
  const a = new Assembly()
  const m1 = a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  const m2 = a.place('motor', S({ x: 2, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  assert.deepEqual(m1.pins, { forward: 17, backward: 18 })
  assert.deepEqual(m2.pins, { forward: 22, backward: 23 })
  assert.equal(a.place('plate', plateAt(5, 0))!.pins, undefined) // only motors have pins
  a.remove(m1.id)
  assert.deepEqual(a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!.pins, { forward: 17, backward: 18 })
})

test('a motor is plugged in only when the build has a Servo Pi and both its wires are in', () => {
  const a = new Assembly()
  const motor = a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  assert.equal(a.isPlugged(motor), false) // no Pi yet
  const pi = a.place('pi', S({ x: 3, y: 0, z: 0, w: 3, h: 2, d: 2 }))!
  assert.equal(a.isPlugged(motor), true)
  a.unplugWire(motor, 'backward')
  assert.equal(a.isPlugged(motor), false) // one wire alone can't make a circuit
  assert.equal(a.wireOn(motor, 'forward'), true)
  a.plugWire(motor, 'backward', 18)
  a.remove(pi.id)
  assert.equal(a.isPlugged(motor), false)
  assert.equal(a.isPlugged(a.place('plate', plateAt(8, 0))!), false) // only motors have cables
})

test('code drives a motor on a Motor Driver by its channel pins, so swapping its wires reverses it', () => {
  const a = new Assembly()
  a.place('pi', S({ x: 3, y: 0, z: 0, w: 3, h: 2, d: 2 }))
  a.place('driver', S({ x: 3, y: 0, z: 2, w: 2, h: 2, d: 2 }))
  const motor = a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  assert.deepEqual(a.codePins(motor), { forward: 17, backward: 18 })
  motor.pins = { forward: 18, backward: 17 } // wires swapped on the driver's terminals
  assert.deepEqual(a.codePins(motor), { forward: 17, backward: 18 }) // code still says 17/18: the motor now turns the other way
  const direct = a.place('motor', S({ x: 0, y: 0, z: 4, w: 1, h: 2, d: 2 }))!
  direct.pins = { forward: 4, backward: 27 } // straight on Pi pins (no driver): code uses those pins
  assert.deepEqual(a.codePins(direct), { forward: 4, backward: 27 })
})

const motorAt = (a: Assembly, x: number) => a.place('motor', { x, y: 0, z: 0, w: 1, h: 2, d: 2 })!

test('plugging a wire onto a taken pin knocks the old wire loose', () => {
  const a = new Assembly()
  a.place('pi', S({ x: 6, y: 0, z: 0, w: 3, h: 2, d: 2 }))
  const m1 = motorAt(a, 0), m2 = motorAt(a, 2) // 17/18 and 22/23
  a.plugWire(m2, 'forward', 17)
  assert.equal(m2.pins!.forward, 17)
  assert.equal(a.wireOn(m1, 'forward'), false) // m1's red wire got pushed off pin 17
  assert.deepEqual(a.wireAt(17), { motor: m2, end: 'forward' })
  assert.equal(a.wireAt(22), null) // m2's red wire left pin 22
})

test('each wire unplugs at either end; the motor runs only when every end is in', () => {
  const a = new Assembly()
  a.place('pi', S({ x: 6, y: 0, z: 0, w: 3, h: 2, d: 2 }))
  const m1 = motorAt(a, 0)
  a.detachWire(m1, 'forward') // pulled out at the motor: it still sits on pin 17
  assert.equal(a.isPlugged(m1), false)
  assert.deepEqual(a.wireAt(17), { motor: m1, end: 'forward' })
  a.attachWire(m1, 'forward')
  assert.equal(a.isPlugged(m1), true)
  // A wire knocked off its pin while its motor end is out falls back onto its motor (it can't hang from nothing).
  a.detachWire(m1, 'backward')
  const m2 = motorAt(a, 2)
  a.plugWire(m2, 'forward', 18)
  assert.equal(a.piEndIn(m1, 'backward'), false)
  assert.equal(a.motorEndIn(m1, 'backward'), true)
})

test('new motors take the first pin pair no plugged-in wire is using', () => {
  const a = new Assembly()
  a.place('pi', S({ x: 6, y: 0, z: 0, w: 3, h: 2, d: 2 }))
  const m1 = motorAt(a, 0)
  a.unplugWire(m1, 'forward'); a.unplugWire(m1, 'backward')
  assert.deepEqual(motorAt(a, 2).pins, { forward: 17, backward: 18 }) // 17/18 are free while m1's wires are out
})

test('a part remembers its quarter turns (0–3); odd turns come with swapped width and depth', () => {
  const a = new Assembly()
  assert.equal(a.place('motor', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }))!.rot, undefined) // not turned
  assert.equal(a.place('motor', S({ x: 3, y: 0, z: 0, w: 1, h: 2, d: 2 }), 2)!.rot, 2) // half turn: same footprint, facing back
  assert.equal(a.place('motor', S({ x: 6, y: 0, z: 0, w: 2, h: 2, d: 1 }), 7)!.rot, 3) // wraps around: 7 quarter turns = 3
})

test('snapshot and load put a build back exactly, ids included', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const before = a.snapshot()
  a.place('brick1x4', S({ x: 0, y: 1, z: 0, w: 1, h: 3, d: 4 }))
  a.remove(plate.id)
  a.load(before)
  assert.deepEqual(a.snapshot(), before)
  assert.equal(a.place('plate', plateAt(9, 0))!.id, 2) // ids carry on from where the snapshot was
})

test('copy and paste: the copy lands where asked, with its wheels and its own pins, but never inside a part', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }), 2)!
  a.attachWheel(motor.id, -1)
  const clip = a.copy([plate.id, motor.id])!
  assert.equal(a.canPaste(clip, 10, 0, 0), false) // would overlap the original
  assert.equal(a.canPaste(clip, 20, 0, 0), false) // right next to it, its wheel would cut into the original plate
  assert.equal(a.paste(clip, 10, 0, 0), null)
  assert.equal(a.parts.length, 2) // a failed paste leaves nothing behind
  assert.equal(a.canPaste(clip, 20, 6, 0), false) // floating in the air
  const ids = a.paste(clip, 30, 0, 0)!
  assert.equal(ids.length, 3) // plate, motor, wheel
  const [p2, m2] = ids.map((id) => a.parts.find((p) => p.id === id)!)
  assert.deepEqual([p2.x, p2.y, p2.z], [30, 0, 0]) // 2 studs from the original, room for its wheel
  assert.deepEqual([m2.x, m2.y, m2.rot], [30, 2, 2]) // still on its plate, still turned around
  assert.deepEqual(m2.pins, { forward: 22, backward: 23 }) // a new motor gets its own free pins
  assert.ok(a.wheels.some((w) => w.motorId === m2.id && w.side === -1))
  assert.equal(a.copy([]), null)
})

test('build tree: the Servo Pi is on top, wired motors under it, wheels under their motor, the rest under what holds it', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  const wheel = a.attachWheel(motor.id, -1)!
  const caster = a.place('caster', S({ x: 2, y: 1, z: 5, w: 1, h: 2, d: 1 }))!
  assert.equal(a.parentOf(motor.id), plate.id) // no Pi yet: the motor sits under its plate
  const pi = a.place('pi', S({ x: 1, y: 1, z: 0, w: 3, h: 2, d: 2 }))!
  assert.equal(a.parentOf(pi.id), null)
  assert.equal(a.parentOf(motor.id), pi.id)
  assert.equal(a.parentOf(wheel.id), motor.id)
  assert.equal(a.parentOf(caster.id), plate.id)
  assert.equal(a.parentOf(plate.id), null)
  a.unplugWire(motor, 'forward'); a.unplugWire(motor, 'backward')
  assert.equal(a.parentOf(motor.id), plate.id) // unplugged from the Pi: back under its plate
})

test('removalOf lists what a delete would take along, without deleting anything', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  const wheel = a.attachWheel(motor.id, -1)!
  assert.deepEqual(a.removalOf([plate.id]).sort(), [plate.id, motor.id, wheel.id].sort())
  assert.deepEqual(a.removalOf([wheel.id]), [wheel.id])
  assert.equal(a.parts.length, 2) // nothing was actually deleted
})

test('an axle lined up end-to-end with a motor shaft is driven by it, also through a second axle; an offset one is not', () => {
  const a = new Assembly()
  a.place('plate', S({ x: 0, y: 0, z: 0, w: 8, h: 1, d: 6 }))
  const motor = a.place('motor', S({ x: 2, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // shaft along x
  const axle = a.place('axle', S({ x: 3, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // right next to it, same line
  const axle2 = a.place('axle', S({ x: 4, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // and one more after that
  const offset = a.place('axle', S({ x: 1, y: 1, z: 1, w: 1, h: 2, d: 2 }))! // touching, but one stud off the line
  const apart = a.place('axle', S({ x: 6, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // on the line but with a gap
  assert.equal(a.driverOf(axle.id)?.id, motor.id)
  assert.equal(a.driverOf(axle2.id)?.id, motor.id)
  assert.equal(a.driverOf(offset.id), null)
  assert.equal(a.driverOf(apart.id), null)
  assert.equal(a.parentOf(axle.id), motor.id) // the build tree hangs a driven axle off its motor
})

test('a plate aimed at the gap between two bricks lands on top of both and mates to both', () => {
  const a = new Assembly()
  const left = a.place('brick1x4', S({ x: 0, y: 0, z: 0, w: 1, h: 3, d: 4 }))!
  const right = a.place('brick1x4', S({ x: 4, y: 0, z: 0, w: 1, h: 3, d: 4 }))!
  const plate = S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 4 }) // aimed at the floor in between: its footprint covers both bricks
  assert.equal(a.restingY(plate, 0), 6)
  const placed = a.place('plate', { ...plate, y: 6 })!
  assert.deepEqual(a.mates.filter((m) => m.a === placed.id).map((m) => m.b).sort(), [left.id, right.id].sort())
  assert.equal(a.groups().length, 1)
})

test('resting height: the floor when the footprint is clear, under an overhang if it fits, null if nothing fits above', () => {
  const a = new Assembly()
  a.place('brick1x4', S({ x: 0, y: 0, z: 0, w: 1, h: 3, d: 4 }))
  a.place('brick1x4', S({ x: 4, y: 0, z: 0, w: 1, h: 3, d: 4 }))
  a.place('plate', S({ x: 0, y: 3, z: 0, w: 6, h: 1, d: 4 }))
  assert.equal(a.restingY(S({ x: 10, y: 0, z: 0, w: 2, h: 1, d: 2 })), 0)
  assert.equal(a.restingY(S({ x: 2, y: 0, z: 0, w: 1, h: 3, d: 2 })), 0) // a pillar fits under the bridge
  assert.equal(a.restingY(S({ x: 2, y: 0, z: 0, w: 1, h: 4, d: 2 })), 8) // too tall to fit under: it goes on top
  assert.equal(a.restingY(S({ x: 2, y: 0, z: 0, w: 1, h: 3, d: 2 }), 2), 8) // aimed above the floor: on top of the plate
})

test('a copy pastes onto the highest part under any of its parts', () => {
  const a = new Assembly()
  a.place('brick1x4', S({ x: 0, y: 0, z: 0, w: 1, h: 3, d: 4 }))
  const p = a.place('plate2x4', S({ x: 0, y: 3, z: 0, w: 2, h: 1, d: 4 }))!
  const clip = a.copy([p.id])!
  assert.equal(a.pasteY(clip, 0, 0, 0), 8)
  assert.equal(a.pasteY(clip, 25, 0, 0), 0)
})

test('copy and paste keep picked colors, on parts and wheel hubs', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  plate.color = 0xff5a5f
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  a.attachWheel(motor.id, -1)!.color = 0x2fbf71
  const ids = a.paste(a.copy([plate.id, motor.id])!, 50, 0, 0)!
  assert.equal(a.parts.find((p) => p.id === ids[0])!.color, 0xff5a5f)
  assert.equal(a.wheels.find((w) => ids.includes(w.id))!.color, 0x2fbf71)
})

test('gears mesh at the right spacing and pass the turning on: slower and the other way, through a whole gear train', () => {
  const a = new Assembly()
  a.place('bar1x12', S({ x: 1, y: 0, z: 0, w: 1, h: 1, d: 12 })) // a bar as narrow as the shafts: wheels and gears clear it both sides
  const motor = a.place('motor', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // shafts along x, side by side 2 studs apart
  const axle = a.place('axle', S({ x: 1, y: 1, z: 2, w: 1, h: 2, d: 2 }))!
  const small = a.attachWheel(motor.id, 1, 8)!
  const big = a.attachWheel(axle.id, 1, 24)! // 8T + 24T radii = 0.5 + 1.5 = 2 studs: they mesh
  assert.deepEqual(a.meshingWith(small).map((g) => g.id), [big.id])
  assert.deepEqual(a.driveOf(axle.id), { motor, ratio: -1 / 3 }) // a third the speed, turning the other way
  assert.equal(ratioWords(-1 / 3), '3× slower, 3× stronger · turns the other way')
  assert.equal(ratioWords(5 / 3), '1.7× faster, 1.7× weaker')
  const wheel = a.attachWheel(axle.id, -1)!
  assert.deepEqual(a.wheelsTurnedBy(motor.id).map((w) => w.id), [wheel.id]) // gears aren't wheels
  assert.equal(a.parentOf(axle.id), motor.id)

  // A second stage: another 24T on a shaft 3 studs further (24T + 24T = 3 studs) turns at the same speed, and back the right way.
  const axle2 = a.place('axle', S({ x: 1, y: 1, z: 5, w: 1, h: 2, d: 2 }))!
  a.attachWheel(axle2.id, 1, 24)
  assert.deepEqual(a.driveOf(axle2.id), { motor, ratio: 1 / 3 })

  // Not meshing: the wrong end (other side), or the wrong spacing.
  const loose = a.place('axle', S({ x: 1, y: 1, z: 7, w: 1, h: 2, d: 2 }))!
  a.attachWheel(loose.id, -1, 8)
  assert.equal(a.driveOf(loose.id), null)
  const copy = a.copy([axle.id])!
  assert.equal(copy.wheels.find((w) => w.teeth)?.teeth, 24) // copies keep their gears
})

test('a gear may not cut into a part, and a part may not be built through a gear', () => {
  const a = new Assembly()
  const plate = a.place('plate', S({ x: 0, y: 0, z: 0, w: 4, h: 1, d: 6 }))!
  const motor = a.place('motor', S({ x: 1, y: 1, z: 2, w: 1, h: 2, d: 2 }))! // in the middle of the plate
  assert.equal(a.blockedBy(motor.id, 1, { teeth: 8 }), plate) // its gear would sink into the plate beside it
  assert.equal(a.attachWheel(motor.id, 1, 8), null)
  assert.equal(a.attachWheel(motor.id, 1), null) // so would a wheel
  const edge = a.place('motor', S({ x: 3, y: 1, z: 0, w: 1, h: 2, d: 2 }))! // its +x end is the plate's edge
  assert.equal(a.blockedBy(edge.id, 1, { teeth: 40 }), null) // past the edge only the floor is near, and gears never touch it
  a.attachWheel(edge.id, 1, 24)
  assert.equal(a.place('brick1x2', S({ x: 4, y: 0, z: 0, w: 1, h: 3, d: 2 })), null) // right where the gear is
})

test('a gear and a wheel share a shaft end: the gear stays by the shaft (still meshing), the wheel moves outside it', () => {
  const a = new Assembly()
  a.place('bar1x12', S({ x: 1, y: 0, z: 0, w: 1, h: 1, d: 12 }))
  const motor = a.place('motor', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  const axle = a.place('axle', S({ x: 1, y: 1, z: 2, w: 1, h: 2, d: 2 }))!
  a.attachWheel(motor.id, 1, 8)
  const wheel = a.attachWheel(axle.id, 1, undefined, true)! // the Large Wheel first...
  assert.equal(a.outset(axle.id, 1), 0)
  const big = a.attachWheel(axle.id, 1, 24)! // ...then a gear on the same end pushes it out
  assert.equal(a.outset(axle.id, 1), STACK_U)
  assert.equal(a.outset(axle.id, 1, 24), 0)
  assert.equal(a.attachWheel(axle.id, 1), null) // one wheel and one gear per end, no more
  assert.equal(a.attachWheel(axle.id, 1, 8), null)
  assert.deepEqual(a.meshingWith(big).map((g) => g.teeth), [8])
  assert.deepEqual(a.wheelsTurnedBy(motor.id).map((w) => w.id), [wheel.id]) // geared down: 3× slower, 3× stronger
  assert.equal(a.driveOf(axle.id)?.ratio, -1 / 3)
  a.remove(big.id)
  assert.equal(a.outset(axle.id, 1), 0) // the wheel moves back in
  assert.ok(a.wheels.some((w) => w.id === wheel.id))
})

test('a Large Wheel snaps on a shaft like a wheel, and copies stay large', () => {
  const a = new Assembly()
  a.place('bar1x8', S({ x: 0, y: 0, z: 0, w: 1, h: 1, d: 8 }))
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  const big = a.attachWheel(motor.id, -1, undefined, true)!
  assert.equal(big.big, true)
  assert.equal(wheelName(big), 'Large Wheel')
  assert.equal(a.attachWheel(motor.id, 1)!.big, undefined) // a plain wheel stays plain
  assert.deepEqual(a.copy([motor.id])!.wheels.map((w) => w.big), [true, undefined])
})

test('a plate stood on its edge holds parts flat on its studs, and they come off with it', () => {
  const a = new Assembly()
  const base = a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))!
  // A 4×6 plate tipped so its studs face +x: 1 layer (2 steps) thick, 4 studs (20 steps) tall, 6 studs deep.
  const wallSize = worldSize({ w: 20, h: 2, d: 30 }, orientation('x+'))
  assert.deepEqual(wallSize, { w: 2, h: 20, d: 30 })
  const wall = a.place('plate', { x: 10, y: 2, z: 0, ...wallSize }, 0, 'x+')!
  assert.equal(wall.up, 'x+')
  assert.deepEqual(a.mates.filter((m) => m.a === wall.id).map((m) => m.b), [base.id]) // its edge stands on the base
  // A Servo Pi flat on the wall's studs, its mount against the wall, clear of the base plate.
  const pi = a.place('pi', { x: 12, y: 7, z: 5, ...worldSize({ w: 15, h: 4, d: 10 }, orientation('x+')) }, 0, 'x+')!
  assert.deepEqual(a.mates.filter((m) => m.a === pi.id).map((m) => m.b), [wall.id])
  assert.equal(a.parentOf(pi.id), null) // the Pi is always on top of the tree
  assert.equal(a.groups().length, 1)
  assert.deepEqual(a.remove(wall.id).sort(), [wall.id, pi.id].sort()) // nothing else holds the Pi up
})

test('parts touching side by side snap together; only an edge or a corner touching does not', () => {
  const a = new Assembly()
  a.place('brick1x2', S({ x: 0, y: 0, z: 0, w: 1, h: 3, d: 2 }))
  a.place('brick1x2', S({ x: 1, y: 0, z: 0, w: 1, h: 3, d: 2 })) // side to side
  a.place('brick1x2', S({ x: 2, y: 0, z: 2, w: 1, h: 3, d: 2 })) // corner to corner with the second
  assert.equal(a.mates.length, 1)
  assert.equal(a.groups().length, 2)
})

test('turning or tipping a motor turns its shaft', () => {
  const box = S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 })
  assert.equal(shaftAxis(box), 'x')
  assert.equal(shaftAxis({ ...box, rot: 1 }), 'z')
  assert.equal(shaftAxis({ ...box, up: 'x+' }), 'y') // on its side against a wall: the shaft stands up
  assert.equal(shaftAxis({ ...box, up: 'x+', rot: 1 }), 'z') // turned on the wall: level again
})

test('connector pins: one per stud of the shared face, at least one on a thin edge, none if not touching', () => {
  const plate = plateAt(0, 0)
  const brick = S({ x: 3, y: 1, z: 0, w: 1, h: 3, d: 4 })
  const pins = pinsBetween(plate, brick)
  assert.equal(pins.length, 4) // a 1×4 brick on studs
  assert.deepEqual(pins[0], { x: 17.5, y: 2, z: 2.5, axis: 'y' }) // on the plate's top, under the first stud
  const wall = { x: 10, y: 2, z: 0, w: 2, h: 20, d: 30 } // a 4×6 plate standing on its edge
  assert.equal(pinsBetween(plate, wall).length, 6) // 1 across its thin edge, by 6 along it
  assert.deepEqual(pinsBetween(plate, S({ x: 10, y: 0, z: 0, w: 1, h: 3, d: 2 })), [])
})

test('a rod goes through the holes of bars lined up, joins them, and takes wheels like an axle; nothing else lets it through', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  // Two bars stood up (studs facing +x), 4 studs apart: their holes run along x.
  const barSize = worldSize({ w: 5, h: 2, d: 40 }, orientation('x+'))
  const left = a.place('bar1x8', { x: 0, y: 2, z: 0, ...barSize }, 0, 'x+')!
  const right = a.place('bar1x8', { x: 20, y: 2, z: 0, ...barSize }, 0, 'x+')!
  const rodBox = { x: -1, y: 4, z: 2, w: 40, h: 1, d: 1 } // through the first hole of each, sticking out 1 step on the left
  assert.deepEqual(a.rodThrough(rodBox)?.map((p) => p.id), [left.id, right.id])
  assert.equal(a.place('rod8', { ...rodBox, z: 3 }), null) // off the hole: it would cut into the bars
  const rod = a.place('rod8', rodBox)!
  assert.deepEqual(a.mates.filter((m) => m.a === rod.id).map((m) => m.b).sort(), [left.id, right.id].sort())
  assert.equal(shaftAxis(rod), 'x')
  assert.ok(a.attachWheel(rod.id, -1))
  assert.equal(a.place('brick1x2', S({ x: 2, y: 0, z: 0, w: 1, h: 3, d: 2 })), null) // a brick can't go through a rod
})

test('a motor turns a rod through gears, though the rod sits half a step off the motor grid (in its bar hole)', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const barSize = worldSize({ w: 5, h: 2, d: 40 }, orientation('x+'))
  a.place('bar1x8', { x: 0, y: 2, z: 0, ...barSize }, 0, 'x+')
  a.place('bar1x8', { x: 20, y: 2, z: 0, ...barSize }, 0, 'x+')
  const rod = a.place('rod8', { x: -1, y: 4, z: 2, w: 40, h: 1, d: 1 })! // shaft at y 4.5, z 2.5
  const motor = a.place('motor', { x: 34, y: 0, z: 7, w: 5, h: 4, d: 10 })! // shaft at y 2, z 12: 9.82 steps away, ends lined up
  a.attachWheel(rod.id, 1, 24)
  a.attachWheel(motor.id, 1, 8) // 8T + 24T mesh at 10 steps; 9.82 is within the slack
  assert.equal(a.driveOf(rod.id)?.motor.id, motor.id)
  assert.equal(a.driveOf(rod.id)?.ratio, -1 / 3) // a third the speed, the other way round
})

test('each LED gets its own GPIO pin, never one a motor wire uses', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const first = a.place('led', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const second = a.place('led', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.equal(first.gpio, 4)
  assert.equal(second.gpio, 14)
  const motor = a.place('motor', S({ x: 2, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  a.plugWire(motor, 'forward', 15) // a student moved a motor wire onto the next LED pin
  assert.equal(a.place('led', S({ x: 0, y: 1, z: 2, w: 1, h: 2, d: 1 }))!.gpio, 7)
})

test('a Distance Sensor gets its own trigger and echo pins, apart from the LEDs', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  a.place('led', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 1 }))
  const sensor = a.place('distance', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.deepEqual([sensor.trigger, sensor.echo], [14, 15])
  assert.equal(a.place('led', S({ x: 2, y: 1, z: 0, w: 1, h: 2, d: 1 }))!.gpio, 7)
})

test('Lift raises the build so parts can hang under it, and deleting its lowest part keeps the rest', () => {
  const a = new Assembly()
  const plate = a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))!
  const pi = a.place('pi', S({ x: 0, y: 1, z: 0, w: 3, h: 2, d: 2 }))!
  assert.equal(a.place('color', S({ x: 0, y: -1, z: 0, w: 1, h: 1, d: 1 })), null) // under the floor: no room yet
  a.lift(LAYER_U)
  const sensor = a.place('color', S({ x: 0, y: 0, z: 0, w: 1, h: 1, d: 1 }))!
  assert.ok(a.mates.some((m) => m.a === sensor.id && m.b === plate.id)) // hangs from the plate
  const wall = a.place('brick2x4', S({ x: 8, y: 0, z: 0, w: 2, h: 3, d: 4 }))! // something else on the floor nearby
  assert.deepEqual(a.remove(sensor.id), [sensor.id]) // the lifted build stays
  assert.deepEqual(a.remove(pi.id), [pi.id]) // and so does its lowest layer, with nothing on the floor under it
  assert.ok(a.parts.includes(plate) && a.parts.includes(wall))
})

test('a build has one Servo Pi: a second one, placed or pasted, is refused', () => {
  const a = new Assembly()
  const pi = a.place('pi', S({ x: 0, y: 0, z: 0, w: 3, h: 2, d: 2 }))!
  assert.equal(a.place('pi', S({ x: 5, y: 0, z: 0, w: 3, h: 2, d: 2 })), null)
  const clip = a.copy(new Set([pi.id]))!
  assert.equal(a.paste(clip, 10 * STUD_U, 0, 0), null)
  assert.equal(a.parts.length, 1)
})

test('a part on a Servo Motor\'s horn gets a revolute mate and moves as its own body; one that also touches the rest jams it', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const servo = a.place('servo', S({ x: 2, y: 1, z: 2, w: 1, h: 2, d: 1 }))!
  const arm = a.place('plate2x8', S({ x: 2, y: 3, z: 0, w: 2, h: 1, d: 8 }))!
  assert.deepEqual(a.mates.find((m) => m.a === arm.id), { kind: 'revolute', a: arm.id, b: servo.id })
  assert.deepEqual(a.onServoHorn(servo.id), [arm.id])
  const groupOf = (id: number) => a.groups().findIndex((g) => g.some((p) => p.id === id))
  assert.notEqual(groupOf(arm.id), groupOf(servo.id)) // it turns: not welded to the servo
  assert.deepEqual(a.jammedServos(), [])
  assert.equal(a.parentOf(arm.id), servo.id) // in the build tree, under its servo
  assert.equal(a.remove(servo.id).includes(arm.id), true) // nothing else holds it up
  // A brick beside the servo reaching up to the arm joins the arm to the base: the servo can't turn.
  const b = new Assembly()
  b.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const s2 = b.place('servo', S({ x: 2, y: 1, z: 2, w: 1, h: 2, d: 1 }))!
  b.place('brick1x2', S({ x: 3, y: 1, z: 2, w: 1, h: 2, d: 2 }))
  b.place('plate2x8', S({ x: 2, y: 3, z: 0, w: 2, h: 1, d: 8 }))
  assert.deepEqual(b.jammedServos().map((p) => p.id), [s2.id])
})

test('a part touching a Servo Motor\'s side (not its horn) is fixed to it', () => {
  const a = new Assembly()
  const servo = a.place('servo', S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 1 }))!
  const brick = a.place('brick1x2', S({ x: 1, y: 0, z: 0, w: 1, h: 2, d: 2 }))!
  assert.equal(a.mates.find((m) => m.a === brick.id)?.kind, 'fixed')
  assert.deepEqual(a.onServoHorn(servo.id), [])
})

test('MCP3008: one chip; knobs and joysticks get free channels (a joystick two in a row); its SPI pins are kept from LEDs', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  assert.ok(a.place('adc', S({ x: 0, y: 1, z: 0, w: 2, h: 1, d: 1 })))
  assert.equal(a.place('adc', S({ x: 0, y: 1, z: 2, w: 2, h: 1, d: 1 })), null)
  const knob = a.place('knob', S({ x: 3, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const stick = a.place('joystick', S({ x: 4, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const knob2 = a.place('knob', S({ x: 5, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.deepEqual([knob.channel, stick.channel, knob2.channel], [0, 1, 3])
  const leds = [0, 1, 2, 3, 4, 5].map((i) => a.place('led', S({ x: i, y: 1, z: 4, w: 1, h: 2, d: 1 }))!)
  assert.ok(leds.every((l) => ![8, 9, 10, 11].includes(l.gpio!)))
})

test('Relays: a Fan takes a free Relay, a new Relay takes a Fan or Pump with none, and a removed Relay switches nothing', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const pump = a.place('pump', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.equal(a.relayOf(pump), undefined)
  const r1 = a.place('relay', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  assert.equal(a.relayOf(pump), r1) // the new Relay took the Pump
  assert.ok(r1.gpio !== undefined)
  const r2 = a.place('relay', S({ x: 2, y: 1, z: 0, w: 1, h: 2, d: 1 }))!
  const fan = a.place('fan', S({ x: 3, y: 1, z: 0, w: 1, h: 3, d: 1 }))!
  assert.equal(a.relayOf(fan), r2) // r1 is busy with the Pump
  a.parts = a.parts.filter((p) => p !== r2)
  assert.equal(a.relayOf(fan), undefined)
})

test('a rod goes through an angle bracket: up through its flat leaf\'s front stud, or front to back through its upright leaf\'s top', () => {
  const a = new Assembly()
  const bracket = a.place('bracket', S({ x: 0, y: 0, z: 0, w: 1, h: 3.5, d: 2 }))!
  assert.deepEqual(a.rodThrough({ x: 2, y: 0, z: 7, w: 1, h: 16, d: 1 })?.map((p) => p.id), [bracket.id])
  assert.equal(a.rodThrough({ x: 2, y: 0, z: 2, w: 1, h: 16, d: 1 }), null) // the back stud: the upright leaf is in the way
  assert.deepEqual(a.rodThrough({ x: 2, y: 4, z: -1, w: 1, h: 1, d: 16 })?.map((p) => p.id), [bracket.id])
  assert.equal(a.rodThrough({ x: -1, y: 4, z: 0, w: 16, h: 1, d: 1 }), null) // across the leaf, not along its holes
})

test('an angle bracket is an L: a part fits in its corner and joins it', () => {
  const a = new Assembly()
  const bracket = a.place('bracket', S({ x: 0, y: 0, z: 0, w: 1, h: 3.5, d: 2 }))!
  assert.deepEqual(cellsOf(bracket), [{ x: 0, y: 0, z: 0, w: 5, h: 2, d: 10 }, { x: 0, y: 2, z: 0, w: 5, h: 5, d: 2 }])
  const brick = a.place('brick1x2', S({ x: 0, y: 1, z: 0.4, w: 1, h: 3, d: 1 }))! // in the inside corner
  assert.ok(brick)
  assert.deepEqual(a.mates, [{ kind: 'fixed', a: brick.id, b: bracket.id }])
  assert.equal(pinsOf(brick, bracket).length, 2) // one on the flat leaf, one on the standing leaf
  assert.equal(a.place('brick1x2', S({ x: 0, y: 0, z: 0, w: 1, h: 1, d: 1 })), null) // inside the flat leaf
  // Turned 180°, the standing leaf moves to the far end.
  const turned = cellsOf({ ...bracket, rot: 2 })
  assert.deepEqual(turned[1], { x: 0, y: 2, z: 8, w: 5, h: 5, d: 2 })
})

test('a hinge and a turntable turn what sits on them, with no motor', () => {
  for (const type of ['hinge', 'turntable'] as const) {
    const a = new Assembly()
    a.place('plate', plateAt(0, 0))
    const pivot = a.place(type, S({ x: 0, y: 1, z: 0, w: 2, h: 1, d: type === 'hinge' ? 1 : 2 }))!
    const lid = a.place('plate', S({ x: 0, y: 2, z: 0, w: 4, h: 1, d: 6 }))!
    assert.deepEqual(a.mates.find((m) => m.a === lid.id), { kind: 'revolute', a: lid.id, b: pivot.id }, type)
    assert.deepEqual(a.onServoHorn(pivot.id), [lid.id])
    assert.equal(a.groups().length, 2, type)
    assert.deepEqual(a.jammedPivots(), [])
  }
})

test('a Rack meshes with a gear whose pitch circle touches its teeth; it slides on what it was put on, and what rides it is fixed to it', () => {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  a.place('plate2x4', S({ x: 0, y: 1, z: 0, w: 2, h: 1, d: 4 }))
  const motor = a.place('motor', { x: 5, y: 4, z: 5, w: 5, h: 4, d: 10 })!
  const rack = a.place('rack8', { x: 10, y: 2, z: 0, w: 5, h: 2, d: 40 })! // flat on the plate, under where the gear goes
  assert.equal(a.rackGear(rack), null)
  const gear = a.attachWheel(motor.id, 1, 8)! // its teeth go into the rack's: allowed
  assert.equal(a.rackGear(rack), gear)
  assert.ok(a.mates.filter((m) => m.a === rack.id).every((m) => m.kind === 'slide'))
  assert.deepEqual(a.jammedRacks(), [])
  const rider = a.place('brick1x2', { x: 10, y: 4, z: 30, w: 5, h: 6, d: 10 })!
  assert.equal(a.mates.find((m) => m.a === rider.id)?.kind, 'fixed')
  assert.deepEqual(a.jammedRacks(), [])
  // A brick on the rack that also stands on the plate welds it to its motor's side: it can't slide.
  a.place('brick1x2', { x: 10, y: 4, z: 10, w: 5, h: 6, d: 10 })
  a.place('brick1x2', { x: 15, y: 2, z: 10, w: 5, h: 6, d: 10 })
  assert.deepEqual(a.jammedRacks().map((p) => p.id), [rack.id])
})

test('a Conveyor Belt is driven at its head roller: a motor in line beside its far end turns it, one at its middle does not', () => {
  const a = new Assembly()
  const belt = a.place('conveyor', { x: 0, y: 0, z: 0, w: 10, h: 4, d: 40 })!
  const middle = a.place('motor', { x: 10, y: 0, z: 15, w: 5, h: 4, d: 10 })!
  assert.equal(a.driveOf(belt.id), null)
  a.remove(middle.id)
  const head = a.place('motor', { x: 10, y: 0, z: 33, w: 5, h: 4, d: 10 })! // its middle (z 38) lines up with the roller (z 36–40)
  assert.equal(a.driveOf(belt.id)?.motor, head)
  assert.equal(a.canAttachWheel(belt.id, -1), false) // a belt takes a gear on its roller, not a wheel
  assert.equal(a.canAttachWheel(belt.id, -1, 8), true)
})

test('a Tank Tread goes on a motor or axle and needs room for its front and back rollers', () => {
  const a = new Assembly()
  a.place('bar1x8', S({ x: 0, y: 0, z: 0, w: 1, h: 1, d: 8 }))
  const motor = a.place('motor', S({ x: 0, y: 1, z: 2, w: 1, h: 2, d: 2 }))!
  const axle = a.place('axle', S({ x: 0, y: 1, z: 6, w: 1, h: 2, d: 2 }))!
  assert.ok(a.attachWheel(axle.id, -1, undefined, undefined, true))
  // A plate on the floor beside the shaft end, just past where a wheel reaches: a tread's front roller doesn't clear it.
  const brick = a.place('plate', plateAt(1, 5))!
  assert.ok(brick)
  assert.ok(a.canAttachWheel(motor.id, 1))
  assert.equal(a.attachWheel(motor.id, 1, undefined, undefined, true), null)
  a.remove(brick.id)
  const tread = a.attachWheel(motor.id, 1, undefined, undefined, true)!
  assert.equal(tread.tread, true)
  assert.equal(wheelName(tread), 'Tank Tread')
})

test('a belt joins two pulleys in line, any distance apart: the same ratio as gears, but the same way round', () => {
  const a = new Assembly()
  a.place('bar1x12', S({ x: 1, y: 0, z: 0, w: 1, h: 1, d: 12 }))
  const motor = a.place('motor', S({ x: 1, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  const axle = a.place('axle', S({ x: 1, y: 1, z: 8, w: 1, h: 2, d: 2 }))! // 8 studs away: far past any gear's reach
  const small = a.attachWheel(motor.id, 1, 8, undefined, undefined, 'pulley')!
  const big = a.attachWheel(axle.id, 1, 24, undefined, undefined, 'pulley')!
  assert.equal(a.beltedTo(small)?.id, big.id)
  assert.deepEqual(a.driveOf(axle.id), { motor, ratio: 1 / 3 })
  assert.equal(wheelName(big), 'Pulley Medium')
  assert.deepEqual(a.meshingWith(small), []) // pulleys don't mesh like gears
  const far = a.attachWheel(axle.id, -1, 8, undefined, undefined, 'pulley')! // the other end: not in the same plane
  assert.equal(a.beltedTo(far), null)
})

test('a worm turns a gear across it, 1 tooth a turn, and locks it', () => {
  const a = new Assembly()
  const motor = a.place('motor', { x: 0, y: 0, z: 0, w: 5, h: 4, d: 10 })! // its shaft along x, at y 2, z 5
  const worm = a.attachWheel(motor.id, 1, undefined, undefined, undefined, 'worm')!
  assert.equal(worm.teeth, 8)
  assert.equal(a.attachWheel(motor.id, 1), null) // no room for a wheel past the worm
  const axle = a.place('axle', { x: 2, y: 4, z: 6, w: 10, h: 4, d: 5 }, 1)! // on the motor, its shaft along z, 4 steps above the worm's
  const gear = a.attachWheel(axle.id, -1, 8)!
  assert.deepEqual(a.wormTurns(worm).map((g) => g.id), [gear.id])
  assert.deepEqual(a.driveOf(axle.id), { motor, ratio: 1 / 8, locked: true })
  assert.equal(a.driveOf(motor.id)?.locked, undefined) // the motor itself isn't behind the worm
})

test('a Universal Joint on a motor turns a rod across it, round the corner, at the same speed', () => {
  const a = new Assembly()
  const motor = a.place('motor', { x: 0, y: 0, z: 0, w: 5, h: 4, d: 10 })! // its shaft along x at y 2, z 5, its end at x 5
  const joint = a.attachWheel(motor.id, 1, undefined, undefined, undefined, 'ujoint')! // its middle at x 5.75
  a.place('brick2x2', { x: 0, y: 0, z: 13, w: 10, h: 6, d: 10 })
  a.place('bar1x4', { x: 3, y: 6, z: 3, w: 5, h: 2, d: 20 }) // lying flat on the brick: its first hole at x 5.5, z 5.5
  const rod = a.place('rod4', { x: 5, y: 3, z: 5, w: 1, h: 20, d: 1 }, 0, 'x+')! // down through the hole, its end 1 step above the joint's middle
  assert.deepEqual(a.ujointTurns(joint).map((p) => p.id), [rod.id])
  assert.deepEqual(a.driveOf(rod.id), { motor, ratio: 1 })
  assert.equal(wheelName(joint), 'Universal Joint')
})

test('an Axle Collar clamps on a rod, spins with it, and takes a gear anywhere along it', () => {
  const a = new Assembly()
  const barSize = worldSize({ w: 5, h: 2, d: 40 }, orientation('x+'))
  a.place('bar1x8', { x: 0, y: 0, z: 0, ...barSize }, 0, 'x+')
  a.place('bar1x8', { x: 20, y: 0, z: 0, ...barSize }, 0, 'x+')
  const rod = a.place('rod8', { x: -1, y: 2, z: 2, w: 40, h: 1, d: 1 })! // its middle at y 2.5, z 2.5
  assert.equal(a.place('collar', { x: 10, y: 5, z: 1.5, w: 1, h: 2, d: 2 }), null) // not round the rod
  const collar = a.place('collar', { x: 10, y: 1.5, z: 1.5, w: 1, h: 2, d: 2 })!
  assert.ok(a.mates.some((m) => m.a === collar.id && m.b === rod.id))
  assert.ok(a.attachWheel(collar.id, 1, 8)) // the rod through the gear doesn't block it
  const motor = a.place('motor', { x: 39, y: 0, z: -3, w: 5, h: 4, d: 10 })! // in line with the rod's end: it turns the rod
  assert.deepEqual(a.driveOf(collar.id), { motor, ratio: 1 })
})

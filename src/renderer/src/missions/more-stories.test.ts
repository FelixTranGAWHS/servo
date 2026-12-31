import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Frame, Has, Story } from './story.ts'
import { crosswalk } from './crosswalk.ts'
import { parkingGarage } from './garage.ts'
import { CODE, escapeRoom } from './escape-room.ts'
import { drawbridge } from './drawbridge.ts'
import { vendingMachine } from './vending.ts'
import { automaticDoor } from './automatic-door.ts'
import { ballLauncher, PITCH } from './ball-launcher.ts'
import { CUT, powerCut } from './power-cut.ts'
import { BELTS, twoBelts } from './two-belts.ts'
import { waterPump } from './water-pump.ts'

const fixed = () => 0.5
const all: Has = { motion: false, buzzer: false, led: true, button: true, lightSensor: false, servo: true, buttons: 4, colors: new Set(['red', 'green']) }
/** Plays a story at 30 frames a second; `build` is what the build does at each moment, given what the story presses. */
function play(s: Story, build: (t: number, pressed: boolean | number) => Partial<Frame>): (boolean | null)[] {
  for (let t = 0; t < 90 && !s.done(); t += 1 / 30) s.step({ t, buzzer: false, light: false, sees: new Set(), ...build(t, s.pressing(t)) })
  assert.ok(s.done(), 'the story finished')
  return s.status()
}

test('Crosswalk: red until the press, green for a while after it', () => {
  let greenUntil = -1
  const good = (t: number, p: boolean | number) => {
    if (p === true && greenUntil < 0) greenUntil = t + 1 + 6 // a second to react, then 6 s of green
    const green = greenUntil > 0 && t > greenUntil - 6 && t < greenUntil
    return { colors: new Set([green ? 'green' : 'red']) }
  }
  assert.deepEqual(play(crosswalk(fixed), good), [true, true, true])
  const s = crosswalk(fixed)
  assert.deepEqual(play(s, () => ({ colors: new Set(['green']) })), [false, true, true])
  assert.match(s.notes(all).join(' '), /before anyone pressed/)
  let until = -1
  const short = crosswalk(fixed)
  assert.deepEqual(play(short, (t, p) => { if (p === true && until < 0) until = t + 3.5; return { colors: new Set([t < until ? 'green' : 'red']) } }), [true, true, false])
  assert.match(short.notes(all).join(' '), /went off while they were still on the road/)
  const never = crosswalk(fixed)
  assert.deepEqual(play(never, () => ({ colors: new Set(['red']) })), [true, false, false])
  assert.match(never.notes(all).join(' '), /never came on/)
})

test('Parking garage: lift on the ticket, hold while the car passes, then close', () => {
  const run = (hold: number, s = parkingGarage(fixed)) => {
    let upUntil = -1
    return { s, status: play(s, (t, p) => { if (p === true && t > upUntil) upUntil = t + 0.3 + hold; return { servos: [t < upUntil && upUntil - hold - 0.3 < t ? 0 : 90, 90] } }) }
  }
  assert.deepEqual(run(7).status, [true, true, true])
  const short = run(3) // the Parking gate starter's wait: it comes down on the car
  assert.deepEqual(short.status, [true, false, true])
  assert.match(short.s.notes(all).join(' '), /Keep it up about 6 s/)
  const stuck = parkingGarage(fixed)
  assert.deepEqual(play(stuck, (t, p) => ({ servos: [t > 3 && (p === true || t > 4) ? 0 : 90] })), [false, true, false], 'stuck up: free parking, and never closed')
  const always = parkingGarage(fixed)
  assert.deepEqual(play(always, (t) => ({ servos: [t < 2 ? 90 : 0] })).slice(0, 1), [false])
})

test('Escape room lock: only 3-1-4-2 opens the door', () => {
  // The program: count right buttons in a row (back to 0 on a wrong one), open after all four.
  const lock = () => {
    let step = 0, held: number | false = false, open = false
    return (_t: number, p: boolean | number) => {
      if (typeof p === 'number' && p !== held) { step = p + 1 === CODE[step] ? step + 1 : p + 1 === CODE[0] ? 1 : 0; if (step === 4) open = true }
      held = typeof p === 'number' ? p : false
      return { servos: [open ? 90 : 0] }
    }
  }
  assert.deepEqual(play(escapeRoom(fixed), lock()), [true, true])
  const any = () => { let n = 0, held: number | false = false; return (_t: number, p: boolean | number) => { if (typeof p === 'number' && p !== held) n++; held = typeof p === 'number' ? p : false; return { servos: [n >= 4 ? 90 : 0] } } }
  const s = escapeRoom(fixed)
  assert.deepEqual(play(s, any()), [false, false], 'opening on any 4 buttons is caught by the wrong code')
  assert.match(s.notes(all).join(' '), /before the whole right code/)
  const locked = escapeRoom(fixed)
  assert.deepEqual(play(locked, () => ({ servos: [0] })), [true, false])
  assert.match(locked.notes({ ...all, buttons: 2 }).join(' '), /Add 2 more Push Buttons/)
})

test('Drawbridge: up when a boat shows up, long enough for it to pass, down after; a boat waits for the bridge', () => {
  /** The program: once a boat is in sight (its sail starts), lift for `hold` s. */
  const run = (hold: number, s = drawbridge(fixed)) => ({ s, status: play(s, (t) => ({ servos: [s.cast.some((c) => t >= c.walk.start && t < c.walk.start + hold) ? 0 : 90] })) })
  assert.deepEqual(run(10).status, [true, true, true])
  assert.deepEqual(run(14).status, [true, true, false], 'up too long: never closed after a boat, but that’s not lifting for no boat')
  const short = run(6.5) // down while boat 1 is under it
  assert.deepEqual(short.status, [true, false, true])
  assert.match(short.s.notes({ ...all, motion: true }).join(' '), /came down on boat 1/)
  const tooSoon = run(5) // down before boat 1 sets off: it waits, and gives up
  assert.deepEqual(tooSoon.status.slice(1, 2), [false])
  assert.match(tooSoon.s.notes({ ...all, motion: true }).join(' '), /had to wait/)
  assert.deepEqual(play(drawbridge(fixed), (t) => ({ servos: [t < 2 ? 90 : 0] })).slice(0, 1), [false], 'up with no boat: the cars are stuck')
  // Never lifted: the boat waits at the bridge (it doesn't sail through), then gives up.
  const never = drawbridge(fixed)
  const before = never.cast[0].walk.at(never.cast[0].walk.arrivals[0] + 1)!.z
  assert.deepEqual(play(never, () => ({ servos: [90] })).slice(1, 2), [false])
  assert.equal(never.cast[0].walk.at(15)!.z, before, 'still waiting at the bridge')
  assert.match(never.caption(15), /never lifted/)
  // Late: the boat waits, then sails once it's up, and the next boat comes that much later.
  const lateS = drawbridge(fixed), plannedSecond = lateS.cast[1].walk.start
  const lift = lateS.cast[0].walk.arrivals[0] + 2 + 4 // 4 s after the boat should have gone
  assert.deepEqual(play(lateS, (t) => ({ servos: [(t >= lift && t < lift + 4) || lateS.cast.slice(1).some((c) => t >= c.walk.start && t < c.walk.start + 10) ? 0 : 90] })), [true, false, true])
  assert.ok(lateS.cast[1].walk.start > plannedSecond + 3)
})

test('Vending machine: one whole turn per press, lined up', () => {
  /** The coil turns `per` degrees (at 360°/s) once each press starts; `late` waits that long first. */
  const run = (per: number, late = 0.5, s = vendingMachine(fixed)) => {
    let goal = 0, deg = 0, wasPressed = false
    const r = play(s, (_t, p) => {
      if (p === true && !wasPressed) goal += per
      wasPressed = p === true
      deg = Math.min(goal, deg + 360 / 30)
      return { steppers: [late > 0 ? deg : 0] }
    })
    return { r, notes: s.notes({ ...all, stepper: true }).join(' ') }
  }
  assert.deepEqual(run(360).r, [true, true, true])
  const two = run(720)
  assert.deepEqual(two.r, [true, false, true])
  assert.match(two.notes, /nobody paid for/)
  const short = run(300)
  assert.deepEqual(short.r.slice(0, 1), [false])
  assert.match(short.notes, /no snack fell/)
  const drift = run(380) // a timed motor, a little over each time: by the third, out of line
  assert.deepEqual(drift.r[2], false)
  assert.match(drift.notes, /out of line/)
  assert.deepEqual(run(0, 0).r, [false, true, true])
})

test('Automatic door: open before they reach it, shut after; they wait at a shut door', () => {
  const has = { ...all, actuator: true, motion: true }
  /** The door starts opening at each `opens` time (s) and shuts `hold` s later, moving at 0.8 a second like the actuator. */
  const run = (opens: (t: number) => boolean, s = automaticDoor(fixed)) => {
    let out = 0
    const r = play(s, (t) => { out = Math.max(0, Math.min(1, out + (opens(t) ? 0.8 : -0.8) / 30)); return { actuators: [out] } })
    return { r, notes: s.notes(has).join(' '), caption: s.caption(90) }
  }
  const s0 = automaticDoor(fixed)
  const arrive = s0.cast.map((c) => c.walk.arrivals[0]) // when each reaches the door, if it's open
  const good = run((t) => arrive.some((a) => t > a - 4 && t < a + 3))
  assert.deepEqual(good.r, [true, true, true])
  const late = run((t) => arrive.some((a) => t > a - 0.5 && t < a + 3)) // opens only once they're nearly there
  assert.deepEqual(late.r[1], false)
  assert.match(late.notes, /had to wait/)
  const never = run(() => false)
  assert.deepEqual(never.r[1], false)
  assert.match(never.notes, /never moved/)
  const always = run(() => true)
  assert.deepEqual(always.r[0], false)
})

test('Ball launcher: kick on the whistle, into the goal, coil off soon', () => {
  const has = { ...all, solenoid: true }
  /** The ball sets off `delay` s after the whistle along x (at 0.4 m/s); the coil stays on `coil` s. */
  const run = (delay: number, x = PITCH.ball.x, coil = 0.3) => {
    const s = ballLauncher(fixed)
    let whistle: number | null = null
    const r = play(s, (t, p) => {
      if (p === true && whistle === null) whistle = t
      const go = whistle === null ? -1 : t - whistle - delay
      const z = go > 0 ? Math.min(PITCH.goal.z + 0.1, PITCH.ball.z + go * 0.4) : PITCH.ball.z
      return { crates: [{ x: go > 0 ? PITCH.ball.x + (x - PITCH.ball.x) * Math.min(1, go) : PITCH.ball.x, y: 0, z, held: false }], solenoids: [go > -0.05 && go < coil ? 1 : 0] }
    })
    return { r, notes: s.notes(has).join(' ') }
  }
  assert.deepEqual(run(0.2).r, [true, true, true])
  assert.deepEqual(run(1.5).r[0], false)
  const wide = run(0.2, 0.6)
  assert.deepEqual(wide.r[1], false)
  assert.match(wide.notes, /wide/)
  const hot = run(0.2, PITCH.ball.x, 1.5)
  assert.deepEqual(hot.r[2], false)
  assert.match(hot.notes, /coil stayed on/)
})

test('Power cut: up after the call, and still up after the power goes', () => {
  const lift = (drop: number) => (t: number) => { // up 14 cm a second after the call; then down `drop` m once the power is out
    const up = Math.min(0.14, Math.max(0, t - CUT.call) * 0.05) - (t >= CUT.cut ? drop : 0)
    return { cargo: [up, up] }
  }
  assert.deepEqual(play(powerCut(), lift(0.003)), [true, true, true]) // a worm creeps a few mm at most
  const s = powerCut()
  assert.deepEqual(play(s, lift(0.04)), [true, true, false]) // plain gears let it slide
  assert.match(s.notes({ motion: false, buzzer: false, led: false, button: true, lightSensor: false, rack: true, motor: true, cargo: 2 }).join(' '), /Worm Gear/)
})

test('Two belts: every parcel off the far end of the second belt, with one motor', () => {
  const speed = 0.25
  const ride = (motors: number, stopAt = Infinity) => (t: number) => ({
    motors,
    items: Array.from({ length: Math.max(0, Math.min(BELTS.count, Math.floor((t - BELTS.first) / BELTS.every) + 1)) }, (_, i) => {
      const along = Math.min(stopAt, (t - BELTS.first - i * BELTS.every) * speed)
      return { color: 'blue', along, across: 0, up: along > 0.66 ? -0.05 : 0 }
    }),
  })
  assert.deepEqual(play(twoBelts(), ride(1)), [true, true])
  assert.deepEqual(play(twoBelts(), ride(2)), [true, false])
  const stuck = twoBelts()
  assert.deepEqual(play(stuck, ride(1, 0.31)), [false, true]) // the second belt doesn't run
  assert.match(stuck.notes({ motion: false, buzzer: false, led: false, button: false, lightSensor: false, conveyor: true, conveyors: 2, motors: 1 }).join(' '), /pulleys/)
})

test('Water pump: 30 presses of the Spring in 15 s, no more than 36', () => {
  const cam = (perSecond: number, stop = Infinity) => (t: number) => ({ springs: [t < stop ? 0.4 - 0.4 * Math.cos(t * perSecond * 2 * Math.PI) : 0] })
  assert.deepEqual(play(waterPump(), cam(3, 10.5)), [true, true, true])
  const slow = waterPump()
  assert.deepEqual(play(slow, cam(1.5, 30)), [true, false, true])
  assert.match(slow.notes({ motion: false, buzzer: false, led: false, button: false, lightSensor: false, spring: true, cam: true, motor: true }).join(' '), /too slow/)
  const spill = waterPump()
  assert.deepEqual(play(spill, cam(3)), [true, true, false])
  assert.match(spill.notes({ motion: false, buzzer: false, led: false, button: false, lightSensor: false }).join(' '), /overflowed/)
  const none = waterPump()
  assert.deepEqual(play(none, () => ({ springs: [0] })), [false, false, false])
  assert.match(none.notes({ motion: false, buzzer: false, led: false, button: false, lightSensor: false }).join(' '), /Add a Spring.*never pressed/)
})

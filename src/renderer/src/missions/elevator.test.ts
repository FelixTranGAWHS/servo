import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FLOOR, LIFT, elevator } from './elevator.ts'

/** Plays the story at 20 frames a second; `height` says where both boxes' bottoms are (m) at time t. */
function play(height: (t: number) => number, boxes = 2) {
  const story = elevator()
  for (let t = 0; t < 20 && !story.done(); t += 0.05) story.step({ t, buzzer: false, light: false, sees: new Set(), cargo: Array(boxes).fill(height(t)) })
  return { status: story.status(), notes: story.notes({ motion: false, buzzer: false, led: false, button: true, lightSensor: false, rack: true, motor: true, cargo: boxes }) }
}
const up = (from: number, rise: number) => (t: number) => 0.3 + Math.min(rise, Math.max(0, t - from) * 0.1)

test('Elevator: up one floor after the call and held there passes; early, short, slipping or one box fails with a reason', () => {
  assert.deepEqual(play(up(LIFT.call, 0.14)).status, [true, true, true])
  assert.deepEqual(play(up(0.5, 0.14)).status, [false, true, true]) // didn't wait for the call
  const stuck = play(() => 0.3)
  assert.deepEqual(stuck.status, [true, false, false])
  assert.match(stuck.notes.join(' '), /3× stronger/)
  assert.deepEqual(play(up(LIFT.call, 0.08)).status, [true, false, false]) // the rack ran out too low
  assert.deepEqual(play(up(LIFT.call, FLOOR.high + 0.05)).status, [true, true, false]) // passed the floor, then kept going
  const slid = play((t) => (t < 6 ? up(LIFT.call, 0.14)(t) : 0.3))
  assert.deepEqual(slid.status, [true, true, false])
  assert.match(slid.notes.join(' '), /slid back/)
  assert.deepEqual(play(up(LIFT.call, 0.14), 1).status, [true, false, false])
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Crate } from './story.ts'
import { PICK, pickAndPlace } from './pick-place.ts'

const HAS = { motion: false, buzzer: false, led: false, button: false, lightSensor: false, servo: true, claw: true }
/** Plays the story at 20 frames a second, the crate wherever `at` puts it. */
function play(at: (t: number) => Crate) {
  const story = pickAndPlace()
  for (let t = 0; t < 20 && !story.done(); t += 0.05) story.step({ t, buzzer: false, light: false, sees: new Set(), crates: [at(t)] })
  return { status: story.status(), notes: story.notes(HAS).join(' ') }
}
const start = { ...PICK.crate, y: 0, held: false }, pad = { ...PICK.pad, y: 0, held: false }
const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k))

test('Pick and place: lifted, carried and lowered onto the pad passes', () => {
  const r = play((t) => t < 1 ? start : t < 2 ? { ...start, y: lerp(0, 0.12, t - 1), held: true }
    : t < 3 ? { x: lerp(start.x, pad.x, t - 2), y: 0.12, z: lerp(start.z, pad.z, t - 2), held: true }
      : t < 4 ? { ...pad, y: lerp(0.12, 0, t - 3), held: true } : pad)
  assert.deepEqual(r.status, [true, true, true])
})

test('Pick and place: dropping it from high up, or never catching it, fails with a reason', () => {
  const fall = (t: number) => Math.max(0, 0.12 - 4.9 * (t - 3) ** 2) // let go 12 cm up at t = 3
  const dropped = play((t) => t < 1 ? start : t < 2 ? { ...start, y: lerp(0, 0.12, t - 1), held: true }
    : t < 3 ? { x: lerp(start.x, pad.x, t - 2), y: 0.12, z: lerp(start.z, pad.z, t - 2), held: true } : { ...pad, y: fall(t) })
  assert.equal(dropped.status[2], false)
  assert.match(dropped.notes, /fell too far/)
  const missed = play(() => start)
  assert.deepEqual(missed.status, [false, false, false])
  assert.match(missed.notes, /never caught/)
})

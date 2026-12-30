import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Crate } from './story.ts'
import { MARS, marsRover } from './mars-rover.ts'

const HAS = { motion: false, buzzer: false, led: false, button: false, lightSensor: false, motor: true, claw: true, solar: true }
/** Plays the story at 20 frames a second: the rock wherever `at` puts it, the panel catching `solar` of the sun. */
function play(at: (t: number) => Crate, solar: number) {
  const story = marsRover()
  for (let t = 0; t < 30 && !story.done(); t += 0.05) story.step({ t, buzzer: false, light: false, sees: new Set(), crates: [at(t)], solar })
  return { status: story.status(), notes: story.notes(HAS).join(' ') }
}
const rock = { ...MARS.rock, y: 0, held: false }
const fetched = (t: number): Crate => t < 2 ? rock : t < 4 ? { ...rock, z: MARS.rock.z + (MARS.tray.z - MARS.rock.z) * (t - 2) / 2, held: true } : { ...MARS.tray, y: 0, held: true }

test('Mars rover: grabbing the rock and bringing it to the tray with the panel facing the sun passes', () => {
  assert.deepEqual(play(fetched, 0.94).status, [true, true, true])
})

test('Mars rover: a flat panel, or never catching the rock, fails with a reason', () => {
  const flat = play(fetched, 0.33)
  assert.deepEqual(flat.status, [true, true, false])
  assert.match(flat.notes, /stand it up/)
  const missed = play(() => rock, 0.94)
  assert.deepEqual(missed.status, [false, false, true])
  assert.match(missed.notes, /never caught/)
})

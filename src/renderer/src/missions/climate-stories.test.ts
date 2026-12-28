import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Frame, Story } from './story.ts'
import { SERVER, serverRoom } from './server-room.ts'
import { SOIL, greenhouse } from './greenhouse.ts'
import { petFeeder } from './pet-feeder.ts'

const fixed = () => 0.5
/** Plays a story at 20 frames a second; `program` turns what the sensors read (and the clock) into what the build does. */
function play(story: Story, program: (read: { temp: number; soil: number; hour: number; t: number }) => Partial<Frame>) {
  for (let t = 0; t < 120 && !story.done(); t += 0.05) {
    const c = story.climate?.(t) ?? { temperature: 21, moisture: 0 }
    story.step({ t, buzzer: false, light: false, sees: new Set(), ...program({ temp: c.temperature, soil: c.moisture, hour: story.light?.(t).hour ?? 12, t }) })
  }
  return story.status()
}

test('Server room: a fan switched by the temperature passes; no fan overheats; a fan always on wastes power', () => {
  assert.deepEqual(play(serverRoom(fixed), ({ temp }) => ({ fan: temp > 26 })), [true, true])
  assert.deepEqual(play(serverRoom(fixed), () => ({ fan: false })), [false, true])
  assert.deepEqual(play(serverRoom(fixed), () => ({ fan: true })), [true, false])
  const s = serverRoom(fixed)
  play(s, ({ temp }) => ({ fan: temp > 26 }))
  assert.ok(s.climate!(0).temperature < SERVER.hot)
})

test('Greenhouse: watering between damp and wet passes; never watering dries out; always watering floods', () => {
  let pumping = false
  assert.deepEqual(play(greenhouse(fixed), ({ soil }) => { if (soil < 0.4) pumping = true; if (soil > 0.6) pumping = false; return { pump: pumping } }), [true, true])
  const dry = greenhouse(fixed)
  assert.deepEqual(play(dry, () => ({ pump: false })), [false, true])
  assert.ok(dry.climate!(0).moisture < SOIL.dry)
  assert.deepEqual(play(greenhouse(fixed), () => ({ pump: true })), [true, false])
})

test('Pet feeder: one serving at 7 and at 17 passes; an open hatch all day snacks; a timer from the start misses', () => {
  // The hatch: 90° shut, 0° open. Open for 1 s once the clock reaches each meal.
  const feeder = () => {
    const openedAt = new Map<number, number>()
    return ({ hour, t }: { hour: number; t: number }) => {
      for (const meal of [7, 17]) if (hour >= meal && !openedAt.has(meal)) openedAt.set(meal, t)
      return { servos: [[...openedAt.values()].some((t0) => t - t0 < 1) ? 0 : 90] }
    }
  }
  assert.deepEqual(play(petFeeder(fixed), feeder()), [true, true, true])
  assert.deepEqual(play(petFeeder(fixed), ({ t }) => ({ servos: [t < 1.5 ? 90 : 0] })), [true, true, false])
  assert.deepEqual(play(petFeeder(fixed), () => ({ servos: [90] })), [false, false, true])
  // A timer that opens 1.2 s after the start: on a 6:00 start that's 6:36, before breakfast (a snack, and no breakfast).
  assert.deepEqual(play(petFeeder(() => 0), ({ t }) => ({ servos: [t > 1.2 && t < 2 ? 0 : 90] })).slice(0, 1), [false])
})

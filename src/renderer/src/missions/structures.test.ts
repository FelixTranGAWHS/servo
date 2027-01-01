import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PROP, type CourseRun } from './course.ts'
import { BRIDGE, BRIDGE_MISSION, CRANE, CRANE_MISSION, TOWER, TOWER_MISSION } from './structures.ts'

const run = (r: Partial<CourseRun>): CourseRun => ({ x: 0, z: 0, low: 0, time: 5, bumps: 0, distance: 0, tipped: false, onTop: 0, items: [], itemsStart: [], strayed: false, ...r })
/** A crate whose bottom is this high (m). */
const crateAt = (y: number) => [{ x: 0, z: 0, y: y + PROP.crate.size / 2 }]

test('Bridge: a crate held up long enough passes; an overloaded joint, the water or a dropped crate fails', () => {
  assert.ok(BRIDGE_MISSION.judge(run({ items: crateAt(0.05), onTop: BRIDGE.hold })).finished)
  const strained = BRIDGE_MISSION.judge(run({ items: crateAt(0.05), strained: true }))
  assert.ok(strained.over && !strained.finished && strained.notes.some((n) => n.includes('truss')))
  assert.ok(!BRIDGE_MISSION.judge(run({ items: crateAt(0.05), strained: true, time: 1 })).over) // the landing's jolt doesn't count
  assert.ok(BRIDGE_MISSION.judge(run({ items: crateAt(0.05), wet: true })).over)
  assert.ok(BRIDGE_MISSION.judge(run({ items: crateAt(0) })).notes.some((n) => n.includes('fell in')))
  assert.ok(BRIDGE_MISSION.keepOff!(BRIDGE.river.x, 0) && !BRIDGE_MISSION.keepOff!(BRIDGE.river.x - BRIDGE.river.half - 0.01, 0))
})

test('Crane: it must hold the crate high; tipping in says to add a Counterweight', () => {
  assert.ok(!CRANE_MISSION.onTarget(run({ items: crateAt(CRANE.up - 0.05) })))
  assert.ok(CRANE_MISSION.onTarget(run({ items: crateAt(CRANE.up + 0.01) })))
  const tipped = CRANE_MISSION.judge(run({ items: crateAt(0), wet: true, lean: 30 }))
  assert.deepEqual(tipped.notes, ['The crane tipped into the water: put a Counterweight on the back end, over the dock.'])
  assert.equal(CRANE_MISSION.score!.of(run({ parts: 9 })), 9)
})

test('Tallest tower: tall enough and standing at the end passes, scored in cm; blown over or off the pad fails', () => {
  const tall = { high: TOWER.tall + 0.1, start: { x: 0, z: 0, high: TOWER.tall + 0.1 } }
  assert.ok(TOWER_MISSION.judge(run({ ...tall, time: TOWER.limit })).finished)
  assert.equal(TOWER_MISSION.score!.of(run(tall)), 60)
  assert.ok(!TOWER_MISSION.judge(run({ ...tall, time: 3 })).over)
  assert.ok(TOWER_MISSION.judge(run({ ...tall, time: 3, lean: 40 })).notes.some((n) => n.includes('blew it over')))
  assert.ok(TOWER_MISSION.judge(run({ ...tall, time: 3, wet: true })).over)
  assert.ok(TOWER_MISSION.keepOff!(0, 0) && !TOWER_MISSION.keepOff!(TOWER.pad.x, TOWER.pad.z))
})

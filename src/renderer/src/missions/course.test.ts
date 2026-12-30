import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAZE, PROP, RAMP_CLIMB, judgeMaze, judgeRamp, rampProfile, wallLine, type CourseRun } from './course.ts'

const run = (r: Partial<CourseRun>): CourseRun => ({ x: 0, z: 0, low: 0, time: 5, bumps: 0, distance: 1, tipped: false, onTop: 0, items: [], itemsStart: [], strayed: false, ...r })

test('wallLine lays walls end to end along a line, covering it', () => {
  const w = wallLine(0, 0, 0, -0.5) // 2.5 walls long: 3, the last overlapping
  assert.equal(w.length, 3)
  assert.ok(w.every((p) => p.kind === 'wall' && p.rot === 1 && p.x === 0))
  assert.ok(Math.abs(w[0].z + PROP.wall.length / 2) < 1e-9 && Math.abs(w[2].z + 0.5 - PROP.wall.length / 2) < 1e-9)
})

test('Maze: the green square, clean and in time passes; a bump or running out of time fails', () => {
  const end = { x: MAZE.finish.x, z: MAZE.finish.z }
  assert.ok(judgeMaze(run(end)).finished)
  const bumped = judgeMaze(run({ ...end, bumps: 3 }))
  assert.ok(!bumped.finished && bumped.over && bumped.notes.some((n) => n.includes('wall')))
  assert.ok(!judgeMaze(run({ ...end, time: MAZE.limit + 1 })).finished)
  assert.ok(judgeMaze(run({ distance: 0 })).notes[0].includes('Distance Sensor'))
})

test('Ramp climb: on top long enough passes; stuck at the bottom says why', () => {
  assert.ok(judgeRamp(run({ ...RAMP_CLIMB.top, low: 0.03, onTop: RAMP_CLIMB.stay })).finished)
  const stuck = judgeRamp(run({ z: -0.2, low: 0 }))
  assert.ok(!stuck.finished && stuck.notes[0].startsWith('Stuck'))
  assert.ok(judgeRamp(run({ tipped: true })).over)
})

test('the physics ramp buries its front edge under the floor; the one you see starts on it', () => {
  assert.ok(Math.min(...rampProfile(true).map(([, y]) => y)) < 0)
  assert.equal(Math.min(...rampProfile().map(([, y]) => y)), 0)
  assert.equal(Math.max(...rampProfile(true).map(([, y]) => y)), PROP.ramp.rise)
})

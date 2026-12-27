import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COURSE, FINISH, STRAY, TIME_LIMIT, fromCourse, judge, paintAt, type LineRun } from './line-follow.ts'
import { TAPE } from '../ui/floor-tape.ts'

const run = (o: Partial<LineRun> = {}): LineRun => ({ sensors: 2, start: { x: 0.12, z: 0.16 }, now: { x: FINISH.x, z: FINISH.z }, worst: 0.05, time: 20, ...o })

test('Line follow: a run that stays on the tape and finishes in time passes; each goal fails on its own', () => {
  assert.deepEqual(Object.values(judge(run())).slice(0, 3), [true, true, true])
  assert.equal(judge(run({ worst: STRAY + 0.01 })).finished, false)
  assert.match(judge(run({ worst: STRAY + 0.01, now: { x: 0.9, z: -0.9 } })).notes.join(), /tight turn/)
  assert.equal(judge(run({ time: TIME_LIMIT + 1 })).fast, false)
  assert.equal(judge(run({ now: { x: 0.6, z: -0.8 } })).finished, false) // not there yet
  assert.equal(judge(run({ start: { x: 0.9, z: -1.2 } })).finished, false) // built near the end
  assert.match(judge(run({ sensors: 1 })).notes.join(), /second/)
})

test('Line follow: the tape is tape, the finish is painted, bare floor is not; the course is joined up', () => {
  for (const [x, z] of COURSE) assert.equal(paintAt(x, z), TAPE.color)
  assert.ok(![null, TAPE.color].includes(paintAt(FINISH.x + 0.08, FINISH.z))) // light green: not a line
  assert.equal(paintAt(-0.5, 0), null)
  assert.ok(COURSE.slice(1).every((p, i) => Math.hypot(p[0] - COURSE[i][0], p[1] - COURSE[i][1]) < 0.75))
  assert.equal(fromCourse(0.12, 0), 0)
})

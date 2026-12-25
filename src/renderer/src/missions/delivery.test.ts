import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colorName } from '../physics/color-name.ts'
import { BUDGET_MAH, LINE, PAINT, better, judge, paintAt, type RunState } from './delivery.ts'

const run = (o: Partial<RunState> = {}): RunState => ({
  cargo: { x: 0.1, z: -1.0, startX: 0.1, startZ: 0.1 }, front: LINE.z1 + 0.05, moving: false, usedMah: 1, unlimited: false, ...o,
})

test('a robot that delivers, stops at the line and stays in budget passes', () => {
  const c = judge(run())
  assert.deepEqual([c.delivered, c.stopped, c.budget, c.notes.length], [true, true, true, 0])
})

test('each goal fails on its own', () => {
  assert.equal(judge(run({ cargo: { x: 0.1, z: -0.3, startX: 0.1, startZ: 0.1 } })).delivered, false) // short of B
  assert.equal(judge(run({ cargo: { x: 0.1, z: LINE.z0 + 0.01, startX: 0.1, startZ: 0.1 } })).delivered, true) // on the line still counts
  assert.equal(judge(run({ cargo: { x: 0.1, z: LINE.z0 - 0.01, startX: 0.1, startZ: 0.1 } })).delivered, false) // past it
  assert.equal(judge(run({ cargo: { x: 0.1, z: -1.0, startX: 0.1, startZ: -1.0 } })).delivered, false) // built in B already
  assert.equal(judge(run({ cargo: null })).delivered, false)
  assert.equal(judge(run({ front: LINE.z0 - 0.01 })).stopped, false) // past the line
  assert.equal(judge(run({ front: -0.5 })).stopped, false) // stopped far before it
  assert.match(judge(run({ front: -0.5 })).notes.join(), /short/)
  assert.equal(judge(run({ moving: true })).stopped, false)
  assert.equal(judge(run({ usedMah: BUDGET_MAH + 0.1 })).budget, false)
  assert.equal(judge(run({ unlimited: true })).budget, false)
})

test('the line is painted red, B reads yellow, and fewer parts beat less energy', () => {
  assert.equal(paintAt(0.1, (LINE.z0 + LINE.z1) / 2), PAINT.line)
  assert.equal(paintAt(5, 5), null)
  const rgb = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
  assert.deepEqual([PAINT.a, PAINT.b, PAINT.line].map((h) => colorName(rgb(h))), ['white', 'yellow', 'red'])
  assert.ok(better({ parts: 8, mah: 1.5 }, { parts: 9, mah: 0.5 }))
  assert.ok(better({ parts: 8, mah: 0.5 }, { parts: 8, mah: 0.6 }))
  assert.ok(!better({ parts: 8, mah: 0.7 }, { parts: 8, mah: 0.6 }))
})

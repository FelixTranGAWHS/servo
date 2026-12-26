import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TAPE, onStroke, type Stroke } from './floor-tape.ts'

test('a point is on tape within half its width of the line, at the ends too', () => {
  const s: Stroke = [[0, 0], [1, 0], [1, 1]]
  assert.ok(onStroke(s, 0.5, TAPE.width / 2 - 0.001))
  assert.ok(!onStroke(s, 0.5, TAPE.width / 2 + 0.001))
  assert.ok(onStroke(s, 1.005, 0.5)) // on the second stretch
  assert.ok(!onStroke(s, -0.02, 0)) // past its start
})

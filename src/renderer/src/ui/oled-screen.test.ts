import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wrap, lastLines, ROWS, COLS } from './oled-screen.ts'

test('OLED screen: long prints wrap at spaces, and only the newest lines that fit are shown', () => {
  assert.deepEqual(wrap('hello world', 7), ['hello', 'world'])
  assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij'])
  assert.deepEqual(wrap('a\nb', 10), ['a', 'b'])
  const lines = Array.from({ length: 9 }, (_, i) => `line ${i}`)
  assert.deepEqual(lastLines(lines), lines.slice(-ROWS))
  assert.equal(lastLines(['x'.repeat(COLS * 2)]).length, 2)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digitsOf } from './segment-display.ts'

test('7-segment display: digits, letters it can draw, padding to 4, and the colon for a clock', () => {
  assert.deepEqual(digitsOf('42').digits, ['bcfg', 'abdeg', '', ''])
  assert.deepEqual(digitsOf('hi').digits, ['bcefg', 'ef', '', ''])
  assert.equal(digitsOf('12:59').colon, true)
  assert.deepEqual(digitsOf('12:59').digits, ['bc', 'abdeg', 'acdfg', 'abcdfg'])
  assert.deepEqual(digitsOf('12345').digits.length, 4)
  assert.deepEqual(digitsOf('W').digits[0], '') // it can't draw a W
})

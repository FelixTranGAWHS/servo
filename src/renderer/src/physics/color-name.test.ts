import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colorName } from './color-name.ts'

test('colors get their everyday names', () => {
  const hex = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
  assert.equal(colorName(hex(0xffffff)), 'white') // the floor
  assert.equal(colorName(hex(0x111111)), 'black')
  assert.equal(colorName(hex(0x9aa3ad)), 'gray')
  assert.equal(colorName(hex(0x4f7cff)), 'blue') // a plate
  assert.equal(colorName(hex(0xff8a3d)), 'orange') // a brick
  assert.equal(colorName(hex(0xe53935)), 'red')
  assert.equal(colorName(hex(0xf2c200)), 'yellow')
  assert.equal(colorName(hex(0x2fbf71)), 'green')
  assert.equal(colorName(hex(0x6a42c2)), 'purple')
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assembly } from './assembly.ts'

const plateAt = (x: number, z: number) => ({ x, y: 0, z, w: 4, h: 1, d: 6 })

test('a beam on a plate gets a fixed mate and they form one group', () => {
  const a = new Assembly()
  const plate = a.place('plate', plateAt(0, 0))!
  const beam = a.place('beam', { x: 3, y: 1, z: 0, w: 1, h: 3, d: 4 })!
  assert.deepEqual(a.mates, [{ kind: 'fixed', a: beam.id, b: plate.id }])
  assert.equal(a.groups().length, 1)
})

test('overlapping, floating and below-floor parts are refused', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  assert.equal(a.place('plate', plateAt(2, 2)), null) // overlaps
  assert.equal(a.place('beam', { x: 0, y: 5, z: 0, w: 1, h: 3, d: 4 }), null) // floating
  assert.equal(a.place('plate', { ...plateAt(10, 0), y: -1 }), null) // under floor
})

test('a beam overhanging the edge still mates; a part on the floor stays separate', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  a.place('beam', { x: 2, y: 1, z: 0, w: 4, h: 3, d: 1 }) // half off the plate
  a.place('plate', plateAt(10, 0))
  assert.equal(a.mates.length, 1)
  assert.equal(a.groups().length, 2)
})

test('a beam bridging two plates mates to both, joining them', () => {
  const a = new Assembly()
  a.place('plate', plateAt(0, 0))
  a.place('plate', plateAt(4, 0))
  a.place('beam', { x: 2, y: 1, z: 0, w: 4, h: 3, d: 1 })
  assert.equal(a.mates.length, 2)
  assert.equal(a.groups().length, 1)
})

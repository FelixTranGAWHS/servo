import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assembly } from './assembly.ts'
import { History } from './history.ts'

const plate = (x: number) => ({ x, y: 0, z: 0, w: 4, h: 1, d: 6 })

test('undo steps back one change at a time, and a batch undoes in one step', () => {
  const a = new Assembly()
  const h = new History(a)
  a.place('plate', plate(0)); h.record()
  a.place('plate', plate(4)); h.record()
  h.record() // nothing changed: no extra undo step
  h.batch(() => { a.place('plate', plate(8)); h.record(); a.place('plate', plate(12)); h.record() })
  assert.equal(a.parts.length, 4)
  assert.ok(h.undo()); assert.equal(a.parts.length, 2) // the whole batch at once
  assert.ok(h.undo()); assert.equal(a.parts.length, 1)
  assert.ok(h.undo()); assert.equal(a.parts.length, 0)
  assert.equal(h.undo(), false) // back at the start
})

test('redo brings back what undo took away, until a new change is made', () => {
  const a = new Assembly()
  const h = new History(a)
  a.place('plate', plate(0)); h.record()
  a.place('plate', plate(4)); h.record()
  assert.equal(h.redo(), false) // nothing undone yet
  h.undo(); h.undo()
  assert.ok(h.redo()); assert.equal(a.parts.length, 1)
  assert.ok(h.redo()); assert.equal(a.parts.length, 2)
  assert.equal(h.redo(), false)
  h.undo()
  a.place('plate', plate(8)); h.record() // a new change: the undone plate is gone for good
  assert.equal(h.redo(), false)
  assert.equal(a.parts.length, 2)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { jointsOf, strain } from './strength.ts'

const v = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z)

test('a beam sticking out past its support bends the joint by its weight times its reach, shared by the pins across', () => {
  // A (on the floor, from x -0.1 to 0.1) holds B (from 0.1 to 0.3) out in the air, joined at x 0.1.
  const centers = new Map([[1, v(0)], [2, v(0.2)]])
  const one = jointsOf(centers, [{ a: 1, b: 2, pins: [v(0.1)] }])
  assert.equal(one.length, 1)
  assert.deepEqual([...one[0].side], [1])
  // At rest: A and B weigh 1 N each; the floor pushes up 2 N at A's right edge (B's weight tips A onto it).
  const pushes = [
    { part: 1, at: v(0), force: v(0, -1) }, { part: 2, at: v(0.2), force: v(0, -1) },
    { part: 1, at: v(0.1), force: v(0, 2) },
  ]
  assert.ok(Math.abs(strain(one, pushes, 0.05)[0] - 2) < 1e-9) // 1 N × 0.1 m = 0.1 N·m, on one pin of 0.05 N·m: twice its limit
  const two = jointsOf(centers, [{ a: 1, b: 2, pins: [v(0.1, 0, -0.02), v(0.1, 0, 0.02)] }])
  assert.ok(Math.abs(strain(two, pushes, 0.05)[0] - 1) < 1e-9) // two pins: at the limit
})

test('a bridge: the middle joint takes the load, and two beams side by side share it', () => {
  // Two halves (1: x 0–0.2, 2: x 0.2–0.4) on supports at each end, 2 N in the middle: 0.2 N·m at the middle joint (PL/4).
  const pushes = [
    { part: 1, at: v(0.2), force: v(0, -1) }, { part: 2, at: v(0.2), force: v(0, -1) }, // the load, split across the joint
    { part: 1, at: v(0), force: v(0, 1) }, { part: 2, at: v(0.4), force: v(0, 1) }, // the banks
  ]
  const single = jointsOf(new Map([[1, v(0.1)], [2, v(0.3)]]), [{ a: 1, b: 2, pins: [v(0.2)] }])
  assert.ok(Math.abs(strain(single, pushes, 0.1)[0] - 2) < 1e-9) // on one pin that holds 0.1 N·m: twice its limit
  // A second pair of halves beside the first (3 and 4, a stud further on), joined the same way, and tied to the first at
  // both ends: a loop, so a plane cuts it, and twice the pins cross the middle.
  const centers = new Map([[1, v(0.1)], [2, v(0.3)], [3, v(0.1, 0, 0.04)], [4, v(0.3, 0, 0.04)]])
  const pair = jointsOf(centers, [{ a: 1, b: 2, pins: [v(0.2)] }, { a: 3, b: 4, pins: [v(0.2, 0, 0.04)] }, { a: 1, b: 3, pins: [v(0.1, 0, 0.02)] }, { a: 2, b: 4, pins: [v(0.3, 0, 0.02)] }])
  assert.equal(pair[0].crossing, 2)
  assert.equal(pair[2].crossing, 2) // along the bridge: the two ties between the beams
  assert.ok(Math.abs(strain(pair, pushes, 0.1)[0] - 1) < 1e-9) // two pins: at the limit
})

test('a big part reaching past a joint still counts on its own side, when the mates make no loop', () => {
  // A plate (its middle far along z) under a brick at its start, a bar on the brick reaching out past the plate's middle.
  const centers = new Map([[1, v(0, 0, 0.16)], [2, v(0, 0.04, 0.04)], [3, v(0, 0.08, 0.24)]])
  const joints = jointsOf(centers, [{ a: 2, b: 1, pins: [v(0, 0.02, 0.04)] }, { a: 3, b: 2, pins: [v(0, 0.065, 0.04)] }])
  assert.deepEqual([...joints[1].side], [3])
})

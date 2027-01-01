import * as THREE from 'three'

// Strength, faked simply (no real stress analysis): parts snapped together are one rigid body in the physics, so nothing
// there can bend. Instead, each fixed mate is a cut across the body, between the parts on its two sides (for a mate in a
// loop: a plane through its pins, square to the line between the two parts' centers). Every force on one side of it (weights, and pushes from the floor, supports and loads)
// turns about the cut; that bending moment, shared by all the pins that cross the plane, is what the joint must hold.
// All in the body's own frame (where the parts were built), so the cuts never move.

/** A fixed mate between parts a and b, seen as a cut across their body. */
export interface Joint {
  a: number
  b: number
  /** The middle of its pins. */
  at: THREE.Vector3
  /** From a's center toward b's (unit): the cut's plane is square to it. */
  along: THREE.Vector3
  /** The parts on a's side of the cut. */
  side: Set<number>
  /** How many pins cross the cut: this mate's and any other mate's that joins the two sides (two bars side by side hold twice as much). */
  crossing: number
}

/** A force on a part (N), where it pushes. */
export interface Push { part: number; at: THREE.Vector3; force: THREE.Vector3 }

/** The cuts of one rigid body: its parts' centers, and its fixed mates with their pins' positions. */
export function jointsOf(centers: Map<number, THREE.Vector3>, mates: { a: number; b: number; pins: THREE.Vector3[] }[]): Joint[] {
  const joints: Joint[] = []
  for (const m of mates) {
    const ca = centers.get(m.a), cb = centers.get(m.b)
    if (!ca || !cb) continue
    const along = cb.clone().sub(ca)
    if (along.lengthSq() < 1e-10) continue // one inside the other's middle: no way to cut between them
    along.normalize()
    const at = m.pins.length ? m.pins.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(m.pins.length) : ca.clone().add(cb).multiplyScalar(0.5)
    // Without this mate, is the body in two pieces? Then they're the sides (exact). If it's in a loop of mates, the plane
    // decides, by where each part's middle is (rough for a big part that reaches across it).
    const reached = new Set([m.a])
    for (const todo = [m.a]; todo.length;) {
      const id = todo.pop()!
      for (const n of mates) {
        if (n === m) continue
        const next = n.a === id ? n.b : n.b === id ? n.a : null
        if (next !== null && !reached.has(next)) { reached.add(next); todo.push(next) }
      }
    }
    const side = !reached.has(m.b) ? reached
      : new Set([...centers].filter(([id, c]) => id === m.a || (id !== m.b && c.clone().sub(at).dot(along) < 0)).map(([id]) => id))
    const crossing = mates.filter((n) => side.has(n.a) !== side.has(n.b)).reduce((s, n) => s + Math.max(1, n.pins.length), 0)
    joints.push({ a: m.a, b: m.b, at, along, side, crossing })
  }
  return joints
}

/**
 * How hard each joint is bent, as a share of what its pins hold (1 = at the limit). Both sides' moments about the cut
 * are worked out and the smaller kept: at rest they match, and a side missing a force this can't see (a wheel's or a
 * servo horn's joint) only ever comes out bigger.
 */
export function strain(joints: Joint[], pushes: Push[], pinStrength: number): number[] {
  const r = new THREE.Vector3(), m = new THREE.Vector3()
  return joints.map((j) => {
    const mine = new THREE.Vector3(), theirs = new THREE.Vector3()
    for (const p of pushes) (j.side.has(p.part) ? mine : theirs).add(m.crossVectors(r.subVectors(p.at, j.at), p.force))
    const bend = (v: THREE.Vector3) => v.clone().addScaledVector(j.along, -v.dot(j.along)).length() // twisting about the line doesn't bend it
    return Math.min(bend(mine), bend(theirs)) / (pinStrength * j.crossing)
  })
}

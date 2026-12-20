// Which way a part faces, as plain integer math (no Three.js), so assembly.ts can use it and it can be unit tested.
// A part is modeled in its own frame: width along x, height along y (its studs or mount on top), depth along z.
// Its orientation is where its top points (up) and its quarter turns around that (rot), like turning it in your hand.

/** Where a part's top (its studs) points: up as usual, or tipped onto its side facing one of the four sideways directions. */
export type Dir = 'y+' | 'x+' | 'x-' | 'z+' | 'z-'
export type Axis = 'x' | 'y' | 'z'
export const AXES: Axis[] = ['x', 'y', 'z']
/** A rotation with only 0, 1 and -1 in it (quarter turns), row by row: world = M · local. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

const mul = (a: Mat3, b: Mat3): Mat3 =>
  [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[3 * r] * b[c] + a[3 * r + 1] * b[3 + c] + a[3 * r + 2] * b[6 + c])) as Mat3
/** k quarter turns around the vertical axis (same direction as Three.js rotation.y). */
function turnY(k: number): Mat3 {
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][((k % 4) + 4) % 4]
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
/** Tips a part so its top points this way. */
const TIP: Record<Dir, Mat3> = {
  'y+': [1, 0, 0, 0, 1, 0, 0, 0, 1],
  'x+': [0, 1, 0, -1, 0, 0, 0, 0, 1], // a quarter turn around z: top → +x
  'x-': [0, -1, 0, 1, 0, 0, 0, 0, 1],
  'z+': [1, 0, 0, 0, 0, -1, 0, 1, 0], // a quarter turn around x: top → +z
  'z-': [1, 0, 0, 0, 0, 1, 0, -1, 0],
}

/** The rotation for a part whose top points `up`, turned `rot` quarter turns around it. */
export const orientation = (up: Dir = 'y+', rot = 0): Mat3 => mul(TIP[up], turnY(rot))

/** A part's size in the world (w along x, h along y, d along z), from its own size, once turned. */
export function worldSize(size: { w: number; h: number; d: number }, m: Mat3): { w: number; h: number; d: number } {
  const local = [size.w, size.h, size.d]
  const along = (r: number) => Math.abs(m[3 * r]) * local[0] + Math.abs(m[3 * r + 1]) * local[1] + Math.abs(m[3 * r + 2]) * local[2]
  return { w: along(0), h: along(1), d: along(2) }
}

/** The world axis one of the part's own axes (0 = x, 1 = y, 2 = z) ends up along, e.g. where a motor's shaft (its x) points. */
export function worldAxis(m: Mat3, local: 0 | 1 | 2): Axis {
  return AXES[[0, 1, 2].find((r) => m[3 * r + local] !== 0)!]
}

/** The direction a unit normal (from a face) points, if it is one of the five a part can face. */
export function dirOf(n: { x: number; y: number; z: number }): Dir | null {
  if (n.y > 0.5) return 'y+'
  if (Math.abs(n.y) > 0.5) return null
  if (n.x > 0.5) return 'x+'
  if (n.x < -0.5) return 'x-'
  return n.z > 0.5 ? 'z+' : n.z < -0.5 ? 'z-' : null
}

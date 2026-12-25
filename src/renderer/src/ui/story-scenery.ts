import * as THREE from 'three'
import { ROOM } from '../missions/burglar'
import { PORCH } from '../missions/doorbell'
import { BUILD_AREA, STORY_SCALE as S, type Character } from '../missions/story'

// The stories' scenery, a 1:4 model (meters): a living room for Stop the burglar, a front porch for Smart doorbell. It's
// only for looking at: clicks and sensor beams pass through it.

/** Heights above the floor (m) for flat things, each above the floor's grid lines (0.5 mm) so they never flicker through. */
const FLAT = { floor: 0.0008, path: 0.001, mat: 0.0012, line: 0.0016 }

const mat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness })
function block(g: THREE.Group, color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat(color))
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  m.castShadow = m.receiveShadow = true
  g.add(m)
  return m
}
function floorPatch(g: THREE.Group, color: number, x0: number, x1: number, z0: number, z1: number, y = FLAT.floor): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat(color))
  m.rotation.x = -Math.PI / 2
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
  m.receiveShadow = true
  g.add(m)
  return m
}
const passThrough = (g: THREE.Group) => { g.traverse((o) => { o.raycast = () => {} }); return g }

/** The blue mat the build goes on, with a fine grid of its own (it covers the floor's): no one walks across it. */
function buildMat(g: THREE.Group): void {
  const a = BUILD_AREA
  floorPatch(g, 0x8fb4e8, a.x0, a.x1, a.z0, a.z1, FLAT.mat)
  const grid = new THREE.GridHelper(a.x1 - a.x0, Math.round((a.x1 - a.x0) / 0.04), 0x7299d6, 0x7299d6) // a stud (4 cm) apart, on the floor's lines
  grid.position.set((a.x0 + a.x1) / 2, FLAT.mat + 0.0002, (a.z0 + a.z1) / 2)
  g.add(grid)
}

/** Dashed lines on the floor where each character will walk, in its own color: so students can plan where to look. */
export function drawPaths(cast: Character[]): THREE.Group {
  const g = new THREE.Group()
  const colors = { robber: 0x3b3f4a, cat: 0xe08a3c, visitor: 0x2f6fd6 }
  for (const c of cast) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.walk.points().map((p) => new THREE.Vector3(p.x, FLAT.line, p.z))),
      new THREE.LineDashedMaterial({ color: colors[c.kind], dashSize: 0.03, gapSize: 0.02 }))
    line.computeLineDistances()
    g.add(line)
  }
  return passThrough(g)
}

export function livingRoom(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.4 * S, T = 0.025, wall = 0xefe6d8
  floorPatch(g, 0xc9a57a, ROOM.left, ROOM.right, ROOM.back, ROOM.front) // wooden floor
  block(g, wall, ROOM.left - T, ROOM.right, 0, H, ROOM.back - T, ROOM.back) // back wall
  block(g, wall, ROOM.left - T, ROOM.left, 0, H, ROOM.back, ROOM.door.z0) // left wall, with the doorway
  block(g, wall, ROOM.left - T, ROOM.left, 0, H, ROOM.door.z1, ROOM.front)
  const doorH = 2.05 * S, doorW = ROOM.door.z1 - ROOM.door.z0
  block(g, wall, ROOM.left - T, ROOM.left, doorH, H, ROOM.door.z0, ROOM.door.z1)
  // The door, swung open flat against the wall inside, out of everyone's way.
  block(g, 0x8a5a3b, ROOM.left + 0.004, ROOM.left + 0.014, 0, doorH, ROOM.door.z0 - doorW, ROOM.door.z0)
  // The safe, against the back wall, with its dial.
  const { x, z } = ROOM.safe
  block(g, 0x4a4f57, x - 0.075, x + 0.075, 0, 0.16, z - 0.065, z + 0.065)
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 20).rotateX(Math.PI / 2), mat(0xc9ccd1, 0.3))
  dial.position.set(x, 0.1, z + 0.069)
  g.add(dial)
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), mat(0x6b8fbf)) // the cat's rug
  rug.rotation.x = -Math.PI / 2
  rug.position.set(ROOM.rug.x, FLAT.path, ROOM.rug.z)
  rug.receiveShadow = true
  g.add(rug)
  buildMat(g)
  return passThrough(g)
}

export function frontPorch(): THREE.Group {
  const g = new THREE.Group()
  const { door, wall, street, pathHalf } = PORCH
  const sidewalk = 0.09, x0 = -1.3, x1 = 1.3
  floorPatch(g, 0x9cc77f, x0, x1, wall, street - sidewalk) // the lawn
  floorPatch(g, 0xc4c2bd, door.x - pathHalf, door.x + pathHalf, wall, street - sidewalk, FLAT.path) // the path up to the door
  floorPatch(g, 0xb3b1ab, x0, x1, street - sidewalk, street + sidewalk) // the sidewalk
  const H = 2.7 * S, T = 0.04, color = 0xd8d2c6, half = door.width / 2
  block(g, color, x0, door.x - half, 0, H, wall - T, wall) // the house's front wall, with the door
  block(g, color, door.x + half, x1, 0, H, wall - T, wall)
  block(g, color, door.x - half, door.x + half, door.height, H, wall - T, wall)
  block(g, 0xa63d32, door.x - half, door.x + half, 0, door.height, wall - T + 0.005, wall - 0.008) // the red front door, set in its frame
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), mat(0xd4af37, 0.3))
  knob.position.set(door.x + half - 0.03, 0.25, wall - 0.004)
  g.add(knob)
  buildMat(g)
  return passThrough(g)
}

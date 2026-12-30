import { RIVER } from '../missions/drawbridge'
import { VEND } from '../missions/vending'
import { SHOP } from '../missions/automatic-door'
import { PITCH } from '../missions/ball-launcher'
import * as THREE from 'three'
import { ROOM } from '../missions/burglar'
import { PORCH } from '../missions/doorbell'
import { MUSEUM } from '../missions/museum'
import { CROSSWALK } from '../missions/crosswalk'
import { GARAGE } from '../missions/garage'
import { ESCAPE } from '../missions/escape-room'
import { BUILD_AREA, LIFE, STORY_SCALE as S, toLife, type Character } from '../missions/story'

// The stories' scenery: a living room for Stop the burglar, a front porch for Smart doorbell, a roadside for Street lights, and so on.
// Written in the story's 1:4 model meters, like its layout, and shown life-size (toLife): boxes and floor patches by their
// corners, anything else moved to its life-size spot and made LIFE times bigger (unless marked `life`: already life-size).
// It's only for looking at: clicks and sensor beams pass through it.

/** Heights above the floor (m) for flat things, each above the floor's grid lines (0.5 mm) so they never flicker through. */
const FLAT = { floor: 0.0008, path: 0.001, mat: 0.0012, line: 0.0016 }

const mat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness })
function block(g: THREE.Group, color: number, ...model: [number, number, number, number, number, number]): THREE.Mesh {
  const a = toLife({ x: model[0], y: model[2], z: model[4] }), b = toLife({ x: model[1], y: model[3], z: model[5] })
  return lifeBlock(g, color, a.x, b.x, a.y, b.y, a.z, b.z)
}
/** A box already in life-size meters. */
function lifeBlock(g: THREE.Object3D, color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat(color))
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  m.castShadow = m.receiveShadow = true
  m.userData.life = true
  g.add(m)
  return m
}
function floorPatch(g: THREE.Group, color: number, mx0: number, mx1: number, mz0: number, mz1: number, y = FLAT.floor): THREE.Mesh {
  const a = toLife({ x: mx0, y, z: mz0 }), b = toLife({ x: mx1, y, z: mz1 })
  return lifePatch(g, color, a.x, b.x, a.z, b.z, y)
}
/** A floor patch already in life-size meters. */
function lifePatch(g: THREE.Group, color: number, x0: number, x1: number, z0: number, z1: number, y = FLAT.floor): THREE.Mesh {
  // Pulled toward the camera a little more for each layer up: life-size, the floor is far enough away that heights of a
  // millimeter alone flicker (the white floor shows through).
  const layer = Math.max(1, [FLAT.floor, FLAT.path, FLAT.mat, FLAT.line].indexOf(y) + 1)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), Object.assign(mat(color), { polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -4 * layer }))
  m.rotation.x = -Math.PI / 2
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
  m.receiveShadow = true
  m.userData.life = true
  g.add(m)
  return m
}
/** Makes the rest of it life-size (see the top), and lets clicks and sensor beams through. */
const passThrough = (g: THREE.Group) => {
  for (const o of g.children) {
    if (o.userData.life) continue
    o.position.copy(toLife(o.position))
    if (!o.userData.small) o.scale.multiplyScalar(LIFE)
  }
  g.traverse((o) => { o.raycast = () => {} })
  return g
}

/** The blue mat the build goes on, with a fine grid of its own (it covers the floor's): no one walks across it. */
function buildMat(g: THREE.Group): void {
  const a = BUILD_AREA
  lifePatch(g, 0x8fb4e8, a.x0, a.x1, a.z0, a.z1, FLAT.mat).userData.atBuild = true // real size: it's the build's, on its stand
  const grid = new THREE.GridHelper(a.x1 - a.x0, Math.round((a.x1 - a.x0) / 0.04), 0x7299d6, 0x7299d6) // a stud (4 cm) apart, on the floor's lines
  grid.position.set((a.x0 + a.x1) / 2, FLAT.mat + 0.0002, (a.z0 + a.z1) / 2)
  grid.userData.life = true // the mat is the build's own space: real size
  grid.userData.atBuild = true
  g.add(grid)
}

/**
 * What the build stands on (life-size m, its top at `height` under the mat): a wooden table, a white display plinth, or a
 * concrete post with a top as big as the mat.
 */
export function buildStand(kind: 'table' | 'plinth' | 'post', height: number): THREE.Group {
  const g = new THREE.Group(), a = BUILD_AREA, e = 0.02 // the top reaches a little past the mat
  const [x0, x1, z0, z1] = [a.x0 - e, a.x1 + e, a.z0 - e, a.z1 + e]
  if (kind === 'plinth') lifeBlock(g, 0xf4f1ea, x0, x1, 0, height, z0, z1)
  else {
    const color = kind === 'table' ? 0x9a6b43 : 0x9ea3a8, top = kind === 'table' ? 0.04 : 0.08
    lifeBlock(g, color, x0, x1, height - top, height, z0, z1)
    if (kind === 'table') for (const [x, z] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.06, z0 + 0.06], [x0 + 0.06, z1 - 0.06], [x1 - 0.06, z1 - 0.06]]) lifeBlock(g, color, x - 0.025, x + 0.025, 0, height - top, z - 0.025, z + 0.025)
    else { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; lifeBlock(g, color, mx - 0.12, mx + 0.12, 0, height - top, mz - 0.12, mz + 0.12) }
  }
  g.position.y = -0.0005 // its top just under the mat, so they never flicker
  return passThrough(g)
}

/** Dashed lines on the floor where each character will walk, in its own color: so students can plan where to look. */
export function drawPaths(cast: Character[]): THREE.Group {
  const g = new THREE.Group()
  const colors = { robber: 0x3b3f4a, cat: 0xe08a3c, visitor: 0x2f6fd6, car: 0xd64535, boat: 0xf4f4f0 }
  for (const c of cast) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.walk.points().map((p) => { const l = toLife({ x: p.x, y: FLAT.line, z: p.z }); return new THREE.Vector3(l.x, l.y, l.z) })),
      new THREE.LineDashedMaterial({ color: colors[c.kind], dashSize: 0.12, gapSize: 0.08 }))
    line.computeLineDistances()
    line.userData.life = true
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
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), Object.assign(mat(0x6b8fbf), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })) // the cat's rug, a path's layer up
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

/** A road's dashed middle line, from x0 to x1 at z (model m): dashes the same life-size length all along. */
function centerLine(g: THREE.Group, x0: number, x1: number, z: number): void {
  const a = toLife({ x: x0, y: 0, z }), b = toLife({ x: x1, y: 0, z })
  for (let x = a.x + 0.2; x < b.x; x += 0.8) lifePatch(g, 0xf2f2f2, x, x + 0.4, a.z - 0.024, a.z + 0.024, FLAT.path)
}

/** Street lights: a road in front of the build, a sidewalk, lawns and two little houses behind. */
export function roadside(): THREE.Group {
  const g = new THREE.Group()
  const x0 = -1.3, x1 = 1.3, road = { z0: 0.62, z1: 0.95 }
  floorPatch(g, 0x9cc77f, x0, x1, -0.6, road.z0 - 0.08) // lawn
  floorPatch(g, 0xc4c2bd, x0, x1, road.z0 - 0.08, road.z0, FLAT.path) // sidewalk
  floorPatch(g, 0x4a4d52, x0, x1, road.z0, road.z1) // road
  centerLine(g, x0, x1, (road.z0 + road.z1) / 2)
  for (const [x, color] of [[-0.75, 0xd8c3a5], [0.85, 0xb9cbd8]] as const) { // houses, with a door and a roof
    block(g, color, x - 0.2, x + 0.2, 0, 0.5 * S * 2, -0.55, -0.3)
    block(g, 0x8a4b3b, x - 0.22, x + 0.22, 0.5 * S * 2, 0.5 * S * 2 + 0.03, -0.57, -0.28)
    block(g, 0x6b4a33, x - 0.035, x + 0.035, 0, 0.13, -0.3, -0.295)
  }
  buildMat(g)
  return passThrough(g)
}

/** Museum tripwire: a hall with paintings, the gem on its stand at the back, and the laser on the left wall. */
export function museumHall(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.6 * S, T = 0.025, wall = 0xe9e4dc, { left, right, back, front, laserX, beamY, beamZ, gem } = MUSEUM
  floorPatch(g, 0xb7b0a6, left, right, back, front) // stone floor
  block(g, wall, left - T, right, 0, H, back - T, back)
  block(g, wall, left - T, left, 0, H, back, front)
  for (const [x, color] of [[0.1, 0x3d6fa8], [0.5, 0xc2783f], [0.8, 0x5b8f4e]] as const) { // paintings in gold frames
    block(g, 0xc9a646, x - 0.09, x + 0.09, 0.2, 0.34, back, back + 0.006)
    block(g, color, x - 0.075, x + 0.075, 0.215, 0.325, back + 0.006, back + 0.009)
  }
  block(g, 0xf4f1ea, gem.x - 0.05, gem.x + 0.05, 0, 0.12, gem.z - 0.05, gem.z + 0.05) // the gem's stand
  const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), new THREE.MeshStandardMaterial({ color: 0x4fc3f7, emissive: 0x1a6fa0, roughness: 0.1, metalness: 0.2 }))
  stone.position.set(gem.x, 0.15, gem.z)
  g.add(stone)
  block(g, 0x2b2e33, left, laserX + 0.02, beamY - 0.015, beamY + 0.015, beamZ - 0.02, beamZ + 0.02).userData.atBuild = true // the laser, on the wall at the build's height
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.007, 16).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3030 }))
  lens.position.set(laserX + 0.021, beamY, beamZ)
  lens.userData.small = true // the laser's box is at the build's height, real size
  lens.userData.atBuild = true
  g.add(lens)
  buildMat(g)
  return passThrough(g)
}

/** Crosswalk: a road with a zebra crossing beside the build, a sidewalk, and houses across the lawn. */
export function crossing(): THREE.Group {
  const g = new THREE.Group()
  const x0 = -1.6, x1 = 1.6, { road, x, half } = CROSSWALK
  floorPatch(g, 0x9cc77f, x0, x1, -0.6, road.z0 - 0.08) // lawn
  floorPatch(g, 0xc4c2bd, x0, x1, road.z0 - 0.08, road.z0, FLAT.path) // sidewalks on both sides
  floorPatch(g, 0xc4c2bd, x0, x1, road.z1, road.z1 + 0.1, FLAT.path)
  floorPatch(g, 0x4a4d52, x0, x1, road.z0, road.z1) // road
  for (let z = road.z0 + 0.03; z < road.z1 - 0.03; z += 0.06) floorPatch(g, 0xf2f2f2, x - half, x + half, z, z + 0.03, FLAT.path) // zebra stripes
  for (const [hx, color] of [[-0.75, 0xd8c3a5], [1.05, 0xb9cbd8]] as const) {
    block(g, color, hx - 0.2, hx + 0.2, 0, 0.5 * S * 2, -0.55, -0.3)
    block(g, 0x8a4b3b, hx - 0.22, hx + 0.22, 0.5 * S * 2, 0.5 * S * 2 + 0.03, -0.57, -0.28)
  }
  buildMat(g)
  return passThrough(g)
}

/** Parking garage: the lane up to the barrier beside the build, the ticket machine's island, and the garage with its dark entrance. */
export function garageEntrance(): THREE.Group {
  const g = new THREE.Group()
  const { lane, wall } = GARAGE, H = 3 * S
  floorPatch(g, 0xb9b6b0, -1.2, 1.6, wall, 2.2) // concrete
  floorPatch(g, 0x56595e, lane.x0, lane.x1, wall, 2.2, FLAT.path) // the lane
  for (const lx of [lane.x0, lane.x1]) floorPatch(g, 0xf2d64b, lx - 0.006, lx + 0.006, wall, 2.2, FLAT.line) // yellow edge lines
  block(g, 0x8d939c, -1.2, lane.x0 - 0.05, 0, H, wall - 0.3, wall) // the garage, left of the entrance
  block(g, 0x8d939c, lane.x1 + 0.05, 1.6, 0, H, wall - 0.3, wall) // and right of it
  block(g, 0x8d939c, lane.x0 - 0.05, lane.x1 + 0.05, H * 0.75, H, wall - 0.3, wall) // over the entrance
  block(g, 0x1d2025, lane.x0 - 0.05, lane.x1 + 0.05, 0, H * 0.75, wall - 0.3, wall - 0.29) // the dark inside
  block(g, 0x2f6fd6, lane.x0 + 0.05, lane.x1 - 0.05, H * 0.78, H * 0.95, wall + 0.001, wall + 0.006) // a blue P sign
  // The barrier, life-size, just in front of the waiting car: its boom lifts as the build's servo turns (opening 0 to 1).
  const post = toLife({ x: lane.x0 - 0.035, y: 0, z: GARAGE.barrier }), lx1 = toLife({ x: lane.x1, y: 0, z: 0 }).x
  lifeBlock(g, 0xd8dbe0, post.x - 0.12, post.x + 0.12, 0, 1.05, post.z - 0.12, post.z + 0.12)
  const boom = new THREE.Group()
  boom.position.set(post.x, 0.95, post.z)
  boom.userData.life = true
  for (let x = 0.1, i = 0; x < lx1 - post.x; x += 0.4, i++) lifeBlock(boom, i % 2 ? 0xd63a3a : 0xf4f4f4, x, Math.min(x + 0.4, lx1 - post.x), -0.04, 0.04, -0.03, 0.03) // red and white
  g.add(boom)
  g.userData.open = (k: number) => { boom.rotation.z = k * (Math.PI / 2) * 0.95 }
  buildMat(g)
  return passThrough(g)
}

/** Escape room lock: a room with a clock, a bookshelf, a rug and a green EXIT sign over where the door is. */
export function escapeRoomScene(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.5 * S, T = 0.025, wall = 0x5d4f73, { left, right, back, front } = ESCAPE
  floorPatch(g, 0x6b5a48, left, right, back, front) // dark wooden floor
  block(g, wall, left - T, right, 0, H, back - T, back)
  block(g, wall, left - T, left, 0, H, back, front)
  // The locked door, life-size, behind the build: it swings open as the build's servo turns (opening 0 to 1).
  const hinge = toLife({ x: 0.06, y: 0, z: back }), width = 0.9
  const door = new THREE.Group()
  door.position.set(hinge.x, 0, hinge.z + 0.03)
  door.userData.life = true
  lifeBlock(door, 0x3f2f22, 0, width, 0, 2.0, 0, 0.05)
  lifeBlock(door, 0xc9a646, width - 0.12, width - 0.06, 0.95, 1.05, 0.05, 0.08) // the handle
  g.add(door)
  g.userData.open = (k: number) => { door.rotation.y = -k * (Math.PI / 2) * 0.9 }
  lifeBlock(g, 0x1d1820, hinge.x, hinge.x + width, 0, 2.0, hinge.z, hinge.z + 0.02) // the dark doorway behind it
  lifeBlock(g, 0x2fbf5a, hinge.x + width / 2 - 0.25, hinge.x + width / 2 + 0.25, 2.1, 2.25, hinge.z, hinge.z + 0.03) // EXIT
  block(g, 0x7a5232, -0.7, -0.4, 0, 0.42, back, back + 0.08) // bookshelf
  for (const y of [0.12, 0.24, 0.36]) block(g, 0x3f2f22, -0.69, -0.41, y, y + 0.008, back + 0.002, back + 0.078)
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), mat(0xf4f1ea))
  clock.position.set(0.7, 0.42, back + 0.002)
  g.add(clock)
  floorPatch(g, 0x8a3b3b, -0.6, -0.1, 0.25, 0.75, FLAT.path) // rug
  buildMat(g)
  return passThrough(g)
}

/** Server room: a gray tiled room with racks of computers along the back wall, their status lights blinking green. */
export function serverRoomScene(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.6 * S, T = 0.025, wall = 0xd9dde2, left = -0.55, right = 0.95, back = -0.42, front = 0.85
  floorPatch(g, 0xaab0b8, left, right, back, front)
  block(g, wall, left - T, right, 0, H, back - T, back)
  block(g, wall, left - T, left, 0, H, back, front)
  const led = new THREE.MeshStandardMaterial({ color: 0x2bff6a, emissive: 0x2bff6a, emissiveIntensity: 1.5 })
  for (let i = 0; i < 4; i++) {
    const x0 = -0.45 + i * 0.3
    block(g, 0x24272c, x0, x0 + 0.22, 0, 0.5, back, back + 0.2) // a rack
    for (let k = 0; k < 7; k++) {
      block(g, 0x33373e, x0 + 0.01, x0 + 0.21, 0.04 + k * 0.064, 0.04 + k * 0.064 + 0.05, back + 0.2, back + 0.205) // a server's face
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.002), led)
      dot.position.set(x0 + 0.03 + (k % 3) * 0.012, 0.065 + k * 0.064, back + 0.207)
      dot.userData.small = true
      g.add(dot)
    }
  }
  buildMat(g)
  return passThrough(g)
}

/** Warehouse: a concrete floor with yellow lane lines, pallets of parcels, and a red bin and a blue bin. */
export function warehouseScene(): THREE.Group {
  const g = new THREE.Group()
  const H = 3 * S, T = 0.025, wall = 0xd6d9dd, left = -0.55, right = 1.05, back = -0.45, front = 0.85
  floorPatch(g, 0xa9aba8, left, right, back, front)
  block(g, wall, left - T, right, 0, H, back - T, back)
  for (const z of [-0.3, 0.7]) floorPatch(g, 0xf2c200, left, right, z, z + 0.012, FLAT.path) // lane lines
  for (let i = 0; i < 3; i++) {
    const x0 = -0.4 + i * 0.4
    block(g, 0x9a7a52, x0, x0 + 0.3, 0, 0.03, back + 0.03, back + 0.23) // a pallet
    for (let k = 0; k < 4; k++) block(g, i === 1 ? 0x1e63d6 : 0xe53935, x0 + 0.02 + (k % 2) * 0.14, x0 + 0.14 + (k % 2) * 0.14, 0.03, 0.12 - (k > 1 ? 0.04 : 0), back + 0.05 + Math.floor(k / 2) * 0.09, back + 0.13 + Math.floor(k / 2) * 0.09)
  }
  block(g, 0xc62828, 0.66, 0.84, 0, 0.1, 0.05, 0.25) // the red bin, off the belt's side
  block(g, 0x1e63d6, 0.1, 0.3, 0, 0.1, 0.68, 0.84) // the blue bin, past its end
  buildMat(g)
  return passThrough(g)
}

/** Stockroom: a concrete floor, shelves of boxes along the back wall, and a loft above them with a yellow rail: the next floor. */
export function stockroomScene(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.8 * S, T = 0.025, wall = 0xe4e0d8, left = -0.55, right = 1.0, back = -0.45, front = 0.85
  floorPatch(g, 0xb8b4ac, left, right, back, front)
  block(g, wall, left - T, right, 0, H, back - T, back)
  block(g, wall, left - T, left, 0, H, back, front)
  for (let i = 0; i < 3; i++) {
    const x0 = -0.45 + i * 0.42
    for (let k = 0; k < 3; k++) {
      block(g, 0x5a6068, x0, x0 + 0.34, 0.02 + k * 0.11, 0.03 + k * 0.11, back, back + 0.14) // a shelf
      for (let b = 0; b < 3; b++) block(g, 0xc08a4e, x0 + 0.02 + b * 0.11, x0 + 0.1 + b * 0.11, 0.03 + k * 0.11, 0.09 + k * 0.11, back + 0.02, back + 0.12) // boxes
    }
    for (const x of [x0, x0 + 0.33]) block(g, 0x5a6068, x, x + 0.01, 0, 0.35, back + 0.13, back + 0.14) // its posts
  }
  block(g, 0x8f8a82, left, right, 0.4, 0.42, back, back + 0.3) // the loft's floor
  block(g, 0xf2c200, left, right, 0.42, 0.47, back + 0.29, back + 0.3) // its rail
  buildMat(g)
  return passThrough(g)
}

/**
 * Greenhouse: an earth floor under glass walls, with a tomato plant in a pot beside the build's table. userData.show(climate)
 * darkens its soil as it gets wet, and the plant droops as it dries out.
 */
export function greenhouseScene(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.4 * S, left = -0.6, right = 1.0, back = -0.45, front = 0.9
  floorPatch(g, 0x8a6a4a, left, right, back, front)
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe8f2, roughness: 0.1, transparent: true, opacity: 0.25, depthWrite: false })
  for (const m of [block(g, 0, left, right, 0, H, back - 0.01, back), block(g, 0, left - 0.01, left, 0, H, back, front), block(g, 0, right, right + 0.01, 0, H, back, front)]) { m.material = glass; m.castShadow = false }
  for (const x of [left, 0.2, right]) block(g, 0xe8ecef, x - 0.008, x + 0.008, 0, H, back - 0.012, back + 0.004) // the frame
  for (let i = 0; i < 5; i++) floorPatch(g, 0x5d8a3a, -0.5 + i * 0.12, -0.42 + i * 0.12, back + 0.05, back + 0.15, FLAT.path) // seedlings along the back
  // The pot (life-size, by the table): terracotta, its soil, and the plant.
  const pot = new THREE.Group()
  pot.position.set(-0.75, 0, -0.6)
  pot.userData.life = true
  const terracotta = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.36, 28), mat(0xc0643a))
  terracotta.position.y = 0.18
  terracotta.castShadow = true
  const soilMat = mat(0x7a5634)
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.185, 28).rotateX(-Math.PI / 2), soilMat)
  soil.position.y = 0.34
  const plant = new THREE.Group()
  plant.position.y = 0.34
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.7, 8), mat(0x4f7a2a))
  stem.position.y = 0.35
  plant.add(stem)
  const leaf = mat(0x4f9a35)
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 6).scale(1, 0.35, 0.6), leaf)
    const a = i * 2.1
    l.position.set(Math.cos(a) * 0.1, 0.2 + i * 0.09, Math.sin(a) * 0.1)
    l.castShadow = true
    plant.add(l)
  }
  for (const [x, y, z] of [[0.08, 0.42, 0.05], [-0.07, 0.55, -0.04], [0.02, 0.66, 0.08]]) {
    const tomato = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), mat(0xd8342a, 0.5))
    tomato.position.set(x, y, z)
    plant.add(tomato)
  }
  pot.add(terracotta, soil, plant)
  g.add(pot)
  const dry = new THREE.Color(0xb48a5c), wet = new THREE.Color(0x3e2a1a)
  g.userData.show = (c: { moisture: number } | null) => {
    const m = c?.moisture ?? 0.5
    soilMat.color.copy(dry).lerp(wet, Math.min(1, m / 0.9))
    const wilt = Math.max(0, Math.min(1, (0.4 - m) / 0.2)) // 0 healthy, 1 wilted
    plant.rotation.z = wilt * 0.5
    plant.scale.y = 1 - wilt * 0.25
  }
  buildMat(g)
  return passThrough(g)
}

/** Kitchen: a tiled floor, a counter along the back, the cat's bed, and its bowl, which fills while the hatch is open (and the cat eats it up after). */
export function kitchenScene(bowl: { x: number; z: number }, bed: { x: number; z: number }): () => THREE.Group {
  return () => {
    const g = new THREE.Group()
    const H = 2.5 * S, T = 0.025, wall = 0xf1e9dc, left = -0.55, right = 1.05, back = -0.45, front = 0.85
    floorPatch(g, 0xd9cfbf, left, right, back, front)
    block(g, wall, left - T, right, 0, H, back - T, back)
    block(g, 0x8a6a4f, left, 0.7, 0, 0.23, back, back + 0.15) // the counter's cupboards
    block(g, 0xe9e4da, left, 0.72, 0.23, 0.245, back, back + 0.16) // its top
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.02, 24), mat(0x6b8fbf))
    cushion.position.set(bed.x, 0.01, bed.z)
    g.add(cushion)
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.024, 0.014, 24), mat(0xc0392b, 0.4))
    dish.position.set(bowl.x, 0.007, bowl.z)
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x9a6a3a))
    food.position.set(bowl.x, 0.012, bowl.z)
    food.scale.y = 0.01
    g.add(dish, food)
    g.userData.open = (k: number) => { food.scale.y = 0.01 + k * 0.4 }
    buildMat(g)
    return passThrough(g)
  }
}

/** Mars: rusty red ground with scattered rocks, a lander behind the build (its ramp comes down to the mat), and hills. */
export function marsScene(): THREE.Group {
  const g = new THREE.Group()
  floorPatch(g, 0xb5562f, -0.9, 1.3, -0.9, 1.3)
  for (const [x, z, s] of [[-0.5, -0.4, 0.06], [0.9, -0.5, 0.08], [-0.6, 0.9, 0.05], [1.0, 0.8, 0.07], [0.45, -0.7, 0.04]]) block(g, 0x7a3a22, x, x + s, 0, s * 0.7, z, z + s)
  block(g, 0xd9d9d6, 0.0, 0.36, 0.08, 0.26, 0.75, 1.0) // the lander's body
  block(g, 0xd4a017, 0.02, 0.34, 0.26, 0.28, 0.77, 0.98) // its gold foil top
  for (const [x, z] of [[0.0, 0.75], [0.33, 0.75], [0.0, 0.97], [0.33, 0.97]]) block(g, 0x8a8f96, x, x + 0.03, 0, 0.08, z, z + 0.03) // its legs
  block(g, 0x8a8f96, 0.1, 0.26, 0, 0.01, 0.6, 0.75) // the ramp down
  for (const [x0, x1] of [[-0.9, -0.3], [0.7, 1.3]]) block(g, 0x9c4a2a, x0, x1, 0, 0.12, -0.9, -0.75) // low hills, far off
  buildMat(g)
  return passThrough(g)
}

/** Drawbridge: a river down the lane, grassy banks, and the bridge across it, life-size, lifting as the servo turns. */
export function riverScene(): THREE.Group {
  const g = new THREE.Group()
  const { x0, x1, bridge } = RIVER
  floorPatch(g, 0x8cc47a, -1.2, 1.6, -1.6, 2.2) // grass
  floorPatch(g, 0x4f8fd6, x0, x1, -1.6, 2.2, FLAT.path) // the river
  floorPatch(g, 0x6d6f73, -1.2, x0, bridge - 0.06, bridge + 0.06, FLAT.path) // the road up to the bridge
  floorPatch(g, 0x6d6f73, x1, 1.6, bridge - 0.06, bridge + 0.06, FLAT.path) // and on the far side
  // The bridge deck, hinged at the near bank: it lifts as the build's servo turns (opening 0 to 1).
  const hinge = toLife({ x: x0, y: 0, z: bridge }), far = toLife({ x: x1, y: 0, z: bridge })
  lifeBlock(g, 0x8d939c, hinge.x - 0.4, hinge.x, 0, 0.9, hinge.z - 0.45, hinge.z + 0.45) // the near pier
  lifeBlock(g, 0x8d939c, far.x, far.x + 0.4, 0, 0.9, far.z - 0.45, far.z + 0.45) // the far pier
  const deck = new THREE.Group()
  deck.position.set(hinge.x, 0.9, hinge.z)
  deck.userData.life = true
  lifeBlock(deck, 0x9a7a55, 0, far.x - hinge.x, -0.12, 0, -0.4, 0.4) // planks
  for (const z of [-0.38, 0.38]) lifeBlock(deck, 0xd63a3a, 0, far.x - hinge.x, 0, 0.35, z - 0.03, z + 0.03) // red railings
  g.add(deck)
  g.userData.open = (k: number) => { deck.rotation.z = k * (Math.PI / 2) * 0.85 }
  buildMat(g)
  return passThrough(g)
}

/** Vending machine: a snack machine against the wall behind the build (its glass front full of snacks), and its pickup tray, where each snack the build drops lands. */
export function vendingScene(): THREE.Group {
  const g = new THREE.Group()
  const { back, tray } = VEND, x0 = tray.x - 0.15, x1 = tray.x + 0.15 // about 1.2 m wide, life-size
  floorPatch(g, 0xb9b4ab, -0.6, 1.2, back - 0.25, 1.2)
  block(g, 0xc0392b, x0, x1, 0, 0.47, back - 0.2, back) // the machine
  block(g, 0x1b2a3a, x0 + 0.02, x1 - 0.07, 0.14, 0.44, back - 0.005, back + 0.002) // its glass front, dark
  const snack = [0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0x9b59b6]
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
    const x = x0 + 0.03 + col * 0.052, y = 0.155 + row * 0.056
    block(g, snack[(row + col) % 5], x, x + 0.04, y, y + 0.032, back - 0.02, back + 0.004) // a snack behind the glass
  }
  block(g, 0x2c3e50, x1 - 0.055, x1 - 0.015, 0.3, 0.42, back - 0.005, back + 0.004) // the keypad panel
  block(g, 0x111111, x0 + 0.03, x1 - 0.07, 0.04, 0.1, back - 0.005, back + 0.003) // the pickup flap
  // Snacks in the tray in front of the flap: one shows for each the build has dropped.
  const dropped = Array.from({ length: 6 }, (_, i) => {
    const x = x0 + 0.01 + i * 0.047
    const m = block(g, snack[i % 5], x, x + 0.04, 0.002, 0.028, tray.z - 0.03, tray.z + 0.03)
    m.visible = false
    return m
  })
  block(g, 0x8a8f96, x0, x1, 0, 0.002, tray.z - 0.035, tray.z + 0.035) // the tray
  g.userData.open = (n: number) => dropped.forEach((m, i) => { m.visible = i < n })
  buildMat(g)
  return passThrough(g)
}

/** Automatic door: a sidewalk up to a shop front, with a glass sliding door, life-size, that slides open as the actuator pushes out. */
export function shopScene(): THREE.Group {
  const g = new THREE.Group()
  const { x0, x1, wall } = SHOP, H = 0.55, T = 0.025
  floorPatch(g, 0xa9a9a4, -0.9, 1.6, wall, 2.2) // the sidewalk
  floorPatch(g, 0xd8cdb9, -0.9, 1.6, -1.2, wall) // the shop's floor
  block(g, 0x6a7c8f, -0.9, x0 - 0.02, 0, H, wall - T, wall) // the shop front, each side of the door
  block(g, 0x6a7c8f, x1 + 0.02, 1.6, 0, H, wall - T, wall)
  block(g, 0x6a7c8f, x0 - 0.02, x1 + 0.02, 0.5, H, wall - T, wall) // above the door
  block(g, 0x2a2f36, x0 - 0.02, x1 + 0.02, 0, 0.5, wall - T - 0.005, wall - T) // the door's track, behind
  const a = toLife({ x: x0, y: 0, z: wall }), b = toLife({ x: x1, y: 0.5, z: wall })
  const door = lifeBlock(g, 0x9fd3ea, a.x, b.x, 0, b.y, a.z - 0.06, a.z - 0.03)
  ;(door.material as THREE.MeshStandardMaterial).transparent = true
  ;(door.material as THREE.MeshStandardMaterial).opacity = 0.55
  const shut = door.position.x
  g.userData.open = (k: number) => { door.position.x = shut - Math.min(1, Math.max(0, k)) * (b.x - a.x) * 0.95 } // slides behind the wall on its left
  buildMat(g)
  return passThrough(g)
}

/** Ball launcher: grass with white lines, the penalty spot, and a goal (posts, crossbar and a net at the back). */
export function pitchScene(): THREE.Group {
  const g = new THREE.Group()
  const { x0, x1, z } = PITCH.goal
  floorPatch(g, 0x5fae4f, -0.9, 1.3, -0.6, z + 0.5)
  floorPatch(g, 0xf4f4f0, x0 - 0.2, x1 + 0.2, z - 0.006, z + 0.006, FLAT.line) // the goal line
  floorPatch(g, 0xf4f4f0, x0 - 0.2, x0 - 0.188, z - 0.3, z, FLAT.line) // the box's sides
  floorPatch(g, 0xf4f4f0, x1 + 0.188, x1 + 0.2, z - 0.3, z, FLAT.line)
  const P = 0.012, high = 0.16
  block(g, 0xffffff, x0 - P, x0, 0, high, z, z + P) // posts
  block(g, 0xffffff, x1, x1 + P, 0, high, z, z + P)
  block(g, 0xffffff, x0 - P, x1 + P, high, high + P, z, z + P) // crossbar
  const net = block(g, 0xdfe6ea, x0, x1, 0, high, z + 0.12, z + 0.125)
  ;(net.material as THREE.MeshStandardMaterial).transparent = true
  ;(net.material as THREE.MeshStandardMaterial).opacity = 0.5
  buildMat(g)
  return passThrough(g)
}

import * as THREE from 'three'
import { ROOM } from '../missions/burglar'
import { PORCH } from '../missions/doorbell'
import type { Character } from '../missions/story'

// The stories' scenery, life-size (meters): a living room for Stop the burglar, a front porch for Smart doorbell. It's
// only for looking at: clicks and sensor beams pass through it.

const mat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness })
function block(g: THREE.Group, color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat(color))
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  m.receiveShadow = true
  g.add(m)
  return m
}
function floorPatch(g: THREE.Group, color: number, x0: number, x1: number, z0: number, z1: number, y = 0.0003): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat(color))
  m.rotation.x = -Math.PI / 2
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
  m.receiveShadow = true
  g.add(m)
}
const passThrough = (g: THREE.Group) => { g.traverse((o) => { o.raycast = () => {} }); return g }

/** Dashed lines on the floor where each character will walk, in its own color: so students can plan where to look. */
export function drawPaths(cast: Character[]): THREE.Group {
  const g = new THREE.Group()
  const colors = { robber: 0x3b3f4a, cat: 0xe08a3c, visitor: 0x2f6fd6 }
  for (const c of cast) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(c.walk.points().map((p) => new THREE.Vector3(p.x, 0.003, p.z))),
      new THREE.LineDashedMaterial({ color: colors[c.kind], dashSize: 0.12, gapSize: 0.08 }))
    line.computeLineDistances()
    g.add(line)
  }
  return passThrough(g)
}

export function livingRoom(): THREE.Group {
  const g = new THREE.Group()
  const H = 2.4, T = 0.1, wall = 0xefe6d8
  floorPatch(g, 0xc9a57a, ROOM.left, ROOM.right, ROOM.back, ROOM.front) // wooden floor
  block(g, wall, ROOM.left, ROOM.right, 0, H, ROOM.back - T, ROOM.back) // back wall
  block(g, wall, ROOM.left - T, ROOM.left, 0, H, ROOM.back - T, ROOM.door.z0) // left wall, with the doorway
  block(g, wall, ROOM.left - T, ROOM.left, 0, H, ROOM.door.z1, ROOM.front)
  block(g, wall, ROOM.left - T, ROOM.left, 2.05, H, ROOM.door.z0, ROOM.door.z1)
  const door = block(g, 0x8a5a3b, -0.02, 0.02, 0, 2.05, 0, ROOM.door.z1 - ROOM.door.z0) // swung open, into the room
  door.geometry.translate(0, 0, (ROOM.door.z1 - ROOM.door.z0) / 2) // hinged at its edge
  door.position.set(ROOM.left, 1.025, ROOM.door.z0)
  door.rotation.y = 1.45
  // The safe, against the back wall, with its dial.
  const { x, z } = ROOM.safe
  block(g, 0x4a4f57, x - 0.3, x + 0.3, 0, 0.65, z - 0.25, z + 0.25)
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 20).rotateX(Math.PI / 2), mat(0xc9ccd1, 0.3))
  dial.position.set(x, 0.4, z + 0.26)
  g.add(dial)
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), mat(0x6b8fbf)) // the cat's rug
  rug.rotation.x = -Math.PI / 2
  rug.position.set(ROOM.rug.x, 0.0006, ROOM.rug.z)
  g.add(rug)
  return passThrough(g)
}

export function frontPorch(): THREE.Group {
  const g = new THREE.Group()
  const { door, wall, street, pathHalf } = PORCH
  floorPatch(g, 0x9cc77f, -4.5, 4.5, wall, street - 0.35) // the lawn
  floorPatch(g, 0xc4c2bd, door.x - pathHalf, door.x + pathHalf, wall, street - 0.35, 0.0006) // the path up to the door
  floorPatch(g, 0xb3b1ab, -4.5, 4.5, street - 0.35, street + 0.4) // the street's sidewalk
  const H = 2.7, T = 0.15, color = 0xd8d2c6, half = door.width / 2
  block(g, color, -4.5, door.x - half, 0, H, wall - T, wall) // the house's front wall, with the door
  block(g, color, door.x + half, 4.5, 0, H, wall - T, wall)
  block(g, color, door.x - half, door.x + half, door.height, H, wall - T, wall)
  block(g, 0xa63d32, door.x - half, door.x + half, 0, door.height, wall - T, wall - 0.02) // the red front door
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), mat(0xd4af37, 0.3))
  knob.position.set(door.x + half - 0.1, 1.0, wall + 0.01)
  g.add(knob)
  return passThrough(g)
}

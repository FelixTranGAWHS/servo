import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { colorName } from './color-name'
import { MOTION, inCone, type Mover } from './motion'

export { MOTION, type Mover }

/** m: as far as the Distance Sensor hears an echo from (a real ultrasonic one reaches 2 cm – 4 m). */
export const SENSOR_RANGE = 4
/** m: as far as the Color Sensor sees a color from; past this it sees only dark (black), like a real one. */
export const COLOR_RANGE = 0.08
const FLOOR_COLOR = 0xffffff

/** What a Distance Sensor measures: how far (m), and the beam from its eyes to what it hit (or to the end of its range). */
export interface DistanceReading { distance: number; from: THREE.Vector3; to: THREE.Vector3 }
/** What a Color Sensor sees: the color (0–255 each) and its name ('red', 'white' …), and the beam from its eye. */
export interface ColorReading { rgb: [number, number, number]; name: string; from: THREE.Vector3; to: THREE.Vector3 }

const ray = new THREE.Raycaster()
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

/**
 * The first part, wheel or floor straight out of a sensor's eye, within range. Each part's own mesh is its grid box (quick
 * to test, and close enough for a sensor); a wheel or gear is a group of its pieces. Hidden parts aren't seen.
 * shortcut: one thin beam; a real ultrasonic sensor hears in a ~15° cone, so it also sees thin things a bit off to the side.
 */
function cast(mesh: THREE.Object3D, meshes: Map<number, THREE.Object3D>, range: number) {
  const model = mesh.children[0]
  model.updateWorldMatrix(true, false)
  const from = model.localToWorld((model.userData.eye as THREE.Vector3).clone())
  const dir = (model.userData.facing as THREE.Vector3).clone().transformDirection(model.matrixWorld)
  ray.set(from, dir)
  ray.far = range
  const targets = [...meshes.values()].filter((m) => m.visible && m !== mesh).flatMap((m) => (m instanceof THREE.Mesh ? [m] : m.children))
  const hit = ray.intersectObjects(targets, false)[0]
  const onFloor = ray.ray.intersectPlane(floor, new THREE.Vector3())
  const floorDistance = onFloor ? from.distanceTo(onFloor) : Infinity
  const distance = Math.min(hit?.distance ?? Infinity, floorDistance, range)
  const object = hit && distance === hit.distance ? hit.object : distance === floorDistance ? 'floor' as const : null
  return { from, to: from.clone().addScaledVector(dir, distance), distance, object }
}

/** The shown sensors of this type, with their meshes (a hidden sensor isn't read). */
const sensorsOf = (assembly: Assembly, meshes: Map<number, THREE.Object3D>, type: 'distance' | 'color' | 'motion') =>
  assembly.parts.flatMap((p) => { const mesh = meshes.get(p.id); return p.type === type && mesh?.visible && mesh.children[0]?.userData.eye ? [{ part: p, mesh }] : [] })

/** What every Distance Sensor measures right now. Works while building and while the robot drives (meshes follow the physics). */
export function readDistances(assembly: Assembly, meshes: Map<number, THREE.Object3D>): Map<number, DistanceReading> {
  return new Map(sensorsOf(assembly, meshes, 'distance').map(({ part, mesh }) => {
    const { distance, from, to } = cast(mesh, meshes, SENSOR_RANGE)
    return [part.id, { distance, from, to }]
  }))
}

/** What every Color Sensor sees right now: the color of the part, wheel or floor below its eye (paint gives the floor's color where it's painted, like a mission's line). */
export function readColors(assembly: Assembly, meshes: Map<number, THREE.Object3D>, paint?: (x: number, z: number) => number | null): Map<number, ColorReading> {
  const sensors = sensorsOf(assembly, meshes, 'color')
  if (!sensors.length) return new Map()
  const partOf = new Map([...meshes].map(([id, m]) => [m, assembly.parts.find((p) => p.id === id)]))
  return new Map(sensors.map(({ part, mesh }) => {
    const { from, to, object } = cast(mesh, meshes, COLOR_RANGE)
    const seen = object && object !== 'floor' ? partOf.get(object) : undefined
    // A part's own color (or the one the student painted it); a wheel's piece by its material; nothing in range is dark.
    const hex = object === 'floor' ? paint?.(to.x, to.z) ?? FLOOR_COLOR : seen ? seen.color ?? CATALOG[seen.type].color
      : object ? ((object as THREE.Mesh).material as THREE.MeshStandardMaterial).color?.getHex() ?? 0 : 0
    const rgb: [number, number, number] = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
    return [part.id, { rgb, name: colorName(rgb), from, to }]
  }))
}

/** What a Motion Sensor reads: whether its pin is on, which movers it sees moving now, and its cone (to draw it). */
export interface MotionReading { motion: boolean; sees: string[]; from: THREE.Vector3; dir: THREE.Vector3 }

/**
 * Every Motion Sensor: what it sees move this moment, and its pin, which stays on MOTION.hold seconds after the last movement.
 * shortcut: walls don't block its view (a story's walls are scenery); add a ray test if a story ever hides someone behind one.
 */
export class MotionSensors {
  private last = new Map<number, number>()
  read(assembly: Assembly, meshes: Map<number, THREE.Object3D>, movers: Mover[], now: number): Map<number, MotionReading> {
    return new Map(sensorsOf(assembly, meshes, 'motion').map(({ part, mesh }) => {
      const model = mesh.children[0]
      model.updateWorldMatrix(true, false)
      const from = model.localToWorld((model.userData.eye as THREE.Vector3).clone())
      const dir = (model.userData.facing as THREE.Vector3).clone().transformDirection(model.matrixWorld)
      const sees = movers.filter((m) => m.speed >= MOTION.minSpeed && m.points.some((p) => inCone(from, dir, p))).map((m) => m.name)
      if (sees.length) this.last.set(part.id, now)
      const last = this.last.get(part.id)
      return [part.id, { motion: last !== undefined && now - last <= MOTION.hold, sees, from, dir }]
    }))
  }
  /** A fresh start (Play stopped): nothing seen yet. */
  reset(): void { this.last.clear() }
}

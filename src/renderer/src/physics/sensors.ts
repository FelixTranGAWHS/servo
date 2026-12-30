import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { colorName } from './color-name'
import { MOTION, inCone, type Mover } from './motion'
import { lightLevel, type Body, type Lamp } from './light'

export { MOTION, type Mover }

/** m: as far as the Distance Sensor hears an echo from (a real ultrasonic one reaches 2 cm – 4 m). */
export const SENSOR_RANGE = 4
/** m: as far as the Color Sensor sees a color from; past this it sees only dark (black), like a real one. */
export const COLOR_RANGE = 0.08
/**
 * How far a Line Sensor's infrared light comes back from (m). Real ones work to about 25 mm, but here parts can't hang under a plate,
 * so on a robot's plate it sits about 3.4 cm up: 5 cm lets that work. Further, nothing reflects back, and it reads like a dark
 * line (so one mounted too high always says line). How dark counts as a line (0–1).
 */
export const LINE = { range: 0.05, dark: 0.35 }
/** How far in front of a Limit Switch's body something pushes its lever (m): to the roller's tip, 1.75 cm. It reaches 0.5 cm into the next stud, so a part there presses it. */
export const LIMIT_REACH = 0.0175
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
  const targets = othersThan(mesh, meshes)
  const hit = ray.intersectObjects(targets, false)[0]
  const onFloor = ray.ray.intersectPlane(floor, new THREE.Vector3())
  const floorDistance = onFloor ? from.distanceTo(onFloor) : Infinity
  const distance = Math.min(hit?.distance ?? Infinity, floorDistance, range)
  const object = hit && distance === hit.distance ? hit.object : distance === floorDistance ? 'floor' as const : null
  return { from, to: from.clone().addScaledVector(dir, distance), distance, object }
}

/** Loose things a story puts in the scene (its parcels): sensors see them too, by their own color. */
export const props: THREE.Mesh[] = []

/** Every shown part's mesh but this one (a wheel or gear is a group: its pieces), and the props, for a ray to hit. */
const othersThan = (mesh: THREE.Object3D, meshes: Map<number, THREE.Object3D>) =>
  [...[...meshes.values()].filter((m) => m.visible && m !== mesh).flatMap((m) => (m instanceof THREE.Mesh ? [m] : m.children)), ...props]

/** The shown sensors of this type, with their meshes (a hidden sensor isn't read). */
const sensorsOf = (assembly: Assembly, meshes: Map<number, THREE.Object3D>, type: 'distance' | 'color' | 'motion' | 'lightSensor' | 'line' | 'limit') =>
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

/** What a Line Sensor reads: whether it's over a line (something dark, or nothing close enough to reflect), and its beam. */
export interface LineReading { line: boolean; from: THREE.Vector3; to: THREE.Vector3 }

/** Every Line Sensor: dark (or too far to see) under its eye is a line. paint: the floor's color where lines are drawn. */
export function readLines(assembly: Assembly, meshes: Map<number, THREE.Object3D>, paint?: (x: number, z: number) => number | null): Map<number, LineReading> {
  const sensors = sensorsOf(assembly, meshes, 'line')
  if (!sensors.length) return new Map()
  const partOf = new Map([...meshes].map(([id, m]) => [m, assembly.parts.find((p) => p.id === id)]))
  return new Map(sensors.map(({ part, mesh }) => {
    const { from, to, object } = cast(mesh, meshes, LINE.range)
    const seen = object && object !== 'floor' ? partOf.get(object) : undefined
    const hex = object === 'floor' ? paint?.(to.x, to.z) ?? FLOOR_COLOR : seen ? seen.color ?? CATALOG[seen.type].color
      : object ? ((object as THREE.Mesh).material as THREE.MeshStandardMaterial).color?.getHex() ?? 0 : null
    return [part.id, { line: hex === null || lightness(hex) < LINE.dark, from, to }]
  }))
}
/** Every Limit Switch: whether something (a part, or the floor) pushes its lever, and where its tip is (for its tag). */
export function readLimits(assembly: Assembly, meshes: Map<number, THREE.Object3D>): Map<number, { pressed: boolean; from: THREE.Vector3; to: THREE.Vector3 }> {
  return new Map(sensorsOf(assembly, meshes, 'limit').map(({ part, mesh }) => {
    const { from, to, object } = cast(mesh, meshes, LIMIT_REACH)
    return [part.id, { pressed: object !== null, from, to }]
  }))
}
/** How light a color is, 0 (black) to 1 (white), as an eye sees it. */
export const lightness = (hex: number) => (0.299 * ((hex >> 16) & 255) + 0.587 * ((hex >> 8) & 255) + 0.114 * (hex & 255)) / 255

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

/** What a Light Sensor reads: how bright it is (0 dark – 1 bright), the lamps reaching it, and where its window is (for its tag). */
export interface LightReading { value: number; lit: Lamp[]; from: THREE.Vector3 }

/**
 * Every Light Sensor: the room's (or sky's) light, plus each lamp that shines on its window with no part or person between.
 * ambient: the light everywhere (the sky's, from the clock, or a story room's lights).
 */
export function readLights(assembly: Assembly, meshes: Map<number, THREE.Object3D>, ambient: number, lamps: Lamp[], bodies: Body[]): Map<number, LightReading> {
  return new Map(sensorsOf(assembly, meshes, 'lightSensor').map(({ part, mesh }) => {
    const model = mesh.children[0]
    model.updateWorldMatrix(true, false)
    const from = model.localToWorld((model.userData.eye as THREE.Vector3).clone())
    const facing = (model.userData.facing as THREE.Vector3).clone().transformDirection(model.matrixWorld)
    const blocked = (lamp: Lamp) => {
      const to = new THREE.Vector3(lamp.x, lamp.y, lamp.z)
      ray.set(from, to.clone().sub(from).normalize())
      ray.far = from.distanceTo(to)
      return ray.intersectObjects(othersThan(mesh, meshes), false).length > 0
    }
    return [part.id, { ...lightLevel(ambient, from, facing, lamps, bodies, blocked), from }]
  }))
}

/** Where a laser's beam stops: at the first part or person in its way, or `far` m out. */
export function beamEnd(lamp: Lamp & { beam: { x: number; y: number; z: number } }, meshes: Map<number, THREE.Object3D>, bodies: Body[], far: number): THREE.Vector3 {
  const from = new THREE.Vector3(lamp.x, lamp.y, lamp.z), dir = new THREE.Vector3(lamp.beam.x, lamp.beam.y, lamp.beam.z)
  ray.set(from, dir)
  ray.far = far
  const targets = [...meshes.values()].filter((m) => m.visible).flatMap((m) => (m instanceof THREE.Mesh ? [m] : m.children))
  let d = ray.intersectObjects(targets, false)[0]?.distance ?? far
  for (const b of bodies) { // a body's front: where the beam's line comes within its radius
    const t = (b.x - from.x) * dir.x + (b.z - from.z) * dir.z, off = Math.hypot(from.x + dir.x * t - b.x, from.z + dir.z * t - b.z)
    if (t > 0 && off < b.r && from.y < b.height) d = Math.min(d, t - Math.sqrt(b.r * b.r - off * off))
  }
  return from.addScaledVector(dir, Math.max(0, d))
}

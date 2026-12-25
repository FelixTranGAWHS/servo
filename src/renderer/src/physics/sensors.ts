import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'

/** m: as far as the Distance Sensor hears an echo from (a real ultrasonic one reaches 2 cm – 4 m). */
export const SENSOR_RANGE = 4

/** What a Distance Sensor measures: how far (m), and the beam from its eyes to what it hit (or to the end of its range). */
export interface DistanceReading { distance: number; from: THREE.Vector3; to: THREE.Vector3 }

const ray = new THREE.Raycaster()
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

/**
 * What every Distance Sensor in the build measures right now: the first part, wheel or floor straight ahead of its eyes.
 * Works while building and while the robot drives, since part meshes follow the physics.
 * shortcut: one thin beam; a real ultrasonic sensor hears in a ~15° cone, so it also sees thin things a bit off to the side.
 */
export function readDistances(assembly: Assembly, meshes: Map<number, THREE.Object3D>): Map<number, DistanceReading> {
  const out = new Map<number, DistanceReading>()
  const sensors = assembly.parts.filter((p) => p.type === 'distance')
  if (!sensors.length) return out
  // Each part's own mesh is its grid box (quick to test, and close enough for an echo); a wheel or gear is a group of its pieces.
  const all = [...meshes.values()].filter((m) => m.visible).flatMap((m) => (m instanceof THREE.Mesh ? [m] : m.children))
  for (const sensor of sensors) {
    const mesh = meshes.get(sensor.id)
    const model = mesh?.children[0]
    if (!mesh?.visible || !model?.userData.eye) continue // a hidden sensor isn't shown or read
    model.updateWorldMatrix(true, false)
    const from = model.localToWorld((model.userData.eye as THREE.Vector3).clone())
    const dir = (model.userData.facing as THREE.Vector3).clone().transformDirection(model.matrixWorld)
    ray.set(from, dir)
    ray.far = SENSOR_RANGE
    const hit = ray.intersectObjects(all.filter((m) => m !== mesh), false)[0]
    let distance = hit?.distance ?? SENSOR_RANGE
    const onFloor = ray.ray.intersectPlane(floor, new THREE.Vector3())
    if (onFloor) distance = Math.min(distance, from.distanceTo(onFloor))
    out.set(sensor.id, { distance, from, to: from.clone().addScaledVector(dir, distance) })
  }
  return out
}

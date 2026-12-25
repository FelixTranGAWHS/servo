import * as THREE from 'three'
import { MOTION } from '../physics/motion'
import type { MotionReading } from '../physics/sensors'

/** What each Motion Sensor can see, drawn as a faint cone from its dome: green while quiet, red while it sees movement. */
export function createMotionCones(scene: THREE.Scene) {
  const group = new THREE.Group()
  scene.add(group)
  const geo = new THREE.ConeGeometry(MOTION.range * Math.tan(MOTION.halfAngle), MOTION.range, 48, 1, true)
    .translate(0, -MOTION.range / 2, 0).rotateX(-Math.PI / 2) // tip at the dome, opening along +z
  const quiet = new THREE.MeshBasicMaterial({ color: 0x2bb673, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide })
  const seeing = new THREE.MeshBasicMaterial({ color: 0xe53935, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
  const forward = new THREE.Vector3(0, 0, 1)

  return {
    /** Call when the readings change; visible: only while a story is on (it would swamp the build view). walls: cut it off there. */
    update(readings: Map<number, MotionReading>, visible: boolean, walls: THREE.Plane[]): void {
      group.visible = visible
      quiet.clippingPlanes = seeing.clippingPlanes = walls
      const list = [...readings.values()]
      while (group.children.length < list.length) {
        const m = new THREE.Mesh(geo, quiet)
        m.raycast = () => {}
        group.add(m)
      }
      group.children.forEach((c, i) => {
        const r = list[i], m = c as THREE.Mesh
        m.visible = !!r
        if (!r) return
        m.position.copy(r.from)
        m.quaternion.setFromUnitVectors(forward, r.dir)
        m.material = r.motion ? seeing : quiet
      })
    },
  }
}

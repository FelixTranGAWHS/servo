import * as THREE from 'three'

/**
 * The Motion Sensor (PIR): how far it sees (m), how wide its cone is (the angle from its middle to its edge), and how long its
 * pin stays on after the movement stops (s). A real one sees 3–7 m in a ~110° cone and holds 2.5 s or more (it has a knob).
 * The stories are 1:4 models (missions/story.ts), so 1.2 m here is a real one's ~5 m across a real room.
 * minSpeed: m/s; anything slower counts as still (a PIR only notices a warm body that moves).
 */
export const MOTION = { range: 1.2, halfAngle: (45 * Math.PI) / 180, hold: 1.5, minSpeed: 0.05 }

/** Something warm a Motion Sensor can see: a story's person or animal. points: spots on its body (feet, middle, head). */
export interface Mover { name: string; points: THREE.Vector3[]; speed: number }

/** Whether a point is inside the cone from `from` along the unit vector `dir`. */
export function inCone(from: THREE.Vector3, dir: THREE.Vector3, p: THREE.Vector3): boolean {
  const d = p.clone().sub(from)
  const len = d.length()
  return len <= MOTION.range && (len < 1e-6 || d.dot(dir) / len >= Math.cos(MOTION.halfAngle))
}

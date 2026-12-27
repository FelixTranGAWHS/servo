// The Line follow mission: a black tape course on the floor, from under the build to a green finish square.
// A straight, a wide curve, then a tight turn. Robots drive toward -z, like the Delivery Bot. Meters, the build's frame.
import { TAPE, onStroke, type Stroke } from '../ui/floor-tape.ts'

/** Points along an arc around (cx, cz), radius r, from angle a0 to a1 (radians, x = cos, z = sin). */
const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n = 12): Stroke =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + r * Math.cos(a), cz + r * Math.sin(a)] })

/** The course: under the build, a straight, a wide curve to the right, a straight, then a tight turn left. */
export const COURSE: Stroke = [
  [0.12, 0.25], [0.12, -0.45],
  ...arc(0.52, -0.45, 0.4, Math.PI, 1.5 * Math.PI).slice(1), // wide: 40 cm
  [0.85, -0.85],
  ...arc(0.85, -1.0, 0.15, 0.5 * Math.PI, 0).slice(1), // tight: 15 cm
  [1.0, -1.45],
]
/** The green square at the end: a robot whose middle gets here has finished. */
export const FINISH = { x: 1.0, z: -1.5, half: 0.12 }
export const FINISH_COLOR = 0x9be29b
/** How far the robot's middle may stray from the tape (m): further, it has left the line. */
export const STRAY = 0.15
/** The time limit (s): crawling at 25% power takes about 29 s; much over half power loses the line at the turns. */
export const TIME_LIMIT = 25
/** Where a run has to start: the robot's middle near the tape's first straight. */
const START = 0.3

function toSegment(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz
  const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}
/** How far a point is from the tape (m). */
export const fromCourse = (x: number, z: number) => Math.min(...COURSE.slice(1).map((p, i) => toSegment(x, z, COURSE[i], p)))
const inFinish = (x: number, z: number) => Math.abs(x - FINISH.x) <= FINISH.half && Math.abs(z - FINISH.z) <= FINISH.half

/** The floor's color here: the tape, the finish square, or null for bare floor. */
export function paintAt(x: number, z: number): number | null {
  return onStroke(COURSE, x, z) ? TAPE.color : inFinish(x, z) ? FINISH_COLOR : null
}

/** A run so far. Positions are the robot's middle on the floor (m). */
export interface LineRun {
  sensors: number
  start: { x: number; z: number }
  now: { x: number; z: number }
  /** The furthest the middle has been from the tape during this run. */
  worst: number
  time: number
}
export interface LineChecks { finished: boolean; stayed: boolean; fast: boolean; notes: string[] }

export function judge(r: LineRun): LineChecks {
  const notes: string[] = []
  if (r.sensors < 2) notes.push(r.sensors ? 'Add a second Line Sensor: with one, the robot can’t tell which way it drifted.' : 'Add two Line Sensors at the front, one each side of the tape.')
  const started = Math.hypot(r.start.x - COURSE[0][0], r.start.z - COURSE[0][1]) <= START || fromCourse(r.start.x, r.start.z) <= 0.05 && r.start.z > -0.2
  if (!started) notes.push('Start on the tape, at the near end of the course.')
  const stayed = r.worst <= STRAY
  if (!stayed) notes.push(r.now.z < -0.75 ? 'Lost the line at the tight turn: slow down there, or put the sensors further ahead of the wheels.' : 'Left the line: slow down, or check which sensor turns which way.')
  const finished = started && stayed && inFinish(r.now.x, r.now.z)
  const fast = finished && r.time <= TIME_LIMIT
  if (finished && !fast) notes.push(`Too slow (${Math.round(r.time)} s): speed up on the straights.`)
  return { finished, stayed, fast, notes }
}

/** A faster finish is better. */
export const better = (t: number, best: number | null) => best === null || t < best

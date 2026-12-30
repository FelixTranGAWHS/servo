// Course props: things on the floor that aren't part of the robot. Walls and ramps stay put; blocks and balls are loose.
// Students place them with the Course tools; the Maze and Ramp climb missions bring their own. Meters, the build's frame.

export const PROP_KINDS = ['wall', 'ramp', 'block', 'ball'] as const
export type PropKind = (typeof PROP_KINDS)[number]
/** A prop on the floor: where its middle is (m) and its turn, in quarter turns about y. */
export interface Prop { kind: PropKind; x: number; z: number; rot: number }

/**
 * Sizes (m) and masses (kg). A wall is long in x. A ramp rises toward +z (from 0 to rise over its slope), then has a flat
 * top `top` long: about 10°. A 1.5 kg robot needs 70% of two motors’ stall torque to climb it, and one whose front sticks out past its wheels catches its nose on the slope.
 */
export const PROP = {
  wall: { length: 0.2, height: 0.08, thick: 0.02 },
  ramp: { length: 0.42, width: 0.4, rise: 0.05, top: 0.14 },
  block: { size: 0.05, mass: 0.1 },
  ball: { radius: 0.025, mass: 0.05 },
  snap: { wall: 0.05, ramp: 0.01, block: 0.01, ball: 0.01 } as Record<PropKind, number>,
}

/**
 * A ramp's side profile (z, y), in its own frame with its middle at 0 and its bottom on y = 0: up the slope, then flat.
 * buried: for physics, its slope carries on 4 cm under the floor, so its sharp front edge is underground. Left on the
 * floor, that edge makes the physics push back a robot whose front only passes over it (a "ghost" contact).
 */
export function rampProfile(buried = false): [number, number][] {
  const { length: L, rise: H, top: T } = PROP.ramp
  const under = buried ? 0.04 : 0, slope = H / (L - T)
  return [[-L / 2 - under, buried ? -under * slope : 0], ...(buried ? [[-L / 2 - under, -0.02] as [number, number], [L / 2, -0.02] as [number, number]] : []), [L / 2 - T, H], [L / 2, H], [L / 2, 0]]
}

/** Its footprint on the floor, turned: half its size in x and z (m). */
export function halfSize(p: Prop): { x: number; z: number } {
  const [a, b] = p.kind === 'wall' ? [PROP.wall.length, PROP.wall.thick] : p.kind === 'ramp' ? [PROP.ramp.width, PROP.ramp.length]
    : p.kind === 'block' ? [PROP.block.size, PROP.block.size] : [PROP.ball.radius * 2, PROP.ball.radius * 2]
  return p.rot % 2 ? { x: b / 2, z: a / 2 } : { x: a / 2, z: b / 2 }
}

/** Walls along a straight line (it must run along x or z), end to end; the last one overlaps if the length isn't a whole number of walls. */
export function wallLine(x0: number, z0: number, x1: number, z1: number): Prop[] {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / PROP.wall.length - 1e-6)), L = PROP.wall.length
  const along = x0 !== x1, rot = along ? 0 : 1
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0.5 : (L / 2 + (i * (len - L)) / (n - 1)) / len
    return { kind: 'wall' as const, x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rot }
  })
}

/** A green finish square: a robot whose middle gets here has finished. */
export interface Finish { x: number; z: number; half: number }
export const inSquare = (f: Finish, x: number, z: number) => Math.abs(x - f.x) <= f.half && Math.abs(z - f.z) <= f.half

// ---- Maze: a corridor 60 cm wide (room for a robot to turn on the spot) with a right turn then a left turn. The robot
// starts in it, facing −z.
const W = -0.18, E = 0.42 // the first leg's walls
export const MAZE = {
  props: [
    ...wallLine(W, 0.5, E, 0.5), // behind the start
    ...wallLine(W, 0.5, W, -1.2), ...wallLine(E, 0.5, E, -0.6), // first leg
    ...wallLine(W, -1.2, 1.02, -1.2), ...wallLine(E, -0.6, 1.62, -0.6), // second leg, toward +x
    ...wallLine(1.02, -1.2, 1.02, -1.9), ...wallLine(1.62, -0.6, 1.62, -1.9), // third leg, toward −z again
  ],
  finish: { x: 1.32, z: -1.65, half: 0.2 } as Finish,
  limit: 40,
}

// ---- Ramp climb: one ramp in front of the robot, its low end toward it. Drive up and stop on the flat top.
export const RAMP_CLIMB = {
  props: [{ kind: 'ramp', x: 0.12, z: -0.45, rot: 2 }] as Prop[],
  /** The flat top, where the robot's middle has to stay. */
  top: { x: 0.12, z: -0.45 - PROP.ramp.length / 2 + PROP.ramp.top / 2, half: PROP.ramp.top / 2 } as Finish,
  limit: 15,
  /** How long it must stay on top (s). */
  stay: 1.5,
}

/** A run so far: the robot's middle and its lowest point (m), time (s), and how many times it touched a wall. */
export interface CourseRun { x: number; z: number; low: number; time: number; bumps: number; distance: number; tipped: boolean; onTop: number }
export interface CourseChecks { ticks: boolean[]; finished: boolean; over: boolean; notes: string[] }

export function judgeMaze(r: CourseRun): CourseChecks {
  const notes: string[] = []
  const clean = r.bumps === 0
  if (!clean) notes.push('Touched a wall: turn sooner, or drive slower near walls.')
  const reached = inSquare(MAZE.finish, r.x, r.z)
  const fast = r.time <= MAZE.limit
  if (!fast) notes.push(`Too slow: the limit is ${MAZE.limit} s.`)
  const finished = reached && clean && fast
  if (!r.distance && !finished) notes.unshift('Add a Distance Sensor at the front, so the robot sees the walls coming.')
  return { ticks: [reached, clean, reached && fast], finished, over: finished || !clean || r.time > MAZE.limit || r.tipped, notes }
}

export function judgeRamp(r: CourseRun): CourseChecks {
  const notes: string[] = []
  const onRamp = r.low > 0.01 // all of it off the floor
  const up = r.onTop >= RAMP_CLIMB.stay
  const fast = r.time <= RAMP_CLIMB.limit
  if (r.tipped) notes.push('Tipped over: keep the heavy parts low and near the middle.')
  else if (!up && r.time > 3 && !onRamp) notes.push('Stuck at the bottom. If the front hits the slope, move the wheels to the front. If the wheels stall, make it lighter or gear down.')
  else if (!up && inSquare({ ...RAMP_CLIMB.top, half: RAMP_CLIMB.top.half + 0.3 }, r.x, r.z) && !inSquare(RAMP_CLIMB.top, r.x, r.z) && r.z < RAMP_CLIMB.top.z) notes.push('Went over the top: stop on the flat part.')
  if (!fast) notes.push(`Too slow: the limit is ${RAMP_CLIMB.limit} s.`)
  const finished = up && fast && !r.tipped
  return { ticks: [onRamp, up, finished], finished, over: finished || r.tipped || r.time > RAMP_CLIMB.limit, notes }
}

/** A course mission: its own props, a green square (half 0: none shown), its goals (one per tick) and judge. */
export interface CourseMission {
  title: string
  brief: string
  props: Prop[]
  finish: Finish
  goals: string[]
  judge(r: CourseRun): CourseChecks
  /** Whether the robot is on its target now (CourseRun.onTop counts how long). */
  onTarget(r: CourseRun): boolean
}
export const MAZE_MISSION: CourseMission = {
  title: 'Maze', brief: 'Find the way out to the green square without touching a wall.', props: MAZE.props, finish: MAZE.finish,
  goals: ['Reached the green square', 'Didn’t touch a wall', `In ${MAZE.limit} s or less`], judge: judgeMaze, onTarget: () => false,
}
export const RAMP_MISSION: CourseMission = {
  title: 'Ramp climb', brief: 'Drive up the ramp and stop on its flat top.', props: RAMP_CLIMB.props, finish: { ...RAMP_CLIMB.top, half: 0 },
  goals: ['All of it on the ramp', `Stayed on top for ${RAMP_CLIMB.stay} s`, `In ${RAMP_CLIMB.limit} s or less`], judge: judgeRamp,
  onTarget: (r) => inSquare(RAMP_CLIMB.top, r.x, r.z) && r.low > PROP.ramp.rise * 0.4,
}

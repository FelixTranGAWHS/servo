// Course props: things on the floor that aren't part of the robot. Walls and ramps stay put; blocks and balls are loose.
// Students place them with the Course tools; the Maze and Ramp climb missions bring their own. Meters, the build's frame.

export const PROP_KINDS = ['wall', 'ramp', 'block', 'ball', 'crate'] as const
export type PropKind = (typeof PROP_KINDS)[number]
/** A prop on the floor: where its middle is (m) and its turn, in quarter turns about y. */
export interface Prop { kind: PropKind; x: number; z: number; rot: number; /** Its bottom's height (m): a loose one drops from there. And a crate's mass, if not PROP's (kg). */ y?: number; kg?: number }

/**
 * Sizes (m) and masses (kg). A wall is long in x. A ramp rises toward +z (from 0 to rise over its slope), then has a flat
 * top `top` long: about 10°. A 1.5 kg robot needs 70% of two motors’ stall torque to climb it, and one whose front sticks out past its wheels catches its nose on the slope.
 */
export const PROP = {
  wall: { length: 0.2, height: 0.08, thick: 0.02 },
  ramp: { length: 0.42, width: 0.4, rise: 0.05, top: 0.14 },
  block: { size: 0.05, mass: 0.1 },
  ball: { radius: 0.025, mass: 0.05 },
  crate: { size: 0.12, mass: 0.5 }, // a heavy box to push: a sumo opponent, a survivor
  snap: { wall: 0.05, ramp: 0.01, block: 0.01, ball: 0.01, crate: 0.01 } as Record<PropKind, number>,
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
    : p.kind === 'block' ? [PROP.block.size, PROP.block.size] : p.kind === 'crate' ? [PROP.crate.size, PROP.crate.size] : [PROP.ball.radius * 2, PROP.ball.radius * 2]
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

/**
 * A run so far: the robot's middle and its lowest point (m), time (s), how many frames it touched a wall, its Distance
 * Sensors, whether it tipped, how long it's been on its target (s), where the mission's loose props are now and were at the
 * start (in the order of its props, walls and ramps left out), and whether it ever strayed where it mustn't go.
 */
export interface CourseRun {
  x: number; z: number; low: number; time: number; bumps: number; distance: number; tipped: boolean; onTop: number
  items: { x: number; z: number; y?: number }[]; itemsStart: { x: number; z: number }[]; strayed: boolean
  /** Where the robot's middle was when the run started (which way it faced, radians, and how high its top was, m), and how many Wheel Encoders it has. */
  start?: { x: number; z: number; yaw?: number; high?: number }; encoders?: number
  /**
   * How many parts the build has; whether a joint is bent past its limit now (the strength check); whether anything ever stood on
   * the floor where the mission's keepOff says it mustn't; how high its top is now (m); and the most its first part has leaned (degrees).
   */
  parts?: number; strained?: boolean; wet?: boolean; high?: number; lean?: number
  /** The most it has turned from the way it faced at the start (degrees). */
  turned?: number
}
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

/** Paint on the floor: a circle (size: radius) or square (size: half its side), m. Line and Color Sensors see it. */
export interface Patch { shape: 'circle' | 'square'; x: number; z: number; size: number; color: number; /** A square's half size in z, if it isn't size: a strip. */ depth?: number }
const inPatch = (p: Patch, x: number, z: number) => p.shape === 'circle' ? Math.hypot(x - p.x, z - p.z) <= p.size : Math.abs(x - p.x) <= p.size && Math.abs(z - p.z) <= (p.depth ?? p.size)
/** The floor's color here under these patches (the last one on top), or null. */
export const patchColor = (patches: Patch[], x: number, z: number) => [...patches].reverse().find((p) => inPatch(p, x, z))?.color ?? null

/** A course mission: its own props, a green square (half 0: none shown), paint, its goals (one per tick) and judge. */
export interface CourseMission {
  title: string
  brief: string
  props: Prop[]
  finish: Finish
  paint?: Patch[]
  goals: string[]
  judge(r: CourseRun): CourseChecks
  /** Whether the robot is on its target now (CourseRun.onTop counts how long). */
  onTarget(r: CourseRun): boolean
  /** Whether the robot is somewhere it mustn't go now (once is enough: CourseRun.strayed stays set). */
  stray?(r: CourseRun): boolean
  /** Where no part may stand on the floor (CourseRun.wet). */
  keepOff?(x: number, z: number): boolean
  /** A wind blowing toward +x from 1 s on (reaching full in a second), Pa: it pushes each part by its side's area. */
  wind?: number
  /** What a finish scores, if not its time (lower is better unless more): fewest parts, greatest height. */
  score?: { of(r: CourseRun): number; more?: boolean; text(v: number): string }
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

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

// ---- Sumo: push the heavy crate out of the ring, and stay in yourself. The ring is black with a white edge, so a Line
// Sensor can see where it ends.
export const SUMO = { ring: { x: 0.12, z: -0.15, r: 0.6, edge: 0.05 }, limit: 20, hold: 2 }
const inRing = (p: { x: number; z: number }) => dist(p, SUMO.ring) < SUMO.ring.r
export const SUMO_MISSION: CourseMission = {
  title: 'Sumo', brief: 'Push the crate out of the ring. Stay in yourself.',
  props: [{ kind: 'crate', x: 0.12, z: -0.5, rot: 0 }], finish: { x: 0, z: 0, half: 0 },
  paint: [{ shape: 'circle', ...SUMO.ring, size: SUMO.ring.r, color: 0xf4f4f0 }, { shape: 'circle', ...SUMO.ring, size: SUMO.ring.r - SUMO.ring.edge, color: 0x202226 }],
  goals: ['Crate out of the ring', `Stayed in (${SUMO.hold} s after)`, `In ${SUMO.limit} s or less`],
  onTarget: (r) => !!r.items[0] && !inRing(r.items[0]) && inRing(r),
  stray: (r) => !inRing(r),
  judge(r) {
    const notes: string[] = []
    const out = !!r.items[0] && !inRing(r.items[0]), held = r.onTop >= SUMO.hold, fast = r.time <= SUMO.limit
    if (r.strayed) notes.push('Your robot left the ring: stop at the white edge (a Line Sensor at the front sees it).')
    if (!fast) notes.push(`Too slow: the limit is ${SUMO.limit} s.`)
    if (r.time > 3 && !out && dist(r.items[0] ?? r, r.itemsStart[0] ?? r) < 0.02) notes.push('The crate hasn’t moved: drive straight at it, at full power.')
    const finished = held && !r.strayed && fast
    return { ticks: [out, out && !r.strayed, finished], finished, over: finished || r.strayed || r.time > SUMO.limit || r.tipped, notes }
  },
}

// ---- Cleaning robot: eight dust blocks on a carpet. Push them off it.
const CARPET = { x: 0.12, z: -0.35, half: 0.6 }
export const CLEAN = { carpet: CARPET, need: 6, limit: 60 }
const offCarpet = (p: { x: number; z: number }) => !inSquare({ ...CARPET, half: CARPET.half + PROP.block.size / 2 }, p.x, p.z)
export const CLEAN_MISSION: CourseMission = {
  title: 'Cleaning robot', brief: `Push at least ${CLEAN.need} of the 8 dust blocks off the carpet.`,
  props: [[-0.3, -0.6], [0.5, -0.65], [-0.25, -0.15], [0.55, -0.1], [0.12, -0.6], [-0.3, 0.12], [0.55, 0.15], [0.3, -0.85]]
    .map(([x, z]) => ({ kind: 'block' as const, x, z, rot: 0 })),
  finish: { x: 0, z: 0, half: 0 },
  paint: [{ shape: 'square', x: CARPET.x, z: CARPET.z, size: CARPET.half, color: 0xb7c4d6 }],
  goals: ['3 blocks off', `${CLEAN.need} blocks off`, `In ${CLEAN.limit} s or less`],
  onTarget: () => false,
  judge(r) {
    const off = r.items.filter(offCarpet).length, fast = r.time <= CLEAN.limit, finished = off >= CLEAN.need && fast
    const notes = !finished && r.time > CLEAN.limit ? [`${off} of 8 off: a wide front, like a plow, pushes more at once.`] : []
    return { ticks: [off >= 3, off >= CLEAN.need, finished], finished, over: finished || r.time > CLEAN.limit || r.tipped, notes }
  },
}

// ---- Search and rescue: a survivor (the crate) is in a room behind a wall with a gap at the right. Find them and stop
// close by, without bumping any wall, or the survivor.
const SURVIVOR = { x: 0.12, z: -1.1 }
export const RESCUE = { survivor: SURVIVOR, near: 0.3, stay: 1, nudge: 0.03, limit: 60 }
export const RESCUE_MISSION: CourseMission = {
  title: 'Search and rescue', brief: 'Find the survivor behind the wall and stop beside them. Don’t bump anything.',
  props: [
    ...wallLine(-0.5, 0.5, 1.0, 0.5), ...wallLine(-0.5, 0.5, -0.5, -1.5), ...wallLine(1.0, 0.5, 1.0, -1.5), ...wallLine(-0.5, -1.5, 1.0, -1.5), // the building
    ...wallLine(-0.5, -0.6, 0.4, -0.6), // the fallen wall, with a gap at the right: 60 cm, room to turn in
    { kind: 'crate', ...SURVIVOR, rot: 0 },
  ],
  finish: { x: 0, z: 0, half: 0 },
  goals: ['Found the survivor', 'Didn’t bump anything', `In ${RESCUE.limit} s or less`],
  onTarget: (r) => !!r.items[0] && dist(r, r.items[0]) < RESCUE.near,
  judge(r) {
    const notes: string[] = []
    const moved = !!r.items[0] && !!r.itemsStart[0] && dist(r.items[0], r.itemsStart[0]) > RESCUE.nudge
    const clean = r.bumps === 0 && !moved, found = r.onTop >= RESCUE.stay, fast = r.time <= RESCUE.limit
    if (moved) notes.push('Bumped the survivor: slow down and stop before you touch them (a Distance Sensor helps).')
    else if (r.bumps) notes.push('Touched a wall: the gap is on the right.')
    if (!fast) notes.push(`Too slow: the limit is ${RESCUE.limit} s.`)
    const finished = found && clean && fast
    return { ticks: [found, clean, finished], finished, over: finished || !clean || r.time > RESCUE.limit || r.tipped, notes }
  },
}

// ---- Exact distance: drive 1 m and stop, measured from where the robot started. No mark to see: count the wheel's turns
// with a Wheel Encoder (a 90 mm wheel rolls 28 cm a turn). A timed drive is thrown off by speeding up and coasting.
export const EXACT = { distance: 1, within: 0.03, stay: 1.5, limit: 15 }
const travelled = (r: CourseRun) => (r.start && Number.isFinite(r.x) ? dist(r, r.start) : 0)
export const EXACT_MISSION: CourseMission = {
  title: 'Exact distance', brief: `Drive exactly ${EXACT.distance} m and stop. Nothing on the floor shows where.`, props: [], finish: { x: 0, z: 0, half: 0 },
  goals: [`Stopped ${EXACT.distance} m from the start (±${EXACT.within * 100} cm)`, `Stayed stopped ${EXACT.stay} s`, `In ${EXACT.limit} s or less`],
  onTarget: (r) => Math.abs(travelled(r) - EXACT.distance) <= EXACT.within,
  judge(r) {
    const notes: string[] = []
    const d = travelled(r), there = Math.abs(d - EXACT.distance) <= EXACT.within, held = r.onTop >= EXACT.stay, fast = r.time <= EXACT.limit
    const over = held || r.time > EXACT.limit || d > EXACT.distance + 0.3 || r.tipped
    if (!r.encoders) notes.push('Add a Wheel Encoder against a Gear Motor: it counts turns, 20 steps each.')
    if (over && !held) notes.push(d > EXACT.distance ? `Went ${Math.round((d - EXACT.distance) * 100)} cm too far. Stop a step or two early: it coasts.` : `Stopped ${Math.round((EXACT.distance - d) * 100)} cm short. One turn of a wheel is 28 cm.`)
    return { ticks: [there || held, held, held && fast], finished: held && fast, over, notes }
  },
}

// ---- Sideways: shift into the next bay without turning (judged: more than 20° fails), quickly. It takes wheels that
// drive sideways: Mecanum Wheels in an X, or an Omni Wheel on a motor turned across (an H-drive).
// A plain car can't spin in it, but it could wiggle across, turning a little each way: so it mustn't turn, and must be quick.
export const SIDEWAYS = { finish: { x: 0.75, z: 0.16, half: 0.15 }, limit: 5, turn: 20 }
export const SIDEWAYS_MISSION: CourseMission = {
  title: 'Sideways', brief: 'Move into the green bay, to your right, without turning. Quick: 5 s.',
  props: [...wallLine(-0.4, -0.07, 1.1, -0.07), ...wallLine(-0.4, 0.39, 1.1, 0.39), ...wallLine(-0.4, -0.07, -0.4, 0.39), ...wallLine(1.1, -0.07, 1.1, 0.39)], // 44 cm inside: a robot on a 6×8 plate needs about 46 to turn
  finish: SIDEWAYS.finish,
  goals: ['Reached the green bay', 'Didn’t touch a wall or turn', `In ${SIDEWAYS.limit} s or less`],
  onTarget: () => false,
  judge(r) {
    const notes: string[] = []
    const straight = (r.turned ?? 0) <= SIDEWAYS.turn
    const reached = inSquare(SIDEWAYS.finish, r.x, r.z), clean = r.bumps === 0 && straight, fast = r.time <= SIDEWAYS.limit
    const hint = 'Wheels that roll sideways: four Mecanum Wheels in an X, or an Omni Wheel across.'
    if (!straight) notes.push(`Turned more than ${SIDEWAYS.turn}°: keep facing forward. ${hint}`)
    else if (r.bumps) notes.push(`Touched a wall. ${hint}`)
    if (!fast) notes.push(`Too slow: the limit is ${SIDEWAYS.limit} s.`)
    const finished = reached && clean && fast
    return { ticks: [reached, clean, finished], finished, over: finished || !clean || r.time > SIDEWAYS.limit || r.tipped, notes }
  },
}

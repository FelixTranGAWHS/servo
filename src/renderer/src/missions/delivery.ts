// The Delivery Bot mission: carry (or push) the Cargo Box from zone A to zone B, stop at the red line just past B,
// and stay within the power budget. A run that does all three is scored by its parts and the energy it used: fewer is better.
// The course is painted on the floor (meters, the build's own frame): robots drive toward -z, away from the default camera.

/** A floor rectangle, in meters. */
export interface Zone { x0: number; x1: number; z0: number; z1: number }
/** Where robots are built and start. */
export const ZONE_A: Zone = { x0: -0.3, x1: 0.55, z0: -0.15, z1: 0.5 }
/**
 * The red tape line: robots stop on it. 8 cm wide: a robot that stops when its Color Sensor sees red coasts about 5 cm at
 * 30% power, so it stays on the tape; at full power it overshoots, so going slower near the line pays.
 */
export const LINE: Zone = { x0: -0.3, x1: 0.55, z0: -1.33, z1: -1.25 }
/** Where the Cargo Box has to end up: the half meter before the line (or on the line itself, as B ends there). */
export const ZONE_B: Zone = { x0: -0.3, x1: 0.55, z0: LINE.z1, z1: LINE.z1 + 0.5 }
/** How close before the line a robot's front has to stop (m): it may stop on the line, never past it. */
export const STOP_WINDOW = 0.15
/** The power budget, in mAh of the battery. The Servo Pi alone uses about 0.07 mAh a second, so this is about half a minute. */
export const BUDGET_MAH = 2

/** Zone A reads white to a Color Sensor; B reads yellow (a hint to slow down: the line is next); the line red. */
export const PAINT = { a: 0xd9f0dc, b: 0xffe9a8, line: 0xe53935 }
const inside = (z: Zone, x: number, y: number) => x >= z.x0 && x <= z.x1 && y >= z.z0 && y <= z.z1

/** The color painted on the floor here (a Color Sensor sees it), or null for bare floor. */
export function paintAt(x: number, z: number): number | null {
  return inside(LINE, x, z) ? PAINT.line : inside(ZONE_B, x, z) ? PAINT.b : inside(ZONE_A, x, z) ? PAINT.a : null
}

/** A moment of the run, as the mission sees it. Positions are on the floor (x, z), in meters. */
export interface RunState {
  /** The Cargo Box's center now, and where it was built (null if there's no Cargo Box). */
  cargo: { x: number; z: number; startX: number; startZ: number } | null
  /** How far toward B the robot and its cargo reach (the smallest z of any part, the Cargo Box too: a pushed box leads). */
  front: number
  /** Whether anything is still moving. */
  moving: boolean
  usedMah: number
  unlimited: boolean
}

export interface Checks {
  delivered: boolean
  stopped: boolean
  budget: boolean
  /** Why a check fails, in a student's words (empty when they all pass). */
  notes: string[]
}

/** Judges a moment of the run against the mission's three goals. */
export function judge(s: RunState): Checks {
  const notes: string[] = []
  const c = s.cargo
  const startedInA = !!c && inside(ZONE_A, c.startX, c.startZ)
  const delivered = startedInA && (inside(ZONE_B, c!.x, c!.z) || inside(LINE, c!.x, c!.z))
  if (!c) notes.push('Add a Cargo Box (Parts › Mission): on your robot to carry it, or in front of it to push.')
  else if (!startedInA) notes.push('The Cargo Box has to start in zone A, where your robot is built.')
  const crossed = s.front < LINE.z0
  const stopped = !s.moving && !crossed && s.front <= LINE.z1 + STOP_WINDOW
  if (crossed) notes.push('Your robot (or its cargo) went past the red line: slow down before it, or stop as soon as a Color Sensor sees red.')
  else if (!s.moving && s.front > LINE.z1 + STOP_WINDOW) notes.push('Your robot stopped short of the red line: go a little further.')
  const budget = !s.unlimited && s.usedMah <= BUDGET_MAH
  if (s.unlimited) notes.push('Unlimited power is on: turn it off (⚡ Power), the mission counts your battery.')
  else if (s.usedMah > BUDGET_MAH) notes.push(`Over the power budget: try less power, or a quicker route.`)
  return { delivered, stopped, budget, notes }
}

/** A run's score: lower is better. Fewest parts first; less energy breaks a tie. */
export interface Score { parts: number; mah: number }
export const better = (a: Score, b: Score | null) => !b || a.parts < b.parts || (a.parts === b.parts && a.mah < b.mah)

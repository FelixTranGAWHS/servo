import type { Lamp } from '../physics/light.ts'

// Stories (scenarios): a short tale with a problem the student solves with a build and a program, like Stop the burglar.
// Its characters walk set paths (kinematic: they're moved, not pushed by physics, so they never jitter). Servo plays the
// story out, checks each goal, and explains a failure. Positions are on the floor (x, z), in meters.

/**
 * Stories are small models (like a dollhouse), so the build looks its real size next to them: a person is 1.75 m × this.
 * Everything in a story's layout is in the model's meters.
 */
export const STORY_SCALE = 0.25
/** Where the student builds (m): every story leaves it clear, so no one walks through the build. */
export const BUILD_AREA = { x0: -0.12, x1: 0.48, z0: -0.12, z1: 0.48 } // on the stud grid: 15 × 15 studs

export interface Point { x: number; z: number }
/** A point to walk to, and how long to stand there after (s). */
export interface Leg extends Point { wait?: number }
/** Where a character is: on the floor, which way it faces (radians about y; 0 faces +z), and how fast it's going (m/s). */
export interface Pose extends Point { heading: number; speed: number }

/** A walk: from `from`, starting at `start` (s), along each leg at `speed` m/s. Before it starts the character isn't there. */
export class Walk {
  private segs: { t0: number; t1: number; a: Point; b: Point; heading: number }[] = []
  /** When it reaches each leg's point (s). */
  readonly arrivals: number[] = []
  readonly end: number
  readonly start: number
  readonly stays: boolean
  /** stays: after the last leg it stands there; otherwise it's gone (it walked out). */
  constructor(from: Point, legs: Leg[], speed: number, start: number, stays = true) {
    this.start = start
    this.stays = stays
    let t = start, a = from, heading = 0
    for (const leg of legs) {
      const d = Math.hypot(leg.x - a.x, leg.z - a.z)
      if (d > 0) heading = Math.atan2(leg.x - a.x, leg.z - a.z)
      this.segs.push({ t0: t, t1: t + d / speed, a, b: leg, heading })
      t += d / speed
      this.arrivals.push(t)
      if (leg.wait) { this.segs.push({ t0: t, t1: t + leg.wait, a: leg, b: leg, heading }); t += leg.wait }
      a = leg
    }
    this.end = t
  }

  at(t: number): Pose | null {
    if (t < this.start) return null
    for (const s of this.segs) {
      if (t > s.t1) continue
      const k = s.t1 > s.t0 ? (t - s.t0) / (s.t1 - s.t0) : 1
      const moving = s.a !== s.b
      return { x: s.a.x + (s.b.x - s.a.x) * k, z: s.a.z + (s.b.z - s.a.z) * k, heading: s.heading, speed: moving ? Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z) / (s.t1 - s.t0) : 0 }
    }
    const last = this.segs[this.segs.length - 1]
    return this.stays && last ? { x: last.b.x, z: last.b.z, heading: last.heading, speed: 0 } : null
  }

  /** Every point it walks through, for drawing its path on the floor. */
  points(): Point[] { return this.segs.length ? [this.segs[0].a, ...this.segs.filter((s) => s.a !== s.b).map((s) => s.b)] : [] }
}

export type Kind = 'robber' | 'cat' | 'visitor' | 'car'
export interface Character { name: string; kind: Kind; height: number; walk: Walk }
/** How wide a character is, as an upright cylinder's radius (m, model size): for blocking light. */
export const bodyRadius = (kind: Kind) => (kind === 'cat' ? 0.03 : kind === 'car' ? 0.2 : 0.045)

/** A moment of the story, as the build plays it: what sounds and shines, and who the Motion Sensors see moving. */
export interface Frame {
  t: number
  buzzer: boolean
  light: boolean
  /** Names of the characters any Motion Sensor sees moving now. */
  sees: Set<string>
  /** Whether a story's laser beam reaches a Light Sensor now. */
  beam?: boolean
  /** The colors of the LEDs that are lit now ('red', 'yellow', 'green'). */
  colors?: Set<string>
  /** Each Servo Motor's angle now (degrees), in the order they were added. */
  servos?: number[]
}
/** What the build has, for the hints. */
export interface Has { motion: boolean; buzzer: boolean; led: boolean; button: boolean; lightSensor: boolean; servo?: boolean; buttons?: number; colors?: Set<string> }

export interface Story {
  title: string
  brief: string
  goals: string[]
  cast: Character[]
  step(f: Frame): void
  /** Each goal: passed (true), failed (false), or not decided yet (null). */
  status(): (boolean | null)[]
  /** The story is over: every goal is decided. */
  done(): boolean
  /** What's happening now, in a line. */
  caption(t: number): string
  /** Why goals failed, in a student's words (once done), or what the build is missing (before Play). */
  notes(has: Has): string[]
  /**
   * Whether the story presses the build's Push Buttons now: true for every one (a visitor ringing the doorbell), or a number for
   * one, counting from the left from 0 (someone typing a code), or false.
   */
  pressing(t: number): boolean | number
  /**
   * The story's light, if it sets it (otherwise the ☀ Light panel's): how bright the room or sky is (what a Light Sensor reads
   * from it, 0–1), the time on its clock (hours, to show), and its lamps and lasers (physics/light.ts).
   */
  light?(t: number): { ambient: number; hour?: number; lamps: Lamp[] }
  /** A way to solve it: what to build, and a Python program for the build's own pins. */
  solution?(pin: PinOf): Solution
}

/** The GPIO pin of the build's nth part of a type, counting from the left (0 first); a likely pin if there isn't one yet. */
export type PinOf = (type: string, n?: number) => number
export interface Solution { build: string; python: string; parts: HoloPart[] }
/** A part to show as a hologram, where it should go: its grid box [x, y, z, w, h, d] (steps of 8 mm), turn and which way is up. */
export interface HoloPart { type: string; box: [number, number, number, number, number, number]; rot?: number; up?: string }
/** The start of most builds: a 6×8 Plate with the Servo Pi and a Battery Pack on it. Layouts are laid out from the plate's corner. */
export const BASE_PARTS: HoloPart[] = [
  { type: 'plate6x8', box: [0, 0, 0, 30, 2, 40] }, { type: 'pi', box: [0, 2, 0, 15, 4, 10] }, { type: 'battery', box: [15, 2, 0, 10, 4, 10] },
]
/** A one-pin part (LED, button, sensor…) on the plate, at grid x, z. */
export const onPlate = (type: string, x: number, z: number, rot = 0): HoloPart => ({ type, box: [x, 2, z, 5, 4, 5], rot })
const BASE = 'Start with a 6×8 Plate, a Servo Pi and a Battery Pack (the blue holograms show where).'
/** The build text every solution starts with. */
export const buildText = (rest: string) => `${BASE} ${rest}`

/** What a missing part needs, for setup notes. */
export const ADD = {
  motion: 'Add a Motion Sensor (Electronics): it sees people and pets move.',
  buzzer: 'Add a Buzzer (Electronics): it makes the sound.',
  led: 'Add an LED (Electronics): it’s the light.',
  button: 'Add a Push Button (Electronics): it’s the doorbell the visitor presses.',
  lightSensor: 'Add a Light Sensor (Electronics): it measures how bright it is.',
  servo: 'Add a Servo Motor (Motion): it turns to an angle and holds it.',
}

/**
 * Servo Motors that moved away from where they were (by `far` degrees or more): a gate or door is open. `base` is their angles
 * when the story started watching. A new servo added mid-story has no base, so it doesn't count.
 */
export const servoMoved = (now: number[], base: number[] | null, far = 45): boolean =>
  !!base && now.some((a, i) => base[i] !== undefined && Math.abs(a - base[i]) >= far)
/** Every Servo Motor is back near where it was: the gate or door is shut. */
export const servosBack = (now: number[], base: number[] | null, near = 15): boolean =>
  !base || now.every((a, i) => base[i] === undefined || Math.abs(a - base[i]) <= near)

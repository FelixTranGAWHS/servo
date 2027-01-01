import type { Lamp } from '../physics/light.ts'

// Stories (scenarios): a short tale with a problem the student solves with a build and a program, like Stop the burglar.
// Its characters walk set paths (kinematic: they're moved, not pushed by physics, so they never jitter). Servo plays the
// story out, checks each goal, and explains a failure. Positions are on the floor (x, z), in meters.

/**
 * A story's layout is written as a 1:4 model (a person is 1.75 m × this), in the model's meters: its timing and checks work
 * in those. It's shown life-size with toLife.
 */
export const STORY_SCALE = 0.25
/** Where the student builds (m): every story leaves it clear, so no one walks through the build. */
export const BUILD_AREA = { x0: -0.24, x1: 0.6, z0: -0.24, z1: 0.6 } // on the stud grid: 21 × 21 studs, its middle where it always was

/** How much bigger life-size is than the model. */
export const LIFE = 1 / STORY_SCALE
/** The middle of the build's mat: the life-size scene grows out from here. And up to what height a build reaches (m). */
const MID = { x: 0.18, z: 0.18 }, REACH = 0.06 // the mat's middle
/**
 * A model point, life-size. Across the floor everything is LIFE times further from the build's middle. Up, the first REACH
 * stays real (a laser at the build's height must still hit it) and the rest is LIFE times taller. The build itself is real
 * size (it's what the student made), so its mat now sits in a clear space of floor.
 */
export function toLife<T extends { x: number; y: number; z: number }>(p: T): T {
  return { ...p, x: MID.x + (p.x - MID.x) * LIFE, y: p.y < REACH ? p.y : REACH + (p.y - REACH) * LIFE, z: MID.z + (p.z - MID.z) * LIFE }
}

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

export type Kind = 'robber' | 'cat' | 'visitor' | 'car' | 'boat'
export interface Character { name: string; kind: Kind; height: number; walk: Walk }
/** How wide a character is, as an upright cylinder's radius (m, model size): for blocking light. */
export const bodyRadius = (kind: Kind) => (kind === 'cat' ? 0.03 : kind === 'car' || kind === 'boat' ? 0.2 : 0.045)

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
  /** How far each Stepper Motor has turned since Play (degrees, counting whole turns), in the order they were added. */
  steppers?: number[]
  /** How far each Linear Actuator is out now (0 in, 1 all the way out), in the order they were added. */
  actuators?: number[]
  /** How far each Solenoid is out now (0 in, 1 out). */
  solenoids?: number[]
  /** How far each Spring's top is pressed in now (0 at rest, 1 all the way). */
  springs?: number[]
  /** Whether a Fan, or a Water Pump, is running now (its Relay on). */
  fan?: boolean
  pump?: boolean
  /** How high each Cargo Box's bottom is now (m), in the order they were added. */
  cargo?: number[]
  /**
   * The story's parcels now, in the order they were dropped, measured on the first Conveyor Belt: along it from its start
   * end (its −z, m), across it from its middle (m), and up from its belt (m). Empty without a belt.
   */
  items?: Item[]
  /** The story's crates now (m): the middle of each one's bottom, and whether a Claw holds it. */
  crates?: Crate[]
  /** How much sun the best Solar Panel catches now (0–1). */
  solar?: number
  /** How many Gear Motors the build has. */
  motors?: number
}
export interface Crate { x: number; y: number; z: number; held: boolean }
export interface Item { color: string; along: number; across: number; up: number }
/** The air and the soil, as the story's sensors read them: °C, and how wet the soil is (0 dry – 1 soaked). */
export interface Climate { temperature: number; moisture: number }
/** What the build has, for the hints. */
export interface Has { motion: boolean; buzzer: boolean; led: boolean; button: boolean; lightSensor: boolean; servo?: boolean; stepper?: boolean; actuator?: boolean; solenoid?: boolean; spring?: boolean; cam?: boolean; temp?: boolean; moisture?: boolean; adc?: boolean; relay?: boolean; fan?: boolean; pump?: boolean; cargo?: number; rack?: boolean; motor?: boolean; motors?: number; conveyor?: boolean; conveyors?: number; colorSensor?: boolean; claw?: boolean; solar?: boolean; buttons?: number; colors?: Set<string> }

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
  /** What the build stands on, life-size (m): a table indoors, a post outdoors. The scene's floor is that far below the build. */
  stand?: { kind: 'table' | 'plinth' | 'post'; height: number }
  /** How open its servo-driven barrier or door is now (0 shut, 1 open), for the life-size scenery to show. */
  opening?(): number
  /**
   * Whether the story presses the build's Push Buttons now: true for every one (a visitor ringing the doorbell), or a number for
   * one, counting from the left from 0 (someone typing a code), or false.
   */
  pressing(t: number): boolean | number
  /**
   * The story's light, if it sets it (otherwise the Light panel's): how bright the room or sky is (what a Light Sensor reads
   * from it, 0–1), the time on its clock (hours, to show), and its lamps and lasers (physics/light.ts).
   */
  light?(t: number): { ambient: number; hour?: number; lamps: Lamp[] }
  /** The story's air and soil now, if it sets them (otherwise the Light panel's), for Temperature and Moisture Sensors. */
  climate?(t: number): Climate
  /** Parcels it drops onto the start of the build's first Conveyor Belt: when (s) and what color. */
  drops?: { t: number; color: string }[]
  /** Loose crates (one-stud boxes) on the floor where it starts (m, the middle of each), and a pad to put them on. */
  crates?: { x: number; z: number; color: string }[]
  pad?: { x: number; z: number; size: number }
  /** Which way the sun is (a direction toward it), for Solar Panels: straight up if not set. */
  sun?: { x: number; y: number; z: number }
  /** A way to solve it: what to build (shown as holograms) and a block program for the build's own parts. */
  solution?(part: PartOf): Solution
  /** Whether the story has cut the power now (a storm): motors and servos get none, battery or not. */
  powerCut?(t: number): boolean
}

/** The id of the build's nth part of a type, counting from the left (0 first), or null if it isn't there yet. */
export type PartOf = (type: string, n?: number) => number | null
/** A block in a solution: its type, its fields, and its inputs (a list for blocks inside it, one block for a value). */
export interface Blk { type: string; fields?: Record<string, string | number>; inputs?: Record<string, Blk[] | Blk>; extraState?: object }
/** build: one short line. blocks: what goes under "when program starts" (null until the build has the parts it uses). */
export interface Solution { build: string; blocks: Blk[] | null; parts: HoloPart[] }
/**
 * A part to show as a hologram, where it should go: its grid box [x, y, z, w, h, d] (steps of 8 mm), turn and which way is up.
 * A gear (type gear8, gear24 or gear40) goes on a shaft end instead: box, rot and up are its motor's or axle's, side its end.
 */
export interface HoloPart { type: string; box: [number, number, number, number, number, number]; rot?: number; up?: string; gpio?: number; side?: 1 | -1 }
/** The start of most builds: a 6×8 Plate with the Servo Pi and a Battery Pack on it. Layouts are laid out from the plate's corner. */
export const BASE_PARTS: HoloPart[] = [
  { type: 'plate6x8', box: [0, 0, 0, 30, 2, 40] }, { type: 'pi', box: [0, 2, 0, 15, 4, 10] }, { type: 'battery', box: [15, 2, 0, 10, 4, 10] },
]
/** A one-pin part (LED, button, sensor…) on the plate, at grid x, z. */
export const onPlate = (type: string, x: number, z: number, rot = 0): HoloPart => ({ type, box: [x, 2, z, 5, 4, 5], rot })

/** Blocks for solutions, by what they say ("turn LED on"). Part ids are the build's own (see PartOf). */
export const B = {
  forever: (...body: Blk[]): Blk => ({ type: 'servo_forever', inputs: { DO: body } }),
  wait: (seconds: number): Blk => ({ type: 'servo_wait', fields: { SECONDS: seconds } }),
  led: (id: number, state: 'on' | 'off'): Blk => ({ type: 'servo_led', fields: { LED: String(id), STATE: state } }),
  buzzer: (id: number, state: 'on' | 'off'): Blk => ({ type: 'servo_buzzer', fields: { BUZZER: String(id), STATE: state } }),
  servo: (id: number, angle: number): Blk => ({ type: 'servo_servo_angle', fields: { SERVO: String(id) }, inputs: { ANGLE: { type: 'math_number', fields: { NUM: angle } } } }),
  untilPressed: (id: number): Blk => ({ type: 'servo_button_wait', fields: { BUTTON: String(id), WHEN: 'press' } }),
  untilMotion: (id: number): Blk => ({ type: 'servo_motion_wait', fields: { SENSOR: String(id), WHEN: 'motion' } }),
  untilLight: (id: number, when: 'light' | 'dark'): Blk => ({ type: 'servo_light_wait', fields: { SENSOR: String(id), WHEN: when } }),
  relay: (id: number, state: 'on' | 'off'): Blk => ({ type: 'servo_relay', fields: { RELAY: String(id), STATE: state } }),
  slide: (id: number, state: 'out' | 'in'): Blk => ({ type: 'servo_slide', fields: { PART: String(id), STATE: state } }),
  step: (id: number, steps: number): Blk => ({ type: 'servo_step', fields: { STEPPER: String(id) }, inputs: { STEPS: { type: 'math_number', fields: { NUM: steps } } } }),
  claw: (id: number, state: 'open' | 'close'): Blk => ({ type: 'servo_claw', fields: { CLAW: String(id), STATE: state } }),
  /** A motor, or 'all' of them. */
  motor: (id: number | 'all', dir: 'forward' | 'backward', speed = 100): Blk => ({ type: 'servo_motor_run', fields: { MOTOR: String(id), DIR: dir, SPEED: speed } }),
  stop: (id: number | 'all'): Blk => ({ type: 'servo_motor_stop', fields: { MOTOR: String(id) } }),
  num: (n: number): Blk => ({ type: 'math_number', fields: { NUM: n } }),
  temperature: (id: number): Blk => ({ type: 'servo_temperature', fields: { SENSOR: String(id) } }),
  dial: (id: number): Blk => ({ type: 'servo_dial', fields: { DIAL: String(id) } }),
  hour: (): Blk => ({ type: 'servo_hour' }),
  /** a > b ('GT'), a < b ('LT'), a ≥ b ('GTE'). */
  compare: (op: 'GT' | 'LT' | 'GTE' | 'LTE', a: Blk, b: Blk): Blk => ({ type: 'logic_compare', fields: { OP: op }, inputs: { A: a, B: b } }),
  ifElse: (test: Blk, then: Blk[], otherwise?: Blk[]): Blk => ({ type: 'controls_if', ...(otherwise ? { extraState: { hasElse: true } } : {}), inputs: { IF0: test, DO0: then, ...(otherwise ? { ELSE: otherwise } : {}) } }),
  /** Waits (checking 5 times a second) until the test is true. */
  until: (test: Blk): Blk => ({ type: 'controls_whileUntil', fields: { MODE: 'UNTIL' }, inputs: { BOOL: test, DO: [{ type: 'servo_wait', fields: { SECONDS: 0.2 } }] } }),
}
/** The parts a solution's blocks need, by type, or null if any is missing: blocks must point at real parts. */
export function needs(part: PartOf, ...wanted: [string, number?][]): number[] | null {
  const ids = wanted.map(([type, n]) => part(type, n ?? 0))
  return ids.every((id) => id !== null) ? (ids as number[]) : null
}

/** What a missing part needs, for setup notes. */
export const ADD = {
  motion: 'Add a Motion Sensor.',
  buzzer: 'Add a Buzzer.',
  led: 'Add an LED.',
  button: 'Add a Push Button.',
  lightSensor: 'Add a Light Sensor.',
  servo: 'Add a Servo Motor.',
  temp: 'Add a Temperature Sensor.',
  moisture: 'Add a Moisture Sensor (and the MCP3008 Chip it reads through).',
  adc: 'Add the MCP3008 Chip: the Moisture Sensor reads through it.',
  relay: 'Add a Relay: a GPIO pin can’t power it on its own.',
  fan: 'Add a Fan.',
  pump: 'Add a Water Pump.',
  rack: 'Add a Rack standing up, with a gear on its teeth.',
  motor: 'Add a Gear Motor (and a Motor Driver) to turn the gear.',
  cargo: 'Put two Cargo Boxes on the lift.',
  conveyor: 'Add a Conveyor Belt, turned by a motor.',
  claw: 'Add a Claw (Motion parts), wired to a pin.',
  solar: 'Add a Solar Panel (Electronics).',
  colorSensor: 'Add a Color Sensor looking down at the belt.',
  spring: 'Add a Spring (Parts › Advanced motion).',
  cam: 'Put a Cam (Advanced motion) on a Gear Motor’s shaft, its edge on the Spring’s top.',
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

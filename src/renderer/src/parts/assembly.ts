// Build-mode data. Parts sit on an integer grid of 8 mm steps in all three directions (a stud is 5 steps, a plate
// layer 2), so snapping and overlap checks are exact, with no floating-point fuzz, and a part tipped onto its side
// still lands on the grid. No Three.js or Rapier here, so this file can be unit tested on its own.
import { AXES, orientation, worldAxis, type Axis, type Dir } from './orientation.ts'

export type PartType =
  | 'plate2x4' | 'plate' | 'plate2x8' | 'plate6x8' // 'plate' is the 4×6 one (the first plate Servo had)
  | 'brick1x2' | 'brick1x4' | 'brick2x2' | 'brick2x4'
  | 'bar1x4' | 'bar1x8' | 'bar1x12' | 'bar1x16' | 'panel' | 'standoff' | 'weight'
  | 'rod4' | 'rod8' | 'rod12' | 'collar'
  | 'bracket' | 'bracket2' | 'hinge' | 'turntable' | 'rack8' | 'rack12' | 'conveyor'
  | 'motor' | 'axle' | 'pi' | 'caster' | 'servo' | 'servo360' | 'stepper' | 'actuator' | 'solenoid' | 'spring' | 'encoder' | 'claw'
  | 'driver' | 'battery' | 'battery2s' | 'solar' // 'battery' is the 4 × AA pack
  | 'led' | 'ledYellow' | 'ledGreen' // 'led' is the red one
  | 'button' | 'buzzer' | 'motion' | 'lightSensor' | 'line' | 'limit' | 'rgb' | 'adc' | 'knob' | 'joystick' | 'oled' | 'temp' | 'moisture' | 'relay' | 'fan' | 'pump'
  | 'distance' | 'color'
  | 'cargo' // the box a Delivery Bot carries (or pushes) to B

/** Plates, bricks, bars and rods: the frame a build is made of (everything else is a mechanism or electronics). */
export const isStructure = (type: PartType) => /^(plate|brick|bar|rod|bracket|rack|panel|standoff|weight)/.test(type)
export const isRack = (type: PartType) => type.startsWith('rack')
/** Rods: thin metal rods that go through the holes of bars, joining them, and spin wheels or gears on their ends like an axle. */
export const isRod = (type: PartType) => type.startsWith('rod')
/** Parts with a shaft that takes a wheel or gear on each end: motors, axles and rods. */
export const isShaft = (type: PartType) => type === 'motor' || type === 'axle' || isRod(type) || type === 'collar' || type === 'conveyor' // a Conveyor Belt's head roller is a shaft (see shaftBox)
export const isBattery = (type: PartType) => type.startsWith('battery')
export const isLed = (type: PartType) => type.startsWith('led')
/** Parts on one GPIO pin (and ground): LEDs, Push Buttons, Buzzers, Motion, Light and Line Sensors, and Servo Motors. */
export const onOnePin = (type: PartType) => isLed(type) || type === 'button' || type === 'buzzer' || type === 'motion' || type === 'lightSensor' || type === 'line' || type === 'limit' || hasHorn(type) || type === 'encoder' || type === 'claw' || type === 'temp' || type === 'relay'
/** Plates and bricks can be recolored (so can wheels' hubs); bars stay bare metal and other parts keep their real look. */
export const canRecolor = (type: PartType) => /^(plate|brick)/.test(type)

/** Grid steps in a stud (40 mm) and in a plate layer (16 mm): one step is 8 mm. */
export const STUD_U = 5, LAYER_U = 2
/** An axis-aligned block: min corner (x, y, z) and size (w, h, d), in whole grid steps. */
export interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
/** A box plus which way the part in it faces (see orientation.ts). */
export type Placed = Box & { rot?: number; up?: Dir }
/** GPIO pins a motor is driven by: like gpiozero's Motor(forward=17, backward=18). */
export interface MotorPins { forward: number; backward: number }
/** A motor's two wires: red goes to its forward pin, black to its backward pin. */
export type WireEnd = keyof MotorPins
/**
 * Each motor wire has two ends: one plugs into the motor, one into a Servo Pi pin.
 * pins: the pin each wire's Pi end is plugged into (or was last plugged into, if it's out now).
 * loose: wires whose Pi end is pulled out (they hang from the motor).
 * detached: wires whose motor end is pulled out (they hang from the Pi).
 * A motor runs only with both wires plugged in at both ends.
 */
export interface Part extends Box {
  id: number; type: PartType; pins?: MotorPins
  /** Quarter turns around its top (0–3): around the vertical, unless it's tipped onto its side (up). */
  rot?: number
  /** Where its top (studs, or the mount it sits on) points, if not up: a part tipped onto its side, e.g. a wall plate. */
  up?: Dir
  loose?: Partial<Record<WireEnd, boolean>>; detached?: Partial<Record<WireEnd, boolean>>
  /** Batteries: how full it starts (0–1, default full), and its on/off switch (default on). */
  charge?: number; off?: boolean
  /** Plates and bricks: a color the student picked (0xRRGGBB), instead of the part's usual color. */
  color?: number
  /** Motor Drivers: which pin pairs its signal wires use (0 = the first two pairs, … 3), kept while other drivers come and go. */
  slot?: number
  /** LEDs, Push Buttons and Buzzers: the GPIO pin its wire is plugged into, like gpiozero's LED(4). Its other wire goes to a ground pin. */
  gpio?: number
  /** Distance Sensors: the GPIO pins its trigger and echo wires are plugged into, like gpiozero's DistanceSensor(echo=8, trigger=7). */
  trigger?: number; echo?: number
  /** RGB LEDs: the GPIO pins of its red, green and blue legs, like gpiozero's RGBLED(red=9, green=10, blue=11). Its long leg goes to ground. */
  red?: number; green?: number; blue?: number
  /** Knobs and Joysticks: the MCP3008 channel (0–7) its wire goes to. A Joystick takes two: x on this one, y on the next. */
  channel?: number
  /** Fans and Water Pumps: the Relay that switches their power (its id). A GPIO pin can't power them on its own. */
  relay?: number
}
/** Parts that run from the battery through a Relay. */
export const onRelay = (type: PartType) => type === 'fan' || type === 'pump'
/** The SPI pins the MCP3008 chip uses (CE0, MISO, MOSI, SCLK): with a chip, nothing else gets them. */
export const SPI_PINS = [8, 9, 10, 11]
/** How many MCP3008 channels a part takes. */
export const channelsOf = (type: PartType) => (type === 'knob' || type === 'moisture' ? 1 : type === 'joystick' ? 2 : 0)

/** One of a Motor Driver's two channels: each runs one motor from two GPIO pins (IN1, IN2) out of two terminals (OUT1, OUT2). */
export type Channel = 'A' | 'B'
/** Where a GPIO's motor wire goes when a Motor Driver uses that pin: out 1 is the forward wire's terminal, out 2 the backward. */
export interface DriverTerminal { driver: Part; channel: Channel; out: 1 | 2 }

/** Pin pairs handed to new motors in order, as on many real Pi motor boards. */
export const MOTOR_PIN_PAIRS: MotorPins[] = [[17, 18], [22, 23], [24, 25], [5, 6], [12, 13], [19, 26], [20, 21], [16, 27]]
  .map(([forward, backward]) => ({ forward, backward }))
/** Pins handed to new LEDs and sensors in order: ones the motor pairs and the screen's I2C pins (2, 3) don't use. */
export const LED_PINS = [4, 14, 15, 7, 8, 9, 10, 11]
/**
 * fixed: rigid snap. concentric: a wheel or gear on a shaft. revolute: a part on a Servo Motor's horn (the arm on its top):
 * it turns with the horn, around the servo's shaft.
 */
/** slide: a Rack resting on what it was put on (it slides over it; what's built on the rack later is fixed and rides along). */
export interface Mate { kind: 'fixed' | 'concentric' | 'revolute' | 'slide'; a: number; b: number }
/** Mates that hold a part to the build (everything but a wheel's). */
const holds = (m: Mate) => m.kind === 'fixed' || m.kind === 'revolute' || m.kind === 'slide'
/** Gear sizes, by number of teeth: small, medium and large. */
export type Teeth = 8 | 24 | 40
export const GEAR_TEETH: Teeth[] = [8, 24, 40]
/**
 * A wheel, or a gear (teeth set), on one end of a motor's or axle's shaft. side is +1 or -1 along the shaft axis.
 * color: a wheel's hub color or a gear's color, if recolored (a wheel's tire stays black).
 */
/** A wheel or (with teeth) a gear on a shaft end. big: the Large Wheel. tread: a Tank Tread (see TREAD_U). */
export interface Wheel { id: number; motorId: number; side: 1 | -1; teeth?: Teeth; big?: true; tread?: true; color?: number; roller?: Roller; kind?: GearKind }
/**
 * What sits in a shaft end's gear slot (teeth set), if not a gear. A Pulley (its teeth give its size, like a gear's) is belted to
 * the nearest pulley in line with it: same speed ratio as gears, but the same way round. A Worm Gear (teeth 8, not used) turns a
 * gear on a shaft across it: one tooth a turn, and nothing can turn it back.
 */
export type GearKind = 'pulley' | 'worm' | 'cam' | 'crank' | 'ujoint'
/** Cams and Cranks spin with their shaft and really touch what's beside them (a Spring's top): they don't pass the turning on. */
export const isCam = (w: { kind?: GearKind }) => w.kind === 'cam' || w.kind === 'crank'
/**
 * A Cam's shape (grid steps): a round base and a lobe, the outline round both, so its edge goes from base out to lobe and back
 * once a turn (quick rise, long rest). A Crank is a round disk off its shaft by offset: smooth in and out. Each lifts what
 * rests on it by 2 steps (16 mm).
 */
export const CAM_U = { base: 2, lobe: 4, crank: 3, offset: 1 }
/** An Omni Wheel (rollers round its rim: it grips only as it rolls, and slides sideways) or a Mecanum Wheel (rollers at 45°: four in an X drive sideways). */
export type Roller = 'omni' | 'mecanum'

/** A box's start and length along axis i (0 = x, 1 = y, 2 = z), and its middle. */
const lo = (b: Box, i: number) => (i === 0 ? b.x : i === 1 ? b.y : b.z)
const len = (b: Box, i: number) => (i === 0 ? b.w : i === 1 ? b.h : b.d)
const mid = (b: Box, i: number) => lo(b, i) + len(b, i) / 2
/** The two axes across axis i. */
const across = (i: number) => [0, 1, 2].filter((k) => k !== i)

/** Angle Brackets: an L, a flat leaf (one layer) with an upright leaf (a stud tall) along its back edge. */
export const isBracket = (type: PartType) => type.startsWith('bracket')
/** Parts whose top turns: a Servo Motor's horn (to an angle), a Turntable's top (freely, around its up) and a Hinge's leaf (freely, around its pin). */
/** A Servo Motor, Continuous Servo, Stepper Motor, Linear Actuator or Solenoid: on one pin, it moves the top of the part (its horn). */
export const hasHorn = (type: PartType) => type === 'servo' || type === 'servo360' || type === 'stepper' || type === 'actuator' || type === 'solenoid'
/** A Linear Actuator, Solenoid or Spring: its top slides straight along its up instead of turning. A Spring's top is pushed out by its spring, not a pin. */
export const isSlider = (type: PartType) => type === 'actuator' || type === 'solenoid' || type === 'spring'
export const isPivot = (type: PartType) => hasHorn(type) || type === 'spring' || type === 'turntable' || type === 'hinge'
/**
 * The solid blocks a part is made of, in the world (grid steps): its box, except a bracket, which is two blocks (its leaves),
 * leaving the corner inside the L free for other parts.
 */
export function cellsOf(p: Placed & { type: PartType }): Box[] {
  if (!isBracket(p.type)) return [p]
  const [W, H, D] = ownSize(p)
  return [localBox(p, [0, W, 0, 2, 0, D]), localBox(p, [0, W, 2, H, 0, 2])] // the flat leaf, and the upright one at its back
}
/** The part's own width, height and depth (grid steps), before it was turned. */
function ownSize(p: Placed): number[] {
  const m = orientation(p.up, p.rot), size = [p.w, p.h, p.d]
  return [0, 1, 2].map((j) => size[[0, 1, 2].find((r) => m[3 * r + j] !== 0)!])
}
/** A block given in the part's own frame ([x0, x1, y0, y1, z0, z1] from its corner, as built), in the world. */
function localBox(p: Placed, [x0, x1, y0, y1, z0, z1]: number[]): Box {
  const m = orientation(p.up, p.rot), size = [p.w, p.h, p.d], local = ownSize(p)
  // Turn each corner about the part's middle, then put it in the world.
  const corner = (lx: number, ly: number, lz: number) => [0, 1, 2].map((r) => m[3 * r] * (lx - local[0] / 2) + m[3 * r + 1] * (ly - local[1] / 2) + m[3 * r + 2] * (lz - local[2] / 2) + lo(p, r) + size[r] / 2)
  const a = corner(x0, y0, z0), b = corner(x1, y1, z1)
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), z: Math.min(a[2], b[2]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), d: Math.abs(b[2] - a[2]) }
}
/**
 * Where a part's shaft runs, as a box (for couplers, gears and wheels): the part itself, or a Conveyor Belt's drive roller,
 * at its head (its +z end, where things come off), so a motor beside it there leaves both sides clear.
 */
export function shaftBox<T extends Placed & { type?: PartType }>(p: T): Placed {
  if (p.type !== 'conveyor') return p
  const [W, H, D] = ownSize(p)
  return { ...localBox(p, [0, W, 0, H, D - H, D]), rot: p.rot, up: p.up }
}

/** A gear's pitch radius in grid steps. 16 teeth per stud of radius, so an 8- and a 24-tooth gear mesh 2 studs apart. */
export const gearRadius = (teeth: Teeth) => (teeth * STUD_U) / 16
/** A wheel's or gear's disk on its shaft end: along the shaft (axis a) from a0 to a1, centered at (u, v) across it, outer radius r. */
interface Disk { a: number; a0: number; a1: number; u: number; v: number; r: number }
/** Gear thickness, the gap to its motor or axle, and how far the teeth reach past the pitch circle, in grid steps (8 mm). */
export const GEAR_U = { width: 1, gap: 0.25, tooth: 0.3 }
/** A Worm Gear's length along its shaft and its radius (where it meets a gear's teeth), in grid steps. */
export const WORM_U = { length: 4, radius: 1.5 }
/** A Universal Joint's radius (grid steps): a shaft across it meets it this far from its middle, its end against the joint. */
export const UJOINT_U = { radius: 1 }
/** Wheel size in grid steps (45 mm radius, 70 mm for the Large Wheel, 25 mm wide, 3 mm from its motor); catalog.ts turns it into meters. */
export const WHEEL_U = { radius: 45 / 8, bigRadius: 70 / 8, width: 25 / 8, gap: 3 / 8 }
/**
 * A shaft end takes one gear and one wheel. The gear sits next to the motor or axle (so it meshes where it always did) and
 * the wheel goes outside it, this much further out (grid steps): like a real kit wheel with a gear on its hub.
 */
export const STACK_U = GEAR_U.gap + GEAR_U.width
/**
 * A Tank Tread: a rubber loop round three wheel-sized rollers in a row along its motor (or axle), this far apart (grid
 * steps), the middle one on the shaft. Physics drives all three rollers: real track links shake apart.
 */
export const TREAD_U = { spread: 60 / 8 }
/** What goes on a shaft end: a gear (teeth), a Large Wheel (big), a Tank Tread (tread), or else a wheel. */
export interface Fit { teeth?: Teeth; big?: boolean; tread?: boolean; kind?: GearKind }
/** Which way a Tank Tread runs: along its motor's or axle's length (its own z), across the shaft. */
export const treadAxis = (p: Placed): Axis => worldAxis(orientation(p.up, p.rot), 2)
function shaftDisk(part: Placed & { type?: PartType }, side: 1 | -1, fit: Fit, outset = 0, shift = 0): Disk {
  const shaft = shaftBox(part)
  const a = AXES.indexOf(shaftAxis(shaft)), [i, k] = across(a)
  const [width, gap, r] = fit.kind === 'worm' ? [WORM_U.length, GEAR_U.gap, WORM_U.radius + GEAR_U.tooth] : fit.kind === 'ujoint' ? [GEAR_U.width, GEAR_U.gap, UJOINT_U.radius]
    : fit.kind === 'cam' ? [GEAR_U.width, GEAR_U.gap, CAM_U.lobe] : fit.kind === 'crank' ? [GEAR_U.width, GEAR_U.gap, CAM_U.crank + CAM_U.offset]
    : fit.teeth ? [GEAR_U.width, GEAR_U.gap, gearRadius(fit.teeth) + GEAR_U.tooth]
    : [WHEEL_U.width, WHEEL_U.gap, fit.big ? WHEEL_U.bigRadius : WHEEL_U.radius]
  const near = (side > 0 ? lo(shaft, a) + len(shaft, a) : lo(shaft, a)) + side * (gap + outset), far = near + side * width
  const t = AXES.indexOf(treadAxis(part)) // a tread's front and back rollers sit shift along its length
  return { a, a0: Math.min(near, far), a1: Math.max(near, far), u: mid(shaft, i) + (t === i ? shift : 0), v: mid(shaft, k) + (t === k ? shift : 0), r }
}
/** Does the wheel or gear cut into this box? (A circle against a rectangle, across the shaft, where the two overlap along it.) */
function diskHits(d: Disk, b: Box): boolean {
  if (!(lo(b, d.a) < d.a1 - 1e-9 && d.a0 < lo(b, d.a) + len(b, d.a) - 1e-9)) return false
  const [i, k] = across(d.a)
  const du = d.u - Math.max(lo(b, i), Math.min(d.u, lo(b, i) + len(b, i))), dv = d.v - Math.max(lo(b, k), Math.min(d.v, lo(b, k) + len(b, k)))
  return du * du + dv * dv < d.r * d.r - 1e-9
}

/** How the turning passes from a motor to a shaft: the shaft's speed = ratio × the motor's (negative: the other way). */
/** locked: a Worm Gear is on the way, so the shaft can't be turned back (it holds with the power off). */
export interface Drive { motor: Part; ratio: number; locked?: boolean }
/** "Wheel" or "Gear 24T". */
export const wheelName = (w: Wheel) => (w.kind === 'worm' ? 'Worm Gear' : w.kind === 'ujoint' ? 'Universal Joint' : w.kind === 'cam' ? 'Cam' : w.kind === 'crank' ? 'Crank' : w.kind === 'pulley' ? `Pulley ${PULLEY_NAME[w.teeth!]}` : w.teeth ? `Gear ${w.teeth}T` : w.big ? 'Large Wheel' : w.tread ? 'Tank Tread' : w.roller === 'omni' ? 'Omni Wheel' : w.roller === 'mecanum' ? 'Mecanum Wheel' : 'Wheel')
/** A pulley's size, by the teeth of the gear it matches. */
export const PULLEY_NAME: Record<Teeth, string> = { 8: 'Small', 24: 'Medium', 40: 'Large' }
/** A gear ratio in plain words: "3× slower, 3× stronger · turns the other way". */
export function ratioWords(ratio: number): string {
  const r = Math.abs(ratio), n = (v: number) => `${Math.round(v * 10) / 10}×`
  const speed = Math.abs(r - 1) < 1e-9 ? 'same speed' : r < 1 ? `${n(1 / r)} slower, ${n(1 / r)} stronger` : `${n(r)} faster, ${n(r)} weaker`
  return ratio < 0 ? `${speed} · turns the other way` : speed
}

/** A motor's (or axle's) shaft runs along its own x (its short side), so turning or tipping the motor turns the shaft too. */
export const shaftAxis = (p: Placed): Axis => worldAxis(orientation(p.up, p.rot), 0)

/**
 * Does this box sit against the Servo Motor's horn, the face its top points to (up)? Its output shaft comes out of the
 * middle of that face, so a part there turns with the horn.
 */
export function onHorn(servo: Placed, box: Box): boolean {
  const up = servo.up ?? 'y+', i = AXES.indexOf(up[0] as Axis)
  const face = up[1] === '+' ? lo(servo, i) + len(servo, i) === lo(box, i) : lo(box, i) + len(box, i) === lo(servo, i)
  return face && across(i).every((k) => spansOn(servo, box, k))
}

const spans = (a0: number, aLen: number, b0: number, bLen: number) => a0 < b0 + bLen && b0 < a0 + aLen
const spansOn = (a: Box, b: Box, i: number) => spans(lo(a, i), len(a, i), lo(b, i), len(b, i))
const footprintsOverlap = (a: Box, b: Box) => spansOn(a, b, 0) && spansOn(a, b, 2)
const overlaps = (a: Box, b: Box) => footprintsOverlap(a, b) && spansOn(a, b, 1)
/** Do the two boxes touch face to face (not just at an edge or corner) along axis i? */
const touchOn = (a: Box, b: Box, i: number) =>
  (lo(a, i) + len(a, i) === lo(b, i) || lo(b, i) + len(b, i) === lo(a, i)) && across(i).every((k) => spansOn(a, b, k))
/** A connector pin between two touching parts: its middle on the face they share (grid steps), and the axis it crosses along. */
export interface Pin { x: number; y: number; z: number; axis: Axis }
/**
 * The pins joining two touching parts: one per stud of the face they share (at least one, on a strip thinner than a stud,
 * like the edge of a plate standing up). None if they don't touch face to face.
 */
export function pinsBetween(a: Box, b: Box): Pin[] {
  const i = [0, 1, 2].find((k) => touchOn(a, b, k))
  if (i === undefined) return []
  const at = lo(a, i) + len(a, i) === lo(b, i) ? lo(b, i) : lo(a, i) // the shared face
  const rows = across(i).map((k) => {
    const start = Math.max(lo(a, k), lo(b, k)), size = Math.min(lo(a, k) + len(a, k), lo(b, k) + len(b, k)) - start
    const n = Math.max(1, Math.floor(size / STUD_U))
    return Array.from({ length: n }, (_, j) => start + size / 2 + (j - (n - 1) / 2) * STUD_U)
  })
  return rows[0].flatMap((u) => rows[1].map((v) => {
    const p = [0, 0, 0]
    p[i] = at; p[across(i)[0]] = u; p[across(i)[1]] = v
    return { x: p[0], y: p[1], z: p[2], axis: AXES[i] }
  }))
}

/** Pins between two parts, leaf by leaf for brackets. */
export const pinsOf = (a: Box & Partial<Part>, b: Box & Partial<Part>) =>
  cellsBox(a).flatMap((x) => cellsBox(b).flatMap((y) => pinsBetween(x, y)))
const cellsBox = (p: Box & Partial<Part>) => (p.type ? cellsOf(p as Part) : [p])

/**
 * Where a part has holes a rod fits: boxes of hole rows, each with the axis its holes run along. A bar has a hole through
 * every stud of its face, running the way its top points. A bracket's flat leaf has a row along its front stud (the back
 * one is under the upright leaf), and its upright leaf a row along its top stud, through it front to back.
 */
export function holesOf(p: Part): { box: Box; axis: number }[] {
  const along = (j: 0 | 1 | 2) => AXES.indexOf(worldAxis(orientation(p.up, p.rot), j))
  if (p.type.startsWith('bar') || p.type === 'panel') return [{ box: p, axis: along(1) }]
  if (!isBracket(p.type)) return []
  const [W, H, D] = ownSize(p)
  return [{ box: localBox(p, [0, W, 0, 2, D - STUD_U, D]), axis: along(1) }, { box: localBox(p, [0, W, H - STUD_U, H, 0, 2]), axis: along(2) }]
}
/** The row of holes (see holesOf) with a hole whose middle is (u, v), across axis a; null if none. */
export function holeAt(part: Part, a: number, u: number, v: number): Box | null {
  const [i, k] = across(a)
  const onHole = (b: Box, c: number, n: number) => c > lo(b, n) && c < lo(b, n) + len(b, n) && (c - lo(b, n) - STUD_U / 2) % STUD_U === 0
  return holesOf(part).find((h) => h.axis === a && onHole(h.box, u, i) && onHole(h.box, v, k))?.box ?? null
}
/** The axis a rod's box runs along: its long side. */
const rodAxis = (b: Box) => [0, 1, 2].reduce((best, i) => (len(b, i) > len(b, best) ? i : best), 0)

/** Two shafts (motor, axle or rod) on one line with their boxes touching end to end: one spins the other. */
/**
 * How far off two shafts may be and still couple or mesh: half a step (4 mm, about a real gear's slack). Rods sit in the
 * middle of bar holes, half a step off the grid motor shafts sit on, so without it a motor could never turn a rod.
 */
const SLACK = 0.5 + 1e-6

/** A box's axis: its shortest side for an Axle Collar (a ring 1 step long, 2 across), its longest for a rod. */
const shortest = (b: Box) => [0, 1, 2].reduce((best, i) => (len(b, i) < len(b, best) ? i : best), 0)
/**
 * Is this Axle Collar clamped on this rod? On the same line (give or take SLACK), and within the rod's length. It spins with
 * the rod, and its two faces are shaft ends: a gear or wheel goes against it anywhere along the rod.
 */
export function collarOn(collar: Box & { type?: PartType }, rod: Box & { type?: PartType }): boolean {
  if (collar.type !== 'collar' || !rod.type || !isRod(rod.type)) return false
  const a = shortest(collar)
  return rodAxis(rod) === a && across(a).every((k) => Math.abs(mid(collar, k) - mid(rod, k)) <= SLACK)
    && lo(collar, a) >= lo(rod, a) && lo(collar, a) + len(collar, a) <= lo(rod, a) + len(rod, a)
}

function shaftsMeet(pa: Part, pb: Part): boolean {
  const a = shaftBox(pa), b = shaftBox(pb), axis = shaftAxis(a), i = AXES.indexOf(axis)
  return shaftAxis(b) === axis && across(i).every((k) => Math.abs(mid(a, k) - mid(b, k)) <= SLACK) && touchOn(a, b, i)
}

/** Everything in a build, as plain data: for undo (and later, save files). */
/** raised: how far the build was lifted (the Lift button), in grid steps; its base at that height counts as ground. */
export interface AssemblyState { parts: Part[]; mates: Mate[]; wheels: Wheel[]; nextId: number; raised?: number }

/** Copied parts, with positions relative to the copy's lowest corner, plus the wheels on copied motors. */
export interface Clip { parts: { type: PartType; box: Box; rot?: number; up?: Dir; color?: number }[]; wheels: { part: number; side: 1 | -1; teeth?: Teeth; big?: true; tread?: true; color?: number; roller?: Roller; kind?: GearKind }[] }

export class Assembly {
  parts: Part[] = []
  mates: Mate[] = []
  wheels: Wheel[] = []
  private nextId = 1
  /** How far the build was lifted (grid steps): parts at this height stand on the ground, like parts on the floor. */
  private raised = 0

  snapshot(): AssemblyState {
    return structuredClone({ parts: this.parts, mates: this.mates, wheels: this.wheels, nextId: this.nextId, raised: this.raised })
  }
  load(state: AssemblyState): void {
    const s = structuredClone(state)
    this.parts = s.parts; this.mates = s.mates; this.wheels = s.wheels; this.nextId = s.nextId; this.raised = s.raised ?? 0
  }

  /** Copies parts by id. Wheels come along with their motor or axle. Returns null if no parts were picked. */
  copy(ids: Iterable<number>): Clip | null {
    const want = new Set(ids)
    const parts = this.parts.filter((p) => want.has(p.id)).sort((a, b) => a.y - b.y) // bottom first, so pasted parts land on pasted parts
    if (!parts.length) return null
    const min = { x: Math.min(...parts.map((p) => p.x)), y: Math.min(...parts.map((p) => p.y)), z: Math.min(...parts.map((p) => p.z)) }
    return {
      parts: parts.map((p) => ({ type: p.type, rot: p.rot, up: p.up, color: p.color, box: { x: p.x - min.x, y: p.y - min.y, z: p.z - min.z, w: p.w, h: p.h, d: p.d } })),
      wheels: this.wheels.filter((w) => parts.some((p) => p.id === w.motorId)).map((w) => ({ part: parts.findIndex((p) => p.id === w.motorId), side: w.side, teeth: w.teeth, big: w.big, tread: w.tread, color: w.color, roller: w.roller, kind: w.kind })),
    }
  }

  /** Would the copy fit with its lowest corner here: every part resting on something, none inside another part? */
  canPaste(clip: Clip, x: number, y: number, z: number): boolean {
    const trial = new Assembly()
    trial.load(this.snapshot())
    return trial.paste(clip, x, y, z) !== null
  }

  /** Pastes the copy with its lowest corner at x, y, z. Returns the new parts' and wheels' ids, or null (and changes nothing) if it doesn't fit. */
  paste(clip: Clip, x: number, y: number, z: number): number[] | null {
    const before = this.snapshot()
    const placed: Part[] = []
    for (const c of clip.parts) {
      const part = this.place(c.type, { ...c.box, x: c.box.x + x, y: c.box.y + y, z: c.box.z + z }, c.rot, c.up)
      if (!part) { this.load(before); return null }
      if (c.color !== undefined) part.color = c.color
      placed.push(part)
    }
    const wheels: number[] = []
    for (const w of clip.wheels) {
      const wheel = this.attachWheel(placed[w.part].id, w.side, w.teeth, w.big, w.tread, w.kind)
      if (!wheel) { this.load(before); return null } // its wheel or gear would cut into a part here
      if (w.color !== undefined) wheel.color = w.color
      if (w.roller) wheel.roller = w.roller
      wheels.push(wheel.id)
    }
    return [...placed.map((p) => p.id), ...wheels]
  }

  /**
   * Parent in the build tree, or null for a top-level part. The Servo Pi is the brain, so it's always on top; its battery,
   * its Motor Drivers and the motors wired to it sit under it (a motor on a driver sits under that driver); a wheel sits
   * under its motor or axle; anything else sits under the part it's mounted on.
   */
  parentOf(id: number): number | null {
    const wheel = this.wheels.find((w) => w.id === id)
    if (wheel) return wheel.motorId
    const part = this.parts.find((p) => p.id === id)
    if (!part || part.type === 'pi') return null
    const pi = this.parts.find((p) => p.type === 'pi')
    if (pi && (part.type === 'driver' || this.battery() === part)) return pi.id
    const ends = (['forward', 'backward'] as const).filter((e) => part.type === 'motor' && this.piEndIn(part, e))
    const driver = ends.map((e) => this.terminalFor(part.pins![e])?.driver).find((d) => d)
    if (driver) return driver.id
    if (pi && ends.length) return pi.id
    if (part.type === 'axle' || isRod(part.type)) { const motor = this.driverOf(part.id); if (motor) return motor.id } // a driven axle hangs off its motor
    // The part it was mounted onto: mates point from the newer part to the older, so this never loops.
    return this.mates.find((m) => holds(m) && m.a === part.id)?.b ?? null
  }

  /** The motor that turns this axle (straight, or through gears), or null if it spins freely. */
  driverOf(axleId: number): Part | null { return this.parts.some((p) => p.id === axleId && (p.type === 'axle' || isRod(p.type))) ? this.driveOf(axleId)?.motor ?? null : null }

  /**
   * How a motor turns this motor's or axle's shaft, or null if no motor does. A motor turns its own shaft (ratio 1). It also turns
   * an axle whose rod lines up end-to-end with its shaft, like a shaft coupler (ratio 1), and the shaft of a gear meshing with a
   * gear on its shaft: speed × (its teeth ÷ the other's teeth), the other way round. Chains of these pass it on.
   */
  driveOf(shaftId: number): Drive | null {
    const start = this.parts.find((p) => p.id === shaftId && isShaft(p.type))
    if (!start) return null
    // Walk out from this shaft. k: how fast this shaft turns for each turn of the one reached (so the motor's k is the ratio).
    const k = new Map<number, number>([[start.id, 1]]), locked = new Set<number>()
    let frontier = [start]
    const shaftOf = (w: Wheel) => this.parts.find((p) => p.id === w.motorId)!
    while (frontier.length) {
      const next: Part[] = []
      for (const a of frontier) {
        if (a.type === 'motor') return { motor: a, ratio: k.get(a.id)!, ...(locked.has(a.id) ? { locked: true } : {}) }
        const reach = (b: Part, factor: number, worm = false) => {
          if (k.has(b.id)) return
          k.set(b.id, k.get(a.id)! * factor); next.push(b)
          if (worm || locked.has(a.id)) locked.add(b.id)
        }
        for (const b of this.parts) if (isShaft(b.type) && (shaftsMeet(a, b) || collarOn(a, b) || collarOn(b, a))) reach(b, 1)
        for (const u of this.wheels.filter((w) => w.kind === 'ujoint' && this.ujointTurns(w).includes(a))) reach(shaftOf(u), 1) // round a corner, back to the joint's own shaft
        for (const g of this.wheels.filter((w) => w.motorId === a.id && w.teeth)) {
          if (g.kind === 'pulley') { const h = this.beltedTo(g); if (h) reach(shaftOf(h), h.teeth! / g.teeth!) } // a belt: the same way round
          else if (g.kind === 'worm') for (const h of this.wormTurns(g)) reach(shaftOf(h), h.teeth!, true) // one tooth a turn
          else if (g.kind === 'ujoint') for (const p of this.ujointTurns(g)) reach(p, 1) // round the corner, the same speed
          else {
            for (const h of this.meshingWith(g)) reach(shaftOf(h), -h.teeth! / g.teeth!)
            for (const w of this.wheels.filter((w) => w.kind === 'worm' && this.wormTurns(w).includes(g))) reach(shaftOf(w), 1 / g.teeth!, true)
          }
        }
      }
      frontier = next
    }
    return null
  }

  /**
   * Gears this gear's teeth mesh with: on a parallel shaft, facing the same way from the same end plane, with the shafts
   * the two gears' radii apart (in any direction across the shafts), give or take SLACK.
   */
  meshingWith(gear: Wheel): Wheel[] {
    const shaft = this.parts.find((p) => p.id === gear.motorId), teeth = gear.teeth
    if (!teeth || !shaft || gear.kind) return []
    return this.wheels.filter((h) => {
      const other = h.teeth && !h.kind && h.id !== gear.id && h.side === gear.side && this.parts.find((p) => p.id === h.motorId)
      if (!other || other === shaft || shaftAxis(other) !== shaftAxis(shaft)) return false
      const a = AXES.indexOf(shaftAxis(shaft)), [i, k] = across(a), s = shaftBox(shaft), o = shaftBox(other)
      const end = (b: Box) => (gear.side > 0 ? lo(b, a) + len(b, a) : lo(b, a))
      if (end(o) !== end(s)) return false
      return Math.abs(Math.hypot(mid(o, i) - mid(s, i), mid(o, k) - mid(s, k)) - gearRadius(teeth) - gearRadius(h.teeth!)) <= SLACK
    })
  }

  /** A wheel's or gear's disk where it sits now (see shaftDisk). */
  private diskOf(w: Wheel): Disk { return shaftDisk(this.parts.find((p) => p.id === w.motorId)!, w.side, w, this.outset(w.motorId, w.side, w.teeth)) }

  /**
   * Belts: each Pulley is belted to the nearest free pulley in line with it (shafts parallel, the two pulleys in one plane,
   * give or take SLACK), nearest pairs first. A pulley takes one belt.
   */
  belts(): [Wheel, Wheel][] {
    const pulleys = this.wheels.filter((w) => w.kind === 'pulley').map((w) => ({ w, d: this.diskOf(w) }))
    const pairs: { a: Wheel; b: Wheel; gap: number }[] = []
    for (const [i, p] of pulleys.entries()) for (const q of pulleys.slice(i + 1)) {
      if (p.d.a !== q.d.a || p.w.motorId === q.w.motorId || Math.abs(p.d.a0 - q.d.a0) > SLACK) continue
      pairs.push({ a: p.w, b: q.w, gap: Math.hypot(p.d.u - q.d.u, p.d.v - q.d.v) })
    }
    const used = new Set<number>(), out: [Wheel, Wheel][] = []
    for (const { a, b } of pairs.sort((x, y) => x.gap - y.gap)) if (!used.has(a.id) && !used.has(b.id)) { used.add(a.id); used.add(b.id); out.push([a, b]) }
    return out
  }
  /** The pulley this one is belted to, or null. */
  beltedTo(pulley: Wheel): Wheel | null {
    const pair = this.belts().find(([a, b]) => a.id === pulley.id || b.id === pulley.id)
    return pair ? (pair[0].id === pulley.id ? pair[1] : pair[0]) : null
  }

  /**
   * Gears this Worm Gear turns: on a shaft across its own, the gear's teeth on the worm (their centers the worm's and the
   * gear's radii apart, the third way), the worm across the gear's face and the gear's middle along the worm, give or take SLACK.
   */
  /**
   * Shafts this Universal Joint turns: across its own shaft, on a line through its middle (give or take SLACK), with an end
   * against it (that end about the joint's radius from its middle).
   */
  ujointTurns(joint: Wheel): Part[] {
    if (joint.kind !== 'ujoint') return []
    const d = this.diskOf(joint), c = [0, 0, 0]
    c[d.a] = (d.a0 + d.a1) / 2; [c[across(d.a)[0]], c[across(d.a)[1]]] = [d.u, d.v]
    return this.parts.filter((p) => {
      if (p.id === joint.motorId || !isShaft(p.type)) return false
      const b = shaftBox(p), B = AXES.indexOf(shaftAxis(b))
      if (B === d.a || !across(B).every((k) => Math.abs(mid(b, k) - c[k]) <= SLACK)) return false
      const end = Math.min(Math.abs(lo(b, B) - c[B]), Math.abs(lo(b, B) + len(b, B) - c[B]))
      return Math.abs(end - d.r) <= SLACK
    })
  }

  wormTurns(worm: Wheel): Wheel[] {
    if (worm.kind !== 'worm') return []
    const d = this.diskOf(worm), A = d.a
    const centerOf = (x: Disk) => { const c = [0, 0, 0]; c[x.a] = (x.a0 + x.a1) / 2; [c[across(x.a)[0]], c[across(x.a)[1]]] = [x.u, x.v]; return c }
    const cw = centerOf(d)
    return this.wheels.filter((g) => {
      if (!g.teeth || g.kind || g.motorId === worm.motorId) return false
      const e = this.diskOf(g), B = e.a
      if (B === A) return false
      const C = 3 - A - B, cg = centerOf(e)
      return cw[B] >= e.a0 - SLACK && cw[B] <= e.a1 + SLACK && cg[A] >= d.a0 - SLACK && cg[A] <= d.a1 + SLACK
        && Math.abs(Math.abs(cg[C] - cw[C]) - gearRadius(g.teeth) - WORM_U.radius) <= SLACK
    })
  }

  /**
   * The gear driving this Rack: on a shaft across it, over its length and its width, its pitch circle touching the rack's
   * toothed side (give or take SLACK). Null if none does.
   */
  rackGear(rack: Part): Wheel | null {
    const m = orientation(rack.up, rack.rot)
    const L = AXES.indexOf(worldAxis(m, 2)), N = AXES.indexOf(worldAxis(m, 1)), out = m[3 * N + 1] // its length; the way its teeth face
    const face = out > 0 ? lo(rack, N) + len(rack, N) : lo(rack, N)
    return this.wheels.find((w) => {
      const shaft = w.teeth && !w.kind && this.parts.find((p) => p.id === w.motorId)
      if (!shaft) return false
      const d = shaftDisk(shaft, w.side, w, this.outset(w.motorId, w.side, w.teeth))
      if (d.a === L || d.a === N || !(d.a0 < lo(rack, d.a) + len(rack, d.a) && lo(rack, d.a) < d.a1)) return false
      const c = [0, 0, 0]; [c[across(d.a)[0]], c[across(d.a)[1]]] = [d.u, d.v]
      return c[L] > lo(rack, L) && c[L] < lo(rack, L) + len(rack, L) && Math.abs((c[N] - face) * out - gearRadius(w.teeth!)) <= SLACK
    }) ?? null
  }

  /** Racks that can't slide: their gear's shaft is fixed to what they carry (the rack and its driver are one rigid body). */
  jammedRacks(): Part[] {
    const groupOf = new Map(this.groups().flatMap((g, i) => g.map((p) => [p.id, i] as const)))
    return this.parts.filter((p) => { const g = isRack(p.type) && this.rackGear(p); return !!g && groupOf.get(g.motorId) === groupOf.get(p.id) })
  }

  /** Wheels (not gears) a motor turns: on its own shaft, or on shafts it turns through couplers and gears. */
  wheelsTurnedBy(motorId: number): Wheel[] {
    return this.wheels.filter((w) => !w.teeth && this.driveOf(w.motorId)?.motor.id === motorId)
  }

  /** Everything deleting these would remove (see remove), without changing the build. */
  removalOf(ids: Iterable<number>): number[] {
    const trial = new Assembly()
    trial.load(this.snapshot())
    const gone = new Set<number>()
    for (const id of ids) if (!gone.has(id)) trial.remove(id).forEach((g) => gone.add(g))
    return [...gone]
  }

  /**
   * Parts touching this box face to face, on any side: the parts it would snap onto (fixed mates). Parts under it come first,
   * so a part resting on a plate hangs under that plate in the build tree.
   */
  contactsOf(box: Box, cells: Box[] = [box]): Part[] {
    const pairs = (p: Part, test: (a: Box, b: Box) => boolean) => cellsOf(p).some((a) => cells.some((b) => test(a, b)))
    const below = this.parts.filter((p) => pairs(p, (a, b) => a.y + a.h === b.y && footprintsOverlap(a, b)))
    return [...below, ...this.parts.filter((p) => !below.includes(p) && pairs(p, (a, b) => [0, 1, 2].some((i) => touchOn(a, b, i))))]
  }
  /** Whether this box runs into any part's solid blocks (a bracket's corner is free). */
  private hits(box: Box): Part[] { return this.parts.filter((p) => cellsOf(p).some((c) => overlaps(c, box))) }

  /**
   * The bars (and brackets) a rod in this box would go through, or null if it would go through anything else (only their
   * holes take a rod, and only along the hole).
   */
  rodThrough(box: Box): Part[] | null {
    const a = rodAxis(box), [i, k] = across(a)
    const hit = this.hits(box)
    return hit.every((p) => holeAt(p, a, mid(box, i), mid(box, k))) ? hit : null
  }

  /** On the floor or touching a part, and not inside any part or gear. A rod must instead go through at least one bar's hole. */
  canPlace(box: Box, type?: PartType): boolean {
    if (box.y < 0) return false
    if (type && isRod(type)) { if (!this.rodThrough(box)?.length) return false }
    else if (type === 'collar') { const on = this.hits(box); if (on.length !== 1 || !collarOn({ ...box, type }, on[0])) return false } // only round a rod
    else if (this.hits(box).length) return false // shortcut: a new bracket needs its whole box clear, corner too; parts can sit in its corner after
    if (this.wheels.some((w) => !(w.teeth && type && (isRack(type) || (isCam(w) && type === 'spring') || (w.kind === 'ujoint' && isShaft(type)))) && diskHits(shaftDisk(this.parts.find((p) => p.id === w.motorId)!, w.side, w, this.outset(w.motorId, w.side, w.teeth)), box))) return false
    return box.y === 0 || (!!type && (isRod(type) || type === 'collar')) || this.contactsOf(box).length > 0 // a rod is held by its bars, a collar by its rod
  }

  /**
   * The layer a part with this footprint snaps to when aimed at a surface at layer `from`: the lowest height at or above it
   * where the part rests on something (floor or a part's top) without going inside anything. Every part under the footprint
   * counts, not just the one under the cursor, so a plate aimed at the gap between two bricks lands on top of both.
   * Null if nothing fits.
   */
  restingY(box: Box, from = 0): number | null {
    const tops = this.parts.flatMap(cellsOf).filter((c) => footprintsOverlap(c, box)).map((c) => c.y + c.h)
    return [...new Set([0, ...tops])].filter((y) => y >= from).sort((a, b) => a - b).find((y) => this.canPlace({ ...box, y })) ?? null
  }

  /** The same for a whole copy with its lowest corner at x, z: the lowest layer at or above `from` where it can be pasted. */
  pasteY(clip: Clip, x: number, z: number, from = 0): number | null {
    const heights = new Set([from])
    for (const c of clip.parts) {
      const at = { ...c.box, x: c.box.x + x, z: c.box.z + z }
      for (const p of this.parts.flatMap(cellsOf)) if (footprintsOverlap(p, at)) heights.add(p.y + p.h - c.box.y)
    }
    return [...heights].filter((y) => y >= from).sort((a, b) => a - b).find((y) => this.canPaste(clip, x, y, z)) ?? null
  }

  /**
   * Adds the part (box: its size once turned; see orientation.ts worldSize) and a fixed mate to every part it touches.
   * Returns null if it doesn't fit.
   */
  place(type: PartType, box: Box, rot = 0, up?: Dir): Part | null {
    if (!this.canPlace(box, type)) return null
    if (type === 'pi' && this.hasPi()) return null // one brain per build, so the code always knows which board it runs on
    if (type === 'adc' && this.parts.some((p) => p.type === 'adc')) return null // one chip: its 8 channels are plenty
    const part: Part = { id: this.nextId++, type, ...box }
    if (rot % 4) part.rot = rot % 4
    if (up && up !== 'y+') part.up = up
    if (type === 'motor') part.pins = { ...this.freeMotorPins() }
    if (onOnePin(type)) part.gpio = this.freePin()
    if (type === 'distance') { part.trigger = this.freePin(); part.echo = this.freePin([part.trigger]) }
    if (channelsOf(type)) part.channel = this.freeChannel(channelsOf(type))
    // A Fan or Pump takes a Relay that switches nothing yet; a new Relay takes a Fan or Pump that has none.
    const switching = (r: Part) => this.parts.some((p) => p.relay === r.id)
    if (onRelay(type)) part.relay = this.parts.find((r) => r.type === 'relay' && !switching(r))?.id
    if (type === 'relay') { const load = this.parts.find((p) => onRelay(p.type) && !this.relayOf(p)); if (load) load.relay = part.id }
    if (type === 'rgb') { part.red = this.freePin(); part.green = this.freePin([part.red]); part.blue = this.freePin([part.red, part.green]) }
    if (type === 'driver') {
      const taken = new Set(this.parts.map((p) => p.slot))
      const slot = [0, 1, 2, 3].find((s) => !taken.has(s))
      if (slot !== undefined) part.slot = slot // a 5th driver is a spare: the header has pins for 4
    }
    const joined = new Set([...(isRod(type) ? this.rodThrough(box)! : type === 'collar' ? this.hits(box) : []), ...this.contactsOf(box, cellsOf({ ...box, type, rot: part.rot, up: part.up }))]) // a rod also holds the bars it goes through
    for (const s of joined) {
      const turns = (isPivot(s.type) && onHorn(s, box)) || (isPivot(type) && onHorn(part, s)) // on a servo's horn (or a turntable or hinge), it turns with it
      this.mates.push({ kind: turns ? 'revolute' : isRack(type) ? 'slide' : 'fixed', a: part.id, b: s.id })
    }
    this.parts.push(part)
    return part
  }

  /** The Relay that switches this Fan or Pump, if it's still in the build. */
  relayOf(p: Part): Part | undefined { return p.relay === undefined ? undefined : this.parts.find((r) => r.id === p.relay && r.type === 'relay') }

  /** Raises the whole build by dy grid steps (the Lift button), to make room to hang parts under it. On Play it drops to the floor. */
  lift(dy: number): void { for (const p of this.parts) p.y += dy; this.raised += dy }

  hasPi(): boolean { return this.parts.some((p) => p.type === 'pi') }

  /**
   * The GPIO pins a Motor Driver's signal wires use: the 1st driver takes the first two motor pin pairs (17/18 for channel A,
   * 22/23 for B), the 2nd driver the next two, and so on. Null with no Servo Pi to wire to (or past the 4th driver).
   * shortcut: these signal wires are fixed, not plugged by hand like motor wires; let students move them when sensors need pins.
   */
  driverPins(driverId: number): Record<Channel, MotorPins> | null {
    const slot = this.parts.find((p) => p.id === driverId && p.type === 'driver')?.slot
    return slot !== undefined && this.hasPi() ? { A: MOTOR_PIN_PAIRS[2 * slot], B: MOTOR_PIN_PAIRS[2 * slot + 1] } : null
  }

  /** If a Motor Driver uses this GPIO pin, the driver terminal a motor wire on that pin really goes to. */
  terminalFor(gpio: number): DriverTerminal | null {
    for (const driver of this.parts) {
      const pins = driver.type === 'driver' ? this.driverPins(driver.id) : null
      for (const channel of ['A', 'B'] as const) {
        if (pins?.[channel].forward === gpio) return { driver, channel, out: 1 }
        if (pins?.[channel].backward === gpio) return { driver, channel, out: 2 }
      }
    }
    return null
  }

  /**
   * The pins code drives this motor by: on a Motor Driver, its channel's inputs (IN1, IN2), like Motor(forward=17, backward=18)
   * on a real Pi. So which way it spins depends on how its two wires go into the driver: swap them and forward turns the other
   * way (handy after a gear, which reverses it). Wired straight to the Pi, the pins its wires are on.
   */
  codePins(motor: Part): MotorPins | undefined {
    const t = motor.pins && this.terminalFor(motor.pins.forward)
    return t && this.terminalFor(motor.pins!.backward)?.channel === t.channel ? this.driverPins(t.driver.id)![t.channel] : motor.pins
  }

  /** Does this motor wire go to a Motor Driver (safe), rather than straight onto a Servo Pi pin (burns the pin)? */
  onDriver(motor: Part, end: WireEnd): boolean { return !!motor.pins && this.terminalFor(motor.pins[end]) !== null }

  /** The Motor Driver the battery plugs into (the one with the first pins), which also makes the Servo Pi's 5 V. */
  powerDriver(): Part | null {
    const wired = this.parts.filter((p) => p.type === 'driver' && this.driverPins(p.id))
    return wired.sort((a, b) => a.slot! - b.slot!)[0] ?? null
  }

  /** The battery powering the build: the first one, its lead plugged into the Servo Pi. Others are spares. */
  battery(): Part | null { return this.hasPi() ? this.parts.find((p) => isBattery(p.type)) ?? null : null }

  /** Is this wire's Pi end in a Servo Pi pin? */
  piEndIn(motor: Part, end: WireEnd): boolean { return !!motor.pins && !motor.loose?.[end] && this.hasPi() }
  /** Is this wire's motor end in the motor? */
  motorEndIn(motor: Part, end: WireEnd): boolean { return !!motor.pins && !motor.detached?.[end] }
  /** Is this wire connected at both ends, so current can flow through it? */
  wireOn(motor: Part, end: WireEnd): boolean { return this.piEndIn(motor, end) && this.motorEndIn(motor, end) }

  /** A motor gets power from the code only with both wires plugged in: current goes out one pin and back the other. */
  isPlugged(motor: Part): boolean { return motor.type === 'motor' && this.wireOn(motor, 'forward') && this.wireOn(motor, 'backward') }

  /** The wire plugged into this GPIO pin, if any. */
  wireAt(gpio: number): { motor: Part; end: WireEnd } | null {
    for (const motor of this.parts) {
      for (const end of ['forward', 'backward'] as const) if (motor.pins?.[end] === gpio && this.piEndIn(motor, end)) return { motor, end }
    }
    return null
  }

  /** Plugs a wire's Pi end into a GPIO pin. One pin holds one plug, so a wire already there gets knocked out. */
  plugWire(motor: Part, end: WireEnd, gpio: number): void {
    const there = this.wireAt(gpio)
    if (there && (there.motor !== motor || there.end !== end)) {
      this.unplugWire(there.motor, there.end)
      this.attachWire(there.motor, there.end) // a wire can't hang from nothing: it falls back onto its motor
    }
    motor.pins![end] = gpio
    if (motor.loose) delete motor.loose[end]
  }

  /** Pulls a wire's Pi end out of its pin. */
  unplugWire(motor: Part, end: WireEnd): void { motor.loose = { ...motor.loose, [end]: true } }
  /** Pulls a wire's motor end out of the motor. */
  detachWire(motor: Part, end: WireEnd): void { motor.detached = { ...motor.detached, [end]: true } }
  /** Plugs a wire's motor end back into the motor. */
  attachWire(motor: Part, end: WireEnd): void { if (motor.detached) delete motor.detached[end] }

  /** The first pin pair no plugged-in wire uses (or the first pair, if all are taken: then two motors share pins). */
  freeMotorPins(): MotorPins {
    const used = new Set(this.parts.flatMap((p) => (['forward', 'backward'] as const).filter((e) => p.pins && !p.loose?.[e]).map((e) => p.pins![e])))
    return MOTOR_PIN_PAIRS.find((p) => !used.has(p.forward) && !used.has(p.backward)) ?? MOTOR_PIN_PAIRS[0]
  }

  /** The first MCP3008 channel with n free channels in a row (or 0 if none are). */
  freeChannel(n: number): number {
    const used = new Set(this.parts.flatMap((p) => (p.channel === undefined ? [] : Array.from({ length: channelsOf(p.type) }, (_, i) => p.channel! + i))))
    return [0, 1, 2, 3, 4, 5, 6, 7].find((c) => c + n <= 8 && Array.from({ length: n }, (_, i) => c + i).every((k) => !used.has(k))) ?? 0
  }
  /** The first LED and sensor pin no motor wire, LED, sensor (or `also`) uses (or the first, if all are taken). */
  freePin(also: number[] = []): number {
    const used = new Set([...also, ...(this.parts.some((p) => p.type === 'adc') ? SPI_PINS : []), ...this.parts.flatMap((p) => [p.gpio, p.trigger, p.echo, p.red, p.green, p.blue, ...(['forward', 'backward'] as const).filter((e) => p.pins && !p.loose?.[e]).map((e) => p.pins![e])])])
    return LED_PINS.find((g) => !used.has(g)) ?? LED_PINS[0]
  }

  /**
   * A wheel or gear fits on a motor's, axle's or rod's shaft end if that end has no wheel (or no gear) yet and it wouldn't
   * cut into a part (see blockedBy). One of each may share an end (see STACK_U).
   */
  canAttachWheel(motorId: number, side: 1 | -1, teeth?: Teeth, big?: boolean, tread?: boolean, kind?: GearKind): boolean {
    const motor = this.parts.find((p) => p.id === motorId)
    const here = this.wheels.filter((w) => w.motorId === motorId && w.side === side)
    return !!motor && isShaft(motor.type) && (motor.type !== 'conveyor' || !!teeth) && (!tread || motor.type === 'motor' || motor.type === 'axle')
      && !here.some((w) => !w.teeth === !teeth || w.kind === 'worm') && !(kind === 'worm' && here.length) // a long worm leaves no room for a wheel
      && !this.blockedBy(motorId, side, { teeth, big, tread, kind })
  }

  /** How much further out (grid steps) a wheel sits on this shaft end because a gear shares it; 0 for gears. */
  outset(motorId: number, side: 1 | -1, teeth?: Teeth): number {
    return !teeth && this.wheels.some((g) => g.teeth && g.motorId === motorId && g.side === side) ? STACK_U : 0
  }

  /**
   * The part a wheel or gear on this shaft end would cut into, or null if it's clear. The floor doesn't count: a wheel stands
   * on it, and gears never touch it when the robot runs. So a motor flat on a plate takes one only past the plate's edge, or
   * raised on bricks.
   */
  blockedBy(motorId: number, side: 1 | -1, fit: Fit): Part | null {
    const shaft = this.parts.find((p) => p.id === motorId)
    if (!shaft) return null
    const into = (p: Part) => isRack(p.type) || (isCam(fit) && p.type === 'spring') || (fit.kind === 'ujoint' && isShaft(p.type)) // a gear's teeth go into a rack's; a cam presses a Spring's top; a joint grips a shaft
    const hits = (disk: Disk) => this.parts.find((p) => p !== shaft && !collarOn(shaft, p) && !(disk === gearDisk && into(p)) && diskHits(disk, p)) ?? null // a collar's rod runs through what's on it
    const gearDisk = fit.teeth ? shaftDisk(shaft, side, fit, this.outset(motorId, side, fit.teeth)) : null
    const out = this.outset(motorId, side, fit.teeth)
    const hit = gearDisk ? hits(gearDisk) : (fit.tread ? [0, -TREAD_U.spread, TREAD_U.spread] : [0]).map((s) => hits(shaftDisk(shaft, side, fit, out, s))).find((p) => p) ?? null
    // A gear pushes a wheel already on this end outward: there must be room for it there too.
    const wheel = fit.teeth && this.wheels.find((w) => !w.teeth && w.motorId === motorId && w.side === side)
    return hit ?? (wheel ? hits(shaftDisk(shaft, side, wheel, STACK_U)) : null)
  }

  /** Adds a wheel (or a gear, given its teeth) and a concentric mate to its motor. Returns null if that shaft end is taken. */
  attachWheel(motorId: number, side: 1 | -1, teeth?: Teeth, big?: boolean, tread?: boolean, kind?: GearKind): Wheel | null {
    if (kind === 'worm' || kind === 'ujoint') teeth = 8 // not used: it sits in a gear's slot
    if (kind && isCam({ kind })) teeth = 24 // not used: it sits in a gear's slot
    if (!this.canAttachWheel(motorId, side, teeth, big, tread, kind)) return null
    const wheel: Wheel = { id: this.nextId++, motorId, side }
    if (teeth) wheel.teeth = teeth
    if (teeth && kind) wheel.kind = kind
    else if (big) wheel.big = true
    else if (tread) wheel.tread = true
    this.wheels.push(wheel)
    this.mates.push({ kind: 'concentric', a: wheel.id, b: motorId })
    return wheel
  }

  /**
   * Deletes a part or wheel. Parts left floating (no longer joined to anything on the ground) go too, and so do wheels on
   * deleted motors or axles, so the build always stays valid. Returns every id removed. A lifted build (see lift) stands on
   * the ground at the height it was lifted to, so deleting a part hung under it keeps the rest.
   */
  remove(id: number): number[] {
    const gone = new Set([id])
    const fixed = this.mates.filter((m) => holds(m) && m.a !== id && m.b !== id)
    const held = new Set(this.parts.filter((p) => p.id !== id && (p.y === 0 || p.y === this.raised)).map((p) => p.id))
    for (let changed = true; changed; ) {
      changed = false
      for (const m of fixed) if (held.has(m.a) !== held.has(m.b)) { held.add(m.a); held.add(m.b); changed = true }
    }
    for (const p of this.parts) if (!held.has(p.id)) gone.add(p.id)
    this.parts = this.parts.filter((p) => !gone.has(p.id))
    for (const w of this.wheels) if (gone.has(w.motorId)) gone.add(w.id)
    this.wheels = this.wheels.filter((w) => !gone.has(w.id))
    // A wheel whose gear went moves back in, next to its shaft: if a part is in the way there, the wheel goes too.
    for (const w of this.wheels.filter((w) => !w.teeth && this.blockedBy(w.motorId, w.side, w))) gone.add(w.id)
    this.wheels = this.wheels.filter((w) => !gone.has(w.id))
    this.mates = this.mates.filter((m) => !gone.has(m.a) && !gone.has(m.b))
    if (!this.parts.length) this.raised = 0 // an empty build starts again on the floor
    return [...gone]
  }

  /** The parts sitting on this Servo Motor's horn, or a Turntable's top or a Hinge's leaf (they turn with it). */
  onServoHorn(servoId: number): number[] {
    const pivot = this.parts.find((p) => p.id === servoId)
    return this.mates.filter((m) => m.kind === 'revolute' && (m.a === servoId || m.b === servoId)).map((m) => (m.a === servoId ? m.b : m.a))
      .filter((id) => { const p = this.parts.find((q) => q.id === id); return !!pivot && !!p && onHorn(pivot, p) }) // not the horn it sits on itself
  }

  /**
   * Servo Motors that can't turn: what's on the horn is also joined (some other way) to the servo's own side of the build,
   * like a plate on the horn that also rests on a brick beside the servo. A real one would stall and buzz.
   */
  /** The Gear Motor a Wheel Encoder counts: one it sits against, face to face. */
  encoderMotor(encoder: Part): Part | null {
    return this.parts.find((p) => p.type === 'motor' && [0, 1, 2].some((i) => touchOn(p, encoder, i))) ?? null
  }

  jammedServos(): Part[] {
    return this.jammedPivots().filter((p) => hasHorn(p.type))
  }
  /** Servo Motors, Turntables and Hinges that can't turn (see jammedServos). */
  jammedPivots(): Part[] {
    const groupOf = new Map(this.groups().flatMap((g, i) => g.map((p) => [p.id, i] as const)))
    return this.parts.filter((p) => isPivot(p.type) && this.onServoHorn(p.id).some((id) => groupOf.get(id) === groupOf.get(p.id)))
  }

  /** Motors not mounted on any structure (plate, brick or bar). On Play they roll their own body around their wheels. */
  looseMotors(): Part[] {
    return this.groups()
      .filter((g) => !g.some((p) => isStructure(p.type)))
      .flat()
      .filter((p) => p.type === 'motor' && this.wheels.some((w) => w.motorId === p.id))
  }

  /**
   * Parts joined by fixed mates, directly or through other parts. Each group moves as one rigid body. What sits on a Servo
   * Motor's horn is a group of its own (everything on one horn together), which the servo turns.
   */
  groups(): Part[][] {
    const root = new Map(this.parts.map((p) => [p.id, p.id]))
    const find = (id: number): number => (root.get(id) === id ? id : find(root.get(id)!))
    for (const m of this.mates) if (m.kind === 'fixed') root.set(find(m.a), find(m.b))
    for (const servo of this.parts.filter((p) => isPivot(p.type))) {
      const [first, ...rest] = this.onServoHorn(servo.id)
      for (const id of rest) root.set(find(id), find(first))
    }
    const out = new Map<number, Part[]>()
    for (const p of this.parts) out.set(find(p.id), [...(out.get(find(p.id)) ?? []), p])
    return [...out.values()]
  }
}

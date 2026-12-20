// Build-mode data. Parts sit on an integer grid (x, z in studs; y in plate layers),
// so snapping and overlap checks are exact, with no floating-point fuzz.
// No Three.js or Rapier here, so this file can be unit tested on its own.

export type PartType =
  | 'plate2x4' | 'plate' | 'plate2x8' | 'plate6x8' // 'plate' is the 4×6 one (the first plate Servo had)
  | 'brick1x2' | 'brick1x4' | 'brick2x2' | 'brick2x4'
  | 'bar1x8' | 'bar1x12'
  | 'motor' | 'axle' | 'pi' | 'caster'
  | 'driver' | 'battery' | 'battery2s' // 'battery' is the 4 × AA pack

/** Plates, bricks and bars: the frame a build is made of (everything else is a mechanism or electronics). */
export const isStructure = (type: PartType) => /^(plate|brick|bar)/.test(type)
export const isBattery = (type: PartType) => type.startsWith('battery')
/** Plates and bricks can be recolored (so can wheels' hubs); bars stay bare metal and other parts keep their real look. */
export const canRecolor = (type: PartType) => /^(plate|brick)/.test(type)

/** An axis-aligned block: min corner (x, y, z) and size (w, h, d), all integers. */
export interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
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
  /** Quarter turns around the vertical axis (0–3). Odd turns swap w and d; 2 turns face the part the other way. */
  rot?: number
  loose?: Partial<Record<WireEnd, boolean>>; detached?: Partial<Record<WireEnd, boolean>>
  /** Batteries: how full it starts (0–1, default full), and its on/off switch (default on). */
  charge?: number; off?: boolean
  /** Plates and bricks: a color the student picked (0xRRGGBB), instead of the part's usual color. */
  color?: number
  /** Motor Drivers: which pin pairs its signal wires use (0 = the first two pairs, … 3), kept while other drivers come and go. */
  slot?: number
}

/** One of a Motor Driver's two channels: each runs one motor from two GPIO pins (IN1, IN2) out of two terminals (OUT1, OUT2). */
export type Channel = 'A' | 'B'
/** Where a GPIO's motor wire goes when a Motor Driver uses that pin: out 1 is the forward wire's terminal, out 2 the backward. */
export interface DriverTerminal { driver: Part; channel: Channel; out: 1 | 2 }

/** Pin pairs handed to new motors in order, as on many real Pi motor boards. */
export const MOTOR_PIN_PAIRS: MotorPins[] = [[17, 18], [22, 23], [24, 25], [5, 6], [12, 13], [19, 26], [20, 21], [16, 27]]
  .map(([forward, backward]) => ({ forward, backward }))
export interface Mate { kind: 'fixed' | 'concentric'; a: number; b: number }
/** Gear sizes, by number of teeth: small, medium and large. */
export type Teeth = 8 | 24 | 40
export const GEAR_TEETH: Teeth[] = [8, 24, 40]
/**
 * A wheel, or a gear (teeth set), on one end of a motor's or axle's shaft. side is +1 or -1 along the shaft axis.
 * color: a wheel's hub color or a gear's color, if recolored (a wheel's tire stays black).
 */
/** A wheel or (with teeth) a gear on a shaft end. big: the Large Wheel. */
export interface Wheel { id: number; motorId: number; side: 1 | -1; teeth?: Teeth; big?: true; color?: number }

/** One plate layer is 0.4 of a stud (as in LEGO): the grid's height unit, measured in sideways units. */
export const LAYER_PER_STUD = 0.4
/** A gear's pitch radius in studs. 16 teeth per stud of radius, so an 8- and a 24-tooth gear mesh 2 studs apart. */
export const gearRadius = (teeth: Teeth) => teeth / 16
/** A gear's disk on its shaft end, in studs: along the shaft from a0 to a1, centered at (u, v) across it, outer radius r. */
interface Disk { axis: 'x' | 'z'; a0: number; a1: number; u: number; v: number; r: number }
/** Gear thickness, the gap to its motor or axle, and how far the teeth reach past the pitch circle, in studs (0.04 m). */
export const GEAR_STUDS = { width: 0.2, gap: 0.05, tooth: 0.06 }
function gearDisk(shaft: Box, side: 1 | -1, teeth: Teeth): Disk {
  const axis = shaftAxis(shaft)
  const end = axis === 'x' ? (side > 0 ? shaft.x + shaft.w : shaft.x) : (side > 0 ? shaft.z + shaft.d : shaft.z)
  const near = end + side * GEAR_STUDS.gap, far = near + side * GEAR_STUDS.width
  return {
    axis, a0: Math.min(near, far), a1: Math.max(near, far),
    u: axis === 'x' ? shaft.z + shaft.d / 2 : shaft.x + shaft.w / 2, v: (shaft.y + shaft.h / 2) * LAYER_PER_STUD,
    r: gearRadius(teeth) + GEAR_STUDS.tooth,
  }
}
/** Does the gear cut into this box? (A circle against a rectangle, across the shaft, where the two overlap along it.) */
function diskHits(d: Disk, b: Box): boolean {
  const [b0, b1, u0, u1] = d.axis === 'x' ? [b.x, b.x + b.w, b.z, b.z + b.d] : [b.z, b.z + b.d, b.x, b.x + b.w]
  if (!(b0 < d.a1 - 1e-9 && d.a0 < b1 - 1e-9)) return false
  const v0 = b.y * LAYER_PER_STUD, v1 = (b.y + b.h) * LAYER_PER_STUD
  const du = d.u - Math.max(u0, Math.min(d.u, u1)), dv = d.v - Math.max(v0, Math.min(d.v, v1))
  return du * du + dv * dv < d.r * d.r - 1e-9
}

/** How the turning passes from a motor to a shaft: the shaft's speed = ratio × the motor's (negative: the other way). */
export interface Drive { motor: Part; ratio: number }
/** "Wheel" or "Gear 24T". */
export const wheelName = (w: Wheel) => (w.teeth ? `Gear ${w.teeth}T` : w.big ? 'Large Wheel' : 'Wheel')
/** A gear ratio in plain words: "3× slower, 3× stronger · turns the other way". */
export function ratioWords(ratio: number): string {
  const r = Math.abs(ratio), n = (v: number) => `${Math.round(v * 10) / 10}×`
  const speed = Math.abs(r - 1) < 1e-9 ? 'same speed' : r < 1 ? `${n(1 / r)} slower, ${n(1 / r)} stronger` : `${n(r)} faster, ${n(r)} weaker`
  return ratio < 0 ? `${speed} · turns the other way` : speed
}

/** A motor's (or axle's) shaft runs across its short horizontal side, so rotating the motor turns the shaft too. */
export const shaftAxis = (b: Box): 'x' | 'z' => (b.w <= b.d ? 'x' : 'z')

const spans = (a0: number, aLen: number, b0: number, bLen: number) => a0 < b0 + bLen && b0 < a0 + aLen
const footprintsOverlap = (a: Box, b: Box) => spans(a.x, a.w, b.x, b.w) && spans(a.z, a.d, b.z, b.d)
const overlaps = (a: Box, b: Box) => footprintsOverlap(a, b) && spans(a.y, a.h, b.y, b.h)
/** Two shafts (motor or axle) on one line with their boxes touching end to end: one spins the other. */
function shaftsMeet(a: Box, b: Box): boolean {
  const axis = shaftAxis(a)
  if (shaftAxis(b) !== axis || 2 * a.y + a.h !== 2 * b.y + b.h) return false // shafts sit at mid-height: same height
  return axis === 'x'
    ? 2 * a.z + a.d === 2 * b.z + b.d && (a.x + a.w === b.x || b.x + b.w === a.x)
    : 2 * a.x + a.w === 2 * b.x + b.w && (a.z + a.d === b.z || b.z + b.d === a.z)
}

/** Everything in a build, as plain data: for undo (and later, save files). */
export interface AssemblyState { parts: Part[]; mates: Mate[]; wheels: Wheel[]; nextId: number }

/** Copied parts, with positions relative to the copy's lowest corner, plus the wheels on copied motors. */
export interface Clip { parts: { type: PartType; box: Box; rot?: number; color?: number }[]; wheels: { part: number; side: 1 | -1; teeth?: Teeth; big?: true; color?: number }[] }

export class Assembly {
  parts: Part[] = []
  mates: Mate[] = []
  wheels: Wheel[] = []
  private nextId = 1

  snapshot(): AssemblyState {
    return structuredClone({ parts: this.parts, mates: this.mates, wheels: this.wheels, nextId: this.nextId })
  }
  load(state: AssemblyState): void {
    const s = structuredClone(state)
    this.parts = s.parts; this.mates = s.mates; this.wheels = s.wheels; this.nextId = s.nextId
  }

  /** Copies parts by id. Wheels come along with their motor or axle. Returns null if no parts were picked. */
  copy(ids: Iterable<number>): Clip | null {
    const want = new Set(ids)
    const parts = this.parts.filter((p) => want.has(p.id)).sort((a, b) => a.y - b.y) // bottom first, so pasted parts land on pasted parts
    if (!parts.length) return null
    const min = { x: Math.min(...parts.map((p) => p.x)), y: Math.min(...parts.map((p) => p.y)), z: Math.min(...parts.map((p) => p.z)) }
    return {
      parts: parts.map((p) => ({ type: p.type, rot: p.rot, color: p.color, box: { x: p.x - min.x, y: p.y - min.y, z: p.z - min.z, w: p.w, h: p.h, d: p.d } })),
      wheels: this.wheels.filter((w) => parts.some((p) => p.id === w.motorId)).map((w) => ({ part: parts.findIndex((p) => p.id === w.motorId), side: w.side, teeth: w.teeth, big: w.big, color: w.color })),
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
      const part = this.place(c.type, { ...c.box, x: c.box.x + x, y: c.box.y + y, z: c.box.z + z }, c.rot)
      if (!part) { this.load(before); return null }
      if (c.color !== undefined) part.color = c.color
      placed.push(part)
    }
    const wheels = clip.wheels.map((w) => {
      const wheel = this.attachWheel(placed[w.part].id, w.side, w.teeth, w.big)!
      if (w.color !== undefined) wheel.color = w.color
      return wheel.id
    })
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
    if (part.type === 'axle') { const motor = this.driverOf(part.id); if (motor) return motor.id } // a driven axle hangs off its motor
    return this.supportsOf(part)[0]?.id ?? null // support is always lower down, so this never loops
  }

  /** The motor that turns this axle (straight, or through gears), or null if it spins freely. */
  driverOf(axleId: number): Part | null { return this.parts.some((p) => p.id === axleId && p.type === 'axle') ? this.driveOf(axleId)?.motor ?? null : null }

  /**
   * How a motor turns this motor's or axle's shaft, or null if no motor does. A motor turns its own shaft (ratio 1). It also turns
   * an axle whose rod lines up end-to-end with its shaft, like a shaft coupler (ratio 1), and the shaft of a gear meshing with a
   * gear on its shaft: speed × (its teeth ÷ the other's teeth), the other way round. Chains of these pass it on.
   */
  driveOf(shaftId: number): Drive | null {
    const start = this.parts.find((p) => p.id === shaftId && (p.type === 'motor' || p.type === 'axle'))
    if (!start) return null
    // Walk out from this shaft. k: how fast this shaft turns for each turn of the one reached (so the motor's k is the ratio).
    const k = new Map<number, number>([[start.id, 1]])
    let frontier = [start]
    while (frontier.length) {
      const next: Part[] = []
      for (const a of frontier) {
        if (a.type === 'motor') return { motor: a, ratio: k.get(a.id)! }
        const reach = (b: Part, factor: number) => { if (!k.has(b.id)) { k.set(b.id, k.get(a.id)! * factor); next.push(b) } }
        for (const b of this.parts) if ((b.type === 'motor' || b.type === 'axle') && shaftsMeet(a, b)) reach(b, 1)
        for (const g of this.wheels.filter((w) => w.motorId === a.id && w.teeth)) {
          for (const h of this.meshingWith(g)) reach(this.parts.find((p) => p.id === h.motorId)!, -h.teeth! / g.teeth!)
        }
      }
      frontier = next
    }
    return null
  }

  /**
   * Gears this gear's teeth mesh with: on a parallel shaft, facing the same way from the same end plane, with the shafts
   * exactly the two gears' radii apart (sideways in studs, or up and down in layers, or both).
   */
  meshingWith(gear: Wheel): Wheel[] {
    const shaft = this.parts.find((p) => p.id === gear.motorId), teeth = gear.teeth
    if (!teeth || !shaft) return []
    return this.wheels.filter((h) => {
      const other = h.teeth && h.id !== gear.id && h.side === gear.side && this.parts.find((p) => p.id === h.motorId)
      if (!other || other === shaft || shaftAxis(other) !== shaftAxis(shaft)) return false
      const axis = shaftAxis(shaft)
      const end = (b: Box) => (axis === 'x' ? (gear.side > 0 ? b.x + b.w : b.x) : (gear.side > 0 ? b.z + b.d : b.z))
      if (end(other) !== end(shaft)) return false
      const across = axis === 'x' ? (other.z + other.d / 2) - (shaft.z + shaft.d / 2) : (other.x + other.w / 2) - (shaft.x + shaft.w / 2)
      const up = ((other.y + other.h / 2) - (shaft.y + shaft.h / 2)) * LAYER_PER_STUD
      return Math.abs(Math.hypot(across, up) - gearRadius(teeth) - gearRadius(h.teeth!)) < 1e-6
    })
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

  /** Parts whose top face touches this box's bottom face: the parts it would snap onto. */
  supportsOf(box: Box): Part[] {
    return this.parts.filter((p) => p.y + p.h === box.y && footprintsOverlap(p, box))
  }

  /** On the floor or resting on a part, and not inside any part or gear. */
  canPlace(box: Box): boolean {
    if (box.y < 0 || this.parts.some((p) => overlaps(p, box))) return false
    if (this.wheels.some((w) => w.teeth && diskHits(gearDisk(this.parts.find((p) => p.id === w.motorId)!, w.side, w.teeth), box))) return false
    return box.y === 0 || this.supportsOf(box).length > 0
  }

  /**
   * The layer a part with this footprint snaps to when aimed at a surface at layer `from`: the lowest height at or above it
   * where the part rests on something (floor or a part's top) without going inside anything. Every part under the footprint
   * counts, not just the one under the cursor, so a plate aimed at the gap between two bricks lands on top of both.
   * Null if nothing fits.
   */
  restingY(box: Box, from = 0): number | null {
    const tops = this.parts.filter((p) => footprintsOverlap(p, box)).map((p) => p.y + p.h)
    return [...new Set([0, ...tops])].filter((y) => y >= from).sort((a, b) => a - b).find((y) => this.canPlace({ ...box, y })) ?? null
  }

  /** The same for a whole copy with its lowest corner at x, z: the lowest layer at or above `from` where it can be pasted. */
  pasteY(clip: Clip, x: number, z: number, from = 0): number | null {
    const heights = new Set([from])
    for (const c of clip.parts) {
      const at = { ...c.box, x: c.box.x + x, z: c.box.z + z }
      for (const p of this.parts) if (footprintsOverlap(p, at)) heights.add(p.y + p.h - c.box.y)
    }
    return [...heights].filter((y) => y >= from).sort((a, b) => a - b).find((y) => this.canPaste(clip, x, y, z)) ?? null
  }

  /** Adds the part and a fixed mate to every part it rests on. Returns null if it doesn't fit. */
  place(type: PartType, box: Box, rot = 0): Part | null {
    if (!this.canPlace(box)) return null
    const part: Part = { id: this.nextId++, type, ...box }
    if (rot % 4) part.rot = rot % 4
    if (type === 'motor') part.pins = { ...this.freeMotorPins() }
    if (type === 'driver') {
      const taken = new Set(this.parts.map((p) => p.slot))
      const slot = [0, 1, 2, 3].find((s) => !taken.has(s))
      if (slot !== undefined) part.slot = slot // a 5th driver is a spare: the header has pins for 4
    }
    for (const s of this.supportsOf(box)) this.mates.push({ kind: 'fixed', a: part.id, b: s.id })
    this.parts.push(part)
    return part
  }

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

  /** A wheel fits on a motor's or axle's shaft end if that end is free. A gear also mustn't cut into any part (see gearBlockedBy). */
  canAttachWheel(motorId: number, side: 1 | -1, teeth?: Teeth): boolean {
    const motor = this.parts.find((p) => p.id === motorId)
    return (motor?.type === 'motor' || motor?.type === 'axle') && !this.wheels.some((w) => w.motorId === motorId && w.side === side)
      && !(teeth && this.gearBlockedBy(motorId, side, teeth))
  }

  /**
   * The part a gear on this shaft end would cut into, or null if it's clear. The floor doesn't count: gears never touch it
   * when the robot runs. So a motor flat on a plate takes a gear only past the plate's edge (like a wheel), or raised on bricks.
   */
  gearBlockedBy(motorId: number, side: 1 | -1, teeth: Teeth): Part | null {
    const shaft = this.parts.find((p) => p.id === motorId)
    if (!shaft) return null
    const disk = gearDisk(shaft, side, teeth)
    return this.parts.find((p) => p !== shaft && diskHits(disk, p)) ?? null
  }

  /** Adds a wheel (or a gear, given its teeth) and a concentric mate to its motor. Returns null if that shaft end is taken. */
  attachWheel(motorId: number, side: 1 | -1, teeth?: Teeth, big?: boolean): Wheel | null {
    if (!this.canAttachWheel(motorId, side, teeth)) return null
    const wheel: Wheel = { id: this.nextId++, motorId, side }
    if (teeth) wheel.teeth = teeth
    else if (big) wheel.big = true
    this.wheels.push(wheel)
    this.mates.push({ kind: 'concentric', a: wheel.id, b: motorId })
    return wheel
  }

  /**
   * Deletes a part or wheel. Parts left floating (nothing under them any more) go too, and so do wheels on
   * deleted motors or axles, so the build always stays valid. Returns every id removed.
   */
  remove(id: number): number[] {
    const gone = new Set([id])
    this.parts = this.parts.filter((p) => p.id !== id)
    for (let changed = true; changed; ) {
      changed = false
      for (const p of this.parts) {
        if (p.y > 0 && this.supportsOf(p).length === 0) { gone.add(p.id); changed = true }
      }
      this.parts = this.parts.filter((p) => !gone.has(p.id))
    }
    for (const w of this.wheels) if (gone.has(w.motorId)) gone.add(w.id)
    this.wheels = this.wheels.filter((w) => !gone.has(w.id))
    this.mates = this.mates.filter((m) => !gone.has(m.a) && !gone.has(m.b))
    return [...gone]
  }

  /** Motors not mounted on any structure (plate, brick or bar). On Play they roll their own body around their wheels. */
  looseMotors(): Part[] {
    return this.groups()
      .filter((g) => !g.some((p) => isStructure(p.type)))
      .flat()
      .filter((p) => p.type === 'motor' && this.wheels.some((w) => w.motorId === p.id))
  }

  /** Parts joined by fixed mates, directly or through other parts. Each group moves as one rigid body. */
  groups(): Part[][] {
    const root = new Map(this.parts.map((p) => [p.id, p.id]))
    const find = (id: number): number => (root.get(id) === id ? id : find(root.get(id)!))
    for (const m of this.mates) if (m.kind === 'fixed') root.set(find(m.a), find(m.b))
    const out = new Map<number, Part[]>()
    for (const p of this.parts) out.set(find(p.id), [...(out.get(find(p.id)) ?? []), p])
    return [...out.values()]
  }
}

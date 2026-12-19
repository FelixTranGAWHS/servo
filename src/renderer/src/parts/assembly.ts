// Build-mode data. Parts sit on an integer grid (x, z in studs; y in plate layers),
// so snapping and overlap checks are exact, with no floating-point fuzz.
// No Three.js or Rapier here, so this file can be unit tested on its own.

export type PartType = 'plate' | 'beam' | 'motor' | 'axle' | 'pi' | 'caster'

/** An axis-aligned block: min corner (x, y, z) and size (w, h, d), all integers. */
export interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
/** GPIO pins a motor is driven by: like gpiozero's Motor(forward=17, backward=18). */
export interface MotorPins { forward: number; backward: number }
export interface Part extends Box { id: number; type: PartType; pins?: MotorPins }

/** Pin pairs handed to new motors in order, as on many real Pi motor boards. */
export const MOTOR_PIN_PAIRS: MotorPins[] = [[17, 18], [22, 23], [24, 25], [5, 6], [12, 13], [19, 26], [20, 21], [16, 27]]
  .map(([forward, backward]) => ({ forward, backward }))
export interface Mate { kind: 'fixed' | 'concentric'; a: number; b: number }
/** A wheel on one end of a motor's or axle's shaft. side is +1 or -1 along the shaft axis. */
export interface Wheel { id: number; motorId: number; side: 1 | -1 }

/** A motor's (or axle's) shaft runs across its short horizontal side, so rotating the motor turns the shaft too. */
export const shaftAxis = (b: Box): 'x' | 'z' => (b.w <= b.d ? 'x' : 'z')

const spans = (a0: number, aLen: number, b0: number, bLen: number) => a0 < b0 + bLen && b0 < a0 + aLen
const footprintsOverlap = (a: Box, b: Box) => spans(a.x, a.w, b.x, b.w) && spans(a.z, a.d, b.z, b.d)
const overlaps = (a: Box, b: Box) => footprintsOverlap(a, b) && spans(a.y, a.h, b.y, b.h)

export class Assembly {
  parts: Part[] = []
  mates: Mate[] = []
  wheels: Wheel[] = []
  private nextId = 1

  /** Parts whose top face touches this box's bottom face: the parts it would snap onto. */
  supportsOf(box: Box): Part[] {
    return this.parts.filter((p) => p.y + p.h === box.y && footprintsOverlap(p, box))
  }

  /** On the floor or resting on a part, and not inside any part. */
  canPlace(box: Box): boolean {
    if (box.y < 0 || this.parts.some((p) => overlaps(p, box))) return false
    return box.y === 0 || this.supportsOf(box).length > 0
  }

  /** Adds the part and a fixed mate to every part it rests on. Returns null if it doesn't fit. */
  place(type: PartType, box: Box): Part | null {
    if (!this.canPlace(box)) return null
    const part: Part = { id: this.nextId++, type, ...box }
    if (type === 'motor') part.pins = { ...this.freeMotorPins() }
    for (const s of this.supportsOf(box)) this.mates.push({ kind: 'fixed', a: part.id, b: s.id })
    this.parts.push(part)
    return part
  }

  /** The first pin pair no motor uses yet (or the first pair, if all are taken: then two motors share pins). */
  freeMotorPins(): MotorPins {
    const used = new Set(this.parts.flatMap((p) => (p.pins ? [p.pins.forward, p.pins.backward] : [])))
    return MOTOR_PIN_PAIRS.find((p) => !used.has(p.forward) && !used.has(p.backward)) ?? MOTOR_PIN_PAIRS[0]
  }

  /** A wheel fits on a motor's or axle's shaft end if that end is free. */
  canAttachWheel(motorId: number, side: 1 | -1): boolean {
    const motor = this.parts.find((p) => p.id === motorId)
    return (motor?.type === 'motor' || motor?.type === 'axle') && !this.wheels.some((w) => w.motorId === motorId && w.side === side)
  }

  /** Adds a wheel and a concentric mate to its motor. Returns null if that shaft end is taken. */
  attachWheel(motorId: number, side: 1 | -1): Wheel | null {
    if (!this.canAttachWheel(motorId, side)) return null
    const wheel: Wheel = { id: this.nextId++, motorId, side }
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

  /** Motors not mounted on any structure (plate or beam). On Play they roll their own body around their wheels. */
  looseMotors(): Part[] {
    return this.groups()
      .filter((g) => !g.some((p) => p.type === 'plate' || p.type === 'beam'))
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

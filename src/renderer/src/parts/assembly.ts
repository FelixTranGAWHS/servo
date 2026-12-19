// Build-mode data. Parts sit on an integer grid (x, z in studs; y in plate layers),
// so snapping and overlap checks are exact, with no floating-point fuzz.
// No Three.js or Rapier here, so this file can be unit tested on its own.

export type PartType = 'plate' | 'beam'

/** An axis-aligned block: min corner (x, y, z) and size (w, h, d), all integers. */
export interface Box { x: number; y: number; z: number; w: number; h: number; d: number }
export interface Part extends Box { id: number; type: PartType }
export interface Mate { kind: 'fixed'; a: number; b: number }

const spans = (a0: number, aLen: number, b0: number, bLen: number) => a0 < b0 + bLen && b0 < a0 + aLen
const footprintsOverlap = (a: Box, b: Box) => spans(a.x, a.w, b.x, b.w) && spans(a.z, a.d, b.z, b.d)
const overlaps = (a: Box, b: Box) => footprintsOverlap(a, b) && spans(a.y, a.h, b.y, b.h)

export class Assembly {
  parts: Part[] = []
  mates: Mate[] = []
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
    for (const s of this.supportsOf(box)) this.mates.push({ kind: 'fixed', a: part.id, b: s.id })
    this.parts.push(part)
    return part
  }

  /** Parts joined by fixed mates, directly or through other parts. Each group moves as one rigid body. */
  groups(): Part[][] {
    const root = new Map(this.parts.map((p) => [p.id, p.id]))
    const find = (id: number): number => (root.get(id) === id ? id : find(root.get(id)!))
    for (const m of this.mates) root.set(find(m.a), find(m.b))
    const out = new Map<number, Part[]>()
    for (const p of this.parts) out.set(find(p.id), [...(out.get(find(p.id)) ?? []), p])
    return [...out.values()]
  }
}

import * as THREE from 'three'
import type { Assembly, PartType } from '../parts/assembly'
import { makePartMesh } from '../parts/catalog'
import type { HoloPart } from '../missions/story'
import type { Dir } from '../parts/orientation'

/**
 * Holograms: see-through, softly pulsing blue copies of parts, where a lesson step or a solution says they go. They line up
 * with the student's own plate if there is one, and a part's hologram goes away once the build has enough of that part.
 * Clicks and sensors pass through them.
 */
export function createHolograms(scene: THREE.Scene, assembly: Assembly) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x38c8ff, transparent: true, opacity: 0.35, depthWrite: false })
  const edges = new THREE.LineBasicMaterial({ color: 0x9fefff, transparent: true, opacity: 0.9, depthWrite: false }) // a glowing outline, so it reads on any floor
  const group = new THREE.Group()
  scene.add(group)
  let shown = ''

  /** Which of these still need placing, moved onto the student's plate. */
  function missing(parts: HoloPart[]): HoloPart[] {
    // shortcut: lines up with the plate's corner only, not its turn or size; fine while layouts all start from a 6×8 plate.
    const plate = assembly.parts.find((p) => p.type === 'plate6x8') ?? assembly.parts.find((p) => p.type.startsWith('plate'))
    const [ox, oy, oz] = plate && parts.some((h) => h.type.startsWith('plate')) ? [plate.x, plate.y, plate.z] : [0, 0, 0]
    const moved = parts.map((h): HoloPart => ({ ...h, box: [h.box[0] + ox, h.box[1] + oy, h.box[2] + oz, h.box[3], h.box[4], h.box[5]] }))
    const out: HoloPart[] = []
    for (const type of new Set(moved.map((h) => h.type))) {
      const theirs = assembly.parts.filter((p) => p.type === type)
      const at = (h: HoloPart) => theirs.some((p) => p.x === h.box[0] && p.y === h.box[1] && p.z === h.box[2])
      const open = moved.filter((h) => h.type === type && !at(h))
      const elsewhere = theirs.length - (moved.filter((h) => h.type === type).length - open.length) // their parts not on a hologram
      out.push(...open.slice(Math.max(0, elsewhere))) // a part put somewhere else still counts
    }
    return out
  }

  /** Shows these holograms (only the missing ones), or none. Call every frame; it rebuilds only when something changed. */
  function show(parts: HoloPart[]): void {
    const want = missing(parts), key = JSON.stringify(want)
    if (key === shown) return
    shown = key
    for (const c of group.children) c.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose() })
    group.clear()
    for (const h of want) {
      const [x, y, z, w, hh, d] = h.box
      const mesh = makePartMesh(h.type as PartType, { x, y, z, w, h: hh, d, rot: h.rot ?? 0, up: (h.up ?? 'y+') as Dir }, mat)
      const shells: THREE.Mesh[] = []
      mesh.traverse((o) => { if (o instanceof THREE.Mesh && o.material === mat) shells.push(o) })
      for (const o of shells) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 40), edges))
      mesh.traverse((o) => { o.raycast = () => {} })
      group.add(mesh)
    }
  }

  return {
    show,
    /** Pulses the holograms' glow (t: seconds). */
    update(t: number): void { const k = 0.5 + 0.5 * Math.sin(t * 3); mat.opacity = 0.3 + 0.25 * k; edges.opacity = 0.55 + 0.45 * k },
  }
}

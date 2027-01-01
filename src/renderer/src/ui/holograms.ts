import * as THREE from 'three'
import { shaftAxis, wheelName, type Assembly, type GearKind, type PartType, type Teeth } from '../parts/assembly'
import { CATALOG, makeGearMesh, makePartMesh, makeWheelMesh, wheelCenter } from '../parts/catalog'
import { hideHoverLabel, showHoverLabel } from './hover-label'
import type { HoloPart } from '../missions/story'
import type { Dir } from '../parts/orientation'

/**
 * Holograms: see-through, softly pulsing blue copies of parts, where a lesson step or a solution says they go. They line up
 * with the student's own plate if there is one, and a part's hologram goes away once the build has enough of that part.
 * Clicks and sensors pass through them; hovering one shows its part's name.
 */
/** A gear hologram's teeth (its type is gear8, gear24 or gear40), or undefined for a part. */
export const teeth = (type: string) => (type === 'worm' || type === 'ujoint' ? 8 : type === 'cam' || type === 'crank' ? 24 : /^(gear|pulley)(8|24|40)$/.test(type) ? (Number(type.replace(/\D/g, '')) as Teeth) : undefined)
/** A pulley's or the Worm Gear's hologram (pulley8 to pulley40, worm): what it is, if not a gear. */
export const gearKind = (type: string): GearKind | undefined => (type === 'worm' || type === 'cam' || type === 'crank' || type === 'ujoint' ? type : type.startsWith('pulley') ? 'pulley' : undefined)
/** Gears and wheels (type wheel) go on a shaft end: the hologram's box is their shaft's, side its end. */
export const onShaft = (type: string) => type === 'wheel' || teeth(type) !== undefined

export function createHolograms(scene: THREE.Scene, assembly: Assembly, camera: THREE.Camera, dom: HTMLElement) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x38c8ff, transparent: true, opacity: 0.35, depthWrite: false })
  const edges = new THREE.LineBasicMaterial({ color: 0x9fefff, transparent: true, opacity: 0.9, depthWrite: false }) // a glowing outline, so it reads on any floor
  const group = new THREE.Group()
  scene.add(group)
  let shown = ''
  let boxes: { box: THREE.Box3; name: string }[] = []

  // Hover: the mouse ray against each hologram's box (their meshes ignore raycasts, so clicks reach the parts below).
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), label = document.getElementById('hover-label')!
  let mine = '' // the name this put on the label, so it never hides another tool's label
  dom.addEventListener('pointermove', (e) => {
    const rect = dom.getBoundingClientRect()
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
    const hit = e.buttons ? undefined : boxes.find((b) => ray.ray.intersectsBox(b.box))
    const ours = !label.hidden && label.querySelector('b')?.textContent === mine
    if (hit && (label.hidden || ours)) { showHoverLabel(e, dom, hit.name, ''); mine = hit.name }
    else if (!hit && ours) { hideHoverLabel(); mine = '' }
  })

  /** Which of these still need placing, moved onto the student's plate. */
  function missing(parts: HoloPart[]): HoloPart[] {
    // shortcut: lines up with the plate's corner only, not its turn or size; fine while layouts all start from a 6×8 plate.
    const plate = assembly.parts.find((p) => p.type === 'plate6x8') ?? assembly.parts.find((p) => p.type.startsWith('plate'))
    const [ox, oy, oz] = plate && parts.some((h) => h.type.startsWith('plate')) ? [plate.x, plate.y, plate.z] : [0, 0, 0]
    const moved = parts.map((h): HoloPart => ({ ...h, box: [h.box[0] + ox, h.box[1] + oy, h.box[2] + oz, h.box[3], h.box[4], h.box[5]] }))
    const out: HoloPart[] = []
    for (const type of new Set(moved.map((h) => h.type))) {
      const gear = teeth(type), shafted = onShaft(type)
      // A gear (or wheel) counts when its shaft (where the hologram's box is) has one that size on that end.
      const theirs = shafted ? assembly.wheels.filter((w) => (gear ? w.teeth === gear && w.kind === gearKind(type) : !w.teeth && !w.big && !w.tread && !w.roller)).map((w) => ({ ...assembly.parts.find((p) => p.id === w.motorId)!, side: w.side }))
        : assembly.parts.filter((p) => p.type === type)
      const at = (h: HoloPart) => theirs.some((p) => p.x === h.box[0] && p.y === h.box[1] && p.z === h.box[2] && (!shafted || ('side' in p && p.side === h.side)))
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
    boxes = []
    for (const h of want) {
      const [x, y, z, w, hh, d] = h.box
      const placed = { x, y, z, w, h: hh, d, rot: h.rot ?? 0, up: (h.up ?? 'y+') as Dir }, gear = teeth(h.type)
      const wheel = h.type === 'wheel'
      const kind = gearKind(h.type)
      const mesh = gear ? makeGearMesh(gear, shaftAxis(placed), mat, undefined, kind) : wheel ? makeWheelMesh(shaftAxis(placed), mat) : makePartMesh(h.type as PartType, placed, mat)
      if (gear || wheel) mesh.position.copy(wheelCenter(placed, h.side ?? 1, gear, 0, kind))
      const shells: THREE.Mesh[] = []
      mesh.traverse((o) => { if (o instanceof THREE.Mesh && o.material === mat) shells.push(o) })
      for (const o of shells) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 40), edges))
      mesh.traverse((o) => { o.raycast = () => {} })
      group.add(mesh)
      boxes.push({ box: new THREE.Box3().setFromObject(mesh), name: gear ? wheelName({ id: 0, motorId: 0, side: 1, teeth: gear, kind }) : wheel ? 'Wheel' : CATALOG[h.type as PartType].name })
    }
  }

  return {
    show,
    /** Which of these parts the build still needs, where they go on the student's plate. */
    missing,
    /** Pulses the holograms' glow (t: seconds). */
    update(t: number): void { const k = 0.5 + 0.5 * Math.sin(t * 3); mat.opacity = 0.3 + 0.25 * k; edges.opacity = 0.55 + 0.45 * k },
  }
}

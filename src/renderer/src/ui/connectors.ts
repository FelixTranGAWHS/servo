import * as THREE from 'three'
import { pinsBetween, type Assembly, type Box } from '../parts/assembly'
import { U, orient } from '../parts/catalog'

// Connector pins: where parts that touch are joined (Assembly.contactsOf makes a fixed mate for each pair).
// They glow on the ghost of a part you're placing (where it will snap on), on the part under the mouse, or everywhere (J).
// Drawn through other parts, so a joint hidden behind or inside the build still shows. Build mode only.

const pinGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.009, 12)
const pinMat = new THREE.MeshBasicMaterial({ color: 0x2ee6c8, depthTest: false, transparent: true, opacity: 0.35, depthWrite: false })

export function createConnectors(scene: THREE.Scene, assembly: Assembly) {
  const group = new THREE.Group()
  scene.add(group)
  let all = false, enabled = true
  let shown: { box: Box | null; id: number | null } = { box: null, id: null }

  const partOf = (id: number) => assembly.parts.find((p) => p.id === id)
  function draw(): void {
    group.clear()
    if (!enabled) return
    const pairs: [Box, Box][] = []
    for (const m of assembly.mates) {
      const a = partOf(m.a), b = partOf(m.b)
      if (m.kind === 'fixed' && a && b && (all || shown.id === a.id || shown.id === b.id)) pairs.push([a, b])
    }
    if (shown.box) for (const p of assembly.contactsOf(shown.box)) pairs.push([shown.box, p])
    for (const [a, b] of pairs) {
      for (const pin of pinsBetween(a, b)) {
        const mesh = new THREE.Mesh(pinGeo, pinMat)
        mesh.renderOrder = 10 // after the parts, so they don't paint over it
        mesh.position.set(pin.x * U, pin.y * U, pin.z * U)
        orient(mesh, pin.axis) // across the joint
        group.add(mesh)
      }
    }
  }

  return {
    /** The ghost's box, if it would snap on there (null if not), and the part under the mouse (null for none). */
    show(box: Box | null, id: number | null): void {
      if (box === shown.box && id === shown.id) return
      shown = { box, id }
      draw()
    },
    /** J: show every joint in the build, or stop. Returns whether they're shown. */
    toggleAll(): boolean { all = !all; draw(); return all },
    /** The build changed: redraw. */
    refresh: draw,
    /** Off while playing: pins don't follow moving parts. */
    setEnabled(on: boolean): void { enabled = on; draw() },
  }
}

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PROP, PROP_KINDS, rampProfile, type Prop, type PropKind } from '../missions/course'
import { props as seen } from '../physics/sensors'
import type { Simulation } from '../physics/simulation'

const COLOR: Record<PropKind, number> = { wall: 0xb9824e, ramp: 0x8fa9c2, block: 0xe0503c, ball: 0xf29a2e, crate: 0xc9955a }
const isProp = (t: string): t is PropKind => (PROP_KINDS as readonly string[]).includes(t)

/** A prop's mesh, its origin on the floor under its middle for a ramp, at its middle otherwise (like its physics body). */
function propMesh(kind: PropKind, mat: THREE.Material): THREE.Mesh {
  const { wall, ramp, block, ball, crate } = PROP
  let geo: THREE.BufferGeometry, y = 0
  if (kind === 'wall') { geo = new RoundedBoxGeometry(wall.length, wall.height, wall.thick, 2, 0.002); y = wall.height / 2 }
  else if (kind === 'block') { geo = new RoundedBoxGeometry(block.size, block.size, block.size, 2, 0.003); y = block.size / 2 }
  else if (kind === 'crate') { geo = new RoundedBoxGeometry(crate.size, crate.size, crate.size, 2, 0.006); y = crate.size / 2 }
  else if (kind === 'ball') { geo = new THREE.SphereGeometry(ball.radius, 24, 16); y = ball.radius }
  else {
    const shape = new THREE.Shape(rampProfile().map(([z, y]) => new THREE.Vector2(z, y)))
    geo = new THREE.ExtrudeGeometry(shape, { depth: ramp.width, bevelEnabled: false }).translate(0, 0, -ramp.width / 2).rotateY(-Math.PI / 2)
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.y = y
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

/**
 * 🧱 Course tools (under Tools): click the floor to put down a Wall, Ramp, Block or Ball; R turns the next one; ✕ Delete
 * takes one away. Saved with the build. A mission can bring its own course: shown the same, but not saved or deletable.
 * From Play on, walls and ramps are fixed and blocks and balls are loose physics bodies; sensors see them all.
 */
export function createCourse(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement,
  tool: () => string, enabled: () => boolean, blocked: (ray: THREE.Raycaster) => boolean) {
  const group = new THREE.Group()
  scene.add(group)
  const mats = Object.fromEntries(PROP_KINDS.map((k) => [k, new THREE.MeshStandardMaterial({ color: COLOR[k], roughness: 0.75 })])) as unknown as Record<PropKind, THREE.Material>
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x5fb0ff, transparent: true, opacity: 0.45, depthWrite: false })
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2()
  let own: Prop[] = [], fromMission: Prop[] = [], rot = 0
  let shown: { prop: Prop; mesh: THREE.Mesh; own: boolean }[] = []
  let ghost: THREE.Mesh | null = null, ghostKind: PropKind | null = null, down: { x: number; y: number } | null = null

  const place = (mesh: THREE.Object3D, p: Prop) => { mesh.position.x = p.x; mesh.position.z = p.z; mesh.rotation.y = (p.rot * Math.PI) / 2 }
  function redraw(): void {
    for (const s of shown) s.mesh.geometry.dispose()
    group.clear()
    shown = [...fromMission.map((prop) => ({ prop, own: false })), ...own.map((prop) => ({ prop, own: true }))].map((s) => {
      const mesh = propMesh(s.prop.kind, mats[s.prop.kind])
      place(mesh, s.prop)
      mesh.position.y += s.prop.y ?? 0
      group.add(mesh)
      return { ...s, mesh }
    })
  }
  function aim(e: PointerEvent): boolean {
    const r = dom.getBoundingClientRect()
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
    return true
  }
  /** Where the mouse points on the floor, snapped for this kind, or null if it isn't on the floor (or a part is in the way). */
  function floorAt(e: PointerEvent, kind: PropKind): Prop | null {
    aim(e)
    const p = ray.ray.intersectPlane(floor, new THREE.Vector3())
    if (!p || blocked(ray)) return null
    const snap = PROP.snap[kind]
    return { kind, x: Math.round(p.x / snap) * snap, z: Math.round(p.z / snap) * snap, rot }
  }
  function showGhost(at: Prop | null): void {
    const kind = isProp(tool()) && enabled() ? (tool() as PropKind) : null
    if (kind !== ghostKind) {
      if (ghost) { scene.remove(ghost); ghost.geometry.dispose() }
      ghost = kind ? propMesh(kind, ghostMat) : null
      if (ghost) { ghost.castShadow = false; ghost.raycast = () => {}; scene.add(ghost) }
      ghostKind = kind
    }
    if (!ghost) return
    ghost.visible = !!at
    if (at) place(ghost, at)
  }

  dom.addEventListener('pointermove', (e) => { if (isProp(tool())) showGhost(floorAt(e, tool() as PropKind)); else showGhost(null) })
  dom.addEventListener('pointerdown', (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY } })
  addEventListener('pointerup', (e) => {
    const click = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 // a drag turns the camera instead
    down = null
    if (!click || e.target !== dom || e.button !== 0 || !enabled()) return
    const t = tool()
    if (isProp(t)) {
      const at = floorAt(e, t)
      if (at) { own.push(at); redraw() }
    } else if (t === 'delete' || t === 'erase') {
      aim(e)
      const hit = ray.intersectObjects(shown.filter((s) => s.own).map((s) => s.mesh))[0]
      const i = hit ? shown.findIndex((s) => s.mesh === hit.object) : -1
      if (i >= 0) { own = own.filter((p) => p !== shown[i].prop); redraw() }
    }
  })
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyR' || !isProp(tool()) || (e.target as Element).closest?.('#code-panel, #properties, dialog, input, textarea, select')) return
    rot = (rot + 1) % 4
    if (ghost) ghost.rotation.y = (rot * Math.PI) / 2
  })

  return {
    /** Shows or hides the ghost when the tool changes. */
    toolChanged: () => showGhost(null),
    /** Whether a ray hits a prop first (so a part tool doesn't place through it). */
    hit: (r: THREE.Raycaster) => r.intersectObjects(shown.map((s) => s.mesh)).length > 0,
    /** The student's props, for saving. */
    get: (): Prop[] => own.map((p) => ({ ...p, x: Math.round(p.x * 1000) / 1000, z: Math.round(p.z * 1000) / 1000 })),
    /** Puts these props down instead (opening a file), or none. */
    set(next: Prop[] | undefined): void { own = (next ?? []).map((p) => ({ ...p })); redraw() },
    /** A mission's own course (null: none). */
    mission(list: Prop[] | null): void { fromMission = list ?? []; redraw() },
    /** Where a mission's loose props are now (blocks, balls, crates), in the order it lists them. */
    looseNow: (): { x: number; y: number; z: number }[] => shown.filter((s) => !s.own && s.prop.kind !== 'wall' && s.prop.kind !== 'ramp').map((s) => ({ x: s.mesh.position.x, y: s.mesh.position.y, z: s.mesh.position.z })),
    /** Play: every prop goes into the physics world, and sensors see them. Stop puts loose ones back (Simulation.dispose). */
    start(sim: Simulation): void {
      for (const s of shown) { s.mesh.updateMatrixWorld(); sim.addCourseProp(s.mesh, s.prop.kind, s.prop.kg); seen.push(s.mesh) }
    },
  }
}

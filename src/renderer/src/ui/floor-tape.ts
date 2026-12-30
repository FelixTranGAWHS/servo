import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

/** Black tape on the floor, for Line Sensors to follow (m): about as wide as real electrical tape. */
export const TAPE = { width: 0.02, color: 0x16181c, step: 0.01 }
/** A piece of tape: the points it runs through on the floor (x, z in m). */
export type Stroke = [number, number][]

/** How far a point is from the segment a–b (2D, m). */
function toSegment(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz
  const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0
  return Math.hypot(x - ax - dx * t, z - az - dz * t)
}
/** Whether a point on the floor is on this piece of tape. */
export const onStroke = (s: Stroke, x: number, z: number) => s.some((p, i) => toSegment(x, z, p, s[Math.min(i + 1, s.length - 1)]) <= TAPE.width / 2)

/** The meshes of one piece of tape: a flat strip per stretch, and a round end at every point so the turns are smooth. */
export function tapeMeshes(s: Stroke, mat: THREE.Material): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  s.forEach(([x, z], i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(TAPE.width / 2, 16).rotateX(-Math.PI / 2), mat)
    dot.position.set(x, 0.0006, z)
    out.push(dot)
    const next = s[i + 1]
    if (!next) return
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(TAPE.width, Math.hypot(next[0] - x, next[1] - z)).rotateX(-Math.PI / 2), mat)
    strip.position.set((x + next[0]) / 2, 0.0006, (z + next[1]) / 2)
    strip.rotation.y = Math.atan2(next[0] - x, next[1] - z)
    out.push(strip)
  })
  for (const m of out) { m.receiveShadow = true; m.raycast = () => {} } // tape isn't a part: sensors read it as paint
  return out
}
/** The tape's look: polygonOffset keeps it above the floor and the paint without flicker. */
export const tapeMaterial = () => new THREE.MeshStandardMaterial({ color: TAPE.color, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })

/**
 * ✏ Line tape (a tool next to Delete): drag on the floor to lay a piece of black tape; with ✕ Delete, click a piece to
 * take it up. Line Sensors and Color Sensors see it (paint). Saved with the build (File ▾ notices it changed), but not part of undo.
 * shortcut: tape isn't in Ctrl+Z (undo stores the build, which can move about); add it if students miss it.
 */
export function createFloorTape(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement, controls: OrbitControls,
  tool: () => string, enabled: () => boolean, blocked: (ray: THREE.Raycaster) => boolean) {
  const group = new THREE.Group()
  scene.add(group)
  const mat = tapeMaterial()
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2()
  let strokes: Stroke[] = []
  let drawing: Stroke | null = null

  /** Where the mouse points on the floor, or null if it isn't on it (or a part is in the way). */
  function floorAt(e: PointerEvent): [number, number] | null {
    const r = dom.getBoundingClientRect()
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
    const p = ray.ray.intersectPlane(floor, new THREE.Vector3())
    return p && !blocked(ray) ? [p.x, p.z] : null
  }
  /** Draws every piece again. */
  function redraw(): void {
    for (const m of group.children) (m as THREE.Mesh).geometry.dispose()
    group.clear()
    group.add(...[...strokes, ...(drawing ? [drawing] : [])].flatMap((s) => tapeMeshes(s, mat)))
  }

  // ⌫ Erase: dragging over tape takes up every piece the mouse passes over.
  let erasing = false
  function eraseAt(e: PointerEvent): void {
    const at = floorAt(e)
    if (!at) return
    const keep = strokes.filter((s) => !onStroke(s, at[0], at[1]))
    if (keep.length !== strokes.length) { strokes = keep; redraw() }
  }
  dom.addEventListener('pointerdown', (e) => { if (e.button === 0 && enabled() && tool() === 'erase') { erasing = true; controls.enabled = false; eraseAt(e) } })
  dom.addEventListener('pointermove', (e) => { if (erasing) eraseAt(e) })
  addEventListener('pointerup', () => { if (erasing) { erasing = false; controls.enabled = true } })
  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !enabled() || tool() !== 'tape') return
    const at = floorAt(e)
    if (!at) return
    drawing = [at]
    controls.enabled = false // the drag lays tape instead of turning the camera
    redraw()
  })
  dom.addEventListener('pointermove', (e) => {
    if (!drawing) return
    const at = floorAt(e), last = drawing[drawing.length - 1]
    if (at && Math.hypot(at[0] - last[0], at[1] - last[1]) >= TAPE.step) { drawing.push(at); redraw() }
  })
  addEventListener('pointerup', (e) => {
    if (drawing) {
      if (drawing.length > 1) strokes.push(drawing) // a click without a drag lays nothing
      drawing = null
      controls.enabled = true
      redraw()
      return
    }
    if (e.target !== dom || e.button !== 0 || !enabled() || tool() !== 'delete') return
    const at = floorAt(e)
    const hit = at ? strokes.map((s) => onStroke(s, at[0], at[1])).lastIndexOf(true) : -1 // the top piece, where they cross
    if (hit >= 0) { strokes.splice(hit, 1); redraw() }
  })

  return {
    /** The floor's color here if there's tape, else null (for sensors). */
    paint: (x: number, z: number): number | null => (strokes.some((s) => onStroke(s, x, z)) ? TAPE.color : null),
    /** The tape, for saving. */
    get: (): Stroke[] => strokes.map((s) => s.map(([x, z]) => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000] as [number, number])),
    /** Lays this tape instead (opening a file), or none. */
    set(next: Stroke[] | undefined): void { strokes = (next ?? []).map((s) => s.map(([x, z]) => [x, z] as [number, number])); redraw() },
  }
}

import * as THREE from 'three'
import { Assembly as Trial, STUD_U, LAYER_U, PULLEY_NAME, gearRadius, holesOf, isRod, isShaft, isStructure, ratioWords, STACK_U, shaftAxis, wheelName, type Assembly, type Box, type Clip, type GearKind, type Part, type PartType, type Placed, type Roller, type Teeth, type Wheel } from '../parts/assembly'
import { CATALOG, U, makeBeltMesh, makeGearMesh, makePartMesh, makeTreadMesh, makeWheelMesh, mecanumHand, orient, setHand, paintMesh, partCenter, partQuaternion, partSize, wheelCenter } from '../parts/catalog'
import { AXES, dirOf, orientation, worldSize, type Axis, type Dir } from '../parts/orientation'
import { GLOW, Glow } from './glow'
import { hideHoverLabel, showHoverLabel } from './hover-label'
import { castShadows } from './scene'
import { PROP_KINDS, type PropKind } from '../missions/course'

/** Picking a gear from the parts menu: gear8, gear24 or gear40 (by its number of teeth); a pulley the same way; or the Worm Gear. */
export type GearTool = `gear${Teeth}` | `pulley${Teeth}` | 'worm' | 'cam' | 'crank' | 'ujoint'
export type Tool = PartType | 'wheel' | 'wheelBig' | 'tread' | Roller | GearTool | 'delete' | 'select' | 'measure' | 'paste' | 'tape' | 'erase' | PropKind // tape: floor-tape.ts lays it; props: course.ts places them
/** The teeth of the gear a tool places, or undefined if it isn't a gear. */
export const teethOf = (tool: Tool): Teeth | undefined => (tool === 'worm' || tool === 'ujoint' ? 8 : tool === 'cam' || tool === 'crank' ? 24 : /^(gear|pulley)\d+$/.test(tool) ? (Number(tool.replace(/\D/g, '')) as Teeth) : undefined)
/** What a gear-slot tool places, if not a gear: a Pulley or the Worm Gear. */
export const kindOf = (tool: Tool): GearKind | undefined => (tool === 'worm' || tool === 'cam' || tool === 'crank' || tool === 'ujoint' ? tool : tool.startsWith('pulley') ? 'pulley' : undefined)
/** Does this tool put something on a shaft end (a wheel or a gear)? */
export const onShaft = (tool: Tool) => tool === 'wheel' || tool === 'wheelBig' || tool === 'tread' || !!rollerOf(tool) || !!teethOf(tool)
const rollerOf = (tool: Tool): Roller | undefined => (tool === 'omni' || tool === 'mecanum' ? tool : undefined)
/** A wheel's or gear's mesh, on its shaft's axis. */
/** A wheel's, gear's or Tank Tread's mesh for a shaft end: its shaft along this axis (a tread also turns with its motor). */
const shaftMesh = (w: { teeth?: Teeth; big?: boolean; tread?: boolean; roller?: Roller; kind?: GearKind }, axis: Axis, ghost?: THREE.Material, color?: number, motor?: Placed) =>
  w.teeth ? makeGearMesh(w.teeth, axis, ghost, color, w.kind) : w.tread ? turned(makeTreadMesh(ghost, color), motor) : makeWheelMesh(axis, ghost, color, w.big, w.roller)
const turned = (o: THREE.Object3D, motor?: Placed) => { if (motor) o.quaternion.copy(partQuaternion(motor)); return o }

const okMat = new THREE.MeshStandardMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.5, depthWrite: false })
const badMat = new THREE.MeshStandardMaterial({ color: 0xff5a5f, transparent: true, opacity: 0.5, depthWrite: false })
const CLICK_PX = 5 // a press that moves farther than this is a camera drag, not a click
/** Parts that can be stood on their side. A caster's ball only works pointing down. */
const canTip = (type: PartType) => type !== 'caster'
/** The four ways a stood-up part can face, in the order R turns it (clockwise seen from above). */
const SIDES: Dir[] = ['z+', 'x-', 'z-', 'x+']

/** Shows a ghost where the chosen part would snap, and places it on click. */
export class BuildTool {
  tool: Tool = 'select'
  /** Quarter turns (0–3) for the next part placed: R steps 0° → 90° → 180° → 270° → 0°. */
  turns = 0
  /** T: stand the next part on its side (its studs face you, or the wall it goes on). */
  tipped = false
  /** E: a stood-up part lies on its long edge (a beam) instead of standing tall (a post). */
  edge = false
  /** U: the next part hangs under the part you point at (Lift makes room under a build on the floor). */
  under = false
  /** Which way the ghost's top points right now: where the part would face if placed. */
  private up: Dir = 'y+'
  /** Its quarter turns, when the part sets them itself (a rod lies along its hole); otherwise R's turns. */
  private spin: number | null = null
  private get rot(): number { return this.spin ?? this.turns }
  private enabled = true
  /** Parts and wheels picked with the Select tool (shift-click adds or removes). */
  selected = new Set<number>()
  private selectGlow: Glow
  private ghost: THREE.Object3D = new THREE.Object3D()
  private target: Box | null = null
  private wheelTarget: { motorId: number; side: 1 | -1 } | null = null
  private deleteTarget: number | null = null
  /** What the Paste tool places: a hologram of it follows the mouse. */
  pasteClip: Clip | null = null
  private pasteTarget: { x: number; y: number; z: number } | null = null
  private glow: Glow
  private lastMove: PointerEvent | null = null
  private raycaster = new THREE.Raycaster()
  /** Called on a right-click (not a right-drag, which pans): the part or wheel under the cursor, or null. */
  onContextMenu: (id: number | null, x: number, y: number) => void = () => {}
  /** True while something else (a plug, a Pi port) is lit up under the mouse: then parts don't light up too. */
  hoverTaken: () => boolean = () => false
  /** Gets every left click first; return true to say it was handled (e.g. picking up a wire). */
  onClick: (e: PointerEvent) => boolean = () => false
  /** Asked before the Delete tool deletes; resolve false to cancel (e.g. the student said no to deleting what's mounted on it). */
  confirmDelete: (ids: number[]) => Promise<boolean> = async () => true
  /** Left click on a part with the Select tool. */
  onSelect: (id: number) => void = () => {}
  /** After each mouse move: where the ghost would snap on (null if nowhere), and the part lit up under the mouse (or null). */
  onAimed: (box: Box | null, id: number | null) => void = () => {}
  private aimedBox: Box | null = null
  private aimedId: number | null = null

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private dom: HTMLElement,
    private floor: THREE.Object3D,
    private assembly: Assembly,
    private meshes: Map<number, THREE.Object3D>,
    private onChange: () => void
  ) {
    this.glow = new Glow(scene)
    this.selectGlow = new Glow(scene)
    this.rebuildGhost()
    let down = { x: 0, y: 0 }
    dom.addEventListener('pointermove', (e) => this.aim(e))
    dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
    dom.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= CLICK_PX) return // a camera drag
      if (e.button === 0 && !(this.enabled && this.onClick(e))) this.place(e)
      if (e.button === 2 && this.enabled) {
        const id = this.pick(e)
        if (id !== null && !this.selected.has(id)) this.select([id]) // right-clicking outside the selection picks just that part
        this.onContextMenu(id, e.clientX, e.clientY)
      }
    })
    dom.addEventListener('contextmenu', (e) => e.preventDefault()) // no browser menu: we show our own
  }

  setTool(tool: Tool): void { this.tool = tool; hideHoverLabel(); this.rebuildGhost() }
  /** Whether this tool works on the floor, not on parts: tape, or a course prop. */
  floorTool(): boolean { return this.tool === 'measure' || this.tool === 'tape' || this.tool === 'erase' || (PROP_KINDS as readonly string[]).includes(this.tool) }
  rotate(): void { this.turns = (this.turns + 1) % 4; this.rebuildGhost() }
  tip(): void { this.tipped = !this.tipped; this.rebuildGhost() }
  lieOnEdge(): void { this.edge = !this.edge; this.rebuildGhost() }
  buildUnder(): void { this.under = !this.under; this.rebuildGhost() }
  /** Raises the whole build one layer (the Lift button), to make room to hang parts under it. */
  liftBuild(): void {
    if (!this.enabled || !this.assembly.parts.length) return
    this.assembly.lift(LAYER_U)
    this.reload()
    if (this.lastMove) this.aim(this.lastMove)
  }
  /** The id of the visible part or wheel under the cursor, or null. Recursive, so wheels and model details count. */
  pick(e: PointerEvent): number | null {
    this.cast(e)
    const hit = this.raycaster.intersectObjects(this.visibleMeshes(), true).find((h) => h.object instanceof THREE.Mesh)
    let o: THREE.Object3D | null = hit?.object ?? null
    while (o && o.userData.id === undefined) o = o.parent
    return o ? (o.userData.id as number) : null
  }

  /** Selects exactly these parts and wheels (an empty list clears the selection). */
  select(ids: Iterable<number>): void {
    this.selected = new Set([...ids].filter((id) => this.meshes.has(id)))
    this.selectGlow.showAll([...this.selected].map((id) => this.meshes.get(id)!).filter((m) => m.visible), GLOW.selected)
  }
  private toggleSelected(id: number): void {
    const next = new Set(this.selected)
    if (!next.delete(id)) next.add(id)
    this.select(next)
  }

  /** Throws away every mesh and builds them again from the assembly: after undo, or a paste. Hidden parts stay hidden. */
  reload(): void {
    const hidden = new Set(this.hiddenIds())
    for (const mesh of this.meshes.values()) this.scene.remove(mesh) // shortcut: geometries aren't disposed; fine for class-sized builds
    this.meshes.clear()
    for (const part of this.assembly.parts) this.addMesh(part.id, this.partMesh(part))
    for (const wheel of this.assembly.wheels) this.addMesh(wheel.id, this.wheelMesh(wheel))
    this.placeWheels()
    for (const id of hidden) { const m = this.meshes.get(id); if (m) m.visible = false }
    this.select(this.selected)
    this.onChange()
  }

  /** Deletes a part or wheel (and whatever only it held up). */
  deletePart(id: number): void {
    for (const gone of this.assembly.remove(id)) {
      this.scene.remove(this.meshes.get(gone)!)
      this.meshes.delete(gone)
    }
    this.placeWheels() // a deleted gear lets its wheel move back in
    this.select(this.selected) // forget deleted parts
    this.onChange()
    if (this.lastMove) this.aim(this.lastMove)
  }

  /** Repaints a part or wheel on screen, e.g. live while the color picker is open. (Saving the color is up to the caller.) */
  paint(id: number, color: number): void {
    const mesh = this.meshes.get(id)
    if (mesh) paintMesh(mesh, this.assembly.wheels.some((w) => w.id === id), color)
  }

  /** Hide or show a part. Hidden parts are only out of sight: they still exist and still have physics. */
  setHidden(id: number, hidden: boolean): void {
    const mesh = this.meshes.get(id)
    if (mesh) mesh.visible = !hidden
    this.onChange()
    if (this.lastMove) this.aim(this.lastMove)
  }
  hiddenIds(): number[] { return [...this.meshes].filter(([, m]) => !m.visible).map(([id]) => id) }

  private visibleMeshes(): THREE.Object3D[] { return [...this.meshes.values()].filter((m) => m.visible) }
  private cast(e: PointerEvent): void {
    const r = this.dom.getBoundingClientRect()
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera)
  }

  setEnabled(on: boolean): void { this.enabled = on; this.ghost.visible = false; this.glow.clear(); this.select([]) }

  /** Light up a part (from the build tree), or turn the light off with null. */
  glowPart(id: number | null): void { if (this.enabled) this.glow.show(id === null ? null : this.meshes.get(id) ?? null) }

  /** The part's size in the world, facing up (top pointing that way) and turned by R. */
  private size(type: PartType, up = this.up): Pick<Box, 'w' | 'h' | 'd'> { return worldSize(partSize(type), orientation(up, this.rot)) }

  /**
   * The turns for a stood-up part: long side up (a post) whichever way it faces, so the camera never changes its shape;
   * along the floor with E (a beam on its edge). extra: more quarter turns (R, on a wall).
   */
  private tipRot(type: PartType, up: Dir, extra = 0): number {
    const tall = (r: number) => worldSize(partSize(type), orientation(up, r)).h
    return ((tall(1) > tall(0) ? 1 : 0) + (this.edge ? 1 : 0) + extra) % 4
  }

  private rebuildGhost(): void {
    this.makeGhost()
    if (this.lastMove) this.aim(this.lastMove)
  }
  private makeGhost(): void {
    this.scene.remove(this.ghost)
    if (this.ghost instanceof THREE.Mesh) this.ghost.geometry.dispose()
    this.ghost = this.tool === 'delete' || this.tool === 'select' || this.floorTool() ? new THREE.Object3D()
      : this.tool === 'paste' ? this.clipGhost(this.pasteClip!)
      : onShaft(this.tool) ? shaftMesh({ teeth: teethOf(this.tool), big: this.tool === 'wheelBig', tread: this.tool === 'tread', roller: rollerOf(this.tool), kind: kindOf(this.tool) }, 'x', okMat)
      : makePartMesh(this.tool as PartType, { x: 0, y: 0, z: 0, ...this.size(this.tool as PartType), rot: this.rot, up: this.up }, okMat)
    this.ghost.visible = false
    this.scene.add(this.ghost)
  }
  /** Points the ghost's top this way, rebuilding it if that changes which way it faces. */
  private face(up: Dir, spin: number | null = null): void {
    if (up === this.up && spin === this.spin) return
    this.up = up
    this.spin = spin
    this.makeGhost()
  }

  /** A see-through copy of everything in the clip, laid out from its lowest corner (the group's origin). */
  private clipGhost(clip: Clip): THREE.Group {
    const group = new THREE.Group()
    for (const c of clip.parts) group.add(makePartMesh(c.type, { ...c.box, rot: c.rot, up: c.up }, okMat))
    for (const w of clip.wheels) {
      const c = clip.parts[w.part], motor = { ...c.box, rot: c.rot, up: c.up }
      const wheel = shaftMesh(w, shaftAxis(motor), okMat, undefined, motor)
      const stacked = !w.teeth && clip.wheels.some((g) => g.teeth && g.part === w.part && g.side === w.side)
      wheel.position.copy(wheelCenter(motor, w.side, w.teeth, stacked ? STACK_U : 0, w.kind))
      group.add(wheel)
    }
    return group
  }

  private showGhost(at: THREE.Vector3, ok: boolean): void {
    if (this.tool === 'pi' && this.assembly.hasPi()) ok = false // a second Pi never fits (see Assembly.place)
    this.ghost.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.keepMaterial) o.material = ok ? okMat : badMat
    })
    this.ghost.position.copy(at)
    this.ghost.visible = true
  }

  private aim(e: PointerEvent): void {
    this.aimedBox = this.aimedId = null
    this.aimAt(e)
    this.onAimed(this.aimedBox, this.aimedId)
  }
  private aimAt(e: PointerEvent): void {
    this.lastMove = e
    this.target = this.wheelTarget = this.deleteTarget = this.pasteTarget = null
    this.ghost.visible = false
    this.glow.clear()
    if (!this.enabled) return
    if (this.tool === 'select') {
      // Inspect only: light up the part under the mouse. The Servo Pi and Motor Drivers light up their ports instead (see port-hover.ts).
      const id = this.pick(e)
      const type = this.assembly.parts.find((p) => p.id === id)?.type
      if (id !== null && !this.hoverTaken() && type !== 'pi' && type !== 'driver') this.glow.show(this.meshes.get(id)!)
      if (id !== null && type) this.aimedId = id
      return
    }
    if (this.tool === 'delete') {
      this.deleteTarget = this.pick(e)
      if (this.deleteTarget !== null) this.glow.show(this.meshes.get(this.deleteTarget)!, GLOW.danger)
      return
    }
    if (this.floorTool()) return // floor-tape.ts, course.ts and measure-tool.ts do these

    this.cast(e)    // Not recursive: hits only part blocks and the floor, never studs, shafts or wheels.
    const hit = this.raycaster.intersectObjects([...this.visibleMeshes(), this.floor], false)[0]
    if (!hit) return
    const part = hit.object.userData.part as Part | undefined
    const n = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld) // parts may be turned or tipped

    if (onShaft(this.tool)) {
      // A wheel or gear snaps onto the end of a motor or axle shaft: the face the shaft comes out of.
      if (!part || !isShaft(part.type)) return
      const axis = shaftAxis(part)
      const along = n[axis]
      const middle = (part[axis] + part[({ x: 'w', y: 'h', z: 'd' } as const)[axis]] / 2) * U
      const thin = isRod(part.type) || part.type === 'collar'
      if (!thin && Math.abs(along) < 0.5) return
      // A rod (or a collar on one) is thin: anywhere on it picks its nearer end.
      const side = thin ? (hit.point[axis] > middle ? 1 : -1) : along > 0 ? 1 : -1
      this.wheelTarget = { motorId: part.id, side }
      const teeth = teethOf(this.tool), big = this.tool === 'wheelBig', tread = this.tool === 'tread', kind = kindOf(this.tool)
      if (tread) turned(this.ghost, part) // a tread runs along its motor: turn the whole thing with it
      else this.ghost.children.forEach((c) => orient(c, axis))
      this.showGhost(wheelCenter(part, side, teeth, this.assembly.outset(part.id, side, teeth), kind), this.assembly.canAttachWheel(part.id, side, teeth, big, tread, kind))
      if (teeth) showHoverLabel(e, this.dom, kind === 'worm' ? 'Worm Gear' : kind === 'ujoint' ? 'Universal Joint' : kind === 'cam' ? 'Cam' : kind === 'crank' ? 'Crank' : kind ? `Pulley ${PULLEY_NAME[teeth]}` : `Gear ${teeth}T`, this.gearPreview(part.id, side, teeth, kind))
      else {
        const blocked = this.assembly.blockedBy(part.id, side, { big, tread })
        const name = big ? 'Large Wheel' : tread ? 'Tank Tread' : this.tool === 'omni' ? 'Omni Wheel' : this.tool === 'mecanum' ? 'Mecanum Wheel' : 'Wheel'
        if (tread && part.type !== 'motor' && part.type !== 'axle') showHoverLabel(e, this.dom, name, 'Tank Treads go on a Motor or an Axle')
        else if (blocked) showHoverLabel(e, this.dom, name, `It would cut into ${CATALOG[blocked.type].name} #${blocked.id}. Move it to the edge, or raise it`)
      }
      return
    }

    const type = this.tool as PartType
    if (isRod(type)) return this.aimRod(e, type, part, n, hit.point)
    if (type === 'collar') return this.aimCollar(e, part, hit.point)
    if (part && isRod(part.type)) { // 8 mm thick: nothing but a wheel or gear can hang on it
      showHoverLabel(e, this.dom, this.tool === 'paste' ? 'Paste' : CATALOG[type].name, 'Rods hold wheels and gears. Build on the Bars instead')
      return
    }
    if (this.under && this.tool !== 'paste') return this.aimUnder(e, type, part, hit.point)
    if (part && n.y < -0.5) return // the underside of a part: nothing goes there (Under, U, hangs parts there)
    const side = part && n.y < 0.5 ? n : null
    // On a wall: tipped parts (T), and any part aimed at a stood-up plate's studs, go flat against the face the cursor is on,
    // top pointing out of it, at the cursor's height. Snaps to the wall's stud grid (or layers, on a face without studs).
    const studWall = side && part && isStructure(part.type) && part.up === dirOf(side)
    if (side && part && this.tool !== 'paste' && canTip(type) && (this.tipped || studWall)) {
      const out = dirOf(side)!
      this.face(out, this.tipRot(type, out, this.turns))
      const size = this.size(type), a = AXES.indexOf(out[0] as Axis)
      const box = { x: 0, y: 0, z: 0, ...size }
      const key = ['x', 'y', 'z'] as const, dim = ['w', 'h', 'd'] as const
      for (const i of [0, 1, 2]) {
        const wallLo = part[key[i]], wallLen = part[dim[i]], mine = size[dim[i]]
        if (i === a) box[key[i]] = out[1] === '+' ? wallLo + wallLen : wallLo - mine
        else {
          const step = i === 1 && !studWall ? LAYER_U : STUD_U
          box[key[i]] = wallLo + step * Math.round((hit.point[key[i]] / U - mine / 2 - wallLo) / step)
        }
      }
      this.target = box
      const ok = this.assembly.canPlace(box)
      if (ok) this.aimedBox = box
      this.barHint(e, type)
      this.showGhost(partCenter(box), ok)
      return
    }

    // Snap the footprint to the stud grid, centered on the cursor. Aimed at a part's side, the new part goes right next to
    // that side instead. Then it drops onto the highest thing under its whole footprint (Assembly.restingY), so a plate aimed
    // between two bricks bridges them. Red when nothing fits. Tipped (T), it stands on its edge with its studs facing you.
    if (this.tool !== 'paste' && this.tipped && canTip(type)) {
      const up = SIDES[(SIDES.indexOf(this.facingCamera(hit.point)) + this.turns) % 4] // faces you; R turns it to face the next way
      this.face(up, this.tipRot(type, up))
    } else if (this.tool !== 'paste') this.face('y+')
    const from = !part ? 0 : side ? part.y : part.y + part.h // the layer the cursor points at
    const footprint = (w: number, d: number) => {
      let x = STUD_U * Math.round((hit.point.x / U - w / 2) / STUD_U), z = STUD_U * Math.round((hit.point.z / U - d / 2) / STUD_U)
      if (side && part) {
        if (side.x > 0.5) x = part.x + part.w
        if (side.x < -0.5) x = part.x - w
        if (side.z > 0.5) z = part.z + part.d
        if (side.z < -0.5) z = part.z - d
      }
      return { x, z }
    }
    if (this.tool === 'paste') {
      // The same, for the whole copy: its footprint centered on the cursor. Red where any part would end up inside another.
      const boxes = this.pasteClip!.parts.map((c) => c.box)
      const { x, z } = footprint(Math.max(...boxes.map((b) => b.x + b.w)), Math.max(...boxes.map((b) => b.z + b.d)))
      const y = this.assembly.pasteY(this.pasteClip!, x, z, from)
      if (y !== null) this.pasteTarget = { x, y, z }
      else if (this.assembly.hasPi() && this.pasteClip!.parts.some((c) => c.type === 'pi')) showHoverLabel(e, this.dom, 'Paste', 'A build has one Servo Pi: copy without it')
      this.showGhost(new THREE.Vector3(x * U, (y ?? from) * U, z * U), y !== null)
      return
    }
    const { w, h, d } = this.size(type)
    let { x, z } = footprint(w, d)
    // A thin stood-up part sits at the back of its stud square, facing in, so R walks it round all four sides (not two).
    const pad = (n: number) => (STUD_U - (n % STUD_U)) % STUD_U
    if (this.tipped && !side) { if (this.up === 'x-') x += pad(w); if (this.up === 'z-') z += pad(d) }
    let y = this.assembly.restingY({ x, y: from, z, w, h, d }, from)
    // Aimed at a surface just next to a part, a wide part (a Panel, a big Plate) would climb onto it: slide it off by whole
    // studs, still under the cursor, so it sits beside it on the surface aimed at.
    if (!side && y !== null && y > from) {
      const moves = [1, 2, 3, 4, 5, 6, 7].flatMap((n) => [[n, 0], [-n, 0], [0, n], [0, -n]].map(([i, k]) => [i * STUD_U, k * STUD_U]))
      const slid = moves.find(([dx, dz]) => Math.abs(dx) < w && Math.abs(dz) < d && this.assembly.restingY({ x: x + dx, y: from, z: z + dz, w, h, d }, from) === from)
      if (slid) { x += slid[0]; z += slid[1]; y = from }
    }
    // Beside a part, it stays beside it: it never jumps up onto something else its footprint reaches.
    if (side && part && y !== null && y >= part.y + part.h) y = null
    if (y === null && side) showHoverLabel(e, this.dom, CATALOG[type].name, 'No room beside it: something is in the way')
    else this.barHint(e, type)
    this.target = { x, y: y ?? from, z, w, h, d }
    if (y !== null) this.aimedBox = this.target
    this.showGhost(partCenter(this.target), y !== null)
  }

  /** Under: the part hangs below the one you point at (any face of it), upright, snapped to the stud grid under the cursor. */
  private aimUnder(e: PointerEvent, type: PartType, part: Part | undefined, at: THREE.Vector3): void {
    const name = CATALOG[type].name
    if (!part) { showHoverLabel(e, this.dom, name, 'Under is on: point at a part to hang this below it'); return }
    this.face('y+')
    const { w, h, d } = this.size(type)
    const box = { x: STUD_U * Math.round((at.x / U - w / 2) / STUD_U), y: part.y - h, z: STUD_U * Math.round((at.z / U - d / 2) / STUD_U), w, h, d }
    const ok = this.assembly.canPlace(box, type) && this.assembly.contactsOf(box).some((p) => p.id === part.id)
    this.target = box
    if (ok) this.aimedBox = box
    showHoverLabel(e, this.dom, `${name} under`, ok ? 'Hangs from its underside' : box.y < 0 ? 'No room above the floor: press Lift to raise your build' : 'No room under it here')
    this.showGhost(partCenter({ ...box, y: Math.max(0, box.y) }), ok)
  }

  private place(e: PointerEvent): void {
    if (!this.enabled || this.floorTool()) return
    if (this.tool === 'select') {
      const id = this.pick(e)
      if (e.shiftKey) { if (id !== null) this.toggleSelected(id) } // shift-click builds up a selection
      else {
        this.select(id === null ? [] : [id])
        if (id !== null) this.onSelect(id)
      }
      return
    }
    if (this.deleteTarget !== null) {
      const id = this.deleteTarget
      this.confirmDelete([id]).then((ok) => { if (ok && this.meshes.has(id)) this.deletePart(id) })
    } else if (this.pasteTarget && this.pasteClip) {
      // Stays in Paste, so you can place more copies; Esc or Select stops.
      const ids = this.assembly.paste(this.pasteClip, this.pasteTarget.x, this.pasteTarget.y, this.pasteTarget.z)
      if (ids) { this.reload(); this.select(ids) }
      if (this.lastMove) this.aim(this.lastMove)
    } else if (this.wheelTarget) {
      this.addWheel(this.wheelTarget.motorId, this.wheelTarget.side, teethOf(this.tool), this.tool === 'wheelBig', this.tool === 'tread', rollerOf(this.tool), kindOf(this.tool))
    } else if (this.target) {
      this.addPart(this.tool as PartType, this.target, this.rot, this.up)
    }
  }

  /**
   * A rod goes through the hole nearest the cursor, on the bar (or bracket leaf) face you point at: it sticks out of that
   * face by one grid step (room for a wheel or gear) and runs on through it, and through any bars lined up behind it.
   */
  private aimRod(e: PointerEvent, type: PartType, part: Part | undefined, n: THREE.Vector3, at: THREE.Vector3): void {
    const out = dirOf(n)
    // The row of holes on the face pointed at: a bar's, or a bracket leaf's (see holesOf).
    const row = part && out ? holesOf(part).find((h) => AXES[h.axis] === out[0]) : undefined
    const bar = row?.box, holeAxis = row && AXES[row.axis]
    if (!bar || !out || out[0] !== holeAxis) {
      showHoverLabel(e, this.dom, CATALOG[type].name, 'Point at a hole in a Bar or an Angle Bracket')
      return
    }
    const key = ['x', 'y', 'z'] as const, dim = ['w', 'h', 'd'] as const
    const a = AXES.indexOf(holeAxis), sign = out[1] === '+' ? 1 : -1, length = partSize(type).w
    const box = { x: 0, y: 0, z: 0, w: 1, h: 1, d: 1 }
    for (const i of [0, 1, 2]) {
      const lo = bar[key[i]], size = bar[dim[i]]
      if (i === a) {
        const face = sign > 0 ? lo + size : lo
        box[key[i]] = sign > 0 ? face + 1 - length : face - 1
        box[dim[i]] = length
      } else {
        const hole = Math.max(0, Math.min(size / STUD_U - 1, Math.floor((at[key[i]] / U - lo) / STUD_U))) // the stud under the cursor
        box[key[i]] = lo + hole * STUD_U + STUD_U / 2 - 0.5
      }
    }
    // Pointed at the face toward another bar, it crosses over to it instead: then it sticks out of this bar's back.
    const back = { ...box, [key[a]]: sign > 0 ? bar[key[a]] - 1 : bar[key[a]] + bar[dim[a]] + 1 - length }
    const holds = (b: Box) => (this.assembly.canPlace(b, type) ? this.assembly.rodThrough(b)!.length : 0)
    // A Panel or Bar lying on a plate: neither way fits (it would cut into the plate), so it starts flush with the far face
    // and sticks out of the one pointed at.
    const flush = { ...box, [key[a]]: sign > 0 ? bar[key[a]] : bar[key[a]] + bar[dim[a]] - length }
    if (holds(back) > holds(box)) Object.assign(box, back)
    if (holds(flush) > holds(box)) Object.assign(box, flush)
    this.face(a === 1 ? 'x+' : 'y+', a === 2 ? 1 : 0) // its own x (its length) along the hole
    this.target = box
    const through = this.assembly.rodThrough(box)
    const ok = this.assembly.canPlace(box, type)
    if (ok) this.aimedBox = box
    showHoverLabel(e, this.dom, CATALOG[type].name, ok ? `Goes through ${through!.map((b) => `${CATALOG[b.type].name} #${b.id}`).join(' and ')}`
      + (through!.length === 1 ? '. Line up another bar behind it to hold the rod at both ends' : '') : 'Something is in the way: a rod only goes through the holes of Bars and Angle Brackets')
    this.showGhost(partCenter(box), ok)
  }

  /** An Axle Collar clamps round a Rod: pointed anywhere on one, it goes at the step under the cursor. */
  private aimCollar(e: PointerEvent, part: Part | undefined, at: THREE.Vector3): void {
    const name = CATALOG.collar.name
    if (!part || !isRod(part.type)) return showHoverLabel(e, this.dom, name, 'Point at a Rod: it clamps on, and a gear or wheel goes against it')
    const key = ['x', 'y', 'z'] as const, dim = ['w', 'h', 'd'] as const
    const a = AXES.indexOf(shaftAxis(part)), box = { x: 0, y: 0, z: 0, w: 2, h: 2, d: 2 }
    for (const i of [0, 1, 2]) {
      if (i === a) { box[key[i]] = Math.max(part[key[i]], Math.min(part[key[i]] + part[dim[i]] - 1, Math.floor(at[key[i]] / U))); box[dim[i]] = 1 }
      else box[key[i]] = part[key[i]] + part[dim[i]] / 2 - 1 // round the rod's middle
    }
    this.face(a === 1 ? 'x+' : 'y+', a === 2 ? 1 : 0) // its own x along the rod, like the rod's
    this.target = box
    const ok = this.assembly.canPlace(box, 'collar')
    if (ok) this.aimedBox = box
    showHoverLabel(e, this.dom, name, ok ? `On ${CATALOG[part.type].name} #${part.id}: put a gear or wheel against it` : 'Something is in the way here')
    this.showGhost(partCenter(box), ok)
  }

  /** Placing a bar: the keys that shape it, right where the student is looking. */
  private barHint(e: PointerEvent, type: PartType): void {
    if (type === 'pi' && this.assembly.hasPi()) return showHoverLabel(e, this.dom, CATALOG.pi.name, 'A build has one Servo Pi, and it already has one')
    if (type.startsWith('bar')) showHoverLabel(e, this.dom, CATALOG[type].name, 'T stand up · R turn · On edge (button) lays it flat')
  }

  /** The sideways direction pointing back at the camera from here: a tipped part's studs face you. */
  private facingCamera(at: THREE.Vector3): Dir {
    const to = (this.camera as THREE.PerspectiveCamera).position.clone().sub(at)
    return Math.abs(to.x) > Math.abs(to.z) ? (to.x > 0 ? 'x+' : 'x-') : to.z > 0 ? 'z+' : 'z-'
  }

  /** Places a part and its mesh, if it fits. box: its size once turned (rot) and tipped (up). Also how a saved or starter build gets loaded. */
  addPart(type: PartType, box: Box, rot = 0, up?: Dir): Part | null {
    const size = worldSize(partSize(type), orientation(up, rot))
    if (size.w !== box.w || size.h !== box.h || size.d !== box.d) return null // e.g. a broken save file: the box doesn't match how it's turned
    const part = this.assembly.place(type, box, rot, up)
    if (!part) return null
    this.add(part.id, this.partMesh(part))
    return part
  }

  private partMesh(part: Part): THREE.Mesh {
    const mesh = makePartMesh(part.type, part, undefined, part.color)
    mesh.userData.part = part
    return mesh
  }
  private wheelMesh(wheel: Wheel): THREE.Object3D {
    const motor = this.assembly.parts.find((p) => p.id === wheel.motorId)!
    const mesh = shaftMesh(wheel, shaftAxis(motor), undefined, wheel.color, motor)
    mesh.position.copy(wheelCenter(motor, wheel.side, wheel.teeth, this.assembly.outset(motor.id, wheel.side, wheel.teeth), wheel.kind))
    return mesh
  }

  /** Moves wheels to where they sit now: outward when a gear joins their shaft end, back in when it goes. */
  private placeWheels(): void {
    for (const w of this.assembly.wheels) {
      const motor = this.assembly.parts.find((p) => p.id === w.motorId)!
      this.meshes.get(w.id)?.position.copy(wheelCenter(motor, w.side, w.teeth, this.assembly.outset(motor.id, w.side, w.teeth), w.kind))
      const mesh = this.meshes.get(w.id)
      if (mesh && w.roller === 'mecanum') setHand(mesh, mecanumHand(this.assembly, w))
    }
    this.drawBelts()
  }

  /** Each belt, drawn round its two pulleys. It hangs on the first pulley's shaft part, so it rides along with the robot. */
  private belts: THREE.Object3D[] = []
  private drawBelts(): void {
    for (const b of this.belts) { b.removeFromParent(); (b as THREE.Mesh).geometry.dispose() }
    this.belts = []
    for (const [a, b] of this.assembly.belts()) {
      const at = (w: Wheel) => wheelCenter(this.assembly.parts.find((p) => p.id === w.motorId)!, w.side, w.teeth, 0, w.kind)
      const shaft = this.assembly.parts.find((p) => p.id === a.motorId)!, holder = this.meshes.get(shaft.id)
      if (!holder) continue
      const belt = makeBeltMesh(at(a), gearRadius(a.teeth!) * U, at(b), gearRadius(b.teeth!) * U, shaftAxis(shaft))
      holder.updateMatrixWorld()
      belt.geometry.applyMatrix4(holder.matrixWorld.clone().invert())
      holder.add(belt)
      this.belts.push(belt)
    }
  }

  /** What a gear put here would do, in a line for the label on its ghost. */
  private gearPreview(shaftId: number, side: 1 | -1, teeth: Teeth, kind?: GearKind): string {
    const name = (id: number) => { const p = this.assembly.parts.find((q) => q.id === id)!; return `${CATALOG[p.type].name} #${p.id}` }
    if (this.assembly.wheels.some((w) => w.motorId === shaftId && w.side === side && w.teeth)) return 'This shaft end already has a gear on it'
    if (kind === 'worm' && this.assembly.wheels.some((w) => w.motorId === shaftId && w.side === side)) return 'A worm is long: take the wheel off this end first'
    const blocked = this.assembly.blockedBy(shaftId, side, { teeth, kind })
    if (blocked) return `It would cut into ${name(blocked.id)}. Raise the shaft on bricks, or move it to the edge`
    if (kind === 'cam' || kind === 'crank') return 'Spins with the shaft: put a Spring’s top against its edge, and each turn presses it in once'
    // Try it on a copy of the build, to see what it meshes with and how that changes each shaft's speed.
    const trial = new Trial()
    trial.load(this.assembly.snapshot())
    const gear = trial.attachWheel(shaftId, side, teeth, undefined, undefined, kind)!
    if (kind === 'ujoint') {
      const across = trial.ujointTurns(gear)[0]
      if (!across) return 'Not meeting a shaft yet: put a Rod across it (through a bar’s hole), its end against the joint'
      const drive = trial.driveOf(across.id)
      return `Turns ${name(across.id)} round the corner` + (drive && across.id !== drive.motor.id ? ` · ${ratioWords(drive.ratio)}` : '')
    }
    const partners = kind === 'pulley' ? [trial.beltedTo(gear)].filter((g) => !!g) : kind === 'worm' ? trial.wormTurns(gear) : trial.meshingWith(gear)
    if (!partners.length) return kind === 'pulley' ? 'No pulley in line with it yet: put one on a shaft beside, the same way out' : kind === 'worm' ? 'Not touching a gear: put a gear on a shaft across it, its teeth on the worm' : 'Not touching another gear'
    if (kind) {
      const other = partners[0].motorId, drive = trial.driveOf(other)
      return `${kind === 'pulley' ? 'Belted to' : 'Turns'} ${wheelName(partners[0])} #${partners[0].id}` + (drive && other !== drive.motor.id ? ` · ${name(other)} turns ${ratioWords(drive.ratio)}${drive.locked ? ' · holds with the power off' : ''}` : '')
    }
    const shafts = [shaftId, ...partners.map((g) => g.motorId)]
    const turned = shafts.map((id) => ({ id, drive: trial.driveOf(id) })).filter((s) => s.drive && s.drive.ratio !== 1)
    return `Meshes with ${partners.map((g) => `${wheelName(g)} #${g.id}`).join(', ')}`
      + turned.map((s) => ` · ${name(s.id)} turns ${ratioWords(s.drive!.ratio)}`).join('')
  }

  /** Puts a wheel (or a gear, given its teeth) on one end of a motor's or axle's shaft, if that end is free. */
  addWheel(motorId: number, side: 1 | -1, teeth?: Teeth, big?: boolean, tread?: boolean, roller?: Roller, kind?: GearKind): Wheel | null {
    const wheel = this.assembly.attachWheel(motorId, side, teeth, big, tread, kind)
    if (!wheel) return null
    if (roller && !teeth && !big && !tread) wheel.roller = roller
    this.placeWheels() // a new gear pushes a wheel on the same end outward
    this.add(wheel.id, this.wheelMesh(wheel))
    this.placeWheels() // and every Mecanum Wheel's rollers lean the right way for the X they now make
    return wheel
  }

  private add(id: number, mesh: THREE.Object3D): void {
    this.addMesh(id, mesh)
    this.onChange()
    if (this.lastMove) this.aim(this.lastMove) // refresh the ghost: it may now be blocked, or sit on the new part
  }

  private addMesh(id: number, mesh: THREE.Object3D): void {
    mesh.userData.id = id
    castShadows(mesh)
    this.scene.add(mesh)
    this.meshes.set(id, mesh)
  }
}

import * as THREE from 'three'
import { shaftAxis, type Assembly, type Box, type Part, type PartType } from '../parts/assembly'
import { CATALOG, STUD, makePartMesh, makeWheelMesh, orient, partCenter, wheelCenter } from '../parts/catalog'

export type Tool = PartType | 'wheel' | 'delete'

const okMat = new THREE.MeshStandardMaterial({ color: 0x44ff88, transparent: true, opacity: 0.45, depthWrite: false })
const badMat = new THREE.MeshStandardMaterial({ color: 0xff4444, transparent: true, opacity: 0.45, depthWrite: false })
const CLICK_PX = 5 // a press that moves farther than this is a camera drag, not a click

/** Shows a ghost where the chosen part would snap, and places it on click. */
export class BuildTool {
  tool: Tool = 'plate'
  rotated = false
  private enabled = true
  private ghost: THREE.Object3D = new THREE.Object3D()
  private target: Box | null = null
  private wheelTarget: { motorId: number; side: 1 | -1 } | null = null
  private deleteTarget: number | null = null
  private highlight = new THREE.Box3Helper(new THREE.Box3(), 0xff3b30) // red box around the part a click would delete
  private lastMove: PointerEvent | null = null
  private raycaster = new THREE.Raycaster()

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private dom: HTMLElement,
    private floor: THREE.Object3D,
    private assembly: Assembly,
    private meshes: Map<number, THREE.Object3D>,
    private onChange: () => void
  ) {
    this.highlight.visible = false
    scene.add(this.highlight)
    this.rebuildGhost()
    let down = { x: 0, y: 0 }
    dom.addEventListener('pointermove', (e) => this.aim(e))
    dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
    dom.addEventListener('pointerup', (e) => {
      if (e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < CLICK_PX) this.place()
    })
  }

  setTool(tool: Tool): void { this.tool = tool; this.rebuildGhost() }
  rotate(): void { this.rotated = !this.rotated; this.rebuildGhost() }
  setEnabled(on: boolean): void { this.enabled = on; this.ghost.visible = this.highlight.visible = false }

  private size(type: PartType): Pick<Box, 'w' | 'h' | 'd'> {
    const { w, h, d } = CATALOG[type]
    return this.rotated ? { w: d, h, d: w } : { w, h, d }
  }

  private rebuildGhost(): void {
    this.scene.remove(this.ghost)
    if (this.ghost instanceof THREE.Mesh) this.ghost.geometry.dispose()
    this.ghost = this.tool === 'delete' ? new THREE.Object3D()
      : this.tool === 'wheel' ? makeWheelMesh('x', okMat)
      : makePartMesh(this.tool, { x: 0, y: 0, z: 0, ...this.size(this.tool) }, okMat)
    this.ghost.visible = false
    this.scene.add(this.ghost)
    if (this.lastMove) this.aim(this.lastMove)
  }

  private showGhost(at: THREE.Vector3, ok: boolean): void {
    this.ghost.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.keepMaterial) o.material = ok ? okMat : badMat
    })
    this.ghost.position.copy(at)
    this.ghost.visible = true
  }

  private aim(e: PointerEvent): void {
    this.lastMove = e
    this.target = this.wheelTarget = this.deleteTarget = null
    this.ghost.visible = this.highlight.visible = false
    if (!this.enabled) return
    const r = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)

    if (this.tool === 'delete') {
      // Recursive, so wheels count too; walk up from the piece hit to the part or wheel it belongs to.
      const hit = this.raycaster.intersectObjects([...this.meshes.values()], true).find((h) => h.object instanceof THREE.Mesh)
      let o: THREE.Object3D | null = hit?.object ?? null
      while (o && o.userData.id === undefined) o = o.parent
      if (!o) return
      this.deleteTarget = o.userData.id
      this.highlight.box.setFromObject(o).expandByScalar(0.002)
      this.highlight.visible = true
      return
    }
    // Not recursive: hits only part blocks and the floor, never studs, shafts or wheels.
    const hit = this.raycaster.intersectObjects([...this.meshes.values(), this.floor], false)[0]
    if (!hit) return
    const part = hit.object.userData.part as Part | undefined
    const n = hit.face!.normal // build-mode parts aren't rotated, so local normals are world normals

    if (this.tool === 'wheel') {
      // Snap onto the end of a motor or axle shaft: the face the shaft comes out of.
      if (part?.type !== 'motor' && part?.type !== 'axle') return
      const axis = shaftAxis(part)
      const along = axis === 'x' ? n.x : n.z
      if (Math.abs(along) < 0.5) return
      const side = along > 0 ? 1 : -1
      this.wheelTarget = { motorId: part.id, side }
      this.ghost.children.forEach((c) => orient(c, axis))
      this.showGhost(wheelCenter(part, side), this.assembly.canAttachWheel(part.id, side))
      return
    }

    // Snap the part's footprint to the stud grid under the cursor, on the floor or a part's top face.
    if (hit.object !== this.floor && n.y < 0.5) return
    const { w, h, d } = this.size(this.tool)
    this.target = {
      x: Math.round(hit.point.x / STUD - w / 2),
      y: part ? part.y + part.h : 0,
      z: Math.round(hit.point.z / STUD - d / 2),
      w, h, d,
    }
    this.showGhost(partCenter(this.target), this.assembly.canPlace(this.target))
  }

  private place(): void {
    if (!this.enabled) return
    if (this.deleteTarget !== null) {
      for (const id of this.assembly.remove(this.deleteTarget)) {
        this.scene.remove(this.meshes.get(id)!)
        this.meshes.delete(id)
      }
      this.onChange()
      if (this.lastMove) this.aim(this.lastMove)
    } else if (this.wheelTarget) {
      const { motorId, side } = this.wheelTarget
      const wheel = this.assembly.attachWheel(motorId, side)
      if (!wheel) return
      const motor = this.assembly.parts.find((p) => p.id === motorId)!
      const mesh = makeWheelMesh(shaftAxis(motor))
      mesh.position.copy(wheelCenter(motor, side))
      this.add(wheel.id, mesh)
    } else if (this.target) {
      const part = this.assembly.place(this.tool as PartType, this.target)
      if (!part) return
      const mesh = makePartMesh(part.type, part)
      mesh.userData.part = part
      this.add(part.id, mesh)
    }
  }

  private add(id: number, mesh: THREE.Object3D): void {
    mesh.userData.id = id
    this.scene.add(mesh)
    this.meshes.set(id, mesh)
    this.onChange()
    if (this.lastMove) this.aim(this.lastMove) // refresh the ghost: it may now be blocked, or sit on the new part
  }
}

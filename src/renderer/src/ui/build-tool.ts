import * as THREE from 'three'
import type { Assembly, Box, Part, PartType } from '../parts/assembly'
import { CATALOG, STUD, makePartMesh, partCenter } from '../parts/catalog'

const okMat = new THREE.MeshStandardMaterial({ color: 0x44ff88, transparent: true, opacity: 0.45, depthWrite: false })
const badMat = new THREE.MeshStandardMaterial({ color: 0xff4444, transparent: true, opacity: 0.45, depthWrite: false })
const CLICK_PX = 5 // a press that moves farther than this is a camera drag, not a click

/** Shows a ghost where the chosen part would snap, and places it on click. */
export class BuildTool {
  type: PartType = 'plate'
  rotated = false
  private enabled = true
  private ghost = new THREE.Mesh()
  private target: Box | null = null
  private lastMove: PointerEvent | null = null
  private raycaster = new THREE.Raycaster()

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private dom: HTMLElement,
    private floor: THREE.Object3D,
    private assembly: Assembly,
    private meshes: Map<number, THREE.Mesh>,
    private onChange: () => void
  ) {
    this.rebuildGhost()
    let down = { x: 0, y: 0 }
    dom.addEventListener('pointermove', (e) => this.aim(e))
    dom.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
    dom.addEventListener('pointerup', (e) => {
      if (e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < CLICK_PX) this.place()
    })
  }

  setType(type: PartType): void { this.type = type; this.rebuildGhost() }
  rotate(): void { this.rotated = !this.rotated; this.rebuildGhost() }
  setEnabled(on: boolean): void { this.enabled = on; this.ghost.visible = false }

  private size(): Pick<Box, 'w' | 'h' | 'd'> {
    const { w, h, d } = CATALOG[this.type]
    return this.rotated ? { w: d, h, d: w } : { w, h, d }
  }

  private rebuildGhost(): void {
    this.scene.remove(this.ghost)
    this.ghost.geometry.dispose()
    this.ghost = makePartMesh({ x: 0, y: 0, z: 0, ...this.size() }, okMat)
    this.ghost.visible = false
    this.scene.add(this.ghost)
    if (this.lastMove) this.aim(this.lastMove)
  }

  /** Raycast to the floor or a part's top face, then snap the part's footprint to the stud grid under the cursor. */
  private aim(e: PointerEvent): void {
    this.lastMove = e
    this.target = null
    this.ghost.visible = false
    if (!this.enabled) return
    const r = this.dom.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = this.raycaster.intersectObjects([...this.meshes.values(), this.floor], false)[0]
    if (!hit) return
    const onFloor = hit.object === this.floor
    if (!onFloor && hit.face!.normal.y < 0.5) return // side or bottom face: nothing to snap onto
    const below = hit.object.userData.part as Part | undefined
    const { w, h, d } = this.size()
    this.target = {
      x: Math.round(hit.point.x / STUD - w / 2),
      y: onFloor ? 0 : below!.y + below!.h,
      z: Math.round(hit.point.z / STUD - d / 2),
      w, h, d,
    }
    const ok = this.assembly.canPlace(this.target)
    this.ghost.material = ok ? okMat : badMat
    this.ghost.children.forEach((s) => ((s as THREE.Mesh).material = this.ghost.material))
    this.ghost.position.copy(partCenter(this.target))
    this.ghost.visible = true
  }

  private place(): void {
    if (!this.enabled || !this.target) return
    const part = this.assembly.place(this.type, this.target)
    if (!part) return
    const mesh = makePartMesh(part, new THREE.MeshStandardMaterial({ color: CATALOG[part.type].color }))
    mesh.userData.part = part
    this.scene.add(mesh)
    this.meshes.set(part.id, mesh)
    this.onChange()
    if (this.lastMove) this.aim(this.lastMove) // the ghost now sits on the new part, or turns red
  }
}

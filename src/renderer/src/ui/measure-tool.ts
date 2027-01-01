import * as THREE from 'three'
import { U } from '../parts/catalog'
import { textTag } from './text-tag'

/**
 * 📏 Measure (a tool next to Select), like SolidWorks's: click a point on a part or the floor, then another, and a line
 * between them shows the distance in mm, with how far apart they are across (x), up (y) and along (z). Points snap to half
 * a grid step (4 mm), so face to face comes out exact. A third click starts a new measurement; another tool clears it.
 */
export function createMeasure(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement, meshes: Map<number, THREE.Object3D>, tool: () => string) {
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const mat = new THREE.MeshBasicMaterial({ color: 0x1e88e5, depthTest: false })
  const dots = [0, 1].map(() => Object.assign(new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), mat), { renderOrder: 10, visible: false }))
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x1e88e5, depthTest: false }))
  line.renderOrder = 10
  line.visible = false
  const tag = textTag(420)
  tag.sprite.visible = false
  for (const o of [...dots, line]) o.raycast = () => {}
  scene.add(...dots, line, tag.sprite)
  let start: THREE.Vector3 | null = null, done = false, down: [number, number] | null = null

  /** The snapped point under the mouse: on a part if one is there, else on the floor. */
  function pointAt(e: PointerEvent): THREE.Vector3 | null {
    const r = dom.getBoundingClientRect()
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
    const hit = ray.intersectObjects([...meshes.values()], true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible)?.point ?? ray.ray.intersectPlane(floor, new THREE.Vector3())
    return hit && hit.set(...(hit.toArray().map((v) => Math.round(v / (U / 2)) * (U / 2)) as [number, number, number]))
  }
  function show(a: THREE.Vector3, b: THREE.Vector3): void {
    dots[0].position.copy(a); dots[1].position.copy(b)
    dots[0].visible = dots[1].visible = line.visible = tag.sprite.visible = true
    line.geometry.setFromPoints([a, b])
    tag.sprite.position.copy(a).add(b).multiplyScalar(0.5)
    const mm = (v: number) => Math.round(Math.abs(v) * 1000)
    tag.set(`${mm(a.distanceTo(b))} mm  ·  x ${mm(b.x - a.x)} · y ${mm(b.y - a.y)} · z ${mm(b.z - a.z)}`, '#1e5fb4')
  }
  function clear(): void {
    start = null; done = false
    for (const o of [...dots, line, tag.sprite]) o.visible = false
  }

  dom.addEventListener('pointerdown', (e) => { if (e.button === 0 && tool() === 'measure') down = [e.clientX, e.clientY] })
  dom.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || tool() !== 'measure' || !down) return
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 // a drag turns the camera: not a click
    down = null
    const p = !moved && pointAt(e)
    if (!p) return
    if (!start || done) { clear(); start = p; dots[0].position.copy(p); dots[0].visible = true }
    else { show(start, p); done = true }
  })
  // Between the clicks, the line follows the mouse.
  dom.addEventListener('pointermove', (e) => { if (tool() === 'measure' && start && !done) { const p = pointAt(e); if (p) show(start, p) } })

  return {
    /** A different tool was picked: take the measurement down. */
    toolChanged(): void { if (tool() !== 'measure') clear() },
  }
}

import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { PINOUT, type PortInfo } from '../parts/servo-pi'
import { GLOW, Glow } from './glow'

/**
 * Hovering over a Servo Pi lights up the port, chip or pin under the mouse and shows what it is.
 * GPIO pins also say which motor (if any) your build connects to them.
 */
export function setupPortHover(scene: THREE.Scene, camera: THREE.Camera, dom: HTMLElement, assembly: Assembly,
  meshes: Map<number, THREE.Object3D>, isActive: () => boolean): void {
  const label = document.getElementById('hover-label')!
  const glow = new Glow(scene)
  const ray = new THREE.Raycaster()
  const mouse = new THREE.Vector2()

  const marker = new THREE.Mesh(undefined, GLOW.port)
  marker.matrixAutoUpdate = false
  marker.raycast = () => {}
  marker.visible = false
  scene.add(marker)
  const hide = () => { glow.clear(); label.hidden = true; marker.visible = false }
  dom.addEventListener('pointerleave', hide)
  dom.addEventListener('pointermove', (e) => {
    if (!isActive() || e.buttons) return hide() // not while dragging the camera or simulating
    const rect = dom.getBoundingClientRect()
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(mouse, camera)
    // Only the boards' models (the part's own invisible click box would always be hit first).
    const boards = assembly.parts.filter((p) => p.type === 'pi').flatMap((p) => meshes.get(p.id)?.visible ? meshes.get(p.id)!.children : [])
    const hit = ray.intersectObjects(boards, true).find((h) => h.object instanceof THREE.Mesh) // outlines are lines, which "hit" from far away
    let target: THREE.Object3D | null = hit?.object ?? null
    while (target && !target.userData.port) target = target.parent
    if (!target) return hide()
    const info = target.userData.port as PortInfo
    // A pin is too thin to see lit up, so its whole (invisible) pin-sized hit box is drawn as a blue cube.
    if (info.pin) {
      marker.geometry = (target as THREE.Mesh).geometry
      marker.matrix.copy(target.matrixWorld)
      marker.visible = true
    } else marker.visible = false
    glow.show(target, GLOW.port)
    label.innerHTML = ''
    label.append(Object.assign(document.createElement('b'), { textContent: info.name }),
      Object.assign(document.createElement('span'), { className: 'sub', textContent: info.pin ? pinUse(info.pin) ?? info.detail : info.detail }))
    label.style.left = `${e.clientX - rect.left}px`
    label.style.top = `${e.clientY - rect.top}px`
    label.hidden = false
  })

  /** "Used by TT Motor #2 (forward)" if a motor in the build uses this pin. */
  function pinUse(pin: number): string | null {
    const gpio = Number(PINOUT[pin].replace('GPIO', ''))
    for (const p of assembly.parts) {
      if (!p.pins) continue
      const role = p.pins.forward === gpio ? 'forward' : p.pins.backward === gpio ? 'backward' : null
      if (role) return `Used by ${CATALOG[p.type].name} #${p.id} (${role})`
    }
    return null
  }
}

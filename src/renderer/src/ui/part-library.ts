import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { PartType } from '../parts/assembly'
import { CATALOG, makePartMesh, makeWheelMesh } from '../parts/catalog'
import type { Tool } from './build-tool'

/** What the parts sidebar offers, in groups. Descriptions say what each part is for, in a few words. */
const GROUPS: { title: string; items: { tool: PartType | 'wheel'; name: string; desc: string }[] }[] = [
  { title: 'Structure', items: [
    { tool: 'plate', name: 'Plate', desc: '4×6 base' },
    { tool: 'beam', name: 'Beam', desc: '1×4, pin holes' },
  ] },
  { title: 'Motion', items: [
    { tool: 'motor', name: 'Motor', desc: 'spins a wheel' },
    { tool: 'wheel', name: 'Wheel', desc: 'snaps on a shaft' },
    { tool: 'axle', name: 'Axle', desc: 'free wheels' },
    { tool: 'caster', name: 'Caster', desc: 'lets robots turn' },
  ] },
  { title: 'Electronics', items: [
    { tool: 'pi', name: 'Servo Pi', desc: 'runs your code' },
  ] },
]

/** Builds the parts sidebar, with a little picture of each part rendered from its real 3D model. */
export function buildLibrary(container: HTMLElement, onPick: (tool: Tool) => void): void {
  const pictures = renderThumbnails(GROUPS.flatMap((g) => g.items.map((i) => i.tool)))
  for (const group of GROUPS) {
    container.append(Object.assign(document.createElement('div'), { className: 'library-group', textContent: group.title }))
    for (const item of group.items) {
      const card = document.createElement('button')
      card.className = 'part-card'
      card.dataset.part = item.tool
      card.title = item.tool === 'wheel' ? 'Wheel: hover a motor or axle shaft, then click' : `${CATALOG[item.tool].name}: click to pick, then click in the scene`
      card.append(
        Object.assign(document.createElement('img'), { src: pictures.get(item.tool)!, alt: '' }),
        Object.assign(document.createElement('span'), { className: 'name', textContent: item.name }),
        Object.assign(document.createElement('span'), { className: 'desc', textContent: item.desc })
      )
      card.addEventListener('click', () => onPick(item.tool))
      container.append(card)
    }
  }
}

/** Renders each part once, with the same studio lighting as the scene, into a small PNG. */
function renderThumbnails(tools: (PartType | 'wheel')[]): Map<string, string> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(2)
  renderer.setSize(128, 104)
  const scene = new THREE.Scene()
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
  const sun = new THREE.DirectionalLight(0xffffff, 1.4)
  sun.position.set(1, 2, 1.5)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera(30, 128 / 104, 0.001, 10)
  const out = new Map<string, string>()
  for (const tool of tools) {
    const object = tool === 'wheel'
      ? makeWheelMesh('x')
      : makePartMesh(tool, { x: 0, y: 0, z: 0, w: CATALOG[tool].w, h: CATALOG[tool].h, d: CATALOG[tool].d })
    // Center the part and back the camera off until it fits.
    const box = new THREE.Box3().setFromObject(object)
    object.position.sub(box.getCenter(new THREE.Vector3()))
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius
    camera.position.set(1, 0.75, 1.15).normalize().multiplyScalar(radius / Math.sin((camera.fov * Math.PI) / 360) * 0.95)
    camera.lookAt(0, 0, 0)
    scene.add(object)
    renderer.render(scene, camera)
    out.set(tool, renderer.domElement.toDataURL())
    scene.remove(object)
  }
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}

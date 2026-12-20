import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// A cartoon-style colored outline around a part: each of its meshes is drawn again, puffed out a little along
// its surface normals and seen only from behind, so a rim of color shows around the edges.
// The puffed copy uses smoothed normals (see shellGeometry), and is solid, not see-through: hard edges would split it
// into cracked, jagged pieces, and see-through copies overlapping (a plate's studs on its body) would show darker patches.
const vertexShader = `
  uniform float thickness;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thickness, 1.0);
  }`
const fragmentShader = `
  uniform vec3 color;
  void main() { gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  }`

export const glowMaterial = (color: number, thickness = 0.0013) => new THREE.ShaderMaterial({
  uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color(color) } },
  vertexShader, fragmentShader, side: THREE.BackSide,
})

// Ports are small boxes, where an outline barely shows, so they get a see-through blue coat drawn on top instead.
const portMaterial = new THREE.MeshBasicMaterial({ color: 0x2f6bff, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
// Teal: it stands out on blue plates, orange bricks and yellow motors alike (a blue outline vanished on blue plates).
export const GLOW = { hover: glowMaterial(0x2ee6c8), selected: glowMaterial(0x00b3a4, 0.0022), danger: glowMaterial(0xff5a5f), port: portMaterial as THREE.Material }

const smoothed = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()
/**
 * A copy of a shape whose corners are shared between faces, with normals averaged across them, so pushing it out along
 * its normals keeps it in one closed piece. Made once per shape and reused.
 */
function shellGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let s = smoothed.get(g)
  if (s) return s
  const bare = new THREE.BufferGeometry()
  bare.setAttribute('position', g.getAttribute('position'))
  if (g.index) bare.setIndex(g.index)
  s = mergeVertices(bare, 1e-6)
  s.computeVertexNormals()
  smoothed.set(g, s)
  return s
}

/** Shows a glow around one object at a time. Only for build mode: the glow doesn't follow moving parts. */
export class Glow {
  private group = new THREE.Group()
  private current: THREE.Object3D | null = null

  constructor(scene: THREE.Scene) { scene.add(this.group) }

  show(target: THREE.Object3D | null, material: THREE.Material = GLOW.hover): void {
    if (target === this.current && this.group.children[0]?.userData.material === material) return
    this.clear()
    if (!target) return
    this.current = target
    this.addShells(target, material)
  }

  /** Glow around several objects at once (a selection). */
  showAll(targets: THREE.Object3D[], material: THREE.Material): void {
    this.clear()
    for (const t of targets) this.addShells(t, material)
  }

  private addShells(target: THREE.Object3D, material: THREE.Material): void {
    target.updateWorldMatrix(true, true)
    target.traverse((m) => {
      if (!(m instanceof THREE.Mesh) || m instanceof THREE.InstancedMesh || !m.visible) return
      if ((m.material as THREE.Material).visible === false) return // e.g. the invisible click box around a motor
      const shell = new THREE.Mesh(shellGeometry(m.geometry), material)
      shell.matrixAutoUpdate = false
      shell.matrix.copy(m.matrixWorld)
      shell.userData.material = material
      shell.raycast = () => {} // never in the way of clicks
      this.group.add(shell)
    })
  }

  clear(): void { this.group.clear(); this.current = null }
}

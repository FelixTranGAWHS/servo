import * as THREE from 'three'

// A cartoon-style colored outline around a part: each of its meshes is drawn again, puffed out a little along
// its surface normals and seen only from behind, so a rim of color shows around the edges.
const vertexShader = `
  uniform float thickness;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thickness, 1.0);
  }`
const fragmentShader = `
  uniform vec3 color;
  void main() { gl_FragColor = vec4(color, 0.95); }`

export const glowMaterial = (color: number, thickness = 0.0013) => new THREE.ShaderMaterial({
  uniforms: { thickness: { value: thickness }, color: { value: new THREE.Color(color) } },
  vertexShader, fragmentShader, side: THREE.BackSide, transparent: true, depthWrite: false,
})

// Ports are small boxes, where an outline barely shows, so they get a see-through blue coat drawn on top instead.
const portMaterial = new THREE.MeshBasicMaterial({ color: 0x2f6bff, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
export const GLOW = { hover: glowMaterial(0x4f7cff), selected: glowMaterial(0x1f5bff, 0.0022), danger: glowMaterial(0xff5a5f), port: portMaterial as THREE.Material }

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
      const shell = new THREE.Mesh(m.geometry, material)
      shell.matrixAutoUpdate = false
      shell.matrix.copy(m.matrixWorld)
      shell.userData.material = material
      shell.raycast = () => {} // never in the way of clicks
      this.group.add(shell)
    })
  }

  clear(): void { this.group.clear(); this.current = null }
}

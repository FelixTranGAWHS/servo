import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { STUD, U, partSize } from '../parts/catalog'
import { props } from '../physics/sensors'
import type { Simulation } from '../physics/simulation'
import type { Item } from '../missions/story'

/** A parcel's size (m): a one-stud cube. And the colors a Color Sensor reads them as. */
const SIZE = STUD
const HEX: Record<string, number> = { red: 0xe53935, blue: 0x1e63d6, green: 0x2bbf4a, yellow: 0xf2c200 }

/**
 * A story's parcels: small colored boxes dropped onto the start (−z end) of the build's first Conveyor Belt while it plays.
 * They're loose physics bodies: the belt carries them, arms push them, and sensors see them.
 */
export function createParcels(scene: THREE.Scene) {
  const geo = new THREE.BoxGeometry(SIZE, SIZE, SIZE)
  // last: where it was when it went into its bin (it stays there for the story); off: how long it's been off the belt (s).
  const dropped: { mesh: THREE.Mesh; color: string; last: Item | null; off: number }[] = []
  const belt = (assembly: Assembly, meshes: Map<number, THREE.Object3D>) => {
    const part = assembly.parts.find((p) => p.type === 'conveyor')
    return part ? { part, mesh: meshes.get(part.id)! } : null
  }

  return {
    /** Takes every parcel away (Stop, or a new Play). */
    clear(): void {
      for (const { mesh } of dropped) { scene.remove(mesh); (mesh.material as THREE.Material).dispose() }
      dropped.length = 0
      props.length = 0
    },
    /** Drops the parcels that are due by time t (s), onto the belt's start end, just above it. Call every frame while playing. */
    update(sim: Simulation, drops: { t: number; color: string }[], t: number, dt: number, assembly: Assembly, meshes: Map<number, THREE.Object3D>): void {
      const b = belt(assembly, meshes)
      if (!b) return
      // A parcel a second off the belt goes into its bin, so fallen ones never pile up and block the belt.
      const now = this.items(assembly, meshes)
      dropped.forEach((p, i) => {
        if (p.last || now[i].up > -0.01) return
        p.off += dt
        if (p.off < 1) return
        p.last = now[i]
        sim.removeProp(p.mesh)
        p.mesh.visible = false
        props.splice(props.indexOf(p.mesh), 1)
      })
      for (let i = dropped.length; i < drops.length && drops[i].t <= t; i++) {
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: HEX[drops[i].color] ?? 0x888888, roughness: 0.7 }))
        mesh.castShadow = true
        const model = b.mesh.children[0]
        model.updateWorldMatrix(true, false)
        const size = partSize(b.part.type), d = (size.d * U) / 2
        // Its start end, in from the roller, a little above the belt.
        mesh.position.copy(model.localToWorld(new THREE.Vector3(0, (size.h * U) / 2 + SIZE / 2 + 0.005, -d + SIZE)))
        scene.add(mesh)
        sim.addProp(mesh, new THREE.Vector3(SIZE, SIZE, SIZE))
        dropped.push({ mesh, color: drops[i].color, last: null, off: 0 })
        props.push(mesh)
      }
    },
    /** Where each parcel is on the belt: along it from its start, across from its middle, and up from its top (m). */
    items(assembly: Assembly, meshes: Map<number, THREE.Object3D>): Item[] {
      const b = belt(assembly, meshes)
      if (!b) return []
      const model = b.mesh.children[0]
      model.updateWorldMatrix(true, false)
      const size = partSize(b.part.type), d = (size.d * U) / 2, h = (size.h * U) / 2 // its own length and height, however it's turned
      return dropped.map(({ mesh, color, last }) => {
        if (last) return last
        const at = model.worldToLocal(mesh.position.clone())
        return { color, along: at.z + d, across: at.x, up: at.y - h - SIZE / 2 }
      })
    },
  }
}

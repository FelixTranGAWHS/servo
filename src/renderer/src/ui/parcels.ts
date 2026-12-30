import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { STUD, U, partSize } from '../parts/catalog'
import { PROP } from '../missions/course'
import { props } from '../physics/sensors'
import type { Simulation } from '../physics/simulation'
import type { Crate, Item } from '../missions/story'

/** A parcel's size (m): a one-stud cube. And the colors a Color Sensor reads them as. */
const SIZE = STUD
const HEX: Record<string, number> = { red: 0xe53935, blue: 0x1e63d6, green: 0x2bbf4a, yellow: 0xf2c200, rock: 0x6e4a3a }

/**
 * A story's parcels: small colored boxes dropped onto the start (−z end) of the build's first Conveyor Belt while it plays.
 * They're loose physics bodies: the belt carries them, arms push them, and sensors see them.
 */
export function createParcels(scene: THREE.Scene) {
  const geo = new THREE.BoxGeometry(SIZE, SIZE, SIZE), ballGeo = new THREE.SphereGeometry(PROP.ball.radius, 24, 16)
  // last: where it was when it went into its bin (it stays there for the story); off: how long it's been off the belt (s).
  const dropped: { mesh: THREE.Mesh; color: string; last: Item | null; off: number }[] = []
  const belt = (assembly: Assembly, meshes: Map<number, THREE.Object3D>) => {
    const part = assembly.parts.find((p) => p.type === 'conveyor')
    return part ? { part, mesh: meshes.get(part.id)! } : null
  }

  // A story's crates: shown where they start while building, loose physics boxes from Play on. And the pad they go to.
  const crates: THREE.Mesh[] = []
  let staged = '', live = false
  const pad = new THREE.Mesh(new THREE.BoxGeometry(1, 0.003, 1), new THREE.MeshStandardMaterial({ color: 0x5fd47a, roughness: 0.9 })) // a thin tile: drawn flat on the mat it flickers
  pad.position.y = 0.0015
  pad.visible = false
  scene.add(pad)

  return {
    /** Takes every parcel away (Stop, or a new Play); crates go back to where they start. */
    clear(): void {
      for (const { mesh } of dropped) { scene.remove(mesh); (mesh.material as THREE.Material).dispose() }
      dropped.length = 0
      props.length = 0
      live = false
      staged = ''
    },
    /** Shows the story's crates where they start and its pad (none: hides them). Call every frame; it only rebuilds on a change. */
    stage(list: { x: number; z: number; color: string }[], spot: { x: number; z: number; size: number } | null): void {
      pad.visible = !!spot
      if (spot) { pad.position.x = spot.x; pad.position.z = spot.z; pad.scale.set(spot.size, 1, spot.size) }
      const key = JSON.stringify(list)
      if (live || key === staged) return
      staged = key
      for (const mesh of crates) { scene.remove(mesh); (mesh.material as THREE.Material).dispose() }
      crates.length = 0
      for (const c of list) {
        const ball = c.color === 'ball' // a story's ball (a white one, a course Ball's size) instead of a crate
        const mesh = new THREE.Mesh(ball ? ballGeo : geo, new THREE.MeshStandardMaterial({ color: ball ? 0xf4f4f0 : HEX[c.color] ?? 0x888888, roughness: 0.7 }))
        mesh.castShadow = true
        mesh.userData.ball = ball
        mesh.position.set(c.x, (ball ? PROP.ball.radius : SIZE / 2) + 0.0005, c.z)
        scene.add(mesh)
        crates.push(mesh)
      }
    },
    /** Play: the crates become loose physics boxes (once a run). */
    start(sim: Simulation): void {
      if (live) return
      live = true
      for (const mesh of crates) { if (mesh.userData.ball) sim.addCourseProp(mesh, 'ball'); else sim.addProp(mesh, new THREE.Vector3(SIZE, SIZE, SIZE)); props.push(mesh) }
    },
    /** Where each crate is now: the middle of its bottom (m), and whether a Claw holds it. */
    crates(sim: Simulation | null): Crate[] {
      return crates.map((m) => ({ x: m.position.x, y: m.position.y - (m.userData.ball ? PROP.ball.radius : SIZE / 2), z: m.position.z, held: !!sim?.isHeld(m) }))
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

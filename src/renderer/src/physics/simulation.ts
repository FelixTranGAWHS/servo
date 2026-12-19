import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { PHYSICS } from './config'
import { LAYER, STUD, partCenter } from '../parts/catalog'
import type { Assembly } from '../parts/assembly'

await RAPIER.init()

interface Link { mesh: THREE.Object3D; body: RAPIER.RigidBody; offset: THREE.Vector3 }

/** A physics run built from the assembly when Play is pressed; disposed on Stop. */
export class Simulation {
  private world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 })
  private links: Link[] = []

  constructor(assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0).setFriction(PHYSICS.floorFriction)
    )
    // Fixed-mated parts become ONE rigid body with a collider per part, not separate bodies held by joints:
    // it can't jitter apart, and Rapier works out the combined mass and center of mass itself.
    for (const group of assembly.groups()) {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic())
      for (const p of group) {
        const c = partCenter(p)
        const collider = RAPIER.ColliderDesc.cuboid((p.w * STUD) / 2, (p.h * LAYER) / 2, (p.d * STUD) / 2)
          .setTranslation(c.x, c.y, c.z)
          .setDensity(PHYSICS.partDensity)
          .setFriction(PHYSICS.partFriction)
          .setRestitution(PHYSICS.restitution)
        this.world.createCollider(collider, body)
        this.links.push({ mesh: meshes.get(p.id)!, body, offset: c })
      }
    }
  }

  // shortcut: one physics step per frame (assumes 60 fps; a 144 Hz monitor runs it 2.4x fast), add a fixed-timestep accumulator before milestone 3's drive tests.
  step(): void {
    this.world.step()
    for (const { mesh, body, offset } of this.links) {
      const q = body.rotation()
      mesh.quaternion.set(q.x, q.y, q.z, q.w)
      mesh.position.copy(offset).applyQuaternion(mesh.quaternion).add(body.translation() as THREE.Vector3)
    }
  }

  /** Frees the physics world and puts every part back where it was built. */
  dispose(): void {
    for (const { mesh, offset } of this.links) {
      mesh.position.copy(offset)
      mesh.quaternion.identity()
    }
    this.world.free()
  }
}

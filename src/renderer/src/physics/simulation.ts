import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { ELECTRIC, PHYSICS } from './config'
import { CASTER, GEAR, LAYER, U, WHEEL, axisVector, gearMass, partCenter, partMass, wheelCenter, wheelRadius } from '../parts/catalog'
import { gearRadius, isBattery, isRod, shaftAxis, type Assembly, type Part } from '../parts/assembly'

await RAPIER.init()

/**
 * The tire as a 128-sided solid, standing on y like Rapier's cylinders. Rapier's own cylinder touches a flat floor slightly
 * off-center, which keeps nudging a wheel round: a motor balanced on two wheels would roll away by itself.
 */
const tire = (radius: number) => new Float32Array(Array.from({ length: 128 }, (_, i) => {
  const a = (i / 128) * Math.PI * 2
  return [-1, 1].flatMap((y) => [Math.cos(a) * radius, (y * WHEEL.width) / 2, Math.sin(a) * radius])
}).flat())
const TIRE = tire(WHEEL.radius), BIG_TIRE = tire(WHEEL.bigRadius)

/** A mesh that follows a body. offset is the mesh's spot in the body's frame; home is where it was built, turned homeTurn. */
interface Link { mesh: THREE.Object3D; body: RAPIER.RigidBody; offset: THREE.Vector3; home: THREE.Vector3; homeTurn: THREE.Quaternion }

/** A physics run built from the assembly when Play is pressed; disposed on Stop. */
export class Simulation {
  private world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 })
  private links: Link[] = []
  /**
   * Every driven wheel's (or gear's) hinge, with the bodies on both sides of it (to measure how fast it turns), and its gear
   * ratio: it turns at ratio × the motor's speed, with the motor's torque ÷ ratio (1 straight on the motor or a coupled axle).
   */
  private motors: { joint: RAPIER.RevoluteImpulseJoint; motor: Part; ratio: number; chassis: RAPIER.RigidBody; wheel: RAPIER.RigidBody; axis: THREE.Vector3 }[] = []
  private leftover = 0 // seconds not yet simulated

  constructor(assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
    this.world.timestep = PHYSICS.timestep
    this.world.integrationParameters.numSolverIterations = PHYSICS.solverIterations
    this.world.integrationParameters.numInternalPgsIterations = PHYSICS.solverPasses
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0).setFriction(PHYSICS.floorFriction)
    )
    // Wheels can reach below the floor while building; raise everything so the lowest wheel just touches it.
    const casterBall = (p: Part) => partCenter(p).add(new THREE.Vector3(0, -LAYER / 2 - CASTER.drop + CASTER.radius, 0))
    const lowest = Math.min(
      0,
      ...assembly.wheels.filter((w) => !w.teeth).map((w) => { // gears never touch the floor
        const motor = partOf(assembly, w.motorId)
        return wheelCenter(motor, w.side, undefined, assembly.outset(w.motorId, w.side)).y - (shaftAxis(motor) === 'y' ? WHEEL.width / 2 : wheelRadius(w.big)) // a wheel lying flat reaches down half its width
      }),
      ...assembly.parts.filter((p) => p.type === 'caster').map((p) => casterBall(p).y - CASTER.radius)
    )
    const lift = 0.001 - lowest

    // Fixed-mated parts become ONE rigid body with a collider per part, not separate bodies held by joints:
    // it can't jitter apart, and Rapier works out the combined mass and center of mass itself.
    const bodyOf = new Map<number, RAPIER.RigidBody>()
    for (const group of assembly.groups()) {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, lift, 0).setCanSleep(false))
      for (const p of group) {
        const c = partCenter(p)
        const collider = RAPIER.ColliderDesc.cuboid((p.w * U) / 2, (p.h * U) / 2, (p.d * U) / 2)
          .setTranslation(c.x, c.y, c.z)
          .setFriction(PHYSICS.partFriction)
          .setRestitution(PHYSICS.restitution)
        // Batteries get their real mass (cells are dense); other parts the average plastic density.
        if (isBattery(p.type)) collider.setMass(partMass(p.type, p)); else collider.setDensity(PHYSICS.partDensity)
        this.world.createCollider(collider, body)
        if (p.type === 'caster') {
          // The ball is part of the robot's body (so it can poke through the plate without colliding with it).
          // shortcut: a frictionless sliding ball stands in for a rolling one; fine on flat floors, upgrade to a ball joint for slopes.
          const ball = casterBall(p)
          this.world.createCollider(
            RAPIER.ColliderDesc.ball(CASTER.radius).setTranslation(ball.x, ball.y, ball.z).setDensity(7800) // steel
              .setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
            body
          )
        }
        const mesh = meshes.get(p.id)!
        this.links.push({ mesh, body, offset: c, home: c, homeTurn: mesh.quaternion.clone() })
        bodyOf.set(p.id, body)
      }
    }

    // Each wheel (and gear) is its own body on a hinge (revolute joint) along its motor's or axle's shaft.
    const spun = new Set<number>()
    for (const w of assembly.wheels) {
      const motor = partOf(assembly, w.motorId)
      const c = wheelCenter(motor, w.side, w.teeth, assembly.outset(w.motorId, w.side, w.teeth))
      const axis = axisVector(shaftAxis(motor))
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y + lift, c.z).setCanSleep(false))
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis) // Rapier cylinders stand on y
      this.world.createCollider(
        w.teeth
          // A gear only turns: it touches nothing (collision groups 0), so even a big one can't drag on the floor or snag a
          // neighbor. Its teeth are faked: the gear ratio sets its speed (see Assembly.driveOf).
          ? RAPIER.ColliderDesc.cylinder(GEAR.width / 2, gearRadius(w.teeth) * U).setRotation(q).setMass(gearMass(w.teeth)).setCollisionGroups(0)
          : RAPIER.ColliderDesc.convexHull(w.big ? BIG_TIRE : TIRE)!
            .setRotation(q)
            .setDensity(PHYSICS.partDensity)
            .setFriction(PHYSICS.wheelFriction)
            .setRestitution(PHYSICS.restitution),
        body
      )
      // The chassis body's origin is the world origin (raised by lift), so the build-space point c is its local anchor.
      const joint = this.world.createImpulseJoint(
        RAPIER.JointData.revolute(c, { x: 0, y: 0, z: 0 }, axis), bodyOf.get(motor.id)!, body, true
      ) as RAPIER.RevoluteImpulseJoint
      joint.setContactsEnabled(false) // a wheel never collides with the robot it's mounted on
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased) // torque in real N·m, not scaled by mass
      // A wheel on a motor is driven by it; so is a wheel on a shaft a motor turns through a coupler or gears (Assembly.driveOf).
      // shortcut: each driven wheel gets the motor's full torque, so a motor driving 3 wheels is 3× too strong; split it when tuning to the real robot.
      const drive = assembly.driveOf(motor.id)
      if (drive) this.motors.push({ joint, motor: drive.motor, ratio: drive.ratio, chassis: bodyOf.get(motor.id)!, wheel: body, axis })
      else {
        // Axle wheels spin freely, but a real bearing has a little friction: without it a bump rolls the robot forever.
        joint.setMotorMaxForce(PHYSICS.axleFriction)
        joint.configureMotorVelocity(0, 1)
      }
      this.links.push({ mesh: meshes.get(w.id)!, body, offset: new THREE.Vector3(), home: c, homeTurn: new THREE.Quaternion() })
      // A rod is the wheel's axle, so its mesh turns with the wheel (its collider stays on the chassis).
      // shortcut: a rod with a wheel on each end follows the first one; fine while both turn together.
      const rod = isRod(motor.type) ? this.links.find((l) => l.mesh === meshes.get(motor.id)) : undefined
      if (rod && !spun.has(motor.id)) { spun.add(motor.id); rod.body = body; rod.offset = rod.home.clone().sub(c) }
    }
    this.setMotorPowers(() => 0)
  }

  /**
   * Sets each motor's power, from -1 (full reverse) to 1 (full forward), and the volts it gets (rated 6 V if not given).
   * Damping = stall / no-load speed gives a real DC motor's torque–speed line:
   * full torque when stalled, falling to zero at top speed. Both ends of that line scale with the voltage.
   * Positive power spins clockwise seen from the shaft's +x (or +z) end, which rolls away from the default camera.
   * Through gears (ratio r) the line becomes: r × the speed, torque ÷ r. A small gear turning a big one (r = 1/3) is slower
   * and stronger.
   */
  setMotorPowers(powerOf: (motor: Part) => number, voltsOf: (motor: Part) => number = () => ELECTRIC.motorRatedVolts): void {
    for (const { joint, motor, ratio } of this.motors) {
      const power = Math.max(-1, Math.min(1, powerOf(motor)))
      const scale = voltsOf(motor) / ELECTRIC.motorRatedVolts
      const r = Math.abs(ratio)
      if (power === 0 || scale <= 0) {
        // Unpowered: the gearbox holds the shaft still, until something pushes harder than its friction.
        joint.setMotorMaxForce(PHYSICS.motorGearFriction / r)
        joint.configureMotorVelocity(0, 1)
      } else {
        joint.setMotorMaxForce((PHYSICS.motorStallTorque * scale) / r)
        joint.configureMotorVelocity(-power * PHYSICS.motorNoLoadSpeed * scale * ratio, PHYSICS.motorStallTorque / (PHYSICS.motorNoLoadSpeed * r * r))
      }
    }
  }

  /**
   * How fast a motor's output shaft turns (rad/s, always ≥ 0): its driven wheels' spin relative to the robot, averaged.
   * Null if it turns no wheel. The power model uses it: a motor straining against a load draws more current.
   */
  motorSpeed(motorId: number): number | null {
    const mine = this.motors.filter((m) => m.motor.id === motorId)
    if (!mine.length) return null
    let sum = 0
    for (const { chassis, wheel, axis, ratio } of mine) {
      const q = chassis.rotation()
      const a = axis.clone().applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w))
      const w = wheel.angvel(), c = chassis.angvel()
      sum += Math.abs((w.x - c.x) * a.x + (w.y - c.y) * a.y + (w.z - c.z) * a.z) / Math.abs(ratio) // back to the motor's own speed
    }
    return sum / mine.length
  }

  /** The fastest any body moves (m/s): near 0 once the robot and everything it pushed have come to rest. */
  fastest(): number {
    return Math.max(0, ...[...new Set(this.links.map((l) => l.body))].map((b) => { const v = b.linvel(); return Math.hypot(v.x, v.y, v.z) }))
  }

  /** Advances physics by dt seconds of real time, in fixed steps so speed doesn't depend on the monitor. */
  step(dt: number): void {
    this.leftover += Math.min(dt, 0.1) // after a pause or a slow frame, don't try to catch up all at once
    while (this.leftover >= PHYSICS.timestep) {
      this.world.step()
      this.leftover -= PHYSICS.timestep
    }
    const turn = new THREE.Quaternion()
    for (const { mesh, body, offset, homeTurn } of this.links) {
      const q = body.rotation()
      turn.set(q.x, q.y, q.z, q.w)
      mesh.position.copy(offset).applyQuaternion(turn).add(body.translation() as THREE.Vector3)
      mesh.quaternion.copy(turn).multiply(homeTurn) // the body's turn on top of the way the part was built
    }
  }

  /** Frees the physics world and puts every part back where it was built. */
  dispose(): void {
    for (const { mesh, home, homeTurn } of this.links) {
      mesh.position.copy(home)
      mesh.quaternion.copy(homeTurn)
    }
    this.world.free()
  }
}

const partOf = (a: Assembly, id: number) => a.parts.find((p) => p.id === id)!

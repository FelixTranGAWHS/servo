import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
import { PROP, rampProfile, type PropKind } from '../missions/course'
import { ELECTRIC, PHYSICS } from './config'
import { jointsOf, strain, type Joint, type Push } from './strength'
import { BELT_ROLLER, CASTER, CLAW, GEAR, STROKE, camOutline, mecanumHand, TREAD, runTread, LAYER, U, WHEEL, axisVector, gearMass, partCenter, partMass, partQuaternion, wheelCenter, wheelRadius } from '../parts/catalog'
import { cellsOf, pinsOf, gearRadius, hasHorn, isBattery, isPivot, isSlider, isRack, isRod, shaftAxis, treadAxis, type Assembly, type Part } from '../parts/assembly'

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
/** A Tank Tread's rollers overlap (they're closer than their size), so they skip each other but touch everything else. */
const TREAD_GROUPS = (0x0002 << 16) | 0xfffd
/** Strain is measured every this many steps (10 a second), from half a second in (after the build settles on the floor). */
const STRAIN_EVERY = 12, STRAIN_FROM = 60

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
  private motors: { joint: RAPIER.UnitImpulseJoint; motor: Part; ratio: number; chassis: RAPIER.RigidBody; wheel: RAPIER.RigidBody; axis: THREE.Vector3; reach?: number; share?: number; locked?: boolean }[] = []
  /** Every Tank Tread's mesh (it rides on the robot), its middle roller and the robot, its shaft, and how far its links have run (m). */
  /** Each driven Omni or Mecanum Wheel: its tire slides freely; stepRollers grips it along its rollers' one way (hand 0 for omni). */
  private rollers: { wheel: RAPIER.RigidBody; chassis: RAPIER.RigidBody; axis: THREE.Vector3; hand: number }[] = []
  private treads: { mesh: THREE.Object3D; roller: RAPIER.RigidBody; chassis: RAPIER.RigidBody; axis: THREE.Vector3; run: number }[] = []
  /**
   * Every Servo Motor. angle and target are the horn's turn from where it was built (radians; built = 90°), and goal is
   * where the program wants it (null: no signal, so it goes limp). joint and horn (the body on it) are null when nothing
   * sits on the horn: then nothing holds it back, and the horn just follows the target. A jammed servo can't turn at all.
   */
  private servos: { part: Part; joint: RAPIER.RevoluteImpulseJoint | RAPIER.PrismaticImpulseJoint | null; base: RAPIER.RigidBody; horn: RAPIER.RigidBody | null; axis: THREE.Vector3; angle: number; target: number; goal: number | null; jammed: boolean; hornMesh: THREE.Object3D | null; free: boolean; spin: 'x' | 'y'; raw: number }[] = []
  /**
   * Every Conveyor Belt: its collider, the motor turning its roller (and the ratio), the belt's speed now (m/s, along the part's
   * own +z on top), and its cleats' mesh, slid to show it running.
   */
  private belts: { part: Part; body: RAPIER.RigidBody; collider: RAPIER.Collider; drive: { motor: Part; ratio: number } | null; speed: number; run: number; cleats: THREE.Object3D | null; spacing: number }[] = []
  /**
   * Every Claw: its body, its servo's angle now and the program's goal (degrees: 90 open, 0 shut, null limp), its jaws'
   * meshes, the gap they've closed to (each jaw's inside face from the middle, m), and the grip holding what it grabbed.
   */
  /** Course walls (for touchingWall), and every body that isn't the robot's: props and parcels. */
  private walls: RAPIER.Collider[] = []
  private loose = new Set<number>()
  private claws: { part: Part; body: RAPIER.RigidBody; angle: number; goal: number | null; jaws: THREE.Object3D[]; gap: number; grip: RAPIER.ImpulseJoint | null; held: RAPIER.RigidBody | null }[] = []
  private leftover = 0 // seconds not yet simulated
  /**
   * Each rigid body of the build's parts, with its cuts (see strength.ts) and how strained each is now (smoothed). Each part's
   * middle is in its body (as built), and area is its side facing +x (m², as built), for the wind.
   */
  private frames: { body: RAPIER.RigidBody; parts: { id: number; center: THREE.Vector3; kg: number; area: number }[]; colliders: RAPIER.Collider[]; joints: Joint[]; share: number[] }[] = []
  /**
   * A wind blowing toward +x (Pa): each part is pushed at its middle by its side's area, as built.
   * shortcut: the area doesn't turn with the build, and parts in front don't shelter those behind; fine for a tower standing up.
   */
  wind = 0
  /** Which part each build collider is, and where its middle is in its body (as built). */
  private owner = new Map<number, { part: number; offset: THREE.Vector3 }>()
  private steps = 0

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
        for (const cell of cellsOf(p)) { // one block, or a bracket's two leaves
          const at = partCenter(cell)
          const collider = RAPIER.ColliderDesc.cuboid((cell.w * U) / 2, (cell.h * U) / 2, (cell.d * U) / 2)
            .setTranslation(at.x, at.y, at.z)
            .setFriction(PHYSICS.partFriction)
            .setRestitution(PHYSICS.restitution)
          // Batteries, the Counterweight and the Standoff get their own mass (see partMass); other parts the average plastic density.
          if (isBattery(p.type) || p.type === 'weight' || p.type === 'standoff') collider.setMass(partMass(p.type, p)); else collider.setDensity(PHYSICS.partDensity)
          if (p.type === 'conveyor') collider.setFriction(PHYSICS.beltSlide).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          const made = this.world.createCollider(collider, body)
          this.owner.set(made.handle, { part: p.id, offset: at.clone() })
          if (p.type === 'conveyor') {
            const model = meshes.get(p.id)?.children[0]
            this.belts.push({ part: p, body, collider: made, drive: assembly.driveOf(p.id), speed: 0, run: 0, cleats: (model?.userData.belt as THREE.Object3D) ?? null, spacing: (model?.userData.spacing as number) ?? 1 })
          }
        }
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
      {
        const ids = new Set(group.map((p) => p.id))
        const centers = new Map(group.map((p) => [p.id, partCenter(p)]))
        const mates = assembly.mates.filter((m) => m.kind === 'fixed' && ids.has(m.a) && ids.has(m.b)).map((m) => {
          const a = group.find((p) => p.id === m.a)!, b = group.find((p) => p.id === m.b)!
          return { a: m.a, b: m.b, pins: pinsOf(a, b).map((pin) => new THREE.Vector3(pin.x, pin.y, pin.z).multiplyScalar(U)) }
        })
        const joints = jointsOf(centers, mates)
        const colliders: RAPIER.Collider[] = []
        for (let i = 0; i < body.numColliders(); i++) colliders.push(body.collider(i))
        const kg = (id: number) => colliders.filter((c) => this.owner.get(c.handle)?.part === id).reduce((s, c) => s + c.mass(), 0)
        this.frames.push({ body, parts: group.map((p) => ({ id: p.id, center: centers.get(p.id)!, kg: kg(p.id), area: p.h * p.d * U * U })), colliders, joints, share: joints.map(() => 0) })
      }
    }

    // Each wheel (and gear) is its own body on a hinge (revolute joint) along its motor's or axle's shaft.
    const spun = new Set<number>()
    for (const w of assembly.wheels) {
      const motor = partOf(assembly, w.motorId)
      const center = wheelCenter(motor, w.side, w.teeth, assembly.outset(w.motorId, w.side, w.teeth), w.kind)
      const axis = axisVector(shaftAxis(motor)), chassis = bodyOf.get(motor.id)!
      // A Tank Tread is three hidden wheels in a row along its motor, each with a third of the motor's torque: the loop of
      // links round them is only drawn (real track links shake apart in physics). It turns by skidding, like a real tank.
      const along = w.tread ? axisVector(treadAxis(motor)) : null
      const rollers = along ? [0, -1, 1].map((k) => center.clone().addScaledVector(along, k * TREAD.spread)) : [center]
      for (const [n, c] of rollers.entries()) {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y + lift, c.z).setCanSleep(false))
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis) // Rapier cylinders stand on y
      // A Cam or Crank is solid: its edge presses what's beside it (a Spring's top). Its shape turned the way its mesh is (orient).
      const camQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(shaftAxis(motor) === 'z' ? Math.PI / 2 : 0, 0, shaftAxis(motor) === 'x' ? Math.PI / 2 : 0))
      const cam = w.kind === 'cam' || w.kind === 'crank' ? new Float32Array(camOutline(w.kind).flatMap(([u, v]) => [-1, 1].flatMap((s) => [u, (s * GEAR.width) / 2, v]))) : null
      this.world.createCollider(
        cam ? RAPIER.ColliderDesc.convexHull(cam)!.setRotation(camQ).setMass(gearMass(24)).setFriction(PHYSICS.camFriction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        : w.teeth
          // A gear only turns: it touches nothing (collision groups 0), so even a big one can't drag on the floor or snag a
          // neighbor. Its teeth are faked: the gear ratio sets its speed (see Assembly.driveOf).
          ? RAPIER.ColliderDesc.cylinder(GEAR.width / 2, gearRadius(w.teeth) * U).setRotation(q).setMass(gearMass(w.teeth)).setCollisionGroups(0)
          : RAPIER.ColliderDesc.convexHull(w.big ? BIG_TIRE : TIRE)!
            .setRotation(q)
            .setDensity(PHYSICS.partDensity)
            .setFriction(w.roller ? 0 : PHYSICS.wheelFriction).setFrictionCombineRule(w.roller ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average)
            .setRestitution(PHYSICS.restitution)
            .setCollisionGroups(along ? TREAD_GROUPS : 0xffffffff),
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
      if (drive) this.motors.push({ joint, motor: drive.motor, ratio: drive.ratio, chassis: bodyOf.get(motor.id)!, wheel: body, axis, share: 1 / rollers.length, locked: drive.locked })
      if (drive && w.roller) this.rollers.push({ wheel: body, chassis, axis, hand: w.roller === 'mecanum' ? mecanumHand(assembly, w) : 0 })
      else {
        // Axle wheels spin freely, but a real bearing has a little friction: without it a bump rolls the robot forever.
        joint.setMotorMaxForce(PHYSICS.axleFriction)
        joint.configureMotorVelocity(0, 1)
      }
      if (along && n === 0) { // the middle roller: the tread's mesh rides on the robot, its links turned by this roller
        const mesh = meshes.get(w.id)!
        this.links.push({ mesh, body: chassis, offset: c, home: c, homeTurn: mesh.quaternion.clone() })
        this.treads.push({ mesh, roller: body, chassis, axis, run: 0 })
      }
      if (along) continue
      this.links.push({ mesh: meshes.get(w.id)!, body, offset: new THREE.Vector3(), home: c, homeTurn: new THREE.Quaternion() })
      // A rod is the wheel's axle, so its mesh turns with the wheel (its collider stays on the chassis).
      // shortcut: a rod with a wheel on each end follows the first one; fine while both turn together.
      const rod = isRod(motor.type) ? this.links.find((l) => l.mesh === meshes.get(motor.id)) : undefined
      if (rod && !spun.has(motor.id)) { spun.add(motor.id); rod.body = body; rod.offset = rod.home.clone().sub(c) }
      }
    }
    // Each Servo Motor's horn: a hinge along the servo's up, at the middle of its top face, between the servo's body and the
    // body of what's built on the horn (see Assembly.groups). Its motor is told to go to an angle, not to spin.
    // A Turntable's top turns the same way, freely; a Hinge's leaf turns about the pin along its back edge (the part's own x).
    const jammed = new Set(assembly.jammedPivots().map((p) => p.id))
    for (const part of assembly.parts.filter((p) => isPivot(p.type))) {
      const base = bodyOf.get(part.id)!, turn = partQuaternion(part), hinge = part.type === 'hinge', free = !hasHorn(part.type)
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(turn).round()
      const axis = hinge ? new THREE.Vector3(1, 0, 0).applyQuaternion(turn).round() : up
      const model = meshes.get(part.id)?.children[0]
      const pin = model?.userData.leaf ? (model.userData.leaf as THREE.Object3D).position.clone() : null // the hinge's pin, in its own frame
      const pivot = hinge && pin ? pin.applyQuaternion(turn).add(partCenter(part))
        : partCenter(part).addScaledVector(up, (Math.abs(up.dot(new THREE.Vector3(part.w, part.h, part.d))) * U) / 2)
      const on = assembly.onServoHorn(part.id)[0]
      let horn = on !== undefined && !jammed.has(part.id) ? bodyOf.get(on)! : null
      let joint: RAPIER.RevoluteImpulseJoint | RAPIER.PrismaticImpulseJoint | null = null
      if (isSlider(part.type) && !jammed.has(part.id)) {
        // Its top slides along its up. With nothing built on it, the top is a thin body of its own, so a Solenoid can kick a ball.
        const stroke = STROKE[part.type as 'actuator' | 'solenoid' | 'spring']
        if (!horn) {
          const half = new THREE.Vector3(part.w, part.h, part.d).multiplyScalar(U * 0.4) // a little inside its sides
          half.setComponent(up.x ? 0 : up.y ? 1 : 2, 0.002)
          const at = pivot.clone().addScaledVector(up, -0.002)
          horn = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, lift, 0).setCanSleep(false))
          this.world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(at.x, at.y, at.z).setMass(0.02).setFriction(PHYSICS.partFriction), horn)
        }
        joint = this.world.createImpulseJoint(RAPIER.JointData.prismatic(pivot, pivot, up), base, horn, true) as RAPIER.PrismaticImpulseJoint
        joint.setContactsEnabled(false)
        joint.configureMotorModel(RAPIER.MotorModel.ForceBased)
        if (part.type === 'spring') { // built at rest, out: it presses in, and its spring pushes it back
          joint.setLimits(-stroke, 0)
          joint.configureMotorPosition(0, PHYSICS.springStiffness, PHYSICS.springDamping)
          joint.setMotorMaxForce(PHYSICS.springStiffness * stroke * 2)
        } else joint.setLimits(0, stroke)
      } else if (horn) {
        joint = this.world.createImpulseJoint(RAPIER.JointData.revolute(pivot, pivot, axis), base, horn, true) as RAPIER.RevoluteImpulseJoint
        joint.setContactsEnabled(false) // the horn's load rests on the servo's top: that mustn't drag
        joint.configureMotorModel(RAPIER.MotorModel.ForceBased) // torque in real N·m, not scaled by mass
        if (part.type === 'servo') joint.setLimits(-Math.PI / 2, Math.PI / 2) // 0° to 180°
        if (hinge) joint.setLimits(-Math.PI, 0) // from shut (lying on it) up and over, flat the other side
      }
      const hornMesh = ((hinge ? model?.userData.leaf : model?.userData.horn) as THREE.Object3D | undefined) ?? null
      this.servos.push({ part, joint, base, horn, axis, angle: 0, target: 0, goal: null, jammed: jammed.has(part.id), hornMesh, free, spin: hinge ? 'x' : 'y', raw: 0 })
    }
    // Each Rack its gear meshes with slides on a straight track (a prismatic joint) along its length, against the body that
    // holds the gear's shaft. The gear's spin pushes it: speed = spin × the gear's radius, force = torque ÷ the radius (the
    // teeth are faked, like gears'). End stops keep the gear on the rack.
    const stuck = new Set(assembly.jammedRacks().map((p) => p.id))
    for (const rack of assembly.parts.filter((p) => isRack(p.type) && !stuck.has(p.id))) {
      const gear = assembly.rackGear(rack)
      if (!gear) continue
      const shaft = partOf(assembly, gear.motorId), reach = gearRadius(gear.teeth!) * U
      const c = wheelCenter(shaft, gear.side, gear.teeth, assembly.outset(gear.motorId, gear.side, gear.teeth))
      const a = axisVector(shaftAxis(shaft)), turn = partQuaternion(rack)
      const toRack = new THREE.Vector3(0, -1, 0).applyQuaternion(turn).round() // from the gear in to the teeth
      const slide = a.clone().cross(toRack) // the way the teeth move when the gear turns forward about a
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(turn).round(), half = (Math.abs(along.dot(new THREE.Vector3(rack.w, rack.h, rack.d))) * U) / 2
      const offset = partCenter(rack).sub(c).dot(slide) // the rack's middle, past the gear along the slide
      const joint = this.world.createImpulseJoint(RAPIER.JointData.prismatic(c, c, slide), bodyOf.get(shaft.id)!, bodyOf.get(rack.id)!, true) as RAPIER.PrismaticImpulseJoint
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased) // contacts stay on: the rack rests on (and slides over) what it was put on
      joint.setLimits(-half - offset, half - offset) // from one end of the teeth to the other under the gear
      const drive = assembly.driveOf(shaft.id)
      if (drive) this.motors.push({ joint, motor: drive.motor, ratio: drive.ratio, chassis: bodyOf.get(shaft.id)!, wheel: bodyOf.get(rack.id)!, axis: slide, reach, locked: drive.locked })
      else { joint.setMotorMaxForce(PHYSICS.axleFriction / reach); joint.configureMotorVelocity(0, 1) }
    }
    for (const part of assembly.parts.filter((p) => p.type === 'claw')) {
      const jaws = (meshes.get(part.id)?.children[0]?.userData.jaws as THREE.Object3D[] | undefined) ?? []
      this.claws.push({ part, body: bodyOf.get(part.id)!, angle: 90, goal: null, jaws, gap: CLAW.open, grip: null, held: null })
    }
    this.setMotorPowers(() => 0)
    this.setServos(() => null)
  }

  /**
   * Where each Servo Motor's program wants its horn, in degrees (0–180), or null for no signal (no program, or no power):
   * then it goes limp and only its gears' friction holds it.
   */
  setServos(goalOf: (servo: Part) => number | null): void {
    for (const c of this.claws) c.goal = goalOf(c.part)
    for (const s of this.servos) {
      if (s.free) continue // a Turntable or Hinge has no motor
      const deg = goalOf(s.part)
      if (isSlider(s.part.type)) { // how far out it should be (m): an Actuator's pulse sets that (no pulse: its screw holds it); a Solenoid is out while its pin is on
        const stroke = STROKE[s.part.type as 'actuator' | 'solenoid']
        s.goal = s.part.type === 'solenoid' ? (deg ? stroke : 0) : deg === null ? null : (Math.max(0, Math.min(180, deg)) / 180) * stroke
        continue
      }
      // A Continuous Servo's goal is a speed (rad/s), a Stepper's the steps it should be at (as an angle), a Servo's an angle.
      s.goal = deg === null ? null : s.part.type === 'servo360' ? ((Math.max(0, Math.min(180, deg)) - 90) / 90) * PHYSICS.spinServoSpeed
        : s.part.type === 'stepper' ? (Math.round(deg) * 2 * Math.PI) / PHYSICS.stepsPerTurn
        : ((Math.max(0, Math.min(180, deg)) - 90) * Math.PI) / 180
    }
  }

  /** How far a Linear Actuator's or Solenoid's top is out, 0 (in) to 1 (all the way out). */
  slideOut(id: number): number {
    const s = this.servos.find((v) => v.part.id === id)
    return s && isSlider(s.part.type) ? s.angle / STROKE[s.part.type as 'actuator' | 'solenoid' | 'spring'] : 0
  }

  /** The servo's horn angle right now (degrees, 0–180: 90 is how it was built). */
  servoAngle(id: number): number | null {
    const s = this.servos.find((v) => v.part.id === id)
    return s ? 90 + (s.angle * 180) / Math.PI : null
  }

  /**
   * How hard the servo pushes, 0–1: how far the horn is from where its feedback loop wants it, as a share of the gap that
   * takes all its torque. 1 is stalled (or a load too heavy to hold). It sets the servo's current (see power.ts).
   */
  servoEffort(id: number): number {
    const s = this.servos.find((v) => v.part.id === id)
    if (!s || s.goal === null) return 0
    if (s.jammed) return s.goal === 0 ? 0 : 1
    if (s.part.type === 'servo360') return Math.abs(s.goal) / PHYSICS.spinServoSpeed
    if (s.part.type === 'solenoid') return s.goal > 0 ? 1 : 0 // shortcut: its coil counted as a stalled servo's current (about 1 A)
    if (s.part.type === 'actuator') return Math.abs(s.goal - s.angle) > 0.0005 ? 1 : 0 // it draws while it moves
    if (s.part.type === 'stepper') return Math.min(1, 0.3 + (Math.abs(s.target - s.angle) * PHYSICS.stepperGain * PHYSICS.servoDamping) / PHYSICS.stepperTorque) // its coils hold even standing still
    return Math.min(1, (Math.abs(s.target - s.angle) * PHYSICS.servoStiffness) / PHYSICS.servoTorque)
  }

  /** Servo Motors that can't turn because what's on their horn is also fixed to their own side of the build. */
  jammedServos(): Part[] { return this.servos.filter((s) => s.jammed).map((s) => s.part) }

  /** One physics step of each servo's feedback loop: the target walks toward the goal at the servo's speed, and the joint follows it. */
  private stepServos(dt: number): void {
    for (const s of this.servos) {
      if (s.jammed || s.part.type === 'spring') continue // a Spring's joint is set once: it just springs
      if (isSlider(s.part.type)) {
        const actuator = s.part.type === 'actuator'
        if (s.goal !== null) {
          const step = PHYSICS.actuatorSpeed * dt
          s.target = !actuator || Math.abs(s.goal - s.target) <= step ? s.goal : s.target + Math.sign(s.goal - s.target) * step
        }
        if (s.joint) {
          s.joint.setMotorMaxForce(actuator ? PHYSICS.actuatorForce : s.target > 0 ? PHYSICS.solenoidForce : PHYSICS.solenoidSpring)
          s.joint.configureMotor(s.target, 0, PHYSICS.slideStiffness, PHYSICS.slideDamping)
        } else s.angle = s.target
        continue
      }
      const spins = s.part.type === 'servo360', stepper = s.part.type === 'stepper'
      if ((spins || stepper) && s.goal !== null) {
        // These spin past ±180°, which Rapier's angle target can't follow: drive a speed instead, from the unwrapped angle.
        const rate = (PHYSICS.stepperRate * 2 * Math.PI) / PHYSICS.stepsPerTurn, step = rate * dt
        let speed = s.goal
        if (stepper) {
          const feed = Math.abs(s.goal - s.target) > step ? Math.sign(s.goal - s.target) * rate : 0
          s.target = feed ? s.target + Math.sign(s.goal - s.target) * step : s.goal
          speed = feed + PHYSICS.stepperGain * (s.target - s.angle)
        }
        if (s.joint) {
          s.joint.setMotorMaxForce(stepper ? PHYSICS.stepperTorque : PHYSICS.spinServoTorque)
          s.joint.configureMotorVelocity(speed, PHYSICS.servoDamping)
        } else s.angle = stepper ? s.target : s.angle + speed * dt // nothing on it: nothing holds it back
        continue
      }
      if (s.goal !== null) {
        const step = PHYSICS.servoSpeed * dt
        const speed = Math.abs(s.goal - s.target) > step ? Math.sign(s.goal - s.target) * PHYSICS.servoSpeed : 0
        s.target = Math.abs(s.goal - s.target) > step ? s.target + Math.sign(s.goal - s.target) * step : s.goal
        if (s.joint) {
          s.joint.setMotorMaxForce(PHYSICS.servoTorque)
          s.joint.configureMotor(s.target, speed, PHYSICS.servoStiffness, PHYSICS.servoDamping)
        }
      } else if (s.joint) {
        s.target = s.angle // limp: when a signal comes back, it starts from where the horn is
        s.joint.setMotorMaxForce(s.free ? PHYSICS.hingeFriction : PHYSICS.servoFriction)
        s.joint.configureMotorVelocity(0, 1)
      } else s.target = s.angle
      if (!s.joint) s.angle = s.target // nothing on the horn: nothing holds it back
    }
  }

  /** The horn's turn relative to the servo, from the two bodies' rotations, about the servo's axis (in the servo body's frame). */
  private measureServos(): void {
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()
    for (const s of this.servos) {
      if (isSlider(s.part.type)) { // how far its top is out: the two bodies started together, so it's their gap along its up
        if (s.horn) {
          const a = s.base.rotation(), pa = s.base.translation(), pb = s.horn.translation()
          qa.set(a.x, a.y, a.z, a.w).invert()
          s.angle = new THREE.Vector3(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z).applyQuaternion(qa).dot(s.axis)
        }
        if (s.hornMesh) s.hornMesh.position.y = (s.hornMesh.userData.home ??= s.hornMesh.position.y) + s.angle
        const coil = s.part.type === 'spring' ? (s.hornMesh?.parent?.userData.coil as THREE.Object3D | undefined) : undefined
        if (coil) coil.scale.y = 1 + s.angle / (s.hornMesh!.userData.home - coil.position.y) // it squashes as its top comes down
        continue
      }
      if (s.horn) {
        const a = s.base.rotation(), b = s.horn.rotation()
        qa.set(a.x, a.y, a.z, a.w); qb.set(b.x, b.y, b.z, b.w)
        const rel = qa.invert().multiply(qb) // horn in the servo's frame
        let raw = 2 * Math.atan2(rel.x * s.axis.x + rel.y * s.axis.y + rel.z * s.axis.z, rel.w)
        if (raw > Math.PI) raw -= 2 * Math.PI
        if (raw < -Math.PI) raw += 2 * Math.PI
        if (s.part.type === 'servo360' || s.part.type === 'stepper') { // these keep count of whole turns
          let d = raw - s.raw
          if (d > Math.PI) d -= 2 * Math.PI
          if (d < -Math.PI) d += 2 * Math.PI
          s.angle += d
        } else s.angle = raw
        s.raw = raw
      }
      if (s.hornMesh) s.hornMesh.rotation[s.spin] = s.angle // drawn the part's own way up: its y (or a hinge's x) is the axis
    }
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
    // A belt's roller turns like a driven wheel's would with no load; its top moves at that spin × the roller's radius.
    // shortcut: what rides the belt doesn't slow its motor; fine for light boxes, upgrade to a roller body for heavy loads.
    for (const b of this.belts) {
      const power = b.drive ? Math.max(-1, Math.min(1, powerOf(b.drive.motor))) : 0, scale = b.drive ? Math.max(0, voltsOf(b.drive.motor) / ELECTRIC.motorRatedVolts) : 0
      // The roller drives the belt's under side, so its top runs the other way to the roller's top: a motor's forward runs it +z.
      b.speed = b.drive ? power * PHYSICS.motorNoLoadSpeed * scale * b.drive.ratio * BELT_ROLLER : 0
    }
    for (const { joint, motor, ratio, reach = 1, share = 1, locked } of this.motors) {
      const power = Math.max(-1, Math.min(1, powerOf(motor)))
      const scale = voltsOf(motor) / ELECTRIC.motorRatedVolts
      const r = Math.abs(ratio)
      // A rack's slide is the gear's spin times its radius (reach, m): speed × reach, force ÷ reach.
      if (power === 0 || scale <= 0) {
        // Unpowered: the gearbox holds the shaft still, until something pushes harder than its friction. Behind a worm, it holds.
        const hold = locked ? (PHYSICS.wormHold * share) / reach : (PHYSICS.motorGearFriction * share) / r / reach
        joint.setMotorMaxForce(hold)
        joint.configureMotorVelocity(0, locked ? hold / 0.005 : 1) // a worm pushes back with all its hold by 5 mm/s (or 5 mrad/s) of creep
      } else {
        joint.setMotorMaxForce((PHYSICS.motorStallTorque * scale * share) / r / reach)
        joint.configureMotorVelocity(-power * PHYSICS.motorNoLoadSpeed * scale * ratio * reach, (PHYSICS.motorStallTorque * share) / (PHYSICS.motorNoLoadSpeed * r * r * reach * reach))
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
    for (const { chassis, wheel, axis, ratio, reach } of mine) {
      const q = chassis.rotation()
      const a = axis.clone().applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w))
      const w = reach ? wheel.linvel() : wheel.angvel(), c = reach ? chassis.linvel() : chassis.angvel() // a rack slides; a wheel spins
      sum += Math.abs((w.x - c.x) * a.x + (w.y - c.y) * a.y + (w.z - c.z) * a.z) / (reach ?? 1) / Math.abs(ratio) // back to the motor's own speed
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
      this.stepServos(PHYSICS.timestep)
      this.stepRollers(PHYSICS.timestep)
      this.stepBelts(PHYSICS.timestep)
      this.stepClaws(PHYSICS.timestep)
      if (this.wind) this.blow()
      this.world.step()
      this.measureServos()
      if (++this.steps % STRAIN_EVERY === 0 && this.steps > STRAIN_FROM) this.measureStrain()
      this.leftover -= PHYSICS.timestep
    }
    const turn = new THREE.Quaternion()
    for (const { mesh, body, offset, homeTurn } of this.links) {
      const q = body.rotation()
      turn.set(q.x, q.y, q.z, q.w)
      mesh.position.copy(offset).applyQuaternion(turn).add(body.translation() as THREE.Vector3)
      mesh.quaternion.copy(turn).multiply(homeTurn) // the body's turn on top of the way the part was built
    }
    // Each tread's links run at its rollers' spin (relative to the robot) times their radius: the bottom ones backward.
    for (const t of this.treads) {
      const r = t.chassis.rotation(), w = t.roller.angvel(), c = t.chassis.angvel()
      const a = t.axis.clone().applyQuaternion(turn.set(r.x, r.y, r.z, r.w))
      t.run -= ((w.x - c.x) * a.x + (w.y - c.y) * a.y + (w.z - c.z) * a.z) * WHEEL.radius * Math.min(dt, 0.1) // so the links on the ground stay still
      runTread(t.mesh, t.run)
    }
  }

  /**
   * How strained each joint of the build is (see strength.ts): every part's weight, and every push on it from anything
   * else (the floor, a support, a load, a robot), in its body's own frame. Smoothed, so a bump doesn't flash it red.
   * shortcut: friction pushes are left out (only pushes straight into a surface count); fine for loads resting on top.
   */
  private blow(): void {
    const turn = new THREE.Quaternion(), at = new THREE.Vector3()
    for (const f of this.frames) {
      const r = f.body.rotation(), t = f.body.translation()
      turn.set(r.x, r.y, r.z, r.w)
      for (const p of f.parts) f.body.applyImpulseAtPoint({ x: this.wind * p.area * PHYSICS.timestep, y: 0, z: 0 }, at.copy(p.center).applyQuaternion(turn).add(t as THREE.Vector3), true)
    }
  }

  private measureStrain(): void {
    const turn = new THREE.Quaternion(), back = new THREE.Quaternion()
    for (const f of this.frames) {
      if (!f.joints.length) continue
      const r = f.body.rotation()
      back.copy(turn.set(r.x, r.y, r.z, r.w)).invert()
      const down = new THREE.Vector3(0, PHYSICS.gravity, 0).applyQuaternion(back)
      const blown = new THREE.Vector3(this.wind, 0, 0).applyQuaternion(back)
      const pushes: Push[] = f.parts.map((p) => ({ part: p.id, at: p.center, force: down.clone().multiplyScalar(p.kg).addScaledVector(blown, p.area) }))
      for (const c of f.colliders) {
        const own = this.owner.get(c.handle)
        if (!own) continue // a caster's ball
        this.world.contactPairsWith(c, (other) => {
          if (other.parent()?.handle === f.body.handle) return
          this.world.contactPair(c, other, (m, flipped) => {
            const n = m.normal() as THREE.Vector3
            for (let i = 0; i < m.numContacts(); i++) {
              const push = m.contactImpulse(i) / PHYSICS.timestep
              const point = flipped ? m.localContactPoint2(i) : m.localContactPoint1(i)
              if (push <= 0 || !point) continue
              // The normal points from the pair's first collider to its second: the other one pushes this one back along it.
              const force = new THREE.Vector3(n.x, n.y, n.z).multiplyScalar(flipped ? push : -push).applyQuaternion(back)
              pushes.push({ part: own.part, at: own.offset.clone().add(point as THREE.Vector3), force })
            }
          })
        })
      }
      strain(f.joints, pushes, PHYSICS.pinStrength).forEach((s, i) => { f.share[i] += (s - f.share[i]) * 0.3 })
    }
  }

  /** The joints bent past what their pins hold: the two parts, how far over (1 = at the limit), and where (in the world). */
  overloaded(): { a: number; b: number; share: number; at: THREE.Vector3 }[] {
    const turn = new THREE.Quaternion()
    return this.frames.flatMap((f) => f.joints.flatMap((j, i) => {
      if (f.share[i] < 1) return []
      const r = f.body.rotation(), t = f.body.translation()
      return [{ a: j.a, b: j.b, share: f.share[i], at: j.at.clone().applyQuaternion(turn.set(r.x, r.y, r.z, r.w)).add(new THREE.Vector3(t.x, t.y, t.z)) }]
    }))
  }

  /**
   * Omni and Mecanum Wheels, faked: their tires slide freely, and here each driven one pushes the robot (at the wheel's
   * bottom) only along the way its rollers grip: the way it rolls (omni), or 45° off it (mecanum). The push closes the gap
   * between how fast the robot moves there and how fast the wheel's spin says it should, never more than the tire's grip
   * or the motor's torque allow. Real rollers would also spin; these never get stuck or bounce.
   * shortcut: the weight is shared evenly by the robot's roller wheels, and only flat floor counts as ground; upgrade with contact forces for ramps.
   */
  private stepRollers(dt: number): void {
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), a = new THREE.Vector3(), f = new THREE.Vector3(), n = new THREE.Vector3()
    const count = new Map<RAPIER.RigidBody, number>()
    for (const r of this.rollers) count.set(r.chassis, (count.get(r.chassis) ?? 0) + 1)
    for (const r of this.rollers) {
      const p = r.wheel.translation()
      if (p.y > WHEEL.radius + 0.006) continue // off the ground
      const c = r.chassis.rotation()
      a.copy(r.axis).applyQuaternion(q.set(c.x, c.y, c.z, c.w))
      f.copy(up).cross(a)
      if (f.lengthSq() < 0.5) continue // lying flat: it doesn't roll on the floor
      f.normalize()
      n.copy(f).addScaledVector(a, r.hand).normalize()
      const w = r.wheel.angvel(), o = r.chassis.angvel(), v = r.wheel.linvel()
      const spin = (w.x - o.x) * a.x + (w.y - o.y) * a.y + (w.z - o.z) * a.z
      // Where its bottom would be going if it couldn't slip: the wheel's middle, plus its rim's speed there.
      const slip = (v.x + f.x * spin * WHEEL.radius) * n.x + (v.y + f.y * spin * WHEEL.radius) * n.y + (v.z + f.z * spin * WHEEL.radius) * n.z
      const load = (r.chassis.mass() * 9.81) / count.get(r.chassis)!
      const most = Math.min(PHYSICS.wheelFriction * load, PHYSICS.motorStallTorque / WHEEL.radius)
      const push = Math.max(-most, Math.min(most, -PHYSICS.rollerGrip * slip)) * dt
      r.chassis.applyImpulseAtPoint({ x: n.x * push, y: 0, z: n.z * push }, { x: p.x, y: p.y - WHEEL.radius, z: p.z }, true)
    }
  }

  /**
   * Each running belt pulls what rests on its top toward its speed, along its length, as friction would: never more than
   * beltGrip × the thing's weight, so a box held back by an arm slips on the belt instead of shooting off.
   */
  private stepBelts(dt: number): void {
    const q = new THREE.Quaternion(), along = new THREE.Vector3(), up = new THREE.Vector3()
    for (const b of this.belts) {
      b.run += b.speed * dt
      if (b.cleats) b.cleats.position.z = ((b.run % b.spacing) + b.spacing) % b.spacing - b.spacing / 2
      if (b.speed === 0) continue // a stopped belt holds things by plain friction
      const r = b.body.rotation()
      q.set(r.x, r.y, r.z, r.w).multiply(partQuaternion(b.part))
      along.set(0, 0, 1).applyQuaternion(q)
      up.set(0, 1, 0).applyQuaternion(q)
      const own = new THREE.Vector3(0, 1, 0).applyQuaternion(partQuaternion(b.part)) // its top, as built (the box is in world sizes)
      const half = ((Math.abs(own.x) * b.part.w + Math.abs(own.y) * b.part.h + Math.abs(own.z) * b.part.d) * U) / 2
      const top = new THREE.Vector3().copy(b.collider.translation() as THREE.Vector3).dot(up) + half
      this.world.contactPairsWith(b.collider, (other) => {
        const body = other.parent()
        if (!body || body === b.body || !body.isDynamic()) return
        let touching = false
        this.world.contactPair(b.collider, other, (m) => { if (m.numContacts() > 0) touching = true })
        if (!touching || new THREE.Vector3().copy(other.translation() as THREE.Vector3).dot(up) < top) return // only what's on top
        const v = body.linvel(), base = b.body.linvel()
        const slip = b.speed - ((v.x - base.x) * along.x + (v.y - base.y) * along.y + (v.z - base.z) * along.z)
        const most = PHYSICS.beltGrip * -PHYSICS.gravity * dt
        const dv = Math.max(-most, Math.min(most, slip)), m = body.mass()
        body.applyImpulse({ x: along.x * dv * m, y: along.y * dv * m, z: along.z * dv * m }, true)
      })
    }
  }

  /**
   * Each Claw's jaws close (or open) at its servo's speed. Closing, once both jaws touch the same loose thing (no heavier
   * than clawLoad), the claw holds it: a fixed joint, the simplest grip that can't slip or jitter (real grabbing by
   * friction is unstable in physics). Opening, or losing its signal, lets it go.
   */
  private stepClaws(dt: number): void {
    const q = new THREE.Quaternion(), at = new THREE.Vector3()
    for (const c of this.claws) {
      const goal = c.goal ?? c.angle, step = (PHYSICS.servoSpeed * 180) / Math.PI * dt
      const opening = goal > c.angle + 0.5 || c.goal === null
      if (c.grip && opening) { this.world.removeImpulseJoint(c.grip, true); c.grip = null; c.held = null }
      if (c.grip) continue // the jaws rest on what they hold
      const closing = goal < c.angle
      c.angle += Math.max(-step, Math.min(step, goal - c.angle))
      c.gap = CLAW.shut + ((CLAW.open - CLAW.shut) * Math.max(0, Math.min(90, c.angle))) / 90
      c.jaws.forEach((jaw, i) => { jaw.position.x = (i ? 1 : -1) * (c.gap + CLAW.thick / 2) })
      if (!closing || c.jaws.length < 2) continue
      // What each jaw (at its gap now) touches: the claw's frame in the world is its body's turn on top of how it was built.
      const r = c.body.rotation(), t = c.body.translation()
      const body = new THREE.Quaternion(r.x, r.y, r.z, r.w)
      q.copy(body).multiply(partQuaternion(c.part))
      const shape = new RAPIER.Cuboid(CLAW.thick / 2, CLAW.tall / 2, CLAW.reach / 2)
      const touched = c.jaws.map((jaw, i) => {
        const inner = jaw.children[0].position // the jaw's middle, in the claw's frame
        at.set((i ? 1 : -1) * (c.gap + CLAW.thick / 2), inner.y, inner.z).applyQuaternion(partQuaternion(c.part)).add(partCenter(c.part))
        at.applyQuaternion(body).add(t as THREE.Vector3)
        const hit = new Set<RAPIER.RigidBody>()
        this.world.intersectionsWithShape(at, q, shape, (other) => { const b = other.parent(); if (b && b !== c.body && b.mass() <= PHYSICS.clawLoad) hit.add(b); return true }, RAPIER.QueryFilterFlags.ONLY_DYNAMIC)
        return hit
      })
      const held = [...touched[0]].find((b) => touched[1].has(b))
      if (!held) continue
      // Hold it where it is now: both frames line up with the world's, at the jaws' middle.
      const mid = c.jaws[0].children[0].position.clone().setX(0).applyQuaternion(partQuaternion(c.part)).add(partCenter(c.part))
      const world = mid.clone().applyQuaternion(body).add(t as THREE.Vector3)
      const hr = held.rotation(), ht = held.translation(), hq = new THREE.Quaternion(hr.x, hr.y, hr.z, hr.w)
      const local = world.clone().sub(ht as THREE.Vector3).applyQuaternion(hq.clone().invert())
      const f1 = body.clone().invert(), f2 = hq.clone().invert()
      c.grip = this.world.createImpulseJoint(RAPIER.JointData.fixed(mid, f1, local, f2), c.body, held, true)
      c.grip.setContactsEnabled(false)
      c.held = held
    }
  }

  /** Whether a Claw holds this loose box (a story's crate) now. */
  isHeld(mesh: THREE.Object3D): boolean {
    const body = this.links.find((l) => l.mesh === mesh)?.body
    return !!body && this.claws.some((c) => c.held === body)
  }

  /** Each Claw's servo angle now (degrees: 90 open, 0 shut). */
  clawAngle(id: number): number | null { return this.claws.find((c) => c.part.id === id)?.angle ?? null }

  /**
   * Adds a loose box (a story's parcel) at this spot, size in meters, its mesh following it. Gone when the run ends.
   */
  addProp(mesh: THREE.Object3D, size: THREE.Vector3): void {
    const at = mesh.position
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setCanSleep(false))
    this.loose.add(body.handle)
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setDensity(PHYSICS.partDensity).setFriction(PHYSICS.parcelFriction).setRestitution(PHYSICS.restitution), body)
    this.links.push({ mesh, body, offset: new THREE.Vector3(), home: at.clone(), homeTurn: new THREE.Quaternion() })
  }
  /**
   * Adds a course prop (see missions/course.ts) where its mesh is. Walls and ramps are fixed; blocks and balls are loose,
   * their meshes following them, and back where they were when the run ends.
   */
  addCourseProp(mesh: THREE.Object3D, kind: PropKind, kg?: number): void {
    const at = mesh.position, q = mesh.quaternion, loose = kind !== 'wall' && kind !== 'ramp'
    const desc = (loose ? RAPIER.RigidBodyDesc.dynamic().setCanSleep(false) : RAPIER.RigidBodyDesc.fixed()).setTranslation(at.x, at.y, at.z).setRotation(q)
    if (kind === 'ball') desc.setAngularDamping(PHYSICS.ballRolling) // a real ball slows as it rolls (Rapier's would roll forever)
    const body = this.world.createRigidBody(desc)
    const { wall, ramp, block, ball, crate } = PROP
    const shape = kind === 'wall' ? RAPIER.ColliderDesc.cuboid(wall.length / 2, wall.height / 2, wall.thick / 2)
      : kind === 'block' ? RAPIER.ColliderDesc.cuboid(block.size / 2, block.size / 2, block.size / 2).setMass(block.mass)
      : kind === 'crate' ? RAPIER.ColliderDesc.cuboid(crate.size / 2, crate.size / 2, crate.size / 2).setMass(kg ?? crate.mass)
      : kind === 'ball' ? RAPIER.ColliderDesc.ball(ball.radius).setMass(ball.mass).setRestitution(0.4)
      : RAPIER.ColliderDesc.convexHull(new Float32Array(rampProfile(true).flatMap(([z, y]) => [-ramp.width / 2, y, z, ramp.width / 2, y, z])))!
    if (loose) shape.setFriction(PHYSICS.parcelFriction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min) // loose things slide, like cardboard on a floor
    else shape.setFriction(PHYSICS.floorFriction)
    const collider = this.world.createCollider(shape, body)
    if (kind === 'wall') this.walls.push(collider)
    this.loose.add(body.handle)
    if (loose) this.links.push({ mesh, body, offset: new THREE.Vector3(), home: at.clone(), homeTurn: q.clone() })
  }
  /** Whether any part of the robot touches a course wall now (loose props bumping one don't count). */
  touchingWall(): boolean {
    let hit = false
    for (const wall of this.walls) {
      this.world.contactPairsWith(wall, (other) => {
        const body = other.parent()
        if (hit || !body || this.loose.has(body.handle) || !body.isDynamic()) return
        this.world.contactPair(wall, other, (m) => { if (m.numContacts() > 0) hit = true })
      })
    }
    return hit
  }
  /** Takes a loose box away (it went into its bin). */
  removeProp(mesh: THREE.Object3D): void {
    const link = this.links.find((l) => l.mesh === mesh)
    if (!link) return
    this.world.removeRigidBody(link.body)
    this.links = this.links.filter((l) => l !== link)
  }

  /** Frees the physics world and puts every part back where it was built. */
  dispose(): void {
    for (const { mesh, home, homeTurn } of this.links) {
      mesh.position.copy(home)
      mesh.quaternion.copy(homeTurn)
    }
    for (const s of this.servos) if (s.hornMesh) { s.hornMesh.rotation[s.spin] = 0; if (s.hornMesh.userData.home !== undefined) s.hornMesh.position.y = s.hornMesh.userData.home; s.hornMesh.parent?.userData.coil?.scale.set(1, 1, 1) }
    for (const t of this.treads) runTread(t.mesh, 0)
    for (const c of this.claws) c.jaws.forEach((jaw, i) => { jaw.position.x = (i ? 1 : -1) * (CLAW.open + CLAW.thick / 2) })
    this.world.free()
  }
}

const partOf = (a: Assembly, id: number) => a.parts.find((p) => p.id === id)!

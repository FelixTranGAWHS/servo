import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CAM_U, LAYER_U, STUD_U, TREAD_U, UJOINT_U, WHEEL_U, WORM_U, gearRadius, isBattery, isLed, isRod, onOnePin, shaftAxis, shaftBox, type Assembly, type Box, type PartType, type Placed, type GearKind, type Roller, type Teeth, type Wheel } from './assembly'
import { orientation, type Axis } from './orientation'
import { servoPiBoard } from './servo-pi'
import { batteryPack, driverBoard } from './power-parts'
import { BATTERIES, PHYSICS, type BatteryType } from '../physics/config'

export const U = 0.008 // m, one grid step
export const STUD = STUD_U * U // m between stud centers
export const LAYER = LAYER_U * U // m, one plate's thickness (same ratio as LEGO)

/**
 * Sizes in studs (w, d) and plate layers (h). Plates are 1 layer thin, bricks 3 layers tall (like LEGO), and bars are
 * 1-layer metal strips with a row of holes instead of studs, like the hole-grid metal in robot kits.
 */
export const CATALOG: Record<PartType, { name: string; w: number; h: number; d: number; color: number; size?: string }> = {
  plate2x4: { name: 'Plate 2×4', w: 2, h: 1, d: 4, color: 0xa6a6a6 },
  plate: { name: 'Plate 4×6', w: 4, h: 1, d: 6, color: 0xa6a6a6 },
  plate2x8: { name: 'Plate 2×8', w: 2, h: 1, d: 8, color: 0xa6a6a6 },
  plate6x8: { name: 'Plate 6×8', w: 6, h: 1, d: 8, color: 0xa6a6a6 },
  brick1x2: { name: 'Brick 1×2', w: 1, h: 3, d: 2, color: 0x6e6e6e },
  brick1x4: { name: 'Brick 1×4', w: 1, h: 3, d: 4, color: 0x6e6e6e },
  brick2x2: { name: 'Brick 2×2', w: 2, h: 3, d: 2, color: 0x6e6e6e },
  brick2x4: { name: 'Brick 2×4', w: 2, h: 3, d: 4, color: 0x6e6e6e },
  bar1x4: { name: 'Bar 1×4', w: 1, h: 1, d: 4, color: 0xb9c1ca },
  bar1x8: { name: 'Bar 1×8', w: 1, h: 1, d: 8, color: 0xb9c1ca },
  bar1x16: { name: 'Bar 1×16', w: 1, h: 1, d: 16, color: 0xb9c1ca },
  panel: { name: 'Panel 4×4', w: 4, h: 0.5, d: 4, color: 0xb9c1ca }, // a thin metal sheet with a hole on every stud: walls, decks, boxes
  standoff: { name: 'Standoff', w: 1, h: 3, d: 1, color: 0xc9a227 }, // a brass hex post: lifts a board as high as a brick, for a fraction of the weight
  weight: { name: 'Counterweight', w: 1, h: 2, d: 2, color: 0x2e3238 }, // a cast-iron block (PHYSICS.counterweightKg): balances a crane's load
  // Angle Brackets: a metal L (a flat leaf one layer thick, an upright leaf a stud tall at its back), with holes like a bar's.
  bracket: { name: 'Angle Bracket 1 wide', w: 1, h: 3.5, d: 2, color: 0xb9c1ca, size: '1 wide' },
  bracket2: { name: 'Angle Bracket 2 wide', w: 2, h: 3.5, d: 2, color: 0xb9c1ca, size: '2 wide' },
  hinge: { name: 'Hinge', w: 2, h: 1, d: 1, color: 0x9aa3ad }, // its top leaf swings freely on a pin along its back edge
  // Racks: a toothed bar a gear pushes along (its teeth on top, along its length): spin becomes a straight-line slide.
  rack8: { name: 'Rack 8', w: 1, h: 1, d: 8, color: 0xd8dde3, size: '8' },
  rack12: { name: 'Rack 12', w: 1, h: 1, d: 12, color: 0xd8dde3, size: '12' },
  // A belt over rollers, driven by its head roller (a shaft along x at its +z end): a motor in line with it, or a gear on it.
  conveyor: { name: 'Conveyor Belt', w: 2, h: 2, d: 8, color: 0x2b2f36 },
  turntable: { name: 'Turntable', w: 2, h: 1, d: 2, color: 0x4a4f57 }, // its round top spins freely, like a lazy Susan
  bar1x12: { name: 'Bar 1×12', w: 1, h: 1, d: 12, color: 0xb9c1ca },
  // Rods: one grid step (8 mm) square, the length along x, so they fit a bar's hole and turn like an axle's rod.
  rod4: { name: 'Rod 4', w: 4, h: 0.5, d: 0.2, color: 0xc4cad1, size: '4' },
  rod8: { name: 'Rod 8', w: 8, h: 0.5, d: 0.2, color: 0xc4cad1, size: '8' },
  rod12: { name: 'Rod 12', w: 12, h: 0.5, d: 0.2, color: 0xc4cad1, size: '12' },
  collar: { name: 'Axle Collar', w: 0.2, h: 1, d: 0.4, color: 0xc4cad1 }, // a ring clamped on a Rod (its length along x, like a rod's): a gear or wheel goes against it
  // Motor and axle are short enough (2 layers), with the shaft at their center, that they can't touch the floor
  // however they turn on a wheel.
  motor: { name: 'Gear Motor', w: 1, h: 2, d: 2, color: 0x3a3f47 }, // graphite right-angle gear motor, shaft out both sides
  axle: { name: 'Axle', w: 1, h: 2, d: 2, color: 0x9aa3ad }, // pillow-block bearings holding a free-spinning rod
  caster: { name: 'Ball Caster', w: 1, h: 1, d: 1, color: 0x9aa3ad }, // a ball that rolls any way, so 2-motor robots can turn
  pi: { name: 'Servo Pi', w: 3, h: 2, d: 2, color: 0x1f7a3d }, // the computer that runs your code: an 85 × 56 mm board on a stud mount
  driver: { name: 'Motor Driver', w: 2, h: 2, d: 2, color: 0x6a42c2 }, // runs two motors from the battery, switched by the Pi's pins
  battery: { name: 'Battery Pack 4×AA', w: 2, h: 2, d: 2, color: 0x3a7bd5, size: '4×AA' },
  battery2s: { name: 'Battery Pack Li-ion', w: 1, h: 2, d: 2, color: 0x16a085, size: 'Li-ion' },
  // A 10 mm LED on a little board, its resistor built in, like kit LED modules. 2 layers tall: the LED stands on its legs.
  led: { name: 'Red LED', w: 1, h: 2, d: 1, color: 0xff2a1a, size: 'Red' },
  ledYellow: { name: 'Yellow LED', w: 1, h: 2, d: 1, color: 0xffc21a, size: 'Yellow' },
  ledGreen: { name: 'Green LED', w: 1, h: 2, d: 1, color: 0x2bff4a, size: 'Green' },
  // Kit-style modules on a 1×1 stud mount, wired to one GPIO pin and ground like the LED.
  button: { name: 'Push Button', w: 1, h: 2, d: 1, color: 0xe53935 }, // a red cap on a tactile switch: press it while the program runs
  buzzer: { name: 'Buzzer', w: 1, h: 2, d: 1, color: 0x1f2226 }, // an active buzzer: beeps by itself whenever its pin is on
  motion: { name: 'Motion Sensor', w: 1, h: 2, d: 1, color: 0x2f7d4f }, // PIR: a white dome that sees warm bodies move
  lightSensor: { name: 'Light Sensor', w: 1, h: 2, d: 1, color: 0x2a3f8f }, // an LDR: its little window (facing +z) sees how bright it is
  servo: { name: 'Servo Motor', w: 1, h: 2, d: 1, color: 0x2b59c3 }, // turns its white horn (on top) to an angle and holds it
  servo360: { name: 'Continuous Servo', w: 1, h: 2, d: 1, color: 0x3c4048 }, // a servo whose horn keeps spinning, at a speed (not to an angle)
  stepper: { name: 'Stepper Motor', w: 1, h: 2, d: 1, color: 0x26292e }, // turns its hub an exact number of steps (200 a turn) and holds
  actuator: { name: 'Linear Actuator', w: 1, h: 2, d: 1, color: 0x9aa3ad }, // its rod pushes its top straight out (STROKE), slowly and strongly, and holds
  solenoid: { name: 'Solenoid', w: 1, h: 2, d: 1, color: 0x2b2f36 }, // a quick, short push while its pin is on; a spring pulls it back
  spring: { name: 'Spring', w: 1, h: 2, d: 1, color: 0xc4cad1 }, // a coil spring under a top plate: press the top in (a Cam can) and it springs back out
  encoder: { name: 'Wheel Encoder', w: 1, h: 1, d: 1, color: 0x1f6f4a }, // a slotted disc and a light gate: put it against a Gear Motor, it counts the turns
  claw: { name: 'Claw', w: 2, h: 2, d: 1, color: 0x3a3f47 }, // a gripper with its own little servo: two jaws reach out its front (+z)
  color: { name: 'Color Sensor', w: 1, h: 1, d: 1, color: 0x2b2f36 }, // looks down from an arm over the robot's edge
  line: { name: 'Line Sensor', w: 1, h: 1, d: 1, color: 0x1e4d3a }, // infrared, looks down from an arm like the Color Sensor's: line or no line
  adc: { name: 'MCP3008 Chip', w: 2, h: 1, d: 1, color: 0x1f6f4a }, // an analog-to-digital converter: lets the Pi read knobs and joysticks (8 channels)
  knob: { name: 'Knob', w: 1, h: 2, d: 1, color: 0x2b2f36 }, // a potentiometer: turn it during Play, code reads 0–1
  joystick: { name: 'Joystick', w: 1, h: 2, d: 1, color: 0x2b2f36 }, // two potentiometers under a stick: x and y, 0–1, 0.5 in the middle
  oled: { name: 'OLED Screen', w: 2, h: 1, d: 1, color: 0x1f4e9a }, // a 2.4" 128×64 screen on a blue board, on the I2C pins (like the Color Sensor)
  rgb: { name: 'RGB LED', w: 1, h: 2, d: 1, color: 0xf2f2f2 }, // milky white: three LEDs (red, green, blue) in one lens, mixed by code
  limit: { name: 'Limit Switch', w: 1, h: 1, d: 1, color: 0x2b2f36 }, // a microswitch with a metal lever: pressed when something pushes the lever
  temp: { name: 'Temperature Sensor', w: 1, h: 2, d: 1, color: 0x1f2226 }, // a little black sensor chip (DS18B20-style): reads °C on one pin
  moisture: { name: 'Moisture Sensor', w: 1, h: 2, d: 1, color: 0x1b1d20 }, // a soil probe: analog, so it goes through the MCP3008 chip
  relay: { name: 'Relay', w: 1, h: 2, d: 1, color: 0x2b59c3 }, // a switch a GPIO pin can flip, for battery power to a Fan or Water Pump
  fan: { name: 'Fan', w: 1, h: 3, d: 1, color: 0x26292e }, // a 40 mm fan standing up, blowing +z
  pump: { name: 'Water Pump', w: 1, h: 2, d: 1, color: 0x26292e }, // a small pump with a tube that pours forward (+z)
  distance: { name: 'Distance Sensor', w: 1, h: 2, d: 1, color: 0x1d5fa8 }, // ultrasonic: two eyes send a click and time its echo
  solar: { name: 'Solar Panel', w: 2, h: 1, d: 2, color: 0x1b2f5e }, // charges the Battery Pack in sunlight: its cells face its top (+y)
  cargo: { name: 'Cargo Box', w: 2, h: 3, d: 2, color: 0xc08a4e }, // cardboard brown; studs on top so it can be stacked or built on
}

/** A part's own size in grid steps, before it's turned or tipped (the catalog lists studs and layers). */
export function partSize(type: PartType): Pick<Box, 'w' | 'h' | 'd'> {
  const { w, h, d } = CATALOG[type]
  return { w: w * STUD_U, h: h * LAYER_U, d: d * STUD_U }
}

/** A part's mass in kg: batteries weigh what real ones do (they're heavy for their size); other parts go by volume. */
export function partMass(type: PartType, b: Pick<Box, 'w' | 'h' | 'd'>): number {
  if (isBattery(type)) return BATTERIES[type as BatteryType].massKg
  if (type === 'weight') return PHYSICS.counterweightKg
  return b.w * b.h * b.d * U ** 3 * PHYSICS.partDensity * (type === 'standoff' ? PHYSICS.standoffFill : 1)
}

/** Wheel size in meters. Radius is a bit bigger than a real TT wheel (32 mm) so it reaches below a plate. */
export const WHEEL = { radius: WHEEL_U.radius * U, width: WHEEL_U.width * U, gap: WHEEL_U.gap * U, bigRadius: WHEEL_U.bigRadius * U }
/** A Tank Tread's rollers, front and back of the middle one (m): see TREAD_U. */
export const TREAD = { spread: TREAD_U.spread * U }
/** A wheel's radius: the Large Wheel is tall enough to lift its axle above a 24T gear's teeth, so it can be geared down. */
export const wheelRadius = (big?: boolean) => (big ? WHEEL.bigRadius : WHEEL.radius)

/**
 * Ball caster: a steel ball poking down through the plate it sits on. drop is how far the ball's bottom reaches
 * below the caster's bottom face. A motor's shaft is 1 layer above its bottom and its wheel reaches WHEEL.radius
 * below the shaft, so this drop keeps a robot level on two motor wheels plus a caster on the same plate.
 */
export const CASTER = { radius: 0.008, drop: WHEEL.radius - LAYER }

/** World position of a box's center, in meters. */
export function partCenter(b: Box): THREE.Vector3 {
  return new THREE.Vector3((b.x + b.w / 2) * U, (b.y + b.h / 2) * U, (b.z + b.d / 2) * U)
}

/** Which way a part's mesh is turned (see orientation.ts). */
export function partQuaternion(p: Pick<Placed, 'rot' | 'up'>): THREE.Quaternion {
  const m = orientation(p.up, p.rot)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1))
}

export const axisVector = (axis: Axis) => new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)

/** Gear thickness in meters, and the gap between a gear and its motor or axle. */
export const GEAR = { width: 0.008, gap: 0.002 }
/** A gear's mass in kg: about 0.3 g a tooth, like thin kit gears with holes in them. */
export const gearMass = (teeth: Teeth) => teeth * 0.0003

/**
 * Where a wheel's (or a gear's, given its teeth) center sits on one end of a motor's or axle's shaft, in meters. outset: grid
 * steps further out, for a wheel outside a gear on the same end (Assembly.outset).
 */
export function wheelCenter(part: Placed & { type?: PartType }, side: 1 | -1, teeth?: Teeth, outset = 0, kind?: GearKind): THREE.Vector3 {
  const motor = shaftBox(part), axis = shaftAxis(motor)
  const half = ((axis === 'x' ? motor.w : axis === 'y' ? motor.h : motor.d) * U) / 2
  const out = (kind === 'worm' ? GEAR.gap + (WORM_U.length * U) / 2 : teeth ? GEAR.gap + GEAR.width / 2 : WHEEL.gap + WHEEL.width / 2) + outset * U
  return partCenter(motor).addScaledVector(axisVector(axis), side * (half + out))
}

// ---- Looks only. Physics uses plain boxes and cylinders, so none of this changes how parts behave. ----

const plastic = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.42 })
export const partMaterial = (type: PartType, color?: number) => plastic(color ?? CATALOG[type].color)
const edgeMat = new THREE.LineBasicMaterial({ color: 0x1d232b, transparent: true, opacity: 0.3 })
const metal = new THREE.MeshStandardMaterial({ color: 0xc4cad1, metalness: 0.9, roughness: 0.3 })
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x6b7078, metalness: 0.8, roughness: 0.4 })
const whitePlastic = plastic(0xf4f4f0)
const mountGray = plastic(0x8f9399) // a little darker than the plates, so a mount reads as part of the build, not a stray white board
const copper = new THREE.MeshStandardMaterial({ color: 0xc87533, metalness: 0.8, roughness: 0.35 })
const wireRed = plastic(0xd8282b)
const wireBlack = plastic(0x222222)
const rubber = new THREE.MeshStandardMaterial({ color: 0x202224, roughness: 0.85, side: THREE.DoubleSide })
/** Motors and axles are drawn as detailed models; this invisible box is what clicks hit. */
const hitBoxMat = new THREE.MeshBasicMaterial({ visible: false })

const GAP = 0.0006 // parts are drawn this much smaller than their grid cell, so neighbors read as separate pieces
const studGeo = new THREE.CylinderGeometry(STUD * 0.3, STUD * 0.3, STUD * 0.2, 20)

/** Dark CAD-style outline of a shape's hard edges, like SolidWorks' "shaded with edges" view. */
const outline = (geo: THREE.BufferGeometry) => new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat)

/**
 * A part's mesh. Its own geometry is the part's whole grid box, which is what raycasts hit
 * (the build tool raycasts without `recursive`, so studs and details never get in the way).
 * Everything is built the part's own way up, then the whole mesh is turned (rot) and tipped (up) like the part.
 * Pass a material to draw it as a ghost.
 */
export function makePartMesh(type: PartType, p: Placed, ghost?: THREE.Material, color?: number): THREE.Mesh {
  const b = { x: 0, y: 0, z: 0, ...partSize(type) } // its own size, not turned
  const W = b.w * U, H = b.h * U, D = b.d * U
  const blockGeo = new THREE.BoxGeometry(W - GAP, H, D - GAP)
  let mesh: THREE.Mesh
  if (type === 'motor' || type === 'axle' || type === 'pi' || type === 'caster' || type === 'driver' || isBattery(type) || isRod(type) || onOnePin(type) || type === 'distance' || type === 'color' || type === 'rgb' || type === 'adc' || type === 'knob' || type === 'joystick' || type === 'oled' || type === 'temp' || type === 'moisture' || type === 'relay' || type === 'fan' || type === 'pump' || type === 'bracket' || type === 'bracket2' || type === 'hinge' || type === 'turntable' || type.startsWith('rack') || type === 'conveyor' || type === 'solar' || type === 'spring' || type === 'standoff' || type === 'collar') {
    mesh = new THREE.Mesh(type.startsWith('bracket') ? bracketHitBox(W, H, D) : blockGeo, hitBoxMat)
    mesh.userData.keepMaterial = true // the ghost recolor must not make the hit box visible
    // Motor and axle models are built with the shaft along x and the length along z; the Pi with its long side along x.
    const model = isRod(type) ? rodModel(W, ghost) : type === 'collar' ? collarModel(ghost) : type === 'motor' ? motorModel(ghost) : type === 'axle' ? axleModel(ghost) : type === 'caster' ? casterModel(ghost)
      : type === 'driver' ? boardModel(driverBoard(ghost), ghost, 2, 2) : type === 'battery' ? boardModel(batteryPack('4aa', ghost), ghost, 2, 2)
      : type === 'battery2s' ? boardModel(batteryPack('2s', ghost), ghost, 1, 2) : isLed(type) ? ledModel(type, ghost) : type === 'rgb' ? ledModel(type, ghost, ['red', 'ground', 'green', 'blue']) : type === 'adc' ? adcModel(ghost) : type === 'oled' ? oledModel(ghost) : type.startsWith('bracket') ? bracketModel(W, H, D, ghost) : type === 'hinge' ? hingeModel(W, H, D, ghost) : type === 'turntable' ? turntableModel(W, H, D, ghost) : type.startsWith('rack') ? rackModel(W, H, D, ghost) : type === 'conveyor' ? conveyorModel(W, H, D, ghost) : type === 'temp' ? tempModel(ghost) : type === 'moisture' ? moistureModel(ghost) : type === 'relay' ? relayModel(ghost) : type === 'fan' ? fanModel(ghost) : type === 'pump' ? pumpModel(ghost) : type === 'knob' ? knobModel(ghost) : type === 'joystick' ? joystickModel(ghost) : type === 'button' ? buttonModel(ghost) : type === 'buzzer' ? buzzerModel(ghost) : type === 'motion' ? motionModel(ghost) : type === 'lightSensor' ? lightSensorModel(ghost) : type === 'servo' || type === 'servo360' ? servoModel(ghost, type) : type === 'stepper' ? stepperModel(ghost) : type === 'actuator' || type === 'solenoid' ? sliderModel(type, ghost) : type === 'spring' ? springModel(ghost) : type === 'standoff' ? standoffModel(H, ghost) : type === 'encoder' ? encoderModel(ghost) : type === 'claw' ? clawModel(ghost) : type === 'solar' ? solarModel(ghost) : type === 'distance' ? distanceModel(ghost) : type === 'color' ? colorModel(ghost) : type === 'line' ? lineSensorModel(ghost) : type === 'limit' ? limitModel(ghost) : piModel(ghost)
    mesh.add(model)
  } else {
    const bar = type.startsWith('bar') || type === 'panel'
    const material = ghost ?? (bar ? barMetal : partMaterial(type, color))
    // Rounded toy-brick look; the sharp grid box stays as the invisible hit box so snapping is exact.
    mesh = new THREE.Mesh(blockGeo, hitBoxMat)
    mesh.userData.keepMaterial = true
    const rounded = new RoundedBoxGeometry(W - GAP, H, D - GAP, 3, Math.min(bar ? 0.0015 : 0.001, H * 0.3))
    mesh.add(new THREE.Mesh(rounded, material), bar ? barHoles(b, H, ghost) : studsFor(b, H, material))
  }
  mesh.position.copy(partCenter(p))
  mesh.quaternion.copy(partQuaternion(p))
  return mesh
}

/** All studs merged into one mesh: fewer draw calls than one mesh per stud. */
function studsFor(b: Box, H: number, material: THREE.Material): THREE.Mesh {
  const studs: THREE.BufferGeometry[] = []
  for (let i = 0; i < b.w / STUD_U; i++) {
    for (let k = 0; k < b.d / STUD_U; k++) {
      studs.push(studGeo.clone().translate((i + 0.5) * STUD - (b.w * U) / 2, H / 2 + STUD * 0.1, (k + 0.5) * STUD - (b.d * U) / 2))
    }
  }
  const geo = mergeGeometries(studs)
  const mesh = new THREE.Mesh(geo, material)
  mesh.add(outline(geo))
  return mesh
}

/** Brushed metal for bars. */
const barMetal = new THREE.MeshStandardMaterial({ color: CATALOG.bar1x8.color, metalness: 0.6, roughness: 0.35 })

/** A bar's hole grid: a dark round hole on every grid cell, top and bottom, since the holes go right through (rods fit them). */
/** A bracket's two leaves (see cellsOf in assembly.ts), in its own frame, centered: the flat one, then the upright one. */
function bracketLeaves(W: number, H: number, D: number): [number, number, number, number, number, number][] { // [x, y, z, w, h, d] of each
  const t = 2 * U // one layer
  return [[0, -H / 2 + t / 2, 0, W, t, D], [0, t / 2, -D / 2 + t / 2, W, H - t, t]]
}
/** The bracket's hit box: just its L, so aiming into the corner reaches whatever is there (or the leaves' inside faces). */
function bracketHitBox(W: number, H: number, D: number): THREE.BufferGeometry {
  return mergeGeometries(bracketLeaves(W, H, D).map(([x, y, z, w, h, d]) => new THREE.BoxGeometry(w - GAP, h, d - GAP).translate(x, y, z)))
}
/** Angle Bracket: two metal leaves at a right angle, with a hole through every stud of each (like a bar's). */
function bracketModel(W: number, H: number, D: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), metal = ghost ?? barMetal
  for (const [x, y, z, w, h, d] of bracketLeaves(W, H, D)) put(g, new RoundedBoxGeometry(w - GAP, h, d - GAP, 2, 0.0015), metal, x, y, z, true)
  const holes: THREE.BufferGeometry[] = [], n = Math.round(W / STUD), t = 2 * U
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * STUD - W / 2
    holes.push(new THREE.CircleGeometry(STUD * 0.16, 20).rotateX(-Math.PI / 2).translate(x, -H / 2 + t + 0.0002, D / 2 - STUD / 2)) // the flat leaf's front stud
    holes.push(new THREE.CircleGeometry(STUD * 0.16, 20).translate(x, H / 2 - STUD / 2, -D / 2 + t + 0.0002)) // the upright leaf, facing forward
    holes.push(new THREE.CircleGeometry(STUD * 0.16, 20).rotateY(Math.PI).translate(x, H / 2 - STUD / 2, -D / 2 - 0.0002)) // and behind
  }
  put(g, mergeGeometries(holes), ghost ?? holeDark, 0, 0, 0)
  return g
}
/**
 * Hinge: a gray block with a metal leaf on top, joined by a pin (knuckle) along its back edge (-z). userData.leaf turns about
 * its x (the pin) with whatever sits on it; userData.pin is where the pin is.
 */
function hingeModel(W: number, H: number, D: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), mat = (m: THREE.Material) => ghost ?? m
  const leafT = 0.003, r = 0.0035
  put(g, new THREE.BoxGeometry(W - GAP, H - leafT, D - GAP), mat(partMaterial('hinge')), 0, -leafT / 2, 0, true)
  const pin = new THREE.Vector3(0, H / 2 - r, -D / 2 + r)
  for (const k of [-1, 0, 1]) put(g, alongX(new THREE.CylinderGeometry(r, r, W / 3 - 0.001, 16)), mat(metal), k * W / 3, pin.y, pin.z) // the knuckles
  const leaf = new THREE.Group()
  leaf.position.copy(pin)
  put(leaf, new THREE.BoxGeometry(W - GAP, leafT, D - GAP - r), mat(metal), 0, r - leafT / 2, (D - r) / 2 - r / 2, true)
  for (const k of [-1, 1]) put(leaf, new THREE.CylinderGeometry(0.0022, 0.0022, 0.0006, 12), mat(darkMetal), k * W / 4, r + 0.0003, D / 2 - r) // its screws
  g.add(leaf)
  g.userData.leaf = leaf
  return g
}
/** Turntable: a dark square base with a round top on a bearing. userData.horn spins (about y) with whatever sits on it. */
function turntableModel(W: number, H: number, D: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), mat = (m: THREE.Material) => ghost ?? m
  put(g, new THREE.BoxGeometry(W - GAP, H * 0.45, D - GAP), mat(partMaterial('turntable')), 0, -H / 2 + H * 0.225, 0, true)
  put(g, new THREE.CylinderGeometry(W * 0.44, W * 0.44, H * 0.1, 40), mat(metal), 0, -H / 2 + H * 0.5, 0) // the bearing ring
  const top = new THREE.Group()
  top.position.y = -H / 2 + H * 0.55
  put(top, new THREE.CylinderGeometry(W * 0.46, W * 0.46, H * 0.45, 48), mat(mountGray), 0, H * 0.225, 0, true)
  put(top, new THREE.BoxGeometry(0.003, 0.0006, W * 0.38), mat(partMaterial('turntable')), 0, H * 0.45 + 0.0003, W * 0.2) // a line, so you see it turn
  g.add(top)
  g.userData.horn = top
  return g
}
/** The Conveyor Belt's drive roller radius (m): the belt moves this far for each radian it turns. */
export const BELT_ROLLER = 0.012
/**
 * Conveyor Belt: metal side rails, a rubber belt over a roller at each end, and the drive hub on its head (+z) roller.
 * userData.belt holds the belt's cleats: slide its z (wrapping every userData.spacing) to make the belt run.
 */
function conveyorModel(W: number, H: number, D: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), m = (x: THREE.Material) => ghost ?? x
  for (const side of [-1, 1]) {
    put(g, new THREE.BoxGeometry(0.004, H * 0.8, D - GAP), m(darkMetal), side * (W / 2 - 0.004), -H * 0.1, 0, true) // a rail
    put(g, new THREE.CylinderGeometry(0.008, 0.008, 0.003, 20).rotateZ(Math.PI / 2), m(metal), side * (W / 2 - 0.0005), 0, D / 2 - H / 2) // the drive hub, on the head roller
  }
  for (const end of [-1, 1]) put(g, new THREE.CylinderGeometry(H * 0.4, H * 0.4, W - 0.012, 24).rotateZ(Math.PI / 2), m(metal), 0, 0, end * (D / 2 - H * 0.45))
  put(g, new THREE.BoxGeometry(W - 0.012, 0.003, D - H * 0.9), m(rubber), 0, H * 0.4 + 0.0015, 0, true) // the belt's top run
  const cleats = new THREE.Group(), spacing = 0.04, n = Math.floor((D - H) / spacing)
  for (let i = 0; i < n; i++) put(cleats, new THREE.BoxGeometry(W - 0.016, 0.0012, 0.004), m(darkMetal), 0, H * 0.4 + 0.0035, (i - (n - 1) / 2) * spacing)
  g.add(cleats)
  g.userData.belt = cleats
  g.userData.spacing = spacing
  return g
}
/** Rack: a bar with teeth across its top, spaced like a gear's (a tooth every π × 5/8 grid steps). */
function rackModel(W: number, H: number, D: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), m = ghost ?? partMaterial('rack8')
  put(g, new THREE.BoxGeometry(W - GAP, H * 0.6, D - GAP), m, 0, -H * 0.2, 0, true)
  const pitch = (Math.PI * STUD_U * U) / 8, n = Math.floor((D - GAP) / pitch)
  const teeth = Array.from({ length: n }, (_, i) => new THREE.BoxGeometry(W - GAP, H * 0.4, pitch * 0.45).translate(0, H * 0.3, (i - (n - 1) / 2) * pitch))
  put(g, mergeGeometries(teeth), m, 0, 0, 0, true)
  return g
}
function barHoles(b: Box, H: number, ghost?: THREE.Material): THREE.Mesh {
  const holes: THREE.BufferGeometry[] = []
  for (let i = 0; i < b.w / STUD_U; i++) {
    for (let k = 0; k < b.d / STUD_U; k++) {
      for (const side of [1, -1]) {
        holes.push(new THREE.CircleGeometry(STUD * 0.16, 20).rotateX(-side * Math.PI / 2).translate((i + 0.5) * STUD - (b.w * U) / 2, side * (H / 2 + 0.0002), (k + 0.5) * STUD - (b.d * U) / 2))
      }
    }
  }
  return new THREE.Mesh(mergeGeometries(holes), ghost ?? holeDark)
}
const holeDark = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.8 })

// The motor and axle cell is 40 mm (x, shaft) × 32 mm (y) × 80 mm (z, length), centered on the shaft.
const CELL_BOTTOM = -LAYER // y of the cell's bottom face
const MOUNT_TOP = CELL_BOTTOM + STUD * 0.2 + 0.0005 // a hair thicker than a stud is tall, so studs hide inside it without flicker
const SHAFT_REACH = STUD / 2 + WHEEL.gap + 0.004 // from the center to just inside the wheel's hub

/** Adds a mesh (and optional outline) to a group, in one call. */
function put(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, edges = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  if (edges) m.add(outline(geo))
  group.add(m)
  return m
}
const alongX = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2) // stand-up cylinder → lying along x
const alongZ = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2) // stand-up cylinder → lying along z

/** Light gray stud mount under motors, axles and the Pi, so they snap onto studs like any other part. Size in studs. */
function addMount(g: THREE.Group, ghost?: THREE.Material, w = 1, d = 2): void {
  const h = MOUNT_TOP - CELL_BOTTOM
  put(g, new THREE.BoxGeometry(w * STUD - 0.002, h, d * STUD - 0.002), ghost ?? mountGray, 0, CELL_BOTTOM + h / 2, 0, true)
}

/** A flat 2D outline (u, v), extruded along x by width and centered on x = 0, with softly beveled edges. u maps to z, v to y. */
function sideProfile(shape: THREE.Shape, width: number, bevel = 0.0008): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 })
  return geo.translate(0, 0, -(width - 2 * bevel) / 2).rotateY(-Math.PI / 2) // shape (u, v, depth) → (z, y, x)
}

/**
 * Gear Motor: a metal gearmotor lying along its mount. A brushed-steel motor can (orange label, black end cap with copper tabs
 * and wires) at the back, a square right-angle gearbox in the middle (graphite, machined ribs, screws, orange covers round the
 * shaft) and a round gearhead with steel bands in front. Two clamps hold the can on the stud mount. A steel hex shaft comes
 * out of both sides of the gearbox.
 */
function motorModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const body = mat(partMaterial('motor')) // the gearbox's color
  addMount(g, ghost)

  // The line the can and gearhead share: a little above the shaft, so the can clears the mount.
  const canR = 0.0105, yMid = MOUNT_TOP + canR + 0.0007

  // Gearbox: a rounded block round the shaft (y = 0, z = 0), with ribs across its top and four screws on each side.
  const boxW = 0.026, boxTop = 0.0145, front = 0.013, back = -0.011
  put(g, new RoundedBoxGeometry(boxW, boxTop - MOUNT_TOP, front - back, 3, 0.0025), body, 0, (boxTop + MOUNT_TOP) / 2, (front + back) / 2, true)
  for (const z of [-0.006, -0.002, 0.002, 0.006]) put(g, new RoundedBoxGeometry(boxW - 0.004, 0.0009, 0.0014, 1, 0.0004), body, 0, boxTop + 0.0003, z)
  put(g, new THREE.BoxGeometry(boxW + 0.0002, 0.0006, front - back - 0.004), mat(seamDark), 0, MOUNT_TOP + 0.006, (front + back) / 2) // the two halves' seam
  for (const side of [1, -1]) {
    const face = side * (boxW / 2)
    put(g, alongX(new THREE.CylinderGeometry(0.0072, 0.0072, 0.0008, 32)), mat(accent), face + side * 0.0004, 0, 0) // its orange cover
    put(g, alongX(new THREE.CylinderGeometry(0.0042, 0.0048, 0.0016, 6)), body, face + side * 0.0012, 0, 0) // a hex boss
    put(g, new THREE.TorusGeometry(0.0034, 0.00045, 6, 20).rotateY(Math.PI / 2), mat(metal), face + side * 0.0014, 0, 0) // the shaft's collar
    for (const [y, z] of [[boxTop - 0.003, back + 0.003], [boxTop - 0.003, front - 0.003], [MOUNT_TOP + 0.003, back + 0.003], [MOUNT_TOP + 0.003, front - 0.003]]) {
      put(g, alongX(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0006, 12)), mat(metal), face + side * 0.0003, y, z)
      put(g, new THREE.BoxGeometry(0.0003, 0.0014, 0.0003), mat(holeDark), face + side * 0.0006, y, z) // its slot
    }
  }

  // Gearhead in front: a round housing on the can's line, two steel bands and an end plate with three screws.
  const headR = 0.0095, headEnd = 0.037
  put(g, alongZ(new THREE.CylinderGeometry(headR, headR, headEnd - front, 36)), body, 0, yMid, (headEnd + front) / 2, true)
  for (const z of [front + 0.004, headEnd - 0.006]) put(g, alongZ(new THREE.CylinderGeometry(headR + 0.0004, headR + 0.0004, 0.002, 36)), mat(canSteel), 0, yMid, z)
  put(g, alongZ(new THREE.CylinderGeometry(headR - 0.0008, headR - 0.0008, 0.0012, 36)), mat(darkMetal), 0, yMid, headEnd + 0.0006)
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + Math.PI / 2; put(g, alongZ(new THREE.CylinderGeometry(0.0009, 0.0009, 0.0008, 10)), mat(metal), Math.cos(a) * 0.006, yMid + Math.sin(a) * 0.006, headEnd + 0.0014) }

  // Motor can out the back: brushed steel with two flats (top and bottom), a rolled lip at each end, an orange label band
  // with a white stripe, and a black plastic end cap with vent slots, a brass bearing bush and the brush holders' rivets.
  const canBack = -0.035, flat = 0.0088
  const can = new THREE.Shape()
  { const a = Math.asin(flat / canR); can.absarc(0, 0, canR, -a, a, false).absarc(0, 0, canR, Math.PI - a, Math.PI + a, false).closePath() }
  put(g, new THREE.ExtrudeGeometry(can, { depth: back - canBack, bevelEnabled: false, curveSegments: 36 }), mat(canSteel), 0, yMid, canBack)
  for (const z of [back - 0.0012, canBack + 0.0012]) put(g, new THREE.TorusGeometry(canR - 0.0002, 0.0005, 6, 36), mat(canSteel), 0, yMid, z) // rolled lips
  const label = (r: number, len: number, m: THREE.Material, z: number) => put(g, new THREE.ExtrudeGeometry(new THREE.Shape(can.getPoints(36).map((v) => v.clone().multiplyScalar(r / canR))), { depth: len, bevelEnabled: false }), mat(m), 0, yMid, z)
  label(canR + 0.0003, 0.011, accent, -0.029) // the label, wrapped round the can (flats too)
  label(canR + 0.0004, 0.0012, labelWhite, -0.0236)
  // Two clamps hold the can down on the mount.
  for (const z of [-0.016, -0.031]) {
    put(g, new THREE.BoxGeometry(0.024, yMid - MOUNT_TOP, 0.003), body, 0, (yMid + MOUNT_TOP) / 2, z)
    put(g, new THREE.TorusGeometry(canR + 0.0007, 0.0008, 6, 36, Math.PI).rotateZ(0), body, 0, yMid, z)
  }
  put(g, alongZ(new THREE.CylinderGeometry(canR - 0.0004, canR - 0.0012, 0.003, 36)), mat(capBlack), 0, yMid, canBack - 0.0015, true)
  for (const a of [0.5, 1.5, 2.5, 3.5].map((k) => (k * Math.PI) / 2)) {
    put(g, new THREE.BoxGeometry(0.0022, 0.0012, 0.0004), mat(holeDark), Math.cos(a) * 0.0068, yMid + Math.sin(a) * 0.0068, canBack - 0.0031).rotation.z = a + Math.PI / 2
  }
  put(g, alongZ(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0012, 16)), mat(brass), 0, yMid, canBack - 0.0034) // the bearing bush
  put(g, alongZ(new THREE.CylinderGeometry(0.0008, 0.0008, 0.0012, 10)), mat(metal), 0, yMid, canBack - 0.0042) // the rotor's shaft end
  // Copper terminal tabs (a solder hole in each, a blob of solder) with a red and a black wire bending up and back.
  for (const [x, wire] of [[-0.0055, wireRed], [0.0055, wireBlack]] as const) {
    put(g, new THREE.BoxGeometry(0.0025, 0.0055, 0.0006), mat(copper), x, yMid + 0.004, canBack - 0.0033)
    put(g, alongZ(new THREE.CylinderGeometry(0.0006, 0.0006, 0.0008, 10)), mat(holeDark), x, yMid + 0.0052, canBack - 0.0033)
    put(g, new THREE.SphereGeometry(0.0011, 10, 8), mat(solder), x, yMid + 0.0052, canBack - 0.0040)
    put(g, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, yMid + 0.0052, canBack - 0.004),
      new THREE.Vector3(x, yMid + 0.0062, canBack - 0.0055), new THREE.Vector3(x, yMid + 0.006, canBack - 0.009)), 8, 0.0011, 8), mat(wire), 0, 0, 0)
  }
  g.userData.terminals = { forward: new THREE.Vector3(-0.0055, yMid + 0.006, canBack - 0.009), backward: new THREE.Vector3(0.0055, yMid + 0.006, canBack - 0.009) }

  // Steel hex shaft out of both sides.
  const shaftLen = SHAFT_REACH - boxW / 2 - 0.0014
  const shaft = alongX(new THREE.CylinderGeometry(0.0026, 0.0026, shaftLen, 6)).translate(shaftLen / 2, 0, 0) // hex
  for (const side of [1, -1]) {
    const m = put(g, shaft, mat(metal), side * (boxW / 2 + 0.0014), 0, 0)
    if (side < 0) m.scale.x = -1
  }
  return g
}
const seamDark = plastic(0x15171a)
const accent = plastic(0xf07c2a) // Servo's orange
const canSteel = new THREE.MeshStandardMaterial({ color: 0xb9bec5, metalness: 0.85, roughness: 0.38 })
const labelWhite = plastic(0xf4f4f2)
const solder = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.25 })
const capBlack = plastic(0x1d1f22)
const brass = new THREE.MeshStandardMaterial({ color: 0xc9a54a, metalness: 0.85, roughness: 0.35 })

/** Ball caster: a round housing on a 1×1 stud mount, with a steel ball on a short neck below the plate. */
function casterModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2 // the caster is 1 layer tall, centered on its cell
  const mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  put(g, new THREE.CylinderGeometry(0.013, 0.015, LAYER / 2 - (mountTop - bottom) / 2 + 0.002, 28), mat(partMaterial('caster')), 0, mountTop + 0.002, 0, true)
  const ballY = bottom - CASTER.drop + CASTER.radius
  put(g, new THREE.CylinderGeometry(0.006, 0.006, bottom - ballY, 16), mat(darkMetal), 0, (bottom + ballY) / 2, 0) // neck through the plate
  put(g, new THREE.SphereGeometry(CASTER.radius, 24, 16), mat(metal), 0, ballY, 0)
  return g
}

/**
 * LED module: a 10 mm diffused LED (easy to see lit up from across the room) standing on its two legs over a small black
 * board with its resistor, on a 1×1 stud mount. The lens is tinted its color even when off, like a real one.
 * userData.lens: the lens, whose own material glows; userData.core: the bright spot inside, shown while lit (see
 * electricity/cables.ts); userData.pins: where its signal and ground wires plug into the header.
 */
function ledModel(type: PartType, ghost?: THREE.Material, legs = ['signal', 'ground']): THREE.Group {
  const g = new THREE.Group()
  const color = new THREE.Color(CATALOG[type].color)
  const bottom = -LAYER // 2 layers tall, centered on its cell
  const mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const boardTop = mountTop + 0.0016
  put(g, new THREE.BoxGeometry(0.022, 0.0016, 0.022), ghost ?? ledBoard, 0, mountTop + 0.0008, 0, true)
  put(g, new THREE.BoxGeometry(0.0032, 0.0012, 0.0016), ghost ?? resistorTan, 0.006, boardTop + 0.0006, 0.004) // the resistor
  const legTop = boardTop + 0.005 // the LED stands on its legs, a little off the board
  const legX = (i: number) => (i - (legs.length - 1) / 2) * 0.00254 // 2.54 mm apart, like the header
  legs.forEach((_, i) => put(g, legGeo, ghost ?? metal, legX(i), (boardTop + legTop) / 2, 0))
  // Diffused plastic: its own color, a bit see-through, glowing that color when lit.
  const lensMat = ghost ?? new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.5), emissive: pureGlow(color), emissiveIntensity: 0, transparent: true, opacity: 0.85, roughness: 0.45 })
  put(g, new THREE.CylinderGeometry(0.0058, 0.0058, 0.001, 28), lensMat, 0, legTop + 0.0005, 0) // the flange at its base
  const bodyTop = legTop + 0.001 + 0.0086
  const lens = put(g, new THREE.CylinderGeometry(0.005, 0.005, 0.0086, 28), lensMat, 0, (legTop + 0.001 + bodyTop) / 2, 0)
  put(g, new THREE.SphereGeometry(0.005, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), lensMat, 0, bodyTop, 0) // domed top
  if (!ghost) {
    // The two metal posts inside (seen through the plastic) and the white-hot chip glowing on top of them when lit.
    for (const x of [-0.0012, 0.0012]) put(g, postGeo, metal, x, legTop + 0.003, 0)
    const core = put(g, coreGeo, new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color(0xffffff), 0.7) }), 0, legTop + 0.0055, 0)
    core.visible = false
    core.raycast = () => {}
    g.userData.core = core
  }
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  const pins = Object.fromEntries(legs.map((leg, i) => [leg, new THREE.Vector3(legX(i), boardTop + 0.005, -0.008)]))
  for (const at of Object.values(pins)) put(g, pinGeo, ghost ?? metal, at.x, at.y - 0.0025, at.z)
  g.userData.lens = lens
  g.userData.pins = pins
  return g
}

/** The small board a Push Button or Buzzer sits on (like the LED's), on its stud mount: returns the board's top. */
function moduleBoard(g: THREE.Group, ghost?: THREE.Material): number {
  const bottom = -LAYER, mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  put(g, new THREE.BoxGeometry(0.022, 0.0016, 0.022), ghost ?? ledBoard, 0, mountTop + 0.0008, 0, true)
  return mountTop + 0.0016
}
/** Its two header pins at the back edge, like the LED's: signal (the GPIO pin) and ground. */
function modulePins(g: THREE.Group, boardTop: number, ghost?: THREE.Material): { signal: THREE.Vector3; ground: THREE.Vector3 } {
  const pins = { signal: new THREE.Vector3(-0.00127, boardTop + 0.005, -0.008), ground: new THREE.Vector3(0.00127, boardTop + 0.005, -0.008) }
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  for (const at of Object.values(pins)) put(g, pinGeo, ghost ?? metal, at.x, at.y - 0.0025, at.z)
  return pins
}
/**
 * Push Button: a black tactile switch with a round red cap. userData.cap moves down by userData.travel while it's pressed
 * (see ui/push-buttons.ts); userData.pins: signal and ground.
 */
function buttonModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const boardTop = moduleBoard(g, ghost)
  put(g, new THREE.BoxGeometry(0.012, 0.0035, 0.012), ghost ?? rubber, 0, boardTop + 0.00175, 0.002, true) // the switch
  const cap = put(g, new THREE.CylinderGeometry(0.0045, 0.0048, 0.004, 28), ghost ?? partMaterial('button'), 0, boardTop + 0.0035 + 0.002, 0.002)
  g.userData.cap = cap
  g.userData.travel = 0.0015
  g.userData.pins = modulePins(g, boardTop, ghost)
  return g
}
/** Buzzer: a round black body with the sound hole on top. userData.body shakes a little while it beeps; userData.pins as the button's. */
function buzzerModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const boardTop = moduleBoard(g, ghost)
  const body = put(g, new THREE.CylinderGeometry(0.006, 0.006, 0.0095, 32), ghost ?? partMaterial('buzzer'), 0, boardTop + 0.00475, 0.002)
  if (!ghost) { // the sound hole on top, on the body so it shakes with it
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.0003, 16), soundHole)
    hole.position.y = 0.00478
    body.add(hole)
  }
  g.userData.body = body
  g.userData.pins = modulePins(g, boardTop, ghost)
  return g
}
/**
 * Motion Sensor (PIR): a green board standing on its stud mount with a white plastic dome facing +z, like a kit PIR module.
 * The dome's lens spreads its view into a wide cone (see MOTION in physics/sensors.ts). userData.eye and facing: where it
 * looks from, and which way; userData.pins: signal and ground, behind the board.
 */
function motionModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  put(g, new THREE.BoxGeometry(0.024, 0.003, 0.008), mat(ledBoard), 0, MOUNT_TOP + 0.0015, 0) // the foot the board stands in
  const boardBottom = MOUNT_TOP + 0.002, boardH = 0.022, eyeY = boardBottom + boardH / 2
  put(g, new THREE.BoxGeometry(0.024, boardH, 0.0016), mat(partMaterial('motion')), 0, eyeY, 0, true)
  put(g, alongZ(new THREE.SphereGeometry(0.0095, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)), mat(pirDome), 0, eyeY, 0.0008)
  const pins = { signal: new THREE.Vector3(-0.00127, boardBottom + 0.003, -0.0045), ground: new THREE.Vector3(0.00127, boardBottom + 0.003, -0.0045) }
  for (const at of Object.values(pins)) put(g, alongZ(new THREE.BoxGeometry(0.0007, 0.0055, 0.0007)), mat(metal), at.x, at.y, at.z + 0.0026)
  g.userData.eye = new THREE.Vector3(0, eyeY, 0.0105)
  g.userData.facing = new THREE.Vector3(0, 0, 1)
  g.userData.pins = pins
  return g
}
/**
 * Light Sensor: a blue board standing on its stud mount like the Motion Sensor's, with a light-dependent resistor (LDR, a
 * little orange disc with a squiggle) facing +z. userData.eye and facing: where it looks from, and which way.
 */
function lightSensorModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  put(g, new THREE.BoxGeometry(0.024, 0.003, 0.008), mat(ledBoard), 0, MOUNT_TOP + 0.0015, 0)
  const boardBottom = MOUNT_TOP + 0.002, boardH = 0.022, eyeY = boardBottom + boardH / 2
  put(g, new THREE.BoxGeometry(0.024, boardH, 0.0016), mat(partMaterial('lightSensor')), 0, eyeY, 0, true)
  put(g, alongZ(new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 24)), mat(ldrFace), 0, eyeY, 0.0023)
  if (!ghost) for (let i = -1; i <= 1; i++) put(g, new THREE.BoxGeometry(0.007, 0.0006, 0.0003), ldrLine, 0, eyeY + i * 0.0018, 0.0039) // its squiggle
  const pins = { signal: new THREE.Vector3(-0.00127, boardBottom + 0.003, -0.0045), ground: new THREE.Vector3(0.00127, boardBottom + 0.003, -0.0045) }
  for (const at of Object.values(pins)) put(g, alongZ(new THREE.BoxGeometry(0.0007, 0.0055, 0.0007)), mat(metal), at.x, at.y, at.z + 0.0026)
  g.userData.eye = new THREE.Vector3(0, eyeY, 0.0042)
  g.userData.facing = new THREE.Vector3(0, 0, 1)
  g.userData.pins = pins
  return g
}
/**
 * Servo Motor: a blue case on its stud mount, with mounting tabs and three wires (brown ground, red power, orange signal),
 * and a white horn on top. The horn's shaft is the middle of the top face. userData.horn turns around its own y (the
 * part's up) as the servo moves; parts built on top turn with it. userData.pins: the signal and ground wire ends.
 */
function servoModel(ghost?: THREE.Material, type: 'servo' | 'servo360' = 'servo'): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const blue = mat(partMaterial(type))
  addMount(g, ghost, 1, 1)
  const top = LAYER, hornH = 0.004, caseTop = top - hornH - 0.0015
  put(g, new THREE.BoxGeometry(0.02, caseTop - MOUNT_TOP, 0.034), blue, 0, (caseTop + MOUNT_TOP) / 2, 0, true)
  put(g, new THREE.BoxGeometry(0.02, 0.0025, 0.039), blue, 0, caseTop - 0.006, 0, true) // the tabs it screws on by
  put(g, new THREE.CylinderGeometry(0.0055, 0.0055, 0.0015, 24), blue, 0, caseTop + 0.00075, 0) // the round boss the shaft comes out of
  const horn = new THREE.Group()
  horn.position.y = top - hornH / 2
  put(horn, new THREE.CylinderGeometry(0.0045, 0.0045, hornH, 24), mat(whitePlastic), 0, 0, 0, true)
  put(horn, new THREE.BoxGeometry(0.0055, hornH * 0.75, 0.034), mat(whitePlastic), 0, -hornH * 0.125, 0, true) // the arm
  for (const z of [-0.014, -0.009, 0.009, 0.014]) put(horn, new THREE.CylinderGeometry(0.0007, 0.0007, hornH, 8), mat(holeDark), 0, 0.0001, z)
  g.add(horn)
  // Wires out of the back (-x side, low down), ending where the cables to the Servo Pi start.
  const wireY = MOUNT_TOP + 0.004
  const wires = [[-0.0026, wireBrown], [0, wireRed], [0.0026, wireOrange]] as const
  for (const [z, wire] of wires) put(g, alongX(new THREE.CylinderGeometry(0.0009, 0.0009, 0.006, 8)), mat(wire), -0.013, wireY, z)
  g.userData.horn = horn
  g.userData.pins = { signal: new THREE.Vector3(-0.016, wireY, 0.0026), ground: new THREE.Vector3(-0.016, wireY, -0.0026) }
  return g
}
/**
 * Stepper Motor: a square black can between two silver end plates, its driver built in, and a round steel hub on top
 * with a flat (so you can see it step). Like the Servo Motor: userData.horn turns about its y, and parts on top turn with it.
 */
function stepperModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  const top = LAYER, hubH = 0.004, caseTop = top - hubH - 0.001, side = 0.03
  const plate = 0.003, can = caseTop - MOUNT_TOP - 2 * plate
  put(g, new THREE.BoxGeometry(side, plate, side), mat(metal), 0, MOUNT_TOP + plate / 2, 0, true)
  put(g, new RoundedBoxGeometry(side - 0.001, can, side - 0.001, 2, 0.002), mat(partMaterial('stepper')), 0, MOUNT_TOP + plate + can / 2, 0)
  put(g, new THREE.BoxGeometry(side, plate, side), mat(metal), 0, caseTop - plate / 2, 0, true)
  for (const x of [-0.011, 0.011]) for (const z of [-0.011, 0.011]) put(g, new THREE.CylinderGeometry(0.0013, 0.0013, 0.0006, 10), mat(holeDark), x, caseTop + 0.0003, z) // screws
  put(g, new THREE.CylinderGeometry(0.0075, 0.0075, 0.0008, 28), mat(metal), 0, caseTop + 0.0004, 0) // the bearing ring
  const horn = new THREE.Group()
  horn.position.y = top - hubH / 2
  put(horn, new THREE.CylinderGeometry(0.006, 0.006, hubH, 28), mat(metal), 0, 0, 0, true)
  put(horn, new THREE.BoxGeometry(0.0016, hubH * 1.02, 0.006), mat(accent), 0, 0, 0.0035) // an orange mark: watch it step
  g.add(horn)
  const wireY = MOUNT_TOP + 0.006
  const wires = [[-0.0026, wireBlack], [0, wireRed], [0.0026, wireOrange]] as const
  for (const [z, wire] of wires) put(g, alongX(new THREE.CylinderGeometry(0.0009, 0.0009, 0.006, 8)), mat(wire), -0.017, wireY, z)
  g.userData.horn = horn
  g.userData.pins = { signal: new THREE.Vector3(-0.02, wireY, 0.0026), ground: new THREE.Vector3(-0.02, wireY, -0.0026) }
  return g
}
/** Wheel Encoder: a green board on its stud mount, standing a slotted black disc in a light gate (its two posts). */
function encoderModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  const top = LAYER / 2
  put(g, new THREE.BoxGeometry(0.028, 0.0016, 0.028), mat(partMaterial('encoder')), 0, MOUNT_TOP + 0.0008, 0, true)
  const disc = new THREE.Group()
  disc.position.set(0, (MOUNT_TOP + top) / 2 + 0.001, 0)
  put(disc, alongX(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0008, 24)), mat(capBlack), 0, 0, 0)
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; put(disc, new THREE.BoxGeometry(0.0009, 0.0012, 0.0012), mat(whitePlastic), 0, Math.cos(a) * 0.0048, Math.sin(a) * 0.0048) } // its slots
  g.add(disc)
  for (const z of [-0.0072, 0.0072]) put(g, new THREE.BoxGeometry(0.006, top - MOUNT_TOP - 0.002, 0.003), mat(capBlack), 0.004, (top + MOUNT_TOP) / 2, z, true) // the light gate's posts
  const wireY = MOUNT_TOP + 0.003
  for (const [z, wire] of [[-0.0026, wireBlack], [0, wireRed], [0.0026, wireOrange]] as const) put(g, alongX(new THREE.CylinderGeometry(0.0008, 0.0008, 0.005, 8)), mat(wire), -0.0145, wireY, z)
  g.userData.pins = { signal: new THREE.Vector3(-0.017, wireY, 0.0026), ground: new THREE.Vector3(-0.017, wireY, -0.0026) }
  return g
}
/** How far a Linear Actuator's or Solenoid's top slides out (m). */
export const STROKE = { actuator: 0.025, solenoid: 0.01, spring: 0.02 } // a Spring's is how far its top can be pressed in

/**
 * Spring: a steel coil spring between a cup on a 1 × 1 stud mount and a round top plate. userData.horn: the top (with what's
 * built on it) presses in, down its own y, by up to STROKE; userData.coil squashes with it.
 */
/** Standoff: a brass hex post between two thin square pads, with one stud on top. */
function standoffModel(H: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), brass = ghost ?? partMaterial('standoff'), pad = 0.003
  put(g, new THREE.CylinderGeometry(0.0065, 0.0065, H - 2 * pad, 6), brass, 0, 0, 0, true)
  for (const s of [-1, 1]) put(g, new RoundedBoxGeometry(STUD * 0.7, pad, STUD * 0.7, 2, 0.001), brass, 0, s * (H - pad) / 2, 0, true)
  put(g, studGeo.clone(), brass, 0, H / 2 + STUD * 0.1, 0, true)
  return g
}
function springModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  const top = LAYER, plate = 0.003, cup = MOUNT_TOP + 0.003
  put(g, new THREE.CylinderGeometry(0.012, 0.013, cup - MOUNT_TOP, 28), mat(darkMetal), 0, (cup + MOUNT_TOP) / 2, 0, true)
  // The coil, from the cup up to the plate, built from its bottom so it can squash by scaling.
  const len = top - plate - cup, turns = 6, r = 0.009
  const helix = new THREE.CatmullRomCurve3(Array.from({ length: turns * 16 + 1 }, (_, n) => { const t = n / (turns * 16), a = t * turns * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, t * len, Math.sin(a) * r) }))
  const coil = put(g, new THREE.TubeGeometry(helix, turns * 24, 0.0012, 8), mat(partMaterial('spring')), 0, cup, 0)
  const horn = new THREE.Group()
  horn.position.y = top - plate / 2
  put(horn, new THREE.CylinderGeometry(0.0125, 0.0125, plate, 28), mat(accent), 0, 0, 0, true)
  g.add(horn)
  g.userData.horn = horn
  g.userData.coil = coil
  return g
}
/**
 * Linear Actuator: a silver tube with a steel rod inside and a cap on its end; Solenoid: a black coil can with a copper
 * band and a steel plunger. Both on a 1 × 1 stud mount. userData.horn (the cap or plunger, with its rod below it, hidden
 * inside the body until it slides out) moves up its own y by up to STROKE; parts built on top move with it.
 */
function sliderModel(type: 'actuator' | 'solenoid', ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  const top = LAYER, capH = 0.004, bodyTop = top - capH, actuator = type === 'actuator'
  if (actuator) {
    put(g, new THREE.CylinderGeometry(0.012, 0.012, bodyTop - 0.002 - MOUNT_TOP, 28), mat(partMaterial(type)), 0, (bodyTop - 0.002 + MOUNT_TOP) / 2, 0, true) // the tube, up to its end seal
    put(g, new THREE.BoxGeometry(0.014, 0.012, 0.03), mat(capBlack), 0.009, MOUNT_TOP + 0.006, 0) // the motor and gearbox along its side
    put(g, new THREE.CylinderGeometry(0.0125, 0.0125, 0.002, 28), mat(capBlack), 0, bodyTop - 0.001, 0) // the end seal
  } else {
    put(g, new THREE.BoxGeometry(0.026, bodyTop - MOUNT_TOP, 0.026), mat(partMaterial(type)), 0, (bodyTop + MOUNT_TOP) / 2, 0, true)
    put(g, new THREE.CylinderGeometry(0.0105, 0.0105, 0.012, 24), mat(copper), 0, (bodyTop + MOUNT_TOP) / 2, 0.0085) // the coil, seen through a window
  }
  const horn = new THREE.Group()
  horn.position.y = top - capH / 2
  const rod = STROKE[type] + capH
  put(horn, new THREE.CylinderGeometry(actuator ? 0.004 : 0.005, actuator ? 0.004 : 0.005, rod, 16), mat(metal), 0, -rod / 2, 0) // below the cap, inside the body
  put(horn, actuator ? new THREE.CylinderGeometry(0.009, 0.009, capH, 24) : new THREE.CylinderGeometry(0.0075, 0.0075, capH, 24), mat(actuator ? accent : metal), 0, 0, 0, true)
  g.add(horn)
  const wireY = MOUNT_TOP + 0.004
  const wires = [[-0.0026, wireBlack], [0, wireRed], [0.0026, wireOrange]] as const
  for (const [z, wire] of wires) put(g, alongX(new THREE.CylinderGeometry(0.0009, 0.0009, 0.006, 8)), mat(wire), -0.016, wireY, z)
  g.userData.horn = horn
  g.userData.pins = { signal: new THREE.Vector3(-0.019, wireY, 0.0026), ground: new THREE.Vector3(-0.019, wireY, -0.0026) }
  return g
}
/**
 * Where a Claw's jaws are, in its own frame (m): they reach CLAW.reach out of its front face, and slide apart in x from
 * CLAW.shut to CLAW.open (each jaw's inside face, from the middle). What's between them when it closes is held.
 */
export const CLAW = { reach: 0.05, open: 0.046, shut: 0.008, thick: 0.005, tall: 0.022 }
/**
 * Claw: a parallel gripper on a 2 × 1 stud mount. A rounded dark case holds its servo (a blue top with a white horn and two
 * silver gears it turns); two steel guide rods run across its front, and an orange jaw slides on them each side: a carriage
 * block and a finger that tapers to its tip, with ridged rubber pads on the inside. userData.jaws: the two jaws (x < 0
 * first); the simulation slides them. userData.pins: the servo's wire ends.
 */
function clawModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 2, 1)
  const caseH = LAYER - MOUNT_TOP - 0.001, caseW = 2 * STUD - 0.006, caseD = STUD - 0.006
  const y = MOUNT_TOP + caseH / 2, caseTop = MOUNT_TOP + caseH, front = STUD / 2
  put(g, new RoundedBoxGeometry(caseW, caseH, caseD, 3, 0.0025), mat(partMaterial('claw')), 0, y, 0)
  // The servo inside, seen from above: its blue top, a white horn, and the two gears it turns.
  put(g, new RoundedBoxGeometry(0.03, 0.002, 0.018, 2, 0.0008), mat(servoBlue), -0.016, caseTop + 0.0006, -0.002)
  put(g, new THREE.CylinderGeometry(0.0035, 0.0035, 0.0012, 20), mat(whitePlastic), -0.008, caseTop + 0.0022, -0.002)
  put(g, new RoundedBoxGeometry(0.014, 0.001, 0.003, 1, 0.0005), mat(whitePlastic), -0.008, caseTop + 0.0028, -0.002)
  for (const [x, r] of [[0.012, 0.0062], [0.025, 0.0048]]) {
    const teeth = Array.from({ length: 14 }, (_, i) => new THREE.BoxGeometry(0.0014, 0.0012, 0.0014).translate(r, 0, 0).rotateY((i / 14) * 2 * Math.PI))
    put(g, mergeGeometries([new THREE.CylinderGeometry(r, r, 0.0012, 24), ...teeth]), mat(metal), x, caseTop + 0.0007, -0.002)
    put(g, new THREE.CylinderGeometry(0.001, 0.001, 0.0016, 10), mat(darkMetal), x, caseTop + 0.0009, -0.002)
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    put(g, new THREE.CylinderGeometry(0.0013, 0.0013, 0.0006, 12), mat(metal), x * (caseW / 2 - 0.004), caseTop + 0.0003, z * (caseD / 2 - 0.004))
  }
  // A front plate with two steel guide rods across it, wide enough for the jaws wide open.
  const railW = 2 * (CLAW.open + 2 * CLAW.thick)
  put(g, new RoundedBoxGeometry(railW, CLAW.tall * 0.9, 0.003, 2, 0.001), mat(barMetal), 0, y, front + 0.0015)
  for (const dy of [0.0055, -0.0055]) put(g, alongX(new THREE.CylinderGeometry(0.0012, 0.0012, railW + 0.004, 12)), mat(metal), 0, y + dy, front + 0.0046)
  for (const side of [1, -1]) for (const dy of [0.0055, -0.0055]) {
    put(g, alongX(new THREE.CylinderGeometry(0.0022, 0.0022, 0.002, 14)), mat(darkMetal), side * (railW / 2 + 0.001), y + dy, front + 0.0046) // the rods' end caps
  }
  // Each jaw: a carriage on the rods and a finger out the front, its rubber pads on the side that faces the other jaw.
  const finger = new THREE.Shape() // side profile: z forward from the carriage, y up; tall at the root, narrower at the tip
  const root = 0.008, tip = front + CLAW.reach, half = CLAW.tall / 2
  finger.moveTo(front + root, y - half).lineTo(tip - 0.002, y - half * 0.55).quadraticCurveTo(tip, y - half * 0.55, tip, y - half * 0.35)
    .lineTo(tip, y + half * 0.35).quadraticCurveTo(tip, y + half * 0.55, tip - 0.002, y + half * 0.55).lineTo(front + root, y + half).closePath()
  const fingerGeo = sideProfile(finger, CLAW.thick, 0.0006)
  const ridges = mergeGeometries(Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(0.0008, CLAW.tall * 0.55, 0.0024).translate(0, y, front + root + 0.004 + i * 0.0062)))
  const jaws = [-1, 1].map((side) => {
    const jaw = new THREE.Group()
    jaw.position.x = side * (CLAW.open + CLAW.thick / 2)
    put(jaw, new RoundedBoxGeometry(CLAW.thick * 1.6, CLAW.tall * 0.9, root - 0.003, 2, 0.001), mat(jawOrange), side * CLAW.thick * 0.3, y, front + 0.003 + (root - 0.003) / 2)
    put(jaw, fingerGeo, mat(jawOrange), 0, 0, 0)
    put(jaw, ridges, mat(gripRubber), -side * (CLAW.thick / 2 + 0.0002), 0, 0)
    g.add(jaw)
    return jaw
  })
  const wireY = MOUNT_TOP + 0.004
  const wires = [[-0.0026, wireBrown], [0, wireRed], [0.0026, wireOrange]] as const
  for (const [z, wire] of wires) put(g, alongX(new THREE.CylinderGeometry(0.0009, 0.0009, 0.006, 8)), mat(wire), -STUD + 0.001, wireY, z)
  g.userData.jaws = jaws
  g.userData.pins = { signal: new THREE.Vector3(-STUD - 0.002, wireY, 0.0026), ground: new THREE.Vector3(-STUD - 0.002, wireY, -0.0026) }
  return g
}
const servoBlue = plastic(0x2f6fd6)
const gripRubber = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.9 })
const jawOrange = plastic(0xf08a24)
/** Solar Panel: a silver frame on a 2 × 2 stud mount, with a 4 × 4 grid of dark blue cells facing up. */
function solarModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 2, 2)
  const top = LAYER / 2, size = 2 * STUD - 0.002, cell = (size - 0.008) / 4
  put(g, new THREE.BoxGeometry(size, top - MOUNT_TOP, size), mat(barMetal), 0, (top + MOUNT_TOP) / 2, 0, true)
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    put(g, new THREE.BoxGeometry(cell - 0.001, 0.0006, cell - 0.001), mat(solarCell), (i - 1.5) * cell, top + 0.0003, (k - 1.5) * cell)
  }
  return g
}
const solarCell = new THREE.MeshStandardMaterial({ color: 0x1b2f5e, roughness: 0.25, metalness: 0.3 })
const wireBrown = plastic(0x5b3a24)
const wireOrange = plastic(0xf08a24)
const pirDome = new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.55 })
const ldrFace = new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.4 }) // an LDR's orange window
const ldrLine = new THREE.MeshBasicMaterial({ color: 0x5a2d0c })
/** The LED's color without its faint traces of the other channels, which turn white when it glows very bright. */
const pureGlow = (c: THREE.Color) => new THREE.Color(...c.toArray().map((v) => (v < 0.1 ? 0 : v)))
const legGeo = new THREE.CylinderGeometry(0.0003, 0.0003, 0.005, 6)
const postGeo = new THREE.BoxGeometry(0.0008, 0.005, 0.0004)
const coreGeo = new THREE.SphereGeometry(0.0022, 16, 10)
const ledBoard = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 })
const soundHole = new THREE.MeshStandardMaterial({ color: 0x050505 })
const resistorTan = new THREE.MeshStandardMaterial({ color: 0xd9b98a, roughness: 0.6 })

/**
 * Distance Sensor: an ultrasonic board standing on a 1×1 stud mount, its two silver eyes facing +z (one clicks, the other
 * listens for the echo). userData.eye: the point between its eyes it measures from, facing userData.facing;
 * userData.pins: where its four wires plug into the header on its back (5V, trigger, echo, ground).
 */
function distanceModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  put(g, new THREE.BoxGeometry(0.03, 0.003, 0.008), mat(ledBoard), 0, MOUNT_TOP + 0.0015, 0.002) // the foot the board stands in
  const boardBottom = MOUNT_TOP + 0.002, boardH = 0.02, eyeY = boardBottom + boardH / 2
  put(g, new THREE.BoxGeometry(0.038, boardH, 0.0016), mat(partMaterial('distance')), 0, eyeY, 0.002, true)
  for (const x of [-0.0095, 0.0095]) {
    put(g, alongZ(new THREE.CylinderGeometry(0.0065, 0.0065, 0.011, 28)), mat(metal), x, eyeY, 0.0083)
    put(g, alongZ(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0004, 24)), mat(eyeMesh), x, eyeY, 0.014) // the mesh over each eye
  }
  put(g, new THREE.BoxGeometry(0.005, 0.002, 0.0015), mat(metal), 0, boardBottom + boardH - 0.0025, 0.0034) // the crystal
  const pins = {
    vcc: new THREE.Vector3(-0.00381, boardBottom + 0.0025, -0.0045), trigger: new THREE.Vector3(-0.00127, boardBottom + 0.0025, -0.0045),
    echo: new THREE.Vector3(0.00127, boardBottom + 0.0025, -0.0045), ground: new THREE.Vector3(0.00381, boardBottom + 0.0025, -0.0045),
  }
  for (const at of Object.values(pins)) put(g, alongZ(new THREE.BoxGeometry(0.0007, 0.0055, 0.0007)), mat(metal), at.x, at.y, at.z + 0.0026)
  g.userData.eye = new THREE.Vector3(0, eyeY, 0.0145)
  g.userData.facing = new THREE.Vector3(0, 0, 1)
  g.userData.pins = pins
  return g
}
/**
 * Line Sensor: like the Color Sensor, a 1×1 stud mount with an arm reaching forward (+z) over the edge, and a small green
 * board on its end looking straight down with its infrared pair (a clear LED and a dark receiver). One signal pin and ground.
 */
function lineSensorModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2
  const mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const armY = mountTop + 0.002, reach = 0.032
  put(g, new THREE.BoxGeometry(0.008, 0.003, reach + 0.004), mat(darkMetal), 0, armY, reach / 2 - 0.002) // the arm
  put(g, new THREE.BoxGeometry(0.012, 0.0016, 0.02), mat(partMaterial('line')), 0, armY - 0.0023, reach, true) // the head's board
  put(g, new THREE.CylinderGeometry(0.0022, 0.0022, 0.003, 12), mat(whiteLight), 0, armY - 0.0045, reach - 0.003) // the infrared LED
  put(g, new THREE.CylinderGeometry(0.0022, 0.0022, 0.003, 12), mat(sensorChip), 0, armY - 0.0045, reach + 0.003) // its receiver
  const pins = { signal: new THREE.Vector3(-0.00127, mountTop + 0.005, -0.012), ground: new THREE.Vector3(0.00127, mountTop + 0.005, -0.012) }
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  for (const at of Object.values(pins)) put(g, pinGeo, mat(metal), at.x, at.y - 0.0025, at.z)
  g.userData.eye = new THREE.Vector3(0, armY - 0.006, reach)
  g.userData.facing = new THREE.Vector3(0, -1, 0)
  g.userData.pins = pins
  return g
}
/**
 * MCP3008 Chip: a black 16-pin chip on a small green board on a 2×1 mount. userData.pins: its SPI pins to the Pi (vdd, clk,
 * miso, mosi, cs, gnd) along the back edge, and ch0–ch7 along the front, where knobs and joysticks plug in.
 */
function adcModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2, mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(2 * STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const boardTop = mountTop + 0.0016
  put(g, new THREE.BoxGeometry(0.05, 0.0016, 0.03), mat(partMaterial('adc')), 0, mountTop + 0.0008, 0, true)
  put(g, new THREE.BoxGeometry(0.02, 0.004, 0.0075), mat(ledBoard), 0, boardTop + 0.002, 0, true) // the chip
  for (let i = 0; i < 8; i++) for (const z of [-0.0045, 0.0045]) put(g, new THREE.BoxGeometry(0.0006, 0.003, 0.0012), mat(metal), -0.0089 + i * 0.00254, boardTop + 0.0012, z) // its legs
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  const row = (names: string[], z: number) => Object.fromEntries(names.map((n, i) => [n, new THREE.Vector3((i - (names.length - 1) / 2) * 0.00254 * 1.6, boardTop + 0.005, z)]))
  const pins = { ...row(['vdd', 'clk', 'miso', 'mosi', 'cs', 'gnd'], -0.012), ...row(['ch0', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7'], 0.012) }
  for (const at of Object.values(pins)) put(g, pinGeo, mat(metal), at.x, at.y - 0.0025, at.z)
  g.userData.pins = pins
  return g
}
/**
 * OLED Screen: a 2:1 screen behind black glass, facing up, on a blue board on a 2×1 mount.
 * userData.screen: the canvas it's drawn on (see ui/oled-screen.ts), its texture and what was last drawn; userData.pins: gnd, vcc, scl, sda.
 */
function oledModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2, mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(2 * STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const boardTop = mountTop + 0.0016
  put(g, new THREE.BoxGeometry(0.074, 0.0016, 0.036), mat(partMaterial('oled')), 0, mountTop + 0.0008, 0, true)
  put(g, new THREE.BoxGeometry(0.066, 0.002, 0.03), mat(ledBoard), 0, boardTop + 0.001, 0.002, true) // the glass
  if (!ghost) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 })
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const face = put(g, new THREE.PlaneGeometry(0.058, 0.029).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }), 0, boardTop + 0.0021, 0.002)
    face.raycast = () => {}
    g.userData.screen = { canvas, texture, drawn: null }
  }
  const pins = ['gnd', 'vcc', 'scl', 'sda'].map((n, i) => [n, new THREE.Vector3((i - 1.5) * 0.00254, boardTop + 0.005, -0.0155)] as const)
  for (const [, at] of pins) put(g, new THREE.BoxGeometry(0.0007, 0.005, 0.0007), mat(metal), at.x, at.y - 0.0025, at.z)
  g.userData.pins = Object.fromEntries(pins)
  return g
}
/** Temperature Sensor: a little black three-legged sensor (flat face forward) on its module board. userData.pins: signal and ground. */
function tempModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const boardTop = moduleBoard(g, ghost)
  for (const x of [-0.00127, 0, 0.00127]) put(g, new THREE.BoxGeometry(0.0005, 0.006, 0.0005), mat(metal), x, boardTop + 0.003, 0.002)
  const body = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0055, 20, 1, false, -Math.PI / 2, Math.PI) // a half round, flat at -z… turned below
  put(g, body.rotateY(Math.PI), mat(partMaterial('temp')), 0, boardTop + 0.0088, 0.002, true)
  put(g, new THREE.BoxGeometry(0.0052, 0.0055, 0.0003), mat(partMaterial('temp')), 0, boardTop + 0.0088, 0.002)
  g.userData.pins = modulePins(g, boardTop, ghost)
  return g
}
/** Moisture Sensor: a black soil probe standing on its mount, with a white "wet line" near its tip. userData.pins: signal and ground. */
function moistureModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  put(g, new THREE.BoxGeometry(0.02, 0.003, 0.008), mat(ledBoard), 0, MOUNT_TOP + 0.0015, 0)
  const bottom = MOUNT_TOP + 0.002, h = 0.026
  put(g, new THREE.BoxGeometry(0.014, h, 0.0016), mat(partMaterial('moisture')), 0, bottom + h / 2, 0, true)
  put(g, new THREE.BoxGeometry(0.012, 0.0045, 0.0026), mat(darkMetal), 0, bottom + h - 0.004, 0) // its chip, under a cover
  if (!ghost) put(g, new THREE.BoxGeometry(0.014, 0.0008, 0.0018), whiteLight, 0, bottom + 0.009, 0)
  const pins = { signal: new THREE.Vector3(-0.00127, bottom + 0.003, -0.0045), ground: new THREE.Vector3(0.00127, bottom + 0.003, -0.0045) }
  for (const at of Object.values(pins)) put(g, alongZ(new THREE.BoxGeometry(0.0007, 0.0055, 0.0007)), mat(metal), at.x, at.y, at.z + 0.0026)
  g.userData.pins = pins
  return g
}
/**
 * Relay: a blue relay cube and a green screw terminal (forward, +z) on its module board.
 * userData.pins: signal and ground (from the Pi); userData.out: the terminal, where a Fan or Water Pump's wires go.
 */
function relayModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const boardTop = moduleBoard(g, ghost)
  put(g, new THREE.BoxGeometry(0.015, 0.012, 0.013), mat(partMaterial('relay')), 0, boardTop + 0.006, -0.0005, true)
  put(g, new THREE.BoxGeometry(0.012, 0.007, 0.006), mat(terminalGreen), 0, boardTop + 0.0035, 0.008, true)
  for (const x of [-0.004, 0, 0.004]) put(g, new THREE.CylinderGeometry(0.0013, 0.0013, 0.0004, 12), mat(metal), x, boardTop + 0.0072, 0.008)
  g.userData.pins = modulePins(g, boardTop, ghost)
  g.userData.out = new THREE.Vector3(0, boardTop + 0.007, 0.011)
  return g
}
/** Fan: a 40 mm black fan standing on its mount, blowing forward (+z). userData.blades spins (about z) while it runs. */
function fanModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -1.5 * LAYER, mountTop = bottom + STUD * 0.2 + 0.0005, black = mat(partMaterial('fan'))
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const size = 0.036, t = 0.003, depth = 0.01, cy = mountTop + size / 2
  for (const [x, y, w, h] of [[0, -1, size, t], [0, 1, size, t], [-1, 0, t, size], [1, 0, t, size]]) put(g, new THREE.BoxGeometry(w, h, depth), black, x * (size - t) / 2, cy + y * (size - t) / 2, 0, true)
  put(g, alongZ(new THREE.CylinderGeometry(0.0165, 0.0165, depth * 0.6, 32, 1, true)), mat(rubber), 0, cy, 0) // the round duct inside the frame
  const blades = new THREE.Group()
  blades.position.set(0, cy, 0.001)
  put(blades, alongZ(new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 24)), black, 0, 0, 0)
  for (let i = 0; i < 7; i++) {
    const blade = put(blades, new THREE.BoxGeometry(0.0055, 0.0095, 0.0008), black, 0, 0, 0)
    blade.geometry.translate(0, 0.0105, 0)
    blade.rotation.set(0.5, 0, (i / 7) * Math.PI * 2, 'ZXY')
  }
  g.add(blades)
  g.userData.blades = blades
  const pins = { plus: new THREE.Vector3(-0.0013, mountTop + 0.003, -0.006), minus: new THREE.Vector3(0.0013, mountTop + 0.003, -0.006) }
  g.userData.pins = pins
  return g
}
/**
 * Water Pump: a small black pump on its mount, with a clear tube up and over that pours forward (+z).
 * userData.water: the stream, shown while it runs; userData.pins: plus and minus.
 */
function pumpModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  addMount(g, ghost, 1, 1)
  const top = MOUNT_TOP + 0.016
  put(g, new THREE.CylinderGeometry(0.0085, 0.0085, 0.016, 28), mat(partMaterial('pump')), 0, MOUNT_TOP + 0.008, -0.002, true)
  const tube = mat(tubeClear)
  put(g, new THREE.CylinderGeometry(0.0022, 0.0022, 0.012, 14), tube, 0, top + 0.004, -0.002)
  put(g, alongZ(new THREE.CylinderGeometry(0.0022, 0.0022, 0.02, 14)), tube, 0, top + 0.01, 0.008)
  if (!ghost) {
    const water = put(g, new THREE.CylinderGeometry(0.0015, 0.0009, 0.02, 12), waterBlue, 0, top - 0.0005, 0.018)
    water.visible = false
    water.raycast = () => {}
    g.userData.water = water
  }
  g.userData.pins = { plus: new THREE.Vector3(-0.0013, MOUNT_TOP + 0.004, -0.0105), minus: new THREE.Vector3(0.0013, MOUNT_TOP + 0.004, -0.0105) }
  return g
}
const terminalGreen = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.7 })
const tubeClear = new THREE.MeshStandardMaterial({ color: 0xdfeff7, roughness: 0.2, transparent: true, opacity: 0.6 })
const waterBlue = new THREE.MeshStandardMaterial({ color: 0x3aa0ff, roughness: 0.1, transparent: true, opacity: 0.75 })
/** Knob: a potentiometer on its module board, with a black knob and a white pointer. userData.cap turns (about y) with its value. */
function knobModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const boardTop = moduleBoard(g, ghost)
  put(g, new THREE.BoxGeometry(0.016, 0.007, 0.016), mat(darkMetal), 0, boardTop + 0.0035, 0.002, true) // the potentiometer's body
  const cap = new THREE.Group()
  cap.position.set(0, boardTop + 0.007, 0.002)
  put(cap, new THREE.CylinderGeometry(0.0085, 0.0095, 0.011, 28), mat(partMaterial('knob')), 0, 0.0055, 0, true)
  put(cap, new THREE.BoxGeometry(0.0012, 0.0008, 0.007), mat(whiteLight), 0, 0.0112, 0.0042) // the pointer
  g.add(cap)
  g.userData.cap = cap
  g.userData.pins = modulePins(g, boardTop, ghost)
  return g
}
/** Joystick: a thumb stick on its module board. userData.stick tilts (about x and z) with its x and y; userData.pins: x and y. */
function joystickModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const boardTop = moduleBoard(g, ghost)
  put(g, new THREE.BoxGeometry(0.02, 0.008, 0.02), mat(darkMetal), 0, boardTop + 0.004, 0.002, true) // the gimbal's box
  put(g, new THREE.SphereGeometry(0.0075, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(ledBoard), 0, boardTop + 0.008, 0.002)
  const stick = new THREE.Group()
  stick.position.set(0, boardTop + 0.008, 0.002)
  put(stick, new THREE.CylinderGeometry(0.0018, 0.0018, 0.012, 12), mat(metal), 0, 0.006, 0)
  put(stick, new THREE.CylinderGeometry(0.0075, 0.0075, 0.004, 24), mat(partMaterial('joystick')), 0, 0.013, 0, true) // the thumb cap
  g.add(stick)
  g.userData.stick = stick
  const { signal, ground } = modulePins(g, boardTop, ghost)
  g.userData.pins = { x: signal, y: ground }
  return g
}
/**
 * Limit Switch: a black microswitch on a 1×1 mount, with a metal lever and a roller reaching forward (+z) past the cell's edge.
 * userData.eye: the body's front, feeling forward along the lever (userData.facing); userData.pins: signal and ground.
 */
function limitModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2
  const mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const h = 0.012, top = mountTop + h
  put(g, new THREE.BoxGeometry(0.02, h, 0.026), mat(partMaterial('limit')), 0, mountTop + h / 2, 0.002, true) // the switch's body
  put(g, new THREE.BoxGeometry(0.003, 0.002, 0.004), mat(whiteLight), 0, top + 0.001, 0.012) // its plunger, under the lever
  const tipZ = 0.03, lever = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.0006, 0.032), mat(metal))
  lever.position.set(0, top + 0.003, tipZ - 0.016)
  lever.rotation.x = -0.12 // rises a little toward its tip, like a real one
  g.add(lever)
  put(g, new THREE.CylinderGeometry(0.0025, 0.0025, 0.004, 14).rotateZ(Math.PI / 2), mat(sensorChip), 0, top + 0.005, tipZ) // the roller
  const pins = { signal: new THREE.Vector3(-0.00127, mountTop + 0.005, -0.014), ground: new THREE.Vector3(0.00127, mountTop + 0.005, -0.014) }
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  for (const at of Object.values(pins)) put(g, pinGeo, mat(metal), at.x, at.y - 0.0025, at.z)
  g.userData.eye = new THREE.Vector3(0, top + 0.005, 0.015) // the body's front: it feels out along the lever (LIMIT_REACH)
  g.userData.facing = new THREE.Vector3(0, 0, 1)
  g.userData.pins = pins
  return g
}
/**
 * Color Sensor: a 1×1 stud mount with an arm reaching forward (+z) over the edge of whatever it's on, and a small head on the
 * arm's end looking straight down, with a white light beside its eye (real color sensors light what they look at).
 * userData.eye: where it looks from, facing userData.facing (down); userData.pins: its 4-pin header (3V3, SDA, SCL, ground).
 */
function colorModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const bottom = -LAYER / 2 // 1 layer tall, centered on its cell
  const mountTop = bottom + STUD * 0.2 + 0.0005
  put(g, new THREE.BoxGeometry(STUD - 0.002, mountTop - bottom, STUD - 0.002), ghost ?? mountGray, 0, (mountTop + bottom) / 2, 0, true)
  const armY = mountTop + 0.002, reach = 0.036 // the head's center: a stud's width out, past the cell's front edge
  put(g, new THREE.BoxGeometry(0.008, 0.003, reach + 0.004), mat(darkMetal), 0, armY, reach / 2 - 0.002) // the arm
  put(g, new THREE.BoxGeometry(0.018, 0.0016, 0.018), mat(partMaterial('color')), 0, armY - 0.0023, reach, true) // the head's board
  put(g, new THREE.BoxGeometry(0.004, 0.0012, 0.004), mat(sensorChip), -0.003, armY - 0.0037, reach) // the eye
  put(g, new THREE.CylinderGeometry(0.0018, 0.0018, 0.0012, 12), mat(whiteLight), 0.004, armY - 0.0037, reach) // its light
  const pins = {
    vcc: new THREE.Vector3(-0.00381, mountTop + 0.005, -0.012), sda: new THREE.Vector3(-0.00127, mountTop + 0.005, -0.012),
    scl: new THREE.Vector3(0.00127, mountTop + 0.005, -0.012), ground: new THREE.Vector3(0.00381, mountTop + 0.005, -0.012),
  }
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.005, 0.0007)
  for (const at of Object.values(pins)) put(g, pinGeo, mat(metal), at.x, at.y - 0.0025, at.z)
  g.userData.eye = new THREE.Vector3(-0.003, armY - 0.0044, reach)
  g.userData.facing = new THREE.Vector3(0, -1, 0)
  g.userData.pins = pins
  return g
}
const sensorChip = new THREE.MeshStandardMaterial({ color: 0x8a6d3b, roughness: 0.4 })
const whiteLight = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8 })
const eyeMesh = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.9 })

/** Axle: two gray pillow-block bearings on a stud mount, with a metal rod through both. */
function axleModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const mat = (m: THREE.Material) => ghost ?? m
  const gray = mat(partMaterial('axle'))
  addMount(g, ghost)
  const blockW = 0.008, blockD = 0.024, r = 0.0105
  for (const side of [1, -1]) {
    const x = side * 0.012
    // Pillow block: a box from the mount up to the rod, with a rounded top around the rod.
    put(g, new THREE.BoxGeometry(blockW, -MOUNT_TOP, blockD), gray, x, MOUNT_TOP / 2, 0, true)
    put(g, alongX(new THREE.CylinderGeometry(r, r, blockW, 28)), gray, x, 0, 0, true)
    put(g, alongX(new THREE.CylinderGeometry(0.006, 0.006, blockW + 0.001, 20)), mat(metal), x, 0, 0) // bearing ring
    // Bolts holding the block to the mount.
    for (const z of [-0.0085, 0.0085]) put(g, new THREE.CylinderGeometry(0.0018, 0.0018, 0.0012, 10), mat(darkMetal), x, MOUNT_TOP + 0.0006, z)
  }
  put(g, alongX(new THREE.CylinderGeometry(0.003, 0.003, 2 * SHAFT_REACH, 12)), mat(metal), 0, 0, 0) // the rod
  return g
}

/** Rod: a plain metal rod along x, thin enough to slide through a bar's hole. */
function rodModel(length: number, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  put(g, alongX(new THREE.CylinderGeometry(0.0024, 0.0024, length - 0.001, 16)), ghost ?? metal, 0, 0, 0)
  return g
}

/** Axle Collar: a steel ring round a rod (along x), with its set screw on top. */
function collarModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  put(g, alongX(new THREE.CylinderGeometry(0.0072, 0.0072, U - 0.001, 20)), ghost ?? metal, 0, 0, 0)
  put(g, new THREE.CylinderGeometry(0.0016, 0.0016, 0.002, 8), ghost ?? metal, 0, 0.0078, 0)
  return g
}

/** Servo Pi: the board (see servo-pi.ts) on a 3 × 2 stud mount. */
function piModel(ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  addMount(g, ghost, 3, 2)
  const board = servoPiBoard(ghost)
  board.position.y = MOUNT_TOP
  g.add(board)
  return g
}

/** A board or battery model (bottom at y = 0) on a stud mount of w × d studs. */
function boardModel(board: THREE.Group, ghost: THREE.Material | undefined, w: number, d: number): THREE.Group {
  const g = new THREE.Group()
  addMount(g, ghost, w, d)
  board.position.y = MOUNT_TOP
  g.add(board)
  return g
}

/** Lay a cylinder (which Three.js makes standing up) along the x or z axis, or leave it standing (y). */
export function orient(o: THREE.Object3D, axis: Axis): void {
  o.rotation.set(axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0)
}

/** Rubber tire: rounded profile spun into a ring (a lathe), plus tread lugs around the outside. */
function tireGeometry(): THREE.BufferGeometry {
  const { radius: R, width: Wd } = WHEEL
  const inner = R * 0.68, c = 0.006 // c: how rounded the tire's shoulders are
  const profile: THREE.Vector2[] = [new THREE.Vector2(inner, -Wd / 2)]
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); profile.push(new THREE.Vector2(R - 0.002 - c + Math.sin(a) * c, -Wd / 2 + c - Math.cos(a) * c)) }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); profile.push(new THREE.Vector2(R - 0.002 - c + Math.cos(a) * c, Wd / 2 - c + Math.sin(a) * c)) }
  profile.push(new THREE.Vector2(inner, Wd / 2))
  const parts: THREE.BufferGeometry[] = [new THREE.LatheGeometry(profile, 48)]
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    parts.push(new THREE.BoxGeometry(0.004, Wd * 0.75, 0.006).rotateY(-a).translate(Math.cos(a) * (R - 0.0015), 0, Math.sin(a) * (R - 0.0015)))
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))
}

/** Yellow hub: a thin web, a center boss, five spokes and an outer rim, like the TT wheel in the photo. */
function hubGeometry(): THREE.BufferGeometry {
  const { radius: R, width: Wd } = WHEEL
  const inner = R * 0.68
  const parts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(inner, inner, Wd * 0.35, 32), // web
    new THREE.CylinderGeometry(inner, inner, Wd * 0.9, 32, 1, true), // rim, open-ended tube
    new THREE.CylinderGeometry(R * 0.2, R * 0.2, Wd * 1.0, 20), // boss around the shaft
  ]
  for (let i = 0; i < 5; i++) {
    parts.push(new THREE.BoxGeometry(inner * 0.95, Wd * 0.8, 0.005).translate(inner * 0.475, 0, 0).rotateY((i / 5) * Math.PI * 2))
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))
}

const tireGeo = tireGeometry()
const hubGeo = hubGeometry()
// The Large Wheel is the same wheel stretched out (not wider), so it sits on a shaft end exactly like the small one.
const k = WHEEL.bigRadius / WHEEL.radius
const bigTireGeo = tireGeo.clone().scale(k, 1, k)
const bigHubGeo = hubGeo.clone().scale(k, 1, k)
const hubMat = new THREE.MeshStandardMaterial({ color: 0xf07c2a, roughness: 0.4, side: THREE.DoubleSide })
const gearMat = new THREE.MeshStandardMaterial({ color: 0xa9b3be, roughness: 0.45 }) // light gray plastic
const bossMat = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.5 })
hubMat.userData.shared = gearMat.userData.shared = true // used by every wheel or gear: clone before recoloring one
/** A copy of a shared material that one wheel or gear can recolor on its own. */
const own = (m: THREE.MeshStandardMaterial) => Object.assign(m.clone(), { userData: {} })

/** A gear standing on y, like the wheel parts: a disk with teeth around its pitch circle, holes to lighten it, and a hub. */
const gearGeos = new Map<Teeth, THREE.BufferGeometry>()
function gearGeometry(teeth: Teeth): THREE.BufferGeometry {
  let geo = gearGeos.get(teeth)
  if (geo) return geo
  const R = gearRadius(teeth) * U, depth = 0.0045, W = GEAR.width
  const shape = new THREE.Shape()
  // Each tooth: up the flank, across the tip, down the flank, along the root (a simple trapezoid profile).
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, step = (Math.PI * 2) / teeth
    const at = (r: number, t: number) => [Math.cos(a + t * step) * r, Math.sin(a + t * step) * r] as const
    const pts = [at(R - depth / 2, 0), at(R + depth / 2, 0.18), at(R + depth / 2, 0.42), at(R - depth / 2, 0.6)]
    pts.forEach(([x, y], k) => (i === 0 && k === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  }
  shape.closePath()
  shape.holes.push(new THREE.Path().absarc(0, 0, 0.003, 0, Math.PI * 2, true)) // the axle hole
  // Bigger gears get lightening holes between the hub and the teeth, like kit gears.
  if (teeth >= 24) {
    const ring = (R - depth) * 0.55, hole = (R - depth) * (teeth === 40 ? 0.22 : 0.2), count = teeth === 40 ? 6 : 4
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      shape.holes.push(new THREE.Path().absarc(Math.cos(a) * ring, Math.sin(a) * ring, hole, 0, Math.PI * 2, true))
    }
  }
  geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -W / 2).rotateX(Math.PI / 2)
  gearGeos.set(teeth, geo)
  return geo
}
const bossGeo = new THREE.CylinderGeometry(0.0055, 0.0055, GEAR.width * 1.5, 20)

/** A Pulley standing on y: a wheel with a round groove round its rim for the belt (at its pitch radius), and a flange each side. */
const pulleyGeos = new Map<Teeth, THREE.BufferGeometry>()
function pulleyGeometry(teeth: Teeth): THREE.BufferGeometry {
  let geo = pulleyGeos.get(teeth)
  if (geo) return geo
  const R = gearRadius(teeth) * U, W = GEAR.width / 2, groove = 0.0018
  const profile = [[0.003, -W], [R + 0.0015, -W], [R + 0.0015, -W * 0.6], ...Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8 - 0.5); return [R - groove * Math.cos(a), W * 0.6 * Math.sin(a)] }), [R + 0.0015, W * 0.6], [R + 0.0015, W], [0.003, W]]
  geo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48)
  pulleyGeos.set(teeth, geo)
  return geo
}
/** A Cam's or Crank's outline round its shaft (m), across it: the points a collider and the mesh are made from (CAM_U). */
export function camOutline(kind: 'cam' | 'crank'): [number, number][] {
  const circle = (cx: number, r: number, n = 48) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, Math.sin(a) * r] as [number, number] })
  if (kind === 'crank') return circle(CAM_U.offset * U, CAM_U.crank * U)
  // The pear: the outline (convex hull) round the base circle and a small one at the lobe's tip.
  const pts = [...circle(0, CAM_U.base * U), ...circle((CAM_U.lobe - 1) * U, U)].sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const cross = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  return [...half(pts), ...half([...pts].reverse())]
}
/** A Cam (pear-shaped) or a Crank (a disk off its shaft, with a peg on it) standing on y, like a gear. */
const camGeos = new Map<string, THREE.BufferGeometry>()
function camGeometry(kind: 'cam' | 'crank'): THREE.BufferGeometry {
  let geo = camGeos.get(kind)
  if (geo) return geo
  const shape = new THREE.Shape(camOutline(kind).map(([x, y]) => new THREE.Vector2(x, y)))
  shape.holes.push(new THREE.Path().absarc(0, 0, 0.003, 0, Math.PI * 2, true))
  const parts: THREE.BufferGeometry[] = [new THREE.ExtrudeGeometry(shape, { depth: GEAR.width, bevelEnabled: false }).translate(0, 0, -GEAR.width / 2).rotateX(Math.PI / 2)]
  if (kind === 'crank') parts.push(new THREE.CylinderGeometry(0.003, 0.003, GEAR.width * 1.6, 16).translate((CAM_U.offset + CAM_U.crank - 1) * U, 0, 0)) // the crank pin
  geo = parts.length > 1 ? mergeGeometries(parts.map((p) => p.toNonIndexed())) : parts[0]
  camGeos.set(kind, geo)
  return geo
}

/** A Universal Joint standing on y: a hub on its shaft and the cross (its spider) that the shaft across it grips. */
let ujointGeo: THREE.BufferGeometry | null = null
function ujointGeometry(): THREE.BufferGeometry {
  if (ujointGeo) return ujointGeo
  const R = UJOINT_U.radius * U, W = GEAR.width
  ujointGeo = mergeGeometries([new THREE.CylinderGeometry(R * 0.55, R * 0.55, W, 16), new THREE.BoxGeometry(R * 1.8, W * 0.35, W * 0.35), new THREE.BoxGeometry(W * 0.35, W * 0.35, R * 1.8)])
  return ujointGeo
}

/** A Worm Gear standing on y: a core with a thread winding round it (gear-tooth size), the length of the worm. */
let wormGeo: THREE.BufferGeometry | null = null
function wormGeometry(): THREE.BufferGeometry {
  if (wormGeo) return wormGeo
  const L = WORM_U.length * U, R = WORM_U.radius * U, turns = 4, thread = 0.0016
  const helix = new THREE.CatmullRomCurve3(Array.from({ length: 61 }, (_, n) => { const t = n / 60, a = t * turns * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * (R - thread), (t - 0.5) * (L - 2 * thread), Math.sin(a) * (R - thread)) }))
  wormGeo = mergeGeometries([new THREE.CylinderGeometry(R - thread * 1.6, R - thread * 1.6, L, 24), new THREE.TubeGeometry(helix, 120, thread, 8)])
  return wormGeo
}

/**
 * A rubber belt round two pulleys (centers a and b, their shafts along axis), as one mesh in world space: a round cord over
 * the outside of both, like a kit's rubber band belt. shortcut: it doesn't run round when they turn; animate it if students miss it.
 */
export function makeBeltMesh(a: THREE.Vector3, ra: number, b: THREE.Vector3, rb: number, axis: Axis): THREE.Mesh {
  const [i, k] = (['x', 'y', 'z'] as const).filter((c) => c !== axis)
  // The loop is the outline round both circles: the convex hull of points round each.
  const pts: [number, number][] = []
  for (const [c, r] of [[a, ra], [b, rb]] as const) for (let n = 0; n < 48; n++) { const t = (n / 48) * Math.PI * 2; pts.push([c[i] + Math.cos(t) * r, c[k] + Math.sin(t) * r]) }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const cross = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  const hull = [...half(pts), ...half([...pts].reverse())]
  const loop = hull.map(([u, v]) => { const p = a.clone(); p[i] = u; p[k] = v; return p })
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), loop.length * 2, 0.002, 8, true), beltMat)
  mesh.raycast = () => {} // clicks go through it, to the parts
  return mesh
}
const beltMat = new THREE.MeshStandardMaterial({ color: 0xe0592a, roughness: 0.7 }) // orange rubber, so it reads against dark parts

/** Gear: hub and toothed disk, as children of an empty group (like a wheel) so physics can turn the group. Or a Pulley or Worm Gear. */
export function makeGearMesh(teeth: Teeth, axis: Axis, ghost?: THREE.Material, color?: number, kind?: GearKind): THREE.Group {
  const group = new THREE.Group()
  const body = color === undefined ? gearMat : own(gearMat)
  if (color !== undefined) body.color.setHex(color)
  group.add(new THREE.Mesh(bossGeo, ghost ?? bossMat), new THREE.Mesh(kind === 'pulley' ? pulleyGeometry(teeth) : kind === 'worm' ? wormGeometry() : kind === 'ujoint' ? ujointGeometry() : kind === 'cam' || kind === 'crank' ? camGeometry(kind) : gearGeometry(teeth), ghost ?? body))
  group.children.forEach((c) => orient(c, axis))
  return group
}

/** Wheel: tire and hub, as children of an empty group so physics can rotate the group freely. Pass a material to draw a ghost. */
export function makeWheelMesh(axis: Axis, ghost?: THREE.Material, color?: number, big = false, roller?: Roller): THREE.Group {
  if (roller) return rollerWheelMesh(axis, roller, ghost, color)
  const group = new THREE.Group()
  const hub = color === undefined ? hubMat : own(hubMat)
  if (color !== undefined) hub.color.setHex(color)
  group.add(new THREE.Mesh(big ? bigTireGeo : tireGeo, ghost ?? rubber), new THREE.Mesh(big ? bigHubGeo : hubGeo, ghost ?? hub))
  group.children.forEach((c) => orient(c, axis))
  return group
}

/**
 * Omni or Mecanum Wheel: an orange hub between two side plates, and 12 dark rollers round its rim. An Omni Wheel's rollers lie
 * along the rim; a Mecanum Wheel's at 45°, one way or the other (userData.hands: its two sets; setHand shows one). They're
 * drawn, not simulated: see Simulation's rollers.
 */
function rollerWheelMesh(axis: Axis, roller: Roller, ghost?: THREE.Material, color?: number): THREE.Group {
  const group = new THREE.Group()
  const hub = color === undefined ? hubMat : own(hubMat)
  if (color !== undefined) hub.color.setHex(color)
  const { radius: R, width: W } = WHEEL, rr = W * 0.3
  const plates = mergeGeometries([-1, 1].map((s) => new THREE.CylinderGeometry(R - rr * 1.6, R - rr * 1.6, W * 0.12, 28).translate(0, s * W * 0.4, 0)).concat(new THREE.CylinderGeometry(R * 0.45, R * 0.45, W * 0.7, 20)))
  group.add(new THREE.Mesh(plates, ghost ?? hub))
  const set = (hand: number) => {
    const up = new THREE.Vector3(0, 1, 0)
    return new THREE.Mesh(mergeGeometries(Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2, tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a))
      const dir = hand ? tangent.clone().multiplyScalar(Math.SQRT1_2).addScaledVector(up, hand * Math.SQRT1_2) : tangent
      const geo = new THREE.CapsuleGeometry(rr, hand ? W * 0.7 : R * 0.3, 4, 12)
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir))
      return geo.translate(Math.cos(a) * (R - rr), 0, Math.sin(a) * (R - rr))
    })), ghost ?? rubber)
  }
  const hands = roller === 'mecanum' ? [set(1), set(-1)] : [set(0)]
  hands.forEach((h, i) => { h.visible = i === 0; group.add(h) })
  group.userData.hands = hands
  group.children.forEach((c) => orient(c, axis))
  return group
}
/** Shows a Mecanum Wheel's rollers turned its hand's way (1 or -1). */
export function setHand(mesh: THREE.Object3D, hand: number): void {
  const hands = mesh.userData.hands as THREE.Object3D[] | undefined
  if (hands?.length === 2) { hands[0].visible = hand > 0; hands[1].visible = hand < 0 }
}
/**
 * Which way a Mecanum Wheel's rollers lean (1 or -1), so the build's mecanum wheels make an X seen from above: by which
 * corner it's on, from the middle of them all. Then its rollers' grip runs along (rolling direction + hand × shaft).
 */
export function mecanumHand(a: Pick<Assembly, 'parts' | 'wheels' | 'outset'>, w: Wheel): number {
  const center = (x: Wheel) => { const m = a.parts.find((p) => p.id === x.motorId)!; return wheelCenter(m, x.side, undefined, a.outset(m.id, x.side)) }
  const all = a.wheels.filter((x) => x.roller === 'mecanum').map(center)
  const mid = all.reduce((s, c) => s.add(c), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, all.length))
  const motor = a.parts.find((p) => p.id === w.motorId)!
  const shaft = axisVector(shaftAxis(motor)), roll = new THREE.Vector3(0, 1, 0).cross(shaft)
  const p = center(w).sub(mid)
  return p.dot(roll) * p.dot(shaft) >= 0 ? 1 : -1
}
/**
 * Tank Tread, built with its shaft along x and its length along z (like a motor's): a big wheel at each end that fills the
 * track's curve, a small road wheel on the bottom run and a return roller under the top one, all split in two halves (the
 * links' guide teeth run in the gap) with bolted hub caps, and a loop of rubber links round them, each with a lug outside.
 * Turn it with its motor's partQuaternion. runTread slides the links and spins the wheels. Its first two children are
 * wheels: paintMesh recolors them all, as they share one material.
 */
export function makeTreadMesh(ghost?: THREE.Material, color?: number): THREE.Group {
  const group = new THREE.Group()
  const hub = own(hubMat)
  if (color !== undefined) hub.color.setHex(color)
  const small = ROAD_R * 0.42
  const wheels = ([[-TREAD.spread, 0, ROAD_R], [TREAD.spread, 0, ROAD_R], [0, -ROAD_R + small, small], [0, ROAD_R - small, small]] as const).map(([z, y, r]) => {
    const wheel = new THREE.Mesh(treadWheelGeo(r), ghost ?? hub)
    wheel.add(new THREE.Mesh(hubCapGeo(r), ghost ?? darkMetal))
    wheel.position.set(0, y, z)
    wheel.userData.radius = r
    group.add(wheel)
    return wheel
  })
  group.add(new THREE.Mesh(treadFrameGeo, ghost ?? capBlack))
  const links: THREE.Object3D[] = []
  for (let i = 0; i < TREAD_LINKS; i++) {
    const link = new THREE.Group()
    const lug = new THREE.Mesh(lugGeo, ghost ?? rubber), tooth = new THREE.Mesh(toothGeo, ghost ?? rubber)
    lug.position.y = -0.0025
    tooth.position.y = 0.003
    link.add(new THREE.Mesh(linkGeo, ghost ?? rubber), lug, tooth)
    group.add(link)
    links.push(link)
  }
  Object.assign(group.userData, { links, wheels })
  runTread(group, 0)
  return group
}
const TREAD_LINKS = 36
const BELT_R = WHEEL.radius - 0.0035 // the links' middle: their outside (with the lugs) reaches the wheel's radius
const BELT_LENGTH = 4 * TREAD.spread + 2 * Math.PI * BELT_R
const LINK_PITCH = BELT_LENGTH / TREAD_LINKS
const ROAD_R = BELT_R - 0.0015 - 0.0003 // the road wheels just touch the links' inside
const TREAD_GAP = 0.007 // between a road wheel's two halves: the guide teeth run in it
const linkGeo = new RoundedBoxGeometry(WHEEL.width, 0.003, LINK_PITCH * 0.86, 2, 0.0008)
const lugGeo = new RoundedBoxGeometry(WHEEL.width * 0.92, 0.002, LINK_PITCH * 0.38, 2, 0.0006)
const toothGeo = new THREE.BoxGeometry(TREAD_GAP * 0.55, 0.003, LINK_PITCH * 0.4)
const halfW = (WHEEL.width - TREAD_GAP) / 2
/** A tread wheel of radius r: two halves with the guide-tooth gap between them. */
const treadWheelGeo = (r: number) => mergeGeometries([1, -1].map((side) =>
  new THREE.CylinderGeometry(r, r, halfW, 36).rotateZ(Math.PI / 2).translate(side * (TREAD_GAP + halfW) / 2, 0, 0)))
/** Both sides' hub caps for a tread wheel of radius r, with five bolts each. */
const hubCapGeo = (r: number) => mergeGeometries([1, -1].flatMap((side) => {
  const face = side * (WHEEL.width / 2)
  const bolts = Array.from({ length: 5 }, (_, i) => new THREE.CylinderGeometry(r * 0.04, r * 0.04, 0.0008, 8).rotateZ(Math.PI / 2)
    .translate(face + side * 0.0004, r * 0.5 * Math.cos((i / 5) * 2 * Math.PI), r * 0.5 * Math.sin((i / 5) * 2 * Math.PI)))
  return [new THREE.CylinderGeometry(r * 0.32, r * 0.32, 0.0012, 20).rotateZ(Math.PI / 2).translate(face + side * 0.0006, 0, 0), ...bolts]
}))
const frameShape = new THREE.Shape() // a stadium joining the wheels' axles, well inside the guide teeth
{ const h = ROAD_R * 0.3, L = TREAD.spread; frameShape.moveTo(-L, -h).lineTo(L, -h).absarc(L, 0, h, -Math.PI / 2, Math.PI / 2, false).lineTo(-L, h).absarc(-L, 0, h, Math.PI / 2, (3 * Math.PI) / 2, false) }
const treadFrameGeo = sideProfile(frameShape, 0.002, 0.0003)
/**
 * Puts each link of a Tank Tread run (m) along its loop: along the bottom toward +z, up round the front roller, back along
 * the top, down round the back one. Each link's own +y faces in, so its lug (at −y) faces out.
 */
export function runTread(group: THREE.Object3D, run: number): void {
  const L = TREAD.spread, R = BELT_R, P = BELT_LENGTH
  ;(group.userData.links as THREE.Object3D[]).forEach((link, i) => {
    const s = (((i / TREAD_LINKS) * P + run) % P + P) % P
    let y: number, z: number, a: number // a: the link's turn about x (0 along the bottom)
    if (s < 2 * L) { y = -R; z = -L + s; a = 0 }
    else if (s < 2 * L + Math.PI * R) { const t = (s - 2 * L) / R; y = -R * Math.cos(t); z = L + R * Math.sin(t); a = -t }
    else if (s < 4 * L + Math.PI * R) { y = R; z = L - (s - 2 * L - Math.PI * R); a = -Math.PI }
    else { const t = (s - 4 * L - Math.PI * R) / R; y = R * Math.cos(t); z = -L - R * Math.sin(t); a = -Math.PI - t }
    link.position.set(0, y, z)
    link.rotation.set(a, 0, 0)
  })
  for (const w of (group.userData.wheels ?? []) as THREE.Object3D[]) w.rotation.x = -run / w.userData.radius // rolling with the links
}

/** The usual color of a recolorable part, of a wheel's hub, or of a gear. */
export const defaultColor = (type: PartType | 'wheel' | 'gear') =>
  type === 'wheel' ? hubMat.color.getHex() : type === 'gear' ? gearMat.color.getHex() : CATALOG[type].color

/**
 * Repaints a plate's or brick's mesh (its body and studs share one material), a wheel's hub (the tire stays black) or a gear,
 * without rebuilding it: fast enough to follow the color picker live.
 */
export function paintMesh(mesh: THREE.Object3D, wheel: boolean, color: number): void {
  const target = mesh.children[wheel ? 1 : 0] as THREE.Mesh | undefined
  if (!target) return
  if ((target.material as THREE.Material).userData.shared) target.material = own(target.material as THREE.MeshStandardMaterial) // the shared color must not change every wheel
  ;(target.material as THREE.MeshStandardMaterial).color.setHex(color)
}

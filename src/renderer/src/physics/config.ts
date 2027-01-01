// Every tunable physics constant lives here, so Servo can be matched to the real robot later.
export const PHYSICS = {
  gravity: -9.81, // m/s²
  timestep: 1 / 120, // s per physics step, the same on every monitor; smaller is steadier for joints, but slower
  // How Rapier solves joints and contacts each step. Its default (4 iterations × 1 pass) makes a loaded wheel creep
  // around by itself, about 5°/s with no power (a solver artifact, not a real force). 2 × 4 stops that and drives the same.
  solverIterations: 2,
  solverPasses: 4,
  partDensity: 600, // kg/m³: average for hollow plastic parts (solid ABS is about 1050)
  counterweightKg: 0.5, // the Counterweight block (real cast-iron ones are 0.25–1 kg)
  pinStrength: 0.5, // N·m of bending one stud joint holds before it's overloaded (see strength.ts)
  standoffFill: 0.2, // a Standoff weighs this share of a solid part its size: it's a thin post
  partFriction: 0.6,
  floorFriction: 0.8,
  wheelFriction: 1.0, // rubber tire; Rapier averages it with the floor's
  restitution: 0.1, // bounciness, 0 = none
  // Yellow TT gear motor (1:48) at about 6 V. Real ones vary a lot: measure yours and tune these.
  motorStallTorque: 0.08, // N·m, torque when held still (about 0.8 kg·cm)
  motorNoLoadSpeed: 21, // rad/s, speed with nothing attached (about 200 rpm)
  motorGearFriction: 0.02, // N·m it takes to turn an unpowered motor's shaft by hand (the gearbox resists)
  springStiffness: 150, // N/m a Spring pushes back with, per meter pressed in: soft (stiff springs make the physics explode)
  springDamping: 3, // N per m/s: it settles instead of bouncing forever
  camFriction: 0.1, // a Cam's or Crank's smooth edge slides over what it presses
  wormHold: 5, // N·m a shaft behind a Worm Gear holds with the power off (a worm can't be turned back: really, until something breaks)
  axleFriction: 0.004, // N·m it takes to turn a free axle in its bearings: enough to stop a robot rolling on after a bump
  // Servo Motor: a standard-size hobby servo with metal gears at about 6 V. Its horn turns 0–180° (1–2 ms pulses).
  servoTorque: 1.0, // N·m it can push with (about 10 kg·cm): more load than this and it stalls short of the angle
  servoSpeed: 6, // rad/s with no load (about 0.17 s per 60°): the target angle moves no faster than this, so it never jumps
  // Its feedback loop, as a spring: torque = stiffness × (target − angle) − damping × spin, never more than servoTorque.
  // Stiff enough to reach full torque 6° off target (so it holds firm); damped so it settles without bouncing. Too stiff
  // jitters: a tiny error kicks it past the target and back every physics step.
  servoStiffness: 10, // N·m per radian
  servoDamping: 0.5, // N·m per rad/s: enough that a long arm (a 2×8 plate) settles without swinging past its angle
  beltGrip: 0.8, // how hard a Conveyor Belt pulls what sits on it toward its speed, like friction (× weight)
  parcelFriction: 0.3, // a story's cardboard parcels on plastic: they slide along a fence or arm easily
  beltSlide: 0.1, // its friction any other way: low, so a fence across it can slide parcels off its side (beltGrip does the carrying)
  clawLoad: 0.5, // kg: the most a Claw can grab (heavier things, like the robot it's built on, slip out)
  hingeFriction: 0.004, // N·m a free Hinge or Turntable takes to turn: a little, so a bump doesn't swing it forever
  servoFriction: 0.05, // N·m it takes to turn the horn by hand with no signal (its gears resist)
  // Continuous Servo: the same case, but its pulse sets a speed: 1 ms full backward, 1.5 ms stop, 2 ms full forward.
  spinServoSpeed: 6, // rad/s at full speed (about 57 rpm)
  spinServoTorque: 0.6, // N·m
  // Stepper Motor (its driver built in): 200 steps a turn, stepped at stepperRate. It holds where it stops while powered.
  stepsPerTurn: 200,
  stepperRate: 200, // steps a second (1 turn a second): step(n) in code takes n ÷ this many seconds
  stepperTorque: 0.4, // N·m it holds or turns with (a small square stepper); more load and it skips (falls behind)
  // Linear Actuator: a motor turning a screw. Slow and strong, and the screw holds it where it is with no signal.
  actuatorSpeed: 0.02, // m/s (20 mm a second)
  actuatorForce: 30, // N
  // Solenoid: a coil pulls its plunger out hard the moment its pin is on; a spring pushes it back when it's off.
  solenoidForce: 6, // N
  solenoidSpring: 1, // N pulling it back in
  slideStiffness: 3000, // N per m: how firmly each holds where it should be
  slideDamping: 30, // N per m/s
  ballRolling: 1.5, // how fast a rolling ball's spin dies away (per second): it rolls on a while, then stops
  rollerGrip: 30, // N per m/s: how hard an Omni or Mecanum Wheel pushes to stop its bottom slipping along its grip (more shakes)
  encoderSlots: 20, // a Wheel Encoder's steps a motor turn (its disc's slots)
  stepperGain: 20, // 1/s: how fast it closes a gap to where it should be (so it lands on its step exactly, no drift)
}

/**
 * Electricity: simple numbers, not a circuit simulation. Sources: Adafruit's bench test of a gear motor (product 3777),
 * Raspberry Pi 4 power measurements (raspi.tv, 2019) and battery datasheets. Measure your real robot and tune these.
 */
export const ELECTRIC = {
  motorRatedVolts: 6, // V: the motor torque and speed above are at this voltage; both scale with the voltage it gets
  motorStallAmps: 1.5, // A at 6 V when the shaft is held still (Adafruit measured 1.5 A)
  motorNoLoadAmps: 0.16, // A at 6 V spinning freely (Adafruit measured 160 mA)
  // W: the Servo Pi is a light board, like a Pi Zero 2 W running a program (about 1–1.5 W). Its draw never stops, so a
  // big number here hides the speed-vs-energy choice. A Pi 4 is about 3 W: use that to match a Pi 4 robot.
  piWatts: 1.2,
  regulatorEfficiency: 0.85, // the Servo Pi's power-in regulator turns battery volts into its own 5 V and loses a bit as heat
  piLowVolts: 4.6, // V at the battery: below this the Pi shows its under-voltage warning (like a real Pi's lightning bolt)
  driverAmps: 0.02, // A each Motor Driver uses for its own chips
  driverDropVolts: 0.3, // V lost across the driver's switches (MOSFET drivers lose ~0.3 V; old L298-style ones lose 2–3 V)
  // Speed vs. energy, the trade-off students weigh: a motor's current is multiplied by power^this. At 2 a motor at 50%
  // drives half as fast but draws about 1/16 of full-power current, so a whole robot gets about twice as far per charge.
  // Real motors lose more to heat the harder they're driven, but less steeply than this: set 0 to match a real robot.
  fullPowerPenalty: 2,
  gpioMaxAmps: 0.016, // A a GPIO pin can safely give: plenty for an LED, about 1/100 of what a motor needs
  buzzerAmps: 0.025, // A an active buzzer draws while beeping (small 5 V ones: 20–30 mA)
  ledAmps: 0.01, // A one LED draws fully on, through its built-in resistor (10 mm LEDs run at 10–20 mA)
  servoIdleAmps: 0.01, // A a Servo Motor draws holding still with no load (its circuit board)
  servoStallAmps: 1.2,
  solarAmps: 0.25, // A a Solar Panel gives the battery in full sun, facing it (a 6 V, 1.5 W panel); less as it tilts away
  relayAmps: 0.07, // A a relay module's coil draws while it's on (5 V modules: 60–80 mA)
  fanAmps: 0.15, // A a small 5 V fan draws while it runs (40 mm fans: 0.1–0.2 A)
  pumpAmps: 0.3, // A a small water pump draws while it runs (3–6 V mini pumps: 0.1–0.4 A)
  // shortcut: fans and pumps draw the same at any voltage and spin at one speed; scale them with the volts if a real one is matched. // A pushing as hard as it can (stalled, or holding a heavy load): standard servos draw 1–2.5 A
}

/**
 * Battery packs. volts: open-circuit voltage from full (charge 1) to empty (charge 0), sampled at charge 1, 0.9, … 0.
 * capacity: the usable charge at robot-sized currents (alkaline AAs give much less at 0.5 A than their rated 2500+ mAh).
 * resistance: internal resistance, which makes the voltage sag while motors pull hard.
 */
export const BATTERIES = {
  battery: { name: '4 × AA alkaline', volts: [6.2, 5.8, 5.6, 5.4, 5.25, 5.1, 4.95, 4.8, 4.6, 4.3, 4.0], capacityMah: 1500, resistance: 0.6, massKg: 0.11 },
  battery2s: { name: '2-cell Li-ion (2S)', volts: [8.4, 8.1, 7.9, 7.75, 7.6, 7.5, 7.4, 7.3, 7.1, 6.8, 6.0], capacityMah: 2600, resistance: 0.1, massKg: 0.11 },
}
export type BatteryType = keyof typeof BATTERIES

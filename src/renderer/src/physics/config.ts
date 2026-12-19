// Every tunable physics constant lives here, so Servo can be matched to the real robot later.
export const PHYSICS = {
  gravity: -9.81, // m/s²
  timestep: 1 / 120, // s per physics step, the same on every monitor; smaller is steadier for joints, but slower
  // How Rapier solves joints and contacts each step. Its default (4 iterations × 1 pass) makes a loaded wheel creep
  // around by itself, about 5°/s with no power (a solver artifact, not a real force). 2 × 4 stops that and drives the same.
  solverIterations: 2,
  solverPasses: 4,
  partDensity: 600, // kg/m³: average for hollow plastic parts (solid ABS is about 1050)
  partFriction: 0.6,
  floorFriction: 0.8,
  wheelFriction: 1.0, // rubber tire; Rapier averages it with the floor's
  restitution: 0.1, // bounciness, 0 = none
  // Yellow TT gear motor (1:48) at about 6 V. Real ones vary a lot: measure yours and tune these.
  motorStallTorque: 0.08, // N·m, torque when held still (about 0.8 kg·cm)
  motorNoLoadSpeed: 21, // rad/s, speed with nothing attached (about 200 rpm)
  motorGearFriction: 0.02, // N·m it takes to turn an unpowered motor's shaft by hand (the gearbox resists)
  axleFriction: 0.004, // N·m it takes to turn a free axle in its bearings: enough to stop a robot rolling on after a bump
}

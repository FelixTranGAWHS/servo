// Every tunable physics constant lives here, so Servo can be matched to the real robot later.
export const PHYSICS = {
  gravity: -9.81, // m/s²
  partDensity: 600, // kg/m³: average for hollow plastic parts (solid ABS is about 1050)
  partFriction: 0.6,
  floorFriction: 0.8,
  restitution: 0.1, // bounciness, 0 = none
}

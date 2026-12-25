// How bright it is where a Light Sensor is: 0 is pitch dark, 1 is as bright as it reads. No Three.js here (plain numbers),
// so it can be unit tested. shortcut: no real shadows: one straight line from the sensor to each light, checked against
// the build's parts and a story's people; light bouncing off walls isn't counted. Fine for a sensor; add bounces if a
// story ever needs a room lit around a corner.

/**
 * night / day: what a Light Sensor reads under the night sky and at noon. threshold: where gpiozero's LightSensor switches
 * light_detected (its default). lampReach: m from a lamp's bulb where it reads 1 (twice as far, a quarter: light spreads
 * out). laserWidth: m from a laser beam's middle that still catches it.
 */
export const LIGHT = { night: 0.02, day: 0.9, threshold: 0.1, lampReach: 0.15, laserWidth: 0.025 }

export interface Vec { x: number; y: number; z: number }
/** A lamp: where its bulb is, and how bright (1 = a desk lamp). beam: a laser's direction (a unit vector); it lights only along it. */
export interface Lamp extends Vec { power: number; beam?: Vec }
/** Someone who blocks light: a story's character, as an upright cylinder on the floor (m). */
export interface Body { x: number; z: number; r: number; height: number }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (a: number, b: number, v: number) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k) }

/** How much of the day's light there is at this hour (0–24): 1 from mid-morning to mid-afternoon, 0 at night, a dusk and a dawn between. */
export function daylight(hour: number): number {
  return smooth(-0.1, 0.3, Math.sin((Math.PI * (hour - 6)) / 12)) // the sun's height: 0 at 6:00 and 18:00
}
/** What a Light Sensor reads outside at this hour, from the sky alone. */
export const skyLight = (hour: number) => LIGHT.night + (LIGHT.day - LIGHT.night) * daylight(hour)

/** Whether the straight line from a to b passes through a body. */
export function blocks(a: Vec, b: Vec, body: Body): boolean {
  const dx = b.x - a.x, dz = b.z - a.z
  const len2 = dx * dx + dz * dz
  const t = len2 > 0 ? clamp01(((body.x - a.x) * dx + (body.z - a.z) * dz) / len2) : 0 // the line's nearest point to the body
  const px = a.x + dx * t - body.x, pz = a.z + dz * t - body.z
  return px * px + pz * pz < body.r * body.r && a.y + (b.y - a.y) * t < body.height
}

/**
 * How much light a lamp gives a sensor at `eye` looking along `facing` (a unit vector), if nothing is in the way.
 * The sensor's window sees most of what's in front of it, less from the side, nothing from behind (its own board).
 */
export function lampLight(lamp: Lamp, eye: Vec, facing: Vec): number {
  const dx = lamp.x - eye.x, dy = lamp.y - eye.y, dz = lamp.z - eye.z
  const d = Math.hypot(dx, dy, dz)
  if (d < 1e-6) return lamp.power
  const cos = (dx * facing.x + dy * facing.y + dz * facing.z) / d
  if (cos < 0) return 0
  const window = 0.4 + 0.6 * cos
  if (lamp.beam) {
    const along = -(dx * lamp.beam.x + dy * lamp.beam.y + dz * lamp.beam.z) // how far down the beam the eye is
    if (along <= 0) return 0
    const off = Math.hypot(-dx - lamp.beam.x * along, -dy - lamp.beam.y * along, -dz - lamp.beam.z * along)
    return off <= LIGHT.laserWidth ? lamp.power * window : 0
  }
  return lamp.power * Math.min(1, (LIGHT.lampReach / d) ** 2) * window
}

/** The reading: the room's (or sky's) light plus each lamp that isn't blocked, up to 1; and which lamps reached it. */
export function lightLevel(ambient: number, eye: Vec, facing: Vec, lamps: Lamp[], bodies: Body[], blockedByParts: (lamp: Lamp) => boolean): { value: number; lit: Lamp[] } {
  let level = ambient
  const lit: Lamp[] = []
  for (const lamp of lamps) {
    const k = lampLight(lamp, eye, facing)
    if (k > 0 && !bodies.some((b) => blocks(eye, lamp, b)) && !blockedByParts(lamp)) { level += k; lit.push(lamp) }
  }
  return { value: clamp01(level), lit }
}

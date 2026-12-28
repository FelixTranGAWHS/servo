import { skyLight } from '../physics/light.ts'
import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Greenhouse: a tomato plant in a pot beside the build, on a sped-up clock from dawn to night. The soil dries out, fastest in
// the midday sun (and a little faster or slower every run). A Moisture Sensor (through the MCP3008 chip) and a Water Pump on
// a Relay must keep it damp: never so dry the plant wilts, never so wet its roots drown.

/** How fast the story's clock runs (hours per second), when it starts and ends (hours). */
export const GREEN_CLOCK = { perS: 0.5, start: 6, end: 22 }
/** Soil wetness (0 dry – 1 soaked): it starts here; below DRY the plant wilts; above SOAKED its roots drown. */
export const SOIL = { start: 0.55, dry: 0.3, soaked: 0.85 }
/** How fast the soil dries (per s): in the shade, and more in full sun; how fast the pump wets it. */
const DRYING = { shade: 0.006, sun: 0.022 }, PUMP = 0.05

export function greenhouse(rand = Math.random): Story {
  const end = (GREEN_CLOCK.end - GREEN_CLOCK.start) / GREEN_CLOCK.perS
  const hourAt = (t: number) => GREEN_CLOCK.start + t * GREEN_CLOCK.perS
  const thirst = 0.85 + rand() * 0.3 // a hotter or cooler day
  let soil = SOIL.start, now = 0, low = SOIL.start, high = SOIL.start, everPumped = false

  return {
    title: 'Greenhouse',
    brief: 'Water the tomato plant when its soil gets dry, but don’t drown it.',
    goals: ['Never too dry', 'Never too wet'],
    cast: [],
    stand: { kind: 'table', height: 0.8 },
    step(f: Frame) {
      const dt = f.t - now
      now = f.t
      if (f.pump) everPumped = true
      soil += dt * ((f.pump ? PUMP : 0) - thirst * (DRYING.shade + DRYING.sun * skyLight(hourAt(f.t))))
      soil = Math.min(1, Math.max(0, soil))
      low = Math.min(low, soil)
      high = Math.max(high, soil)
    },
    status: () => [low < SOIL.dry ? false : now >= end ? true : null, high > SOIL.soaked ? false : now >= end ? true : null],
    done: () => now >= end,
    caption(t) {
      const h = hourAt(t), state = soil < SOIL.dry ? 'The plant is wilting!' : soil > SOIL.soaked ? 'The soil is soaked!' : soil < 0.4 ? 'The soil is getting dry.' : 'The plant is happy.'
      return `${h < 11 ? 'Morning' : h < 16 ? 'Midday sun' : h < 20 ? 'Evening' : 'Night'}. ${state}`
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.moisture) out.push(ADD.moisture)
      else if (!has.adc) out.push(ADD.adc)
      if (!has.pump) out.push(ADD.pump)
      if (has.pump && !has.relay) out.push(ADD.relay)
      if (now < end) return out
      if (low < SOIL.dry) out.push(everPumped ? 'It dried out. Water sooner, or for longer.' : 'The pump never ran.')
      if (high > SOIL.soaked) out.push('Too much water. Stop the pump once the soil is damp.')
      return out
    },
    climate: () => ({ temperature: 20 + 8 * skyLight(hourAt(now)), moisture: soil }),
    light: (t) => ({ ambient: skyLight(hourAt(t)), hour: hourAt(t) % 24, lamps: [] }),
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['moisture'], ['relay']] as [string, number?][]))
      return {
        build: 'A Moisture Sensor and the MCP3008 Chip, and a Water Pump on a Relay.',
        blocks: ids && (([sensor, relay]) => [B.forever(
          B.ifElse(B.compare('LT', B.dial(sensor), B.num(0.4)), [B.relay(relay, 'on')]),
          B.ifElse(B.compare('GT', B.dial(sensor), B.num(0.6)), [B.relay(relay, 'off')]),
          B.wait(0.2),
        )])(ids),
        parts: [...BASE_PARTS, { type: 'adc', box: [0, 2, 20, 10, 2, 5] }, onPlate('moisture', 10, 30), onPlate('relay', 15, 30), onPlate('pump', 25, 30)],
      }
    },
    pressing: () => false,
  }
}

import { skyLight } from '../physics/light.ts'
import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Street lights: the build stands by a road on a sped-up clock, from a sunny afternoon through the night to the next
// morning. Its LED is the street light: on all night, off in the day, switched by a Light Sensor. The start time changes
// a little every run, so a program that just waits can't win.

/** How fast the story's clock runs: hours of the day per second. */
export const HOURS_PER_S = 0.5
/** What a Light Sensor reads (0–1) above which it's day (the light must be off), and below which it's night (it must be on). */
export const DAY = 0.35, NIGHT = 0.05
/** How long the light may take to switch (s), once it's night. */
const GRACE = 1.5

export function streetLights(rand = Math.random): Story {
  const startHour = 14.5 + rand() * 1.5
  const hourAt = (t: number) => startHour + t * HOURS_PER_S
  const ambient = (t: number) => skyLight(hourAt(t))
  /** The first time from `from` on when the sky's light passes `test` (to the nearest 0.05 s). */
  const when = (from: number, test: (a: number) => boolean) => { let t = from; while (!test(ambient(t))) t += 0.05; return t }
  const dusk = when(0, (a) => a < DAY), dark = when(dusk, (a) => a < NIGHT), dawn = when(dark, (a) => a >= NIGHT), morning = when(dawn, (a) => a > DAY)
  const end = morning + 3
  let outAtNight: number | null = null, onInDay: 'evening' | 'morning' | null = null, everOn = false, now = 0

  return {
    title: 'Street lights',
    brief: 'A street light: on when it gets dark, off when it’s light.',
    goals: ['Light on all night', 'Light off in the daytime'],
    cast: [],
    stand: { kind: 'post', height: 1.0 },
    step(f: Frame) {
      now = f.t
      if (f.light) everOn = true
      if (!f.light && f.t >= dark + GRACE && f.t < dawn && outAtNight === null) outAtNight = f.t
      if (f.light && ambient(f.t) > DAY && !onInDay) onInDay = f.t < dark ? 'evening' : 'morning'
    },
    status: () => [outAtNight !== null ? false : now >= dawn ? true : null, onInDay ? false : now >= end ? true : null],
    done: () => now >= end,
    caption(t) {
      const a = ambient(t)
      if (t < dark) return a > DAY ? 'A sunny afternoon.' : 'Sunset…'
      if (t < dawn) return 'Night. The road needs its light.'
      return a > DAY ? 'Morning!' : 'Sunrise…'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.lightSensor) out.push(ADD.lightSensor)
      if (!has.led) out.push(ADD.led)
      if (now < end) return out
      if (onInDay === 'evening') out.push('Your light was on in the daytime. Is the sensor covered?')
      if (onInDay === 'morning') out.push('Your light stayed on after sunrise. Use a forever loop.')
      if (outAtNight !== null && has.lightSensor && has.led) {
        out.push(everOn ? 'Your light went out in the night.'
          : 'Your light never came on at night.')
      }
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['lightSensor'], ['led']] as [string, number?][]))
      return { build: 'Light Sensor facing the sky, and an LED.', blocks: ids && (([sensor, lamp]) => [B.forever(B.untilLight(sensor, 'dark'), B.led(lamp, 'on'), B.untilLight(sensor, 'light'), B.led(lamp, 'off'))])(ids), parts: [...BASE_PARTS, onPlate('lightSensor', 5, 30), onPlate('led', 15, 30)] }
    },
    pressing: () => false,
    light: (t) => ({ ambient: ambient(t), hour: hourAt(t) % 24, lamps: [] }),
  }
}

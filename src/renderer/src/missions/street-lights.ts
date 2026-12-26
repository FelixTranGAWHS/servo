import { skyLight } from '../physics/light.ts'
import { ADD, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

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
    brief: 'Build a street light for the road: an LED that comes on by itself when it gets dark, and goes off when it’s light again. A Light Sensor tells how bright it is. The clock runs fast: a whole night in about half a minute. Build on the blue mat.',
    goals: ['Light on all night', 'Light off in the daytime'],
    cast: [],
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
      if (t < dark) return a > DAY ? 'A sunny afternoon. Cars drive home from work.' : 'Sunset: it’s getting dark…'
      if (t < dawn) return 'Night. The road needs its light.'
      return a > DAY ? 'Morning: the sun is up again.' : 'Sunrise: the sky is getting light.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.lightSensor) out.push(ADD.lightSensor)
      if (!has.led) out.push(ADD.led)
      if (now < end) return out
      if (onInDay === 'evening') out.push('Your street light was on in the daytime: that wastes power. Turn the LED on only when the Light Sensor sees dark. (If your sensor is covered, or its orange window faces a wall, it always reads dark.)')
      if (onInDay === 'morning') out.push('Your light stayed on after the sun came up: turn it off again when the Light Sensor sees light. Check the sensor over and over, in a forever loop.')
      if (outAtNight !== null && has.lightSensor && has.led) {
        out.push(everOn ? 'Your light went out in the night: keep checking the Light Sensor in a forever loop, and keep the LED on while it sees dark.'
          : 'Your light never came on at night: turn the LED on when the Light Sensor sees dark.')
      }
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Add a Light Sensor with its orange window facing the sky (nothing in front of it) and an LED for the street light.'),
      python: `from gpiozero import LightSensor, LED\n\nsensor = LightSensor(${pin('lightSensor')})\nlamp = LED(${pin('led')})\n\nwhile True:\n    sensor.wait_for_dark()\n    lamp.on()\n    sensor.wait_for_light()\n    lamp.off()\n`,
      parts: [...BASE_PARTS, onPlate('lightSensor', 5, 30), onPlate('led', 15, 30)],
    }),
    pressing: () => false,
    light: (t) => ({ ambient: ambient(t), hour: hourAt(t) % 24, lamps: [] }),
  }
}

import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Crosswalk: the build is the crossing's light, by the curb. A car drives by, then someone walks up and presses the crossing
// button (the build's Push Button). The red LED must be on while they wait, the green LED must come on within 3 s of the
// press, and stay on until they're across the road.

/** The road (z, m) and the crossing's middle and half width (x, m). */
export const CROSSWALK = { road: { z0: 0.45, z1: 0.83 }, x: 0.4, half: 0.09, curb: 0.4, far: 0.9 }
/** How soon the green light must come on after the press (s): then they step off the curb. */
export const GREEN_WITHIN = 3
const PRESS_FOR = 0.6

export function crosswalk(rand = Math.random): Story {
  const start = 1.5 + rand() * 1.5
  const { x, curb, far } = CROSSWALK
  const toCurb = Math.hypot(1.1 - x, 0) / (1 * S)
  const press = start + toCurb + 0.5
  const walk = new Walk({ x: 1.1, z: curb }, [{ x, z: curb, wait: 0.5 + GREEN_WITHIN }, { x, z: far }, { x: 1.1, z: far }], 1 * S, start, false)
  const stepOff = press + GREEN_WITHIN, across = walk.arrivals[1]
  const person: Character = { name: 'person', kind: 'visitor', height: 1.7 * S, walk }
  const car: Character = { name: 'car', kind: 'car', height: 1.5 * S, walk: new Walk({ x: -1.6, z: 0.73 }, [{ x: 1.6, z: 0.73 }], 1.2, 0.3, false) }

  let now = 0, greenEarly = false, redAtPress: boolean | null = null, greenAt: number | null = null, offWhileCrossing = false, everGreen = false
  return {
    title: 'Crosswalk',
    brief: 'Red until someone presses the button. Then green, long enough to cross.',
    goals: ['Red while they wait', `Green within ${GREEN_WITHIN} s of the press`, 'Green until they’re across'],
    cast: [car, person],
    stand: { kind: 'post', height: 1.0 },
    step(f: Frame) {
      now = f.t
      const green = !!f.colors?.has('green'), red = !!f.colors?.has('red')
      if (green) everGreen = true
      if (green && f.t < press) greenEarly = true
      if (f.t >= press - 0.4 && redAtPress === null) redAtPress = red && !green // as they reach the curb, before pressing
      if (green && f.t >= press && f.t <= stepOff && greenAt === null) greenAt = f.t
      if (!green && f.t >= stepOff && f.t <= across) offWhileCrossing = true
    },
    status: () => [
      greenEarly ? false : redAtPress,
      greenAt !== null ? true : now > stepOff ? false : null,
      greenAt === null && now > stepOff ? false : offWhileCrossing ? false : now > across ? true : null,
    ],
    done: () => now > across,
    caption(t) {
      if (t > across) return offWhileCrossing || greenAt === null ? 'They made it… on red!' : 'Safe across!'
      if (t >= stepOff) return offWhileCrossing || greenAt === null ? 'Crossing on red!' : 'Crossing on green.'
      if (t >= press) return greenAt !== null ? 'Green!' : 'They pressed the button. Waiting…'
      if (t >= start) return 'Someone walks up.'
      return 'Cars drive along the road.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.button) out.push(ADD.button)
      if (!has.colors?.has('red')) out.push('Add a Red LED.')
      if (!has.colors?.has('green')) out.push('Add a Green LED.')
      if (now <= across) return out
      if (greenEarly) out.push('Green came on before anyone pressed the button.')
      else if (redAtPress === false) out.push('Red wasn’t on while they waited.')
      if (greenAt === null && has.button && has.colors?.has('green')) {
        out.push(everGreen ? `Green came on too late (${GREEN_WITHIN} s max).`
          : 'They pressed the button, but green never came on.')
      } else if (offWhileCrossing) out.push('Green went off while they were still on the road. Wait longer.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['button'], ['led'], ['ledGreen']] as [string, number?][]))
      return { build: 'Push Button, Red LED, Green LED.', blocks: ids && (([button, red, green]) => [B.led(red, 'on'), B.forever(B.untilPressed(button), B.wait(1), B.led(red, 'off'), B.led(green, 'on'), B.wait(5), B.led(green, 'off'), B.led(red, 'on'))])(ids), parts: [...BASE_PARTS, onPlate('button', 0, 30), onPlate('led', 10, 30), onPlate('ledGreen', 20, 30)] }
    },
    pressing: (t) => t >= press && t <= press + PRESS_FOR,
  }
}

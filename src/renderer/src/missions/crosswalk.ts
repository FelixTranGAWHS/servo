import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

// Crosswalk: the build is the crossing's light, by the curb. A car drives by, then someone walks up and presses the crossing
// button (the build's Push Button). The red LED must be on while they wait, the green LED must come on within 3 s of the
// press, and stay on until they're across the road.

/** The road (z, m) and the crossing's middle and half width (x, m). */
export const CROSSWALK = { road: { z0: 0.62, z1: 1.0 }, x: 0.66, half: 0.09, curb: 0.57, far: 1.07 }
/** How soon the green light must come on after the press (s): then they step off the curb. */
export const GREEN_WITHIN = 3
const PRESS_FOR = 0.6

export function crosswalk(rand = Math.random): Story {
  const start = 1.5 + rand() * 1.5
  const { x, curb, far } = CROSSWALK
  const toCurb = Math.hypot(1.35 - x, 0) / (1 * S)
  const press = start + toCurb + 0.5
  const walk = new Walk({ x: 1.35, z: curb }, [{ x, z: curb, wait: 0.5 + GREEN_WITHIN }, { x, z: far }, { x: 1.35, z: far }], 1 * S, start, false)
  const stepOff = press + GREEN_WITHIN, across = walk.arrivals[1]
  const person: Character = { name: 'person', kind: 'visitor', height: 1.7 * S, walk }
  const car: Character = { name: 'car', kind: 'car', height: 1.5 * S, walk: new Walk({ x: -1.6, z: 0.9 }, [{ x: 1.6, z: 0.9 }], 1.2, 0.3, false) }

  let now = 0, greenEarly = false, redAtPress: boolean | null = null, greenAt: number | null = null, offWhileCrossing = false, everGreen = false
  return {
    title: 'Crosswalk',
    brief: 'You’re building the light at a road crossing. Keep a red LED on so people wait; when someone presses the crossing button (your Push Button), turn on a green LED within 3 s, long enough for them to cross. Build on the blue mat.',
    goals: ['Red light on while they wait', `Green light within ${GREEN_WITHIN} s of the press`, 'Green stays on until they’re across'],
    cast: [car, person],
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
      if (t > across) return offWhileCrossing || greenAt === null ? 'They made it, but crossing without a green light is dangerous!' : 'Safe across! Now the cars can go again.'
      if (t >= stepOff) return offWhileCrossing || greenAt === null ? 'Oh no: they’re crossing on red!' : 'They cross the road on the green light.'
      if (t >= press) return greenAt !== null ? 'The light turns green…' : 'They pressed the button and wait for the green light…'
      if (t >= start) return 'Someone walks up to the crossing.'
      return 'Cars drive along the road.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.button) out.push('Add a Push Button (Electronics): it’s the crossing button people press.')
      if (!has.colors?.has('red')) out.push('Add a red LED (Electronics ▸ LED ▸ Red): it tells people to wait.')
      if (!has.colors?.has('green')) out.push('Add a green LED (Electronics ▸ LED ▸ Green): it tells people to cross.')
      if (now <= across) return out
      if (greenEarly) out.push('Your green light was on before anyone pressed the button: the cars have the road then. Turn it on only after the press.')
      else if (redAtPress === false) out.push('Your red LED wasn’t on while the person waited: turn it on at the start, so they know to wait.')
      if (greenAt === null && has.button && has.colors?.has('green')) {
        out.push(everGreen ? `Your green light came on too late: it has to be on within ${GREEN_WITHIN} s of the press.`
          : 'The person pressed your button, but the green LED never came on: wait for the press (button.wait_for_press()), then turn green on and red off.')
      } else if (offWhileCrossing) out.push('Your green light went off while they were still on the road: keep it on longer (try sleep(5) before you switch back to red).')
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Add a Push Button for the crossing button, a Red LED (wait) and a Green LED (walk).'),
      python: `from gpiozero import LED, Button\nfrom time import sleep\n\nred = LED(${pin('led')})\ngreen = LED(${pin('ledGreen')})\nbutton = Button(${pin('button')})\n\nred.on()\nwhile True:\n    button.wait_for_press()\n    sleep(1)\n    red.off()\n    green.on()\n    sleep(5)  # long enough to cross\n    green.off()\n    red.on()\n`,
      parts: [...BASE_PARTS, onPlate('button', 0, 30), onPlate('led', 10, 30), onPlate('ledGreen', 20, 30)],
    }),
    pressing: (t) => t >= press && t <= press + PRESS_FOR,
  }
}

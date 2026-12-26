import type { Part } from '../parts/assembly.ts'
import { B, BASE_PARTS, onPlate, type HoloPart, type PartOf, type Solution } from '../missions/story.ts'

const isLed = (p: Part) => p.type.startsWith('led') // like assembly's isLed, which can't load in tests

/** What a lesson's checks can see, every frame. */
export interface Look {
  parts: readonly Part[]
  /** The Servo Pi has power: a working battery, or Unlimited power. */
  powered: boolean
  playing: boolean
  /** Is this GPIO pin on right now (and the Pi powered)? */
  pinOn(gpio: number): boolean
}

export interface Lesson {
  title: string
  about: string
  /** Each step, with holograms of the parts it adds, where they go. */
  steps: { title: string; hint: string; holo?: HoloPart[] }[]
  /** Shown when every step is done: something to try next, on their own. */
  challenge: string
  solution(part: PartOf): Solution
  /** A fresh checker: each call says which steps are done. It can remember things (like how often an LED blinked). */
  checker(): (look: Look) => boolean[]
}

/** The first lesson: from an empty floor to an LED blinking from code, in about 15 minutes. */
export const blinkLesson: Lesson = {
  title: 'Blink an LED',
  about: 'Step by step: your first LED, blinking from code',
  steps: [
    { title: 'Put down a Plate', hint: 'Structure ▸ Plate, then click the blue spot.', holo: [BASE_PARTS[0]] },
    { title: 'Add a Servo Pi', hint: 'Electronics ▸ Servo Pi. It runs your code.', holo: [BASE_PARTS[1]] },
    { title: 'Give it power', hint: 'Electronics ▸ Battery Pack. It plugs in by itself.', holo: [BASE_PARTS[2]] },
    { title: 'Add an LED', hint: 'Electronics ▸ LED.', holo: [onPlate('led', 10, 25)] },
    { title: 'Plug the LED into GPIO 17', hint: 'Right-click the LED ▸ Properties ▸ Pin ▸ GPIO 17.' },
    {
      title: 'Make it blink',
      hint: '{ } Code: repeat forever ▸ LED on, wait 1, LED off, wait 1. Then ▶ Play.',
    },
  ],
  challenge: 'Blink twice as fast. Then two LEDs taking turns.',
  solution: (part) => {
    const led = part('led') ?? part('ledYellow') ?? part('ledGreen')
    return { build: 'Plate, Servo Pi, Battery Pack, LED on GPIO 17.', blocks: led === null ? null : [B.forever(B.led(led, 'on'), B.wait(1), B.led(led, 'off'), B.wait(1))], parts: [...BASE_PARTS, { ...onPlate('led', 10, 25), gpio: 17 }] }
  },
  checker() {
    let was: boolean | null = null, changes = 0
    return (look) => {
      const led17 = look.parts.some((p) => isLed(p) && p.gpio === 17)
      const lit = led17 && look.pinOn(17)
      if (!look.playing) was = null
      else { if (was !== null && lit !== was) changes++; was = lit }
      return [
        look.parts.some((p) => p.type.startsWith('plate')),
        look.parts.some((p) => p.type === 'pi'),
        look.powered,
        look.parts.some(isLed),
        led17,
        changes >= 3, // on, off, on again: a blink, not just a light left on
      ]
    }
  },
}

/** The step to work on: the first one not done. steps.length once all are done. */
export const currentStep = (done: boolean[]): number => { const i = done.indexOf(false); return i < 0 ? done.length : i }

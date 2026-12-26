import type { Part } from '../parts/assembly.ts'
import { BASE_PARTS, onPlate, type HoloPart, type PinOf, type Solution } from '../missions/story.ts'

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
  solution(pin: PinOf): Solution
  /** A fresh checker: each call says which steps are done. It can remember things (like how often an LED blinked). */
  checker(): (look: Look) => boolean[]
}

/** The first lesson: from an empty floor to an LED blinking from code, in about 15 minutes. */
export const blinkLesson: Lesson = {
  title: 'Blink an LED',
  about: 'A guided lesson: build a Servo Pi with an LED on pin 17 and code it to blink',
  steps: [
    { title: 'Put down a Plate', hint: 'In Parts on the left, under Structure, click Plate, then click the floor. Press Esc to put the tool down.', holo: [BASE_PARTS[0]] },
    { title: 'Add a Servo Pi', hint: 'Under Electronics, click Servo Pi and put it on your plate. It is the computer that runs your code. The blue hologram shows a good spot.', holo: [BASE_PARTS[1]] },
    { title: 'Give it power', hint: 'Add a Battery Pack on the plate: its lead plugs into the Servo Pi by itself. (Or tick Unlimited power in ⚡ Power.)', holo: [BASE_PARTS[2]] },
    { title: 'Add an LED', hint: 'Under Electronics, click LED and put it on the plate. Its wire plugs into a free pin on the Pi by itself.', holo: [onPlate('led', 10, 25)] },
    { title: 'Plug the LED into GPIO 17', hint: 'Right-click the LED and choose Properties. Under Pin, pick GPIO 17. Now LED(17) in code means this LED.' },
    {
      title: 'Make it blink',
      hint: 'Open { } Code. From Control, drag "repeat forever" into "when program starts". From Lights, put "turn LED on", then from Control "wait 1 seconds", then "turn LED off" and another wait inside it. Press ▶ Play.',
    },
  ],
  challenge: 'Make it blink twice as fast. Then add a second LED on another pin and make the two take turns.',
  solution: () => ({
    build: 'A 6×8 Plate with a Servo Pi, a Battery Pack and an LED on it, the LED plugged into GPIO 17 (right-click it ▸ Properties ▸ Pin).',
    python: 'from gpiozero import LED\nfrom time import sleep\n\nled = LED(17)\n\nwhile True:\n    led.on()\n    sleep(1)\n    led.off()\n    sleep(1)\n',
    parts: [...BASE_PARTS, onPlate('led', 10, 25)],
  }),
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

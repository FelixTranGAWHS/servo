import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

// Smart doorbell: the build is by a front door. A visitor walks along the street and up the path, presses the doorbell
// (the build's Push Button), waits, then leaves. The porch light (an LED) must come on as they walk up, but not before;
// the bell (a Buzzer) must ring within 1 s of the press, and not before it.

/** The front of the model house (m): its wall behind the build, the door, the path up to it, and the street's sidewalk. */
export const PORCH = { wall: -0.17, door: { x: -0.26, width: 0.24, height: 0.53 }, street: 0.87, pathHalf: 0.1 }
/** How soon after the press the bell must ring (s), and how long the visitor holds the button (s). */
export const RING_WINDOW = 1
const PRESS_FOR = 0.6

export function smartDoorbell(rand = Math.random): Story {
  const start = 1.5 + rand() * 1.5
  const door = { x: PORCH.door.x, z: 0 }
  const walk = new Walk({ x: 1.25, z: PORCH.street }, [{ x: PORCH.door.x, z: PORCH.street }, { ...door, wait: 4 }, { x: PORCH.door.x, z: PORCH.street }, { x: -1.25, z: PORCH.street }], 1 * S, start, false)
  const visitor: Character = { name: 'visitor', kind: 'visitor', height: 1.7 * S, walk }
  const press = walk.arrivals[1] + 1
  let litEarly = false, lit = false, rang: number | null = null, rangEarly = false, seen = false, now = 0

  return {
    title: 'Smart doorbell',
    brief: 'Someone’s coming to visit. Turn the porch light (an LED) on when the Motion Sensor sees them walk up, and ring a Buzzer when they press the doorbell (your Push Button). Build on the blue mat.',
    goals: ['Porch light comes on as the visitor walks up', `Bell rings within ${RING_WINDOW} s of the press`, 'No ringing before the press'],
    cast: [visitor],
    step(f: Frame) {
      now = f.t
      if (f.sees.has('visitor')) seen = true
      if (f.light && f.t < start) litEarly = true
      if (f.light && f.t >= start && f.t <= press + PRESS_FOR) lit = true
      if (f.buzzer && f.t < press) rangEarly = true
      if (f.buzzer && f.t >= press && f.t <= press + RING_WINDOW && rang === null) rang = f.t
    },
    status: () => [
      litEarly ? false : lit ? true : now > press + PRESS_FOR ? false : null,
      rang !== null ? true : now > press + RING_WINDOW ? false : null,
      rangEarly ? false : now >= press ? true : null,
    ],
    done: () => now > press + RING_WINDOW,
    caption(t) {
      if (rang !== null) return 'Ding dong! You hear the bell and open the door.'
      if (t >= press && t <= press + PRESS_FOR) return 'The visitor presses your doorbell…'
      if (t > press + RING_WINDOW) return 'Nobody heard the doorbell. The visitor gives up and leaves.'
      if (t >= walk.arrivals[0]) return 'The visitor walks up the path to your door.'
      if (t >= start) return 'Someone is walking along the street.'
      return 'A quiet afternoon at home.'
    },
    notes(has: Has) {
      const out: string[] = []
      for (const k of ['motion', 'led', 'button', 'buzzer'] as const) if (!has[k]) out.push(ADD[k])
      if (now <= press + RING_WINDOW) return out
      if (litEarly) out.push('Your porch light was on before anyone came: that wastes power. Turn the LED on only when the Motion Sensor sees someone.')
      else if (!lit && has.motion && has.led) {
        out.push(seen ? 'Your Motion Sensor saw the visitor, but no LED lit: turn it on when motion_detected is true.'
          : 'Your Motion Sensor never saw the visitor. It looks the way its white dome faces: point it at the path, toward the street.')
      }
      if (rangEarly) out.push('Your bell rang before anyone pressed the button: ring it only when the button is pressed.')
      else if (rang === null && has.button && has.buzzer) out.push(`The visitor pressed your doorbell, but the Buzzer didn’t ring within ${RING_WINDOW} s: ring it while button.is_pressed is true.`)
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Add a Motion Sensor facing the street, an LED for the porch light, a Push Button for the doorbell and a Buzzer.'),
      python: `from gpiozero import MotionSensor, LED, Button, Buzzer\nfrom time import sleep\n\npir = MotionSensor(${pin('motion')})\nporch = LED(${pin('led')})\nbell = Button(${pin('button')})\nbuzzer = Buzzer(${pin('buzzer')})\n\nwhile True:\n    if pir.motion_detected:\n        porch.on()\n    if bell.is_pressed:\n        buzzer.on()\n    else:\n        buzzer.off()\n    sleep(0.05)\n`,
      parts: [...BASE_PARTS, onPlate('motion', 5, 30), onPlate('led', 15, 30), onPlate('button', 20, 30), onPlate('buzzer', 25, 30)],
    }),
    pressing: (t) => t >= press && t <= press + PRESS_FOR,
  }
}

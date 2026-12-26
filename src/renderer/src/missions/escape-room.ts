import { ADD, STORY_SCALE as S, Walk, servoMoved, type Character, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

// Escape room lock: the build is the lock on an escape room's door. Four Push Buttons are its keypad, numbered 1 to 4 from
// the left, and a Servo Motor is the door. A player walks up and types a wrong code first (1-2-3-4): the door must stay
// shut. Then they type the right code, 3-1-4-2: the door must open within 2 s of the last button.

/** The room (m): its back and left walls, and where the player stands to type. */
export const ESCAPE = { left: -0.8, right: 1.0, back: -0.45, front: 1.0, spot: { x: 0.62, z: 0.25 } } // beside the build, so the camera sees the keypad past them
/** The code, as buttons from the left counting from 1, and the wrong one the player tries first. */
export const CODE = [3, 1, 4, 2], WRONG = [1, 2, 3, 4]
/** How soon the door must open after the last button of the right code (s). */
export const OPEN_WITHIN = 2
const BASE_T = 1.5, PRESS_FOR = 0.4, EVERY = 0.9, THINK = 3

export function escapeRoom(rand = Math.random): Story {
  const start = 1 + rand()
  const { spot } = ESCAPE
  const typeAt = start + Math.hypot(0.95 - spot.x, 0.85 - spot.z) / (1 * S) + 1
  // Every press: when, and which button (from the left, from 0): the wrong code, a pause to think, then the right one.
  const presses = [...WRONG.map((b, i) => ({ t: typeAt + i * EVERY, b: b - 1 })), ...CODE.map((b, i) => ({ t: typeAt + (WRONG.length - 1) * EVERY + THINK + i * EVERY, b: b - 1 }))]
  const last = presses[presses.length - 1].t, deadline = last + PRESS_FOR + OPEN_WITHIN
  const walk = new Walk({ x: 0.95, z: 0.85 }, [{ x: spot.x + 0.02, z: spot.z }, { x: spot.x, z: spot.z }], 1 * S, start)
  const player: Character = { name: 'player', kind: 'visitor', height: 1.7 * S, walk }

  let now = 0, base: number[] | null = null, early = false, opened: number | null = null, everMoved = false
  return {
    title: 'Escape room lock',
    brief: 'You’re building the lock on an escape room’s door. Four Push Buttons are the keypad, numbered 1 to 4 from the left; a Servo Motor is the door. Open it only for the code 3-1-4-2. A player tries a wrong code first. Build on the blue mat.',
    goals: ['Door stays shut for a wrong code', `Door opens within ${OPEN_WITHIN} s of the right code`],
    cast: [player],
    step(f: Frame) {
      now = f.t
      const angles = f.servos ?? []
      if (!base && f.t >= BASE_T) base = angles.slice()
      const open = servoMoved(angles, base)
      if (open) everMoved = true
      if (open && f.t < last) early = true
      if (open && f.t >= last && f.t <= deadline && opened === null) opened = f.t
    },
    status: () => [
      early ? false : now >= last ? true : null,
      early ? false : opened !== null ? true : now > deadline ? false : null,
    ],
    done: () => early || opened !== null || now > deadline,
    caption(t) {
      if (early) return 'The door swung open for the wrong code! Anyone could get out.'
      if (opened !== null) return 'Click… the door opens. The player escapes!'
      if (t > deadline) return 'The player typed the right code, but the door stayed locked.'
      const typed = presses.filter((p) => p.t <= t)
      if (typed.length > WRONG.length) return `“Let’s try 3-1-4-2.” They type ${typed.slice(WRONG.length).map((p) => p.b + 1).join('-')}…`
      if (typed.length === WRONG.length && t > typed[typed.length - 1].t + 1) return '“Hmm, 1-2-3-4 didn’t work. Let me think…”'
      if (typed.length) return `They type ${typed.map((p) => p.b + 1).join('-')}…`
      if (t >= start) return 'The player walks up to the keypad.'
      return 'The escape room is ready. Who will get out?'
    },
    notes(has: Has) {
      const out: string[] = []
      if ((has.buttons ?? 0) < 4) out.push(`Add ${4 - (has.buttons ?? 0)} more Push Button${4 - (has.buttons ?? 0) === 1 ? '' : 's'} (Electronics): the keypad has 4, numbered 1 to 4 from the left.`)
      if (!has.servo) out.push(ADD.servo)
      if (!(early || opened !== null || now > deadline)) return out
      if (early) out.push(`Your door opened before the whole right code was typed: open it only after 3, 1, 4 and 2 in that order. Count how many right buttons in a row were pressed, and start again from 0 on a wrong one.`)
      else if (opened === null) {
        out.push(everMoved ? 'Your door turned, but not far enough: turn the Servo Motor at least 45° to open it.'
          : 'The right code was typed, but no Servo Motor turned: when the 4th right button is pressed, set its angle (door.angle = 90).')
      }
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Put 4 Push Buttons in a row along the front (they’re numbered 1 to 4 from the left) and a Servo Motor for the door.'),
      python: `from gpiozero import Button, AngularServo\nfrom time import sleep\n\nbuttons = [Button(${pin('button', 0)}), Button(${pin('button', 1)}), Button(${pin('button', 2)}), Button(${pin('button', 3)})]  # 1 to 4 from the left\ndoor = AngularServo(${pin('servo')}, min_angle=0, max_angle=180)\ndoor.angle = 0\n\ncode = [3, 1, 4, 2]\nright = 0  # how many right buttons in a row\nwhile True:\n    for number, button in enumerate(buttons, start=1):\n        if button.is_pressed:\n            if number == code[right]:\n                right += 1\n            elif number == code[0]:\n                right = 1\n            else:\n                right = 0\n            if right == 4:\n                door.angle = 90  # open!\n                right = 0\n            button.wait_for_release()\n    sleep(0.02)\n`,
      parts: [...BASE_PARTS, onPlate('button', 0, 30), onPlate('button', 5, 30), onPlate('button', 10, 30), onPlate('button', 15, 30), onPlate('servo', 25, 30)],
    }),
    pressing(t) {
      const p = presses.find((q) => t >= q.t && t <= q.t + PRESS_FOR)
      return p ? p.b : false
    },
  }
}

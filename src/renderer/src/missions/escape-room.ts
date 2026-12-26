import { ADD, STORY_SCALE as S, Walk, servoMoved, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Escape room lock: the build is the lock on an escape room's door. Four Push Buttons are its keypad, numbered 1 to 4 from
// the left, and a Servo Motor is the door. A player walks up and types a wrong code first (1-2-3-4): the door must stay
// shut. Then they type the right code, 3-1-4-2: the door must open within 2 s of the last button.

/** The room (m): its back and left walls, and where the player stands to type. */
export const ESCAPE = { left: -0.8, right: 1.0, back: -0.45, front: 1.0, spot: { x: 0.37, z: 0.25 } } // beside the build (life-size: just off its mat), so the camera sees the keypad past them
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

  let turned: number[] = [], now = 0, base: number[] | null = null, early = false, opened: number | null = null, everMoved = false
  return {
    title: 'Escape room lock',
    brief: 'Open the door only for 3-1-4-2. Buttons count 1–4 from the left.',
    goals: ['Shut for a wrong code', `Opens within ${OPEN_WITHIN} s of 3-1-4-2`],
    cast: [player],
    stand: { kind: 'table', height: 0.75 },
    opening: () => (base ? Math.min(1, Math.max(0, ...turned.map((a, i) => Math.abs(a - (base![i] ?? a)))) / 90) : 0),
    step(f: Frame) {
      now = f.t
      const angles = f.servos ?? []
      turned = angles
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
      if (early) return 'It opened for the wrong code!'
      if (opened !== null) return 'Click! They escape!'
      if (t > deadline) return 'Right code, but still locked.'
      const typed = presses.filter((p) => p.t <= t)
      if (typed.length > WRONG.length) return `“Let’s try 3-1-4-2.” They type ${typed.slice(WRONG.length).map((p) => p.b + 1).join('-')}…`
      if (typed.length === WRONG.length && t > typed[typed.length - 1].t + 1) return '“Hmm, 1-2-3-4 didn’t work. Let me think…”'
      if (typed.length) return `They type ${typed.map((p) => p.b + 1).join('-')}…`
      if (t >= start) return 'The player walks up.'
      return 'Who will get out?'
    },
    notes(has: Has) {
      const out: string[] = []
      if ((has.buttons ?? 0) < 4) out.push(`Add ${4 - (has.buttons ?? 0)} more Push Button${4 - (has.buttons ?? 0) === 1 ? '' : 's'} .`)
      if (!has.servo) out.push(ADD.servo)
      if (!(early || opened !== null || now > deadline)) return out
      if (early) out.push('It opened before the whole right code.')
      else if (opened === null) {
        out.push(everMoved ? 'The door didn’t turn far enough (45°).'
          : 'Right code, but no servo turned.')
      }
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['button', 0], ['button', 1], ['button', 2], ['button', 3], ['servo']] as [string, number?][]))
      return { build: '4 Push Buttons in a row (1–4 from the left) and a Servo Motor.', blocks: ids && (([b1, b2, b3, b4, door]) => [B.servo(door, 0), B.untilPressed(b3), B.untilPressed(b1), B.untilPressed(b4), B.untilPressed(b2), B.servo(door, 90)])(ids), parts: [...BASE_PARTS, onPlate('button', 0, 30), onPlate('button', 5, 30), onPlate('button', 10, 30), onPlate('button', 15, 30), onPlate('servo', 25, 30)] }
    },
    pressing(t) {
      const p = presses.find((q) => t >= q.t && t <= q.t + PRESS_FOR)
      return p ? p.b : false
    },
  }
}

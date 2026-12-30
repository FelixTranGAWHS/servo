import { ADD, type Crate, type Frame, type Has, type Story, BASE_PARTS, type PartOf, B, needs } from './story.ts'

// Pick and place: a robot arm moves a crate from where it waits to a green pad. The Claw grabs it; one Servo Motor lifts the
// arm, another turns it round. Set it down gently: dropped from high up, it breaks.

/** Where the crate starts and the pad it goes on (m, on the floor), and how long the arm has (s). */
export const PICK = { crate: { x: 0.2, z: 0.42 }, pad: { x: 0.42, z: 0.16, size: 0.08 }, end: 15 }
/** How high it must go (m), how fast it may fall on its own (m/s: about a 2 cm drop), and how still it must end (m/s). */
const UP = 0.05, DROP = 0.65, STILL = 0.02

/** Whether a crate is on the pad: its middle over it, resting on the floor. */
export const onPad = (c: Crate) => Math.abs(c.x - PICK.pad.x) < PICK.pad.size / 2 && Math.abs(c.z - PICK.pad.z) < PICK.pad.size / 2 && c.y < 0.005

export function pickAndPlace(): Story {
  let now = 0, last: Crate | null = null, lastT = 0, lifted = false, dropped = false, placed = false, stillFor = 0, everHeld = false

  const done = () => now >= PICK.end || placed || dropped
  return {
    title: 'Pick and place',
    brief: 'Pick up the red crate with a Claw, lift it, and set it down gently on the green pad.',
    goals: [`Lift it ${UP * 100} cm`, 'Onto the pad', 'Set it down gently'],
    cast: [],
    crates: [{ ...PICK.crate, color: 'red' }],
    pad: PICK.pad,
    step(f: Frame) {
      const c = f.crates?.[0]
      const dt = f.t - lastT
      now = f.t
      lastT = f.t
      if (!c) return
      if (c.held) everHeld = true
      if (c.held && c.y >= UP) lifted = true
      if (last && dt > 0 && !c.held && !last.held && (last.y - c.y) / dt > DROP) dropped = true
      const speed = last && dt > 0 ? Math.hypot(c.x - last.x, c.y - last.y, c.z - last.z) / dt : 1
      stillFor = !c.held && onPad(c) && speed < STILL ? stillFor + dt : 0
      if (lifted && stillFor > 0.5 && !dropped) placed = true
      last = c
    },
    status: () => [
      lifted ? true : done() ? false : null,
      placed ? true : done() ? false : null,
      dropped ? false : placed ? true : done() ? false : null,
    ],
    done,
    caption() {
      if (dropped) return 'Crash! The crate fell.'
      if (placed) return 'On the pad, safe and sound.'
      if (lifted) return 'Up it goes. Now over to the pad.'
      return everHeld ? 'Got it. Lift it up.' : 'The crate is waiting.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.claw) out.push(ADD.claw)
      if (!has.servo) out.push(ADD.servo)
      if (!done()) return out
      if (dropped) out.push('It fell too far. Lower the arm all the way before the claw opens.')
      else if (!everHeld) out.push('The claw never caught the crate. Its jaws must reach round it before it closes.')
      else if (!lifted) out.push('It didn’t go up 5 cm. Turn the lifting servo further.')
      else if (!placed) out.push('It never rested on the pad. Turn the arm until the crate is over it, then lower it and open.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['servo', 0], ['servo', 1], ['claw'])
      return {
        build: 'A Servo Motor turns a plate round; on it, a second Servo Motor on its side lifts a Plate arm with the Claw at its end.',
        blocks: ids && (([turn, lift, claw]) => [
          B.servo(turn, 90), B.servo(lift, 90), B.wait(0.5), B.servo(lift, 113), B.wait(1), B.claw(claw, 'close'), B.wait(0.5),
          B.servo(lift, 70), B.wait(1), B.servo(turn, 180), B.wait(1.5), B.servo(lift, 113), B.wait(1), B.claw(claw, 'open'), B.wait(0.5), B.servo(lift, 90),
        ])(ids),
        parts: [
          ...BASE_PARTS,
          { type: 'servo', box: [20, 2, 20, 5, 4, 5] }, { type: 'plate2x4', box: [15, 6, 20, 20, 2, 10], rot: 1 },
          { type: 'servo', box: [20, 8, 25, 4, 5, 5], up: 'x+' }, { type: 'plate2x4', box: [24, 9, 25, 2, 10, 20], up: 'x+' },
          { type: 'claw', box: [20, 12, 45, 10, 4, 5] },
        ],
      }
    },
    pressing: () => false,
  }
}

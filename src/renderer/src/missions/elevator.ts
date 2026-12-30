import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Elevator: two boxes of books ride a lift up to the next floor. Someone presses the call button; the lift must wait for it,
// then raise both boxes one floor and hold them there. A Rack standing up, pushed by a gear, does the lifting. A motor's own
// small gear on the rack is too weak for the load: a small gear turning a big one (3× stronger) gets it up.

/** When the call button is pressed (s), how long they hold it, by when the boxes must be up (s), and when it ends (s). */
export const LIFT = { call: 2, press: 0.6, by: 7, end: 10 }
/** One floor up: how far the boxes must rise (m), give or take. Before the call they may move this little (m). */
export const FLOOR = { low: 0.12, high: 0.16, still: 0.01 }

export function elevator(): Story {
  let now = 0, start: number[] | null = null, early = false, reached: number | null = null, slipped = false, best = 0, boxes = 0
  const rises = (cargo: number[]) => cargo.map((y, i) => y - (start?.[i] ?? y))
  const done = () => now >= LIFT.end || (now > LIFT.by && reached === null)

  return {
    title: 'Elevator',
    brief: 'When someone calls the lift, take two boxes of books up one floor and hold them there.',
    goals: ['Wait for the call', `Up one floor (${FLOOR.low * 100}–${FLOOR.high * 100} cm)`, 'Hold it there'],
    cast: [],
    step(f: Frame) {
      now = f.t
      const cargo = f.cargo ?? []
      boxes = cargo.length
      if (!start || start.length !== cargo.length) start = cargo // a box added mid-run starts where it is
      const up = rises(cargo)
      const lowest = up.length ? Math.min(...up) : 0
      best = Math.max(best, lowest)
      if (f.t < LIFT.call && up.some((r) => Math.abs(r) > FLOOR.still)) early = true
      const there = cargo.length >= 2 && up.every((r) => r >= FLOOR.low && r <= FLOOR.high)
      if (there && reached === null && f.t <= LIFT.by) reached = f.t
      if (reached !== null && !there) slipped = true
    },
    status: () => [
      early ? false : now >= LIFT.call ? true : null,
      reached !== null ? true : now > LIFT.by ? false : null,
      reached === null ? (now > LIFT.by ? false : null) : slipped ? false : now >= LIFT.end ? true : null,
    ],
    done,
    caption(t) {
      if (t < LIFT.call) return 'Two boxes of books wait on the lift.'
      if (t < LIFT.call + 1.5 && reached === null) return 'Someone pressed the call button!'
      if (reached === null) return 'Going up…'
      return slipped ? 'The lift slid off the floor!' : 'Up one floor. Hold it there.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.rack) out.push(ADD.rack)
      if (!has.motor) out.push(ADD.motor)
      if ((has.cargo ?? 0) < 2) out.push(ADD.cargo)
      if (!has.button) out.push(ADD.button)
      if (!done()) return out
      if (early) out.push('It moved before anyone called. Wait for the button first.')
      if (boxes < 2) out.push('Both boxes must ride the lift.')
      else if (reached === null) {
        out.push(best < 0.02 ? 'The lift hardly moved. Try the motor the other way. Still stuck? It’s too heavy: a small gear turning a big one makes it 3× stronger.'
          : best < FLOOR.low ? 'Not high enough. The rack stops when its end reaches the gear: put the gear higher, or use a longer rack.'
            : 'Too high: past the floor.')
      } else if (slipped) out.push('It slid back down. Keep the motor pushing at the top, or it can’t hold the weight.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['button'], ['motor'])
      return {
        build: 'A Rack standing up, carrying a plate with the boxes. A motor’s 8-tooth gear turns a 24-tooth gear on an Axle; the Axle’s other 8-tooth gear pushes the rack up.',
        blocks: ids && (([button, motor]) => [B.untilPressed(button), B.motor(motor, 'forward'), B.forever(B.wait(1))])(ids),
        parts: [
          ...BASE_PARTS, { type: 'driver', box: [0, 2, 10, 10, 4, 10] }, onPlate('button', 25, 0),
          { type: 'brick1x2', box: [20, 2, 32, 5, 6, 10] }, { type: 'brick1x2', box: [20, 8, 32, 5, 6, 10] },
          { type: 'axle', box: [20, 14, 32, 5, 10, 4], up: 'z+' }, { type: 'motor', box: [20, 24, 32, 5, 10, 4], up: 'z+' },
          { type: 'gear8', box: [20, 24, 32, 5, 10, 4], up: 'z+', side: 1 }, { type: 'gear24', box: [20, 14, 32, 5, 10, 4], up: 'z+', side: 1 },
          { type: 'gear8', box: [20, 14, 32, 5, 10, 4], up: 'z+', side: -1 },
          { type: 'rack8', box: [15, 2, 30, 5, 40, 2], up: 'z+' },
          { type: 'plate2x4', box: [10, 42, 22, 10, 2, 20] },
          { type: 'cargo', box: [10, 44, 22, 10, 6, 10] }, { type: 'cargo', box: [10, 44, 32, 10, 6, 10] },
        ],
      }
    },
    pressing: (t) => t >= LIFT.call && t < LIFT.call + LIFT.press,
  }
}

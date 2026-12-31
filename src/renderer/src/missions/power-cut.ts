import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'
import { FLOOR } from './elevator.ts'

// Power cut: the Elevator's lift, in a storm. After someone calls it and the two boxes are up one floor, the power goes out.
// The boxes must stay up. A motor's gears let the load turn them back, so it slides down; a Worm Gear can't be turned back.

/** When the call button is pressed (s) and how long they hold it, by when the boxes must be up, when the power goes, and the end (s). */
export const CUT = { call: 2, press: 0.6, by: 9, cut: 10, end: 15 }

export function powerCut(): Story {
  let now = 0, start: number[] | null = null, early = false, reached: number | null = null, slipped = false, best = 0, boxes = 0
  const done = () => now >= CUT.end || (now > CUT.by && reached === null) || slipped

  return {
    title: 'Power cut',
    brief: 'Take two boxes up one floor when someone calls the lift. A storm is coming: they must stay up when the power goes out.',
    goals: ['Wait for the call', `Up one floor (${FLOOR.low * 100}–${FLOOR.high * 100} cm)`, 'Still up after the power cut'],
    cast: [],
    step(f: Frame) {
      now = f.t
      const cargo = f.cargo ?? []
      boxes = cargo.length
      if (!start || start.length !== cargo.length) start = cargo // a box added mid-run starts where it is
      const up = cargo.map((y, i) => y - start![i])
      best = Math.max(best, up.length ? Math.min(...up) : 0)
      if (f.t < CUT.call && up.some((r) => Math.abs(r) > FLOOR.still)) early = true
      const there = cargo.length >= 2 && up.every((r) => r >= FLOOR.low && r <= FLOOR.high)
      if (there && reached === null && f.t <= CUT.by) reached = f.t
      if (reached !== null && !there) slipped = true
    },
    status: () => [
      early ? false : now >= CUT.call ? true : null,
      reached !== null ? true : now > CUT.by ? false : null,
      reached === null ? (now > CUT.by ? false : null) : slipped ? false : now >= CUT.end ? true : null,
    ],
    done,
    caption(t) {
      if (t < CUT.call) return 'Two boxes of books wait on the lift. Thunder outside…'
      if (t < CUT.cut) return reached === null ? 'Someone called the lift. Going up…' : 'Up one floor. The storm is getting closer.'
      return slipped ? 'The power went out, and the lift slid down!' : 'Crash! The power is out. Is the lift holding?'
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
      else if (reached === null) out.push(best < 0.02 ? 'The lift hardly moved. Try the motor the other way, or gear it down: it’s heavy.' : best < FLOOR.low ? 'Not high enough: put the gear higher, or use a longer rack.' : 'Too high: past the floor.')
      else if (slipped) out.push(now >= CUT.cut ? 'With the power out, the load turned the gears back down. A Worm Gear can’t be turned backward: it holds with no power.' : 'It slid back down. Keep the motor pushing until the storm.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['button'], ['motor'])
      return {
        build: 'The Elevator’s rack and axle. A motor standing beside the axle turns a Worm Gear, on the axle’s 8-tooth gear: 8× slower and stronger, and it can’t slide back.',
        blocks: ids && (([button, motor]) => [B.untilPressed(button), B.motor(motor, 'backward'), B.forever(B.wait(1))])(ids),
        parts: [
          ...BASE_PARTS, { type: 'driver', box: [0, 2, 10, 10, 4, 10] }, onPlate('button', 25, 0),
          { type: 'brick1x2', box: [20, 2, 32, 5, 6, 10] }, { type: 'brick1x2', box: [20, 8, 32, 5, 6, 10] },
          { type: 'axle', box: [20, 14, 32, 5, 10, 4], up: 'z+' }, { type: 'motor', box: [21, 22, 28, 10, 5, 4], rot: 1, up: 'z+' },
          { type: 'gear8', box: [20, 14, 32, 5, 10, 4], up: 'z+', side: 1 }, { type: 'gear8', box: [20, 14, 32, 5, 10, 4], up: 'z+', side: -1 },
          { type: 'worm', box: [21, 22, 28, 10, 5, 4], rot: 1, up: 'z+', side: -1 },
          { type: 'rack8', box: [15, 2, 30, 5, 40, 2], up: 'z+' },
          { type: 'plate2x4', box: [10, 42, 22, 10, 2, 20] },
          { type: 'cargo', box: [10, 44, 22, 10, 6, 10] }, { type: 'cargo', box: [10, 44, 32, 10, 6, 10] },
        ],
      }
    },
    pressing: (t) => t >= CUT.call && t < CUT.call + CUT.press,
    powerCut: (t) => t >= CUT.cut,
  }
}

import { ADD, type Frame, type Has, type Item, type Story, BASE_PARTS, type PartOf, B, needs } from './story.ts'

// Two belts: parcels must ride two Conveyor Belts in a row, to the far end of the second, and there's one motor. Gears can't
// reach that far, and a gear turns the next shaft the other way (the second belt would run back): a belt and two pulleys
// join the rollers and keep them turning the same way.

/** When the first parcel drops (s), how far apart they come (s), how many, and how long after the last the run ends (s). */
export const BELTS = { first: 2, every: 4, count: 4, after: 9 }
/** One belt's length (m): a parcel is through when it falls off past the end of two in a row. */
const LENGTH = 0.32, FELL = 0.01

type Where = 'end' | 'side' | 'back' | null
/** Where a parcel left the belts, or null while it's still on them. */
export function offBelts(i: Item): Where {
  if (i.up > -FELL) return null
  return i.along < 0 ? 'back' : i.along > 2 * LENGTH - 0.02 ? 'end' : 'side'
}

export function twoBelts(): Story {
  const drops = Array.from({ length: BELTS.count }, (_, i) => ({ t: BELTS.first + i * BELTS.every, color: i % 2 ? 'red' : 'blue' }))
  const end = drops[drops.length - 1].t + BELTS.after
  const went: Where[] = drops.map(() => null)
  let now = 0, motors = 0, furthest = 0

  const through = () => went.every((w) => w === 'end')
  const lost = () => went.some((w) => w === 'side' || w === 'back')
  return {
    title: 'Two belts',
    brief: 'Parcels must ride two Conveyor Belts in a row to the far shelf, with only one motor for both.',
    goals: ['Every parcel to the far end', 'One motor only'],
    cast: [],
    drops,
    step(f: Frame) {
      now = f.t
      motors = Math.max(motors, f.motors ?? 0)
      ;(f.items ?? []).forEach((item, i) => {
        if (went[i] === null) went[i] = offBelts(item)
        if (went[i] === null) furthest = Math.max(furthest, item.along)
      })
    },
    status: () => [lost() ? false : through() ? true : now >= end ? false : null, motors > 1 ? false : now >= end || through() ? true : null],
    done: () => now >= end || through() || lost(),
    caption(t) {
      const n = drops.filter((d) => d.t <= t).length
      return n === 0 ? 'The first parcel is on its way.' : `Parcel ${n} of ${drops.length}. ${went.filter((w) => w === 'end').length} at the far shelf.`
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.conveyor) out.push(ADD.conveyor)
      else if ((has.conveyors ?? 0) < 2) out.push('Add a second Conveyor Belt in line, after the first: parcels drop on the first one you placed.')
      if ((has.motors ?? 0) > 1) out.push('Only one motor: turn the second belt from the first.')
      if (!(now >= end || through() || lost())) return out
      if (went.some((w) => w === 'back')) out.push('Parcels fell off the start: run the motor the other way.')
      else if (went.some((w) => w === 'side')) out.push('A parcel fell between or off the side: put the belts end to end, in a line.')
      else if (!through()) out.push(furthest > LENGTH - 0.04 ? 'Parcels stopped where the belts meet: the second belt isn’t turning forward. A gear turns the next shaft the other way; a belt over two pulleys keeps it turning the same way.' : 'The parcels never got going. Is the first belt’s motor running?')
      if (motors > 1) out.push('That used more than one motor: put a Pulley on each belt’s roller and let one belt’s motor turn both.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['motor'])
      return {
        build: 'Two Conveyor Belts end to end, a motor beside the first one’s far roller. A Pulley on the other end of each far roller: a belt joins them, so the second belt turns the same way.',
        blocks: ids && (([motor]) => [B.motor(motor, 'forward'), B.forever(B.wait(1))])(ids),
        parts: [
          ...BASE_PARTS, { type: 'driver', box: [0, 2, 10, 10, 4, 10] }, { type: 'plate6x8', box: [0, 0, 40, 30, 2, 40] },
          { type: 'conveyor', box: [20, 2, 12, 10, 4, 40] }, { type: 'conveyor', box: [20, 2, 52, 10, 4, 40] }, { type: 'motor', box: [15, 2, 45, 5, 4, 10] },
          { type: 'pulley8', box: [20, 2, 12, 10, 4, 40], side: 1 }, { type: 'pulley8', box: [20, 2, 52, 10, 4, 40], side: 1 },
        ],
      }
    },
    pressing: () => false,
  }
}

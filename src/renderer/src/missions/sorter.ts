import { ADD, type Frame, type Has, type Item, type Story, BASE_PARTS, type PartOf, B, needs } from './story.ts'

// Warehouse sorter: parcels come down the build's Conveyor Belt, red and blue in a different order every run. Red ones go
// to the side (push them off with a Servo Motor's arm, when a Color Sensor sees them); blue ones ride on to the end.

/** When the first parcel drops (s), how far apart they come (s), how many, and how long after the last the run ends (s). */
export const SORT = { first: 2, every: 3.5, count: 6, after: 8 }
/** The belt's size (m): a parcel has left it once it's this far below its top, past a side or an end. */
const BELT = { width: 0.08, length: 0.32 }, FELL = 0.01

type Where = 'side' | 'end' | 'back' | null
/** Where a parcel left the belt, or null while it's still on. */
export function leftBy(i: Item): Where {
  if (i.up > -FELL) return null
  if (Math.abs(i.across) > BELT.width / 2) return 'side'
  return i.along > BELT.length ? 'end' : i.along < 0 ? 'back' : null
}

export function warehouseSorter(rand = Math.random): Story {
  // Three of each, shuffled.
  const colors = ['red', 'red', 'red', 'blue', 'blue', 'blue']
  for (let i = colors.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [colors[i], colors[k]] = [colors[k], colors[i]] }
  const drops = colors.map((color, i) => ({ t: SORT.first + i * SORT.every, color }))
  const end = drops[drops.length - 1].t + SORT.after
  const went: Where[] = colors.map(() => null)
  let now = 0

  const wrong = (color: string, want: Where) => colors.some((c, i) => c === color && went[i] !== null && went[i] !== want)
  const all = (color: string, want: Where) => colors.every((c, i) => c !== color || went[i] === want)

  return {
    title: 'Warehouse sorter',
    brief: 'Parcels come down the belt. Push the red ones off the side; let the blue ones ride to the end.',
    goals: ['Red parcels off the side', 'Blue parcels to the end'],
    cast: [],
    drops,
    step(f: Frame) {
      now = f.t
      ;(f.items ?? []).forEach((item, i) => { if (went[i] === null) went[i] = leftBy(item) })
    },
    status: () => [
      wrong('red', 'side') ? false : all('red', 'side') ? true : now >= end ? false : null,
      wrong('blue', 'end') ? false : all('blue', 'end') ? true : now >= end ? false : null,
    ],
    done: () => now >= end || (wrong('red', 'side') && wrong('blue', 'end')),
    caption(t) {
      const n = drops.filter((d) => d.t <= t).length
      if (n === 0) return 'The first parcel is on its way.'
      const sorted = went.filter((w) => w !== null).length
      return n < drops.length ? `Parcel ${n} of ${drops.length}: ${colors[n - 1]}.` : `Last parcel. ${sorted} of ${drops.length} sorted.`
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.conveyor) out.push(ADD.conveyor)
      if (!has.colorSensor) out.push(ADD.colorSensor)
      if (!has.servo) out.push(ADD.servo)
      if (now < end && !(wrong('red', 'side') && wrong('blue', 'end'))) return out
      if (went.some((w) => w === 'back')) out.push('Parcels fell off the start: run the belt the other way.')
      else if (went.every((w) => w === null)) out.push('The parcels never left the belt. Is it running?')
      if (wrong('blue', 'end')) out.push('A blue parcel was pushed off. Only push when the sensor sees red.')
      if (colors.some((c, i) => c === 'red' && went[i] === 'end')) out.push('A red parcel rode to the end. Swing the arm across the belt as soon as the sensor sees red, and hold it there while the parcel slides off.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['motor'], ['servo'])
      return {
        build: 'A Conveyor Belt with a motor beside its far end. A bridge over it holds a Color Sensor looking down. Past it, a Servo Motor’s arm lies beside the belt: turned to 135° it’s a fence across the belt, and the belt slides red parcels off along it.',
        blocks: ids && (([motor, servo]) => [B.servo(servo, 90), B.motor(motor, 'forward', 50), B.forever(
          B.until({ type: 'servo_color_is', fields: { COLOR: 'red' } }), B.servo(servo, 135), B.wait(2), B.servo(servo, 90),
        )])(ids),
        parts: [
          ...BASE_PARTS, { type: 'driver', box: [0, 2, 10, 10, 4, 10] },
          { type: 'conveyor', box: [20, 2, 10, 10, 4, 40] }, { type: 'motor', box: [30, 2, 43, 5, 4, 10] },
          { type: 'brick1x2', box: [15, 2, 14, 5, 6, 10] }, { type: 'brick1x2', box: [15, 8, 14, 5, 6, 10] },
          { type: 'plate2x4', box: [15, 14, 14, 20, 2, 10], rot: 1 }, { type: 'color', box: [22, 16, 19, 5, 2, 5] },
          { type: 'servo', box: [15, 2, 25, 5, 4, 5] }, { type: 'plate2x8', box: [10, 6, 25, 10, 2, 40] },
        ],
      }
    },
    pressing: () => false,
  }
}

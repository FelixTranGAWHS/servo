import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Vending machine: the build is the machine's works. Customers walk up one at a time and press its Push Button; a snack
// sits in each loop of a spiral coil, and one whole turn of the coil drops exactly one. Too little and nothing falls; too
// much and a second snack falls free. The coil must also stop lined up, or the next snack hangs half off it. A timed motor
// drifts a little each time; a Stepper Motor turns exactly 200 steps.

/** Where customers stand to buy (model m), and how the machine is laid out behind the build. */
export const VEND = { stand: { x: 0.45, z: 0.75 }, back: -0.4, tray: { x: 0.17, z: -0.37 } }
/** How long a customer waits for their snack after pressing (s), and how far off a whole turn the coil may stop (°). */
export const SERVE_WITHIN = 4
const LINED_UP = 20
const PRESS_FOR = 0.6
/** A turn counts as dropping a snack once it's this close to whole (°). */
const DROP_AT = 360 - LINED_UP

export function vendingMachine(rand = Math.random): Story {
  const speed = 1 * S
  const people: { walk: Walk; press: number }[] = []
  let start = 1.5 + rand()
  for (let i = 0; i < 3; i++) {
    const from = { x: i % 2 ? -0.8 : 1.6, z: 0.95 }
    const walk = new Walk(from, [{ ...VEND.stand, wait: 1 + SERVE_WITHIN }, from], speed, start, false)
    people.push({ walk, press: walk.arrivals[0] + 0.5 })
    start = walk.arrivals[0] + 1 + SERVE_WITHIN + 1.5 + rand() * 1.5 // the next one walks up as this one leaves
  }
  const cast: Character[] = people.map((p, i) => ({ name: `customer ${i + 1}`, kind: 'visitor', height: 1.7 * S, walk: p.walk }))
  const last = people[people.length - 1].press + SERVE_WITHIN + 0.5

  let now = 0, turned = 0, dropped = 0, movedAt = 0, prev = 0
  const got = people.map(() => 0)
  let free = 0, crooked: number | null = null
  const whose = (t: number) => people.findIndex((p) => t >= p.press && t <= p.press + SERVE_WITHIN)

  return {
    title: 'Vending machine',
    brief: 'One snack for each press: one whole turn of the coil.',
    goals: ['A snack for each customer', 'No free snacks', 'The coil stops lined up'],
    cast,
    stand: { kind: 'table', height: 0.75 },
    opening: () => dropped, // the scenery shows this many snacks in the tray
    step(f: Frame) {
      now = f.t
      const deg = f.steppers?.[0] ?? 0
      turned = Math.max(turned, deg) // a snack only falls going forward
      while (turned >= dropped * 360 + DROP_AT) {
        dropped++
        const i = whose(f.t)
        if (i >= 0) got[i]++
        else free++
        if (i >= 0 && got[i] > 1) free++
      }
      if (Math.abs(deg - prev) >= 0.2) movedAt = f.t
      prev = deg
      const off = Math.abs(deg - 360 * Math.round(deg / 360))
      if (f.t - movedAt >= 0.5 && off > LINED_UP && crooked === null) crooked = Math.round(off) // stopped half a second, out of line
    },
    status: () => [
      got.every((n, i) => n > 0 || now <= people[i].press + SERVE_WITHIN) ? (now > last ? true : null) : false,
      free ? false : now > last ? true : null,
      crooked !== null ? false : now > last ? true : null,
    ],
    done: () => now > last,
    caption(t) {
      const i = people.findIndex((p) => t >= p.walk.start && t <= p.press + SERVE_WITHIN)
      if (i < 0) return t > last ? 'The machine waits for its next customer.' : 'A quiet corner by the snack machine.'
      if (t < people[i].press) return `Customer ${i + 1} walks up to the machine.`
      if (got[i] > 1) return `Two snacks fell! Customer ${i + 1} got one for free.`
      if (got[i]) return `A snack drops! Customer ${i + 1} grabs it.`
      return t <= people[i].press + PRESS_FOR ? `Customer ${i + 1} presses the button…` : `Customer ${i + 1} waits for a snack…`
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.stepper) out.push('Add a Stepper Motor (Motion): it turns the coil.')
      if (!has.button) out.push(ADD.button)
      if (now <= last) return out
      const missed = got.findIndex((n) => n === 0)
      if (missed >= 0) out.push(`Customer ${missed + 1} pressed, but no snack fell. One whole turn (200 steps) drops one.`)
      if (free) out.push('A snack fell that nobody paid for. Turn exactly once per press.')
      if (crooked !== null) out.push(`The coil stopped ${crooked}° out of line: the next snack hangs off it. Steps don't drift; timing does.`)
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['stepper'], ['button']] as [string, number?][]))
      return {
        build: 'A Stepper Motor (the coil) and a Push Button.',
        blocks: ids && (([coil, button]) => [B.forever(B.untilPressed(button), B.step(coil, 200))])(ids),
        parts: [...BASE_PARTS, onPlate('stepper', 25, 30), onPlate('button', 10, 30)],
      }
    },
    pressing: (t) => people.some((p) => t >= p.press && t <= p.press + PRESS_FOR),
  }
}

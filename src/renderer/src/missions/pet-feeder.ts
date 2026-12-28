import { ADD, STORY_SCALE as S, Walk, servoMoved, servosBack, type Character, type Frame, type Has, type Point, type Story, BASE_PARTS, type PartOf, B, needs } from './story.ts'

// Pet feeder: the family is away for the day, on a sped-up clock. A Servo Motor opens the food hatch over the cat's bowl:
// breakfast at 7 and dinner at 5 pm, one serving each (open, then shut again soon), and no snacks in between. The day
// starts at a slightly different time every run, so the program must read the clock, not count seconds.

/** How fast the story's clock runs (hours per second), and when it ends (hours). */
export const FEEDER_CLOCK = { perS: 0.5, end: 20.5 }
/** The meals: when the hatch may open (hours). */
export const MEALS = [{ name: 'Breakfast', from: 7, to: 8.5 }, { name: 'Dinner', from: 17, to: 18.5 }]
/** The bowl, beside the build (model m), and the cat's bed. */
export const BOWL: Point = { x: 0.36, z: 0.2 }
export const BED: Point = { x: 0.75, z: -0.25 }
const CAT_FROM: Point = { x: 0.95, z: 0.55 }
/** One serving: the hatch must shut again within this long (hours) after it opens. */
const SERVING = 1
/** The servo's angles are read from here (s): by then the program has shut the hatch. */
const BASE_T = 1

export function petFeeder(rand = Math.random): Story {
  const startHour = 6 + rand() * 0.5
  const hourAt = (t: number) => startHour + t * FEEDER_CLOCK.perS
  const tAt = (h: number) => (h - startHour) / FEEDER_CLOCK.perS
  const end = tAt(FEEDER_CLOCK.end)

  // The cat: to the bowl for each meal, waits there until it's over, and naps on its bed in between.
  const speed = 0.55 * S, walkT = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z) / speed
  const t0 = Math.max(0, tAt(MEALS[0].from) - walkT(CAT_FROM, BOWL))
  const atBowl1 = t0 + walkT(CAT_FROM, BOWL), atBed = Math.max(atBowl1, tAt(MEALS[0].to)) + walkT(BOWL, BED)
  const cat: Character = {
    name: 'cat', kind: 'cat', height: 0.28 * S,
    walk: new Walk(CAT_FROM, [
      { ...BOWL, wait: Math.max(0, tAt(MEALS[0].to) - atBowl1) },
      { ...BED, wait: Math.max(0, tAt(MEALS[1].from) - walkT(BED, BOWL) - atBed) },
      { ...BOWL, wait: tAt(MEALS[1].to) - tAt(MEALS[1].from) },
      BED,
    ], speed, t0),
  }

  let now = 0, base: number[] | null = null, turned: number[] = [], openedAt: number | null = null
  const fed = [false, false]
  let snack: string | null = null, overfed: string | null = null
  const mealAt = (h: number) => MEALS.findIndex((m) => h >= m.from && h <= m.to)

  return {
    title: 'Pet feeder',
    brief: 'Feed the cat while the family is away: breakfast at 7, dinner at 5 pm. No snacks!',
    goals: ['Breakfast at 7', 'Dinner at 5 pm', 'One serving each, no snacks'],
    cast: [cat],
    stand: { kind: 'table', height: 0.75 },
    opening: () => (base ? Math.min(1, Math.max(0, ...turned.map((a, i) => Math.abs(a - (base![i] ?? a)))) / 90) : 0),
    step(f: Frame) {
      now = f.t
      turned = f.servos ?? []
      if (!base && f.t >= BASE_T) base = turned.slice()
      if (!base) return
      const h = hourAt(f.t), open = servoMoved(turned, base), shut = servosBack(turned, base), meal = mealAt(h)
      if (open && openedAt === null) openedAt = h
      if (shut) openedAt = null
      if (open && meal < 0) snack ??= `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`
      if (open && meal >= 0) fed[meal] = true
      if (openedAt !== null && h - openedAt > SERVING) overfed ??= MEALS[Math.max(0, mealAt(openedAt))].name.toLowerCase()
    },
    status: () => {
      const h = hourAt(now)
      return [
        fed[0] ? true : h > MEALS[0].to ? false : null,
        fed[1] ? true : h > MEALS[1].to ? false : null,
        snack || overfed ? false : now >= end ? true : null,
      ]
    },
    done: () => now >= end,
    caption(t) {
      const h = hourAt(t), meal = mealAt(h)
      const clock = `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`
      if (meal >= 0) return `${clock}. ${MEALS[meal].name} time! ${fed[meal] ? 'The cat is eating.' : 'The cat waits by the bowl…'}`
      return `${clock}. ${h < MEALS[0].from ? 'The family has left. The cat is asleep.' : h < MEALS[1].from ? 'The cat naps.' : 'The cat curls up for the night.'}`
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.servo) out.push(ADD.servo)
      if (now < end && !fed.includes(false)) return out
      if (now >= end || hourAt(now) > MEALS[0].to) {
        if (!fed[0]) out.push('No breakfast. Wait until the hour is 7 or more.')
        if (hourAt(now) > MEALS[1].to && !fed[1]) out.push('No dinner. Open the hatch again at 17:00.')
      }
      if (snack) out.push(`The hatch opened at ${snack}: a snack! Only at mealtimes.`)
      if (overfed) out.push(`The hatch stayed open after ${overfed}. Shut it after a moment.`)
      return out
    },
    light: (t) => ({ ambient: 0.75, hour: hourAt(t) % 24, lamps: [] }),
    solution: (part: PartOf) => {
      const ids = needs(part, ['servo'])
      const meal = (servo: number, hour: number) => [B.until(B.compare('GTE', B.hour(), B.num(hour))), B.servo(servo, 0), B.wait(1), B.servo(servo, 90)]
      return {
        build: 'A Servo Motor with an arm: the hatch.',
        blocks: ids && (([servo]) => [B.servo(servo, 90), ...meal(servo, 7), ...meal(servo, 17)])(ids),
        parts: [...BASE_PARTS, { type: 'servo', box: [25, 2, 30, 5, 4, 5] }, { type: 'bar1x8', box: [25, 6, 0, 5, 2, 40] }],
      }
    },
    pressing: () => false,
  }
}

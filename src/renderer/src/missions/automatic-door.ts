import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Automatic door: the build works a shop's sliding glass door, beside it. Two shoppers walk up from the street one after the
// other. A Linear Actuator slides the door, but slowly (over a second to open), so the program can't wait for someone to be
// at the door: a Motion Sensor facing the street must see them coming. The door must be all the way open when they reach
// it (or they stand there waiting), and shut again soon after, to keep the heat in.

/** The doorway (x, m), where a shopper stops if the door isn't open (z, m), and the shop's front wall (z, m). */
export const SHOP = { x0: 0.62, x1: 0.9, x: 0.76, stop: -0.2, wall: -0.3 }
/** How soon the door must be shut after a shopper is in (s). */
export const CLOSE_WITHIN = 4
/** Open enough to walk through, and shut (share of the actuator's stroke). */
const OPEN = 0.9, SHUT = 0.1
const SPEED = 1 * S
/** How long a shopper may stand at the door before it counts as making them wait (s), and before they give up (s). */
const LATE = 0.3, GIVE_UP = 10
/** How long to keep the door open once the Motion Sensor sees someone (s): it sees them about 6 s before they're in. */
const HOLD = 8

function shopperAt(start: number) {
  const walk = new Walk({ x: SHOP.x, z: 2.0 }, [{ x: SHOP.x, z: SHOP.stop }, { x: SHOP.x, z: -1.0 }], SPEED, start, false)
  const go = walk.arrivals[0]
  return { walk, go, travel: (SHOP.stop - (SHOP.wall - 0.1)) / SPEED }
}

export function automaticDoor(rand = Math.random): Story {
  const plans = [shopperAt(1 + rand())]
  plans.push(shopperAt(plans[0].go + plans[0].travel + CLOSE_WITHIN + 3 + rand() * 2))
  // A shopper walks on only once the door is open: until then they wait at it, which also holds back the one after.
  const people = plans.map((p) => ({ ...p, shift: 0, delay: 0, walking: false }))
  const local = (i: number, t: number) => { const b = people[i], l = t - b.shift; return l > b.go ? Math.max(b.go, l - b.delay) : l }
  const through = (i: number) => people[i].shift + people[i].go + people[i].delay + people[i].travel
  const held = (i: number): Walk => {
    const w = people[i].walk
    return { at: (t: number) => w.at(local(i, t)), points: () => w.points(), get start() { return w.start + people[i].shift }, get arrivals() { return w.arrivals.map((a) => a + people[i].shift) } } as unknown as Walk
  }
  const cast: Character[] = people.map((_, i) => ({ name: `shopper ${i + 1}`, kind: 'visitor', height: 1.7 * S, walk: held(i) }))

  let out = 0, now = 0, early = false, wasOpen = false, hit = -1, late = -1, gaveUp = false, everMoved = false
  const closed = [false, false]
  const startOf = (i: number) => people[i].walk.start + people[i].shift
  /** When the door must stay shut: until the first shopper comes, and between them. */
  const shut = (t: number) => t < startOf(0) || (t > through(0) + CLOSE_WITHIN && t < startOf(1))
  const end = () => through(1) + CLOSE_WITHIN
  return {
    title: 'Automatic door',
    brief: 'Slide the shop door open for each shopper, before they reach it. Shut it after.',
    goals: ['Shut until someone comes', 'Open in time for each shopper', `Shut within ${CLOSE_WITHIN} s after each`],
    cast,
    stand: { kind: 'post', height: 1.0 },
    opening: () => out,
    step(f: Frame) {
      now = f.t
      out = f.actuators?.[0] ?? 0
      const open = out >= OPEN, down = out <= SHUT
      if (!down) everMoved = true
      if (!down && wasOpen === false && shut(f.t)) early = true // opening for nobody (staying open too long is the third goal)
      wasOpen = !down
      people.forEach((b, i) => {
        if (i > 0) b.shift = people[i - 1].shift + people[i - 1].delay
        const l = f.t - b.shift
        if (!b.walking && l >= b.go) {
          b.delay = l - b.go // waiting at the door
          if (open) b.walking = true
          else if (b.delay > LATE && late < 0) late = i
          if (b.delay > GIVE_UP) gaveUp = true
        }
        if (hit < 0 && b.walking && !open && f.t <= through(i)) hit = i // it closed on them
        if (down && f.t > through(i) && f.t <= through(i) + CLOSE_WITHIN) closed[i] = true
      })
    },
    status: () => [
      early ? false : now >= startOf(1) ? true : null,
      hit >= 0 || late >= 0 ? false : now > through(1) ? true : null,
      people.some((_, i) => now > through(i) + CLOSE_WITHIN && !closed[i]) ? false : closed.every(Boolean) ? true : null,
    ],
    done: () => gaveUp || now > end(),
    caption(t) {
      const c = t < through(0) + CLOSE_WITHIN ? 0 : 1, b = people[c]
      if (gaveUp) return `Shopper ${c + 1} gave up and went to another shop.`
      if (hit === c && b.walking) return `Ouch! The door closed on shopper ${c + 1}.`
      if (t > through(c)) return c ? 'Both shoppers are in. Warm and cozy!' : 'Shopper 1 is in.'
      if (b.walking) return `Shopper ${c + 1} walks in.`
      if (t - b.shift >= b.go) return `Shopper ${c + 1} waits at the glass door…`
      if (t >= startOf(c)) return 'Someone walks up to the shop.'
      return 'A cold morning. The shop keeps its door shut.'
    },
    notes(has: Has) {
      const notes: string[] = []
      if (!has.actuator) notes.push('Add a Linear Actuator (Motion): it slides the door.')
      if (!has.motion) notes.push(ADD.motion)
      if (!gaveUp && now <= end()) return notes
      if (early) notes.push('The door opened with nobody coming: the heat got out.')
      if (late >= 0) notes.push(!everMoved ? 'The door never moved: does the Motion Sensor face the street?' : `Shopper ${late + 1} had to wait. The door takes over a second to open: start as soon as you see them.`)
      if (hit >= 0) notes.push(`The door closed on shopper ${hit + 1}. Keep it open about ${HOLD} s after you see someone.`)
      if (closed.some((c) => !c) && hit < 0 && !gaveUp) notes.push('The door stayed open after a shopper went in.')
      return notes
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['actuator'], ['motion']] as [string, number?][]))
      return {
        build: 'A Linear Actuator (the door) and a Motion Sensor facing the street.',
        blocks: ids && (([door, pir]) => [B.forever(B.untilMotion(pir), B.slide(door, 'out'), B.wait(HOLD), B.slide(door, 'in'))])(ids),
        parts: [...BASE_PARTS, onPlate('actuator', 25, 30), onPlate('motion', 10, 35, 0)],
      }
    },
    pressing: () => false,
  }
}

import { ADD, STORY_SCALE as S, Walk, servoMoved, servosBack, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Drawbridge: the build works a bridge over a river, beside it. Two sailboats come down the river one after the other; their
// masts are too tall for the bridge. A Motion Sensor facing up the river sees each one coming; a Servo Motor's arm must
// lift the bridge before the boat gets there, keep it up while it sails under, and put it back down after (cars use it).

/** The river (x, m), where a boat waits if the bridge is down (its middle's z, m), and the bridge (z, m). */
export const RIVER = { x0: 0.33, x1: 0.85, x: 0.59, stop: 0.3, bridge: -0.27 }
/** How long a boat waits for the bridge (s) before it sails on, and how soon the bridge must come down after it (s). */
export const WAIT = 2, CLOSE_WITHIN = 4
const BASE_T = 1.5, SPEED = 0.5, HALF_BOAT = 3.6 * S / 2
/** How long to keep the bridge up once the Motion Sensor sees a boat (s): it sees one about 2 s after it appears. */
const HOLD = 7

function boatAt(start: number) {
  const walk = new Walk({ x: RIVER.x, z: 2.0 }, [{ x: RIVER.x, z: RIVER.stop, wait: WAIT }, { x: RIVER.x, z: -1.6 }], SPEED, start, false)
  const go = walk.arrivals[0] + WAIT
  return { walk, go, travel: (RIVER.stop - (RIVER.bridge - HALF_BOAT)) / SPEED }
}
/** A boat waits this long past its time (s) for the bridge before it counts as late; this long, and it gives up. */
const LATE = 2, GIVE_UP = 12

export function drawbridge(rand = Math.random): Story {
  const plans = [boatAt(2 + rand())] // after BASE_T: the bridge is read down first
  plans.push(boatAt(plans[0].go + plans[0].travel + CLOSE_WITHIN + 3 + rand() * 2))
  // A boat sails on only once the bridge is up: until then it waits at the bridge. Each boat's wait (s) also holds back the
  // boats after it. shift: how much later than planned a boat shows up; delay: how long it waited at the bridge.
  const boats = plans.map((p) => ({ ...p, shift: 0, delay: 0, sailing: false }))
  const local = (i: number, t: number) => { const b = boats[i], l = t - b.shift; return l > b.go ? Math.max(b.go, l - b.delay) : l }
  const through = (i: number) => boats[i].shift + boats[i].go + boats[i].delay + boats[i].travel
  const held = (i: number): Walk => {
    const w = boats[i].walk
    return { at: (t: number) => w.at(local(i, t)), points: () => w.points(), get start() { return w.start + boats[i].shift }, get arrivals() { return w.arrivals.map((a) => a + boats[i].shift) } } as unknown as Walk
  }
  const cast: Character[] = boats.map((_, i) => ({ name: `boat ${i + 1}`, kind: 'boat', height: 2.6 * S, walk: held(i) }))

  let turned: number[] = [], now = 0, base: number[] | null = null, early = false, wasOpen = false, hit = -1, late = -1, gaveUp = false
  const closed = [false, false]
  let everMoved = false
  const startOf = (i: number) => boats[i].walk.start + boats[i].shift
  /** When the bridge mustn't go up (cars are crossing): until the first boat shows up, and between the boats. */
  const shut = (t: number) => (t >= BASE_T && t < startOf(0)) || (t > through(0) + CLOSE_WITHIN && t < startOf(1))
  const end = () => through(1) + CLOSE_WITHIN
  return {
    title: 'Drawbridge',
    brief: 'Lift the bridge for each sailboat, then put it down again for the cars.',
    goals: ['Down until a boat comes', 'Up in time for each boat', `Down within ${CLOSE_WITHIN} s after each boat`],
    cast,
    stand: { kind: 'post', height: 1.0 },
    opening: () => (base ? Math.min(1, Math.max(0, ...turned.map((a, i) => Math.abs(a - (base![i] ?? a)))) / 90) : 0),
    step(f: Frame) {
      now = f.t
      const angles = f.servos ?? []
      turned = angles
      if (!base && f.t >= BASE_T) base = angles.slice()
      const open = servoMoved(angles, base), down = servosBack(angles, base)
      if (open) everMoved = true
      if (open && !wasOpen && shut(f.t)) early = true // lifting for no boat (staying up too long is the third goal)
      wasOpen = open
      boats.forEach((b, i) => {
        if (i > 0) b.shift = boats[i - 1].shift + boats[i - 1].delay
        const l = f.t - b.shift
        if (!b.sailing && l >= b.go) {
          b.delay = l - b.go // waiting at the bridge
          if (open) b.sailing = true
          else if (b.delay > LATE && late < 0) late = i
          if (b.delay > GIVE_UP) gaveUp = true
        }
        if (hit < 0 && b.sailing && !open && f.t <= through(i)) hit = i // it came down on the mast
        if (down && f.t > through(i) && f.t <= through(i) + CLOSE_WITHIN) closed[i] = true
      })
    },
    status: () => [
      early ? false : now >= startOf(1) ? true : null,
      hit >= 0 || late >= 0 ? false : now > through(1) ? true : null,
      boats.some((_, i) => now > through(i) + CLOSE_WITHIN && !closed[i]) ? false : closed.every(Boolean) ? true : null,
    ],
    done: () => gaveUp || now > end(),
    caption(t) {
      const c = t < through(0) + CLOSE_WITHIN ? 0 : 1, b = boats[c]
      if (gaveUp) return `Boat ${c + 1} waited and waited, then turned back. The bridge never lifted.`
      if (hit === c && b.sailing) return `Crack! The bridge came down on boat ${c + 1}’s mast.`
      if (t > through(c)) return c ? 'Both boats are through, and the cars can cross!' : 'Boat 1 is through.'
      if (b.sailing) return `Boat ${c + 1} sails under the bridge.`
      if (t - b.shift >= b.go) return `Boat ${c + 1} is waiting for the bridge to lift…`
      if (t >= startOf(c)) return 'A sailboat is coming down the river.'
      return 'Cars cross the bridge.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.servo) out.push(ADD.servo)
      if (!has.motion) out.push(ADD.motion)
      if (!gaveUp && now <= end()) return out
      if (early) out.push('The bridge went up with no boat coming: the cars were stuck.')
      if (late >= 0) out.push(!everMoved ? 'No servo turned: does the Motion Sensor face up the river (toward the boats)?' : `Boat ${late + 1} had to wait: lift the bridge as soon as you see a boat.`)
      if (hit >= 0) out.push(`The bridge came down on boat ${hit + 1}. Keep it up about ${HOLD} s after you see a boat.`)
      if (closed.some((c) => !c) && hit < 0 && !gaveUp) out.push('The bridge stayed up after a boat went through.')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['servo'], ['motion']] as [string, number?][]))
      return { build: 'Servo Motor on its side (T) with a 1×12 Bar arm, and a Motion Sensor facing up the river.', blocks: ids && (([bridge, pir]) => [B.servo(bridge, 90), B.forever(B.untilMotion(pir), B.servo(bridge, 0), B.wait(HOLD), B.servo(bridge, 90))])(ids), parts: [...BASE_PARTS, { type: 'servo', box: [26, 2, 20, 4, 5, 5], up: 'x+' }, { type: 'bar1x12', box: [30, 2, 20, 2, 5, 60], up: 'x+' }, onPlate('motion', 10, 35, 0)] }
    },
    pressing: () => false,
  }
}

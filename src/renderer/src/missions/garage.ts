import { ADD, STORY_SCALE as S, Walk, servoMoved, servosBack, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Parking garage: the build is the barrier at the garage's entrance, beside the lane. Two cars drive up one after the other;
// each driver presses the ticket button (the build's Push Button). A Servo Motor's arm must lift within 2 s, stay up while
// the car drives under it, and come back down after, before the next car (and never lift with no car there).

/** The lane (x, m), where a car waits at the ticket button (its middle's z, m: the driver beside the build), the barrier just
 * in front of it (z, m), and the garage's front wall (z, m). */
export const GARAGE = { lane: { x0: 0.33, x1: 0.85 }, x: 0.59, stop: 0.3, barrier: -0.27, wall: -0.75 }
/** How soon the barrier must be up after the ticket (s): then the car drives on. And how soon it must close after (s). */
export const LIFT_WITHIN = 2, CLOSE_WITHIN = 3
/** The barrier's angles are read from here (s): by then the program has put it down. */
const BASE_T = 1.5
const SPEED = 0.5, PRESS_FOR = 0.6, HALF_CAR = 4.2 * S / 2
/** A car is in once its back is this far in, inside the garage's entrance: the barrier must stay up until then. */
const MAT_BACK = -0.92

function carAt(start: number) {
  const walk = new Walk({ x: GARAGE.x, z: 2.0 }, [{ x: GARAGE.x, z: GARAGE.stop, wait: 0.6 + LIFT_WITHIN }, { x: GARAGE.x, z: -1.6 }], SPEED, start, false)
  const press = walk.arrivals[0] + 0.6, go = press + LIFT_WITHIN
  return { walk, press, go, through: go + (GARAGE.stop - (MAT_BACK - HALF_CAR)) / SPEED }
}

export function parkingGarage(rand = Math.random): Story {
  const first = carAt(0.5 + rand())
  const second = carAt(first.through + CLOSE_WITHIN + 2 + rand() * 2 - (first.press - first.walk.start))
  const cars = [first, second]
  const cast: Character[] = cars.map((c, i) => ({ name: `car ${i + 1}`, kind: 'car', height: 1.5 * S, walk: c.walk }))

  let turned: number[] = [], now = 0, base: number[] | null = null, early = false, hit = -1, closed = [false, false], everMoved = false
  /** Times the barrier must stay down: from the start until the first ticket, and between the cars. */
  const shut = (t: number) => (t >= BASE_T && t < first.press) || (t > first.through + CLOSE_WITHIN && t < second.press)
  return {
    title: 'Parking garage',
    brief: 'Lift the barrier when a driver presses the ticket button. Down again after each car.',
    goals: ['Down until a ticket', 'Up in time for each car', `Down within ${CLOSE_WITHIN} s after each car`],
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
      if (open && shut(f.t)) early = true
      cars.forEach((c, i) => {
        if (hit < 0 && !open && f.t >= c.go && f.t <= c.through) hit = i
        if (down && f.t > c.through && f.t <= c.through + CLOSE_WITHIN) closed[i] = true
      })
    },
    status: () => [
      early ? false : now >= second.press ? true : null,
      hit >= 0 ? false : now > second.through ? true : null,
      cars.some((c, i) => now > c.through + CLOSE_WITHIN && !closed[i]) ? false : closed.every(Boolean) ? true : null,
    ],
    done: () => now > second.through + CLOSE_WITHIN,
    caption(t) {
      const c = t < first.through + CLOSE_WITHIN ? 0 : 1, car = cars[c]
      if (hit === c && t >= car.go) return `Crunch! Car ${c + 1} drove into the barrier.`
      if (t > car.through) return c ? 'Both cars parked!' : 'Car 1 is in.'
      if (t >= car.go) return `The barrier is up: car ${c + 1} drives in.`
      if (t >= car.press) return `The driver of car ${c + 1} presses the ticket button…`
      if (t >= car.walk.start) return `Car ${c + 1} drives up to the barrier.`
      return 'Here comes a car.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.servo) out.push(ADD.servo)
      if (!has.button) out.push(ADD.button)
      if (now <= second.through + CLOSE_WITHIN) return out
      if (early) out.push('The barrier was up with no car waiting.')
      if (hit >= 0) {
        out.push(!everMoved ? 'They pressed the button, but no servo turned.'
          : `Car ${hit + 1} hit the barrier. Keep it up about ${Math.ceil(first.through - first.press)} s.`)
      }
      if (closed.some((c) => !c) && hit < 0) out.push(`The barrier stayed up after a car went in.`)
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['servo'], ['button']] as [string, number?][]))
      return { build: 'Servo Motor on its side (T) with a 1×12 Bar arm, and a Push Button.', blocks: ids && (([barrier, ticket]) => [B.servo(barrier, 90), B.forever(B.untilPressed(ticket), B.servo(barrier, 0), B.wait(7), B.servo(barrier, 90))])(ids), parts: [...BASE_PARTS, { type: 'servo', box: [26, 2, 20, 4, 5, 5], up: 'x+' }, { type: 'bar1x12', box: [30, 2, 20, 2, 5, 60], up: 'x+' }, onPlate('button', 10, 35)] }
    },
    pressing: (t) => cars.some((c) => t >= c.press && t <= c.press + PRESS_FOR),
  }
}

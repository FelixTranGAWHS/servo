import { ADD, STORY_SCALE as S, Walk, servoMoved, servosBack, type Character, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

// Parking garage: the build is the barrier at the garage's entrance, beside the lane. Two cars drive up one after the other;
// each driver presses the ticket button (the build's Push Button). A Servo Motor's arm must lift within 2 s, stay up while
// the car drives under it, and come back down after, before the next car (and never lift with no car there).

/** The lane (x, m), where a car waits at the ticket button (its middle's z, m), and the garage's front wall (z, m). */
export const GARAGE = { lane: { x0: 0.56, x1: 1.08 }, x: 0.82, stop: 1.1, wall: -0.75 }
/** How soon the barrier must be up after the ticket (s): then the car drives on. And how soon it must close after (s). */
export const LIFT_WITHIN = 2, CLOSE_WITHIN = 3
/** The barrier's angles are read from here (s): by then the program has put it down. */
const BASE_T = 1.5
const SPEED = 0.5, PRESS_FOR = 0.6, HALF_CAR = 4.2 * S / 2
/** Where the build's mat ends (z, m): a car is past the barrier once its back is beyond this. */
const MAT_BACK = -0.12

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

  let now = 0, base: number[] | null = null, early = false, hit = -1, closed = [false, false], everMoved = false
  /** Times the barrier must stay down: from the start until the first ticket, and between the cars. */
  const shut = (t: number) => (t >= BASE_T && t < first.press) || (t > first.through + CLOSE_WITHIN && t < second.press)
  return {
    title: 'Parking garage',
    brief: 'You’re building the barrier at a garage’s entrance. When a driver presses the ticket button (your Push Button), lift the barrier (a Servo Motor with an arm) within 2 s; keep it up while the car drives under, then put it back down for the next car. The Parking gate starter is a good place to begin. Build on the blue mat.',
    goals: ['Barrier stays down until a driver takes a ticket', 'Barrier is up in time for each car', `Barrier back down within ${CLOSE_WITHIN} s of each car`],
    cast,
    step(f: Frame) {
      now = f.t
      const angles = f.servos ?? []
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
      if (t > car.through) return c ? 'Both cars are parked. Thanks for driving safely!' : 'Car 1 is in. The barrier should come back down.'
      if (t >= car.go) return `The barrier is up: car ${c + 1} drives in.`
      if (t >= car.press) return `The driver of car ${c + 1} presses the ticket button…`
      if (t >= car.walk.start) return `Car ${c + 1} drives up to the barrier.`
      return 'The garage is open. Here comes a car.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.servo) out.push(ADD.servo)
      if (!has.button) out.push('Add a Push Button (Electronics): it’s the ticket button drivers press.')
      if (now <= second.through + CLOSE_WITHIN) return out
      if (early) out.push('Your barrier was up when no car was waiting: anyone could drive in for free. Lift it only after the ticket button is pressed.')
      if (hit >= 0) {
        out.push(!everMoved ? 'The driver pressed your button, but no Servo Motor turned: wait for the press, then set its angle (servo.angle = 0), and make sure its arm turns at least 45°.'
          : `Your barrier wasn’t up for car ${hit + 1} the whole way through: lift it within ${LIFT_WITHIN} s of the press, and keep it up about ${Math.ceil(first.through - first.press)} s (a car takes a while to pass).`)
      }
      if (closed.some((c) => !c) && hit < 0) out.push(`Your barrier stayed up after a car went in: put it back down (to the angle it started at) within ${CLOSE_WITHIN} s of the car passing.`)
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Stand a Servo Motor on its side at the plate’s right edge (T stands it up), with a 1×12 Bar on its horn as the barrier arm, and add a Push Button for the ticket.'),
      python: `from gpiozero import AngularServo, Button\nfrom time import sleep\n\nbarrier = AngularServo(${pin('servo')}, min_angle=0, max_angle=180)  # 90 = down, 0 = up\nticket = Button(${pin('button')})\n\nbarrier.angle = 90\nwhile True:\n    ticket.wait_for_press()\n    barrier.angle = 0\n    sleep(7)  # a car takes about 6 s to drive under\n    barrier.angle = 90\n`,
      parts: [...BASE_PARTS, { type: 'servo', box: [26, 2, 20, 4, 5, 5], up: 'x+' }, { type: 'bar1x12', box: [30, 2, 20, 2, 5, 60], up: 'x+' }, onPlate('button', 10, 35)],
    }),
    pressing: (t) => cars.some((c) => t >= c.press && t <= c.press + PRESS_FOR),
  }
}

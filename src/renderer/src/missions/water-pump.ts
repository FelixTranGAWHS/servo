import { ADD, type Frame, type Has, type Story, BASE_PARTS, type PartOf, B, needs } from './story.ts'

// Water pump: the greenhouse's hand pump broke. A Gear Motor turning a Cam presses a Spring (the pump's handle) once a turn;
// each press lifts a cup of water into the tank. Fill it in time, then stop before it overflows.

/** Presses needed, the most before it overflows, the time limit (s), and when the story ends anyway (s). */
export const PUMP = { full: 30, overflow: 36, within: 15, end: 20 }
/** How far in (0–1) the Spring must go to count a press, and how far back out before the next one counts. */
const PRESSED = 0.5, RELEASED = 0.2

export function waterPump(): Story {
  let now = 0, pumps = 0, armed = true, fullAt: number | null = null, lastPress = 0, pressedNow = false
  const end = () => now > PUMP.end || (fullAt !== null && now - lastPress > 3)

  return {
    title: 'Water pump',
    brief: `The greenhouse pump broke. Pump the tank full (${PUMP.full} presses of a Spring) in ${PUMP.within} s, then stop.`,
    goals: [`${PUMP.full} pumps`, `Within ${PUMP.within} s`, `No more than ${PUMP.overflow}: don't overflow`],
    cast: [],
    step(f: Frame) {
      now = f.t
      const In = Math.max(0, ...(f.springs ?? []))
      pressedNow = In > PRESSED
      if (armed && In > PRESSED) { armed = false; pumps++; lastPress = f.t; if (pumps === PUMP.full) fullAt = f.t }
      if (!armed && In < RELEASED) armed = true
    },
    status: () => [
      pumps >= PUMP.full ? true : end() ? false : null,
      fullAt !== null ? fullAt <= PUMP.within : now > PUMP.within ? false : null,
      pumps > PUMP.overflow ? false : end() ? pumps >= PUMP.full : null,
    ],
    done: end,
    caption() {
      if (pumps > PUMP.overflow) return 'Water spills over the top of the tank!'
      if (fullAt !== null) return `The tank is full (${pumps} pumps). Stop pumping!`
      return pumps ? `Pumping… the tank is ${Math.round((pumps / PUMP.full) * 100)}% full.` : 'The tank is empty. Start pumping!'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.spring) out.push(ADD.spring)
      if (!has.cam) out.push(ADD.cam)
      if (!has.motor) out.push(ADD.motor)
      if (!end()) return out
      if (!pumps) out.push(pressedNow ? 'The Spring stayed pressed in: the Cam’s round side must let it come back up.' : 'The Spring was never pressed. Put its top right under the Cam’s edge, and run the motor.')
      else if (fullAt === null || fullAt > PUMP.within) out.push(`${fullAt === null ? `Only ${pumps} pumps` : `Full at ${fullAt.toFixed(1)} s`}: too slow. Run the motor faster.`)
      if (pumps > PUMP.overflow) out.push(`${pumps} pumps: the tank overflowed. Time how long ${PUMP.full} take, then stop the motor.`)
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['motor'])
      const motor = { type: 'motor', box: [0, 8, 15, 5, 4, 10] as [number, number, number, number, number, number] }
      return {
        build: 'A Gear Motor on a 1×2 brick, a Cam on its shaft, and a Spring on a plate right under the Cam’s edge.',
        blocks: ids && (([m]) => [B.motor(m, 'forward'), B.wait(10.5), B.stop(m)])(ids),
        parts: [
          ...BASE_PARTS, { type: 'driver', box: [20, 2, 15, 10, 4, 10] },
          { type: 'brick1x2', box: [0, 2, 15, 5, 6, 10] }, motor, { ...motor, type: 'cam', side: 1 },
          { type: 'plate2x4', box: [5, 2, 10, 10, 2, 20] }, { type: 'spring', box: [5, 4, 17.5, 5, 4, 5] },
        ],
      }
    },
    pressing: () => false,
  }
}

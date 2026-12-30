import { ADD, type Frame, type Has, type Story, type PartOf, B, needs } from './story.ts'

// Mars rover: drive out to a rock, grab a sample with a Claw, and bring it back to the sample tray. It's early morning on
// Mars: the sun is low in the east (+x), so a Solar Panel lying flat catches only a third of it. Stand it up facing the sun.

/** Where the rock starts and the tray (m, on the floor), the sun's direction, how much of it a panel must catch, and how long (s). */
export const MARS = { rock: { x: 0.12, z: -0.22 }, tray: { x: 0.12, z: -0.07, size: 0.12 }, sun: { x: 1, y: 0.35, z: 0 }, catch: 0.8, end: 20 }
const STILL = 0.02

export function marsRover(): Story {
  let now = 0, lastT = 0, last: { x: number; z: number } | null = null, held = false, back = false, stillFor = 0, sunSum = 0, sunT = 0
  const inTray = (c: { x: number; z: number }) => Math.abs(c.x - MARS.tray.x) < MARS.tray.size / 2 && Math.abs(c.z - MARS.tray.z) < MARS.tray.size / 2
  const sunny = () => sunT > 0 && sunSum / sunT >= MARS.catch
  const done = () => now >= MARS.end || back

  return {
    title: 'Mars rover',
    brief: 'Drive to the rock, grab a sample with a Claw and bring it back to the green tray. Keep the Solar Panel in the sun.',
    goals: ['Grab the rock sample', 'Back to the tray', 'Solar Panel facing the sun'],
    cast: [],
    crates: [{ ...MARS.rock, color: 'rock' }],
    pad: MARS.tray,
    sun: MARS.sun,
    light: () => ({ ambient: 1, hour: 8, lamps: [] }),
    step(f: Frame) {
      const dt = f.t - lastT
      now = lastT = f.t
      sunSum += (f.solar ?? 0) * dt
      sunT += dt
      const c = f.crates?.[0]
      if (!c) return
      if (c.held) held = true
      const speed = last && dt > 0 ? Math.hypot(c.x - last.x, c.z - last.z) / dt : 1
      stillFor = held && inTray(c) && speed < STILL ? stillFor + dt : 0
      if (stillFor > 0.5) back = true
      last = c
    },
    status: () => [
      held ? true : done() ? false : null,
      back ? true : done() ? false : null,
      done() ? sunny() : null,
    ],
    done,
    caption() {
      if (back) return 'Sample in the tray. Well driven!'
      return held ? 'Got a sample. Back to the tray.' : 'Morning on Mars. The rock is ahead.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.motor) out.push(ADD.motor)
      if (!has.claw) out.push(ADD.claw)
      if (!has.solar) out.push(ADD.solar)
      if (!done()) return out
      if (!held) out.push('The claw never caught the rock. Drive until the rock is between its jaws, then close it.')
      else if (!back) out.push('The sample never rested in the green tray. Drive back about as far as you drove out.')
      if (has.solar && !sunny()) out.push('The sun is low in the east. A panel lying flat catches a third of it: stand it up facing the sun (T stands a part up).')
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ['motor'], ['claw'])
      return {
        build: 'A drive base with a Claw on its front, jaws out. A Solar Panel stands up on its side, facing the sun in the east.',
        blocks: ids && (([, claw]) => [
          B.claw(claw, 'open'), B.motor('all', 'forward', 50), B.wait(1), B.stop('all'),
          B.claw(claw, 'close'), B.wait(0.5), B.motor('all', 'backward', 50), B.wait(1.2), B.stop('all'),
        ])(ids),
        parts: [
          { type: 'plate6x8', box: [0, 0, 0, 30, 2, 40] },
          { type: 'motor', box: [0, 2, 15, 5, 4, 10] }, { type: 'motor', box: [25, 2, 15, 5, 4, 10] },
          { type: 'wheel', box: [0, 2, 15, 5, 4, 10], side: -1 }, { type: 'wheel', box: [25, 2, 15, 5, 4, 10], side: 1 },
          { type: 'claw', box: [10, 2, 0, 10, 4, 5], rot: 2 },
          { type: 'pi', box: [5, 2, 5, 15, 4, 10] }, { type: 'driver', box: [20, 2, 5, 10, 4, 10] },
          { type: 'battery', box: [10, 2, 25, 10, 4, 10] }, { type: 'caster', box: [12, 2, 35, 5, 2, 5] },
          { type: 'solar', box: [22, 2, 25, 2, 10, 10], up: 'x+' },
        ],
      }
    },
    pressing: () => false,
  }
}

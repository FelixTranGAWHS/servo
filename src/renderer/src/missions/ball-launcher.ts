import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs, type HoloPart } from './story.ts'

// Ball launcher: a robot soccer penalty. A ball sits on the spot in front of the build; when the referee whistles (the story
// presses the build's Push Button), a Solenoid must kick it within a second, hard and straight enough to roll into the goal.
// Not before the whistle, and the solenoid's coil must be off again within a second: left on, a real one gets hot.

/** The ball's spot (m), and the goal line ahead of it: across from x0 to x1, at z. */
export const PITCH = { ball: { x: 0.1, z: 0.348 }, goal: { x0: -0.12, x1: 0.32, z: 0.8 } }
/** How soon after the whistle the kick must come (s), and how long the coil may stay on (s). */
export const KICK_WITHIN = 1, COIL_FOR = 1
const WHISTLE_FOR = 0.4, MOVED = 0.005

export function ballLauncher(rand = Math.random): Story {
  const whistle = 2 + rand() * 2
  let now = 0, kicked: number | null = null, early = false, scored = false, stopped = false, stillSince = 0, onSince: number | null = null, hot = false
  let last = PITCH.ball, where = PITCH.ball
  const end = () => (kicked !== null && (scored || stopped) && onSince === null) || now > whistle + 8

  return {
    title: 'Ball launcher',
    brief: 'A penalty kick: when the referee whistles, kick the ball into the goal.',
    goals: [`Kick within ${KICK_WITHIN} s of the whistle`, 'Into the goal', `Coil off within ${COIL_FOR} s`],
    cast: [],
    crates: [{ ...PITCH.ball, color: 'ball' }],
    step(f: Frame) {
      now = f.t
      const ball = f.crates?.[0]
      const out = f.solenoids?.[0] ?? 0
      onSince = out > 0.5 ? onSince ?? f.t : null
      if (onSince !== null && f.t - onSince > COIL_FOR) hot = true
      if (!ball) return
      where = ball
      if (kicked === null && Math.hypot(ball.x - PITCH.ball.x, ball.z - PITCH.ball.z) > MOVED) { kicked = f.t; if (f.t < whistle) early = true }
      if (kicked !== null && ball.z >= PITCH.goal.z && ball.x > PITCH.goal.x0 && ball.x < PITCH.goal.x1) scored = true
      if (kicked !== null && ball.z >= PITCH.goal.z) stopped = true // past the line: in or wide, it's decided
      if (Math.hypot(ball.x - last.x, ball.z - last.z) > 0.0002) stillSince = f.t
      if (kicked !== null && f.t - stillSince > 1) stopped = true // still for a second: it's stopped
      last = ball
    },
    status: () => [
      early ? false : kicked !== null && kicked <= whistle + KICK_WITHIN ? true : now > whistle + KICK_WITHIN ? false : null,
      scored ? true : end() ? false : null,
      hot ? false : end() ? true : null,
    ],
    done: end,
    caption(t) {
      if (scored) return 'GOAL! The crowd goes wild.'
      if (early) return 'The ball moved before the whistle: a false start!'
      if (kicked !== null) return stopped ? 'The ball missed the goal.' : 'The ball rolls toward the goal…'
      if (t >= whistle) return 'The referee whistles: kick!'
      return 'The ball is on the spot. Wait for the whistle…'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.solenoid) out.push('Add a Solenoid (Motion), lying on its side (Stand up) so it pushes the ball.')
      if (!has.button) out.push(ADD.button)
      if (!end()) return out
      if (early) out.push('It kicked before the whistle. Wait for the button press.')
      else if (kicked === null) out.push('The ball never moved. Put the Solenoid’s plunger right behind the ball, then switch it on after the press.')
      else if (kicked > whistle + KICK_WITHIN) out.push(`The kick came ${(kicked - whistle).toFixed(1)} s after the whistle: too slow.`)
      if (kicked !== null && !scored) out.push(where.x <= PITCH.goal.x0 || where.x >= PITCH.goal.x1 ? 'The ball went wide. Aim the Solenoid straight at the goal.' : 'The ball stopped short of the goal.')
      if (hot) out.push(`The coil stayed on over ${COIL_FOR} s. Switch it off right after the kick.`)
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['solenoid'], ['button']] as [string, number?][]))
      const kicker: HoloPart = { type: 'solenoid', box: [10, 2, 36, 5, 5, 4], up: 'z+' }
      return {
        build: 'A Solenoid on its side right behind the ball (Stand up, then turn), and a Push Button.',
        blocks: ids && (([kick, ref]) => [B.untilPressed(ref), B.slide(kick, 'out'), B.wait(0.3), B.slide(kick, 'in')])(ids),
        parts: [...BASE_PARTS, kicker, onPlate('button', 25, 30)],
      }
    },
    pressing: (t) => t >= whistle && t <= whistle + WHISTLE_FOR,
  }
}

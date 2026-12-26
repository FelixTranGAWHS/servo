import { ADD, STORY_SCALE as S, Walk, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Stop the burglar: a model living room at night. The cat strolls in first and curls up on its rug, in front of the
// build; later a robber sneaks in through the door on the left and heads for the safe. Sound the alarm within 2 s of the
// robber coming in, and never for the cat. A Motion Sensor facing forward (as placed) sees the cat; turned to face the
// door it sees only the robber. The times change a little every run, so a program that just waits can't win.

/** The room (m, model size): left wall with the door, back wall with the safe, the cat's rug. It's open at the front and right. */
export const ROOM = { left: -0.42, right: 0.8, back: -0.3, front: 0.8, door: { z0: 0.06, z1: 0.3 }, safe: { x: -0.2, z: -0.22 }, rug: { x: 0.18, z: 0.48 } }
const IN_DOOR = { x: -0.45, z: 0.18 }
const OUTSIDE = { x: -0.72, z: 0.18 }
/** How soon after the robber comes in the alarm must sound (s). */
export const ALARM_WINDOW = 2

export function stopTheBurglar(rand = Math.random): Story {
  const robberAt = 9 + rand() * 4
  const cat: Character = { name: 'cat', kind: 'cat', height: 0.28 * S, walk: new Walk({ x: 0.9, z: 0.46 }, [{ x: 0.3, z: 0.48 }, ROOM.rug], 0.55 * S, 1 + rand() * 1.5) }
  const robber: Character = { name: 'robber', kind: 'robber', height: 1.75 * S, walk: new Walk(IN_DOOR, [{ x: -0.25, z: 0.1 }, { x: ROOM.safe.x, z: ROOM.safe.z + 0.13, wait: 600 }], 1 * S, robberAt) }
  let falseAlarm: 'cat' | 'nothing' | null = null
  let caught: number | null = null, fled = false, robberSeen = false, catSeenAt = -Infinity, now = 0

  return {
    title: 'Stop the burglar',
    brief: 'Buzz when the robber comes in. Not for the cat!',
    goals: [`Alarm within ${ALARM_WINDOW} s of the robber`, 'No alarm for the cat'],
    cast: [cat, robber],
    stand: { kind: 'table', height: 0.75 },
    step(f: Frame) {
      now = f.t
      if (f.sees.has('cat')) catSeenAt = f.t
      if (f.sees.has('robber')) robberSeen = true
      if (f.buzzer && f.t < robberAt && !falseAlarm) falseAlarm = f.t - catSeenAt < 2.5 ? 'cat' : 'nothing'
      if (f.buzzer && f.t >= robberAt && !fled) {
        fled = true
        if (f.t <= robberAt + ALARM_WINDOW) caught = f.t
        const p = robber.walk.at(f.t)!
        robber.walk = new Walk(p, [IN_DOOR, OUTSIDE], 2.6 * S, f.t, false) // the alarm scares him off
      }
    },
    status: () => [caught !== null ? true : now > robberAt + ALARM_WINDOW ? false : null, falseAlarm ? false : now >= robberAt ? true : null],
    done: () => caught !== null || now > robberAt + ALARM_WINDOW,
    caption(t) {
      if (caught !== null) return 'BEEP BEEP! The robber runs off empty-handed.'
      if (now > robberAt + ALARM_WINDOW) return fled ? 'Too late! The robber reached the safe.' : 'The robber got the safe. Nobody heard.'
      if (t >= robberAt) return 'A robber sneaks in through the door!'
      if (falseAlarm) return 'The alarm went off… and it’s only the cat. Everyone’s awake now.'
      const c = cat.walk.at(t)
      if (c) return c.speed > 0 ? 'The cat strolls in for a nap.' : 'The cat curls up on its rug. All quiet…'
      return 'Night time. The house is asleep.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.motion) out.push(ADD.motion)
      if (!has.buzzer) out.push(ADD.buzzer)
      if (falseAlarm === 'cat') out.push('The cat set your alarm off. Turn the sensor to face the door (R).')
      if (falseAlarm === 'nothing') out.push('It buzzed before anyone came in. Wait for movement first.')
      if (now > robberAt + ALARM_WINDOW && caught === null && has.motion && has.buzzer) {
        out.push(robberSeen ? `The sensor saw the robber, but no buzz within ${ALARM_WINDOW} s.`
          : 'The sensor never saw the robber. Point its dome at the door (R).')
      }
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['motion'], ['buzzer']] as [string, number?][]))
      return { build: 'Motion Sensor facing the door, and a Buzzer.', blocks: ids && (([pir, alarm]) => [B.untilMotion(pir), B.buzzer(alarm, 'on')])(ids), parts: [...BASE_PARTS, onPlate('motion', 5, 25, 3), onPlate('buzzer', 20, 25)] }
    },
    pressing: () => false,
  }
}

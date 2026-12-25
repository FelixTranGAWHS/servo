import { ADD, Walk, type Character, type Frame, type Has, type Story } from './story.ts'

// Stop the burglar: a living room at night. The cat strolls in first and curls up on its rug, in front of the build;
// later a robber sneaks in through the door on the left and heads for the safe. Sound the alarm within 2 s of the robber
// coming in, and never for the cat. A Motion Sensor facing forward (as placed) sees the cat; turned to face the door it
// sees only the robber. The times change a little every run, so a program that just waits can't win.

/** The room (m): left wall with the door, back wall with the safe, the cat's rug. The build sits near the middle. */
export const ROOM = { left: -2.7, right: 2.9, back: -1.7, front: 2.2, door: { z0: 0, z1: 0.9 }, safe: { x: -1.2, z: -1.4 }, rug: { x: 0, z: 1.45 } }
const IN_DOOR = { x: -2.75, z: 0.45 }
const OUTSIDE = { x: -3.7, z: 0.45 }
/** How soon after the robber comes in the alarm must sound (s). */
export const ALARM_WINDOW = 2

export function stopTheBurglar(rand = Math.random): Story {
  const robberAt = 9 + rand() * 4
  const cat: Character = { name: 'cat', kind: 'cat', height: 0.28, walk: new Walk({ x: 3.1, z: 1.3 }, [{ x: 0.6, z: 1.35 }, ROOM.rug], 0.55, 1 + rand() * 1.5) }
  const robber: Character = { name: 'robber', kind: 'robber', height: 1.75, walk: new Walk(IN_DOOR, [{ x: -1.6, z: 0.2 }, { x: ROOM.safe.x, z: ROOM.safe.z + 0.5, wait: 600 }], 1, robberAt) }
  let falseAlarm: 'cat' | 'nothing' | null = null
  let caught: number | null = null, fled = false, robberSeen = false, catSeenAt = -Infinity, now = 0

  return {
    title: 'Stop the burglar',
    brief: 'Build an alarm: when a robber sneaks in through the door, sound a Buzzer within 2 seconds. But the cat lives here too: don’t wake the house for the cat!',
    goals: [`Alarm within ${ALARM_WINDOW} s of the robber coming in`, 'No false alarm (the cat is allowed in)'],
    cast: [cat, robber],
    step(f: Frame) {
      now = f.t
      if (f.sees.has('cat')) catSeenAt = f.t
      if (f.sees.has('robber')) robberSeen = true
      if (f.buzzer && f.t < robberAt && !falseAlarm) falseAlarm = f.t - catSeenAt < 2.5 ? 'cat' : 'nothing'
      if (f.buzzer && f.t >= robberAt && !fled) {
        fled = true
        if (f.t <= robberAt + ALARM_WINDOW) caught = f.t
        const p = robber.walk.at(f.t)!
        robber.walk = new Walk(p, [IN_DOOR, OUTSIDE], 2.6, f.t, false) // the alarm scares him off
      }
    },
    status: () => [caught !== null ? true : now > robberAt + ALARM_WINDOW ? false : null, falseAlarm ? false : now >= robberAt ? true : null],
    done: () => caught !== null || now > robberAt + ALARM_WINDOW,
    caption(t) {
      if (caught !== null) return 'BEEP BEEP! The robber runs off empty-handed.'
      if (t > robberAt + ALARM_WINDOW) return fled ? 'The alarm sounded, but too late: the robber was already at the safe.' : 'The robber reached the safe, and nobody heard a thing.'
      if (t >= robberAt) return 'A robber sneaks in through the door!'
      if (falseAlarm) return 'The alarm went off… and it’s only the cat. Everyone’s awake now.'
      if (cat.walk.at(t)) return cat.walk.at(t)!.speed > 0 ? 'The cat strolls in for a nap.' : 'The cat curls up on its rug. All quiet…'
      return 'Night time. The house is asleep.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.motion) out.push(ADD.motion)
      if (!has.buzzer) out.push(ADD.buzzer)
      if (falseAlarm === 'cat') out.push('The cat set your alarm off. A motion sensor sees any warm body that moves, cats too. Turn it to face the door on the left, so the cat’s path is outside its view.')
      if (falseAlarm === 'nothing') out.push('Your alarm sounded before anyone came in. Turn the Buzzer on only when the Motion Sensor sees movement.')
      if (now > robberAt + ALARM_WINDOW && caught === null && has.motion && has.buzzer) {
        out.push(robberSeen ? `Your Motion Sensor saw the robber, but the Buzzer didn’t sound within ${ALARM_WINDOW} s: turn it on as soon as motion_detected is true.`
          : 'Your Motion Sensor never saw the robber. It looks the way its white dome faces: turn it toward the door on the left (R turns a part as you place it).')
      }
      return out
    },
    pressing: () => false,
  }
}

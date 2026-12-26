import { LIGHT, type Lamp } from '../physics/light.ts'
import { ADD, STORY_SCALE as S, Walk, bodyRadius, type Character, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Museum tripwire: a model museum hall with a famous gem at the back. A laser on the left wall shines a beam across the
// hall, over the build's mat. A guard does a last round (through the beam, with the lights on), then the museum closes and
// its lights go out. Later a thief sneaks in toward the gem, through the beam: sound the alarm within 1 s of the beam
// breaking. A Light Sensor in the beam reads bright; when someone steps in it, it reads only the room's light.

/** The hall (m, model size), the laser (its beam runs along +x at height beamY, at z = beamZ: the mat's middle, which stays put life-size) and the gem. */
export const MUSEUM = { left: -0.5, right: 0.85, back: -0.32, front: 0.85, laserX: -0.48, beamY: 0.033, beamZ: 0.18, gem: { x: -0.12, z: -0.2 } }
/** How soon after the beam breaks the alarm must sound (s). */
export const TRIP_WINDOW = 1
/** What a Light Sensor reads from the hall's lights while the museum is open, and from the laser's beam. */
export const ROOM_LIGHTS = 0.5, LASER_POWER = 0.8
export const LASER: Lamp = { x: MUSEUM.laserX, y: MUSEUM.beamY, z: MUSEUM.beamZ, power: LASER_POWER, beam: { x: 1, y: 0, z: 0 } }

export function museumTripwire(rand = Math.random): Story {
  const guardX = -0.25, thiefX = -0.08, outside = 0.9
  const guard: Character = { name: 'guard', kind: 'visitor', height: 1.8 * S, walk: new Walk({ x: guardX, z: outside }, [{ x: guardX, z: -0.15, wait: 1.5 }, { x: guardX, z: outside }], 1 * S, 1, false) }
  const closing = guard.walk.end + 1
  const thiefAt = closing + 2.5 + rand() * 3
  const thief: Character = { name: 'thief', kind: 'robber', height: 1.75 * S, walk: new Walk({ x: thiefX, z: outside }, [{ x: thiefX, z: MUSEUM.gem.z + 0.1, wait: 600 }], 0.9 * S, thiefAt) }
  const inBeam = (c: Character, t: number) => { const p = c.walk.at(t); return !!p && Math.abs(p.z - MUSEUM.beamZ) < bodyRadius(c.kind) }
  const ambient = (t: number) => LIGHT.night + (ROOM_LIGHTS - LIGHT.night) * Math.min(1, Math.max(0, closing + 1 - t)) // lights fade out over 1 s
  let broke: number | null = null, caught: number | null = null, fled = false, now = 0
  let falseAlarm: 'guard' | 'lights' | 'nothing' | null = null, everInBeam = false, guardLast = -Infinity

  return {
    title: 'Museum tripwire',
    brief: 'Buzz when the thief breaks the laser. Not for the guard or the lights going out!',
    goals: [`Alarm within ${TRIP_WINDOW} s of the thief`, 'No false alarm'],
    cast: [guard, thief],
    stand: { kind: 'plinth', height: 0.9 },
    step(f: Frame) {
      now = f.t
      if (f.beam) everInBeam = true
      if (inBeam(guard, f.t)) guardLast = f.t
      if (broke === null && inBeam(thief, f.t)) broke = f.t
      if (f.buzzer && broke === null && !falseAlarm) falseAlarm = f.t - guardLast < 1.5 ? 'guard' : f.t >= closing ? 'lights' : 'nothing'
      if (f.buzzer && f.t >= thiefAt && !fled) {
        fled = true
        broke ??= f.t // an alarm already on scares them off before they reach the beam
        if (broke !== null && f.t <= broke + TRIP_WINDOW) caught = f.t
        thief.walk = new Walk(thief.walk.at(f.t) ?? { x: thiefX, z: outside }, [{ x: thiefX, z: outside }], 2.6 * S, f.t, false) // the alarm scares them off
      }
    },
    status: () => [caught !== null ? true : broke !== null && now > broke + TRIP_WINDOW ? false : null, falseAlarm ? false : broke !== null ? true : null],
    done: () => caught !== null || (broke !== null && now > broke + TRIP_WINDOW),
    caption(t) {
      if (caught !== null) return 'WEEE-OOO! The thief drops everything and runs.'
      if (broke !== null && t > broke + TRIP_WINDOW) return fled ? 'Too late! The thief has the gem.' : 'The thief took the gem. Nobody heard.'
      if (falseAlarm === 'guard') return 'The alarm went off for the guard. Oops.'
      if (falseAlarm) return 'The alarm went off, and nobody is there. The whole street is awake.'
      if (t >= thiefAt) return 'A thief creeps in toward the gem…'
      if (t >= closing) return 'Closing time: the lights go out. The hall is dark and empty.'
      return guard.walk.at(t) ? 'The guard’s last round.' : 'Closing time soon.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.lightSensor) out.push(ADD.lightSensor)
      if (!has.buzzer) out.push(ADD.buzzer)
      const offBeam = 'Your sensor isn’t in the laser beam. Face it at the laser (R).'
      if (falseAlarm === 'guard') out.push('It buzzed for the guard. Wait for dark, not just dimmer.')
      if (falseAlarm === 'lights') out.push(everInBeam ? 'It buzzed when the lights went out. Wait for dark, not just dimmer.' : `It buzzed when the lights went out. ${offBeam}`)
      if (falseAlarm === 'nothing') out.push('It buzzed with nobody there.')
      if (broke !== null && now > broke + TRIP_WINDOW && caught === null && has.lightSensor && has.buzzer) {
        out.push(everInBeam ? `The thief broke the beam, but it didn’t sound within ${TRIP_WINDOW} s.` : offBeam)
      }
      return out
    },
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['lightSensor'], ['buzzer']] as [string, number?][]))
      return { build: 'Light Sensor on the red beam, facing the laser (R turns it), and a Buzzer.', blocks: ids && (([beam, alarm]) => [B.untilLight(beam, 'dark'), B.buzzer(alarm, 'on')])(ids), parts: [...BASE_PARTS, onPlate('lightSensor', 5, 20, 3), onPlate('buzzer', 20, 32)] }
    },
    pressing: () => false,
    light: (t) => ({ ambient: ambient(t), lamps: [LASER] }),
  }
}

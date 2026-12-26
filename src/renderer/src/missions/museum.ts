import { LIGHT, type Lamp } from '../physics/light.ts'
import { ADD, STORY_SCALE as S, Walk, bodyRadius, type Character, type Frame, type Has, type Story, BASE_PARTS, buildText, onPlate, type PinOf } from './story.ts'

// Museum tripwire: a model museum hall with a famous gem at the back. A laser on the left wall shines a beam across the
// hall, over the build's mat. A guard does a last round (through the beam, with the lights on), then the museum closes and
// its lights go out. Later a thief sneaks in toward the gem, through the beam: sound the alarm within 1 s of the beam
// breaking. A Light Sensor in the beam reads bright; when someone steps in it, it reads only the room's light.

/** The hall (m, model size), the laser (its beam runs along +x at height beamY, at z = beamZ) and the gem. */
export const MUSEUM = { left: -0.8, right: 0.95, back: -0.45, front: 0.95, laserX: -0.78, beamY: 0.033, beamZ: 0.2, gem: { x: -0.32, z: -0.3 } }
/** How soon after the beam breaks the alarm must sound (s). */
export const TRIP_WINDOW = 1
/** What a Light Sensor reads from the hall's lights while the museum is open, and from the laser's beam. */
export const ROOM_LIGHTS = 0.5, LASER_POWER = 0.8
export const LASER: Lamp = { x: MUSEUM.laserX, y: MUSEUM.beamY, z: MUSEUM.beamZ, power: LASER_POWER, beam: { x: 1, y: 0, z: 0 } }

export function museumTripwire(rand = Math.random): Story {
  const guardX = -0.45, thiefX = -0.3, outside = 1.05
  const guard: Character = { name: 'guard', kind: 'visitor', height: 1.8 * S, walk: new Walk({ x: guardX, z: outside }, [{ x: guardX, z: -0.25, wait: 1.5 }, { x: guardX, z: outside }], 1 * S, 1, false) }
  const closing = guard.walk.end + 1
  const thiefAt = closing + 2.5 + rand() * 3
  const thief: Character = { name: 'thief', kind: 'robber', height: 1.75 * S, walk: new Walk({ x: thiefX, z: outside }, [{ x: thiefX, z: MUSEUM.gem.z + 0.1, wait: 600 }], 0.9 * S, thiefAt) }
  const inBeam = (c: Character, t: number) => { const p = c.walk.at(t); return !!p && Math.abs(p.z - MUSEUM.beamZ) < bodyRadius(c.kind) }
  const ambient = (t: number) => LIGHT.night + (ROOM_LIGHTS - LIGHT.night) * Math.min(1, Math.max(0, closing + 1 - t)) // lights fade out over 1 s
  let broke: number | null = null, caught: number | null = null, fled = false, now = 0
  let falseAlarm: 'guard' | 'lights' | 'nothing' | null = null, everInBeam = false, guardLast = -Infinity

  return {
    title: 'Museum tripwire',
    brief: 'Guard the gem! A laser shines a red beam across the hall. Put a Light Sensor in the beam, and sound a Buzzer within 1 s of anyone breaking it after closing. But the guard walks through it before closing, and the lights go out at closing time: no false alarms! Build on the blue mat.',
    goals: [`Alarm within ${TRIP_WINDOW} s of the thief breaking the beam`, 'No false alarm (the guard, or the lights going out)'],
    cast: [guard, thief],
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
      if (broke !== null && t > broke + TRIP_WINDOW) return fled ? 'The alarm sounded, but too late: the thief already has the gem.' : 'The thief walks off with the gem, and nobody heard a thing.'
      if (falseAlarm === 'guard') return 'The alarm went off for the guard. Oops.'
      if (falseAlarm) return 'The alarm went off, and nobody is there. The whole street is awake.'
      if (t >= thiefAt) return 'A thief creeps in toward the gem…'
      if (t >= closing) return 'Closing time: the lights go out. The hall is dark and empty.'
      return guard.walk.at(t) ? 'The guard does a last round before closing.' : 'The museum is about to close.'
    },
    notes(has: Has) {
      const out: string[] = []
      if (!has.lightSensor) out.push(ADD.lightSensor)
      if (!has.buzzer) out.push(ADD.buzzer)
      const offBeam = 'Your Light Sensor isn’t in the laser beam: put its orange window right on the red beam, facing the laser on the left (R turns a part as you place it).'
      if (falseAlarm === 'guard') out.push('Your alarm went off for the guard, while the hall lights were on. With the lights on, the sensor still reads about 0.5 when the beam is blocked: switch at a darker level (light_detected switches at 0.1).')
      if (falseAlarm === 'lights') out.push(everInBeam ? 'Your alarm went off when the lights went out, with nobody there. In the beam the sensor still reads bright: switch at a darker level (light_detected switches at 0.1).' : `Your alarm went off when the lights went out. ${offBeam}`)
      if (falseAlarm === 'nothing') out.push('Your alarm sounded with nobody at the beam: sound it only when the Light Sensor sees dark.')
      if (broke !== null && now > broke + TRIP_WINDOW && caught === null && has.lightSensor && has.buzzer) {
        out.push(everInBeam ? `The thief broke the beam, but the Buzzer didn’t sound within ${TRIP_WINDOW} s: turn it on as soon as the Light Sensor sees dark.` : offBeam)
      }
      return out
    },
    solution: (pin: PinOf) => ({
      build: buildText('Put a Light Sensor on the red laser beam, its orange window facing left toward the laser (press R to turn it), and add a Buzzer.'),
      python: `from gpiozero import LightSensor, Buzzer\n\nbeam = LightSensor(${pin('lightSensor')})  # bright in the beam, dark when someone blocks it\nalarm = Buzzer(${pin('buzzer')})\n\nbeam.wait_for_dark()  # the guard only dims it to about 0.5; the thief, at night, makes it dark\nalarm.on()\n`,
      parts: [...BASE_PARTS, onPlate('lightSensor', 5, 22, 3), onPlate('buzzer', 20, 32)],
    }),
    pressing: () => false,
    light: (t) => ({ ambient: ambient(t), lamps: [LASER] }),
  }
}

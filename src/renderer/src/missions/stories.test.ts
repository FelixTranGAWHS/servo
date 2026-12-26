import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BUILD_AREA, STORY_SCALE, Walk, toLife, type Story } from './story.ts'
import { stopTheBurglar } from './burglar.ts'
import { smartDoorbell } from './doorbell.ts'
import { museumTripwire } from './museum.ts'
import { escapeRoom } from './escape-room.ts'
import { MOTION, inCone } from '../physics/motion.ts'

test('a walk: not there before it starts, walks its legs at its speed, waits, and is gone after unless it stays', () => {
  const w = new Walk({ x: 0, z: 0 }, [{ x: 2, z: 0, wait: 1 }, { x: 2, z: 1 }], 1, 5, false)
  assert.equal(w.at(4.9), null)
  assert.deepEqual(w.arrivals, [7, 9])
  const mid = w.at(6)!
  assert.ok(Math.abs(mid.x - 1) < 1e-9 && mid.speed === 1 && Math.abs(mid.heading - Math.PI / 2) < 1e-9) // walking +x
  assert.equal(w.at(7.5)!.speed, 0) // waiting at (2, 0)
  assert.equal(w.at(7.5)!.heading, mid.heading) // still facing the way it came
  assert.equal(w.at(9.1), null) // walked out
  assert.ok(new Walk({ x: 0, z: 0 }, [{ x: 1, z: 0 }], 1, 0).at(50)) // stays
})

/** Plays a story at 20 frames a second, with one Motion Sensor at the build looking along `facing`, and a program. It senses life-size, as the app does. */
function play(story: Story, facing: THREE.Vector3 | null, program: (motion: boolean, t: number) => { buzzer: boolean; light: boolean }) {
  const eye = new THREE.Vector3(0.12, 0.03, 0.16) // on the build mat
  let last = -Infinity
  for (let t = 0; t < 30 && !story.done(); t += 0.05) {
    const sees = new Set(facing ? story.cast.flatMap((c) => {
      const p = c.walk.at(t)
      const body = p && [0.1, 0.5, 0.9].map((k) => { const l = toLife({ x: p.x, y: c.height * k, z: p.z }); return new THREE.Vector3(l.x, l.y - (story.stand?.height ?? 0), l.z) }) // the floor is a stand's height below the build
      return p && p.speed >= MOTION.minSpeed && body!.some((b) => inCone(eye, facing, b)) ? [c.name] : []
    }) : [])
    if (sees.size) last = t
    story.step({ t, sees, ...program(t - last <= MOTION.hold, t) })
  }
  return story.status()
}
const alarm = (motion: boolean) => ({ buzzer: motion, light: false })
const fixed = () => 0

test('Stop the burglar: facing the door catches the robber; facing forward, the cat sets it off', () => {
  assert.deepEqual(play(stopTheBurglar(fixed), new THREE.Vector3(-1, 0, 0), alarm), [true, true])
  const cat = stopTheBurglar(fixed)
  assert.deepEqual(play(cat, new THREE.Vector3(0, 0, 1), alarm), [false, false])
  assert.match(cat.notes({ motion: true, buzzer: true, led: false, button: false, lightSensor: false }).join(' '), /cat set your alarm off/)
})

test('Stop the burglar: an alarm that never sounds, or always does, fails with a reason', () => {
  const quiet = stopTheBurglar(fixed)
  assert.deepEqual(play(quiet, new THREE.Vector3(0, 0, -1), alarm), [false, true])
  assert.match(quiet.notes({ motion: true, buzzer: true, led: false, button: false, lightSensor: false }).join(' '), /never saw the robber/)
  const loud = stopTheBurglar(fixed)
  assert.deepEqual(play(loud, null, () => ({ buzzer: true, light: false })), [true, false])
  assert.match(loud.notes({ motion: true, buzzer: true, led: false, button: false, lightSensor: false }).join(' '), /before anyone came in/)
})

test('Smart doorbell: light on the visitor, ring on the press', () => {
  const s = smartDoorbell(fixed)
  const good = (motion: boolean, t: number) => ({ light: motion, buzzer: s.pressing(t) === true })
  assert.deepEqual(play(s, new THREE.Vector3(0, 0, 1), good), [true, true, true])
  const early = smartDoorbell(fixed)
  assert.deepEqual(play(early, new THREE.Vector3(0, 0, 1), () => ({ light: true, buzzer: true })), [false, true, false])
  assert.match(early.notes({ motion: true, buzzer: true, led: true, button: true, lightSensor: false }).join(' '), /before anyone came.*before anyone pressed/)
})

test('no one walks across the build mat, life-size, whatever the program does (so no one walks through the build)', () => {
  const r = 0.3 // half a person's width (with the parcel or the sack), m
  const a = BUILD_AREA
  for (const make of [stopTheBurglar, smartDoorbell, museumTripwire, escapeRoom]) {
    for (const buzzer of [false, true]) { // with an alarm, the robber runs off another way
      const s = make(() => 0.5)
      for (let t = 0; t < 30; t += 0.05) {
        s.step({ t, buzzer: buzzer && t > 10, light: false, sees: new Set() })
        for (const c of s.cast) {
          const m = c.walk.at(t), p = m && toLife({ ...m, y: 0 })
          if (p) assert.ok(p.x + r < a.x0 || p.x - r > a.x1 || p.z + r < a.z0 || p.z - r > a.z1, `${c.name} is on the build mat at ${t.toFixed(2)} s`)
        }
      }
    }
  }
})

test('toLife: the mat’s middle stays put, the floor plan grows 4×, heights past the build’s reach grow 4×', () => {
  assert.deepEqual(toLife({ x: 0.18, y: 0.03, z: 0.18 }), { x: 0.18, y: 0.03, z: 0.18 })
  const p = toLife({ x: 0.68, y: 1.75 * STORY_SCALE, z: -0.32 })
  assert.ok(Math.abs(p.x - 2.18) < 1e-9 && Math.abs(p.z + 1.82) < 1e-9)
  assert.ok(Math.abs(p.y - (0.06 + (1.75 * STORY_SCALE - 0.06) * 4)) < 1e-9) // a person: about 1.57 m of scenery height
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIGHT, blocks, daylight, lampLight, lightLevel, skyLight, type Vec } from '../physics/light.ts'
import { LIFE, bodyRadius, toLife, type Has, type Story } from './story.ts'
import { streetLights } from './street-lights.ts'
import { MUSEUM, museumTripwire } from './museum.ts'

const all: Has = { motion: false, buzzer: true, led: true, button: false, lightSensor: true }
const fixed = () => 0

test('daylight: full at noon, none at midnight, in between at dusk', () => {
  assert.equal(daylight(12), 1)
  assert.equal(daylight(0), 0)
  assert.ok(daylight(18) > 0 && daylight(18) < 1)
  assert.ok(Math.abs(skyLight(12) - LIGHT.day) < 1e-9 && Math.abs(skyLight(2) - LIGHT.night) < 1e-9)
})

test('a lamp: bright up close, a quarter as bright twice as far, nothing from behind the sensor', () => {
  const eye = { x: 0, y: 0, z: 0 }, facing = { x: 0, y: 0, z: 1 }
  const at = (z: number) => lampLight({ x: 0, y: 0, z, power: 1 }, eye, facing)
  assert.ok(Math.abs(at(LIGHT.lampReach) - 1) < 1e-9)
  assert.ok(Math.abs(at(LIGHT.lampReach * 2) - 0.25) < 1e-9)
  assert.equal(at(-0.1), 0)
  // a laser lights only along its beam
  const laser = { x: -1, y: 0, z: 0, power: 0.8, beam: { x: 1, y: 0, z: 0 } }
  assert.ok(lampLight(laser, eye, { x: -1, y: 0, z: 0 }) > 0.7)
  assert.equal(lampLight(laser, { x: 0, y: 0, z: 0.05 }, { x: -1, y: 0, z: 0 }), 0)
})

test('someone standing between a lamp and the sensor shades it', () => {
  const body = { x: 0.5, z: 0, r: 0.05, height: 0.4 }
  assert.ok(blocks({ x: 0, y: 0.03, z: 0 }, { x: 1, y: 0.03, z: 0 }, body))
  assert.ok(!blocks({ x: 0, y: 0.03, z: 0 }, { x: 1, y: 0.03, z: 0.2 }, { ...body, x: 0.5, z: 0.2 + 0.1 }))
  assert.ok(!blocks({ x: 0, y: 0.5, z: 0 }, { x: 1, y: 0.5, z: 0 }, body)) // over their head
})

/** Plays a story at 20 frames a second, with one Light Sensor at `eye` facing `facing`, and a program that reads it. */
function play(story: Story, eye: Vec, facing: Vec, program: (value: number) => { buzzer: boolean; light: boolean }) {
  for (let t = 0; t < 80 && !story.done(); t += 0.05) {
    const { ambient, lamps: model } = story.light!(t), lamps = model.map(toLife) // life-size, as the app senses it
    const bodies = story.cast.flatMap((c) => { const p = c.walk.at(t), l = p && toLife({ x: p.x, y: c.height, z: p.z }); return l ? [{ x: l.x, z: l.z, r: bodyRadius(c.kind) * LIFE, height: l.y - (story.stand?.height ?? 0) }] : [] })
    const { value, lit } = lightLevel(ambient, eye, facing, lamps, bodies, () => false)
    story.step({ t, sees: new Set(), beam: lit.some((l) => l.beam), ...program(value) })
  }
  return story.status()
}
const up = { x: 0, y: 1, z: 0 }, mat = { x: 0.2, y: 0.03, z: 0.2 }

test('Street lights: light_detected switches it right; always on or never on fails with a reason', () => {
  assert.deepEqual(play(streetLights(fixed), mat, up, (v) => ({ light: v <= LIGHT.threshold, buzzer: false })), [true, true])
  const on = streetLights(fixed)
  assert.deepEqual(play(on, mat, up, () => ({ light: true, buzzer: false })), [true, false])
  assert.match(on.notes(all).join(' '), /on in the daytime/)
  const off = streetLights(fixed)
  assert.deepEqual(play(off, mat, up, () => ({ light: false, buzzer: false })), [false, true])
  assert.match(off.notes(all).join(' '), /never came on/)
  const late = streetLights(fixed) // its own switch point (0.3) is fine too
  assert.deepEqual(play(late, mat, up, (v) => ({ light: v < 0.3, buzzer: false })), [true, true])
})

test('Museum tripwire: a sensor in the beam catches the thief, not the guard or the lights going out', () => {
  const inBeam = { x: 0.1, y: MUSEUM.beamY, z: MUSEUM.beamZ }, toLaser = { x: -1, y: 0, z: 0 }
  const alarm = (v: number) => ({ buzzer: v <= LIGHT.threshold, light: false })
  assert.deepEqual(play(museumTripwire(fixed), inBeam, toLaser, alarm), [true, true])
  // a picky switch point: the guard's shadow (room lights still on) sets it off
  const picky = museumTripwire(fixed)
  assert.deepEqual(play(picky, inBeam, toLaser, (v) => ({ buzzer: v < 0.7, light: false })), [true, false])
  assert.match(picky.notes(all).join(' '), /for the guard/)
  // off the beam: the lights going out set it off
  const off = museumTripwire(fixed)
  assert.deepEqual(play(off, { ...inBeam, z: MUSEUM.beamZ + 0.1 }, toLaser, alarm), [true, false])
  assert.match(off.notes(all).join(' '), /lights went out.*isn’t in the laser beam/)
  // never sounds
  const quiet = museumTripwire(fixed)
  assert.deepEqual(play(quiet, inBeam, toLaser, () => ({ buzzer: false, light: false })), [false, true])
  assert.match(quiet.notes(all).join(' '), /didn’t sound within/)
})

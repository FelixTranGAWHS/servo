import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Part } from '../parts/assembly.ts'
import { blinkLesson, currentStep, type Look } from './lessons.ts'

const part = (id: number, type: string, more: Partial<Part> = {}) => ({ id, type, x: 0, y: 0, z: 0, w: 5, h: 2, d: 5, ...more }) as Part
const look = (parts: Part[], more: Partial<Look> = {}): Look => ({ parts, powered: false, playing: false, pinOn: () => false, ...more })

test('Blink an LED: steps tick in order as the build grows', () => {
  const check = blinkLesson.checker()
  assert.equal(currentStep(check(look([]))), 0)
  const plate = part(1, 'plate6x8'), pi = part(2, 'pi'), battery = part(3, 'battery')
  assert.equal(currentStep(check(look([plate, pi]))), 2)
  assert.equal(currentStep(check(look([plate, pi, battery], { powered: true }))), 3)
  const led = part(4, 'ledGreen', { gpio: 4 })
  assert.equal(currentStep(check(look([plate, pi, battery, led], { powered: true }))), 4, 'an LED on another pin is not done yet')
  led.gpio = 17
  assert.equal(currentStep(check(look([plate, pi, battery, led], { powered: true }))), 5)
})

test('Blink an LED: a light left on is not a blink; on, off, on during Play is', () => {
  const check = blinkLesson.checker()
  const parts = [part(1, 'plate6x8'), part(2, 'pi'), part(4, 'led', { gpio: 17 })]
  const frame = (lit: boolean, playing = true) => check(look(parts, { powered: true, playing, pinOn: (g) => lit && g === 17 }))
  for (let i = 0; i < 10; i++) frame(true)
  assert.equal(frame(true)[5], false, 'just on')
  frame(false); frame(true); frame(false, false); frame(true) // off, on, then Stop and Play again: stopping isn't a change
  assert.equal(frame(true)[5], false, 'two changes')
  assert.equal(currentStep(frame(false)), 6, 'the third change: every step done')
})

test('Blink an LED: switching pins mid-Play counts only the LED on 17', () => {
  const check = blinkLesson.checker()
  const led = part(4, 'led', { gpio: 5 }), parts = [part(1, 'plate6x8'), part(2, 'pi'), led]
  let on = false
  const frame = () => check(look(parts, { powered: true, playing: true, pinOn: (g) => on && g === led.gpio }))
  for (let i = 0; i < 6; i++) { on = !on; frame() }
  assert.equal(frame()[5], false, 'blinking on pin 5 is not the lesson')
})

test('Tutorial: camera steps need a real turn and zoom; the build and code steps tick in order', async () => {
  const { tutorial } = await import('./tutorial.ts')
  const check = tutorial.checker()
  const cam = (turn: number, distance: number) => ({ camera: { turn, distance } })
  assert.equal(currentStep(check(look([], cam(0, 1)))), 0)
  assert.equal(currentStep(check(look([], cam(0.3, 1)))), 0, 'a nudge is not a look around')
  assert.equal(currentStep(check(look([], cam(0.7, 1)))), 1)
  assert.equal(currentStep(check(look([], cam(0.7, 0.6)))), 2)
  const plate = part(1, 'plate6x8'), brick = part(2, 'brick2x4', { rot: 1 })
  assert.equal(currentStep(check(look([plate, brick], { mates: 1 }))), 4, 'turned and snapped on; now delete it')
  const robot = [plate, part(3, 'pi'), part(4, 'battery'), part(5, 'driver'), part(6, 'caster'), part(7, 'led')]
  const built = { powered: true, driven: 2, wheels: 2, code: { language: 'blocks' as const, blocks: ['servo_start', 'servo_motor_run'] } }
  assert.equal(currentStep(check(look(robot, built))), 12, 'the LED is not on a pin yet')
  robot[5] = part(7, 'led', { gpio: 27 })
  assert.equal(currentStep(check(look(robot, built))), 14, 'wired and driving: now light the LED')
  const lit = { ...built, code: { ...built.code, blocks: [...built.code.blocks, 'servo_led'] } }
  assert.equal(currentStep(check(look(robot, lit))), 15, 'press Play')
  assert.equal(currentStep(check(look(robot, { ...lit, playing: true, moved: 0.3, playTime: 6, powerShown: true }))), 17)
  assert.equal(currentStep(check(look(robot, { ...built, code: { language: 'python', blocks: [] }, playing: true, moved: 0.3 }))), 19)
})

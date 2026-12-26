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

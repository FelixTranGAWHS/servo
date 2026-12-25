// Runs the student's program off the main thread, so a slow or endless loop can never freeze Servo,
// and Stop can always kill it. The program talks to the Servo Pi only by setting GPIO pins.
// The API mirrors Python's gpiozero: Motor({ forward: 17, backward: 18 }).forward(0.5), LED(4).on(), Buzzer(6).beep(),
// Button(5).is_pressed, MotionSensor(4).motion_detected, DistanceSensor({ echo: 15, trigger: 14 }).distance, ColorSensor().color. Sensor readings come in from
// the app (see runner.ts feed).

import { loadPyodide } from 'pyodide'
import type { SensorReadings } from './runner'
import SERVO_PY from './servo.py?raw'
import PYODIDE_DEV_URL from 'pyodide/pyodide.mjs?url'
import { pythonError } from './python-error'

export {} // a module, so names like `print` don't clash with the browser's globals

const post = (message: unknown) => (self as unknown as Worker).postMessage(message)
const pins = new Map<number, number>()
let sensors: SensorReadings = { distance: {}, color: null, buttons: {}, motion: {} }

/** Pin value 0 (off) to 1 (fully on); in between is PWM, like a real Pi uses to run a motor at part speed. */
function setPin(pin: number, value: number): void {
  if (pins.get(pin) === value) return // only send changes, so a tight loop can't flood the app with messages
  pins.set(pin, value)
  post({ type: 'pin', pin, value })
}

function checkPin(pin: unknown, name: string): number {
  if (!Number.isInteger(pin) || (pin as number) < 2 || (pin as number) > 27) {
    throw new Error(`${name} must be a GPIO pin number from 2 to 27, but it was ${String(pin)}`)
  }
  return pin as number
}

function checkSpeed(speed: unknown): number {
  if (typeof speed !== 'number' || !(speed >= 0 && speed <= 1)) {
    throw new Error(`speed must be a number from 0 (stopped) to 1 (full speed), but it was ${String(speed)}`)
  }
  return speed
}

class Motor {
  private f: number
  private b: number
  constructor(pins: { forward: number; backward: number }) {
    this.f = checkPin(pins?.forward, 'forward')
    this.b = checkPin(pins?.backward, 'backward')
  }
  forward(speed = 1): void { setPin(this.b, 0); setPin(this.f, checkSpeed(speed)) }
  backward(speed = 1): void { setPin(this.f, 0); setPin(this.b, checkSpeed(speed)) }
  stop(): void { setPin(this.f, 0); setPin(this.b, 0) }
}

class LED {
  private pin: number
  constructor(pin: number) { this.pin = checkPin(pin, 'LED pin') }
  on(): void { setPin(this.pin, 1) }
  off(): void { setPin(this.pin, 0) }
  toggle(): void { setPin(this.pin, pins.get(this.pin) ? 0 : 1) }
  get is_lit(): boolean { return !!pins.get(this.pin) }
}

class DistanceSensor {
  private echo: number
  private max: number
  constructor(options: { echo: number; trigger: number; max_distance?: number }) {
    this.echo = checkPin(options?.echo, 'echo')
    const trigger = checkPin(options?.trigger, 'trigger')
    this.max = options.max_distance ?? 1 // like gpiozero: readings stop at 1 m unless you ask for more (up to 4)
    if (sensors.distance[this.echo]?.trigger !== trigger) {
      throw new Error(`No Distance Sensor is wired with its echo on GPIO ${this.echo} and trigger on GPIO ${trigger}. Right-click your sensor and choose Properties to see its pins.`)
    }
  }
  /** How far away the thing in front is, in meters (0 to max_distance). */
  get distance(): number { return Math.min(this.max, sensors.distance[this.echo]?.distance ?? this.max) }
}

/** The Color Sensor on the I2C pins (SDA, SCL): no pin numbers, like real I2C sensors. */
class ColorSensor {
  constructor() {
    if (!sensors.color) throw new Error('No Color Sensor is plugged in. Add one from Electronics: it wires itself to the Servo Pi.')
  }
  /** The name of the color it sees: 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'gray' or 'black'. */
  get color(): string { return sensors.color?.name ?? 'black' }
  /** The color it sees as red, green and blue, 0–255 each. */
  get rgb(): [number, number, number] { return sensors.color?.rgb ?? [0, 0, 0] }
}

function checkButton(pin: unknown): number {
  const gpio = checkPin(pin, 'Button pin')
  if (!(gpio in sensors.buttons)) throw new Error(`No Push Button is wired to GPIO ${gpio}. Right-click your button and choose Properties to see its pin.`)
  return gpio
}
/** How long a wait_for_press or wait_for_release pauses between looks at the button (a real Pi's is about as quick). */
const BUTTON_POLL = 0.01

function checkMotion(pin: unknown): number {
  const gpio = checkPin(pin, 'MotionSensor pin')
  if (!(gpio in sensors.motion)) throw new Error(`No Motion Sensor is wired to GPIO ${gpio}. Right-click your sensor and choose Properties to see its pin.`)
  return gpio
}

/** A PIR Motion Sensor: `motion_detected` is true while it sees a person or animal move. */
class MotionSensor {
  private pin: number
  constructor(pin: number) { this.pin = checkMotion(pin) }
  get motion_detected(): boolean { return !!sensors.motion[this.pin] }
  get value(): number { return this.motion_detected ? 1 : 0 }
  /** Waits until it sees movement (or `timeout` seconds pass): `await pir.wait_for_motion()`. True if it did. */
  async wait_for_motion(timeout?: number): Promise<boolean> { return waitFor(() => this.motion_detected, timeout) }
  async wait_for_no_motion(timeout?: number): Promise<boolean> { return waitFor(() => !this.motion_detected, timeout) }
}

class Button {
  private pin: number
  constructor(pin: number) { this.pin = checkButton(pin) }
  get is_pressed(): boolean { return !!sensors.buttons[this.pin] }
  /** Waits until it's pressed (or `timeout` seconds pass): `await button.wait_for_press()`. True if it was pressed. */
  async wait_for_press(timeout?: number): Promise<boolean> { return waitFor(() => this.is_pressed, timeout) }
  async wait_for_release(timeout?: number): Promise<boolean> { return waitFor(() => !this.is_pressed, timeout) }
}
async function waitFor(done: () => boolean, timeout?: number): Promise<boolean> {
  const end = timeout === undefined ? Infinity : Date.now() + timeout * 1000
  while (!done()) { if (Date.now() >= end) return false; await sleep(BUTTON_POLL) }
  return true
}

/** Beeping buzzers, by pin: beep() keeps going on its own (like gpiozero's) until on(), off() or another beep(). */
const beeps = new Map<number, ReturnType<typeof setTimeout>>()
function beep(pin: number, onTime = 1, offTime = 1, n: number | null = null): void {
  stopBeep(pin)
  if (!(onTime > 0 && offTime > 0)) throw new Error(`beep needs on_time and off_time in seconds, more than 0, but they were ${onTime} and ${offTime}`)
  let left = n ?? Infinity
  const next = (on: boolean) => {
    if (on && left-- <= 0) { beeps.delete(pin); return }
    setPin(pin, on ? 1 : 0)
    beeps.set(pin, setTimeout(() => next(!on), (on ? onTime : offTime) * 1000))
  }
  next(true)
}
function stopBeep(pin: number): void { clearTimeout(beeps.get(pin)); beeps.delete(pin) }

class Buzzer {
  private pin: number
  constructor(pin: number) { this.pin = checkPin(pin, 'Buzzer pin') }
  on(): void { stopBeep(this.pin); setPin(this.pin, 1) }
  off(): void { stopBeep(this.pin); setPin(this.pin, 0) }
  toggle(): void { stopBeep(this.pin); setPin(this.pin, pins.get(this.pin) ? 0 : 1) }
  /** Beeps on and off by itself, `n` times (or until told otherwise): beep(0.2, 0.2, 3). */
  beep(on_time = 1, off_time = 1, n: number | null = null): void { beep(this.pin, on_time, off_time, n) }
  get is_active(): boolean { return !!pins.get(this.pin) }
}

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, seconds) * 1000))
const print = (...values: unknown[]) => post({ type: 'print', text: values.map(String).join(' ') })

/**
 * Python, with Pyodide (the real Python, compiled for the browser). servo.py gives it gpiozero-style classes that call the
 * _servo functions below. sleep() and sensor reads pause Python without blocking the worker (Pyodide's run_sync, which
 * needs the browser's WebAssembly stack switching), so fresh sensor readings and Stop still get through.
 */
async function runPython(code: string): Promise<void> {
  // Pyodide's files: straight from node_modules while developing; copied next to the app when it's built (electron.vite.config.ts).
  const indexURL = new URL(import.meta.env.DEV ? './' : '../pyodide/', import.meta.env.DEV ? new URL(PYODIDE_DEV_URL, location.href) : import.meta.url).href
  const py = await loadPyodide({ indexURL, stdout: (line) => print(line), stderr: (line) => print(line) })
  py.registerJsModule('_servo', {
    set_pin: setPin,
    pin: (pin: number) => pins.get(pin) ?? 0,
    sleep,
    // A moment's pause (a message to itself, not a timer, so it's as short as can be): readings waiting in line arrive.
    tick: () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(undefined); c.port2.postMessage(0) }),
    trigger_of: (echo: number) => sensors.distance[echo]?.trigger ?? null,
    distance: (echo: number) => sensors.distance[echo]?.distance ?? null,
    has_button: (pin: number) => pin in sensors.buttons,
    button: (pin: number) => !!sensors.buttons[pin],
    has_motion: (pin: number) => pin in sensors.motion,
    motion: (pin: number) => !!sensors.motion[pin],
    beep: (pin: number, onTime: number, offTime: number, n: number | null) => beep(pin, onTime, offTime, n ?? null),
    stop_beep: stopBeep,
    has_color: () => !!sensors.color,
    color: () => sensors.color?.name ?? 'black',
    rgb: () => sensors.color?.rgb ?? [0, 0, 0],
  })
  py.runPython(SERVO_PY, { filename: 'servo.py' }) // its own name, so an error's line number is always the student's
  post({ type: 'ready' })
  await py.runPythonAsync(code)
}

self.onmessage = async (e: MessageEvent<{ code: string; language?: 'javascript' | 'python'; sensors: SensorReadings } | { type: 'sensors'; sensors: SensorReadings }>) => {
  sensors = e.data.sensors
  if ('type' in e.data) return // fresh readings while the program runs
  const python = e.data.language === 'python'
  try {
    if (python) await runPython(e.data.code)
    else {
      // An async function, so programs can `await sleep(1)`.
      const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<void>
      const program = new AsyncFunction('Motor', 'LED', 'Button', 'Buzzer', 'MotionSensor', 'DistanceSensor', 'ColorSensor', 'sleep', 'print', e.data.code)
      post({ type: 'ready' })
      await program(Motor, LED, Button, Buzzer, MotionSensor, DistanceSensor, ColorSensor, sleep, print)
    }
    post({ type: 'done' })
  } catch (err) {
    const text = err instanceof Error ? (python && err.name === 'PythonError' ? pythonError(err.message) : `${err.name}: ${err.message}`) : String(err)
    post({ type: 'error', text })
  }
}

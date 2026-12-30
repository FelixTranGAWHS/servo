// Runs the student's program off the main thread, so a slow or endless loop can never freeze Servo,
// and Stop can always kill it. The program talks to the Servo Pi only by setting GPIO pins.
// The API mirrors Python's gpiozero: Motor({ forward: 17, backward: 18 }).forward(0.5), LED(4).on(), Buzzer(6).beep(),
// Button(5).is_pressed, MotionSensor(4).motion_detected, LightSensor(18).light_detected, new AngularServo(8, { min_angle: 0, max_angle: 180 }).angle = 90, DistanceSensor({ echo: 15, trigger: 14 }).distance, ColorSensor().color. Sensor readings come in from
// the app (see runner.ts feed).

import { loadPyodide } from 'pyodide'
import type { SensorReadings } from './runner'
import SERVO_PY from './servo.py?raw'
import PYODIDE_DEV_URL from 'pyodide/pyodide.mjs?url'
import { pythonError } from './python-error'
import { PHYSICS } from '../physics/config'

export {} // a module, so names like `print` don't clash with the browser's globals

const post = (message: unknown) => (self as unknown as Worker).postMessage(message)
const pins = new Map<number, number>()
let sensors: SensorReadings = { distance: {}, color: null, buttons: {}, motion: {}, light: {}, line: {}, analog: null, temperature: {}, encoders: {}, hour: 12 }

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

/** A Relay (or anything switched on and off) on a GPIO pin: new OutputDevice(17). on() switches its Fan or Water Pump on. */
class OutputDevice extends LED {
  get is_active(): boolean { return this.is_lit }
  get value(): number { return this.is_lit ? 1 : 0 }
  set value(v: number) { if (v) this.on(); else this.off() }
}

/** The clock: clock.hour is the time of day in hours (7.5 is 7:30), clock.minute the minutes. The ☀ Light panel's, or a story's. */
const clock = {
  get hour(): number { return sensors.hour },
  get minute(): number { return Math.floor((sensors.hour % 1) * 60) },
}

/** A Temperature Sensor on a GPIO pin: new TemperatureSensor(4). .temperature is in °C. */
class TemperatureSensor {
  private pin: number
  constructor(pin: number) {
    this.pin = checkPin(pin, 'TemperatureSensor pin')
    if (!(this.pin in sensors.temperature)) throw new Error(`No Temperature Sensor is wired to GPIO ${this.pin}. Right-click your sensor and choose Properties to see its pin.`)
  }
  get temperature(): number { return sensors.temperature[this.pin] ?? 0 }
}

/** The MCP3008 chip: a Pi has no analog pins, so knobs and joysticks go through this chip's 8 channels. */
class MCP3008 {
  private channel: number
  constructor(options: { channel?: number } = {}) {
    const c = options?.channel ?? 0
    if (!Number.isInteger(c) || c < 0 || c > 7) throw new Error(`channel must be a number from 0 to 7, but it was ${String(c)}`)
    if (sensors.analog === null) throw new Error('No MCP3008 chip: add one (Parts › Advanced electronics). A Pi can’t read a knob on its own.')
    this.channel = c
  }
  get value(): number { return sensors.analog?.[this.channel] ?? 0 }
}

/** An OLED Screen on the I2C pins: OLED().show('Hi') shows big text (\n for more lines); print() shows on it too. */
class OLED {
  show(text: unknown): void { post({ type: 'screen', text: String(text) }) }
  clear(): void { post({ type: 'screen', text: '' }) }
}

class RGBLED {
  private legs: [number, number, number]
  constructor(red: number, green: number, blue: number) { this.legs = [checkPin(red, 'red pin'), checkPin(green, 'green pin'), checkPin(blue, 'blue pin')] }
  get color(): number[] { return this.legs.map((p) => pins.get(p) ?? 0) }
  set color(value: number[]) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every((v) => typeof v === 'number' && v >= 0 && v <= 1)) {
      throw new Error(`color must be three numbers from 0 to 1, like [1, 0, 0] for red, but it was ${JSON.stringify(value)}`)
    }
    this.legs.forEach((p, i) => setPin(p, value[i]))
  }
  on(): void { this.color = [1, 1, 1] }
  off(): void { this.color = [0, 0, 0] }
  get is_lit(): boolean { return this.color.some((v) => v > 0) }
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

/** A Line Sensor (an infrared one, looking down): `line_detected` is true while it's over a dark line. */
class LineSensor {
  private pin: number
  constructor(pin: number) {
    this.pin = checkPin(pin, 'LineSensor pin')
    if (!(this.pin in sensors.line)) throw new Error(`No Line Sensor is wired to GPIO ${this.pin}. Right-click your sensor and choose Properties to see its pin.`)
  }
  get line_detected(): boolean { return !!sensors.line[this.pin] }
  get value(): number { return this.line_detected ? 1 : 0 }
  async wait_for_line(timeout?: number): Promise<boolean> { return waitFor(() => this.line_detected, timeout) }
  async wait_for_no_line(timeout?: number): Promise<boolean> { return waitFor(() => !this.line_detected, timeout) }
}

function checkLight(pin: unknown): number {
  const gpio = checkPin(pin, 'LightSensor pin')
  if (!(gpio in sensors.light)) throw new Error(`No Light Sensor is wired to GPIO ${gpio}. Right-click your sensor and choose Properties to see its pin.`)
  return gpio
}

/** A Light Sensor (LDR): `value` is how bright it is, 0 (dark) to 1 (bright); `light_detected` is true above `threshold`. */
class LightSensor {
  private pin: number
  threshold: number
  constructor(pin: number, options: { threshold?: number } = {}) {
    this.pin = checkLight(pin)
    this.threshold = options.threshold ?? 0.1
    if (!(this.threshold >= 0 && this.threshold <= 1)) throw new Error(`threshold must be from 0 (dark) to 1 (bright), but it was ${options.threshold}`)
  }
  get value(): number { return sensors.light[this.pin] ?? 0 }
  get light_detected(): boolean { return this.value > this.threshold }
  /** Waits until it's light (or `timeout` seconds pass): `await sensor.wait_for_light()`. True if it got light. */
  async wait_for_light(timeout?: number): Promise<boolean> { return waitFor(() => this.light_detected, timeout) }
  async wait_for_dark(timeout?: number): Promise<boolean> { return waitFor(() => !this.light_detected, timeout) }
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

/**
 * A Servo Motor on a GPIO pin, like gpiozero's AngularServo: set .angle and it turns there and holds. Its pin sends a pulse
 * every 20 ms, 1 ms long for min_angle up to 2 ms for max_angle (the pin's value is that pulse's share of the 20 ms).
 * Like gpiozero, angles go from -90 to 90 unless you give min_angle and max_angle: { min_angle: 0, max_angle: 180 }.
 */
class AngularServo {
  private pin: number
  private minAngle: number
  private maxAngle: number
  private now: number | null = null
  constructor(pin: number, options: { initial_angle?: number | null; min_angle?: number; max_angle?: number } = {}) {
    this.pin = checkPin(pin, 'AngularServo pin')
    this.minAngle = options.min_angle ?? -90
    this.maxAngle = options.max_angle ?? 90
    if (typeof this.minAngle !== 'number' || typeof this.maxAngle !== 'number' || this.minAngle === this.maxAngle) {
      throw new Error(`min_angle and max_angle must be two different numbers, but they were ${this.minAngle} and ${this.maxAngle}`)
    }
    this.angle = options.initial_angle === undefined ? 0 : options.initial_angle // like gpiozero, it goes to 0 at once (null: it waits)
  }
  get angle(): number | null { return this.now }
  /** Turns the horn there and holds it. null stops the pulses: the servo goes limp. */
  set angle(a: number | null) {
    if (a === null) { this.now = null; setPin(this.pin, 0); return }
    const lo = Math.min(this.minAngle, this.maxAngle), hi = Math.max(this.minAngle, this.maxAngle)
    if (typeof a !== 'number' || !(a >= lo && a <= hi)) {
      throw new Error(`AngularServo angle must be from ${lo} to ${hi}, but it was ${String(a)}${hi === 90 ? '. For 0 to 180, make it with new AngularServo(pin, { min_angle: 0, max_angle: 180 })' : ''}`)
    }
    this.now = a
    setPin(this.pin, (1 + (a - this.minAngle) / (this.maxAngle - this.minAngle)) / 20) // 1–2 ms of every 20 ms
  }
  /** To min_angle, the middle, or max_angle. */
  min(): void { this.angle = this.minAngle }
  mid(): void { this.angle = (this.minAngle + this.maxAngle) / 2 }
  max(): void { this.angle = this.maxAngle }
  /** Stops the pulses: the servo goes limp (like angle = null). */
  detach(): void { this.angle = null }
}

/** A Claw: a gripper worked by its own little servo on one pin. open() spreads its jaws (90°), close() shuts them (0°). */
class Claw extends AngularServo {
  constructor(pin: number) { super(pin, { initial_angle: 90, min_angle: 0, max_angle: 180 }) }
  open(): void { this.angle = 90 }
  close(): void { this.angle = 0 }
}

/** A Continuous Servo, like gpiozero's Servo: .value from -1 (full backward) to 1 (full forward); 0 stops. Same pulses as AngularServo. */
class Servo {
  private pin: number
  private now: number | null = null
  constructor(pin: number, options: { initial_value?: number | null } = {}) {
    this.pin = checkPin(pin, 'Servo pin')
    this.value = options.initial_value === undefined ? 0 : options.initial_value
  }
  get value(): number | null { return this.now }
  set value(v: number | null) {
    if (v === null) { this.now = null; setPin(this.pin, 0); return }
    if (typeof v !== 'number' || !(v >= -1 && v <= 1)) throw new Error(`Servo value must be from -1 (full backward) to 1 (full forward), but it was ${String(v)}`)
    this.now = v
    setPin(this.pin, (1.5 + v / 2) / 20) // 1–2 ms of every 20 ms
  }
  min(): void { this.value = -1 }
  mid(): void { this.value = 0 }
  max(): void { this.value = 1 }
  detach(): void { this.value = null }
}

/** A Stepper Motor: await new Stepper(17).step(200) turns it exactly one turn and waits until it's there. Its pin carries the step it should be at. */
class Stepper {
  private pin: number
  private at = 0
  constructor(pin: number) { this.pin = checkPin(pin, 'Stepper pin'); setPin(this.pin, 0) }
  async step(steps = 1): Promise<void> {
    if (!Number.isInteger(steps)) throw new Error(`steps must be a whole number (200 is one turn), but it was ${String(steps)}`)
    this.at += steps
    setPin(this.pin, this.at)
    await sleep(Math.abs(steps) / PHYSICS.stepperRate)
  }
  get position(): number { return this.at }
}

/** A Wheel Encoder: new WheelEncoder(16).steps counts its motor's turns, 20 steps a turn (up, whichever way it turns). reset() starts again from 0. */
class WheelEncoder {
  private pin: number
  private zero = 0
  constructor(pin: number) {
    this.pin = checkPin(pin, 'WheelEncoder pin')
    if (!(this.pin in sensors.encoders)) throw new Error(`No Wheel Encoder is wired to GPIO ${this.pin}. Right-click it and choose Properties to see its pin.`)
  }
  get steps(): number { return (sensors.encoders[this.pin] ?? 0) - this.zero }
  reset(): void { this.zero = sensors.encoders[this.pin] ?? 0 }
}

/** A Linear Actuator: extend() pushes its top out, retract() pulls it in, .position = 0.5 goes halfway. Servo pulses: 1 ms in, 2 ms out. */
class LinearActuator {
  private pin: number
  private at: number | null = null
  constructor(pin: number) { this.pin = checkPin(pin, 'LinearActuator pin') }
  get position(): number | null { return this.at }
  set position(v: number | null) {
    if (typeof v !== 'number' || !(v >= 0 && v <= 1)) throw new Error(`LinearActuator position must be from 0 (in) to 1 (all the way out), but it was ${String(v)}`)
    this.at = v
    setPin(this.pin, (1 + v) / 20)
  }
  extend(): void { this.position = 1 }
  retract(): void { this.position = 0 }
}

/** A Solenoid: on() pushes its plunger out at once, off() lets its spring pull it back in. */
class Solenoid {
  private pin: number
  constructor(pin: number) { this.pin = checkPin(pin, 'Solenoid pin'); setPin(this.pin, 0) }
  on(): void { setPin(this.pin, 1) }
  off(): void { setPin(this.pin, 0) }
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
    has_light: (pin: number) => pin in sensors.light,
    light: (pin: number) => sensors.light[pin] ?? 0,
    has_adc: () => sensors.analog !== null,
    has_temp: (pin: number) => pin in sensors.temperature,
    temperature: (pin: number) => sensors.temperature[pin] ?? 0,
    hour: () => sensors.hour,
    screen: (text: string) => post({ type: 'screen', text }),
    analog: (channel: number) => sensors.analog?.[channel] ?? 0,
    has_line: (pin: number) => pin in sensors.line,
    line: (pin: number) => !!sensors.line[pin],
    beep: (pin: number, onTime: number, offTime: number, n: number | null) => beep(pin, onTime, offTime, n ?? null),
    stop_beep: stopBeep,
    has_color: () => !!sensors.color,
    color: () => sensors.color?.name ?? 'black',
    rgb: () => sensors.color?.rgb ?? [0, 0, 0],
    stepper_rate: PHYSICS.stepperRate,
    has_encoder: (pin: number) => pin in sensors.encoders,
    encoder: (pin: number) => sensors.encoders[pin] ?? 0,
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
      const program = new AsyncFunction('Motor', 'LED', 'RGBLED', 'MCP3008', 'OLED', 'OutputDevice', 'TemperatureSensor', 'clock', 'Button', 'Buzzer', 'MotionSensor', 'LightSensor', 'LineSensor', 'DistanceSensor', 'ColorSensor', 'AngularServo', 'Claw', 'Servo', 'Stepper', 'LinearActuator', 'Solenoid', 'WheelEncoder', 'sleep', 'print', e.data.code)
      post({ type: 'ready' })
      await program(Motor, LED, RGBLED, MCP3008, OLED, OutputDevice, TemperatureSensor, clock, Button, Buzzer, MotionSensor, LightSensor, LineSensor, DistanceSensor, ColorSensor, AngularServo, Claw, Servo, Stepper, LinearActuator, Solenoid, WheelEncoder, sleep, print)
    }
    post({ type: 'done' })
  } catch (err) {
    const text = err instanceof Error ? (python && err.name === 'PythonError' ? pythonError(err.message) : `${err.name}: ${err.message}`) : String(err)
    post({ type: 'error', text })
  }
}

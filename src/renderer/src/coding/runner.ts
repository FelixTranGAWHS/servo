import type { Part } from '../parts/assembly'

/**
 * What the program's sensors read. distance: each Distance Sensor, by its echo pin: its trigger pin and what it measures (m).
 * color: what the Color Sensor sees (it's on the I2C pins, so it needs no pin numbers), or null with no Color Sensor.
 * buttons: each Push Button, by its GPIO pin: whether it's pressed. motion: each Motion Sensor, by its GPIO pin: whether it sees movement.
 * light: each Light Sensor, by its GPIO pin: how bright it is (0 dark – 1 bright).
 */
export interface SensorReadings {
  distance: Record<number, { trigger: number; distance: number }>
  color: { rgb: [number, number, number]; name: string } | null
  buttons: Record<number, boolean>
  motion: Record<number, boolean>
  light: Record<number, number>
  /** Each Line Sensor's pin: whether it sees a dark line under it. */
  line: Record<number, boolean>
  /** The MCP3008 chip's channels (0–7): what each knob or joystick axis reads (0–1); null with no chip. */
  analog: Record<number, number> | null
  /** Each Temperature Sensor's pin: what it reads (°C). */
  temperature: Record<number, number>
  /** Each Wheel Encoder's pin: the steps it has counted since Play (20 a motor turn; up, whichever way it turns). */
  encoders: Record<number, number>
  /** The time of day on the clock (hours, 0–24, with minutes as a fraction: 7.5 is 7:30): the ☀ Light panel's or a story's. */
  hour: number
}

export interface RunnerEvents {
  print: (text: string) => void
  error: (text: string) => void
  done: () => void
}

/** Starts and stops the student's program, and keeps the Servo Pi's GPIO pin values it sets. */
export class ProgramRunner {
  private worker: Worker | null = null
  private pins = new Map<number, number>()
  /** What OLED Screens show: the newest printed lines, or the last OLED.show() text (whichever came last), or the error. */
  screen: { lines: string[]; text: string | null; error: string | null } = { lines: [], text: null, error: null }
  /** The sensors' readings right now (main.ts sets this): sent when the program starts, and again by feed(). */
  sensors: () => SensorReadings = () => ({ distance: {}, color: null, buttons: {}, motion: {}, light: {}, line: {}, analog: null, temperature: {}, encoders: {}, hour: 12 })
  /** The program has started (Python takes a few seconds to load): a story waits for it. Stays true after it ends, until Stop. */
  ready = false

  get running(): boolean { return this.worker !== null }

  run(code: string, on: RunnerEvents, language: 'javascript' | 'python' = 'javascript'): void {
    this.stop()
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'pin') this.pins.set(m.pin, m.value)
      else if (m.type === 'ready') this.ready = true
      else if (m.type === 'print') { this.screen.lines = [...this.screen.lines, ...String(m.text).split('\n')].slice(-50); this.screen.text = null; on.print(m.text) }
      else if (m.type === 'screen') this.screen.text = m.text
      else if (m.type === 'error') { this.stop(); this.screen.error = m.text; on.error(m.text) } // a crash turns every pin off, so nothing runs away
      else {
        // Finished: the pins stay as the program left them, so "run motor forward" keeps driving until Stop.
        // (On a real Pi the script would have to end with pause() for this; beginners shouldn't need to know that.)
        this.worker?.terminate()
        this.worker = null
        on.done()
      }
    }
    worker.onerror = (e) => { e.preventDefault(); this.stop(); this.screen.error = e.message; on.error(e.message) }
    worker.postMessage({ code, language, sensors: this.sensors() })
    this.worker = worker
  }

  /** Sends the program fresh sensor readings. */
  feed(): void { this.worker?.postMessage({ type: 'sensors', sensors: this.sensors() }) }

  stop(): void {
    this.worker?.terminate()
    this.worker = null
    this.pins.clear()
    this.screen = { lines: [], text: null, error: null }
    this.ready = false
  }

  /** A GPIO pin's value as the program left it: 0 (off) to 1 (fully on). */
  pin(gpio: number): number { return this.pins.get(gpio) ?? 0 }

  /**
   * Where a Servo Motor on this pin is told to turn (0–180°), from the pulses the program sends: every 20 ms, 1 ms for 0°
   * up to 2 ms for 180° (outside that, it goes as far as it can). Null with no pulses: the servo goes limp.
   */
  servoAngle(gpio: number): number | null {
    const pulseMs = this.pin(gpio) * 20
    return pulseMs > 0 ? Math.max(0, Math.min(180, (pulseMs - 1) * 180)) : null
  }

  /**
   * Power for a motor, -1 to 1, from its two pins: what the program asks for. Whether the motor really gets it
   * (battery, Motor Driver, burnt pins) is up to electricity/power.ts.
   */
  motorPower(motor: Part): number {
    if (!motor.pins) return 0
    return (this.pins.get(motor.pins.forward) ?? 0) - (this.pins.get(motor.pins.backward) ?? 0)
  }
}

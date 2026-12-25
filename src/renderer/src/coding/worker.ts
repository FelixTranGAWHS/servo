// Runs the student's program off the main thread, so a slow or endless loop can never freeze Servo,
// and Stop can always kill it. The program talks to the Servo Pi only by setting GPIO pins.
// The API mirrors Python's gpiozero: Motor({ forward: 17, backward: 18 }).forward(0.5), LED(4).on(),
// DistanceSensor({ echo: 15, trigger: 14 }).distance. Sensor readings come in from the app (see runner.ts feed).

export {} // a module, so names like `print` don't clash with the browser's globals

const post = (message: unknown) => (self as unknown as Worker).postMessage(message)
const pins = new Map<number, number>()
let sensors: Record<number, { trigger: number; distance: number }> = {}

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
    if (sensors[this.echo]?.trigger !== trigger) {
      throw new Error(`No Distance Sensor is wired with its echo on GPIO ${this.echo} and trigger on GPIO ${trigger}. Right-click your sensor and choose Properties to see its pins.`)
    }
  }
  /** How far away the thing in front is, in meters (0 to max_distance). */
  get distance(): number { return Math.min(this.max, sensors[this.echo]?.distance ?? this.max) }
}

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, seconds) * 1000))
const print = (...values: unknown[]) => post({ type: 'print', text: values.map(String).join(' ') })

self.onmessage = async (e: MessageEvent<{ code: string; sensors: typeof sensors } | { type: 'sensors'; sensors: typeof sensors }>) => {
  sensors = e.data.sensors
  if ('type' in e.data) return // fresh readings while the program runs
  try {
    // An async function, so programs can `await sleep(1)`.
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<void>
    await new AsyncFunction('Motor', 'LED', 'DistanceSensor', 'sleep', 'print', e.data.code)(Motor, LED, DistanceSensor, sleep, print)
    post({ type: 'done' })
  } catch (err) {
    post({ type: 'error', text: err instanceof Error ? `${err.name}: ${err.message}` : String(err) })
  }
}

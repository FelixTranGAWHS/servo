import type { Part } from '../parts/assembly'

export interface RunnerEvents {
  print: (text: string) => void
  error: (text: string) => void
  done: () => void
}

/** Starts and stops the student's program, and keeps the Servo Pi's GPIO pin values it sets. */
export class ProgramRunner {
  private worker: Worker | null = null
  private pins = new Map<number, number>()

  get running(): boolean { return this.worker !== null }

  run(code: string, on: RunnerEvents): void {
    this.stop()
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'pin') this.pins.set(m.pin, m.value)
      else if (m.type === 'print') on.print(m.text)
      else {
        // Program finished or crashed. Like gpiozero closing its devices on exit, every pin goes back to off.
        this.stop()
        if (m.type === 'error') on.error(m.text)
        else on.done()
      }
    }
    worker.onerror = (e) => { e.preventDefault(); this.stop(); on.error(e.message) }
    worker.postMessage({ code })
    this.worker = worker
  }

  stop(): void {
    this.worker?.terminate()
    this.worker = null
    this.pins.clear()
  }

  /**
   * Power for a motor, -1 to 1, from its two pins. For now every motor counts as wired to its pins through
   * a motor driver; real wires (and burning out a pin wired without a driver) come in milestone 5.
   */
  motorPower(motor: Part): number {
    if (!motor.pins) return 0
    return (this.pins.get(motor.pins.forward) ?? 0) - (this.pins.get(motor.pins.backward) ?? 0)
  }
}

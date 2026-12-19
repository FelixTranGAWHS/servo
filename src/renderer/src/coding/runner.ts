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
      else if (m.type === 'error') { this.stop(); on.error(m.text) } // a crash turns every pin off, so nothing runs away
      else {
        // Finished: the pins stay as the program left them, so "run motor forward" keeps driving until Stop.
        // (On a real Pi the script would have to end with pause() for this; beginners shouldn't need to know that.)
        this.worker?.terminate()
        this.worker = null
        on.done()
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

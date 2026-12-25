import type { Assembly } from './assembly'

const LIMIT = 100 // undo steps kept

/**
 * Undo: after every change, remember the whole build (it's small). Undo goes back to the one before; redo goes forward
 * again, until a new change is made.
 * Changes that come in one go (a paste, deleting a selection) are wrapped in batch(), so they undo in one step.
 */
export class History {
  private states: string[] = []
  private undone: string[] = []
  private batching = 0

  private assembly: Assembly

  constructor(assembly: Assembly) { this.assembly = assembly; this.record() }

  /** Call after a change. Does nothing if the build didn't actually change (or inside a batch). */
  record(): void {
    if (this.batching) return
    const state = JSON.stringify(this.assembly.snapshot())
    if (state === this.states.at(-1)) return
    this.states.push(state)
    this.undone = []
    if (this.states.length > LIMIT) this.states.shift()
  }

  /** Forgets every undo step: a different build was opened, and undo mustn't bring back the old one. */
  reset(): void { this.states = []; this.undone = []; this.record() }

  /** Runs several changes as one undo step. */
  batch(changes: () => void): void {
    this.batching++
    try { changes() } finally { this.batching--; this.record() }
  }

  /** Puts the build back to how it was before the last change. Returns false if there's nothing to undo. */
  undo(): boolean {
    if (this.states.length < 2) return false
    this.undone.push(this.states.pop()!)
    this.assembly.load(JSON.parse(this.states.at(-1)!))
    return true
  }

  /** Brings back the change undo just took away. Returns false if there's nothing to redo. */
  redo(): boolean {
    const state = this.undone.pop()
    if (!state) return false
    this.states.push(state)
    this.assembly.load(JSON.parse(state))
    return true
  }
}

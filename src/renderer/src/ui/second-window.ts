import type { Assembly } from '../parts/assembly'
import type { ProgramRunner } from '../coding/runner'
import type { CodeStore } from './code-panel'
import { openWindow } from '../platform'

/** A code panel: its program, its output, and its Run button. There's one in each window; only one is in use. */
export interface PanelUI { code: CodeStore; codeLog(text: string, kind?: 'info' | 'error' | 'print'): void; resetRunButton(): void }

/**
 * What the second window gets from this one (as window.opener.servoBridge): the build and the program runner live here,
 * next to the 3D view and the physics; the second window has its own code panel and borrows the power meter.
 */
export interface Bridge {
  codePanelHTML: string
  assembly: Assembly
  runner: ProgramRunner
  startPhysics(): void
  highlight(ids: number[]): void
  powerProblem(): string | null
  /** The second window's code panel is ready: it takes the program over (and the power meter moves over to it). */
  attach(win: Window, ui: PanelUI): void
  /** The second window is closing: its program comes back here. */
  detach(win: Window, code: ReturnType<CodeStore['get']>): void
  keys: { save(as: boolean): void; /** The Open gallery, or Starters; they show in the main window. */ open(starters: boolean): void; play(): void; dock(): void }
}

/**
 * The ⧉ button (P) moves the code panel to a second window, for the second monitor; closing that window (or ⧉ again, or P)
 * brings it back. Returns the code panel in use, wherever it is, for the rest of the app (saving, logging, Stop).
 */
export function setupSecondWindow(deps: Omit<Bridge, "attach" | "detach"> & { home: PanelUI }): PanelUI & { popOut(): void; isOut(): boolean } {
  const { home, runner } = deps
  const panel = document.getElementById('code-panel')!
  const power = document.getElementById('power-panel')!
  const powerHome = { parent: power.parentElement!, next: power.nextSibling }
  const toggle = document.getElementById('toggle-code')!
  let ui = home
  let popup: Window | null = null

  const bridge: Bridge = {
    ...deps,
    attach(win, theirs) {
      if (win !== popup) return
      runner.stop() // a program keeps its output in the panel that started it: start again from the new one
      home.resetRunButton()
      theirs.code.set(home.code.get())
      ui = theirs
      panel.hidden = true
      toggle.classList.add('active')
      win.document.getElementById('second-dock')!.append(power) // the meter keeps working: it holds on to its own elements
    },
    detach(win, code) {
      if (win !== popup || ui === home) return
      runner.stop()
      ui = home
      popup = null
      home.code.set(code)
      powerHome.parent.insertBefore(power, powerHome.next)
      panel.hidden = false
      toggle.classList.add('active')
    },
  }
  Object.assign(window, { servoBridge: bridge })

  function popOut(): void {
    if (popup && !popup.closed) { popup.close(); return } // ⧉ again: bring the code back
    popup = openWindow('second.html', 'servo-code')
    if (!popup) home.codeLog("A second window couldn't open here, so the code stays in this panel.", 'error')
  }
  document.getElementById('pop-out')!.addEventListener('click', popOut)
  // While the code is in the other window, Code (and Tab) bring that window to the front instead of opening an empty panel.
  toggle.addEventListener('click', (e) => { if (ui !== home && popup) { e.stopImmediatePropagation(); popup.focus() } }, { capture: true })
  addEventListener('pagehide', () => popup?.close()) // the second window can't work without this one

  return {
    code: { get: () => ui.code.get(), set: (c) => ui.code.set(c) },
    codeLog: (text, kind) => ui.codeLog(text, kind),
    resetRunButton: () => ui.resetRunButton(),
    popOut,
    isOut: () => ui !== home,
  }
}

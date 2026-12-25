// The second window: its own code panel (Blockly can't be moved between windows), working on the build and the program
// runner of the Servo window that opened it (window.opener.servoBridge, see ui/second-window.ts).
import './ui/styles.css'
import { codeLog, resetRunButton, setupCodePanel } from './ui/code-panel'
import type { Bridge } from './ui/second-window'

const bridge = (window.opener as (Window & { servoBridge?: Bridge }) | null)?.servoBridge
if (!bridge) {
  document.body.textContent = "This window shows Servo's code. Open it from Servo, with the ⧉ button in the code panel."
} else {
  document.body.insertAdjacentHTML('afterbegin', bridge.codePanelHTML)
  document.getElementById('code-panel')!.hidden = false
  document.getElementById('pop-out')!.title = 'Put the code back in the main window'
  const { code } = setupCodePanel(bridge.assembly, bridge.runner, bridge.startPhysics, bridge.highlight, bridge.powerProblem)
  bridge.attach(window, { code, codeLog, resetRunButton })
  addEventListener('pagehide', () => bridge.detach(window, code.get()))
  document.getElementById('pop-out')!.addEventListener('click', () => close())
  // The main window's keys that make sense here: save, open and play.
  addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey
    if (ctrl && e.code === 'KeyS') { e.preventDefault(); bridge.keys.save() }
    else if (ctrl && e.code === 'KeyO') { e.preventDefault(); bridge.keys.open() }
    else if (e.code === 'F5') { e.preventDefault(); bridge.keys.play() }
  })
}

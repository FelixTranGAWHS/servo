import * as Blockly from 'blockly'
import { javascriptGenerator } from 'blockly/javascript'
import { pythonGenerator } from 'blockly/python'
import { TOOLBOX, defineServoBlocks } from '../coding/blocks'
import type { ProgramRunner } from '../coding/runner'
import type { Assembly } from '../parts/assembly'

type Language = 'blocks' | 'python' | 'javascript' | 'cpp'

const JS_STARTER = `// JavaScript for the Servo Pi. Motor pins are listed in each motor's Properties (right-click it).
const left = new Motor({ forward: 17, backward: 18 })

left.forward(0.5)   // half speed
await sleep(2)      // seconds
left.stop()
print('done!')
`

/**
 * The code panel docked on the right: write the Servo Pi's program as blocks or JavaScript
 * (Python and C++ come next), then Run it. Running also starts the physics, so the robot moves.
 */
export function setupCodePanel(assembly: Assembly, runner: ProgramRunner, startPhysics: () => void): Blockly.WorkspaceSvg {
  const panel = document.getElementById('code-panel')!
  const output = document.getElementById('code-output')!
  const pythonView = document.getElementById('python-view')!
  const jsEditor = document.getElementById('js-editor') as HTMLTextAreaElement
  const runButton = document.getElementById('run-code') as HTMLButtonElement
  let language: Language = 'blocks'

  document.getElementById('toggle-code')!.addEventListener('click', () => {
    panel.hidden = !panel.hidden
    if (!panel.hidden) Blockly.svgResize(workspace) // Blockly measures its box, which is 0×0 while hidden
  })

  defineServoBlocks(() => assembly.parts.filter((p) => p.type === 'motor'))
  const workspace = Blockly.inject('blockly-area', {
    toolbox: TOOLBOX,
    renderer: 'zelos', // rounded, Scratch-like blocks
    sounds: false, // the sound files would come from the internet
    trashcan: false,
    zoom: { wheel: true, startScale: 0.8 },
  })
  workspace.addChangeListener(Blockly.Events.disableOrphans) // blocks outside "when program starts" turn gray and don't run
  Blockly.serialization.blocks.append({ type: 'servo_on_start', x: 24, y: 24 }, workspace) // every program starts here
  const blocksAsPython = () => pythonGenerator.workspaceToCode(workspace)
  workspace.addChangeListener(() => { if (language === 'blocks') pythonView.textContent = blocksAsPython() })

  // Language tabs. Python and C++ are shown but not ready yet.
  const tabs = document.querySelectorAll<HTMLButtonElement>('#code-tabs [data-lang]')
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.lang as Language
    if (next === 'python' || next === 'cpp') {
      log(`${tab.textContent} is coming soon. For now, use Blocks or JavaScript.`, 'info')
      return
    }
    // First visit to JavaScript: start from the blocks' code, so students see what their blocks became.
    if (next === 'javascript' && !jsEditor.value) {
      const fromBlocks = javascriptGenerator.workspaceToCode(workspace).trim()
      jsEditor.value = fromBlocks ? `// Made from your blocks:\n${fromBlocks}\n` : JS_STARTER
    }
    language = next
    tabs.forEach((t) => t.classList.toggle('active', t === tab))
    document.getElementById('blocks-view')!.hidden = next !== 'blocks'
    jsEditor.hidden = next !== 'javascript'
    if (next === 'blocks') Blockly.svgResize(workspace)
  }))
  // Tab key inserts spaces in the editor instead of jumping to the next button.
  jsEditor.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return
    e.preventDefault()
    jsEditor.setRangeText('  ', jsEditor.selectionStart, jsEditor.selectionEnd, 'end')
  })

  const setRunning = (on: boolean) => { runButton.textContent = on ? '■ Stop program' : '▶ Run'; runButton.classList.toggle('running', on) }
  runButton.addEventListener('click', () => {
    if (runner.running) { runner.stop(); setRunning(false); log('Stopped.', 'info'); return }
    if (!assembly.parts.some((p) => p.type === 'pi')) {
      log('Add a Servo Pi first: it is the computer that runs your program.', 'error')
      return
    }
    if (language === 'blocks' && !workspace.getBlocksByType('servo_on_start').some((b) => b.getInputTargetBlock('DO'))) {
      log('Nothing to run yet: snap your blocks inside "when program starts" (Start category).', 'error')
      return
    }
    const code = language === 'blocks' ? javascriptGenerator.workspaceToCode(workspace) : jsEditor.value
    output.replaceChildren()
    startPhysics()
    setRunning(true)
    log('Running…', 'info')
    for (const m of assembly.parts) {
      if (m.type === 'motor' && !assembly.isPlugged(m)) log(`TT Motor #${m.id} has an unplugged wire, so it won't move. Click the loose plug to pick it up, then click where it goes.`, 'error')
    }
    runner.run(code, {
      print: (text) => log(text),
      error: (text) => { setRunning(false); log(text, 'error') },
      done: () => { setRunning(false); log('Program finished. Motors keep doing what they were last told: press Stop (top) to stop them.', 'info') },
    })
  })

  function log(text: string, kind: 'info' | 'error' | 'print' = 'print'): void {
    output.append(Object.assign(document.createElement('div'), { className: kind, textContent: text }))
    output.scrollTop = output.scrollHeight
  }
  return workspace
}

/** Called when physics stops: a program can't keep running without its robot. */
export function resetRunButton(): void {
  const b = document.getElementById('run-code')!
  b.textContent = '▶ Run'
  b.classList.remove('running')
}

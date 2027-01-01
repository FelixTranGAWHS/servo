import * as Blockly from 'blockly'
import { javascriptGenerator } from 'blockly/javascript'
import { pythonGenerator } from 'blockly/python'
import { TOOLBOX, defineServoBlocks, motorIdsOf } from '../coding/blocks'
import type { ProgramRunner } from '../coding/runner'
import { ICONS } from './icons'
import { hasHorn, isLed, isSlider, type Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import type { SaveFile } from '../parts/save-file'
import { setupCodeReference } from './code-reference'

type Language = 'blocks' | 'python' | 'javascript'

const PY_STARTER = `# Python for the Servo Pi, like a real Raspberry Pi's. Motor pins are in each motor's Properties (right-click it).
from gpiozero import Motor
from time import sleep

left = Motor(forward=17, backward=18)

left.forward(0.5)   # half speed
sleep(2)            # seconds
left.stop()
print('done!')
`

const JS_STARTER = `// JavaScript for the Servo Pi. Motor pins are listed in each motor's Properties (right-click it).
const left = new Motor({ forward: 17, backward: 18 })

left.forward(0.5)   // half speed
await sleep(2)      // seconds
left.stop()
print('done!')
`

/**
 * The code panel docked on the right: write the Servo Pi's program as blocks, Python or JavaScript,
 * then Run it. Running also starts the physics, so the robot moves.
 */
export function setupCodePanel(assembly: Assembly, runner: ProgramRunner, startPhysics: () => void, highlight: (motorIds: number[]) => void,
  powerProblem: () => string | null): { workspace: Blockly.WorkspaceSvg; code: CodeStore } {
  const panel = document.getElementById('code-panel')!
  const output = document.getElementById('code-output')!
  const pythonView = document.getElementById('python-view')!
  const jsEditor = document.getElementById('js-editor') as HTMLTextAreaElement
  const pyEditor = document.getElementById('py-editor') as HTMLTextAreaElement
  const runButton = document.getElementById('run-code') as HTMLButtonElement
  let language: Language = 'blocks'

  document.getElementById('toggle-code')?.addEventListener('click', () => { // not in the second window: its panel is always open
    panel.hidden = !panel.hidden
    if (!panel.hidden) Blockly.svgResize(workspace) // Blockly measures its box, which is 0×0 while hidden
    else highlight([])
  })

  // Blocks drive each motor by the pins code uses for it (see Assembly.codePins), so swapped wires turn it the other way.
  defineServoBlocks(() => assembly.parts.filter((p) => p.type === 'motor').map((m) => ({ ...m, pins: assembly.codePins(m) })), () => assembly.parts.filter((p) => isLed(p.type)),
    () => assembly.parts.filter((p) => p.type === 'distance'), () => assembly.parts.filter((p) => p.type === 'color'),
    () => assembly.parts.filter((p) => p.type === 'button' || p.type === 'limit'), () => assembly.parts.filter((p) => p.type === 'buzzer'),
    () => assembly.parts.filter((p) => p.type === 'motion'), () => assembly.parts.filter((p) => p.type === 'servo'),
    () => assembly.parts.filter((p) => p.type === 'lightSensor'), () => assembly.parts.filter((p) => p.type === 'line'), () => assembly.parts.filter((p) => p.type === 'rgb'), () => assembly.parts.filter((p) => p.type === 'knob' || p.type === 'joystick' || p.type === 'moisture'),
    () => assembly.parts.filter((p) => p.type === 'relay'), () => assembly.parts.filter((p) => p.type === 'temp'), () => assembly.parts.filter((p) => p.type === 'claw'),
    () => assembly.parts.filter((p) => p.type === 'servo360' || p.type === 'stepper' || (isSlider(p.type) && p.type !== 'spring') || p.type === 'encoder'))
  const workspace = Blockly.inject('blockly-area', {
    toolbox: TOOLBOX,
    renderer: 'zelos', // rounded, Scratch-like blocks
    sounds: false, // the sound files would come from the internet
    trashcan: false,
    zoom: { wheel: true, startScale: 0.8 },
  })
  new ResizeObserver(() => { if (!panel.hidden) Blockly.svgResize(workspace) }).observe(document.getElementById('blockly-area')!)
  makeResizable(panel)
  workspace.addChangeListener(Blockly.Events.disableOrphans) // blocks outside "when program starts" turn gray and don't run
  Blockly.serialization.blocks.append({ type: 'servo_on_start', x: 24, y: 24 }, workspace) // every program starts here
  // Which motor is which: the motor a block picks lights up in the 3D view while that block is selected, when its
  // dropdown changes, and while you hover an option in the open dropdown.
  const motorsList = () => assembly.parts.filter((p) => p.type === 'motor')
  const light = (value: string | null) => highlight(value ? motorIdsOf(value, motorsList).map(Number).filter((n) => !isNaN(n)) : [])
  const selectedValue = () => (Blockly.getSelected() as Blockly.Block | null)?.getField?.('MOTOR')?.getValue() as string | null ?? null
  workspace.addChangeListener((e) => {
    if (e.type === Blockly.Events.SELECTED) light(selectedValue())
    if (e.type === Blockly.Events.BLOCK_CHANGE && (e as Blockly.Events.BlockChange).name === 'MOTOR') light((e as Blockly.Events.BlockChange).newValue as string)
  })
  addEventListener('pointerover', (e) => {
    const item = (e.target as Element).closest?.('.blocklyDropDownDiv .blocklyMenuItem')
    if (!item) return
    const text = item.textContent ?? ''
    light(text === 'All motors' ? 'all' : (text.match(/#(\d+)/)?.[1] ?? null))
  })
  addEventListener('pointerout', (e) => { if ((e.target as Element).closest?.('.blocklyDropDownDiv .blocklyMenuItem')) light(selectedValue()) })

  const reference = setupCodeReference(assembly, () => language, () => (language === 'python' ? pyEditor : language === 'javascript' ? jsEditor : null))
  const blocksAsPython = () => pythonGenerator.workspaceToCode(workspace)
  workspace.addChangeListener(() => { if (language === 'blocks') pythonView.textContent = blocksAsPython() })

  // Language tabs.
  const tabs = document.querySelectorAll<HTMLButtonElement>('#code-tabs [data-lang]')
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.lang as Language
    // First visit to JavaScript: start from the blocks' code, so students see what their blocks became.
    if (next === 'javascript' && !jsEditor.value) {
      const fromBlocks = javascriptGenerator.workspaceToCode(workspace).trim()
      jsEditor.value = fromBlocks ? `// Made from your blocks:\n${fromBlocks}\n` : JS_STARTER
    }
    if (next === 'python' && !pyEditor.value) {
      const fromBlocks = blocksAsPython().trim()
      pyEditor.value = fromBlocks ? `# Made from your blocks:\n${fromBlocks}\n` : PY_STARTER
    }
    language = next
    tabs.forEach((t) => t.classList.toggle('active', t === tab))
    document.getElementById('blocks-view')!.hidden = next !== 'blocks'
    jsEditor.hidden = next !== 'javascript'
    pyEditor.hidden = next !== 'python'
    if (next === 'blocks') Blockly.svgResize(workspace)
    reference.refresh()
  }))
  // Tab key inserts spaces in the editors instead of jumping to the next button (Python indents by 4, as is usual).
  for (const [editor, indent] of [[jsEditor, '  '], [pyEditor, '    ']] as const) {
    editor.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return
      e.preventDefault()
      editor.setRangeText(indent, editor.selectionStart, editor.selectionEnd, 'end')
    })
  }

  const setRunning = (on: boolean) => { runButton.innerHTML = on ? `${ICONS.stop} Stop program` : `${ICONS.play} Run`; runButton.classList.toggle('running', on) }
  setRunning(false)
  runButton.addEventListener('click', () => {
    if (runner.running) { runner.stop(); setRunning(false); codeLog('Stopped.', 'info'); return }
    if (!assembly.parts.some((p) => p.type === 'pi')) {
      codeLog('Add a Servo Pi first: it is the computer that runs your program.', 'error')
      return
    }
    if (language === 'blocks' && !workspace.getBlocksByType('servo_on_start').some((b) => b.getInputTargetBlock('DO'))) {
      codeLog('Nothing to run yet: snap your blocks inside "when program starts" (Start category).', 'error')
      return
    }
    const noPower = powerProblem()
    if (noPower) { codeLog(noPower, 'error'); return }
    const code = language === 'blocks' ? javascriptGenerator.workspaceToCode(workspace) : language === 'python' ? pyEditor.value : jsEditor.value
    output.replaceChildren()
    startPhysics()
    setRunning(true)
    codeLog(language === 'python' ? 'Starting Python…' : 'Running…', 'info')
    for (const m of assembly.parts) {
      if (m.type === 'motor' && !assembly.wheelsTurnedBy(m.id).length) codeLog(`Gear Motor #${m.id} has no wheel. Put one on its shaft.`, 'error')
      if (hasHorn(m.type) && assembly.jammedServos().includes(m)) codeLog(`${CATALOG[m.type].name} #${m.id} is stuck: what's on its horn touches other parts.`, 'error')
      if (m.type === 'motor' && !assembly.isPlugged(m)) codeLog(`Gear Motor #${m.id} has a loose wire. Click the plug, then where it goes.`, 'error')
    }
    runner.run(code, {
      print: (text) => codeLog(text),
      error: (text) => { setRunning(false); codeLog(text, 'error') },
      done: () => { setRunning(false); codeLog('Program finished. Press Stop to stop the motors.', 'info') },
    }, language === 'python' ? 'python' : 'javascript')
  })

  /** The program, for saving: the blocks, the JavaScript, and which one is open. */
  const code: CodeStore = {
    get: () => ({ language, blocks: Blockly.serialization.workspaces.save(workspace), javascript: jsEditor.value, python: pyEditor.value }),
    set(c) {
      let problem: string | null = null
      workspace.clear()
      try { if (c.blocks) Blockly.serialization.workspaces.load(c.blocks, workspace) } catch {
        workspace.clear()
        problem = "The blocks couldn't be read. The parts and other code are fine."
      }
      if (!workspace.getBlocksByType('servo_on_start').length) Blockly.serialization.blocks.append({ type: 'servo_on_start', x: 24, y: 24 }, workspace)
      jsEditor.value = c.javascript
      pyEditor.value = c.python
      document.querySelector<HTMLButtonElement>(`#code-tabs [data-lang=${c.language}]`)!.click()
      output.replaceChildren()
      return problem
    },
  }
  return { workspace, code }
}

/** Reads and replaces the program (see SaveFile). set returns a message if part of it couldn't be read. */
export interface CodeStore { get(): SaveFile['code']; set(code: SaveFile['code']): string | null }

/** Adds a line to the code panel's output: something the program printed, a note, or an error. */
export function codeLog(text: string, kind: 'info' | 'error' | 'print' = 'print'): void {
  const output = document.getElementById('code-output')!
  output.append(Object.assign(document.createElement('div'), { className: kind, textContent: text }))
  output.scrollTop = output.scrollHeight
}

const WIDTH_KEY = 'servo.codePanelWidth' // remembered between sessions, on this computer

/** Drag the panel's left edge to make it wider or narrower (double-click the edge to reset). */
function makeResizable(panel: HTMLElement): void {
  const handle = Object.assign(document.createElement('div'), { className: 'resize-handle', title: 'Drag to resize the code panel (double-click to reset)' })
  panel.prepend(handle)
  const setWidth = (px: number) => {
    const w = Math.round(Math.max(320, Math.min(px, innerWidth - 560))) // always leave room for the parts list and the 3D view
    panel.style.width = `${w}px`
    return w
  }
  const saved = Number(localStorage.getItem(WIDTH_KEY))
  if (saved) setWidth(saved)
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    handle.setPointerCapture(e.pointerId)
    const startX = e.clientX, startW = panel.offsetWidth
    document.body.classList.add('resizing')
    const move = (m: PointerEvent) => setWidth(startW + startX - m.clientX)
    const up = () => {
      handle.removeEventListener('pointermove', move)
      document.body.classList.remove('resizing')
      localStorage.setItem(WIDTH_KEY, String(panel.offsetWidth))
    }
    handle.addEventListener('pointermove', move)
    // fires on release, and also when the drag is cut short (panel closed, window lost focus), so the cursor never stays stuck
    handle.addEventListener('lostpointercapture', up, { once: true })
  })
  handle.addEventListener('dblclick', () => { panel.style.width = ''; localStorage.removeItem(WIDTH_KEY) })
}

/** Called when physics stops: a program can't keep running without its robot. */
export function resetRunButton(): void {
  const b = document.getElementById('run-code')!
  b.innerHTML = `${ICONS.play} Run`
  b.classList.remove('running')
}

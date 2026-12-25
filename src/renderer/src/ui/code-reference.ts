import { REFERENCE, buildLines } from '../coding/reference'
import type { Assembly } from '../parts/assembly'

/**
 * 📖 Commands: a list over the code panel of every command, in the language open (blocks show Python: it's what they
 * become). "In your build" comes first: a line for each part, with its real pins. Insert puts an example where the cursor
 * is (and its import line at the top, if the program doesn't have it yet).
 */
export function setupCodeReference(assembly: Assembly, language: () => 'blocks' | 'python' | 'javascript', editor: () => HTMLTextAreaElement | null): { refresh: () => void } {
  const panel = document.getElementById('code-ref')!
  const toggle = document.getElementById('code-ref-toggle')!
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

  function insert(code: string, pyImport?: string): void {
    const box = editor()
    if (!box) return
    box.focus()
    box.setRangeText(`${code}\n`, box.selectionStart, box.selectionEnd, 'end')
    if (pyImport && language() === 'python' && !box.value.split('\n').includes(pyImport)) {
      const at = box.selectionStart
      box.value = `${pyImport}\n${box.value}`
      box.selectionStart = box.selectionEnd = at + pyImport.length + 1
    }
    box.dispatchEvent(new Event('input'))
    show(false)
  }

  function example(code: string, pyImport?: string): HTMLElement {
    const row = el('div', 'ref-code')
    row.append(el('pre', '', code))
    if (language() !== 'blocks') {
      const b = el('button', 'ref-insert', 'Insert')
      b.title = 'Put this into your program where the cursor is'
      b.addEventListener('click', () => insert(code, pyImport))
      row.append(b)
    }
    return row
  }

  function render(): void {
    const python = language() !== 'javascript'
    const head = el('div', 'ref-head')
    const close = el('button', 'icon-button', '×')
    close.title = 'Close the command list'
    close.addEventListener('click', () => show(false))
    head.append(el('h3', '', python ? 'Python commands' : 'JavaScript commands'), close)
    const body: HTMLElement[] = [head]
    if (language() === 'blocks') body.push(el('p', 'ref-note', 'Your blocks become this Python (see "Show as Python" below them). To type code yourself, pick the Python tab.'))
    const lines = buildLines(assembly, python)
    const mine = el('section', 'ref-section')
    mine.append(el('h4', '', 'In your build'))
    if (!lines.length) mine.append(el('p', 'ref-note', 'Add parts with pins (a Motor, LED, Button, Servo Motor, sensor…) and the line to use each one shows here, with its real pin numbers.'))
    for (const l of lines) {
      const c = el('div', 'ref-command')
      c.append(el('div', 'ref-title', l.part), example(l.code, l.pyImport))
      mine.append(c)
    }
    body.push(mine)
    for (const s of REFERENCE) {
      const section = el('section', 'ref-section')
      section.append(el('h4', '', s.title))
      for (const c of s.commands) {
        const box = el('div', 'ref-command')
        box.append(el('div', 'ref-title', c.title), el('p', 'ref-about', c.about), example(python ? c.py : c.js, python ? c.pyImport : undefined))
        section.append(box)
      }
      body.push(section)
    }
    if (python) body.push(el('p', 'ref-note', 'Python cares about spaces: the lines inside an if, a loop or a def start 4 spaces in (press Tab). The pins in these examples are made up: use the ones from "In your build".'))
    panel.replaceChildren(...body)
  }

  function show(on: boolean): void {
    panel.hidden = !on
    toggle.classList.toggle('active', on)
    if (on) {
      panel.style.top = `${document.getElementById('code-head')!.offsetHeight}px`
      render()
    }
  }
  toggle.addEventListener('click', () => show(panel.hidden === true))
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) show(false) })
  return { refresh: () => { if (!panel.hidden) render() } } // the language changed
}

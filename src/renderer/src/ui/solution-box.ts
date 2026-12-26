import type { Solution } from '../missions/story'

/**
 * 💡 Solution, at the bottom of a story's or lesson's card: closed until clicked (try it yourself first!). Open, it says what
 * to build (the build shows it as holograms) and gives a Python program with the build's own pins, which "Use this code"
 * puts in the Python tab.
 */
export function solutionBox(get: () => Solution, use: (python: string) => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const box = el('details', 'mp-solution')
  const build = el('p', 'mp-brief'), code = el('pre', 'sol-code'), button = el('button', 'pill', 'Use this code')
  box.append(el('summary', '', '💡 Solution'), build, code, button)
  button.addEventListener('click', () => use(get().python))
  /** Fills it in again: the pins follow the build, so it changes as parts are added. */
  function refresh(): void {
    if (!box.open) return
    const s = get()
    if (build.textContent !== s.build) build.textContent = s.build
    if (code.textContent !== s.python) code.textContent = s.python
  }
  box.addEventListener('toggle', refresh)
  return { el: box, isOpen: () => box.open, refresh, close: () => { box.open = false } }
}

/** Asks before "Use this code" replaces a program the student wrote. Resolves true to go ahead. */
export function askToReplace(): Promise<boolean> {
  const d = Object.assign(document.createElement('dialog'), { className: 'confirm' })
  const row = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
  const keep = Object.assign(document.createElement('button'), { textContent: 'Keep my code' })
  const replace = Object.assign(document.createElement('button'), { textContent: 'Replace it', className: 'primary' })
  row.append(keep, replace)
  d.append(Object.assign(document.createElement('h3'), { textContent: 'Replace your Python code?' }),
    Object.assign(document.createElement('p'), { textContent: 'The solution goes in the Python tab instead of the code there now. Your blocks and JavaScript stay.' }), row)
  document.body.append(d)
  d.showModal()
  return new Promise((done) => {
    keep.addEventListener('click', () => d.close())
    replace.addEventListener('click', () => { d.returnValue = 'yes'; d.close() })
    d.addEventListener('close', () => { done(d.returnValue === 'yes'); d.remove() })
  })
}

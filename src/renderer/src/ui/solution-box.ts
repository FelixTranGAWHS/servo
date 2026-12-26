import type { Blk, Solution } from '../missions/story'

/**
 * 💡 Solution, at the bottom of a story's or lesson's card: hidden until the card's small 💡 Hint button is on (try it yourself first!). Open, the build shows
 * the parts as holograms, and "Show me the blocks" puts the program in the Blocks tab (once the parts are there to point at).
 */
export function solutionBox(get: () => Solution, use: (blocks: Blk[]) => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const box = el('details', 'mp-solution')
  const build = el('p', 'mp-brief'), button = el('button', 'pill', '')
  box.append(el('summary', '', '💡 Solution'), build, button)
  box.hidden = true
  const hint = el('button', 'hint-btn', '💡 Hint')
  hint.title = 'Show hints and the solution'
  /** Hints on or off. Off also closes the solution, so its holograms go away. */
  function showHint(v: boolean): void { box.hidden = !v; if (!v) box.open = false; hint.classList.toggle('on', v) }
  hint.addEventListener('click', () => showHint(!hint.classList.contains('on')))
  button.addEventListener('click', () => { const b = get().blocks; if (b) use(b) })
  /** Fills it in again: it follows the build (the button waits for the parts). */
  function refresh(): void {
    if (!box.open) return
    const s = get(), ready = !!s.blocks, label = ready ? 'Show me the blocks' : 'Add the blue parts first'
    if (build.textContent !== s.build) build.textContent = s.build
    if (button.textContent !== label) { button.textContent = label; button.disabled = !ready }
  }
  box.addEventListener('toggle', refresh)
  return { el: box, hint, isOpen: () => box.open, hinting: () => !box.hidden, showHint, refresh }
}

/** A solution's blocks as a Blockly save, all under one "when program starts". */
export function toBlockly(blocks: Blk[]): object {
  const one = (b: Blk): object => ({
    type: b.type, ...(b.fields ? { fields: b.fields } : {}),
    ...(b.inputs ? { inputs: Object.fromEntries(Object.entries(b.inputs).map(([k, v]) => [k, Array.isArray(v) ? chain(v) : { block: one(v) }])) } : {}),
  })
  const chain = (list: Blk[]): object | undefined => list.length ? { block: { ...one(list[0]), ...(list.length > 1 ? { next: chain(list.slice(1)) } : {}) } } : undefined
  return { blocks: { languageVersion: 0, blocks: [{ type: 'servo_on_start', x: 24, y: 24, inputs: { DO: chain(blocks) } }] } }
}

/** Asks before the solution replaces blocks the student made. Resolves true to go ahead. */
export function askToReplace(): Promise<boolean> {
  const d = Object.assign(document.createElement('dialog'), { className: 'confirm' })
  const row = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
  const keep = Object.assign(document.createElement('button'), { textContent: 'Keep mine' })
  const replace = Object.assign(document.createElement('button'), { textContent: 'Replace', className: 'primary' })
  row.append(keep, replace)
  d.append(Object.assign(document.createElement('h3'), { textContent: 'Replace your blocks?' }), row)
  document.body.append(d)
  d.showModal()
  return new Promise((done) => {
    keep.addEventListener('click', () => d.close())
    replace.addEventListener('click', () => { d.returnValue = 'yes'; d.close() })
    d.addEventListener('close', () => { done(d.returnValue === 'yes'); d.remove() })
  })
}

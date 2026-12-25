import type { Assembly } from '../parts/assembly'
import type { History } from '../parts/history'
import { CATALOG, partSize } from '../parts/catalog'
import { FILE_VERSION, parseSave, type SaveFile } from '../parts/save-file'
import { openText, saveText, type OpenedFile } from '../platform'
import type { BuildTool } from './build-tool'
import type { CodeStore } from './code-panel'

// Starter builds that come with Servo (src/starters/*.servo), shown in Starters ▾. Teachers make more by saving a build.
const STARTERS = Object.entries(import.meta.glob('../starters/*.servo', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
  .map(([path, text]) => ({ title: path.split('/').pop()!.replace('.servo', '').replace(/^\d+-/, '').replace(/-/g, ' '), text }))

const sizeOf = (type: string) => (type in CATALOG ? partSize(type as keyof typeof CATALOG) : null)

/**
 * Open, Save and Starters, at the top left. The window title shows the file's name, with a dot while there are changes
 * not saved yet; Servo asks before throwing those away (opening another build, or closing the window).
 */
export function setupFileMenu(deps: {
  assembly: Assembly; tool: BuildTool; history: History; code: CodeStore
  power: { unlimited(): boolean; setUnlimited(on: boolean): void }
  mission: { on(): boolean; set(on: boolean): void }
  /** Stops Play, if it's on: a build is only opened or changed while building. */
  stopPlay(): void
  /** After a build is opened: redraw what shows it (menus, tree). */
  opened(): void
}) {
  const { assembly, tool, history, code, power } = deps
  let file: OpenedFile | null = null
  const current = (): SaveFile => ({ servo: FILE_VERSION, build: assembly.snapshot(), code: code.get(), unlimitedPower: power.unlimited(), ...(deps.mission.on() ? { mission: 'delivery' as const } : {}) })
  const key = () => JSON.stringify(current())
  let saved = key()
  const dirty = () => key() !== saved
  const name = () => file?.name.replace(/\.servo$/, '') ?? 'Untitled'

  // shortcut: checks for changes once a second instead of on every edit; fine for the title dot, as the checks before Open and close are exact.
  const title = () => { document.title = `${name()}${dirty() ? ' •' : ''} — Servo` }
  setInterval(title, 1000)
  title()

  /**
   * A small dialog (the same look as the delete question): a message, and buttons. Resolves with the button pressed
   * (the last one is the main one); Esc picks the first.
   */
  function dialog(heading: string, message: string, buttons: string[]): Promise<number> {
    const d = Object.assign(document.createElement('dialog'), { className: 'confirm' })
    const row = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
    d.append(Object.assign(document.createElement('h3'), { textContent: heading }), Object.assign(document.createElement('p'), { textContent: message }), row)
    return new Promise((resolve) => {
      buttons.forEach((label, i) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, className: i === buttons.length - 1 && buttons.length > 1 ? 'danger' : '' })
        b.addEventListener('click', () => d.close(String(i)))
        row.append(b)
      })
      d.addEventListener('close', () => { resolve(Number(d.returnValue || 0)); d.remove() })
      document.body.append(d)
      d.showModal()
      ;(row.firstElementChild as HTMLElement).focus() // Enter mustn't throw work away by accident
    })
  }
  const tell = (message: string) => { dialog('Servo', message, ['OK']) }
  /** True if it's fine to replace the build: nothing unsaved, or the student says to go ahead. */
  const mayReplace = async () => !dirty() || (await dialog(`${name()} isn't saved`, "Its latest changes will be lost if you open another build. Save first with Save (Ctrl+S).", ['Keep editing', 'Open anyway'])) === 1

  function load(f: SaveFile, from: OpenedFile | null): void {
    deps.stopPlay()
    for (const id of tool.hiddenIds()) tool.setHidden(id, false) // hidden parts belong to the old build
    tool.select([])
    assembly.load(f.build)
    tool.reload()
    history.reset() // undo mustn't bring the old build back
    power.setUnlimited(f.unlimitedPower)
    deps.mission.set(f.mission === 'delivery')
    const problem = code.set(f.code)
    file = from
    saved = key()
    title()
    deps.opened()
    if (problem) tell(problem)
  }

  async function save(as = false): Promise<void> {
    try {
      const to = await saveText(JSON.stringify(current(), null, 1), file?.name ?? 'my-robot.servo', as ? undefined : file?.handle)
      if (!to) return
      file = to
      saved = key()
      title()
    } catch (e) {
      tell(`Couldn't save: ${(e instanceof Error ? e.message : String(e)).replace(/\.$/, '')}. Try Save as (Ctrl+Shift+S) and pick another folder.`)
    }
  }

  async function open(): Promise<void> {
    if (!(await mayReplace())) return
    try {
      const got = await openText()
      if (!got) return
      const f = parseSave(got.text, sizeOf)
      if (typeof f === 'string') { tell(`${got.name}: ${f}`); return }
      load(f, got)
    } catch (e) {
      tell(`Couldn't open it: ${(e instanceof Error ? e.message : String(e)).replace(/\.$/, '')}`)
    }
  }

  // Starters ▾ lists the starter builds; one opens as Untitled, so saving it never changes the starter itself.
  const menu = document.getElementById('starter-menu')!
  for (const s of STARTERS) {
    const b = Object.assign(document.createElement('button'), { textContent: s.title[0].toUpperCase() + s.title.slice(1) })
    b.addEventListener('click', async () => {
      menu.hidden = true
      if (!(await mayReplace())) return
      const f = parseSave(s.text, sizeOf)
      if (typeof f === 'string') tell(`The starter "${s.title}" is damaged: ${f}`)
      else load(f, null)
    })
    menu.append(b)
  }
  const startersButton = document.getElementById('starters')!
  startersButton.addEventListener('click', () => {
    menu.hidden = !menu.hidden
    const r = startersButton.getBoundingClientRect()
    Object.assign(menu.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` })
  })
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target as Node) && !startersButton.contains(e.target as Node)) menu.hidden = true })
  document.getElementById('open')!.addEventListener('click', open)
  document.getElementById('save')!.addEventListener('click', () => save())

  // Closing the window with unsaved changes asks first (Electron shows the question: see src/main). Not in dev, where every
  // code change reloads the page.
  addEventListener('beforeunload', (e) => { if (!import.meta.env.DEV && dirty()) e.preventDefault() })

  return {
    save, open,
    /** After everything was deleted: the next Save asks for a new file, so it can't overwrite the saved build with nothing. */
    forgetIfEmpty(): void { if (!assembly.parts.length) { file = null; saved = key(); title() } }, // Clear all is a deliberate fresh start
    /** For tests and starter-making in dev: the build as a .servo file, and opening one from text. */
    text: () => JSON.stringify(current(), null, 1),
    openText(text: string): string | null { const f = parseSave(text, sizeOf); if (typeof f === 'string') return f; load(f, null); return null },
  }
}

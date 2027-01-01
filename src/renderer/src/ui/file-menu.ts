import type { Prop } from '../missions/course'
import type { Assembly } from '../parts/assembly'
import type { History } from '../parts/history'
import { CATALOG, partSize } from '../parts/catalog'
import { FILE_VERSION, parseSave, type MissionId, type SaveFile } from '../parts/save-file'
import { openText, saveText, type OpenedFile } from '../platform'
import type { BuildTool } from './build-tool'
import type { CodeStore } from './code-panel'
import { showGallery } from './gallery'
import { recentBuilds, rememberBuild } from './recent-builds'

// Starter builds that come with Servo (src/starters/*.servo, each with a .jpg picture), shown in File ▸ Starters. Teachers
// make more by saving a build.
const PICTURES = import.meta.glob('../starters/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>
const STARTERS = Object.entries(import.meta.glob('../starters/*.servo', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)
  .map(([path, text]) => ({ title: path.split('/').pop()!.replace('.servo', '').replace(/^\d+-/, '').replace(/-/g, ' '), text, thumb: PICTURES[path.replace(/\.servo$/, '.jpg')] }))

const AUTOSAVE_MINUTES = 10
/** Where the build is kept when Servo closes, for the main menu's Continue. */
const LAST_KEY = 'servo.last'
/** The build Servo closed with (the main menu's Continue). */
export interface LastBuild { name: string; file?: string; mission?: MissionId; text: string; thumb: string; savedAt: number }
export const when = (t: number) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const sizeOf = (type: string) => (type in CATALOG ? partSize(type as keyof typeof CATALOG) : null)

/**
 * The File ▾ menu at the top left: Open (a gallery of recent builds and autosaves), Save, Save as and Starters (a gallery
 * of ready-made builds). Every 10 minutes, unsaved changes are autosaved to this computer (shown in Open). The window title shows the file's name, with a dot while there are changes
 * not saved yet; Servo asks before throwing those away (opening another build, or closing the window).
 */
export function setupFileMenu(deps: {
  assembly: Assembly; tool: BuildTool; history: History; code: CodeStore
  power: { unlimited(): boolean; setUnlimited(on: boolean): void }
  mission: { current(): MissionId | null; set(id: MissionId | null): void }
  tape: { get(): [number, number][][]; set(t: [number, number][][] | undefined): void }
  course: { get(): Prop[]; set(p: Prop[] | undefined): void }
  /** Stops Play, if it's on: a build is only opened or changed while building. */
  stopPlay(): void
  /** After a build is opened: redraw what shows it (menus, tree). */
  opened(): void
  /** A small picture of the build, for Open's gallery. */
  photo(): string
  /** File ▸ Main menu. */
  home(): void
}) {
  const { assembly, tool, history, code, power } = deps
  let file: OpenedFile | null = null
  const current = (): SaveFile => ({ servo: FILE_VERSION, build: assembly.snapshot(), code: code.get(), unlimitedPower: power.unlimited(), ...(deps.mission.current() ? { mission: deps.mission.current()! } : {}), ...(deps.tape.get().length ? { tape: deps.tape.get() } : {}), ...(deps.course.get().length ? { props: deps.course.get() } : {}) })
  const key = () => JSON.stringify(current())
  let saved = key()
  const blank = current() // Servo starts empty: New build goes back to this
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
  const mayReplace = async () => !dirty() || (await dialog(`${name()} isn't saved`, "Your latest changes will be lost.", ['Keep editing', 'Open anyway'])) === 1

  function load(f: SaveFile, from: OpenedFile | null): void {
    deps.stopPlay()
    for (const id of tool.hiddenIds()) tool.setHidden(id, false) // hidden parts belong to the old build
    tool.select([])
    assembly.load(f.build)
    tool.reload()
    history.reset() // undo mustn't bring the old build back
    power.setUnlimited(f.unlimitedPower)
    deps.mission.set(f.mission ?? null)
    deps.tape.set(f.tape)
    deps.course.set(f.props)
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
      remember()
    } catch (e) {
      tell(`Couldn't save: ${(e instanceof Error ? e.message : String(e)).replace(/\.$/, '')}. Try Save as… somewhere else.`)
    }
  }

  /** Puts the open file in Open's recent builds. */
  // shortcut: recents are keyed by file name, so two files with the same name in different folders share one card; fine for a class.
  const remember = () => { if (file) rememberBuild({ id: `file:${file.name}`, name: name(), text: JSON.stringify(current()), thumb: deps.photo(), savedAt: Date.now(), handle: file.handle }).catch(() => {}) }

  /** Browse this computer: the file picker. */
  async function browse(): Promise<void> {
    if (!(await mayReplace())) return
    try {
      const got = await openText()
      if (!got) return
      const f = parseSave(got.text, sizeOf)
      if (typeof f === 'string') { tell(`${got.name}: ${f}`); return }
      load(f, got)
      remember()
    } catch (e) {
      tell(`Couldn't open it: ${(e instanceof Error ? e.message : String(e)).replace(/\.$/, '')}`)
    }
  }

  /** Open: a gallery of recent builds and autosaves, and Browse for any other file. */
  async function open(): Promise<void> {
    const builds = await recentBuilds().catch(() => [])
    showGallery('Open a build', builds.map((b) => ({
      name: b.name, thumb: b.thumb, note: `${b.autosave ? 'Autosaved' : 'Saved'} ${when(b.savedAt)}`,
      async pick() {
        if (!(await mayReplace())) return
        let text = b.text
        try { if (b.handle) text = await (await b.handle.getFile()).text() } catch { /* moved, deleted or not allowed: use the copy */ }
        const f = parseSave(text, sizeOf)
        if (typeof f === 'string') { tell(`${b.name}: ${f}`); return }
        load(f, b.autosave ? null : { name: b.id.slice('file:'.length), handle: b.handle }) // an autosave opens as Untitled, so Save asks where
        remember()
      },
    })), 'Builds you save or open will show here.', { label: 'Browse this computer…', pick: browse })
  }

  /** Starters: a gallery of ready-made builds. One opens as Untitled, so saving it never changes the starter itself. */
  function starters(): void {
    showGallery('Start from a ready-made build', STARTERS.map((st) => ({
      name: st.title[0].toUpperCase() + st.title.slice(1), thumb: st.thumb,
      async pick() {
        if (!(await mayReplace())) return
        const f = parseSave(st.text, sizeOf)
        if (typeof f === 'string') tell(`The starter "${st.title}" is damaged: ${f}`)
        else load(f, null)
      },
    })), 'No starters found.')
  }

  // File ▾: one menu for all of these.
  const menu = document.getElementById('file-menu')!
  const fileButton = document.getElementById('file')!
  const items: [string, string, () => void][] = [['Main menu', '', deps.home], ['Open…', 'Ctrl+O', open], ['Save', 'Ctrl+S', () => save()], ['Save as…', '', () => save(true)], ['Starters…', '', starters]]
  for (const [label, keys, run] of items) {
    const b = Object.assign(document.createElement('button'), { textContent: label })
    if (keys) b.append(Object.assign(document.createElement('kbd'), { textContent: keys }))
    b.addEventListener('click', () => { menu.hidden = true; run() })
    menu.append(b)
  }
  fileButton.addEventListener('click', () => {
    menu.hidden = !menu.hidden
    const r = fileButton.getBoundingClientRect()
    Object.assign(menu.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` })
  })
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target as Node) && !fileButton.contains(e.target as Node)) menu.hidden = true })

  // Autosave: a copy on this computer (never over the student's own file), only if something changed since the last one.
  let autosaved = saved
  setInterval(() => {
    const now = key()
    if (now === saved || now === autosaved || !assembly.parts.length) return
    autosaved = now
    rememberBuild({ id: `auto:${Date.now()}`, name: name(), text: JSON.stringify(current()), thumb: deps.photo(), savedAt: Date.now(), autosave: true }).catch(() => {})
    keepLast() // if Servo crashes, Continue still has this
  }, AUTOSAVE_MINUTES * 60_000)

  // Closing (or reloading) keeps the build on this computer, for Continue. localStorage, as it writes at once: the database may not finish in time.
  function keepLast(): void {
    if (!assembly.parts.length) return // an empty screen isn't worth going back to: keep the one before
    const last: LastBuild = { name: name(), file: file?.name, mission: deps.mission.current() ?? undefined, text: JSON.stringify(current()), thumb: deps.photo(), savedAt: Date.now() }
    try { localStorage.setItem(LAST_KEY, JSON.stringify(last)) } catch { /* full: Open's autosaves still have it */ }
  }
  addEventListener('pagehide', keepLast)
  const lastBuild = (): LastBuild | null => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as LastBuild | null } catch { return null } }

  // Closing the window with unsaved changes asks first (Electron shows the question: see src/main). Not in dev, where every
  // code change reloads the page.
  addEventListener('beforeunload', (e) => { if (!import.meta.env.DEV && dirty()) e.preventDefault() })

  return {
    save, open, starters, lastBuild,
    /** New build: an empty floor. False if the student kept their unsaved work. */
    async fresh(): Promise<boolean> { if (!(await mayReplace())) return false; load(blank, null); return true },
    /** Continue: the build Servo closed with, still linked to its file (so Save goes back to it) if it was one. */
    async resume(): Promise<boolean> {
      const last = lastBuild()
      if (!last || !(await mayReplace())) return false
      const f = parseSave(last.text, sizeOf)
      if (typeof f === 'string') { tell(`${last.name}: ${f}`); return false }
      const recent = last.file ? (await recentBuilds().catch(() => [])).find((b) => b.id === `file:${last.file}`) : undefined
      load(f, last.file ? { name: last.file, handle: recent?.handle } : null)
      if (!last.file) { saved = ''; title() } // never saved to a file: it counts as unsaved, so New build or closing asks first
      return true
    },
    /** After everything was deleted: the next Save asks for a new file, so it can't overwrite the saved build with nothing. */
    forgetIfEmpty(): void { if (!assembly.parts.length) { file = null; saved = key(); title() } }, // Clear all is a deliberate fresh start
    /** For tests and starter-making in dev: the build as a .servo file, and opening one from text. */
    text: () => JSON.stringify(current(), null, 1),
    photo: deps.photo,
    openText(text: string): string | null { const f = parseSave(text, sizeOf); if (typeof f === 'string') return f; load(f, null); return null },
  }
}

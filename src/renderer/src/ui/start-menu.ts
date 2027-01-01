import { when, type LastBuild } from './file-menu'
import { createShowcase } from './showcase-view'

const SKIP_KEY = 'servo.skipMenu'
const TAGLINE = 'Build it, wire it, code it.'

/**
 * The main menu: shown when Servo opens (and from the logo, or File ▸ Main menu). Servo's name top left, a list of what to
 * do below it (one line each), and a robot on the right to drag around, with a line about the choice under the mouse. A
 * choice that opens a list (Open file, Missions, Starters) opens it over the menu; the menu goes only once something is
 * picked (main.ts calls hide). A tick skips it next time, straight to the last build.
 */
export function createStartMenu(deps: {
  last(): LastBuild | null
  resume(): void; fresh(): void; tutorial(): void; missions(): void; starters(): void; open(): void
  /** Never started the tutorial: it gets a "Start here" badge. */
  firstTime(): boolean
  /** The menu has gone and the build shows: the camera flies in. */
  entered(): void
}) {
  let leaving = false, open: HTMLDialogElement | null = null, showcase: ReturnType<typeof createShowcase> | null = null
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

  function show(): void {
    if (open) return
    const d = el('dialog', 'start-menu'), list = el('nav', 'sm-list'), last = deps.last()
    const caption = el('p', 'sm-caption', TAGLINE)
    const item = (label: string, about: string, run: () => void, badge = '') => {
      const b = el('button', 'sm-item', label)
      if (badge) b.append(el('span', 'sm-badge', badge))
      const tell = () => (caption.textContent = about)
      b.addEventListener('pointerenter', tell)
      b.addEventListener('focus', tell)
      b.addEventListener('click', run)
      list.append(b)
    }
    if (last) item('Continue', `${last.name}, last opened ${when(last.savedAt)}`, deps.resume)
    item('New build', 'An empty floor: build anything.', deps.fresh)
    item('Tutorial', 'Build and code your first robot, step by step.', deps.tutorial, deps.firstTime() ? 'Start here' : '')
    item('Missions and scenarios', 'A problem to solve with a build and code.', deps.missions)
    item('Starters', 'Ready-made builds to try and change.', deps.starters)
    item('Open file', 'A build you or your teacher saved.', deps.open)
    list.addEventListener('pointerleave', () => (caption.textContent = TAGLINE))

    const left = el('div', 'sm-left'), title = el('h1', 'sm-title')
    title.append(document.querySelector('#home svg')!.cloneNode(true), 'Servo')
    const skip = el('label', 'sm-skip'), tick = Object.assign(el('input'), { type: 'checkbox', checked: localStorage.getItem(SKIP_KEY) === '1' })
    tick.addEventListener('change', () => localStorage.setItem(SKIP_KEY, tick.checked ? '1' : '0'))
    skip.append(tick, ' Next time, skip this menu and open my last build')
    left.append(title, list, skip)
    const right = el('figure', 'sm-right')
    showcase ??= createShowcase() // built the first time: it's a whole second 3D view
    right.append(showcase.el, caption)
    showcase.run(true)
    d.append(left, right)
    d.addEventListener('close', () => { showcase?.run(false); d.remove(); open = null })
    document.body.append(d)
    d.showModal()
    open = d
    ;(list.firstElementChild as HTMLElement).focus()
  }

  return {
    show,
    /**
     * Something was picked (a build opened, a mission started): back to building, through a quick loading screen (over the
     * menu, so it too is a dialog) whose bar fills while the menu closes behind it. Then the camera flies in.
     */
    hide(): void {
      if (!open || leaving) return
      leaving = true
      const warp = el('dialog', 'warp'), bar = el('div', 'warp-bar')
      bar.append(el('i'))
      warp.append(el('b', '', 'Servo'), bar)
      warp.addEventListener('cancel', (e) => e.preventDefault()) // Esc can't stop it halfway
      document.body.append(warp)
      warp.showModal()
      setTimeout(() => open?.close(), 200)
      setTimeout(() => { warp.classList.add('out'); deps.entered() }, 800)
      setTimeout(() => { warp.close(); warp.remove(); leaving = false }, 1100)
    },
    /** When Servo opens: the menu, or (if the student ticked skip and there is one) the last build. Then the loading screen fades. */
    boot(): void {
      if (localStorage.getItem(SKIP_KEY) === '1' && deps.last()) deps.resume(); else show()
      const boot = document.getElementById('boot')
      boot?.classList.add('gone')
      setTimeout(() => boot?.remove(), 400)
    },
  }
}

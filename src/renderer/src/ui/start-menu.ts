import { when, type LastBuild } from './file-menu'

const SKIP_KEY = 'servo.skipMenu'
const picture = {
  fresh: new URL('./pictures/new-build.jpg', import.meta.url).href,
  tutorial: new URL('../missions/pictures/tutorial.jpg', import.meta.url).href,
  missions: new URL('../missions/pictures/bridge.jpg', import.meta.url).href,
  starters: new URL('../starters/09-mars-rover.jpg', import.meta.url).href,
}

/**
 * The main menu: shown when Servo opens (and from the logo, or File ▸ Main menu). Big picture buttons: Continue (the build
 * Servo closed with), New build, Tutorial, Missions and scenarios, Starters, Open file. A tick skips it next time, straight
 * to the last build.
 */
export function createStartMenu(deps: {
  last(): LastBuild | null
  resume(): void; fresh(): void; tutorial(): void; missions(): void; starters(): void; open(): void
  /** Never started the tutorial: it gets a "Start here" badge. */
  firstTime(): boolean
}) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })

  function show(): void {
    const d = el('dialog', 'start-menu'), grid = el('div', 'sm-grid'), last = deps.last()
    const card = (title: string, note: string, thumb: string | null, run: () => void, badge = '') => {
      const b = el('button', 'sm-card')
      const pic = thumb ? Object.assign(el('img'), { src: thumb, alt: '' }) : el('div', 'sm-icon', '📂')
      b.append(pic, el('b', '', title), el('small', '', note))
      if (badge) b.append(el('span', 'sm-badge', badge))
      b.addEventListener('click', () => { d.close(); run() })
      grid.append(b)
    }
    if (last) card('Continue', `${last.name} · ${when(last.savedAt)}`, last.thumb, deps.resume)
    card('New build', 'An empty floor: build anything', picture.fresh, deps.fresh)
    card('Tutorial', 'Your first robot, step by step', picture.tutorial, deps.tutorial, deps.firstTime() ? 'Start here' : '')
    card('Missions and scenarios', 'A problem to solve with a build and code', picture.missions, deps.missions)
    card('Starters', 'Ready-made builds to try and change', picture.starters, deps.starters)
    card('Open file', 'A build you or your teacher saved', null, deps.open)

    const head = el('div', 'sm-head')
    head.append(document.querySelector('#home svg')!.cloneNode(true), el('h2', '', 'servo'), el('span', '', 'Build it, wire it, code it.'))
    const skip = el('label', 'sm-skip'), tick = Object.assign(el('input'), { type: 'checkbox', checked: localStorage.getItem(SKIP_KEY) === '1' })
    tick.addEventListener('change', () => localStorage.setItem(SKIP_KEY, tick.checked ? '1' : '0'))
    skip.append(tick, ' Next time, skip this menu and open my last build')
    d.append(head, grid, skip)
    d.addEventListener('close', () => d.remove())
    document.body.append(d)
    d.showModal()
    ;(grid.firstElementChild as HTMLElement).focus()
  }

  return {
    show,
    /** When Servo opens: the menu, or (if the student ticked skip and there is one) the last build. */
    boot(): void { if (localStorage.getItem(SKIP_KEY) === '1' && deps.last()) deps.resume(); else show() },
  }
}

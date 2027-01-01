import { currentStep, type Lesson, type Look } from '../lessons/lessons'
import type { HoloPart } from '../missions/story'

/**
 * The tutorial's coach: a rounded box at the bottom of the 3D view with one step at a time (what to do, and how, in plain
 * words), and the button or part to click next lit up. Steps tick by themselves when Servo sees them done, or can be skipped.
 * Progress is kept on this computer (Lesson.remember), so it picks up where the student stopped.
 */
export function createTutorialCoach(lesson: Lesson, exit: () => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const box = el('div', 'coach')
  box.hidden = true
  const where = el('span', 'coach-where'), bar = el('div', 'coach-bar'), fill = el('div')
  bar.append(fill)
  const skip = el('button', 'coach-btn', 'Skip step'), leave = el('button', 'coach-btn', 'Exit tutorial'), again = el('button', 'coach-btn', 'Start over')
  const top = el('div', 'coach-top')
  top.append(where, bar, skip, again, leave)
  const recap = el('p', 'coach-recap'), title = el('h3', 'coach-title'), hint = el('p', 'coach-hint')
  box.append(top, recap, title, hint)
  document.getElementById('viewport')!.append(box)

  /** Steps done before (kept on this computer), or skipped. */
  let kept = new Set<number>()
  const load = () => { try { kept = new Set(JSON.parse(localStorage.getItem(lesson.remember!) ?? '[]') as number[]) } catch { kept = new Set() } }
  const save = () => localStorage.setItem(lesson.remember!, JSON.stringify([...kept]))
  let on = false, check = lesson.checker(), finished = false, shown = '', step = 0

  skip.addEventListener('click', () => { kept.add(step); save() })
  again.addEventListener('click', () => { kept.clear(); save(); check = lesson.checker(); finished = false })
  leave.addEventListener('click', exit)

  // The thing to click next: a blue ring that pulses. Found again only when the step's spot changes or the element goes away.
  let lit: Element | null = null, litSpec: string | null = null
  function spotlight(spec: string | null): void {
    if (spec === litSpec && (spec === null || lit?.isConnected)) return // still lit (or not found yet: look again)
    const [selector, text] = spec?.split('|') ?? []
    const found = selector ? [...document.querySelectorAll(selector)].find((e) => !text || e.textContent?.includes(text)) ?? null : null
    if (found !== lit) {
      lit?.classList.remove('coach-spot')
      found?.classList.add('coach-spot')
      found?.scrollIntoView({ block: 'nearest' })
    }
    lit = found
    litSpec = spec
  }

  function set(v: boolean): void {
    on = v
    box.hidden = !on
    document.body.classList.toggle('coaching', on) // the key hints at the bottom make room (styles.css)
    if (on) { load(); check = lesson.checker(); finished = false; shown = '' } else spotlight(null)
  }

  function update(look: Look): void {
    if (!on) return
    const done = check(look).map((d, i) => d || kept.has(i))
    finished ||= done.every(Boolean)
    const now = finished ? done.length : currentStep(done)
    if ([...Array(now).keys()].some((i) => !kept.has(i))) { for (let i = 0; i < now; i++) kept.add(i); save() } // a step done in order stays done
    if (now > step && shown) { box.classList.remove('coach-ok'); void box.offsetWidth; box.classList.add('coach-ok') } // a green flash: done!
    step = now
    spotlight(finished ? null : lesson.steps[now].spot?.(look) ?? null)
    if (String(now) === shown) return
    shown = String(now)
    const chapters = lesson.chapters ?? [], k = chapters.filter((c) => c.from <= now).length - 1
    where.textContent = finished ? 'Finished' : `${k < 0 ? '' : `${chapters[k].title} · `}Step ${now + 1} of ${done.length}`
    fill.style.width = `${(100 * now) / done.length}%`
    const last = finished ? undefined : k > 0 && now === chapters[k].from ? chapters[k - 1] : undefined
    recap.hidden = !last
    recap.textContent = last ? `${last.title} done. ${last.learned}` : ''
    title.textContent = finished ? 'You built and coded your first robot!' : lesson.steps[now].title
    hint.textContent = finished ? `Try this next: ${lesson.challenge}` : lesson.steps[now].hint
    skip.hidden = finished
    again.hidden = !finished
  }

  return {
    set, update,
    /** The step's parts as holograms, where they go. */
    holograms: (): HoloPart[] => (on && !finished ? lesson.steps[step]?.holo ?? [] : []),
  }
}

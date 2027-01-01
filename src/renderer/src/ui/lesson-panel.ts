import { currentStep, type Lesson, type Look } from '../lessons/lessons'
import type { HoloPart, PartOf, Solution } from '../missions/story'
import { solutionBox } from './solution-box'

/**
 * A guided lesson's card (⚑ Mission ▸ Lesson, top left of the 3D view): its steps with a tick each, the step to do now
 * opened up with how to do it once 💡 Hint is on. Steps tick by themselves when Servo sees them done; nothing to click.
 * A long one (the tutorial, Lesson.remember) keeps its progress on this computer, shows its hints without 💡 Hint, lets a
 * step be skipped, and lists only the steps round the current one.
 */
export function createLessonPanel(lesson: Lesson, partOf: PartOf, useSolution: (s: Solution) => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const guide = !!lesson.remember
  const panel = el('div', `mission-panel lesson-panel${guide ? ' guide' : ''}`)
  panel.hidden = true
  const progress = el('span', 'pm-battery')
  /** Steps done before (the tutorial's, kept on this computer), or skipped. */
  let kept = new Set<number>()
  const load = () => { try { kept = new Set(JSON.parse(localStorage.getItem(lesson.remember!) ?? '[]') as number[]) } catch { kept = new Set() } }
  const save = () => { if (guide) localStorage.setItem(lesson.remember!, JSON.stringify([...kept])) }
  const rows = lesson.steps.map((s, i) => {
    const row = el('div', 'lp-step'), goal = el('div', 'mp-goal')
    goal.append(el('span', 'mp-tick'), el('span', '', s.title))
    row.append(goal, el('p', 'mp-brief lp-hint', s.hint))
    if (guide) {
      const skip = el('button', 'lp-skip', 'Skip')
      skip.title = 'Tick this step without doing it'
      skip.addEventListener('click', () => { kept.add(i); save(); shown = '' })
      goal.append(skip)
    }
    return row
  })
  const recap = el('p', 'lp-recap') // a chapter just done: what it taught
  const result = el('div', 'lp-done')
  result.append(el('div', 'mp-result ok', 'Lesson done! Nice work.'), el('p', 'mp-brief', `Try this next: ${lesson.challenge}`))
  if (guide) {
    const again = el('button', 'lp-skip', '↺ Start over')
    again.addEventListener('click', () => { kept.clear(); save(); check = lesson.checker(); finished = false; shown = '' })
    result.append(again)
  }
  const solution = solutionBox(() => lesson.solution(partOf), useSolution)
  const head = el('div', 'pm-head'), name = el('span', 'pm-title', `🎓 ${lesson.title}`)
  name.append(solution.hint)
  head.append(name, progress)
  panel.append(head, recap, ...rows, result, solution.el)
  document.getElementById('viewport')!.append(panel)

  let on = false, check = lesson.checker(), finished = false, shown = '', step = 0
  function set(v: boolean): void {
    on = v
    panel.hidden = !on
    if (on) { check = lesson.checker(); finished = false; shown = ''; solution.showHint(false); if (guide) load() } // a fresh start each time it's picked; the tutorial goes on where it stopped
  }
  function update(look: Look): void {
    if (!on) return
    const done = check(look).map((d, i) => d || kept.has(i))
    finished ||= done.every(Boolean) // once done it stays done, even if the build changes after
    const now = finished ? done.length : currentStep(done)
    if (guide && [...Array(now).keys()].some((i) => !kept.has(i))) { for (let i = 0; i < now; i++) kept.add(i); save() } // a step done in order stays done
    step = now
    solution.refresh()
    const key = `${now}${done.join()}`
    if (key === shown) return // only touch the page when something changed
    shown = key
    rows.forEach((row, i) => {
      row.querySelector('.mp-goal')!.classList.toggle('ok', finished || done[i])
      row.classList.toggle('now', i === now)
      row.classList.toggle('later', i > now)
      row.hidden = guide && !finished && (i < now - 1 || i > now + 3) // the tutorial's card: the last step done and the next few
    })
    const chapters = lesson.chapters ?? [], k = chapters.filter((c) => c.from <= now).length - 1
    progress.textContent = finished ? 'all done' : `${k < 0 ? '' : `${chapters[k].title} · `}step ${now + 1} of ${done.length}`
    const last = finished ? chapters.at(-1) : k > 0 && now === chapters[k].from ? chapters[k - 1] : undefined
    recap.hidden = !last
    recap.textContent = last ? `✓ ${last.title} done. ${last.learned}` : ''
    result.hidden = !finished
  }
  return {
    set, update,
    /** With 💡 Hint on (always, in the tutorial): the step's parts as holograms, where they go (and the whole build while 💡 Solution is open). */
    holograms: (): HoloPart[] => (on && (guide || solution.hinting()) ? [...(lesson.steps[step]?.holo ?? []), ...(solution.isOpen() ? lesson.solution(partOf).parts : [])] : []),
  }
}

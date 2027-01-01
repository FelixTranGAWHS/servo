import { currentStep, type Lesson, type Look } from '../lessons/lessons'
import type { HoloPart, PartOf, Solution } from '../missions/story'
import { solutionBox } from './solution-box'

/**
 * A guided lesson's card (Mission ▸ Lesson, top left of the 3D view): its steps with a tick each, the step to do now
 * opened up with how to do it once Hint is on. Steps tick by themselves when Servo sees them done; nothing to click.
 * (The tutorial has its own box at the bottom instead: ui/tutorial-coach.ts.)
 */
export function createLessonPanel(lesson: Lesson, partOf: PartOf, useSolution: (s: Solution) => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const panel = el('div', 'mission-panel lesson-panel')
  panel.hidden = true
  const progress = el('span', 'pm-battery')
  const rows = lesson.steps.map((s, i) => {
    const row = el('div', 'lp-step'), goal = el('div', 'mp-goal')
    goal.append(el('span', 'mp-tick'), el('span', '', s.title))
    row.append(goal, el('p', 'mp-brief lp-hint', s.hint))
    return row
  })
  const result = el('div', 'lp-done')
  result.append(el('div', 'mp-result ok', 'Lesson done! Nice work.'), el('p', 'mp-brief', `Try this next: ${lesson.challenge}`))
  const solution = solutionBox(() => lesson.solution(partOf), useSolution)
  const head = el('div', 'pm-head'), name = el('span', 'pm-title', lesson.title)
  name.append(solution.hint)
  head.append(name, progress)
  panel.append(head, ...rows, result, solution.el)
  document.getElementById('viewport')!.append(panel)

  let on = false, check = lesson.checker(), finished = false, shown = '', step = 0
  function set(v: boolean): void {
    on = v
    panel.hidden = !on
    if (on) { check = lesson.checker(); finished = false; shown = ''; solution.showHint(false) } // a fresh start each time it's picked
  }
  function update(look: Look): void {
    if (!on) return
    const done = check(look)
    finished ||= done.every(Boolean) // once done it stays done, even if the build changes after
    const now = finished ? done.length : currentStep(done)
    step = now
    solution.refresh()
    const key = `${now}${done.join()}`
    if (key === shown) return // only touch the page when something changed
    shown = key
    rows.forEach((row, i) => {
      row.querySelector('.mp-goal')!.classList.toggle('ok', finished || done[i])
      row.classList.toggle('now', i === now)
      row.classList.toggle('later', i > now)
    })
    progress.textContent = finished ? 'all done' : `step ${now + 1} of ${done.length}`
    result.hidden = !finished
  }
  return {
    set, update,
    /** With Hint on: the step's parts as holograms, where they go (and the whole build while Solution is open). */
    holograms: (): HoloPart[] => (on && solution.hinting() ? [...(lesson.steps[step]?.holo ?? []), ...(solution.isOpen() ? lesson.solution(partOf).parts : [])] : []),
  }
}

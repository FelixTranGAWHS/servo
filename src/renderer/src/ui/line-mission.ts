import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { COURSE, FINISH, FINISH_COLOR, TIME_LIMIT, better, fromCourse, judge, paintAt } from '../missions/line-follow'
import { tapeMaterial, tapeMeshes } from './floor-tape'

/**
 * The Line follow mission (⚑ Mission): the tape course on the floor and a card with its goals, ticked live, and the best time.
 * Like the Delivery Bot card (mission-panel.ts), and it uses the same styles.
 */
export function createLineMission(deps: { scene: THREE.Scene; assembly: Assembly; meshes: Map<number, THREE.Object3D>; pickSensor(): void }) {
  const { assembly, meshes } = deps
  const course = new THREE.Group()
  course.add(...tapeMeshes(COURSE, tapeMaterial()))
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(FINISH.half * 2, FINISH.half * 2), new THREE.MeshStandardMaterial({ color: FINISH_COLOR, roughness: 0.9 }))
  finish.rotation.x = -Math.PI / 2
  finish.position.set(FINISH.x, 0.0004, FINISH.z)
  finish.receiveShadow = true
  finish.raycast = () => {}
  course.add(finish)
  course.visible = false
  deps.scene.add(course)

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const panel = el('div', 'mission-panel')
  panel.hidden = true
  const add = el('button', 'pill', '+ Add a Line Sensor')
  add.addEventListener('click', deps.pickSensor)
  const goal = (text: string) => { const row = el('div', 'mp-goal'); row.append(el('span', 'mp-tick'), el('span', '', text)); return row }
  const goals = [goal('Stayed on the line'), goal('Reached the green square'), goal(`In ${TIME_LIMIT} s or less`)]
  const notes = el('div', 'mp-notes'), result = el('div', 'mp-result')
  panel.append(el('div', 'pm-title', '⚑ Line follow'), el('p', 'mp-brief', 'Follow the tape to the green square. Fastest wins.'), add, ...goals, notes, result)
  document.getElementById('viewport')!.append(panel)

  let on = false, best: number | null = null, record = false
  let start: { x: number; z: number } | null = null, worst = 0, time = 0, done = false
  function set(v: boolean): void { on = v; course.visible = v; panel.hidden = !v }

  const box = new THREE.Box3(), part = new THREE.Box3(), mid = new THREE.Vector3()
  /** The robot's middle on the floor: the middle of every shown part and wheel. */
  function middle(): { x: number; z: number } | null {
    box.makeEmpty()
    for (const m of meshes.values()) if (m.visible) box.union(part.setFromObject(m))
    if (box.isEmpty()) return null
    box.getCenter(mid)
    return { x: mid.x, z: mid.z }
  }

  /** Call every frame: run is whether Play is on. */
  function update(running: boolean, dt: number): void {
    if (!on) return
    const now = middle() ?? { x: Infinity, z: Infinity }
    const sensors = assembly.parts.filter((p) => p.type === 'line').length
    add.hidden = sensors >= 2
    if (!running) { start = null; worst = 0; time = 0; done = false }
    else if (!done) {
      start ??= now
      time += dt
      worst = Math.max(worst, fromCourse(now.x, now.z))
    }
    const c = judge({ sensors, start: start ?? now, now, worst, time })
    if (running && !done && (c.finished || !c.stayed || time > TIME_LIMIT * 2)) { // the run is over: freeze it, and score it once
      done = true
      record = c.finished && c.fast && better(time, best)
      if (record) best = time
    }
    const ticks = [c.stayed, c.finished, c.fast]
    goals.forEach((g, i) => { g.classList.toggle('ok', running && ticks[i]); g.classList.toggle('bad', done && !ticks[i]) })
    notes.textContent = (running ? (done ? c.notes : []) : c.notes.filter((n) => !n.startsWith('Left') && !n.startsWith('Lost'))).join(' ')
    if (!done) { result.textContent = running ? `Running… ${time.toFixed(1)} s` : 'Press Play to start a run.'; result.className = 'mp-result'; return }
    if (!(c.finished && c.fast)) { result.textContent = 'Not this time: fix what isn’t ticked and try again.'; result.className = 'mp-result bad'; return }
    result.textContent = `Finished in ${time.toFixed(1)} s${record ? ' · new best!' : ` · best ${best!.toFixed(1)} s`}`
    result.className = 'mp-result ok'
  }

  return { on: () => on, set, update, paint: (x: number, z: number) => (on ? paintAt(x, z) : null) }
}

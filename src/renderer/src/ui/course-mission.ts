import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { patchColor, type CourseChecks, type CourseMission, type CourseRun, type Prop } from '../missions/course'
import type { Simulation } from '../physics/simulation'

/**
 * A course mission's card (⚑ Mission): it sets the course on the floor and ticks its goals live while Play runs; the
 * fastest finish is its best. Like the Line follow card (line-mission.ts), with the same styles.
 */
export function createCourseMission(deps: { scene: THREE.Scene; assembly: Assembly; meshes: Map<number, THREE.Object3D>; course(list: Prop[] | null): void; looseNow(): { x: number; z: number }[] }, def: CourseMission) {
  const { assembly, meshes } = deps
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(def.finish.half * 2, def.finish.half * 2), new THREE.MeshStandardMaterial({ color: 0x9be29b, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }))
  finish.rotation.x = -Math.PI / 2
  finish.position.set(def.finish.x, 0.0005, def.finish.z)
  finish.receiveShadow = true
  finish.raycast = () => {}
  finish.visible = false
  deps.scene.add(finish)
  // Its paint (a sumo ring, a carpet), each patch drawn a little above the one before so they never flicker.
  const paint = new THREE.Group()
  ;(def.paint ?? []).forEach((p, i) => {
    const geo = p.shape === 'circle' ? new THREE.CircleGeometry(p.size, 64) : new THREE.PlaneGeometry(p.size * 2, (p.depth ?? p.size) * 2)
    const mesh = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -4 - 4 * i }))
    mesh.position.set(p.x, 0.0003 + i * 0.0002, p.z)
    mesh.receiveShadow = true
    mesh.raycast = () => {}
    paint.add(mesh)
  })
  paint.visible = false
  deps.scene.add(paint)

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const panel = el('div', 'mission-panel')
  panel.hidden = true
  const goal = (text: string) => { const row = el('div', 'mp-goal'); row.append(el('span', 'mp-tick'), el('span', '', text)); return row }
  const goals = def.goals.map(goal)
  const notes = el('div', 'mp-notes'), result = el('div', 'mp-result')
  panel.append(el('div', 'pm-title', `⚑ ${def.title}`), el('p', 'mp-brief', def.brief), ...goals, notes, result)
  document.getElementById('viewport')!.append(panel)

  let on = false, best: number | null = null
  let run: CourseRun | null = null, done = false, last: CourseChecks | null = null
  const better = (v: number) => best === null || (def.score?.more ? v > best : v < best)
  function set(v: boolean): void { on = v; finish.visible = v && def.finish.half > 0; paint.visible = v; panel.hidden = !v; deps.course(v ? def.props : null) }

  const box = new THREE.Box3(), part = new THREE.Box3(), mid = new THREE.Vector3(), up = new THREE.Vector3()
  /**
   * The robot's middle on the floor, its lowest and highest points, and how far its first part leans (degrees; tipped past
   * 60°); wet if a part's bottom is on the floor with a corner where keepOff says no.
   */
  function where(): Pick<CourseRun, 'x' | 'z' | 'low' | 'tipped' | 'high'> & { yaw: number; tilt: number; wet: boolean } {
    box.makeEmpty()
    let wet = false
    for (const m of meshes.values()) {
      if (!m.visible) continue
      box.union(part.setFromObject(m))
      const { min, max } = part, e = 0.01 // a part must be 1 cm in: a plate at the edge that tilts a little is still on it
      if (def.keepOff && min.y < 0.004) wet ||= [[min.x + e, min.z + e], [min.x + e, max.z - e], [max.x - e, min.z + e], [max.x - e, max.z - e]].some(([x, z]) => def.keepOff!(x, z))
    }
    if (box.isEmpty()) return { x: Infinity, z: Infinity, low: 0, high: 0, tipped: false, yaw: 0, tilt: 0, wet }
    box.getCenter(mid)
    const first = assembly.parts[0] && meshes.get(assembly.parts[0].id)
    const lift = first ? up.set(0, 1, 0).applyQuaternion(first.quaternion).y : 1
    const side = first ? up.set(1, 0, 0).applyQuaternion(first.quaternion) : up.set(1, 0, 0)
    return { x: mid.x, z: mid.z, low: box.min.y, high: box.max.y, tipped: lift < 0.5, yaw: Math.atan2(-side.z, side.x), tilt: (Math.acos(Math.min(1, lift)) * 180) / Math.PI, wet }
  }

  /** Call every frame. */
  function update(sim: Simulation | null, dt: number): void {
    if (!on) return
    const distance = assembly.parts.filter((p) => p.type === 'distance').length
    if (!sim) { run = null; done = false; last = null }
    else if (!done) {
      run ??= { x: 0, z: 0, low: 0, time: 0, bumps: 0, distance, tipped: false, onTop: 0, items: [], itemsStart: deps.looseNow(), strayed: false }
      const { yaw, tilt, wet, ...at } = where()
      Object.assign(run, at, { distance, items: deps.looseNow(), encoders: assembly.parts.filter((p) => p.type === 'encoder').length, parts: assembly.parts.length, strained: sim.overloaded().length > 0 })
      run.wet ||= wet
      run.lean = Math.max(run.lean ?? 0, tilt)
      run.start ??= { x: run.x, z: run.z, yaw, high: run.high }
      if (def.wind) sim.wind = def.wind * Math.min(1, Math.max(0, run.time - 1))
      const turn = Math.abs(Math.atan2(Math.sin(yaw - (run.start.yaw ?? yaw)), Math.cos(yaw - (run.start.yaw ?? yaw))))
      run.turned = Math.max(run.turned ?? 0, (turn * 180) / Math.PI)
      if (def.stray?.(run)) run.strayed = true
      run.time += dt
      if (sim.touchingWall()) run.bumps++
      run.onTop = def.onTarget(run) ? run.onTop + dt : 0
      last = def.judge(run)
      if (last.over) {
        done = true
        if (last.finished && better(def.score?.of(run) ?? run.time)) best = def.score?.of(run) ?? run.time
      }
    }
    const c = last ?? def.judge({ x: Infinity, z: Infinity, low: 0, time: 0, bumps: 0, distance, tipped: false, onTop: 0, items: [], itemsStart: [], strayed: false })
    goals.forEach((g, i) => { g.classList.toggle('ok', !!sim && c.ticks[i]); g.classList.toggle('bad', done && !c.ticks[i]) })
    notes.textContent = (sim ? (done ? c.notes : []) : c.notes.filter((n) => n.startsWith('Add'))).join(' ')
    if (!done) { result.textContent = sim ? `Running… ${run!.time.toFixed(1)} s` : 'Press Play to start a run.'; result.className = 'mp-result'; return }
    if (!c.finished) { result.textContent = 'Not this time: fix what isn’t ticked and try again.'; result.className = 'mp-result bad'; return }
    const v = def.score?.of(run!) ?? run!.time, text = def.score?.text ?? ((t: number) => `${t.toFixed(1)} s`)
    result.textContent = `Done: ${text(v)}${best === v ? ' · best!' : ` · best ${text(best!)}`}`
    result.className = 'mp-result ok'
  }

  return { on: () => on, set, update, paint: (x: number, z: number) => (on ? patchColor(def.paint ?? [], x, z) : null) }
}

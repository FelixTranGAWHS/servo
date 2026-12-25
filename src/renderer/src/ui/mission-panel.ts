import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { partCenter } from '../parts/catalog'
import { BUDGET_MAH, LINE, PAINT, ZONE_A, ZONE_B, better, judge, paintAt, type Score, type Zone } from '../missions/delivery'

/** How long everything has to be still (s) before a run counts as finished and gets its result. */
const SETTLE = 1

/**
 * The Delivery Bot mission (⚑ Mission in the top bar, M): paints its course on the floor and shows a card with the goals,
 * ticked live while the robot runs, and the score once it comes to rest. The best score stays until Servo is closed.
 */
export function createMission(deps: { scene: THREE.Scene; assembly: Assembly; meshes: Map<number, THREE.Object3D>; pickCargo(): void }) {
  const { assembly, meshes } = deps
  const course = drawCourse()
  course.visible = false
  deps.scene.add(course)

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const toggle = document.getElementById('mission')!
  const panel = el('div', 'mission-panel')
  panel.hidden = true
  const add = el('button', 'pill', '+ Add a Cargo Box')
  add.addEventListener('click', deps.pickCargo)
  const goal = (text: string) => { const row = el('div', 'mp-goal'); row.append(el('span', 'mp-tick'), el('span', '', text)); return row }
  const goals = [goal('Cargo Box delivered to B'), goal('Stopped at the red line'), goal(`Within the power budget (${BUDGET_MAH} mAh)`)]
  const notes = el('div', 'mp-notes'), result = el('div', 'mp-result')
  panel.append(
    el('div', 'pm-title', '⚑ Delivery Bot'),
    el('p', 'mp-brief', 'Carry or push the Cargo Box from A to the yellow zone B, then stop at the red line. Fewest parts wins (the Cargo Box doesn’t count); less energy breaks a tie.'),
    add, ...goals, notes, result,
  )
  document.getElementById('viewport')!.append(panel)

  let on = false, best: Score | null = null, record = false
  let moved = false, still = 0, startFront = NaN
  let final: Score | null = null // the finished run's score, fixed when it comes to rest (the Pi keeps using power after)
  function set(v: boolean): void {
    on = v
    course.visible = on
    panel.hidden = !on
    toggle.classList.toggle('active', on)
  }
  toggle.addEventListener('click', () => set(!on))

  const box = new THREE.Box3(), part = new THREE.Box3()
  /** How far toward B (−z) the robot and its cargo reach: the smallest z of every part and wheel. */
  function front(): number {
    box.makeEmpty()
    for (const m of meshes.values()) if (m.visible) box.union(part.setFromObject(m))
    return box.isEmpty() ? Infinity : box.min.z
  }

  /** Call every frame: run is the Play state (null while building). */
  function update(run: { fastest: number; usedMah: number; unlimited: boolean } | null, dt: number): void {
    if (!on) return
    if (!run) { moved = false; still = 0; final = null; startFront = NaN }
    const c = assembly.parts.find((p) => p.type === 'cargo')
    const m = c && meshes.get(c.id)
    const home = c && partCenter(c)
    const f = front()
    const checks = judge({
      cargo: m && home ? { x: m.position.x, z: m.position.z, startX: home.x, startZ: home.z } : null,
      front: f, moving: !run || run.fastest > 0.01, usedMah: run?.usedMah ?? 0, unlimited: run?.unlimited ?? false,
    })
    // A run starts when the robot has gone 2 cm: not when it settles onto the floor at Play, or while Python is loading.
    if (run) { if (isNaN(startFront)) startFront = f; if (Math.abs(f - startFront) > 0.02) moved = true; still = run.fastest > 0.01 ? 0 : still + dt }
    if (still === 0) final = null // moving again: the run isn't over
    const done = !!run && moved && still >= SETTLE
    add.hidden = !!c
    ;[checks.delivered, checks.stopped, checks.budget].forEach((ok, i) => {
      goals[i].classList.toggle('ok', !!run && ok)
      goals[i].classList.toggle('bad', done && !ok)
    })
    // Building: only setup problems. Running: nothing until the run is over (a robot waiting to start isn't "short").
    notes.textContent = (done ? checks.notes : run ? [] : checks.notes.filter((n) => !n.startsWith('Your robot'))).join(' ')
    if (!done) { result.textContent = run ? 'Running…' : 'Press Play to start a run.'; result.className = 'mp-result'; return }
    if (!(checks.delivered && checks.stopped && checks.budget)) { result.textContent = 'Not this time: fix what isn’t ticked and try again.'; result.className = 'mp-result bad'; return }
    if (!final) {
      final = { parts: assembly.parts.filter((p) => p.type !== 'cargo').length + assembly.wheels.length, mah: Math.round(run!.usedMah * 100) / 100 }
      record = better(final, best)
      if (record) best = final
    }
    result.textContent = `Delivered! ${final.parts} parts · ${final.mah.toFixed(2)} mAh${record ? ' · new best!' : ` · best ${best!.parts} parts · ${best!.mah.toFixed(2)} mAh`}`
    result.className = 'mp-result ok'
  }

  return { on: () => on, set, update, paint: (x: number, z: number) => (on ? paintAt(x, z) : null) }
}

/** The course: zone A, zone B and the red line, painted just above the floor, with big letters on the zones. */
function drawCourse(): THREE.Group {
  const g = new THREE.Group()
  const paint = (z: Zone, color: number, y: number, label?: string) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(z.x1 - z.x0, z.z1 - z.z0), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set((z.x0 + z.x1) / 2, y, (z.z0 + z.z1) / 2)
    mesh.receiveShadow = true
    mesh.raycast = () => {} // paint isn't a part: the build tool and the sensors see through it (sensors read it with paintAt)
    g.add(mesh)
    if (label) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'rgba(40, 60, 40, 0.35)'
      ctx.font = 'bold 200px system-ui, sans-serif'
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(label, 128, 140)
      const letter = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }))
      letter.rotation.x = -Math.PI / 2
      letter.position.set(z.x0 - 0.12, y + 0.0002, (z.z0 + z.z1) / 2) // beside the zone, so it never hides under a robot
      letter.raycast = () => {}
      g.add(letter)
    }
  }
  paint(ZONE_A, PAINT.a, 0.0006, 'A')
  paint(ZONE_B, PAINT.b, 0.0006, 'B')
  paint(LINE, PAINT.line, 0.0009)
  return g
}

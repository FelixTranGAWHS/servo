import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LIFE, bodyRadius, toLife, type Climate, type Has, type HoloPart, type Item, type Crate, type PartOf, type Solution, type Story } from '../missions/story'
import { solutionBox } from './solution-box'
import type { Body } from '../physics/light'
import type { Mover } from '../physics/motion'
import { makeCharacter, poseCharacter } from './characters'
import { buildStand, drawPaths } from './story-scenery'

export interface StoryDef {
  make: () => Story
  scenery: () => THREE.Group
  /** The scene's walls, as planes facing in: a Motion Sensor's cone is drawn only on their inside. */
  walls: THREE.Plane[]
  /** Where the camera looks from during Play: the whole scene in view (model meters, like the layout). */
  view: { position: [number, number, number]; target: [number, number, number] }
}
/** What the build does this frame, for the story. going: the story's clock runs (Play is on and the program has started). */
export interface StoryInput { playing: boolean; going: boolean; buzzer: boolean; light: boolean; sees: Set<string>; beam: boolean; colors: Set<string>; servos: number[]; steppers: number[]; actuators: number[]; solenoids: number[]; springs: number[]; fan: boolean; pump: boolean; cargo: number[]; items: Item[]; crates: Crate[]; solar: number; has: Has }

/** The life-size scenes are bigger than a build: the camera may go further back, and the white fog starts further out. */
const WIDE = { fog: [14, 40] as const, maxDistance: 20 }
/** Where the camera looks from while building: close on the build's mat, the scene around it. */
const BUILD_VIEW = { position: new THREE.Vector3(0.75, 0.6, 1.05), target: new THREE.Vector3(0.18, 0.03, 0.18) }
const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z)
/** A camera spot, life-size: all of it LIFE times bigger, height too, so it frames the scene as it did the model. */
const lifeV = ([x, y, z]: [number, number, number]) => { const l = toLife({ x, y: 0, z }); return new THREE.Vector3(l.x, y * LIFE, l.z) }

/**
 * A story (⚑ Mission ▸ a story): its scenery and characters, and a card with the story, its goals (ticked as they pass),
 * what's happening, and why a goal failed. Each Play starts the story again, with slightly different times.
 */
export function createStory(deps: { scene: THREE.Scene; camera: THREE.Camera; controls: OrbitControls; def: StoryDef; partOf: PartOf; useSolution: (s: Solution) => void
  /** The studio floor: its look for the story's own floor, and shown or hidden. */
  floor: THREE.Mesh; studioFloor: (v: boolean) => void }) {
  const { scene, controls, def } = deps
  let story = def.make()
  const world = new THREE.Group()
  world.visible = false
  const scenery = def.scenery()
  world.add(scenery)
  // On a stand: the build stays where it is (on the physics floor), and the whole scene is that much lower, with the stand
  // filling the gap. What's at the build's height (its mat, a laser aimed at it) stays up there.
  const H = story.stand?.height ?? 0
  world.position.y = -H
  scenery.traverse((o) => { if (o.userData.atBuild) o.position.y += H })
  if (story.stand) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), deps.floor.material) // the studio's white, so night darkens it too
    ground.rotation.x = -Math.PI / 2
    ground.raycast = () => {}
    world.add(ground, buildStand(story.stand.kind, H))
  }
  let paths = drawPaths(story.cast)
  const figures = story.cast.map((c) => makeCharacter(c.kind))
  world.add(paths, ...figures)
  scene.add(world)

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const panel = el('div', 'mission-panel')
  panel.hidden = true
  const goal = (text: string) => { const row = el('div', 'mp-goal'); row.append(el('span', 'mp-tick'), el('span', '', text)); return row }
  const goals = story.goals.map(goal)
  const caption = el('div', 'mp-story'), notes = el('div', 'mp-notes'), result = el('div', 'mp-result')
  const solution = story.solution ? solutionBox(() => story.solution!(deps.partOf), deps.useSolution) : null
  const name = el('div', 'pm-title', `⚑ ${story.title}`)
  if (solution) name.append(solution.hint)
  panel.append(name, el('p', 'mp-brief', story.brief), caption, ...goals, notes, result, ...(solution ? [solution.el] : []))
  document.getElementById('viewport')!.append(panel)

  let on = false, t = 0
  let saved: { fog: [number, number]; maxDistance: number } | null = null
  function set(v: boolean): void {
    if (v === on) return
    on = v
    panel.hidden = !on
    solution?.showHint(false) // hints start off each time
    world.visible = on
    deps.studioFloor(!on || H === 0)
    const fog = scene.fog as THREE.Fog
    if (on) {
      saved = { fog: [fog.near, fog.far], maxDistance: controls.maxDistance }
      ;[fog.near, fog.far] = WIDE.fog
      controls.maxDistance = WIDE.maxDistance
      deps.camera.position.copy(BUILD_VIEW.position)
      controls.target.copy(BUILD_VIEW.target)
    } else if (saved) {
      ;[fog.near, fog.far] = saved.fog
      controls.maxDistance = saved.maxDistance
    }
  }

  /** A fresh telling: new times, the characters back at the start. */
  function restart(): void {
    story = def.make()
    t = 0
    world.remove(paths)
    paths = drawPaths(story.cast)
    world.add(paths)
  }

  /** Call every frame. */
  function update(run: StoryInput, dt: number): void {
    if (!on) return
    if (!run.playing && t > 0) restart()
    if (run.playing && run.going) {
      t += dt // the story plays on after it's decided (the robber runs off), but its result is fixed
      if (!story.done()) story.step({ t, buzzer: run.buzzer, light: run.light, sees: run.sees, beam: run.beam, colors: run.colors, servos: run.servos, steppers: run.steppers, actuators: run.actuators, solenoids: run.solenoids, springs: run.springs, fan: run.fan, pump: run.pump, cargo: run.cargo, items: run.items, crates: run.crates, solar: run.solar, motors: run.has.motors })
    }
    story.cast.forEach((c, i) => poseCharacter(figures[i], c.walk.at(t), run.going ? dt : 0, c.kind))
    scenery.userData.open?.(story.opening?.() ?? 0) // a life-size barrier or door, turned by the build's servo
    scenery.userData.show?.(story.climate?.(t) ?? null) // the greenhouse's soil and plant
    const status = story.status(), done = story.done()
    status.forEach((ok, i) => { goals[i].classList.toggle('ok', ok === true); goals[i].classList.toggle('bad', ok === false) })
    caption.textContent = run.playing && !run.going ? 'Waiting for your program to start…' : story.caption(t)
    // Which parts to add is a hint (💡 Hint); why a finished run failed is always shown.
    notes.textContent = (done || (!run.playing && solution?.hinting()) ? story.notes(run.has) : []).join(' ')
    solution?.refresh()
    if (!done) { result.textContent = run.playing ? '' : 'Press Play to start the story.'; result.className = 'mp-result'; return }
    const won = status.every((ok) => ok)
    result.textContent = won ? 'You did it! Every goal passed.' : 'Not this time: fix what isn’t ticked and press Play again.'
    result.className = `mp-result ${won ? 'ok' : 'bad'}`
  }

  return {
    on: () => on,
    set,
    /** The walls, life-size. */
    walls: def.walls.map((w) => new THREE.Plane().setFromNormalAndCoplanarPoint(w.normal, v3(toLife(w.coplanarPoint(new THREE.Vector3()))))),
    /** Play: the camera pulls back to see the build and everywhere the characters walk, from the story's side (Stop puts it back). */
    showScene(): void {
      if (!on) return
      const box = new THREE.Box3(BUILD_VIEW.target.clone().setY(-H), BUILD_VIEW.target.clone().setY(0))
      for (const c of story.cast) for (const p of c.walk.points()) { const l = toLife({ x: p.x, y: 0, z: p.z }); box.expandByPoint(new THREE.Vector3(l.x, 1.7 - H, l.z)) }
      const sphere = box.getBoundingSphere(new THREE.Sphere()), fov = (deps.camera as THREE.PerspectiveCamera).fov
      const from = lifeV(def.view.position).sub(lifeV(def.view.target)).normalize()
      controls.target.copy(sphere.center).setY(0.3 - H / 2)
      deps.camera.position.copy(from.multiplyScalar(Math.max(2.5, sphere.radius / Math.sin((fov * Math.PI) / 360)) * 0.85).add(controls.target))
    },
    update,
    /** The characters, as Motion Sensors see them: spots on their bodies, and how fast they move. */
    movers: (): Mover[] => (on ? story.cast.flatMap((c) => {
      const p = c.walk.at(t)
      return p ? [{ name: c.name, speed: p.speed, points: [0.1, 0.5, 0.9].map((k) => v3(toLife({ x: p.x, y: c.height * k, z: p.z })).setY(toLife({ x: 0, y: c.height * k, z: 0 }).y - H)) }] : []
    }) : []),
    /** The story's light now (its sky or room lights, and lasers), or null if it leaves that to the ☀ Light panel. Its lamps are aimed at the build: they stay at its height. */
    light: () => { const l = on ? story.light?.(t) : null; return l ? { ...l, lamps: l.lamps.map(toLife) } : null },
    /** The story's air and soil now, or null if it leaves them to the ☀ panel. */
    climate: (): Climate | null => (on ? story.climate?.(t) ?? null : null),
    /** The characters, as upright cylinders that cast shadows on Light Sensors. */
    bodies: (): Body[] => (on ? story.cast.flatMap((c) => {
      const p = c.walk.at(t), at = p && toLife({ x: p.x, y: c.height, z: p.z })
      return at ? [{ x: at.x, z: at.z, r: bodyRadius(c.kind) * LIFE, height: at.y - H }] : []
    }) : []),
    /** Where the solution's parts go, while 💡 Solution is open. */
    holograms: (): HoloPart[] => (on && solution?.isOpen() ? story.solution!(deps.partOf).parts : []),
    /** The parcels the story drops (when and what color), and how far into the story it is (s). */
    drops: () => (on ? story.drops ?? [] : []),
    time: () => t,
    /** The story's crates where they start, and the pad they go to (m). */
    crates: () => (on ? story.crates ?? [] : []),
    pad: () => (on ? story.pad ?? null : null),
    /** Which way the story's sun is (toward it), for Solar Panels, or null: straight up. */
    sun: () => (on ? story.sun ?? null : null),
    /** Whether the story has cut the power now. */
    powerCut: (): boolean => on && t > 0 && !!story.powerCut?.(t),
    /** Whether the story presses the build's Push Buttons now. */
    pressing: (): boolean | number => (on && t > 0 ? story.pressing(t) : false),
  }
}

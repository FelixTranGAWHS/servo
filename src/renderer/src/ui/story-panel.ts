import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { bodyRadius, type Has, type HoloPart, type PartOf, type Solution, type Story } from '../missions/story'
import { solutionBox } from './solution-box'
import type { Body } from '../physics/light'
import type { Mover } from '../physics/motion'
import { makeCharacter, poseCharacter } from './characters'
import { drawPaths } from './story-scenery'

export interface StoryDef {
  make: () => Story
  scenery: () => THREE.Group
  /** The scene's walls, as planes facing in: a Motion Sensor's cone is drawn only on their inside. */
  walls: THREE.Plane[]
  /** Where the camera looks from when the story is picked: the whole scene in view. */
  view: { position: [number, number, number]; target: [number, number, number] }
}
/** What the build does this frame, for the story. going: the story's clock runs (Play is on and the program has started). */
export interface StoryInput { playing: boolean; going: boolean; buzzer: boolean; light: boolean; sees: Set<string>; beam: boolean; colors: Set<string>; servos: number[]; has: Has }

/** The model scenes are bigger than a build: the camera may go further back, and the white fog starts further out. */
const WIDE = { fog: [2.5, 8] as const, maxDistance: 5 }

/**
 * A story (⚑ Mission ▸ a story): its scenery and characters, and a card with the story, its goals (ticked as they pass),
 * what's happening, and why a goal failed. Each Play starts the story again, with slightly different times.
 */
export function createStory(deps: { scene: THREE.Scene; camera: THREE.Camera; controls: OrbitControls; def: StoryDef; partOf: PartOf; useSolution: (s: Solution) => void }) {
  const { scene, controls, def } = deps
  let story = def.make()
  const world = new THREE.Group()
  world.visible = false
  world.add(def.scenery())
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
    const fog = scene.fog as THREE.Fog
    if (on) {
      saved = { fog: [fog.near, fog.far], maxDistance: controls.maxDistance }
      ;[fog.near, fog.far] = WIDE.fog
      controls.maxDistance = WIDE.maxDistance
      deps.camera.position.set(...def.view.position)
      controls.target.set(...def.view.target)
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
      if (!story.done()) story.step({ t, buzzer: run.buzzer, light: run.light, sees: run.sees, beam: run.beam, colors: run.colors, servos: run.servos })
    }
    story.cast.forEach((c, i) => poseCharacter(figures[i], c.walk.at(t), run.going ? dt : 0, c.kind))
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
    walls: def.walls,
    update,
    /** The characters, as Motion Sensors see them: spots on their bodies, and how fast they move. */
    movers: (): Mover[] => (on ? story.cast.flatMap((c) => {
      const p = c.walk.at(t)
      return p ? [{ name: c.name, speed: p.speed, points: [0.1, 0.5, 0.9].map((k) => new THREE.Vector3(p.x, c.height * k, p.z)) }] : []
    }) : []),
    /** The story's light now (its sky or room lights, and lasers), or null if it leaves that to the ☀ Light panel. */
    light: () => (on ? story.light?.(t) ?? null : null),
    /** The characters, as upright cylinders that cast shadows on Light Sensors. */
    bodies: (): Body[] => (on ? story.cast.flatMap((c) => { const p = c.walk.at(t); return p ? [{ x: p.x, z: p.z, r: bodyRadius(c.kind), height: c.height }] : [] }) : []),
    /** Where the solution's parts go, while 💡 Solution is open. */
    holograms: (): HoloPart[] => (on && solution?.isOpen() ? story.solution!(deps.partOf).parts : []),
    /** Whether the story presses the build's Push Buttons now. */
    pressing: (): boolean | number => (on && t > 0 ? story.pressing(t) : false),
  }
}

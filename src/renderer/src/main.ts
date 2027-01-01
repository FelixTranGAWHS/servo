import { PHYSICS } from './physics/config'
import * as THREE from 'three'
import './ui/styles.css'
import { Assembly } from './parts/assembly'
import { Simulation } from './physics/simulation'
import { ProgramRunner } from './coding/runner'
import { createScene } from './ui/scene'
import { BuildTool, type Tool } from './ui/build-tool'
import { setupPartMenu } from './ui/part-menu'
import { codeLog, resetRunButton, setupCodePanel } from './ui/code-panel'
import { setupSecondWindow } from './ui/second-window'
import { buildLibrary } from './ui/part-library'
import { createBuildTree } from './ui/build-tree'
import { setupPortHover } from './ui/port-hover'
import { Cables } from './electricity/cables'
import { setupFlyKeys } from './ui/fly-keys'
import { createMotorLabels } from './ui/motor-labels'
import { GLOW, Glow } from './ui/glow'
import type { Part, PartType } from './parts/assembly'
import type { Dir } from './parts/orientation'
import { History } from './parts/history'
import { createEditActions } from './ui/edit-actions'
import { createConnectors } from './ui/connectors'
import { confirmDelete } from './ui/confirm-delete'
import { PowerSystem, type PowerReading } from './electricity/power'
import { createPowerMeter } from './ui/power-meter'
import { createBurnouts } from './ui/burnout'
import { createStrainMarks } from './ui/strain-marks'
import { createMeasure } from './ui/measure-tool'
import { createMission } from './ui/mission-panel'
import { createLineMission } from './ui/line-mission'
import { MotionSensors, readColors, readDistances, readLights, readLines, readLimits, type ColorReading, type DistanceReading, type LightReading, type LineReading, type MotionReading } from './physics/sensors'
import { createLightPanel } from './ui/light-panel'
import { createLessonPanel } from './ui/lesson-panel'
import { createTutorialCoach } from './ui/tutorial-coach'
import { createHolograms, gearKind, onShaft, teeth } from './ui/holograms'
import { createFloorTape } from './ui/floor-tape'
import { createCourse } from './ui/course'
import { createCourseMission } from './ui/course-mission'
import { CLEAN_MISSION, MAZE_MISSION, PROP_KINDS, RAMP_MISSION, RESCUE_MISSION, SUMO_MISSION, EXACT_MISSION, SIDEWAYS_MISSION } from './missions/course'
import { BRIDGE_MISSION, CRANE_MISSION, TOWER_MISSION } from './missions/structures'
import { askToReplace, toBlockly } from './ui/solution-box'
import type { Blk, PartOf, Solution } from './missions/story'
import { blinkLesson, type Look } from './lessons/lessons'
import { tutorial } from './lessons/tutorial'
import { createMotionCones } from './ui/motion-cones'
import { createStory } from './ui/story-panel'
import { crossing, escapeRoomScene, frontPorch, garageEntrance, greenhouseScene, kitchenScene, livingRoom, museumHall, roadside, serverRoomScene, stockroomScene, warehouseScene, marsScene, riverScene, vendingScene, shopScene, pitchScene } from './ui/story-scenery'
import { elevator } from './missions/elevator'
import { powerCut } from './missions/power-cut'
import { twoBelts } from './missions/two-belts'
import { waterPump } from './missions/water-pump'
import { warehouseSorter } from './missions/sorter'
import { pickAndPlace } from './missions/pick-place'
import { marsRover } from './missions/mars-rover'
import { createParcels } from './ui/parcels'
import { serverRoom } from './missions/server-room'
import { greenhouse } from './missions/greenhouse'
import { BED, BOWL, petFeeder } from './missions/pet-feeder'
import { vendingMachine } from './missions/vending'
import { automaticDoor } from './missions/automatic-door'
import { ballLauncher } from './missions/ball-launcher'
import { setupMissionMenu } from './ui/mission-menu'
import { ROOM, stopTheBurglar } from './missions/burglar'
import { PORCH, smartDoorbell } from './missions/doorbell'
import { streetLights } from './missions/street-lights'
import { MUSEUM, museumTripwire } from './missions/museum'
import { crosswalk } from './missions/crosswalk'
import { GARAGE, parkingGarage } from './missions/garage'
import { drawbridge } from './missions/drawbridge'
import { ESCAPE, escapeRoom } from './missions/escape-room'
import { isLed, isRack, onRelay } from './parts/assembly'
import { createSensorReadout } from './ui/sensor-readout'
import { createPushButtons } from './ui/push-buttons'
import { createDials } from './ui/dials'
import { drawScreen, type ScreenView } from './ui/oled-screen'
import { createBuzzerSound } from './ui/buzzer-sound'
import { setupFileMenu } from './ui/file-menu'
import { createStartMenu } from './ui/start-menu'
import { fillIcons, ICONS } from './ui/icons'

fillIcons() // the top bar's and tools' icons (index.html's data-icon)

// Wires the app together: the 3D scene, the build (assembly), the build tool, physics, and the student's program.
const viewport = document.getElementById('viewport')!
const view = createScene(viewport)
const assembly = new Assembly()
const meshes = new Map<number, THREE.Object3D>()
const runner = new ProgramRunner()
const labels = createMotorLabels(assembly, meshes) // name tags over the motors, shown with the code panel
const history = new History(assembly) // for Ctrl+Z
const meter = createPowerMeter(assembly) // Power: the budget while building, live readings while playing
const burnouts = createBurnouts(assembly, meshes) // pins burnt by motors wired without a Motor Driver
const strainMarks = createStrainMarks(view.scene) // joints bent past what their studs hold, while playing
const measure = createMeasure(view.scene, view.camera, view.renderer.domElement, meshes, () => tool.tool) // distance between two points

const connectors = createConnectors(view.scene, assembly) // pins where parts join: on the ghost, or under the mouse
const status = document.getElementById('status')!
const changed = () => {
  const count = assembly.parts.length + assembly.wheels.length
  status.textContent = `${count} part${count === 1 ? '' : 's'} · ${assembly.mates.length} mate${assembly.mates.length === 1 ? '' : 's'}`
  tree?.refresh()
  labels.sync()
  meter.refresh()
  connectors.refresh()
  history.record()
}
const tool = new BuildTool(view.scene, view.camera, view.renderer.domElement, view.floor, assembly, meshes, changed)
// Line tape on the floor. A part under the mouse wins (it's clicked, not the floor below it).
const tape = createFloorTape(view.scene, view.camera, view.renderer.domElement, view.controls, () => tool.tool, () => !sim,
  (ray: THREE.Raycaster) => ray.intersectObjects([...meshes.values()].filter((m) => m.visible), false).length > 0)
// Course props on the floor: walls, ramps, blocks and balls.
const course = createCourse(view.scene, view.camera, view.renderer.domElement, () => tool.tool, () => !sim,
  (ray: THREE.Raycaster) => ray.intersectObjects([...meshes.values()].filter((m) => m.visible), false).length > 0)
/** The floor's color where something is painted on it: tape, or a mission's course. */
const floorPaint = (x: number, z: number) => tape.paint(x, z) ?? mission.paint?.(x, z) ?? lineMission.paint?.(x, z) ?? courseMissions.map((m) => m.paint(x, z)).find((c) => c !== null) ?? null
const edit = createEditActions(tool, assembly, history, (t, clicked) => pickTool(t, clicked))
tool.confirmDelete = (ids) => confirmDelete(assembly, ids)
/** A wire moved: it can change where a motor sits in the tree (wired motors sit under the Servo Pi). */
const rewired = () => { history.record(); menu.refresh(); tree.refresh(); meter.refresh() }
const menu = setupPartMenu(tool, assembly, edit, rewired)
const tree = createBuildTree(document.getElementById('build-tree')!, assembly, tool, { open: menu.showProperties })
changed()

// Picking a part card or the Delete tool: highlight it and switch the build tool.
function pickTool(next: Tool, clicked = true): void {
  if (clicked && next === tool.tool) next = 'select' // clicking the chosen part or tool again unselects it
  tool.setTool(next)
  document.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => el.classList.toggle('active', el.dataset.part === next))
  course.toolChanged()
  measure.toolChanged()
  // Rotate, Stand up, Under and On edge only matter with a part in hand.
  placeBar.hidden = (['select', 'measure', 'delete', 'tape', 'erase', ...PROP_KINDS] as string[]).includes(next)
}
const placeBar = document.getElementById('place-bar')!
buildLibrary(document.getElementById('library')!, pickTool)
for (const t of ['delete', 'select', 'measure', 'tape', 'erase', ...PROP_KINDS] as const) document.querySelector(`[data-part=${t}]`)!.addEventListener('click', () => pickTool(t))
pickTool('select', false)
tool.onSelect = menu.showProperties
tool.onAimed = connectors.show

// Play / Stop: physics runs only while playing. Stopping puts every part back where it was built.
let sim: Simulation | null = null
let power: PowerSystem | null = null // the battery's state while playing: each Play starts from the charge set in its Properties
let reading: PowerReading | null = null
const playButton = document.getElementById('play')!
// Where the camera was when Play started: Stop puts it back, since the robot jumps home and you may have followed it far away.
let playView: { position: THREE.Vector3; target: THREE.Vector3 } | null = null
const parcels = createParcels(view.scene) // a story's boxes on the build's Conveyor Belt
function togglePlay(): void {
  parcels.clear()
  if (sim) {
    sim.dispose()
    sim = null
    if (playView) { view.camera.position.copy(playView.position); view.controls.target.copy(playView.target); view.controls.update() }
    view.inset(null)
    power = reading = null
    runner.stop() // a program can't keep running once its robot is put back
    pushButtons.reset()
    dials.reset()
    motionSensors.reset()
    codeUI.resetRunButton()
    burnouts.reset() // a fresh board
  } else {
    cables.carry = null // a wire in your hand stays loose
    playTime = 0
    playFrom = assembly.parts[0] ? meshes.get(assembly.parts[0].id)!.position.clone() : null
    playView = { position: view.camera.position.clone(), target: view.controls.target.clone() }
    const story = stories.find((s) => s.on())
    if (story && assembly.parts.length) { // a story's Play: pull back to see it all, the build up close in a corner
      story.showScene()
      const box = new THREE.Box3()
      for (const p of assembly.parts) box.expandByObject(meshes.get(p.id)!)
      view.inset(box.getBoundingSphere(new THREE.Sphere()))
    }
    sim = new Simulation(assembly, meshes)
    course.start(sim)
    power = new PowerSystem(assembly, meter.unlimited())
    if (!runner.running) document.getElementById('run-code')!.click() // Play runs the program too (Run explains what's missing, if anything)
  }
  tool.setEnabled(!sim)
  connectors.setEnabled(!sim)
  codeGlow.clear() // glow shells don't follow moving parts
  document.getElementById('hint')!.hidden = !sim || assembly.looseMotors().length === 0
  playButton.classList.toggle('running', !!sim)
  playButton.querySelector('.icon')!.innerHTML = sim ? ICONS.stop : ICONS.play
  playButton.querySelector('.label')!.textContent = sim ? 'Stop' : 'Play'
}
playButton.addEventListener('click', togglePlay)
document.getElementById('clear-all')!.addEventListener('click', () => { if (sim) togglePlay(); edit.clearAll().then(() => { menu.refresh(); file.forgetIfEmpty() }) })
const rotateButton = document.getElementById('rotate')!
/** Turns the next part a quarter turn; the button shows the angle (a plate looks the same at 0° and 180°). */
function rotate(): void {
  tool.rotate()
  rotateButton.textContent = tool.turns ? `⟳ ${tool.turns * 90}°` : '⟳ Rotate'
}
rotateButton.addEventListener('click', rotate)
// The key list at the bottom: ‹ folds it away, Keys (or H) brings it back.
const help = document.getElementById('help')!, helpToggle = document.getElementById('help-toggle')!
function toggleHelp(): void {
  const folded = help.classList.toggle('collapsed')
  helpToggle.textContent = folded ? 'Keys ›' : '‹'
  helpToggle.setAttribute('aria-expanded', String(!folded))
}
helpToggle.addEventListener('click', toggleHelp)
const tipButton = document.getElementById('tip')!
/** Stands the next part on its side (or back down): the button stays lit while it's on. */
function tip(): void {
  tool.tip()
  tipButton.setAttribute('aria-pressed', String(tool.tipped))
  tipButton.classList.toggle('active', tool.tipped)
}
tipButton.addEventListener('click', tip)
const edgeButton = document.getElementById('edge')!
/** A stood-up part lies on its long edge (a beam) instead of standing tall (a post). */
function lieOnEdge(): void {
  tool.lieOnEdge()
  edgeButton.setAttribute('aria-pressed', String(tool.edge))
  edgeButton.classList.toggle('active', tool.edge)
}
edgeButton.addEventListener('click', lieOnEdge)
const underButton = document.getElementById('under')!
/** The next part hangs under the part you point at (and the build lifts to make room, if it needs to). */
function buildUnder(): void {
  tool.buildUnder()
  underButton.setAttribute('aria-pressed', String(tool.under))
  underButton.classList.toggle('active', tool.under)
}
underButton.addEventListener('click', buildUnder)
document.getElementById('lift')!.addEventListener('click', () => tool.liftBuild())
document.getElementById('reset-view')!.addEventListener('click', view.resetView)
// Hide or show the parts menu (the CSS animates it; see body.side-hidden in styles.css).
document.getElementById('toggle-sidebar')!.addEventListener('click', (e) => {
  const hidden = document.body.classList.toggle('side-hidden')
  ;(e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(hidden))
})
document.getElementById('toggle-code')!.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).classList.toggle('active', document.getElementById('code-panel')!.hidden === true) // runs before the panel toggles itself
})
// Unfocus buttons after a click, so Space doesn't also "press" the last clicked button.
addEventListener('click', (e) => { if ((e.target as Element).closest?.('#topbar, #sidebar')) (document.activeElement as HTMLElement).blur() })
const codeGlow = new Glow(view.scene)
const codePanelHTML = document.getElementById('code-panel')!.outerHTML // before Blockly fills it: the second window starts from this
const startPhysics = () => { if (!sim) togglePlay() }
const highlight = (ids: number[]) => codeGlow.showAll(sim ? [] : ids.flatMap((id) => meshes.get(id) ?? []), GLOW.selected) // no glow shells while parts move
const { workspace, code } = setupCodePanel(assembly, runner, startPhysics, highlight, powerProblem)
// ⧉: the code panel and the power meter move to a second window, for the second monitor. codeUI is whichever panel is in use.
const codeUI = setupSecondWindow({
  codePanelHTML, assembly, runner, startPhysics, highlight, powerProblem, home: { code, codeLog, resetRunButton },
  keys: { save: () => file.save(), open: () => { focus(); file.open() }, play: togglePlay },
})

// Mission ▾: the Delivery Bot course on the floor, and a card that checks each run and scores it.
const mission = createMission({ scene: view.scene, assembly, meshes, pickCargo: () => pickTool('cargo') })
const courseMissions = [MAZE_MISSION, RAMP_MISSION, SUMO_MISSION, CLEAN_MISSION, RESCUE_MISSION, EXACT_MISSION, SIDEWAYS_MISSION, BRIDGE_MISSION, CRANE_MISSION, TOWER_MISSION].map((def) => createCourseMission({ scene: view.scene, assembly, meshes, course: course.mission, looseNow: course.looseNow }, def))
const lineMission = createLineMission({ scene: view.scene, assembly, meshes, pickSensor: () => pickTool('line') })
// Stories: a life-size scene with characters walking set paths, and goals the build and its program must meet.
/** For solutions: the id of the build's nth part of a type, counting from the left, or null if there isn't one. */
const partOf: PartOf = (type, n = 0) => assembly.parts.filter((q) => q.type === type).sort((a, b) => a.x - b.x || a.z - b.z)[n]?.id ?? null
/** Solution ▸ Show me the blocks: the solution goes in the Blocks tab (asking first if there are blocks there) and the code panel opens. */
async function useBlocks(blocks: Blk[]): Promise<void> {
  const c = codeUI.code.get()
  const mine = ((c.blocks as { blocks?: { blocks?: { inputs?: object; next?: object }[] } } | undefined)?.blocks?.blocks ?? [])
  if ((mine.length > 1 || mine.some((b) => b.inputs || b.next)) && !(await askToReplace())) return
  codeUI.code.set({ ...c, language: 'blocks', blocks: toBlockly(blocks) as typeof c.blocks })
  if (codePanel.hidden) document.getElementById('toggle-code')!.click()
}
/** Solution's button: Add places the parts the build is missing (where the holograms are), then it shows the blocks. */
function useSolution(s: Solution): void {
  if (s.blocks) return void useBlocks(s.blocks)
  for (const h of holograms.missing(s.parts)) {
    const [x, y, z, w, hh, d] = h.box
    if (onShaft(h.type)) { // a gear or wheel goes on the end of the shaft there
      const shaft = assembly.parts.find((p) => p.x === x && p.y === y && p.z === z)
      if (shaft) tool.addWheel(shaft.id, h.side ?? 1, teeth(h.type), undefined, undefined, undefined, gearKind(h.type))
      continue
    }
    const part = tool.addPart(h.type as PartType, { x, y, z, w, h: hh, d }, h.rot ?? 0, h.up as Dir | undefined)
    if (part && h.gpio !== undefined) part.gpio = h.gpio
  }
  changed()
}
const storyOf = (def: Parameters<typeof createStory>[0]['def']) => createStory({ scene: view.scene, camera: view.camera, controls: view.controls, def, partOf, useSolution, floor: view.floor, studioFloor: view.studioFloor })
const stories = [
  storyOf({ make: () => stopTheBurglar(), scenery: livingRoom, walls: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -ROOM.left), new THREE.Plane(new THREE.Vector3(0, 0, 1), -ROOM.back)], view: { position: [0.75, 0.75, 1.3], target: [-0.05, 0.05, 0.12] } }),
  storyOf({ make: () => smartDoorbell(), scenery: frontPorch, walls: [new THREE.Plane(new THREE.Vector3(0, 0, 1), -PORCH.wall)], view: { position: [0.75, 0.6, 1.45], target: [0, 0.08, 0.35] } }),
  storyOf({ make: () => streetLights(), scenery: roadside, walls: [], view: { position: [0.7, 0.55, 1.4], target: [0.1, 0.05, 0.3] } }),
  storyOf({ make: () => museumTripwire(), scenery: museumHall, walls: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -MUSEUM.left), new THREE.Plane(new THREE.Vector3(0, 0, 1), -MUSEUM.back)], view: { position: [0.35, 0.65, 1.35], target: [-0.3, 0.03, 0.12] } }),
  storyOf({ make: () => crosswalk(), scenery: crossing, walls: [], view: { position: [-0.75, 0.95, 1.75], target: [0.45, 0.02, 0.55] } }),
  storyOf({ make: () => parkingGarage(), scenery: garageEntrance, walls: [new THREE.Plane(new THREE.Vector3(0, 0, 1), -GARAGE.wall)], view: { position: [-1.0, 1.25, 2.0], target: [0.45, 0.02, 0.35] } }),
  storyOf({ make: () => escapeRoom(), scenery: escapeRoomScene, walls: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -ESCAPE.left), new THREE.Plane(new THREE.Vector3(0, 0, 1), -ESCAPE.back)], view: { position: [0.1, 0.75, 1.45], target: [0.25, 0.03, 0.12] } }),
  storyOf({ make: () => serverRoom(), scenery: serverRoomScene, walls: [], view: { position: [0.6, 0.6, 1.4], target: [0.1, 0.05, 0.1] } }),
  storyOf({ make: () => greenhouse(), scenery: greenhouseScene, walls: [], view: { position: [0.9, 0.55, 1.35], target: [0.25, 0.05, 0.12] } }),
  storyOf({ make: () => petFeeder(), scenery: kitchenScene(BOWL, BED), walls: [], view: { position: [0.85, 0.6, 1.4], target: [0.3, 0.03, 0.15] } }),
  storyOf({ make: () => warehouseSorter(), scenery: warehouseScene, walls: [], view: { position: [0.7, 0.55, 0.9], target: [0.15, 0.05, 0.2] } }),
  storyOf({ make: () => elevator(), scenery: stockroomScene, walls: [], view: { position: [0.6, 0.5, 0.8], target: [0.12, 0.2, 0.14] } }),
  storyOf({ make: () => marsRover(), scenery: marsScene, walls: [], view: { position: [0.7, 0.45, 0.7], target: [0.15, 0.03, 0.1] } }),
  storyOf({ make: () => pickAndPlace(), scenery: warehouseScene, walls: [], view: { position: [0.62, 0.32, 0.72], target: [0.26, 0.05, 0.26] } }),
  storyOf({ make: () => drawbridge(), scenery: riverScene, walls: [], view: { position: [-1.0, 1.25, 2.0], target: [0.45, 0.02, 0.35] } }),
  storyOf({ make: () => automaticDoor(), scenery: shopScene, walls: [], view: { position: [-1.0, 1.25, 2.0], target: [0.45, 0.02, 0.2] } }),
  storyOf({ make: () => ballLauncher(), scenery: pitchScene, walls: [], view: { position: [0.9, 0.55, -0.4], target: [0.1, 0.02, 0.5] } }),
  storyOf({ make: () => vendingMachine(), scenery: vendingScene, walls: [], view: { position: [0.75, 0.6, 1.4], target: [0.25, 0.08, 0.1] } }),
  storyOf({ make: () => powerCut(), scenery: stockroomScene, walls: [], view: { position: [0.6, 0.5, 0.8], target: [0.12, 0.2, 0.14] } }),
  storyOf({ make: () => twoBelts(), scenery: warehouseScene, walls: [], view: { position: [0.85, 0.6, 1.1], target: [0.15, 0.05, 0.4] } }),
  storyOf({ make: () => waterPump(), scenery: greenhouseScene, walls: [], view: { position: [0.55, 0.4, 0.75], target: [0.1, 0.05, 0.15] } }),
]
const lesson = createLessonPanel(blinkLesson, partOf, useSolution)
const tutorialPanel = createTutorialCoach(tutorial, () => missions.set(null)) // the full tutorial: a box at the bottom; it remembers where the student stopped
const holograms = createHolograms(view.scene, assembly, view.camera, view.renderer.domElement)
const missions = setupMissionMenu([
  { id: 'tutorial', title: tutorial.title, about: tutorial.about, set: tutorialPanel.set },
  { id: 'blink', title: `Lesson: ${blinkLesson.title}`, about: blinkLesson.about, set: lesson.set },
  { id: 'delivery', title: 'Delivery Bot', about: 'Carry a box from A to B. Fewest parts wins.', set: mission.set },
  { id: 'lineFollow', title: 'Line follow', about: 'Follow the tape round two turns. Fastest wins.', set: lineMission.set },
  { id: 'maze', title: 'Maze', about: 'Out of a maze without touching a wall.', set: courseMissions[0].set },
  { id: 'rampClimb', title: 'Ramp climb', about: 'Up a steep ramp; stop on top.', set: courseMissions[1].set },
  { id: 'sumo', title: 'Sumo', about: 'Push a heavy crate out of the ring.', set: courseMissions[2].set },
  { id: 'cleaning', title: 'Cleaning robot', about: 'Push the dust off the carpet.', set: courseMissions[3].set },
  { id: 'rescue', title: 'Search and rescue', about: 'Find a survivor behind a wall.', set: courseMissions[4].set },
  { id: 'exact', title: 'Exact distance', about: 'Drive exactly 1 m: count wheel turns.', set: courseMissions[5].set },
  { id: 'sideways', title: 'Sideways', about: 'Into the next bay without turning.', set: courseMissions[6].set },
  { id: 'bridge', title: 'Bridge', about: 'Span a river wider than any Bar; carry a crate.', set: courseMissions[7].set },
  { id: 'crane', title: 'Crane', about: 'Hold a crate out over the water without tipping.', set: courseMissions[8].set },
  { id: 'tower', title: 'Tallest tower', about: 'As tall as you can, standing in the wind.', set: courseMissions[9].set },
  { id: 'drawbridge', title: 'Drawbridge', about: 'Lift the bridge for each sailboat.', set: stories[14].set },
  { id: 'vending', title: 'Vending machine', about: 'One snack per press: a whole turn.', set: stories[17].set },
  { id: 'automaticDoor', title: 'Automatic door', about: 'A slow sliding door: open it before they get there.', set: stories[15].set },
  { id: 'ballLauncher', title: 'Ball launcher', about: 'A penalty kick on the whistle.', set: stories[16].set },
  { id: 'powerCut', title: 'Power cut', about: 'A lift that holds when the power goes out.', set: stories[18].set },
  { id: 'twoBelts', title: 'Two belts', about: 'Two conveyors in a row, one motor.', set: stories[19].set },
  { id: 'waterPump', title: 'Water pump', about: 'A cam presses a spring: pump the tank full.', set: stories[20].set },
  { id: 'burglar', title: 'Stop the burglar', about: 'Buzz for the robber, not the cat.', set: stories[0].set },
  { id: 'doorbell', title: 'Smart doorbell', about: 'Porch light and a doorbell.', set: stories[1].set },
  { id: 'streetLights', title: 'Street lights', about: 'On at night, off by day.', set: stories[2].set },
  { id: 'museum', title: 'Museum tripwire', about: 'A laser alarm for a gem.', set: stories[3].set },
  { id: 'crosswalk', title: 'Crosswalk', about: 'A light people can cross on.', set: stories[4].set },
  { id: 'garage', title: 'Parking garage', about: 'A barrier that lifts for each car.', set: stories[5].set },
  { id: 'escape', title: 'Escape room lock', about: 'A keypad lock: only 3-1-4-2.', set: stories[6].set },
  { id: 'serverRoom', title: 'Server room', about: 'A fan that keeps the computers cool.', set: stories[7].set },
  { id: 'greenhouse', title: 'Greenhouse', about: 'Water a plant when its soil dries.', set: stories[8].set },
  { id: 'petFeeder', title: 'Pet feeder', about: 'Breakfast at 7, dinner at 5. No snacks.', set: stories[9].set },
  { id: 'elevator', title: 'Elevator', about: 'Lift two boxes one floor. Too heavy? Gear down.', set: stories[11].set },
  { id: 'sorter', title: 'Warehouse sorter', about: 'Red parcels off the side, blue to the end.', set: stories[10].set },
  { id: 'pickPlace', title: 'Pick and place', about: 'A robot arm with a claw moves a crate.', set: stories[13].set },
  { id: 'marsRover', title: 'Mars rover', about: 'Grab a rock sample; keep the panel in the sun.', set: stories[12].set },
])

const file = setupFileMenu({
  assembly, tool, history, code: codeUI.code, power: meter, mission: missions, tape, course,
  stopPlay: () => { if (sim) togglePlay(); cables.carry = null },
  opened: () => { menu.refresh(); meter.refresh(); pickTool('select', false); startMenu.hide() },
  photo: () => view.photo([...meshes.values()]),
  home: () => startMenu.show(),
})
const startMenu = createStartMenu({
  last: file.lastBuild, resume: file.resume, fresh: file.fresh, starters: file.starters, open: file.open, missions: () => missions.open(startMenu.hide),
  // Picks up where the student stopped: the build they closed with, if it was the tutorial's; else an empty floor.
  tutorial: async () => {
    if (missions.current() === 'tutorial') startMenu.hide()
    else if (file.lastBuild()?.mission === 'tutorial') await file.resume()
    else if (await file.fresh()) missions.set('tutorial')
  },
  firstTime: () => localStorage.getItem(tutorial.remember!) === null,
  entered: view.flyIn,
})
for (const id of ['home', 'to-menu']) document.getElementById(id)!.addEventListener('click', startMenu.show) // the logo, and Menu (top right)

/** Why the Servo Pi can't run a program right now (no power), or null if it can. */
function powerProblem(): string | null {
  if (meter.unlimited()) return null
  const battery = assembly.battery()
  if (!battery) return 'No power. Add a Battery Pack, or tick Unlimited power in the Power panel.'
  if (battery.off) return 'The battery is switched off. Right-click it, choose Properties, and switch it on.'
  if (battery.charge === 0) return 'The battery is flat. Right-click it, choose Properties, and charge it up.'
  return null
}
const codePanel = document.getElementById('code-panel')!

addEventListener('keydown', (e) => {
  // Tab opens and closes the code panel, but only when nothing else has the keyboard (the 3D view, or the blocks):
  // on a button or in a text box, Tab keeps its usual job of moving between them.
  const t = e.target as Element
  if (e.code === 'Tab' && !e.shiftKey && (t === document.body || t instanceof HTMLCanvasElement || !!t.closest?.('#blockly-area'))) {
    e.preventDefault()
    document.getElementById('toggle-code')!.click()
    return
  }
  // Save and Open work everywhere, even while typing code.
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyS' || e.code === 'KeyO')) {
    e.preventDefault()
    if (e.code === 'KeyS') file.save(); else file.open()
    return
  }
  // Typing code (or in a menu) must not start the physics or rotate a part.
  if ((e.target as Element).closest?.('#code-panel, #properties, dialog, input, textarea, select')) return
  if (e.code === 'F5') { e.preventDefault(); togglePlay() } // Space flies the camera up (see fly-keys.ts)
  if (e.code === 'KeyR') rotate()
  if (e.code === 'KeyT') tip()
  const ctrl = e.ctrlKey || e.metaKey // Ctrl on Windows, ⌘ on Mac
  if (ctrl && ['KeyZ', 'KeyY', 'KeyC', 'KeyX', 'KeyV'].includes(e.code)) e.preventDefault()
  if (ctrl && ((e.code === 'KeyZ' && e.shiftKey) || e.code === 'KeyY')) { undo(true); return }
  if (ctrl && e.code === 'KeyZ') { undo(); return }
  if (sim) return // copy, paste and delete are for building, not while the robot runs
  if (ctrl && e.code === 'KeyC') edit.copy()
  if (ctrl && e.code === 'KeyX') edit.cut().then(menu.refresh)
  if (ctrl && e.code === 'KeyV') edit.paste()
  if (ctrl) return
  if (e.code === 'Delete' || e.code === 'Backspace') {
    if (tool.selected.size) edit.remove().then(menu.refresh)
    else pickTool('delete', false)
  }
  if (e.code === 'Escape') { pickTool('select', false); tool.select([]) } // put down the part in hand
  if (e.code === 'KeyQ') pickTool('select', false) // the same, but what's selected stays selected
})

const cables = new Cables(view.scene, assembly, meshes)
const pi = setupPortHover(view.scene, view.camera, view.renderer.domElement, assembly, meshes, cables,
  () => !sim && tool.tool === 'select', rewired)
tool.onClick = pi.click
tool.hoverTaken = pi.busy
// Dev builds only: lets test scripts build robots and inspect the app from the console. Not in the installed app.
if (import.meta.env.DEV) Object.assign(window, { servo: { parcels, tool, assembly, runner, meshes, workspace, useBlocks, view, cables, file, mission, lineMission, course, missions, stories, get sim() { return sim }, get distances() { return distances } } })
/** What each motor really gets this frame: the program's power, if the battery, wires and Motor Driver let it through. */
const driveOf = (motor: Part) => reading?.drive.get(motor.id)

/** Puts the build back one step (or forward again: redo). Not while the robot runs: Stop first. */
function undo(redo = false): void {
  if (sim || !(redo ? history.redo() : history.undo())) return
  cables.carry = null
  tool.reload()
  menu.refresh()
}

// Distance Sensors measure about 15 times a second (like a real one pinging), while building too: the readout shows what
// each one sees, and a running program gets the readings (DistanceSensor.distance).
const readout = createSensorReadout(view.scene)
// Push Buttons: click one (or hold B) while playing. A press reaches the program at once, not at the next reading.
const pushButtons = createPushButtons({ dom: view.renderer.domElement, camera: view.camera, assembly, meshes, playing: () => !!sim, changed: () => runner.feed() })
// Knobs and Joysticks: drag one while playing; the program reads them through the MCP3008 chip.
const dials = createDials({ dom: view.renderer.domElement, camera: view.camera, assembly, meshes, playing: () => !!sim, changed: () => runner.feed() })
const buzz = createBuzzerSound()
let distances = new Map<number, DistanceReading>()
let colors = new Map<number, ColorReading>()
// Motion Sensors see a story's people and pets (not robots: they aren't warm). The cones show what each one sees.
const motionSensors = new MotionSensors()
const cones = createMotionCones(view.scene)
view.renderer.localClippingEnabled = true // cones stop at a story's walls
let motions = new Map<number, MotionReading>()
// Light Sensors read the sky (Light's clock), the desk lamp and a story's lasers; people and parts in the way shade them.
const lightPanel = createLightPanel({ scene: view.scene, dom: view.renderer.domElement, camera: view.camera, meshes, setDaylight: view.setDaylight })
let lights = new Map<number, LightReading>()
let lineReads = new Map<number, LineReading>()
let limitReads: ReturnType<typeof readLimits> = new Map()
let elapsed = 0
let playTime = 0 // since Play: the OLED Screens' clock
let playFrom: THREE.Vector3 | null = null // where the build's first part was at Play: how far it has driven, for the tutorial
let sinceSensed = Infinity
/** How far each Wheel Encoder's motor has turned since Play (radians, either way). */
const encoderTurns = new Map<number, number>()
runner.sensors = () => ({
  distance: Object.fromEntries(assembly.parts.filter((p) => p.type === 'distance' && p.echo !== undefined)
    .map((p) => [p.echo!, { trigger: p.trigger!, distance: distances.get(p.id)?.distance ?? 1 }])),
  // shortcut: ColorSensor() reads the first Color Sensor; give it an address argument if builds ever need two.
  color: [...colors.values()].map(({ rgb, name }) => ({ rgb, name }))[0] ?? null,
  // a Limit Switch is a Button in code, like on a real Pi
  buttons: { ...pushButtons.pins(), ...Object.fromEntries(assembly.parts.filter((p) => p.type === 'limit' && p.gpio !== undefined).map((p) => [p.gpio!, !!limitReads.get(p.id)?.pressed])) },
  motion: Object.fromEntries(assembly.parts.filter((p) => p.type === 'motion' && p.gpio !== undefined).map((p) => [p.gpio!, motions.get(p.id)?.motion ?? false])),
  line: Object.fromEntries(assembly.parts.filter((p) => p.type === 'line' && p.gpio !== undefined).map((p) => [p.gpio!, lineReads.get(p.id)?.line ?? true])),
  light: Object.fromEntries(assembly.parts.filter((p) => p.type === 'lightSensor' && p.gpio !== undefined).map((p) => [p.gpio!, Math.round((lights.get(p.id)?.value ?? 0) * 1000) / 1000])),
  // Temperature Sensors read the air; Moisture Sensors read the soil, through the MCP3008 chip like a knob.
  temperature: Object.fromEntries(assembly.parts.filter((p) => p.type === 'temp' && p.gpio !== undefined).map((p) => [p.gpio!, Math.round(lightPanel.climate().temperature * 10) / 10])),
  encoders: Object.fromEntries(assembly.parts.filter((p) => p.type === 'encoder' && p.gpio !== undefined).map((p) => [p.gpio!, Math.floor(((encoderTurns.get(p.id) ?? 0) / (2 * Math.PI)) * PHYSICS.encoderSlots)])),
  hour: stories.find((s) => s.on())?.light()?.hour ?? lightPanel.hour(),
  analog: (() => {
    const a = dials.analog()
    if (a) for (const p of assembly.parts) if (p.type === 'moisture' && p.channel !== undefined) a[p.channel] = Math.round(lightPanel.climate().moisture * 1000) / 1000
    return a
  })(),
})

/** An LED's color by its part, for stories that care which light is on (Crosswalk). */
const LED_COLOR: Partial<Record<string, string>> = { led: 'red', ledYellow: 'yellow', ledGreen: 'green' }
const fly = setupFlyKeys(view.camera, view.controls)
const clock = new THREE.Clock()
/** How much sun each Solar Panel catches (0–1): the light, times how straight its cells face the sun (straight up if no story sets it). */
function solarShares(sun: { x: number; y: number; z: number } | null): number[] {
  const to = new THREE.Vector3(sun?.x ?? 0, sun?.y ?? 1, sun?.z ?? 0).normalize(), ambient = lightPanel.light().ambient
  return assembly.parts.filter((p) => p.type === 'solar').map((p) => ambient * Math.max(0, new THREE.Vector3(0, 1, 0).applyQuaternion(meshes.get(p.id)!.quaternion).dot(to)))
}
view.renderer.setAnimationLoop(() => {
  const dt = clock.getDelta() // seconds since last frame
  elapsed += dt
  if (sim) playTime += dt
  const story = stories.find((s) => s.on())
  pushButtons.storyPress(story?.pressing() ?? false)
  fly(dt)
  labels.setVisible(!codePanel.hidden)
  if (sim && power) {
    power.unlimited = meter.unlimited() // can be switched while playing
    const motors = assembly.parts.filter((p) => p.type === 'motor')
    reading = power.step(Math.min(dt, 0.1), motors.map((motor) => ({ motor, power: runner.motorPower(motor), speed: sim!.motorSpeed(motor.id) })), (g) => runner.pin(g), (s) => sim!.servoEffort(s.id), solarShares(story?.sun() ?? null).reduce((a, b) => a + b, 0))
    for (const b of reading.burnt) burnouts.burn(b.motor, b.end, b.gpio)
    if (reading.state === 'empty' && runner.running) {
      runner.stop()
      codeUI.resetRunButton()
      codeUI.codeLog('The battery went flat, so the Servo Pi shut down and your program stopped.', 'error')
    }
  }
  const cut = !!sim && !!story?.powerCut() // a story's storm: no power for motors and servos
  sim?.setMotorPowers((m) => (cut ? 0 : driveOf(m)?.power ?? 0), (m) => (cut ? 0 : driveOf(m)?.volts ?? 0))
  const live = !cut && (reading?.state === 'ok' || reading?.state === 'unlimited') // the Servo Pi has power
  sim?.setServos((s) => (live && s.gpio !== undefined ? (s.type === 'stepper' ? runner.pin(s.gpio) : s.type === 'solenoid' ? (runner.pin(s.gpio) > 0 ? 1 : 0) : runner.servoAngle(s.gpio)) : null)) // a Stepper's pin carries the step it should be at
  parcels.stage(story?.crates() ?? [], story?.pad() ?? null)
  if (sim && story) { parcels.start(sim); parcels.update(sim, story.drops(), story.time(), dt, assembly, meshes) }
  sim?.step(dt)
  if (!sim) encoderTurns.clear()
  else for (const e of assembly.parts) {
    const motor = e.type === 'encoder' ? assembly.encoderMotor(e) : null
    if (motor) encoderTurns.set(e.id, (encoderTurns.get(e.id) ?? 0) + (sim.motorSpeed(motor.id) ?? 0) * dt)
  }
  labels.servoAngles(sim ? (id) => sim!.servoAngle(id) : null, (s) => (s.gpio !== undefined ? runner.servoAngle(s.gpio) : null))
  lineMission.update(!!sim, dt)
  for (const m of courseMissions) m.update(sim, dt)
  mission.update(sim ? { fastest: sim.fastest(), usedMah: reading?.usedMah ?? 0, unlimited: meter.unlimited() } : null, dt)
  burnouts.update(dt)
  strainMarks.update(sim?.overloaded() ?? [], dt)
  lightPanel.update(dt, story?.light() ?? null, story?.bodies() ?? [])
  lightPanel.updateClimate(story?.climate() ?? null)
  sinceSensed += dt
  if (sinceSensed > 1 / 30) { // 30 times a second: quick enough for a Line Sensor at driving speed
    sinceSensed = 0
    distances = readDistances(assembly, meshes)
    colors = readColors(assembly, meshes, floorPaint)
    motions = motionSensors.read(assembly, meshes, story?.movers() ?? [], elapsed)
    cones.update(motions, !!story, story?.walls ?? [])
    const { ambient, lamps } = lightPanel.light()
    lights = readLights(assembly, meshes, ambient, lamps, story?.bodies() ?? [])
    lineReads = readLines(assembly, meshes, floorPaint)
    limitReads = readLimits(assembly, meshes)
    // Temperature and Moisture Sensors: their tag shows what they read, over the part.
    const others = new Map(assembly.parts.filter((p) => p.type === 'temp' || p.type === 'moisture').flatMap((p) => {
      const mesh = meshes.get(p.id)
      if (!mesh?.visible) return []
      const c = lightPanel.climate()
      return [[p.id, { from: mesh.getWorldPosition(new THREE.Vector3()), text: p.type === 'temp' ? `${c.temperature.toFixed(1)} °C` : `soil ${c.moisture.toFixed(2)}` }] as const]
    }))
    readout.update(distances, colors, lights, lineReads, limitReads, others)
    runner.feed()
  }
  const powered = live
  cables.update({ power: (m) => driveOf(m)?.power ?? 0, pin: (gpio) => (powered ? runner.pin(gpio) : 0), amps: reading?.amps ?? 0 })
  // OLED Screens: the time since Play and the battery on top, then the program's prints, show() text or error (dark with no power).
  // Redrawn only when what they show changes.
  const playClock = `${Math.floor(playTime / 60)}:${String(Math.floor(playTime % 60)).padStart(2, '0')}`
  const battery = reading?.state === 'unlimited' ? 'USB' : reading ? `${reading.low ? 'low ' : ''}${Math.round(reading.charge * 100)}%` : ''
  const shown: ScreenView | null = sim && powered ? { status: [playClock, battery], ...runner.screen, idle: runner.running && !runner.ready ? 'Starting…' : 'Ready' } : null
  const drawn = JSON.stringify(shown)
  for (const p of assembly.parts) {
    const screen = p.type === 'oled' ? meshes.get(p.id)?.children[0]?.userData.screen as { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; drawn: string | null } | undefined : undefined
    if (screen && screen.drawn !== drawn) { screen.drawn = drawn; drawScreen(screen.canvas.getContext('2d')!, shown); screen.texture.needsUpdate = true }
  }
  const on = (test: (p: Part) => boolean) => powered && assembly.parts.some((p) => test(p) && p.gpio !== undefined && runner.pin(p.gpio) > 0)
  const buzzing = on((p) => p.type === 'buzzer')
  // Fans spin and Water Pumps pour while their Relay is on.
  const running = (p: Part) => powered && !!power?.running(p, (g) => runner.pin(g))
  for (const p of assembly.parts) {
    const model = onRelay(p.type) ? meshes.get(p.id)?.children[0] : undefined
    if (!model) continue
    const blades = model.userData.blades as THREE.Object3D | undefined, water = model.userData.water as THREE.Object3D | undefined
    if (blades && running(p)) blades.rotation.z -= dt * 45
    if (water) water.visible = running(p)
  }
  buzz(buzzing)
  const has = (test: (p: Part) => boolean) => assembly.parts.some(test)
  story?.update({
    playing: !!sim, going: !!sim && (runner.ready || !runner.running), buzzer: buzzing, light: on((p) => isLed(p.type)),
    fan: assembly.parts.some((p) => p.type === 'fan' && running(p)), pump: assembly.parts.some((p) => p.type === 'pump' && running(p)),
    sees: new Set([...motions.values()].flatMap((r) => r.sees)),
    beam: [...lights.values()].some((r) => r.lit.some((l) => l.beam)),
    colors: new Set(assembly.parts.filter((p) => isLed(p.type) && on((q) => q === p)).map((p) => LED_COLOR[p.type] ?? 'red')),
    servos: sim ? assembly.parts.filter((p) => p.type === 'servo').map((p) => sim!.servoAngle(p.id) ?? 0) : [],
    solenoids: sim ? assembly.parts.filter((p) => p.type === 'solenoid').map((p) => sim!.slideOut(p.id)) : [],
    actuators: sim ? assembly.parts.filter((p) => p.type === 'actuator').map((p) => sim!.slideOut(p.id)) : [],
    springs: sim ? assembly.parts.filter((p) => p.type === 'spring').map((p) => -sim!.slideOut(p.id)) : [],
    steppers: sim ? assembly.parts.filter((p) => p.type === 'stepper').map((p) => (sim!.servoAngle(p.id) ?? 90) - 90) : [],
    items: story ? parcels.items(assembly, meshes) : [],
    crates: parcels.crates(sim),
    solar: Math.max(0, ...solarShares(story?.sun() ?? null)),
    cargo: story ? assembly.parts.filter((p) => p.type === 'cargo').map((p) => new THREE.Box3().setFromObject(meshes.get(p.id)!).min.y) : [],
    has: { motion: has((p) => p.type === 'motion'), buzzer: has((p) => p.type === 'buzzer'), led: has((p) => isLed(p.type)), button: has((p) => p.type === 'button'), lightSensor: has((p) => p.type === 'lightSensor'), servo: has((p) => p.type === 'servo'), stepper: has((p) => p.type === 'stepper'), actuator: has((p) => p.type === 'actuator'), solenoid: has((p) => p.type === 'solenoid'), spring: has((p) => p.type === 'spring'), cam: assembly.wheels.some((w) => w.kind === 'cam' || w.kind === 'crank'), colors: new Set(assembly.parts.filter((p) => isLed(p.type)).map((p) => LED_COLOR[p.type] ?? 'red')), buttons: assembly.parts.filter((p) => p.type === 'button').length,
      temp: has((p) => p.type === 'temp'), moisture: has((p) => p.type === 'moisture'), adc: has((p) => p.type === 'adc'), relay: has((p) => p.type === 'relay'), fan: has((p) => p.type === 'fan'), pump: has((p) => p.type === 'pump'),
      cargo: assembly.parts.filter((p) => p.type === 'cargo').length, rack: has((p) => isRack(p.type)), motor: has((p) => p.type === 'motor'), motors: assembly.parts.filter((p) => p.type === 'motor').length, conveyor: has((p) => p.type === 'conveyor'), conveyors: assembly.parts.filter((p) => p.type === 'conveyor').length, colorSensor: has((p) => p.type === 'color'), claw: has((p) => p.type === 'claw'), solar: has((p) => p.type === 'solar') },
  }, dt)
  holograms.show(sim ? [] : [...lesson.holograms(), ...tutorialPanel.holograms(), ...(story?.holograms() ?? [])]) // not while it runs: they'd sit in the way
  holograms.update(elapsed)
  const first = assembly.parts[0] && meshes.get(assembly.parts[0].id), code = codeUI.code.get()
  const look: Look = {
    parts: assembly.parts, powered: powerProblem() === null, playing: !!sim, pinOn: (gpio) => powered && runner.pin(gpio) > 0,
    camera: { turn: view.controls.getAzimuthalAngle(), distance: view.controls.getDistance() },
    mates: assembly.mates.filter((m) => m.kind === 'fixed').length,
    driven: assembly.parts.filter((p) => assembly.isPlugged(p) && !!assembly.terminalFor(p.pins!.forward)?.driver).length,
    wheels: assembly.wheels.filter((w) => !w.teeth && assembly.parts.some((p) => p.id === w.motorId && p.type === 'motor')).length,
    code: { language: code.language === 'python' ? 'python' : 'blocks', blocks: [...JSON.stringify(code.blocks ?? '').matchAll(/"type":"(\w+)"/g)].map((m) => m[1]) },
    playTime, moved: sim && first && playFrom ? Math.hypot(first.position.x - playFrom.x, first.position.z - playFrom.z) : 0,
    powerShown: !document.getElementById('power-panel')!.hidden,
    ui: { tool: tool.tool, codeOpen: !codePanel.hidden, menuOpen: !document.getElementById('part-menu')!.hidden, propertiesOpen: !document.getElementById('properties')!.hidden },
  }
  lesson.update(look)
  tutorialPanel.update(look)
  meter.update(reading)
  view.render()
})
startMenu.boot()

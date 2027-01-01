import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { PULLEY_NAME, type PartType } from '../parts/assembly'
import { CATALOG, makeGearMesh, makePartMesh, makeTreadMesh, makeWheelMesh } from '../parts/catalog'
import { kindOf, onShaft, teethOf, type GearTool, type Tool } from './build-tool'

/**
 * What the parts sidebar offers, in groups. Descriptions say what each part is for, in a few words.
 * A part that comes in sizes lists them: the card picks the first, and the little size buttons pick the others.
 */
type Item = PartType | 'wheel' | 'wheelBig' | 'tread' | 'omni' | 'mecanum' | GearTool
const GROUPS: { title: string; closed?: boolean; items: { tool: Item; name: string; desc: string; sizes?: Item[] }[] }[] = [
  { title: 'Structure', items: [
    { tool: 'plate', name: 'Plate', desc: 'a base to build on', sizes: ['plate', 'plate2x4', 'plate2x8', 'plate6x8'] },
    { tool: 'brick1x4', name: 'Brick', desc: 'risers, spacers, walls', sizes: ['brick1x4', 'brick1x2', 'brick2x2', 'brick2x4'] },
    { tool: 'bar1x8', name: 'Bar', desc: 'long metal frame with holes', sizes: ['bar1x8', 'bar1x4', 'bar1x12', 'bar1x16'] },
    { tool: 'panel', name: 'Panel', desc: 'thin metal sheet with holes: walls, decks, boxes' },
    { tool: 'rod4', name: 'Rod', desc: 'goes through holes in bars and brackets: joins them, or is an axle', sizes: ['rod4', 'rod8', 'rod12'] },
    { tool: 'bracket', name: 'Angle Bracket', desc: 'an L: joins a flat part to a standing one', sizes: ['bracket', 'bracket2'] },
  ] },
  { title: 'Motion', items: [
    { tool: 'motor', name: 'Motor', desc: 'spins a wheel' },
    { tool: 'servo', name: 'Servo Motor', desc: 'turns to an angle and holds it: doors, gates, flippers' },
    { tool: 'claw', name: 'Claw', desc: 'grabs what is between its jaws: put it on an arm' },
    { tool: 'wheel', name: 'Wheel', desc: 'snaps on a shaft', sizes: ['wheel', 'wheelBig'] },
    { tool: 'gear24', name: 'Gear', desc: 'turns another shaft: slower and stronger, or faster', sizes: ['gear8', 'gear24', 'gear40'] },
    { tool: 'axle', name: 'Axle', desc: 'free wheels, or turned by a motor in line' },
    { tool: 'caster', name: 'Caster', desc: 'lets robots turn' },
    { tool: 'rack8', name: 'Rack', desc: 'a gear slides it in a straight line: lifts, doors, pushers', sizes: ['rack8', 'rack12'] },
    { tool: 'conveyor', name: 'Conveyor Belt', desc: 'carries things along: a motor beside its far end runs it' },
    { tool: 'hinge', name: 'Hinge', desc: 'a free joint: lids, doors, flaps' },
    { tool: 'turntable', name: 'Turntable', desc: 'its top spins freely: lazy Susans, rotating bases' },
  ] },
  { title: 'Electronics', items: [
    { tool: 'pi', name: 'Servo Pi', desc: 'runs your code' },
    { tool: 'driver', name: 'Motor Driver', desc: 'lets the Pi run 2 motors' },
    { tool: 'battery', name: 'Battery Pack', desc: 'powers your build', sizes: ['battery', 'battery2s'] },
    { tool: 'led', name: 'LED', desc: 'lights up from code', sizes: ['led', 'ledYellow', 'ledGreen'] },
    { tool: 'button', name: 'Push Button', desc: 'press it while your program runs' },
    { tool: 'buzzer', name: 'Buzzer', desc: 'beeps from code' },
    { tool: 'motion', name: 'Motion Sensor', desc: 'sees people and pets move' },
    { tool: 'lightSensor', name: 'Light Sensor', desc: 'measures how bright it is' },
    { tool: 'distance', name: 'Distance Sensor', desc: 'measures how far away things are' },
    { tool: 'color', name: 'Color Sensor', desc: 'sees the color below it' },
    { tool: 'line', name: 'Line Sensor', desc: 'sees a dark line on the floor' },
    { tool: 'temp', name: 'Temperature Sensor', desc: 'reads how warm the air is (°C)' },
  ] },
  // Start closed, so beginners see the basic parts first.
  { title: 'Advanced structure', closed: true, items: [
    { tool: 'standoff', name: 'Standoff', desc: 'a post: lifts a board up, light' },
    { tool: 'weight', name: 'Counterweight', desc: 'a heavy 500 g block: balances a crane or tipping arm' },
  ] },
  { title: 'Advanced motion', closed: true, items: [
    { tool: 'servo360', name: 'Continuous Servo', desc: 'keeps spinning at the speed you set: turntables, winches' },
    { tool: 'stepper', name: 'Stepper Motor', desc: 'turns an exact number of steps (200 a turn): dispensers, dials' },
    { tool: 'encoder', name: 'Wheel Encoder', desc: 'against a Gear Motor: counts its turns, so code can drive an exact distance' },
    { tool: 'actuator', name: 'Linear Actuator', desc: 'pushes its top straight out, slowly and strongly: doors, lifts' },
    { tool: 'solenoid', name: 'Solenoid', desc: 'a quick short push while its pin is on: kickers, latches' },
    { tool: 'omni', name: 'Omni Wheel', desc: 'grips only as it rolls; slides sideways on its rollers' },
    { tool: 'mecanum', name: 'Mecanum Wheel', desc: 'rollers at 45°: four in an X drive sideways' },
    { tool: 'tread', name: 'Tank Tread', desc: 'on a motor: grips rough ground, turns by skidding' },
    { tool: 'pulley24', name: 'Pulley', desc: 'a belt joins two in line, any distance apart: like gears, but turning the same way', sizes: ['pulley8', 'pulley24', 'pulley40'] },
    { tool: 'ujoint', name: 'Universal Joint', desc: 'on a shaft end: turns a Rod across it, round a corner, at the same speed' },
    { tool: 'collar', name: 'Axle Collar', desc: 'clamps anywhere on a Rod: a gear or wheel goes against it, so one rod carries several' },
    { tool: 'worm', name: 'Worm Gear', desc: 'turns a gear on a shaft across it, 1 tooth a turn: very slow, very strong, and holds with the power off' },
    { tool: 'cam', name: 'Cam', desc: 'pear-shaped, on a shaft: each turn its lobe presses what rests on it, then lets go' },
    { tool: 'crank', name: 'Crank', desc: 'a disk off its shaft: each turn it pushes what rests on it out and back, smoothly' },
    { tool: 'spring', name: 'Spring', desc: 'its top springs back out when pressed: under a cam, a return to rest' },
  ] },
  { title: 'Advanced electronics', closed: true, items: [
    { tool: 'solar', name: 'Solar Panel', desc: 'charges the battery in sunlight: face it at the sun' },
    { tool: 'oled', name: 'OLED Screen', desc: 'shows what your program prints, or big words' },
    { tool: 'rgb', name: 'RGB LED', desc: 'any color: mixes red, green and blue' },
    { tool: 'knob', name: 'Knob', desc: 'turn it during Play (needs the MCP3008 chip)' },
    { tool: 'joystick', name: 'Joystick', desc: 'push it around during Play (needs the MCP3008 chip)' },
    { tool: 'adc', name: 'MCP3008 Chip', desc: 'lets the Pi read knobs and joysticks' },
    { tool: 'moisture', name: 'Moisture Sensor', desc: 'how wet the soil is (needs the MCP3008 chip)' },
    { tool: 'relay', name: 'Relay', desc: 'lets the Pi switch a fan or pump on' },
    { tool: 'fan', name: 'Fan', desc: 'blows air: cools things (needs a Relay)' },
    { tool: 'pump', name: 'Water Pump', desc: 'waters plants (needs a Relay)' },
    { tool: 'limit', name: 'Limit Switch', desc: 'pressed when something bumps its lever' },
  ] },
  { title: 'Mission', items: [
    { tool: 'cargo', name: 'Cargo Box', desc: 'carry or push it from A to B (Delivery Bot mission)' },
  ] },
]

/** Builds the parts sidebar, with a little picture of each part rendered from its real 3D model. */
export function buildLibrary(container: HTMLElement, onPick: (tool: Tool) => void): void {
  const pictures = renderThumbnails(GROUPS.flatMap((g) => g.items.map((i) => i.tool)))
  for (const group of GROUPS) {
    // Each group folds open and closed from its header. The Advanced groups start closed.
    const section = Object.assign(document.createElement('div'), { className: group.closed ? 'library-section collapsed' : 'library-section' })
    const header = Object.assign(document.createElement('button'), { className: 'library-group', title: `Show or hide the ${group.title.toLowerCase()} parts` })
    header.append(
      Object.assign(document.createElement('span'), { className: 'caret', textContent: '▾' }),
      group.title,
      Object.assign(document.createElement('span'), { className: 'count', textContent: String(group.items.length) })
    )
    const items = Object.assign(document.createElement('div'), { className: 'library-items' })
    const inner = document.createElement('div')
    items.append(inner)
    header.addEventListener('click', () => section.classList.toggle('collapsed'))
    section.append(header, items)
    container.append(section)
    for (const item of group.items) {
      // A div, not a button: it holds the size buttons, and a button can't hold buttons.
      const card = Object.assign(document.createElement('div'), { className: 'part-card', role: 'button', tabIndex: 0 })
      card.dataset.part = item.tool
      card.title = item.tool.startsWith('rod') ? 'Rod: click a hole in a Bar or Angle Bracket, and it goes through it' : onShaft(item.tool) ? `${item.name}: point at the end of a motor or axle shaft, then click` : `${CATALOG[item.tool as PartType].name}: click to pick, then click in the scene`
      card.append(
        Object.assign(document.createElement('img'), { src: pictures.get(item.tool)!, alt: '' }),
        Object.assign(document.createElement('span'), { className: 'name', textContent: item.name }),
        Object.assign(document.createElement('span'), { className: 'desc', textContent: item.desc })
      )
      if (item.sizes) {
        const sizes = Object.assign(document.createElement('span'), { className: 'sizes' })
        for (const size of item.sizes) {
          const teeth = teethOf(size)
          const { w, d, size: label, name } = teeth && size.startsWith('pulley') ? { w: 0, d: 0, size: PULLEY_NAME[teeth][0], name: `${PULLEY_NAME[teeth]} pulley: the size of a ${teeth}-tooth gear` }
            : teeth ? { w: 0, d: 0, size: `${teeth}T`, name: `${PULLEY_NAME[teeth]} gear: ${teeth} teeth` }
            : size === 'wheel' ? { w: 0, d: 0, size: '90 mm', name: 'Wheel: fits right on a motor on a plate' }
            : size === 'wheelBig' ? { w: 0, d: 0, size: '140 mm', name: 'Large Wheel: room for a big gear' }
            : CATALOG[size as PartType]
          const pill = Object.assign(document.createElement('button'), { className: 'size', textContent: label ?? `${w}×${d}`, title: size.startsWith('rod') ? `${name}: ${label} studs long` : name })
          pill.dataset.part = size
          pill.addEventListener('click', (e) => { e.stopPropagation(); onPick(size) })
          sizes.append(pill)
        }
        card.append(sizes)
      }
      card.addEventListener('click', () => onPick(item.tool))
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter') onPick(item.tool) })
      inner.append(card)
    }
  }
}

/** Renders each part once, with the same studio lighting as the scene, into a small PNG. */
function renderThumbnails(tools: Item[]): Map<string, string> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(2)
  renderer.setSize(128, 104)
  const scene = new THREE.Scene()
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
  const sun = new THREE.DirectionalLight(0xffffff, 1.4)
  sun.position.set(1, 2, 1.5)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera(30, 128 / 104, 0.001, 10)
  const out = new Map<string, string>()
  for (const tool of tools) {
    const teeth = teethOf(tool)
    const object = tool === 'tread' ? makeTreadMesh() : tool === 'omni' || tool === 'mecanum' ? makeWheelMesh('x', undefined, undefined, false, tool) : tool === 'wheel' || tool === 'wheelBig' ? makeWheelMesh('x', undefined, undefined, tool === 'wheelBig')
      : teeth ? makeGearMesh(teeth, 'x', undefined, undefined, kindOf(tool))
      : makePartMesh(tool as PartType, { x: 0, y: 0, z: 0, w: CATALOG[tool as PartType].w, h: CATALOG[tool as PartType].h, d: CATALOG[tool as PartType].d })
    // Center the part and back the camera off until it fits.
    const box = new THREE.Box3().setFromObject(object)
    object.position.sub(box.getCenter(new THREE.Vector3()))
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius
    camera.position.set(1, 0.75, 1.15).normalize().multiplyScalar(radius / Math.sin((camera.fov * Math.PI) / 360) * 0.95)
    camera.lookAt(0, 0, 0)
    scene.add(object)
    renderer.render(scene, camera)
    out.set(tool, renderer.domElement.toDataURL())
    scene.remove(object)
  }
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}

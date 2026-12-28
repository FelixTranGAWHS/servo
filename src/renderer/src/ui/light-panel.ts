import * as THREE from 'three'
import { LIGHT, skyLight, type Body, type Lamp } from '../physics/light'
import { beamEnd } from '../physics/sensors'
import type { Climate } from '../missions/story'

/** A whole day on the running clock takes this long (s): sped up, so a class sees a night go by. */
const DAY_SECONDS = 120
/** A desk lamp's bulb height (m), and how bright it is to a Light Sensor (1: reads 1 from LIGHT.lampReach away). */
const LAMP = { height: 0.13, power: 1 }

/**
 * ☀ Light (top bar): the time of day (a slider, or a clock that runs fast), and a desk lamp to drag around the floor, so
 * Light Sensors have something to read. The 3D view darkens at night. A story with its own light (Street lights, Museum
 * tripwire) sets it instead, and its lasers are drawn here as red beams that stop at whatever blocks them.
 */
export function createLightPanel(o: { scene: THREE.Scene; dom: HTMLElement; camera: THREE.Camera; meshes: Map<number, THREE.Object3D>; setDaylight: (k: number) => void }) {
  const toggle = document.getElementById('toggle-light')!
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const panel = el('div', 'light-panel')
  panel.hidden = true
  const time = el('span', 'pm-battery')
  const head = el('div', 'pm-head')
  head.append(el('span', 'pm-title', '☀ Light'), time)
  const slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '24', step: '0.25', value: '12', title: 'The time of day' })
  const row = (text: string, hint: string) => {
    const box = el('label', 'pm-unlimited'), check = Object.assign(document.createElement('input'), { type: 'checkbox' })
    box.append(check, el('span', '', text), el('span', 'pm-hint', hint))
    return { box, check }
  }
  const run = row('Run the clock', `a whole day in ${DAY_SECONDS / 60} minutes`)
  const lampRow = row('Desk lamp', 'drag it around the floor')
  const story = el('div', 'pm-hint', 'The story sets the light.')
  // The room's air and a pot of soil, for Temperature and Moisture Sensors.
  const range = (min: number, max: number, step: number, value: number, title: string) => Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), title })
  const tempSlider = range(0, 45, 0.5, 21, 'How warm the room is'), soilSlider = range(0, 1, 0.01, 0.5, 'How wet the soil a Moisture Sensor is in is')
  const tempText = el('span', 'pm-battery'), soilText = el('span', 'pm-battery')
  const roomHead = el('div', 'pm-head'), soilHead = el('div', 'pm-head')
  roomHead.append(el('span', 'pm-label', 'Room temperature'), tempText)
  soilHead.append(el('span', 'pm-label', 'Soil'), soilText)
  const climateNote = el('div', 'pm-hint', 'The story sets the air and soil.')
  panel.append(head, slider, run.box, lampRow.box, story, roomHead, tempSlider, soilHead, soilSlider, climateNote)
  document.getElementById('viewport')!.append(panel)
  toggle.addEventListener('click', () => { panel.hidden = !panel.hidden; toggle.classList.toggle('active', !panel.hidden) })

  let hour = 12
  slider.addEventListener('input', () => { hour = Number(slider.value) })

  // The lamp: a round foot, a post up the middle and a shade around its bulb. It lights the parts around it too (a real light, no shadows).
  const lamp = new THREE.Group()
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.4, metalness: 0.5 })
  const part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, x = 0) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, 0); mesh.castShadow = true; lamp.add(mesh); return mesh }
  part(new THREE.CylinderGeometry(0.035, 0.04, 0.008, 28), metal, 0.004)
  part(new THREE.CylinderGeometry(0.004, 0.004, LAMP.height - 0.018, 10), metal, (LAMP.height - 0.018) / 2 + 0.008)
  part(new THREE.ConeGeometry(0.03, 0.03, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2b134, side: THREE.DoubleSide, roughness: 0.5 }), LAMP.height + 0.008)
  const bulb = part(new THREE.SphereGeometry(0.01, 16, 10), new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1c0, emissiveIntensity: 3 }), LAMP.height - 0.004)
  bulb.castShadow = false
  const glow = new THREE.PointLight(0xfff1d0, 0.5, 0.9, 2)
  glow.position.copy(bulb.position)
  lamp.add(glow)
  lamp.position.set(0.3, 0, 0.3)
  lamp.visible = false
  o.scene.add(lamp)
  lampRow.check.addEventListener('change', () => { lamp.visible = lampRow.check.checked })

  // Drag the lamp: grab it (building or playing) and it slides along the floor under the pointer.
  const raycaster = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
  let dragging = false
  const aim = (e: PointerEvent) => {
    const r = o.dom.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), o.camera)
  }
  const onLamp = (e: PointerEvent) => { aim(e); return lamp.visible && raycaster.intersectObject(lamp, true).length > 0 }
  o.dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !onLamp(e)) return
    e.stopImmediatePropagation() // not a camera orbit, and not a click for the build tool
    dragging = true
  }, { capture: true })
  o.dom.addEventListener('pointermove', (e) => {
    if (dragging) {
      aim(e)
      if (raycaster.ray.intersectPlane(floor, hit)) lamp.position.set(hit.x, 0, hit.z)
      e.stopImmediatePropagation()
    }
  }, { capture: true })
  o.dom.addEventListener('pointerup', (e) => { if (dragging) { dragging = false; e.stopImmediatePropagation() } }, { capture: true })
  addEventListener('pointerup', () => { dragging = false })

  // A story's lasers: a thin glowing red rod from the laser to whatever stops it (brighter than white, so it blooms).
  const beams: THREE.Mesh[] = []
  const beamGeo = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 8).translate(0, 0.5, 0) // from its end, along +y
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.25) })
  const up = new THREE.Vector3(0, 1, 0)

  let now: { ambient: number; lamps: Lamp[] } = { ambient: skyLight(12), lamps: [] }
  const clock = (h: number) => `${Math.floor(h % 24)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`

  /** Call every frame, with the story's light if it sets it, and its characters (they block beams). */
  function update(dt: number, storyLight: { ambient: number; hour?: number; lamps: Lamp[] } | null, bodies: Body[]): void {
    if (!storyLight && run.check.checked) { hour = (hour + (dt * 24) / DAY_SECONDS) % 24; slider.value = String(hour) }
    for (const c of [slider, run.check, lampRow.check]) c.disabled = !!storyLight
    story.hidden = !storyLight
    lamp.visible = !storyLight && lampRow.check.checked // a story's light is its own: the desk lamp waits for it to end
    const deskLamp: Lamp[] = lamp.visible ? [{ x: lamp.position.x + bulb.position.x, y: bulb.position.y, z: lamp.position.z, power: LAMP.power }] : []
    now = storyLight ? { ambient: storyLight.ambient, lamps: storyLight.lamps } : { ambient: skyLight(hour), lamps: deskLamp }
    const shown = storyLight ? storyLight.hour : hour
    time.textContent = shown === undefined ? (now.ambient > 0.2 ? 'lights on' : 'lights off') : clock(shown)
    o.setDaylight((now.ambient - LIGHT.night) / (LIGHT.day - LIGHT.night))
    const lasers = now.lamps.filter((l): l is Lamp & { beam: Lamp['beam'] & object } => !!l.beam)
    while (beams.length < lasers.length) { const b = new THREE.Mesh(beamGeo, beamMat); b.raycast = () => {}; o.scene.add(b); beams.push(b) }
    beams.forEach((b, i) => {
      b.visible = i < lasers.length
      if (!b.visible) return
      const l = lasers[i]
      b.position.set(l.x, l.y, l.z)
      b.quaternion.setFromUnitVectors(up, new THREE.Vector3(l.beam.x, l.beam.y, l.beam.z))
      b.scale.y = b.position.distanceTo(beamEnd(l, o.meshes, bodies, 2))
    })
  }

  /** Call every frame, with the story's air and soil if it sets them. */
  function updateClimate(storyClimate: Climate | null): void {
    for (const c of [tempSlider, soilSlider]) c.disabled = !!storyClimate
    climateNote.hidden = !storyClimate
    climateNow = storyClimate ?? { temperature: Number(tempSlider.value), moisture: Number(soilSlider.value) }
    tempText.textContent = `${climateNow.temperature.toFixed(1)} °C`
    soilText.textContent = climateNow.moisture < 0.3 ? 'dry' : climateNow.moisture > 0.75 ? 'soaked' : 'damp'
  }
  let climateNow: Climate = { temperature: 21, moisture: 0.5 }

  return {
    update,
    updateClimate,
    /** The air (°C) and soil wetness (0–1) now, for Temperature and Moisture Sensors. */
    climate: () => climateNow,
    /** The time of day on the panel's clock (hours). */
    hour: () => hour,
    /** The light everywhere now (0–1: the sky's, or a story room's) and the lamps, for the Light Sensors. */
    light: () => now,
  }
}

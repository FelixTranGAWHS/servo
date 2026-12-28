import * as THREE from 'three'
import { SENSOR_RANGE, type ColorReading, type DistanceReading, type LightReading, type LineReading } from '../physics/sensors'

/**
 * Live readout over each sensor: a tag with what it measures ("32 cm", a Color Sensor's color: "red" and a swatch, or a Light Sensor's "light 0.72"), and a
 * faint beam from its eye to the thing it sees, so students can tell what it's pointed at. Shown while building and playing.
 */
export function createSensorReadout(scene: THREE.Scene) {
  const shown = new Map<number, { tag: THREE.Sprite; beam: THREE.Line; text: string }>()
  const beamMat = new THREE.LineBasicMaterial({ color: 0x4dabf7, transparent: true, opacity: 0.8 })
  return {
    update(distances: Map<number, DistanceReading>, colors: Map<number, ColorReading>, lights: Map<number, LightReading>, lines: Map<number, LineReading> = new Map(), limits: Map<number, { pressed: boolean; from: THREE.Vector3; to: THREE.Vector3 }> = new Map(), others: Map<number, { from: THREE.Vector3; text: string }> = new Map()): void {
      const readings = new Map<number, { from: THREE.Vector3; to: THREE.Vector3; text: string; swatch?: string }>([
        ...[...distances].map(([id, r]) => [id, { ...r, text: r.distance >= SENSOR_RANGE ? 'nothing ahead' : `${Math.round(r.distance * 100)} cm` }] as const),
        ...[...colors].map(([id, r]) => [id, { ...r, text: r.name, swatch: `rgb(${r.rgb.join(',')})` }] as const),
        ...[...lines].map(([id, r]) => [id, { ...r, text: r.line ? 'line' : 'no line', swatch: r.line ? '#1f2226' : '#ffffff' }] as const),
        ...[...limits].map(([id, r]) => [id, { ...r, text: r.pressed ? 'pressed' : 'not pressed' }] as const),
        ...[...others].map(([id, r]) => [id, { from: r.from, to: r.from, text: r.text }] as const),
        ...[...lights].map(([id, r]) => [id, { from: r.from, to: r.from, text: `light ${r.value.toFixed(2)}`, swatch: `hsl(45, 100%, ${Math.round(8 + r.value * 80)}%)` }] as const),
      ])
      for (const [id, r] of readings) {
        let s = shown.get(id)
        if (!s) {
          s = { tag: makeTag(), beam: new THREE.Line(new THREE.BufferGeometry(), beamMat), text: '' }
          s.beam.raycast = () => {}
          scene.add(s.tag, s.beam)
          shown.set(id, s)
        }
        s.beam.geometry.setFromPoints([r.from, r.to])
        s.tag.position.copy(r.from).add(new THREE.Vector3(0, 0.03, 0))
        const key = r.text + (r.swatch ?? '')
        if (key !== s.text) { s.text = key; draw(s.tag, r.text, r.swatch) }
      }
      for (const [id, s] of shown) {
        if (readings.has(id)) continue
        scene.remove(s.tag, s.beam)
        s.beam.geometry.dispose()
        ;(s.tag.material as THREE.SpriteMaterial).map?.dispose()
        s.tag.material.dispose()
        shown.delete(id)
      }
    },
  }
}

function makeTag(): THREE.Sprite {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 64 })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // Same size on screen however far away, and drawn over the robot so it's never hidden behind a part (like the motor tags).
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false }))
  sprite.scale.set(0.1, 0.025, 1)
  sprite.renderOrder = 10
  sprite.raycast = () => {}
  return sprite
}

function draw(tag: THREE.Sprite, text: string, swatch?: string): void {
  const texture = (tag.material as THREE.SpriteMaterial).map as THREE.CanvasTexture
  const canvas = texture.image as HTMLCanvasElement
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#1f2633'
  ctx.beginPath(); ctx.roundRect(4, 6, 248, 52, 26); ctx.fill()
  ctx.fillStyle = '#4dabf7' // the beam's blue, so the tag reads as "this sensor's reading"
  ctx.font = 'bold 32px system-ui, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  if (swatch) {
    // The color it sees, in a dot beside its name (ringed, so black and white dots show on the dark tag too).
    ctx.fillStyle = swatch; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(44, 32, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(text, 148, 33)
  } else ctx.fillText(text, 128, 33)
  texture.needsUpdate = true
}

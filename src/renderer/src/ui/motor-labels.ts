import * as THREE from 'three'
import type { Assembly, Part } from '../parts/assembly'
import { CATALOG, U } from '../parts/catalog'

/**
 * Name tags floating over each motor ("Gear Motor #2") and Servo Motor, matching the names in the code blocks, so you can
 * tell which is which. Shown while the code panel is open. A tag is a child of its part, so it rides along in the
 * simulation. While playing, a servo's tag shows its angle, and where it's told to go if it isn't there (a heavy load).
 */
export function createMotorLabels(assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
  const tags: THREE.Sprite[] = []
  let shown = false
  return {
    /** Adds tags to new motor meshes (after placing, undo or paste). */
    sync(): void {
      tags.length = 0
      for (const part of assembly.parts) {
        if (part.type !== 'motor' && part.type !== 'servo') continue
        const mesh = meshes.get(part.id)
        if (!mesh) continue
        let tag = mesh.children.find((c) => c.userData.motorTag) as THREE.Sprite | undefined
        if (!tag) {
          tag = makeTag(`${CATALOG[part.type].name} #${part.id}`, part.type === 'servo' ? '#9cc0ff' : '#ffd43b')
          tag.userData.part = part.id
          // Just above the motor, in the world: the mesh may be tipped, so turn "up" into its own frame.
          tag.position.set(0, (part.h * U) / 2 + 0.018, 0).applyQuaternion(mesh.quaternion.clone().invert())
          mesh.add(tag)
        }
        tag.visible = shown
        tags.push(tag)
      }
    },
    /** While playing (actual given): each servo's tag shows its angle now, and the angle it's told if that's 3° or more away. */
    servoAngles(actual: ((id: number) => number | null) | null, asked: (servo: Part) => number | null): void {
      for (const tag of tags) {
        const part = assembly.parts.find((p) => p.id === tag.userData.part && p.type === 'servo')
        if (!part) continue
        const now = actual?.(part.id) ?? null, want = actual ? asked(part) : null
        const text = now === null ? `${CATALOG.servo.name} #${part.id}`
          : want === null ? `Servo #${part.id} · ${Math.round(now)}° · limp`
          : `Servo #${part.id} · ${Math.round(now)}°${Math.abs(want - now) >= 3 ? ` → ${Math.round(want)}°` : ''}`
        if (text !== tag.userData.text) draw(tag, text, '#9cc0ff')
      }
    },
    setVisible(on: boolean): void {
      if (on === shown) return
      shown = on
      for (const t of tags) t.visible = on
    },
  }
}

/** Paints a tag's text: motor yellow for motors, so it reads as "this motor"; servo blue for servos. */
function draw(sprite: THREE.Sprite, text: string, color: string): void {
  const canvas = sprite.userData.canvas as HTMLCanvasElement
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#1f2633'
  ctx.beginPath(); ctx.roundRect(4, 6, 248, 52, 26); ctx.fill()
  ctx.fillStyle = color
  ctx.font = `bold ${text.length > 16 ? 24 : 30}px system-ui, sans-serif` // the servo's angle readout is longer than a name
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 33, 236)
  sprite.userData.text = text
  ;(sprite.material.map as THREE.CanvasTexture).needsUpdate = true
}

function makeTag(text: string, color: string): THREE.Sprite {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 64 })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // Same size on screen however far away, and drawn over the robot so a tag is never hidden behind a part.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false }))
  sprite.scale.set(0.12, 0.03, 1)
  sprite.renderOrder = 10
  sprite.raycast = () => {} // never in the way of clicks
  sprite.userData.motorTag = true
  sprite.userData.canvas = canvas
  draw(sprite, text, color)
  return sprite
}

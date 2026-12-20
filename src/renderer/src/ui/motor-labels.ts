import * as THREE from 'three'
import type { Assembly } from '../parts/assembly'
import { CATALOG, U } from '../parts/catalog'

/**
 * Name tags floating over each motor ("TT Motor #2"), matching the names in the code blocks, so you can tell which
 * motor is which. Shown while the code panel is open. A tag is a child of its motor, so it rides along in the simulation.
 */
export function createMotorLabels(assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
  const tags: THREE.Sprite[] = []
  let shown = false
  return {
    /** Adds tags to new motor meshes (after placing, undo or paste). */
    sync(): void {
      tags.length = 0
      for (const part of assembly.parts) {
        if (part.type !== 'motor') continue
        const mesh = meshes.get(part.id)
        if (!mesh) continue
        let tag = mesh.children.find((c) => c.userData.motorTag) as THREE.Sprite | undefined
        if (!tag) {
          tag = makeTag(`${CATALOG.motor.name} #${part.id}`)
          // Just above the motor, in the world: the mesh may be tipped, so turn "up" into its own frame.
          tag.position.set(0, (part.h * U) / 2 + 0.018, 0).applyQuaternion(mesh.quaternion.clone().invert())
          mesh.add(tag)
        }
        tag.visible = shown
        tags.push(tag)
      }
    },
    setVisible(on: boolean): void {
      if (on === shown) return
      shown = on
      for (const t of tags) t.visible = on
    },
  }
}

function makeTag(text: string): THREE.Sprite {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 64 })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#1f2633'
  ctx.beginPath(); ctx.roundRect(4, 6, 248, 52, 26); ctx.fill()
  ctx.fillStyle = '#ffd43b' // motor yellow, so it reads as "this motor"
  ctx.font = 'bold 30px system-ui, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 33)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // Same size on screen however far away, and drawn over the robot so a tag is never hidden behind a part.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false }))
  sprite.scale.set(0.12, 0.03, 1)
  sprite.renderOrder = 10
  sprite.raycast = () => {} // never in the way of clicks
  sprite.userData.motorTag = true
  return sprite
}

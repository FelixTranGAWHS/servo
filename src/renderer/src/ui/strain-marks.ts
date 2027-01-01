import * as THREE from 'three'
import { textTag } from './text-tag'

/**
 * During Play, a joint bent past what its pins hold (Simulation.overloaded) gets a pulsing red dot where it is and a tag
 * saying how far over it is: "Too much load · 140%". The cure is more studs across it, or support closer to the load.
 */
export function createStrainMarks(scene: THREE.Scene) {
  const marks: { dot: THREE.Mesh; tag: ReturnType<typeof textTag> }[] = []
  const red = new THREE.MeshBasicMaterial({ color: 0xff2d2d, transparent: true, opacity: 0.85, depthTest: false })
  const dotGeo = new THREE.SphereGeometry(0.007, 16, 12)
  let clock = 0

  const mark = (i: number) => {
    if (!marks[i]) {
      const dot = new THREE.Mesh(dotGeo, red)
      dot.renderOrder = 10
      dot.raycast = () => {}
      const tag = textTag()
      scene.add(dot, tag.sprite)
      marks[i] = { dot, tag }
    }
    return marks[i]
  }

  return {
    /** Every frame: one mark per overloaded joint (none when not playing). */
    update(joints: { share: number; at: THREE.Vector3 }[], dt: number): void {
      clock += dt
      red.opacity = 0.55 + 0.35 * Math.sin(clock * 8)
      joints.forEach((j, i) => {
        const { dot, tag } = mark(i)
        dot.position.copy(j.at); tag.sprite.position.copy(j.at)
        dot.visible = tag.sprite.visible = true
        tag.set(`Too much load · ${Math.round(j.share * 100)}%`, '#b3261e')
      })
      for (let i = joints.length; i < marks.length; i++) marks[i].dot.visible = marks[i].tag.sprite.visible = false
    },
  }
}

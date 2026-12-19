import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ControlLeft', 'ControlRight']
const SPEED = 1.2 // in camera-distances per second: zoomed in moves slowly for fine work, zoomed out moves fast

/**
 * Fly the camera like a game: W/S forward and back, A/D left and right, Space up, Ctrl down.
 * Moves the camera and the point it orbits around together, so the mouse orbit keeps working.
 */
export function setupFlyKeys(camera: THREE.Camera, controls: OrbitControls): (dt: number) => void {
  const held = new Set<string>()
  // Typing code or a number must not move the camera.
  const typing = (e: KeyboardEvent) => !!(e.target as Element).closest?.('#code-panel, #properties, dialog, input, textarea, select')
  addEventListener('keydown', (e) => { if (KEYS.includes(e.code) && !typing(e)) { held.add(e.code); if (e.code === 'Space') e.preventDefault() } })
  addEventListener('keyup', (e) => held.delete(e.code))
  addEventListener('blur', () => held.clear()) // keys let go in another window would otherwise stay "held"

  const forward = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3()
  return (dt) => {
    if (!held.size) return
    camera.getWorldDirection(forward)
    forward.y = 0
    forward.normalize() // W moves along the floor, not into it
    right.crossVectors(forward, camera.up)
    const on = (code: string) => (held.has(code) ? 1 : 0)
    move.set(0, 0, 0)
      .addScaledVector(forward, on('KeyW') - on('KeyS'))
      .addScaledVector(right, on('KeyD') - on('KeyA'))
      .addScaledVector(camera.up, on('Space') - Math.max(on('ControlLeft'), on('ControlRight')))
    if (!move.lengthSq()) return
    move.normalize().multiplyScalar(SPEED * camera.position.distanceTo(controls.target) * Math.min(dt, 0.1))
    move.y = Math.max(move.y, -controls.target.y) // the orbit point never goes under the floor
    camera.position.add(move)
    controls.target.add(move)
  }
}

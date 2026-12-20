import * as THREE from 'three'
import type { Assembly, Part, WireEnd } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { physicalPin } from '../parts/servo-pi'
import { ELECTRIC } from '../physics/config'

/**
 * Safe-to-fail: a motor wired straight to a GPIO pin burns the pin out. The pin turns black and puffs smoke, and a
 * pop-up (once per Play) explains why a Motor Driver is needed. Stop puts everything back: a fresh board.
 */
export function createBurnouts(assembly: Assembly, meshes: Map<number, THREE.Object3D>) {
  const charred = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, emissive: 0xff4d00, emissiveIntensity: 0.9 })
  const restore: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = []
  const puffs: { sprite: THREE.Sprite; age: number; drift: THREE.Vector3 }[] = []
  let told = false

  return {
    /** A pin just burnt: char it, start the smoke, and explain (the first time this run). */
    burn(motor: Part, end: WireEnd, gpio: number): void {
      const pi = assembly.parts.find((p) => p.type === 'pi')
      let pin: THREE.Object3D | null = null
      meshes.get(pi?.id ?? -1)?.traverse((o) => { if (!pin && o.userData.port?.pin === physicalPin(gpio)) pin = o })
      const visible = (pin as THREE.Object3D | null)?.children[0]
      if (pin && visible instanceof THREE.Mesh) {
        restore.push({ mesh: visible, material: visible.material })
        visible.material = charred
        for (let i = 0; i < 10; i++) {
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexture(), transparent: true, depthWrite: false, opacity: 0 }))
          sprite.raycast = () => {}
          ;(pin as THREE.Object3D).add(sprite)
          puffs.push({ sprite, age: -i * 0.12, drift: new THREE.Vector3((Math.random() - 0.5) * 0.004, 0.012 + Math.random() * 0.006, (Math.random() - 0.5) * 0.004) })
        }
      }
      if (!told) { told = true; explain(motor, end, gpio) }
    },
    /** Every frame: the smoke rises, grows and fades; the glow of the hot pin cools down. */
    update(dt: number): void {
      charred.emissiveIntensity = Math.max(0, charred.emissiveIntensity - dt * 0.4)
      for (const p of puffs) {
        p.age += dt
        const t = Math.max(0, p.age)
        p.sprite.position.copy(p.drift).multiplyScalar(t)
        p.sprite.scale.setScalar(0.004 + t * 0.006)
        p.sprite.material.opacity = p.age < 0 ? 0 : Math.max(0, 0.7 * (1 - t / 2.5))
      }
    },
    /** Stop: a fresh board, with no burnt pins. */
    reset(): void {
      for (const { mesh, material } of restore) mesh.material = material
      restore.length = 0
      for (const p of puffs) { p.sprite.removeFromParent(); p.sprite.material.dispose() }
      puffs.length = 0
      charred.emissiveIntensity = 0.9
      told = false
    },
  }
}

function explain(motor: Part, end: WireEnd, gpio: number): void {
  const dialog = document.createElement('dialog')
  dialog.className = 'confirm burnout'
  const p = (text: string, className = '') => Object.assign(document.createElement('p'), { textContent: text, className })
  const ma = Math.round(ELECTRIC.gpioMaxAmps * 1000)
  dialog.append(
    Object.assign(document.createElement('h3'), { textContent: `Pop! Pin ${physicalPin(gpio)} (GPIO ${gpio}) burnt out` }),
    p(`${CATALOG.motor.name} #${motor.id}'s ${end === 'forward' ? 'red' : 'black'} wire is plugged straight into the Servo Pi. A GPIO pin can only give about ${ma} mA: plenty for an LED. This motor needs ${Math.round(ELECTRIC.motorNoLoadAmps * 1000)} mA just to spin, and up to ${ELECTRIC.motorStallAmps} A when it pushes hard. That's about ${Math.round(ELECTRIC.motorStallAmps / ELECTRIC.gpioMaxAmps)}× too much, so the pin overheated.`),
    p('Fix: add a Motor Driver (Electronics). It takes the motor\'s power from the battery, and the Servo Pi only sends it tiny on/off signals. Put one on your robot and the motor wires move onto its terminals.'),
    p('On a real board that pin (or the whole Pi) would be ruined for good. In Servo, press Stop and you get a fresh board.', 'hint'),
  )
  const buttons = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
  const ok = Object.assign(document.createElement('button'), { className: 'primary', textContent: 'Got it' })
  buttons.append(ok)
  dialog.append(buttons)
  document.body.append(dialog)
  dialog.showModal()
  ok.focus()
  ok.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => dialog.remove())
}

let smoke: THREE.Texture | null = null // made on first use: it needs a canvas
function smokeTexture(): THREE.Texture {
  if (smoke) return smoke
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 })
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(90,90,95,0.9)')
  g.addColorStop(1, 'rgba(90,90,95,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return (smoke = new THREE.CanvasTexture(canvas))
}

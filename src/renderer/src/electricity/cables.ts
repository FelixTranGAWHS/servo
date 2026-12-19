import * as THREE from 'three'
import type { Assembly, Part, WireEnd } from '../parts/assembly'
import { physicalPin } from '../parts/servo-pi'

// Each motor has two wires to the Servo Pi: red from its forward terminal to its forward GPIO pin, black from its
// backward terminal to its backward pin. Just like Motor(forward=17, backward=18) in code. Every wire ends in a
// plug at each end (motor side and Pi side). Students unplug either end, and plug it back in (see ui/port-hover.ts).
// shortcut: a real motor needs a motor driver between it and the Pi; that (and burnt-out pins) comes with power in milestone 5.

const RADIUS = 0.0011
const COLORS: Record<WireEnd, number> = { forward: 0xe53935, backward: 0x2b2b2b }
const piPlugGeo = new THREE.BoxGeometry(0.0028, 0.0068, 0.0028) // a jumper-wire plug, standing up on its pin
const motorPlugGeo = new THREE.BoxGeometry(0.0034, 0.0034, 0.0042) // the small connector at the motor's terminal

/** Which end of a wire: the one at the Servo Pi pin, or the one at the motor. */
export type Side = 'pi' | 'motor'
/** Clickable plugs carry this in userData.wire. */
export interface PlugInfo { motorId: number; end: WireEnd; side: Side }
interface Cable { tube: THREE.Mesh; plugs: Record<Side, THREE.Mesh>; key: string }
/** A plug the student picked up: it follows the mouse. */
export interface Carry extends PlugInfo { point: THREE.Vector3 }

export class Cables {
  carry: Carry | null = null
  private cables = new Map<string, Cable>() // "motorId:forward"
  private group = new THREE.Group()

  constructor(scene: THREE.Scene, private assembly: Assembly, private meshes: Map<number, THREE.Object3D>) {
    scene.add(this.group)
  }

  /** Both plugs of every wire, for clicking. Each has userData.wire: PlugInfo. */
  plugs(): THREE.Object3D[] {
    return [...this.cables.values()].flatMap((c) => [c.plugs.pi, c.plugs.motor]).filter((p) => p.visible)
  }

  /** Call every frame: re-routes wires whose ends moved, and lights up wires that carry current. */
  update(power: (motor: Part) => number): void {
    const pi = this.assembly.parts.find((p) => p.type === 'pi') // shortcut: wires go to the first Servo Pi only; fine until builds have two
    const piMesh = pi && this.meshes.get(pi.id)
    const seen = new Set<string>()
    for (const motor of this.assembly.parts) {
      const motorMesh = this.meshes.get(motor.id)
      const model = motorMesh?.children[0]
      const terminals = model?.userData.terminals as Record<WireEnd, THREE.Vector3> | undefined
      if (!piMesh || !model || !terminals || !motor.pins) continue
      motorMesh!.updateWorldMatrix(true, true)
      piMesh.updateWorldMatrix(true, true)
      const p = this.assembly.isPlugged(motor) ? power(motor) : 0
      for (const end of ['forward', 'backward'] as const) {
        const pinObj = pinObject(piMesh, physicalPin(motor.pins[end]))
        if (!pinObj) continue
        const id = `${motor.id}:${end}`
        seen.add(id)
        const held = this.carry?.motorId === motor.id && this.carry.end === end ? this.carry.side : null
        const piIn = this.assembly.piEndIn(motor, end), motorIn = this.assembly.motorEndIn(motor, end)
        const terminal = model.localToWorld(terminals[end].clone())
        // Where each end is: plugged in, in the student's hand, or hanging loose next to whatever still holds the wire.
        const motorEnd = held === 'motor' ? this.carry!.point.clone()
          : motorIn ? terminal
          : pinObj.localToWorld(new THREE.Vector3(0, -0.006, -0.011)) // fallen off the header's edge
        const piEnd = held === 'pi' ? this.carry!.point.clone()
          : piIn ? pinObj.localToWorld(new THREE.Vector3(0, 0.0031, 0)).add(new THREE.Vector3(0, -0.0028, 0)) // slid down over the pin
          : model.localToWorld(terminals[end].clone().add(new THREE.Vector3(end === 'forward' ? -0.006 : 0.006, -0.004, -0.028)))
        const curve = !piIn && !held ? droop(motorEnd, piEnd) : !motorIn && !held ? arc(piEnd, motorEnd) : arc(motorEnd, piEnd)

        const cable = this.cable(id, motor.id, end)
        const visible = motorMesh!.visible && piMesh.visible
        cable.tube.visible = cable.plugs.pi.visible = cable.plugs.motor.visible = visible
        const key = [...motorEnd.toArray(), ...piEnd.toArray()].map((v) => v.toFixed(4)).join()
        if (key !== cable.key) {
          cable.key = key
          cable.tube.geometry.dispose()
          cable.tube.geometry = new THREE.TubeGeometry(curve, 40, RADIUS, 6)
          cable.plugs.pi.position.copy(piEnd).add(new THREE.Vector3(0, 0.0034, 0))
          cable.plugs.motor.position.copy(motorEnd)
        }
        // Current flows through the wire whose pin is switched on: it glows warm yellow.
        const on = end === 'forward' ? Math.max(p, 0) : Math.max(-p, 0)
        ;(cable.tube.material as THREE.MeshStandardMaterial).emissiveIntensity = on * 1.2
      }
    }
    for (const [id, cable] of this.cables) {
      if (seen.has(id)) continue
      this.group.remove(cable.tube, cable.plugs.pi, cable.plugs.motor)
      cable.tube.geometry.dispose()
      this.cables.delete(id)
    }
  }

  private cable(id: string, motorId: number, end: WireEnd): Cable {
    let cable = this.cables.get(id)
    if (cable) return cable
    const material = new THREE.MeshStandardMaterial({ color: COLORS[end], roughness: 0.5, emissive: 0xffc93c, emissiveIntensity: 0 })
    const plug = (side: Side, geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, material)
      m.userData.wire = { motorId, end, side } satisfies PlugInfo
      return m
    }
    cable = { tube: new THREE.Mesh(new THREE.BufferGeometry(), material), plugs: { pi: plug('pi', piPlugGeo), motor: plug('motor', motorPlugGeo) }, key: '' }
    cable.tube.raycast = () => {} // only the plugs are clickable
    this.cables.set(id, cable)
    this.group.add(cable.tube, cable.plugs.pi, cable.plugs.motor)
    return cable
  }
}

/** A loose wire flopping down from where it's still held. */
function droop(from: THREE.Vector3, to: THREE.Vector3): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([from, from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.006, 0)), to])
}

/** A soft arch: up out of the motor, over, and down onto the pin from above. */
function arc(from: THREE.Vector3, to: THREE.Vector3): THREE.CatmullRomCurve3 {
  const lift = 0.015 + from.distanceTo(to) * 0.25
  const up = (v: THREE.Vector3, h: number) => v.clone().add(new THREE.Vector3(0, h, 0))
  const top = Math.max(from.y, to.y) + lift
  const mid = from.clone().lerp(to, 0.5).setY(top)
  return new THREE.CatmullRomCurve3([from, up(from, 0.012), mid, up(to, 0.014), up(to, 0.006)])
}

/** The header pin (by physical pin number) on a Servo Pi mesh: its pin-sized hit box. */
function pinObject(piMesh: THREE.Object3D, pin: number): THREE.Object3D | null {
  let hit: THREE.Object3D | null = null
  piMesh.traverse((o) => { if (!hit && o.userData.port?.pin === pin) hit = o })
  return hit
}

/** World position of the top of a header pin on a Servo Pi mesh. */
export function pinTop(piMesh: THREE.Object3D, pin: number): THREE.Vector3 | null {
  return pinObject(piMesh, pin)?.localToWorld(new THREE.Vector3(0, 0.0031, 0)) ?? null
}

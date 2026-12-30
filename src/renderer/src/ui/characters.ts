import * as THREE from 'three'
import { STORY_SCALE, toLife, type Kind, type Pose } from '../missions/story'

// A story's characters: simple blocky figures, life-size (meters), facing +z. They're moved each frame, not simulated,
// and the build tool and sensors' beams go through them (only Motion Sensors see them, by their positions).

const mat = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness })
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}
/** A limb hanging from a pivot at its top, so it can swing. */
const limb = (w: number, len: number, m: THREE.Material, x: number, top: number, z = 0) => {
  const pivot = new THREE.Group()
  pivot.position.set(x, top, z)
  pivot.add(box(w, len, w, m, 0, -len / 2, 0))
  return pivot
}

const SKIN = mat(0xd9a27e)
const LOOKS = {
  robber: { shirt: mat(0x23262d), stripe: mat(0xe9e9e9), legs: mat(0x1a1c21), hat: mat(0x101114) },
  visitor: { shirt: mat(0x2f6fd6), legs: mat(0x384a66), hat: mat(0x2f6fd6), parcel: mat(0xc08a4e) },
}

function person(kind: 'robber' | 'visitor'): THREE.Group {
  const g = new THREE.Group()
  const look = LOOKS[kind]
  const legs = [limb(0.13, 0.82, look.legs, -0.1, 0.82), limb(0.13, 0.82, look.legs, 0.1, 0.82)]
  const arms = [limb(0.1, 0.62, look.shirt, -0.26, 1.4), limb(0.1, 0.62, look.shirt, 0.26, 1.4)]
  g.add(...legs, ...arms, box(0.42, 0.62, 0.24, look.shirt, 0, 1.12, 0))
  g.add(box(0.22, 0.24, 0.22, SKIN, 0, 1.56, 0)) // head
  g.add(box(0.24, 0.09, 0.24, look.hat, 0, 1.7, 0)) // beanie or cap
  if (kind === 'robber') {
    for (const y of [0.98, 1.12, 1.26]) g.add(box(0.43, 0.05, 0.25, LOOKS.robber.stripe, 0, y, 0)) // the striped shirt
    g.add(box(0.24, 0.06, 0.02, LOOKS.robber.hat, 0, 1.58, 0.11)) // the eye mask
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), mat(0xb8a27a))
    sack.position.set(0.22, 1.05, -0.22)
    g.add(sack)
  } else {
    g.add(box(0.24, 0.03, 0.12, look.hat, 0, 1.66, 0.15)) // the cap's peak
    g.add(box(0.38, 0.24, 0.34, LOOKS.visitor.parcel, 0, 1.06, 0.3)) // a parcel held in front, between the hands
    arms.forEach((a) => (a.rotation.x = -0.95)) // holding it
  }
  g.userData.legs = legs
  if (kind === 'robber') g.userData.arms = arms
  return g
}

/** A small car, 4.2 m long, facing +z: a body, a cabin with windows, and four wheels. It rolls, so it has no legs to swing. */
function car(): THREE.Group {
  const g = new THREE.Group()
  const paint = mat(0xd64535, 0.5), glass = mat(0x2a3440, 0.2), tire = mat(0x1b1c1f)
  g.add(box(1.8, 0.7, 4.2, paint, 0, 0.6, 0)) // body
  g.add(box(1.6, 0.55, 2.1, glass, 0, 1.2, -0.25)) // cabin
  g.add(box(1.62, 0.1, 2.12, paint, 0, 1.5, -0.25)) // roof
  for (const x of [-0.85, 0.85]) for (const z of [-1.35, 1.35]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 16).rotateZ(Math.PI / 2), tire)
    w.position.set(x, 0.33, z)
    g.add(w)
  }
  for (const x of [-0.6, 0.6]) g.add(box(0.3, 0.15, 0.04, mat(0xfff3c4), x, 0.7, 2.11)) // headlights
  g.userData.legs = []
  return g
}

/** A sailboat, life-size like the car: a white hull with a pointed bow, a cabin, and a mast too tall for the bridge. */
function boat(): THREE.Group {
  const g = new THREE.Group()
  const hull = mat(0xf4f4f0, 0.4), stripe = mat(0x2f6fd6, 0.4), wood = mat(0xb08055), sail = mat(0xfbfaf4, 0.7)
  g.add(box(1.5, 0.6, 3.0, hull, 0, 0.3, -0.3)) // hull
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 4, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.57, 1), hull)
  bow.position.set(0, 0.3, 1.65)
  g.add(bow, box(1.52, 0.1, 3.0, stripe, 0, 0.5, -0.3)) // a blue stripe
  g.add(box(0.9, 0.45, 1.1, wood, 0, 0.82, -0.8)) // cabin
  g.add(box(0.08, 2.6, 0.08, wood, 0, 1.9, 0.2)) // mast
  const s = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.75, 0.25), new THREE.Vector3(0, 3.1, 0.25), new THREE.Vector3(0, 0.75, -1.3)]), sail)
  s.geometry.computeVertexNormals()
  ;(s.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  g.add(s)
  g.userData.legs = []
  return g
}

function cat(): THREE.Group {
  const g = new THREE.Group()
  const fur = mat(0xe08a3c), dark = mat(0x9a5320)
  g.add(box(0.15, 0.14, 0.4, fur, 0, 0.2, 0)) // body
  g.add(box(0.14, 0.13, 0.13, fur, 0, 0.27, 0.24)) // head
  for (const x of [-0.045, 0.045]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 4), dark)
    ear.position.set(x, 0.36, 0.24)
    g.add(ear)
  }
  const tail = limb(0.035, 0.3, dark, 0, 0.24, -0.2)
  tail.rotation.x = -2.3 // curled up behind
  const legs = [[-0.05, 0.14], [0.05, 0.14], [-0.05, -0.14], [0.05, -0.14]].map(([x, z]) => limb(0.04, 0.14, fur, x, 0.14, z))
  g.add(tail, ...legs)
  g.userData.legs = legs
  g.userData.tail = tail
  return g
}

export function makeCharacter(kind: Kind): THREE.Group {
  const g = kind === 'cat' ? cat() : kind === 'car' ? car() : kind === 'boat' ? boat() : person(kind)
  g.traverse((o) => { o.raycast = () => {} }) // not parts: clicks and sensor beams pass through
  g.userData.phase = 0
  // life-size (the models are made 1:4)
  g.visible = false // until its story puts it somewhere
  return g
}

/** Puts a character where its walk says, swinging its legs as it walks (and lying down when a cat stops). */
export function poseCharacter(g: THREE.Group, pose: Pose | null, dt: number, kind: Kind): void {
  g.visible = !!pose
  if (!pose) return
  const at = toLife({ x: pose.x, y: 0, z: pose.z })
  g.position.set(at.x, 0, at.z)
  g.rotation.y = pose.heading
  const life = pose.speed / STORY_SCALE // the speed it'd walk at life-size: legs swing to that
  g.userData.phase += dt * life * (kind === 'cat' ? 14 : 6)
  const swing = life > 0 ? Math.sin(g.userData.phase) * Math.min(0.6, life * 0.5) : 0
  ;(g.userData.legs as THREE.Object3D[]).forEach((l, i) => (l.rotation.x = i % 2 === (kind === 'cat' && i > 1 ? 1 : 0) ? swing : -swing))
  ;(g.userData.arms as THREE.Object3D[] | undefined)?.forEach((a, i) => (a.rotation.x = i % 2 ? swing : -swing))
  if (kind === 'cat') g.scale.y = pose.speed > 0 ? 1 : 0.6 // curled up
}

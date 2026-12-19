import * as THREE from 'three'
import type { Box, PartType } from './assembly'

export const STUD = 0.04 // m between stud centers
export const LAYER = STUD * 0.4 // m, one plate's thickness (same ratio as LEGO)

/** Sizes in studs (w, d) and plate layers (h). A beam is 3 layers tall, like a LEGO brick. */
export const CATALOG: Record<PartType, { w: number; h: number; d: number; color: number }> = {
  plate: { w: 4, h: 1, d: 6, color: 0x3a7bd5 },
  beam: { w: 1, h: 3, d: 4, color: 0xff8833 },
}

/** World position of a box's center, in meters. */
export function partCenter(b: Box): THREE.Vector3 {
  return new THREE.Vector3((b.x + b.w / 2) * STUD, (b.y + b.h / 2) * LAYER, (b.z + b.d / 2) * STUD)
}

const studGeo = new THREE.CylinderGeometry(STUD * 0.3, STUD * 0.3, STUD * 0.2, 16)

/** Block mesh with studs on top. Studs are children, so raycasts without `recursive` only hit the block. */
export function makePartMesh(b: Box, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w * STUD, b.h * LAYER, b.d * STUD), material)
  for (let i = 0; i < b.w; i++) {
    for (let k = 0; k < b.d; k++) {
      const stud = new THREE.Mesh(studGeo, material)
      stud.position.set((i + 0.5 - b.w / 2) * STUD, (b.h * LAYER) / 2 + STUD * 0.1, (k + 0.5 - b.d / 2) * STUD)
      mesh.add(stud)
    }
  }
  mesh.position.copy(partCenter(b))
  return mesh
}

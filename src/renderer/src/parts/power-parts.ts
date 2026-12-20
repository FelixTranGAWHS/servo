import * as THREE from 'three'
import type { PortInfo } from './servo-pi'

/**
 * The Motor Driver board and the battery packs: our own designs, modeled on the generic parts in robot kits.
 * Each model has its bottom at y = 0 (catalog.ts sets it on a stud mount). Hoverable bits carry userData.port like the
 * Servo Pi's; points that wires attach to are in userData (see each function).
 */

const std = (color: number, metalness = 0, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, metalness, roughness })
const M = {
  pcb: std(0x6a42c2, 0, 0.55), // purple, so it never gets mixed up with the green Servo Pi
  heatsink: std(0xb8c0c8, 0.7, 0.35),
  terminalGreen: std(0x2e9e5b, 0, 0.45),
  terminalBlue: std(0x2f6bff, 0, 0.45),
  screw: std(0xd3d8de, 0.85, 0.3),
  black: std(0x23262b, 0, 0.45),
  gold: std(0xe0b43c, 0.85, 0.3),
  brass: std(0xc9a646, 0.8, 0.35),
  holder: std(0x2a2d33, 0, 0.6),
  cellBody: std(0x1c1c1e, 0.2, 0.35),
  cellBand: std(0xcf9060, 0.3, 0.4), // the classic soft copper band at the + end
  liCell: std(0x16a085, 0.2, 0.35),
  cellEnd: std(0xd3d8de, 0.85, 0.28),
  insulator: std(0xf3f1ea),
  switchWhite: std(0xf3f1ea, 0, 0.4),
  red: std(0xd8282b), black2: std(0x222222),
  led: new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 0.8 }),
}
const hitMat = new THREE.MeshBasicMaterial({ visible: false })
const edgeMat = new THREE.LineBasicMaterial({ color: 0x1d232b, transparent: true, opacity: 0.25 })

function maker(root: THREE.Object3D, ghost?: THREE.Material) {
  return (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, info?: PortInfo, edges = true, parent = root) => {
    const mesh = new THREE.Mesh(geo, ghost ?? m)
    mesh.position.set(x, y, z)
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat))
    if (info) mesh.userData.port = info
    parent.add(mesh)
    return mesh
  }
}

const PITCH = 0.00254, BOARD = 0.064, STANDOFF = 0.003, T = 0.0016
const TERMINAL = { w: 0.0075, h: 0.0085, pitch: 0.005 }

/**
 * Motor Driver: a dual H-bridge board. Two green screw terminals (channels A and B, two motor wires each), a blue
 * terminal for battery power, a finned heatsink over the switching chip, and a 6-pin signal header (IN1–IN4, 5V, GND).
 * userData.terminals: channel/out → its hit box; userData.signals: header pins 0–5; userData.power: the power terminal.
 */
export function driverBoard(ghost?: THREE.Material): THREE.Group {
  const root = new THREE.Group()
  const add = maker(root, ghost)
  const top = STANDOFF + T
  add(new THREE.BoxGeometry(BOARD, T, BOARD), M.pcb, 0, STANDOFF + T / 2, 0, { name: 'Motor Driver', detail: "Lets the Servo Pi's tiny signals switch the battery's big current to the motors" })
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(new THREE.CylinderGeometry(0.0022, 0.0022, STANDOFF, 10), M.brass, x * 0.028, STANDOFF / 2, z * 0.028, undefined, false)

  // Heatsink over the H-bridge chip: switching motor current makes heat.
  const sink = new THREE.Group()
  sink.userData.port = { name: 'H-bridge chip and heatsink', detail: 'Four electronic switches per motor flip which way current flows: forward or backward. The fins carry the heat away' } satisfies PortInfo
  root.add(sink)
  add(new THREE.BoxGeometry(0.022, 0.003, 0.018), M.heatsink, 0, top + 0.0015, 0.004, undefined, true, sink)
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.0012, 0.009, 0.018), M.heatsink, -0.0095 + i * 0.0038, top + 0.0075, 0.004, undefined, true, sink)

  // Screw terminals for the motor wires: OUT1 takes a motor's red (forward) wire, OUT2 its black (backward) wire.
  const terminals: Record<string, THREE.Object3D> = {}
  for (const [channel, x] of [['A', -0.0255], ['B', 0.0255]] as const) {
    add(new THREE.BoxGeometry(TERMINAL.w, TERMINAL.h, 2 * TERMINAL.pitch + 0.0002), M.terminalGreen, x, top + TERMINAL.h / 2, 0.004)
    for (const out of [1, 2] as const) {
      const z = 0.004 + (out === 1 ? -1 : 1) * (TERMINAL.pitch / 2)
      const hit = add(new THREE.BoxGeometry(TERMINAL.w + 0.001, TERMINAL.h + 0.002, TERMINAL.pitch), hitMat, x, top + TERMINAL.h / 2, z, {
        name: `Channel ${channel} · OUT${out}`, detail: '', terminal: { channel, out },
      }, false)
      hit.userData.keepMaterial = true
      add(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0006, 14), M.screw, 0, TERMINAL.h / 2 + 0.0003, 0, undefined, false, hit)
      add(new THREE.BoxGeometry(0.0003, 0.0007, 0.0026), M.black, 0, TERMINAL.h / 2 + 0.0004, 0, undefined, false, hit) // screw slot
      add(new THREE.BoxGeometry(0.0004, 0.003, 0.003), M.black, (x < 0 ? -1 : 1) * (TERMINAL.w / 2 + 0.0001), -0.001, 0, undefined, false, hit) // wire hole
      hit.userData.plugAt = new THREE.Vector3(0, TERMINAL.h / 2 + 0.0008, 0)
      terminals[`${channel}${out}`] = hit
    }
  }
  root.userData.terminals = terminals

  // Battery power in (blue): the battery lead screws in here when the build has a Motor Driver.
  const power = add(new THREE.BoxGeometry(2 * TERMINAL.pitch + 0.0002, TERMINAL.h, TERMINAL.w), M.terminalBlue, 0.012, top + TERMINAL.h / 2, 0.0255, {
    name: 'Battery in (+ / −)', detail: 'The battery plugs in here. The driver sends that power to the motors, and makes 5 V for the Servo Pi too', power: true,
  })
  for (const dx of [-1, 1]) add(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0006, 14), M.screw, dx * TERMINAL.pitch / 2, TERMINAL.h / 2 + 0.0003, 0, undefined, false, power)
  power.userData.plugAt = new THREE.Vector3(0, TERMINAL.h / 2 + 0.0008, 0)
  root.userData.power = power

  // Signal header: IN1–IN4 from the Servo Pi's GPIO pins (two per channel), then 5V and GND.
  const names = ['IN1', 'IN2', 'IN3', 'IN4', '5V', 'GND']
  const details = ['Channel A forward signal', 'Channel A backward signal', 'Channel B forward signal', 'Channel B backward signal', '5 V out: powers the Servo Pi from the battery', 'Ground: shared with the Servo Pi, so the signals have a reference']
  add(new THREE.BoxGeometry(6 * PITCH, 0.0025, PITCH), M.black, -0.008, top + 0.00125, -0.027)
  const signals: THREE.Object3D[] = []
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.0062, 0.0007), pinHit = new THREE.BoxGeometry(PITCH, 0.0075, PITCH)
  names.forEach((name, i) => {
    const hit = add(pinHit, hitMat, -0.008 + (i - 2.5) * PITCH, top + 0.0031, -0.027, { name: `Signal pin · ${name}`, detail: details[i], signal: i }, false)
    hit.userData.keepMaterial = true
    add(pinGeo, i === 4 ? M.red : i === 5 ? M.black2 : M.gold, 0, 0, 0, undefined, false, hit)
    signals.push(hit)
  })
  root.userData.signals = signals

  add(new THREE.BoxGeometry(0.0016, 0.0008, 0.001), M.led, 0.024, top + 0.0004, -0.026, { name: 'Power light', detail: 'On when the driver has battery power' }, false)
  add(new THREE.BoxGeometry(0.006, 0.0012, 0.006), M.black, 0.012, top + 0.0006, -0.016, { name: 'Logic chip', detail: 'Reads the IN signals and tells the switches what to do' })
  if (!ghost) {
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.03 / 4), textMaterial('MOTOR DRIVER'))
    label.rotation.x = -Math.PI / 2
    label.position.set(-0.012, top + 0.0002, 0.024)
    for (const [text, x] of [['A', -0.0255], ['B', 0.0255]] as const) {
      const letter = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.008), textMaterial(text))
      letter.rotation.x = -Math.PI / 2
      letter.position.set(x, top + 0.0002, -0.008)
      root.add(letter)
    }
    root.add(label)
  }
  return root
}

/**
 * Battery pack: a black holder with the cells in it, a slide switch, and a red and black lead out of one end.
 * '4aa': four AA cells side by side (fits 2 × 2 studs). '2s': two 18650 Li-ion cells (fits 1 × 2 studs).
 * userData.lead: where the lead leaves the holder, which the battery cable starts from.
 */
export function batteryPack(kind: '4aa' | '2s', ghost?: THREE.Material): THREE.Group {
  const root = new THREE.Group()
  const add = maker(root, ghost)
  const aa = kind === '4aa'
  const r = aa ? 0.00725 : 0.0093, len = aa ? 0.0505 : 0.065, count = aa ? 4 : 2, gap = aa ? 0.0145 : 0.0186
  const W = count * gap + 0.002, H = 2 * r + 0.0015, D = len + 0.008
  const name = aa ? 'Battery Pack · 4 × AA' : 'Battery Pack · 2-cell Li-ion'
  const info: PortInfo = aa
    ? { name, detail: '4 × 1.5 V cells in a row (series) = 6 V. Voltage drops as they run down' }
    : { name, detail: '2 × 3.7 V cells in series = 7.4 V (8.4 V full). Rechargeable, and its voltage sags less' }
  // Holder: a floor and four walls, open on top so the cells show.
  const holder = new THREE.Group()
  holder.userData.port = info
  root.add(holder)
  const wall = 0.0012
  add(new THREE.BoxGeometry(W, wall, D), M.holder, 0, wall / 2, 0, undefined, true, holder)
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(wall, H * 0.7, D), M.holder, sx * (W - wall) / 2, H * 0.35, 0, undefined, true, holder)
  for (const sz of [-1, 1]) add(new THREE.BoxGeometry(W, H * 0.85, wall * 2), M.holder, 0, H * 0.425, sz * (D - wall * 2) / 2, undefined, true, holder)
  // Cells lie along z, alternating which way they face (that's how a holder chains them in series).
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * gap, dir = i % 2 ? 1 : -1, y = wall + r
    const cell = new THREE.Group()
    cell.userData.port = info
    root.add(cell)
    if (!aa) add(new THREE.CylinderGeometry(r, r, len - 0.002, 28).rotateX(Math.PI / 2), M.liCell, x, y, 0, undefined, false, cell)
    else { // AA: black body, copper band at the + end, and + / − marks
      const L = len - 0.002, band = L * 0.3
      add(new THREE.CylinderGeometry(r, r, L - band, 28).rotateX(Math.PI / 2), M.cellBody, x, y, -dir * band / 2, undefined, false, cell)
      add(new THREE.CylinderGeometry(r, r, band, 28).rotateX(Math.PI / 2), M.cellBand, x, y, dir * (L - band) / 2, undefined, false, cell)
      if (!ghost) for (const [sign, z] of [['+', dir * (L - band) / 2], ['−', -dir * (L / 2 - band / 2)]] as const) {
        const mark = new THREE.Mesh(new THREE.PlaneGeometry(r, r), sign === '+' ? darkPlus() : textMaterial(sign))
        mark.rotation.x = -Math.PI / 2
        mark.position.set(x, y + r + 0.0002, z)
        cell.add(mark)
      }
    }
    add(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.001, 28).rotateX(Math.PI / 2), M.cellEnd, x, y, -dir * (len / 2 - 0.0005), undefined, false, cell)
    add(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.0016, 16).rotateX(Math.PI / 2), M.cellEnd, x, y, dir * (len / 2 - 0.0002), undefined, false, cell) // + nub
    if (!aa) add(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.002, 28).rotateX(Math.PI / 2), M.insulator, x, y, dir * (len / 2 - 0.004), undefined, false, cell)
  }
  // Slide switch on the end wall, and the lead's two wires coming out beside it.
  add(new THREE.BoxGeometry(0.008, 0.004, 0.003), M.black, W / 4, H * 0.5, -D / 2 - 0.0015, { name: 'Power switch', detail: 'Turns the battery on and off (in its Properties)' })
  add(new THREE.BoxGeometry(0.003, 0.0025, 0.002), M.switchWhite, W / 4 + 0.0015, H * 0.5, -D / 2 - 0.003, undefined, false)
  for (const [x, m] of [[-0.0018, M.red], [0.0018, M.black2]] as const) {
    add(new THREE.CylinderGeometry(0.0011, 0.0011, 0.006, 8).rotateX(Math.PI / 2), m, -W / 4 + x, H * 0.55, -D / 2 - 0.003, undefined, false)
  }
  root.userData.lead = new THREE.Vector3(-W / 4, H * 0.55, -D / 2 - 0.006)
  return root
}

let plusMat: THREE.MeshBasicMaterial | undefined
/** A dark brown + for the copper band (white text barely shows on it, as on real cells). */
const darkPlus = () => plusMat ??= Object.assign((textMaterial('+') as THREE.MeshBasicMaterial).clone(), { color: new THREE.Color(0x3a2414) })

const textCache = new Map<string, THREE.Material>() // made on first use: they need a canvas
function textMaterial(text: string): THREE.Material {
  let m = textCache.get(text)
  if (m) return m
  const wide = text.length > 2
  const canvas = Object.assign(document.createElement('canvas'), { width: wide ? 256 : 64, height: 64 })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold ${wide ? 34 : 48}px system-ui, sans-serif`
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, canvas.width / 2, 34)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  m = new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  textCache.set(text, m)
  return m
}

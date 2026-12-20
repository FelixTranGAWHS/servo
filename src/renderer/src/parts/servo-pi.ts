import * as THREE from 'three'

/**
 * The Servo Pi board: our own Pi-style computer (no logos), laid out like a Pi 4 but simplified and drawn a bit
 * bigger than real (SCALE) so every port is easy to see. Every port, chip and GPIO pin carries `userData.port`,
 * which the hover tool reads to highlight it and show its name.
 */

/**
 * What a hoverable port is. pin: a header pin (physical number). terminal: a Motor Driver's motor-wire terminal.
 * signal: a Motor Driver's signal pin (0–3 = IN1–IN4). power: where the battery lead plugs into the Servo Pi.
 */
export interface PortInfo { name: string; detail: string; pin?: number; terminal?: { channel: 'A' | 'B'; out: 1 | 2 }; signal?: number; power?: boolean }

/** The 40-pin header, by physical pin number (1–40): what each pin is. */
export const PINOUT: string[] = ['',
  '3V3', '5V', 'GPIO2', '5V', 'GPIO3', 'GND', 'GPIO4', 'GPIO14', 'GND', 'GPIO15',
  'GPIO17', 'GPIO18', 'GPIO27', 'GND', 'GPIO22', 'GPIO23', '3V3', 'GPIO24', 'GPIO10', 'GND',
  'GPIO9', 'GPIO25', 'GPIO11', 'GPIO8', 'GND', 'GPIO7', 'ID_SD', 'ID_SC', 'GPIO5', 'GND',
  'GPIO6', 'GPIO12', 'GPIO13', 'GND', 'GPIO19', 'GPIO16', 'GPIO26', 'GPIO20', 'GND', 'GPIO21']

/** Physical pin (1–40) of a GPIO number, e.g. GPIO17 → pin 11. */
export const physicalPin = (gpio: number): number => PINOUT.indexOf(`GPIO${gpio}`)

const SCALE = 1.3 // the real board is 85 × 56 mm; this fills the 3 × 2 stud mount
const L = 0.085, W = 0.056, T = 0.0016, STANDOFF = 0.003
const PITCH = 0.00254 // pin spacing: 0.1 inch

const std = (color: number, metalness = 0, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, metalness, roughness })
const M = {
  pcb: std(0x2a9d55, 0, 0.55),
  metal: std(0xd3d8de, 0.85, 0.28),
  black: std(0x23262b, 0, 0.45),
  white: std(0xf3f1ea),
  gold: std(0xe0b43c, 0.85, 0.3),
  usb3: std(0x2f6bff, 0, 0.4),
  // Pin colors by job, so students can tell them apart at a glance.
  pin5v: std(0xff4d4f, 0.3, 0.4),
  pin3v3: std(0xff9f1c, 0.3, 0.4),
  pinGnd: std(0x3a3f4a, 0.3, 0.5),
  pinId: std(0xa78bfa, 0.3, 0.4),
  ledRed: new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff3b30, emissiveIntensity: 0.8 }),
  ledGreen: new THREE.MeshStandardMaterial({ color: 0x34c759, emissive: 0x34c759, emissiveIntensity: 0.8 }),
}
const hitMat = new THREE.MeshBasicMaterial({ visible: false })
const edgeMat = new THREE.LineBasicMaterial({ color: 0x1d232b, transparent: true, opacity: 0.25 })

function pinInfo(n: number): { info: PortInfo; mat: THREE.Material } {
  const kind = PINOUT[n]
  const name = `Pin ${n} · ${kind}`
  if (kind === '5V') return { mat: M.pin5v, info: { pin: n, name, detail: '5 V power out: for motor drivers and bright LEDs' } }
  if (kind === '3V3') return { mat: M.pin3v3, info: { pin: n, name, detail: '3.3 V power out: for sensors' } }
  if (kind === 'GND') return { mat: M.pinGnd, info: { pin: n, name, detail: 'Ground: where current returns to the board' } }
  if (kind.startsWith('ID')) return { mat: M.pinId, info: { pin: n, name, detail: 'Reserved for add-on boards' } }
  return { mat: M.gold, info: { pin: n, name, detail: 'Signal pin: your code turns it on and off' } }
}

/** The board, its bottom at y = 0, long side along x, GPIO header along the −z edge. Pass a material to draw a ghost. */
export function servoPiBoard(ghost?: THREE.Material): THREE.Group {
  const root = new THREE.Group()
  root.scale.setScalar(SCALE)
  const mat = (m: THREE.Material) => ghost ?? m

  /** Adds a box (or any shape) and tags it as a hoverable port. Returns it so callers can add more. */
  function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, info?: PortInfo, edges = true) {
    const mesh = new THREE.Mesh(geo, mat(m))
    mesh.position.set(x, y, z)
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat))
    if (info) mesh.userData.port = info
    parent.add(mesh)
    return mesh
  }
  /** A group of meshes that light up together, e.g. a USB stack. */
  function port(info: PortInfo): THREE.Group {
    const g = new THREE.Group()
    g.userData.port = info
    root.add(g)
    return g
  }

  const boardY = STANDOFF + T / 2, top = STANDOFF + T
  add(root, new THREE.BoxGeometry(L, T, W), M.pcb, 0, boardY, 0, { name: 'Servo Pi', detail: 'The brain of your build: it runs your code' })
  for (const x of [-L / 2 + 0.0035, -L / 2 + 0.0615]) {
    for (const z of [-W / 2 + 0.0035, W / 2 - 0.0035]) add(root, new THREE.CylinderGeometry(0.0027, 0.0027, STANDOFF, 12), M.gold, x, STANDOFF / 2, z, undefined, false)
  }

  // 40-pin GPIO header. Pin 1 is at the −x end; odd pins on the inner row, even pins on the board edge.
  const headerX = -L / 2 + 0.0035 + 0.029, headerZ = -W / 2 + 0.0035
  add(root, new THREE.BoxGeometry(20 * PITCH, 0.0025, 2 * PITCH), M.black, headerX, top + 0.00125, headerZ, { name: 'GPIO header', detail: '40 pins: wires to motors, sensors and lights plug in here' })
  const pinGeo = new THREE.BoxGeometry(0.0007, 0.0062, 0.0007), pinHit = new THREE.BoxGeometry(PITCH, 0.0075, PITCH)
  for (let n = 1; n <= 40; n++) {
    const { info, mat: m } = pinInfo(n)
    const i = Math.floor((n - 1) / 2), row = n % 2 === 1 ? 1 : -1
    // An invisible pitch-sized box makes each tiny pin easy to point at; the visible pin inside it is what glows.
    const hit = add(root, pinHit, hitMat, headerX + (i - 9.5) * PITCH, top + 0.0031, headerZ + row * PITCH / 2, info, false)
    hit.userData.keepMaterial = true
    add(hit, pinGeo, m, 0, 0, 0, undefined, false)
  }

  // Processor, memory and wireless chip.
  const cpu = port({ name: 'Processor (CPU)', detail: 'Runs your program, millions of steps a second' })
  add(cpu, new THREE.BoxGeometry(0.015, 0.0014, 0.015), M.metal, -0.008, top + 0.0007, 0.001)
  add(root, new THREE.BoxGeometry(0.011, 0.001, 0.014), M.black, 0.009, top + 0.0005, 0.001, { name: 'Memory (RAM)', detail: 'Holds your program and its variables while it runs' })
  add(root, new THREE.BoxGeometry(0.010, 0.0012, 0.008), M.metal, -0.031, top + 0.0006, -0.012, { name: 'Wireless chip', detail: 'Wi-Fi and Bluetooth' })

  // Right end (+x): two USB 2 stacks, two blue USB 3 stacks, then the network jack, all sticking out past the edge.
  const endX = L / 2 - 0.0085
  for (const [z, usb3] of [[-W / 2 + 0.009, false], [-W / 2 + 0.027, true]] as const) {
    const g = port(usb3 ? { name: 'USB 3 ports ×2', detail: 'Fast USB (blue): cameras and USB drives' } : { name: 'USB 2 ports ×2', detail: 'USB: keyboard, mouse, game controller' })
    add(g, new THREE.BoxGeometry(0.017, 0.013, 0.0132), M.metal, endX, top + 0.0065, z)
    for (const y of [0.0035, 0.0095]) add(g, new THREE.BoxGeometry(0.0004, 0.0018, 0.009), usb3 ? M.usb3 : M.black, endX + 0.0085, top + y, z, undefined, false)
  }
  const eth = port({ name: 'Network port', detail: 'Plug in a network cable for wired internet' })
  add(eth, new THREE.BoxGeometry(0.021, 0.012, 0.016), M.metal, endX - 0.002, top + 0.006, W / 2 - 0.0103)
  add(eth, new THREE.BoxGeometry(0.0004, 0.0075, 0.011), M.black, endX + 0.0085, top + 0.0055, W / 2 - 0.0103, undefined, false)

  // Front edge (+z): power, two video ports, the camera connector and the audio jack.
  const frontZ = W / 2 - 0.0035
  add(root, new THREE.BoxGeometry(0.009, 0.0032, 0.0075), M.metal, -L / 2 + 0.0112, top + 0.0016, frontZ, { name: 'Power in', detail: 'The battery plugs in here (5–12 V): the board makes its own 5 V from it', power: true })
  for (const [x, k] of [[-L / 2 + 0.026, 0], [-L / 2 + 0.0395, 1]] as const) {
    add(root, new THREE.BoxGeometry(0.0065, 0.003, 0.0075), M.metal, x, top + 0.0015, frontZ, { name: `Video out ${k} (micro HDMI)`, detail: 'Connect a monitor or TV' })
  }
  add(root, new THREE.BoxGeometry(0.0225, 0.0028, 0.004), M.white, -L / 2 + 0.045 + 0.003, top + 0.0014, W / 2 - 0.012, { name: 'Camera connector', detail: 'A flat ribbon cable from a camera plugs in here' })
  const audio = port({ name: 'Audio jack', detail: 'Sound out to headphones or a speaker' })
  add(audio, new THREE.BoxGeometry(0.007, 0.006, 0.012), M.black, -L / 2 + 0.0535, top + 0.003, W / 2 - 0.006)
  add(audio, new THREE.CylinderGeometry(0.003, 0.003, 0.0026, 16).rotateX(Math.PI / 2), M.black, -L / 2 + 0.0535, top + 0.003, W / 2 + 0.0013)

  // Left end (−x): display connector and the memory card slot.
  add(root, new THREE.BoxGeometry(0.004, 0.0028, 0.0225), M.white, -L / 2 + 0.004, top + 0.0014, 0.002, { name: 'Display connector', detail: 'A ribbon cable from a touchscreen plugs in here' })
  add(root, new THREE.BoxGeometry(0.006, 0.0014, 0.012), M.metal, -L / 2 - 0.001, STANDOFF - 0.0007, 0, { name: 'Memory card slot', detail: 'The microSD card holds the system and your files' })

  // Status lights.
  const leds = port({ name: 'Status lights', detail: 'Red: power is on. Green: the board is busy' })
  add(leds, new THREE.BoxGeometry(0.0016, 0.0008, 0.001), M.ledRed, -L / 2 + 0.0035, top + 0.0004, W / 2 - 0.012, undefined, false)
  add(leds, new THREE.BoxGeometry(0.0016, 0.0008, 0.001), M.ledGreen, -L / 2 + 0.0035, top + 0.0004, W / 2 - 0.0095, undefined, false)

  if (!ghost) {
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.006), labelMaterial())
    label.rotation.x = -Math.PI / 2
    label.position.set(-0.026, top + 0.0002, 0.012)
    root.add(label)
  }
  return root
}

let label: THREE.Material | null = null // made on first use: it needs a canvas
function labelMaterial(): THREE.Material {
  if (label) return label
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 64 })
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 40px system-ui, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText('SERVO Pi', 128, 34)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return (label = new THREE.MeshBasicMaterial({ map: texture, transparent: true }))
}

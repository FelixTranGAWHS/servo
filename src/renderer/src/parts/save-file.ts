import { GEAR_TEETH, type AssemblyState } from './assembly.ts'
import { orientation, worldSize, type Dir } from './orientation.ts'
import { PROP_KINDS, type Prop } from '../missions/course.ts'

const MISSIONS = ['tutorial', 'blink', 'delivery', 'lineFollow', 'burglar', 'doorbell', 'streetLights', 'museum', 'crosswalk', 'garage', 'escape', 'serverRoom', 'greenhouse', 'petFeeder', 'elevator', 'sorter', 'pickPlace', 'marsRover', 'maze', 'rampClimb', 'sumo', 'cleaning', 'rescue', 'drawbridge', 'vending', 'automaticDoor', 'ballLauncher', 'exact', 'sideways', 'powerCut', 'twoBelts', 'waterPump', 'bridge', 'crane', 'tower'] as const
export type MissionId = (typeof MISSIONS)[number]

/**
 * A .servo file: the build, its program (blocks and JavaScript) and the power setting, as JSON. Students save as many as
 * they like, and a teacher can hand one out as a half-built starter.
 */
export interface SaveFile {
  servo: 1 // the file format's version
  build: AssemblyState
  code: { language: 'blocks' | 'javascript' | 'python'; blocks: object | null; javascript: string; python: string }
  unlimitedPower: boolean
  /** The mission it's set up for, if any: it shows its course and checks the run. */
  mission?: MissionId
  /** Black line tape on the floor: each piece's points (x, z in m). */
  tape?: [number, number][][]
  /** Course props on the floor: walls, ramps, blocks and balls. */
  props?: Prop[]
}

export const FILE_VERSION = 1
const DIRS: Dir[] = ['y+', 'x+', 'x-', 'z+', 'z-']

/**
 * Reads a .servo file, checking everything in it (it may be damaged, or not a Servo file at all), so a bad file can never
 * load a broken build. sizeOf: a part type's own size in grid steps, or null if Servo has no such part.
 * Returns the save, or a message saying what's wrong.
 */
export function parseSave(text: string, sizeOf: (type: string) => { w: number; h: number; d: number } | null): SaveFile | string {
  let f: SaveFile
  try { f = JSON.parse(text) } catch { return "This file isn't a Servo build: it isn't readable." }
  if (!f || typeof f !== 'object' || typeof f.servo !== 'number') return "This file isn't a Servo build."
  if (f.servo > FILE_VERSION) return 'This build was saved by a newer version of Servo. Update Servo to open it.'
  const b = f.build
  if (!b || !Array.isArray(b.parts) || !Array.isArray(b.mates) || !Array.isArray(b.wheels)) return 'This Servo file is damaged: its build is missing.'
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  const pin = (v: unknown) => v === undefined || (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 27)
  const ids = new Set<number>()
  // The 7-Segment Display (Servo 0.3 only) became the OLED Screen: same size, and on I2C it needs no pins.
  for (const p of b.parts as unknown as (Record<string, unknown> | null)[]) if (p?.type === 'segment') { p.type = 'oled'; delete p.clk; delete p.dio }
  for (const p of b.parts) {
    const size = p && sizeOf(p.type)
    if (!size || !Number.isInteger(p.id) || ids.has(p.id)) return 'This Servo file is damaged: it has a part Servo doesn\'t know.'
    ids.add(p.id)
    if (![p.x, p.y, p.z, p.w, p.h, p.d].every(num) || p.y < 0) return `This Servo file is damaged: part #${p.id} is in an impossible place.`
    if (p.up !== undefined && !DIRS.includes(p.up)) return `This Servo file is damaged: part #${p.id} faces an impossible way.`
    if (p.rot !== undefined && !(Number.isInteger(p.rot) && p.rot >= 0 && p.rot < 4)) return `This Servo file is damaged: part #${p.id} is turned an impossible way.`
    const s = worldSize(size, orientation(p.up, p.rot))
    if (s.w !== p.w || s.h !== p.h || s.d !== p.d) return `This Servo file is damaged: part #${p.id} is the wrong size.`
    if (p.relay !== undefined && !Number.isInteger(p.relay)) return `This Servo file is damaged: part #${p.id} is switched by a relay that doesn't exist.`
    if (p.channel !== undefined && !(Number.isInteger(p.channel) && p.channel >= 0 && p.channel <= 7)) return `This Servo file is damaged: part #${p.id} is on an MCP3008 channel that doesn't exist.`
    if (![p.gpio, p.trigger, p.echo, p.red, p.green, p.blue, p.pins?.forward, p.pins?.backward].every(pin)) return `This Servo file is damaged: part #${p.id} is wired to a pin that doesn't exist.`
  }
  const partIds = new Set(ids)
  for (const w of b.wheels) {
    if (!w || !Number.isInteger(w.id) || ids.has(w.id) || !partIds.has(w.motorId) || (w.side !== 1 && w.side !== -1)) return 'This Servo file is damaged: it has a wheel on nothing.'
    if (w.roller !== undefined && w.roller !== 'omni' && w.roller !== 'mecanum') return 'This Servo file is damaged: it has an unknown wheel.'
    if (w.teeth !== undefined && !GEAR_TEETH.includes(w.teeth)) return 'This Servo file is damaged: it has a gear Servo doesn\'t know.'
    if (w.kind !== undefined && !((w.kind === 'pulley' && w.teeth) || ((w.kind === 'worm' || w.kind === 'ujoint') && w.teeth === 8) || ((w.kind === 'cam' || w.kind === 'crank') && w.teeth === 24))) return 'This Servo file is damaged: it has a gear Servo doesn\'t know.'
    ids.add(w.id)
  }
  for (const m of b.mates) {
    if (!m || !['fixed', 'concentric', 'revolute', 'slide'].includes(m.kind) || !ids.has(m.a) || !ids.has(m.b)) return 'This Servo file is damaged: two of its parts are joined wrong.'
  }
  if (!Number.isInteger(b.nextId) || [...ids].some((id) => id >= b.nextId)) return 'This Servo file is damaged: its part numbers are mixed up.'
  if (b.raised !== undefined && !(num(b.raised) && b.raised >= 0)) return 'This Servo file is damaged: its build is lifted an impossible way.'
  const c = f.code
  const code: SaveFile['code'] = {
    language: c?.language === 'javascript' || c?.language === 'python' ? c.language : 'blocks',
    blocks: c?.blocks && typeof c.blocks === 'object' ? c.blocks : null,
    javascript: typeof c?.javascript === 'string' ? c.javascript : '',
    python: typeof c?.python === 'string' ? c.python : '', // files from before Python have none
  }
  // Tape: pieces of [x, z] points on the floor; anything else in it (a damaged file) is left out.
  const point = (p: unknown) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]) && Math.abs(p[0]) < 50 && Math.abs(p[1]) < 50
  const tape = Array.isArray(f.tape) ? f.tape.filter((s) => Array.isArray(s) && s.length > 1 && s.length < 5000 && s.every(point)).slice(0, 500) : []
  // Props: a known kind, on the floor near the build, a quarter turn; anything else is left out.
  const props = (Array.isArray(f.props) ? f.props : []).filter((p): p is Prop => !!p && PROP_KINDS.includes(p.kind) && num(p.x) && num(p.z)
    && Math.abs(p.x) < 50 && Math.abs(p.z) < 50 && [0, 1, 2, 3].includes(p.rot)).slice(0, 500).map(({ kind, x, z, rot }) => ({ kind, x, z, rot }))
  return { servo: FILE_VERSION, build: b, code, unlimitedPower: f.unlimitedPower === true, ...(MISSIONS.includes(f.mission!) ? { mission: f.mission } : {}), ...(tape.length ? { tape } : {}), ...(props.length ? { props } : {}) }
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assembly, LAYER_U, STUD_U, type Box } from './assembly.ts'
import { parseSave, type SaveFile } from './save-file.ts'

const S = (b: Box): Box => ({ x: b.x * STUD_U, y: b.y * LAYER_U, z: b.z * STUD_U, w: b.w * STUD_U, h: b.h * LAYER_U, d: b.d * STUD_U })
// Sizes in grid steps of the parts these tests use (the real ones come from the catalog).
const SIZES: Record<string, { w: number; h: number; d: number }> = { plate6x8: S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }), motor: S({ x: 0, y: 0, z: 0, w: 1, h: 2, d: 2 }) }
const sizeOf = (t: string) => SIZES[t] ?? null

function saved(): SaveFile {
  const a = new Assembly()
  a.place('plate6x8', S({ x: 0, y: 0, z: 0, w: 6, h: 1, d: 8 }))
  const motor = a.place('motor', S({ x: 0, y: 1, z: 0, w: 1, h: 2, d: 2 }))!
  a.attachWheel(motor.id, -1)
  return { servo: 1, build: a.snapshot(), code: { language: 'python', blocks: null, javascript: 'print(1)', python: 'print(2)' }, unlimitedPower: true }
}

test('a saved build reads back the same, ready to load', () => {
  const f = saved()
  const back = parseSave(JSON.stringify(f), sizeOf)
  assert.deepEqual(back, f)
  const a = new Assembly()
  a.load((back as SaveFile).build)
  assert.equal(a.parts.length, 2)
  assert.equal(a.wheels.length, 1)
})

test('a damaged or foreign file is refused with a message, never loaded', () => {
  const bad = (change: (f: SaveFile & Record<string, unknown>) => void) => {
    const f = saved() as SaveFile & Record<string, unknown>
    change(f)
    return parseSave(JSON.stringify(f), sizeOf)
  }
  assert.equal(typeof parseSave('not json {', sizeOf), 'string')
  assert.equal(typeof parseSave('{"hello": 1}', sizeOf), 'string')
  assert.match(bad((f) => { f.servo = 99 as 1 }) as string, /newer version/)
  assert.equal(typeof bad((f) => { f.build.parts[0].type = 'rocket' as 'plate' }), 'string')
  assert.equal(typeof bad((f) => { f.build.parts[0].w = 3 }), 'string') // wrong size for a plate
  assert.equal(typeof bad((f) => { f.build.parts[1].pins!.forward = 40 }), 'string') // no GPIO 40
  assert.equal(typeof bad((f) => { f.build.wheels[0].motorId = 77 }), 'string')
  assert.equal(typeof bad((f) => { f.build.mates[0].b = 77 }), 'string')
  assert.equal(typeof bad((f) => { f.build.nextId = 1 }), 'string')
})

test('missing code settings fall back to an empty Blocks program', () => {
  const f = saved() as Partial<SaveFile>
  delete f.code
  const back = parseSave(JSON.stringify(f), sizeOf) as SaveFile
  assert.deepEqual(back.code, { language: 'blocks', blocks: null, javascript: '', python: '' })
  assert.equal(back.unlimitedPower, true)
})

test('line tape reads back; broken pieces of it are left out', () => {
  const tape: [number, number][][] = [[[0, 0], [0.1, 0.05], [0.2, 0]]]
  const back = parseSave(JSON.stringify({ ...saved(), tape: [...tape, [[0, 0]], [[0, 'x'], [1, 1]], 'junk'] }), sizeOf) as SaveFile
  assert.deepEqual(back.tape, tape)
  assert.equal((parseSave(JSON.stringify(saved()), sizeOf) as SaveFile).tape, undefined)
})

test('course props read back; unknown kinds, odd turns and far-off ones are left out', () => {
  const props = [{ kind: 'wall', x: 0.1, z: -0.2, rot: 1 }, { kind: 'ball', x: 0, z: 0, rot: 0 }]
  const back = parseSave(JSON.stringify({ ...saved(), props: [...props, { kind: 'lava', x: 0, z: 0, rot: 0 }, { kind: 'ramp', x: 0, z: 0, rot: 5 }, { kind: 'block', x: 99, z: 0, rot: 0 }, null] }), sizeOf) as SaveFile
  assert.deepEqual(back.props, props)
  assert.equal((parseSave(JSON.stringify(saved()), sizeOf) as SaveFile).props, undefined)
})

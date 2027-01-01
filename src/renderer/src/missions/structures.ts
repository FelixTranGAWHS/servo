import { PROP, type CourseChecks, type CourseMission, type CourseRun } from './course.ts'

// Structure missions: no motors or code, only the build's shape. A crate drops onto it, or the wind blows on it. A joint bent
// past what its studs hold (the strength check, physics/strength.ts) fails it, and so does a part standing where it mustn't.

/** How long the crate's landing may jolt the joints (s) before one over its limit counts. */
const SETTLE = 1.5
const WATER = 0x4f8fcf
const HALF = PROP.crate.size / 2
/** The crate's bottom now (m above the floor), or 0 if there isn't one. */
const crateLow = (r: CourseRun) => (r.items[0]?.y ?? HALF) - HALF
const fewestParts = { of: (r: CourseRun) => r.parts ?? 0, text: (v: number) => `${v} parts` }

/**
 * A crate dropped on the build must stay up (its bottom at least `up` high) for `hold` seconds, with no joint over its limit
 * and nothing in the water.
 */
function judgeLoad(r: CourseRun, c: { up: number; hold: number; limit: number }, tips: { wet: string; strained: string; fell: string; low?: string; lean?: string }): CourseChecks {
  const notes: string[] = []
  const settled = r.time > SETTLE, fell = settled && crateLow(r) < 0.01, strained = settled && !!r.strained
  const held = r.onTop >= c.hold, low = settled && !fell && crateLow(r) < c.up
  if (tips.lean && (r.lean ?? 0) > 10) notes.push(tips.lean) // it fell in: that's why it's wet, and why the crate fell
  else {
    if (r.wet) notes.push(tips.wet)
    if (fell) notes.push(tips.fell)
  }
  if (strained) notes.push(tips.strained)
  if (low && !fell && r.time > c.limit && tips.low) notes.push(tips.low)
  const finished = held && !r.wet && !strained
  return { ticks: [settled && !fell && !low, !strained && !r.wet, finished], finished, over: finished || !!r.wet || strained || fell || r.time > c.limit, notes }
}

// ---- Bridge: a river 72 cm wide, wider than the longest Bar (64 cm), so the deck has a joint over the water. A 1 kg crate
// drops onto its middle: two bars butted together under a small plate can't hold it; a longer overlap or a truss can.
export const BRIDGE = { river: { x: 0.2, z: 0.2, half: 0.36, long: 1.2 }, drop: 0.25, kg: 1, up: 0.01, hold: 3, limit: 8 }
const inRiver = (x: number, z: number) => Math.abs(x - BRIDGE.river.x) < BRIDGE.river.half && Math.abs(z - BRIDGE.river.z) < BRIDGE.river.long
export const BRIDGE_MISSION: CourseMission = {
  title: 'Bridge', brief: 'Bridge the river, 72 cm wide: longer than any Bar. A 1 kg crate of bricks lands on the middle. Fewest parts wins.',
  props: [{ kind: 'crate', x: BRIDGE.river.x, z: BRIDGE.river.z, rot: 0, y: BRIDGE.drop, kg: BRIDGE.kg }], finish: { x: 0, z: 0, half: 0 },
  paint: [{ shape: 'square', x: BRIDGE.river.x, z: BRIDGE.river.z, size: BRIDGE.river.half, depth: BRIDGE.river.long, color: WATER }],
  goals: ['Crate held up', 'No joint over its limit, nothing in the water', `Held for ${BRIDGE.hold} s`],
  keepOff: inRiver,
  onTarget: (r) => r.time > SETTLE && crateLow(r) >= BRIDGE.up && !r.strained,
  score: fewestParts,
  judge: (r) => judgeLoad(r, BRIDGE, {
    wet: 'Something stands in the water: only the banks may hold it up.',
    strained: 'A joint over the water bends too much (red): overlap the bars by more studs, or add a second layer to make a truss.',
    fell: 'The crate fell in: make the deck wider than the crate (12 cm) under the middle.',
  }),
}

// ---- Crane: on a dock, hold a 500 g crate out over the water, high enough for a boat to pass under. It drops onto the arm.
export const CRANE = { dock: 0.24, drop: { x: 0.64, z: 0.2, y: 0.45 }, up: 0.2, hold: 3, limit: 8 }
const WATER_HALF = 0.6
export const CRANE_MISSION: CourseMission = {
  title: 'Crane', brief: 'From the dock, hold a 500 g crate over the water: 40 cm out and 20 cm up. Don’t tip in. Fewest parts wins.',
  props: [{ kind: 'crate', x: CRANE.drop.x, z: CRANE.drop.z, rot: 0, y: CRANE.drop.y }], finish: { x: 0, z: 0, half: 0 },
  paint: [{ shape: 'square', x: CRANE.dock + WATER_HALF, z: CRANE.drop.z, size: WATER_HALF, depth: 1.2, color: WATER }],
  goals: [`Crate held ${CRANE.up * 100} cm up`, 'No joint over its limit, nothing in the water', `Held for ${CRANE.hold} s`],
  keepOff: (x) => x > CRANE.dock,
  onTarget: (r) => r.time > SETTLE && crateLow(r) >= CRANE.up && !r.strained,
  score: fewestParts,
  judge: (r) => judgeLoad(r, CRANE, {
    wet: 'Something stands in the water: the crane stands on the dock only.',
    strained: 'The joint where the arm meets the tower bends too much (red): join them by more studs, or brace the arm to the tower.',
    fell: 'The crate fell in: put a wide plate at the arm’s end, under where it drops (the crate’s shadow).',
    lean: 'The crane tipped into the water: put a Counterweight on the back end, over the dock.',
    low: `Too low: hold it ${CRANE.up * 100} cm above the water, so a boat fits under.`,
  }),
}

// ---- Tallest tower: on a 6 × 6 pad, as tall as it can be, and standing through a wind. Without wind, a stack of rigid parts
// never falls; with it, a tall thin tower bends its bottom joint, or blows over.
export const TOWER = { pad: { x: 0.2, z: 0.2, half: 0.12 }, tall: 0.5, wind: 200, limit: 7 }
const onPad = (x: number, z: number) => Math.abs(x - TOWER.pad.x) < TOWER.pad.half && Math.abs(z - TOWER.pad.z) < TOWER.pad.half
export const TOWER_MISSION: CourseMission = {
  title: 'Tallest tower', brief: `Build the tallest tower on the gray pad: at least ${TOWER.tall * 100} cm. A wind blows from 1 s on: it must stand till ${TOWER.limit} s.`,
  props: [], finish: { x: 0, z: 0, half: 0 },
  paint: [{ shape: 'square', x: TOWER.pad.x, z: TOWER.pad.z, size: TOWER.pad.half, color: 0x737a82 }],
  goals: [`At least ${TOWER.tall * 100} cm tall`, 'No joint over its limit, all on the pad', `Stood in the wind till ${TOWER.limit} s`],
  keepOff: (x, z) => !onPad(x, z),
  wind: TOWER.wind,
  onTarget: () => false,
  score: { of: (r) => Math.round((r.high ?? 0) * 100), more: true, text: (v) => `${v} cm` },
  judge(r) {
    const notes: string[] = []
    const tall = (r.high ?? 0) >= TOWER.tall, fell = (r.lean ?? 0) > 15 || (r.high ?? 0) < (r.start?.high ?? 0) - 0.05
    const strained = !!r.strained && r.time > 0.6, wet = !!r.wet
    if (!tall && r.time > 0) notes.push(`Taller: at least ${TOWER.tall * 100} cm. Bars stand up on a plate (T).`)
    if (wet) notes.push('Something stands off the pad: build only on the gray square.')
    if (strained) notes.push('A joint low in the tower bends too much (red): join it by more studs, or brace it.')
    if (fell) notes.push('The wind blew it over: make the bottom wider or heavier (a Counterweight low down).')
    const finished = tall && !wet && !strained && !fell && r.time >= TOWER.limit
    return { ticks: [tall, !strained && !wet, finished], finished, over: finished || !tall || wet || strained || fell || r.time >= TOWER.limit, notes }
  },
}

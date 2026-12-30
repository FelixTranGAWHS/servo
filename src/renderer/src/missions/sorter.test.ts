import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Item } from './story.ts'
import { leftBy, warehouseSorter } from './sorter.ts'

/** Plays the story at 20 frames a second; `exit` says where a parcel of each color leaves the belt (or null: it stays on). */
function play(exit: (color: string) => 'side' | 'end' | 'back' | null) {
  const story = warehouseSorter(() => 0.3)
  const due = story.drops!
  for (let t = 0; t < 60 && !story.done(); t += 0.05) {
    const items: Item[] = due.filter((d) => d.t <= t).map((d) => {
      const where = t - d.t > 2 ? exit(d.color) : null // two seconds down the belt, it goes
      return where === 'side' ? { color: d.color, along: 0.2, across: 0.08, up: -0.05 } : where === 'end' ? { color: d.color, along: 0.36, across: 0, up: -0.05 }
        : where === 'back' ? { color: d.color, along: -0.02, across: 0, up: -0.05 } : { color: d.color, along: 0.1, across: 0, up: 0 }
    })
    story.step({ t, buzzer: false, light: false, sees: new Set(), items })
  }
  return { status: story.status(), notes: story.notes({ motion: false, buzzer: false, led: false, button: false, lightSensor: false, conveyor: true, colorSensor: true, servo: true }).join(' ') }
}

test('Warehouse sorter: red off the side and blue to the end passes; pushing all, none, or running backward fails with a reason', () => {
  assert.deepEqual(play((c) => (c === 'red' ? 'side' : 'end')).status, [true, true])
  const none = play(() => 'end')
  assert.deepEqual(none.status, [false, true])
  assert.match(none.notes, /red parcel rode to the end/)
  const all = play(() => 'side')
  assert.deepEqual(all.status, [true, false])
  assert.match(all.notes, /blue parcel was pushed off/)
  assert.match(play(() => 'back').notes, /other way/)
  assert.match(play(() => null).notes, /never left/)
  assert.equal(warehouseSorter(() => 0.3).drops!.filter((d) => d.color === 'red').length, 3)
})

test('a parcel has left the belt only once it is below its top, past a side or an end', () => {
  assert.equal(leftBy({ color: 'red', along: 0.1, across: 0.06, up: 0 }), null) // hanging over the edge, still up
  assert.equal(leftBy({ color: 'red', along: 0.1, across: 0.06, up: -0.03 }), 'side')
  assert.equal(leftBy({ color: 'red', along: 0.34, across: 0, up: -0.03 }), 'end')
})

import type { Assembly, Part, Wheel } from '../parts/assembly'
import { CATALOG, LAYER, STUD, WHEEL } from '../parts/catalog'
import { PHYSICS } from '../physics/config'
import type { BuildTool } from './build-tool'
import type { EditActions } from './edit-actions'
import { physicalPin } from '../parts/servo-pi'

/** GPIO numbers a motor can be wired to (the general-purpose pins on a 40-pin header). */
const GPIO = Array.from({ length: 26 }, (_, i) => i + 2) // 2–27

/** Right-click menu on the selected parts (Properties, Hide, Copy, Cut, Delete), like SolidWorks, plus the Properties panel it opens. */
export function setupPartMenu(tool: BuildTool, assembly: Assembly, edit: EditActions, edited: () => void): { showProperties: (id: number) => void; refresh: () => void } {
  const menu = document.getElementById('part-menu')!
  const panel = document.getElementById('properties')!
  const close = () => (menu.hidden = true)
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target as Node)) close() })
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); panel.hidden = true } })

  tool.onContextMenu = (id, x, y) => {
    const hidden = tool.hiddenIds()
    const count = tool.selected.size
    const items: [string, () => void][] = id === null
      ? [
          ...(edit.hasClip() ? [['Paste', edit.paste] as [string, () => void]] : []),
          ...(hidden.length ? [[`Show all hidden parts (${hidden.length})`, () => hidden.forEach((h) => tool.setHidden(h, false))] as [string, () => void]] : []),
        ]
      : [
          ...(count === 1 ? [['Properties', () => showProperties(id)] as [string, () => void]] : []),
          ['Hide', () => { edit.hide(); refresh() }],
          ['Copy', edit.copy],
          ['Cut', () => { edit.cut(); refresh() }],
          ['Delete', () => { edit.remove(); refresh() }],
        ]
    if (items.length === 0) return // nothing to offer on empty space
    menu.replaceChildren(
      ...(id === null ? [] : [Object.assign(document.createElement('div'), { className: 'menu-title', textContent: count > 1 ? `${count} parts selected` : title(assembly, id) })]),
      ...items.map(([label, run]) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, className: label === 'Delete' ? 'danger' : '' })
        b.addEventListener('click', () => { close(); run() })
        return b
      })
    )
    menu.hidden = false
    // Open at the cursor, but keep it on screen.
    menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`
    menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 8)}px`
  }

  let shownId: number | null = null
  function showProperties(id: number): void {
    const item = find(assembly, id)
    if (!item) return
    shownId = id
    const rows: [string, string | HTMLElement][] = [['Name', title(assembly, id)]]
    if ('motorId' in item) {
      rows.push(['Size', `⌀ ${mm(WHEEL.radius * 2)} × ${mm(WHEEL.width)}`])
      rows.push(['Mass', grams(Math.PI * WHEEL.radius ** 2 * WHEEL.width * PHYSICS.partDensity)])
      rows.push(['Mates', `Concentric with ${title(assembly, item.motorId)}`])
    } else {
      rows.push(['Size', `${item.w} × ${item.d} studs, ${item.h} layer${item.h > 1 ? 's' : ''} (${mm(item.w * STUD)} × ${mm(item.d * STUD)} × ${mm(item.h * LAYER)})`])
      rows.push(['Mass', grams(item.w * STUD * item.h * LAYER * item.d * STUD * PHYSICS.partDensity)])
      rows.push(['Position', `x ${item.x}, z ${item.z} studs, layer ${item.y}, turned ${(item.rot ?? 0) * 90}°`])
      const mates = assembly.mates.filter((m) => m.a === id || m.b === id)
        .map((m) => `${m.kind === 'fixed' ? 'Fixed to' : 'Concentric with'} ${title(assembly, m.a === id ? m.b : m.a)}`)
      rows.push(['Mates', mates.join('\n') || 'None (resting on the floor)'])
      if (item.type === 'motor' && item.pins) {
        rows.push(['Forward pin', pinPicker(item, 'forward')])
        rows.push(['Backward pin', pinPicker(item, 'backward')])
        rows.push(['In code', `Motor(forward=${item.pins.forward}, backward=${item.pins.backward})`])
        const wire = (end: 'forward' | 'backward') => `${end === 'forward' ? 'Red' : 'Black'} wire → ` + (
          assembly.wireOn(item, end) ? `GPIO ${item.pins![end]} (pin ${physicalPin(item.pins![end])})`
          : !assembly.piEndIn(item, end) ? 'unplugged from the Servo Pi'
          : 'unplugged from the motor')
        rows.push(['Wires', !assembly.hasPi() ? 'Add a Servo Pi to plug this motor in.'
          : `${wire('forward')}\n${wire('backward')}${assembly.isPlugged(item) ? '' : '\nThis motor needs both wires plugged in at both ends to run. Hover a loose plug and click it to pick it up.'}`])
      }
      if (item.type === 'pi') rows.push(['About', 'The computer that runs your program. Motors and sensors connect to its GPIO pins (2–27).'])
    }
    panel.replaceChildren(
      Object.assign(document.createElement('h3'), { textContent: 'Properties' }),
      ...rows.flatMap(([label, value]) => [
        Object.assign(document.createElement('div'), { className: 'prop-label', textContent: label }),
        typeof value === 'string' ? Object.assign(document.createElement('div'), { className: 'prop-value', textContent: value }) : value,
      ]),
      closeButton()
    )
    panel.hidden = false
  }

  function pinPicker(motor: Part, which: 'forward' | 'backward'): HTMLElement {
    const select = document.createElement('select')
    for (const n of GPIO) select.add(new Option(`GPIO ${n}`, String(n), false, motor.pins![which] === n))
    select.addEventListener('change', () => { assembly.plugWire(motor, which, Number(select.value)); edited(); showProperties(motor.id) })
    return select
  }

  /** Redraws the Properties panel if it's open, e.g. after a wire moved; closes it if its part is gone or hidden. */
  function refresh(): void {
    if (panel.hidden || shownId === null) return
    if (find(assembly, shownId) && !tool.hiddenIds().includes(shownId)) showProperties(shownId)
    else panel.hidden = true
  }

  return { showProperties, refresh }

  function closeButton(): HTMLElement {
    const b = Object.assign(document.createElement('button'), { className: 'prop-close', textContent: 'Close' })
    b.addEventListener('click', () => (panel.hidden = true))
    return b
  }
}

const find = (a: Assembly, id: number | null): Part | Wheel | undefined =>
  a.parts.find((p) => p.id === id) ?? a.wheels.find((w) => w.id === id)

/** "TT Motor #3", "Wheel #5": the number tells apart parts of the same kind. */
function title(a: Assembly, id: number): string {
  const item = find(a, id)
  return `${item && 'type' in item ? CATALOG[item.type].name : 'Wheel'} #${id}`
}

const mm = (m: number) => `${Math.round(m * 1000)} mm`
const grams = (kg: number) => `${Math.round(kg * 1000)} g`

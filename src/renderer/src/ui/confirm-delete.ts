import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'

/**
 * Before a delete that takes other parts along (everything mounted on a plate, a motor's wheel), asks first and lists them.
 * A plain delete of one part with nothing on it just happens, unless always is set. Resolves true to go ahead.
 */
export function confirmDelete(assembly: Assembly, ids: number[], always = false): Promise<boolean> {
  const all = assembly.removalOf(ids)
  const extra = all.filter((id) => !ids.includes(id))
  const name = (id: number) => { const p = assembly.parts.find((q) => q.id === id); return `${p ? CATALOG[p.type].name : 'Wheel'} #${id}` }
  // Deleting the Pi keeps its motors, but their wires come out: worth saying, since they sit under it in the tree.
  const unwired = assembly.parts.some((p) => all.includes(p.id) && p.type === 'pi') && assembly.parts.filter((p) => p.type === 'pi').every((p) => all.includes(p.id))
    ? assembly.parts.filter((p) => p.type === 'motor' && !all.includes(p.id) && assembly.isPlugged(p)) : []
  // Deleting a Motor Driver keeps its motors, but their wires fall back onto the Servo Pi's own pins.
  const moved = all.some((id) => assembly.parts.find((p) => p.id === id)?.type === 'driver') && !unwired.length
    ? assembly.parts.filter((p) => p.type === 'motor' && !all.includes(p.id) && p.pins && all.includes(assembly.terminalFor(p.pins.forward)?.driver.id ?? -1)) : []
  if (!always && !extra.length && !unwired.length && !moved.length) return Promise.resolve(true)

  const dialog = document.createElement('dialog')
  dialog.className = 'confirm'
  const what = ids.length === 1 ? name(ids[0]) : `${ids.length} parts`
  dialog.append(
    Object.assign(document.createElement('h3'), { textContent: `Delete ${what}?` }),
    ...(extra.length ? [
      Object.assign(document.createElement('p'), { textContent: `${extra.length === 1 ? 'This part is' : 'These parts are'} attached to it and will be deleted too:` }),
      Object.assign(document.createElement('ul'), { innerHTML: '' }),
    ] : []),
    ...(unwired.length ? [Object.assign(document.createElement('p'), { textContent: `${unwired.map((p) => name(p.id)).join(', ')} will stay, but ${unwired.length === 1 ? 'its wires' : 'their wires'} will be unplugged.` })] : []),
    ...(moved.length ? [Object.assign(document.createElement('p'), { textContent: `${moved.map((p) => name(p.id)).join(', ')} will stay, but ${moved.length === 1 ? 'its wires go' : 'their wires go'} straight onto the Servo Pi's pins (without a driver, running a motor burns a pin).` })] : []),
    Object.assign(document.createElement('p'), { className: 'hint', textContent: 'You can undo with Ctrl+Z.' }),
  )
  dialog.querySelector('ul')?.append(...extra.map((id) => Object.assign(document.createElement('li'), { textContent: name(id) })))
  const buttons = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
  const cancel = Object.assign(document.createElement('button'), { textContent: 'Cancel' })
  const ok = Object.assign(document.createElement('button'), { className: 'danger', textContent: `Delete ${all.length} part${all.length === 1 ? '' : 's'}` })
  buttons.append(cancel, ok)
  dialog.append(buttons)
  document.body.append(dialog)
  dialog.showModal() // Esc or Cancel says no
  cancel.focus() // Enter shouldn't delete by accident
  return new Promise((resolve) => {
    cancel.addEventListener('click', () => dialog.close('no'))
    ok.addEventListener('click', () => dialog.close('yes'))
    dialog.addEventListener('close', () => { resolve(dialog.returnValue === 'yes'); dialog.remove() })
  })
}

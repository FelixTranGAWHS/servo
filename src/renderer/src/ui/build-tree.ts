import { ratioWords, wheelName, type Assembly } from '../parts/assembly'
import { CATALOG, defaultColor } from '../parts/catalog'
import type { BuildTool } from './build-tool'

export interface TreeActions {
  open: (id: number) => void // show Properties
}

/**
 * The build tree, like SolidWorks' FeatureManager: a hierarchy with the Servo Pi on top, the motors wired to it under it,
 * wheels under their motor, and every other part under the part it's mounted on (see Assembly.parentOf).
 * ⊟/⊞ folds a branch. Click a row for Properties, right-click for the part menu, the eye to hide or show it.
 * Hovering a row lights up the part.
 */
export function createBuildTree(container: HTMLElement, assembly: Assembly, tool: BuildTool, actions: TreeActions) {
  const folded = new Set<number>() // branches the student closed; kept across refreshes

  const refresh = () => {
    if (assembly.parts.length === 0) {
      container.replaceChildren(Object.assign(document.createElement('div'), { className: 'tree-empty', textContent: 'Nothing built yet. Pick a part above, then click the floor.' }))
      return
    }
    const hidden = new Set(tool.hiddenIds())
    const kids = new Map<number | null, number[]>()
    const ids = [...assembly.parts.map((p) => p.id), ...assembly.wheels.map((w) => w.id)]
    for (const id of ids) {
      const parent = assembly.parentOf(id)
      kids.set(parent, [...(kids.get(parent) ?? []), id])
    }
    const isPi = (id: number) => assembly.parts.find((p) => p.id === id)?.type === 'pi'
    const roots = (kids.get(null) ?? []).sort((a, b) => Number(isPi(b)) - Number(isPi(a)) || a - b) // the Pi first

    const node = (id: number): HTMLElement => {
      const children = kids.get(id) ?? []
      const el = Object.assign(document.createElement('div'), { className: 'tree-node' })
      el.append(row(id, children.length > 0, hidden.has(id)))
      if (children.length && !folded.has(id)) {
        el.append(Object.assign(document.createElement('div'), { className: 'tree-children' }))
        el.lastElementChild!.append(...children.map(node))
      }
      return el
    }
    container.replaceChildren(...roots.map(node))
  }

  function row(id: number, hasChildren: boolean, isHidden: boolean): HTMLElement {
    const part = assembly.parts.find((p) => p.id === id)
    const el = document.createElement('div')
    el.className = `tree-row${isHidden ? ' hidden-part' : ''}`
    const fold = Object.assign(document.createElement('button'), { className: 'fold', textContent: hasChildren ? (folded.has(id) ? '+' : '−') : '', title: folded.has(id) ? 'Show the parts under it' : 'Fold away the parts under it' })
    if (hasChildren) fold.addEventListener('click', (e) => { e.stopPropagation(); if (!folded.delete(id)) folded.add(id); refresh() })
    else fold.disabled = true
    const dot = Object.assign(document.createElement('span'), { className: 'dot' })
    const wheel = assembly.wheels.find((w) => w.id === id)
    dot.style.background = `#${(part ? part.color ?? CATALOG[part.type].color : wheel?.color ?? (wheel?.teeth ? defaultColor('gear') : 0x202224)).toString(16).padStart(6, '0')}`
    const name = Object.assign(document.createElement('span'), { className: 'tree-name', textContent: `${part ? CATALOG[part.type].name : wheelName(wheel!)} #${id}` })
    const detail = (text: string, warn = false) => name.append(Object.assign(document.createElement('span'), { className: `tree-detail${warn ? ' warn' : ''}`, textContent: ` ${text}` }))
    if (part?.type === 'motor' && part.pins) {
      const t = assembly.terminalFor(part.pins.forward)
      if (!assembly.isPlugged(part)) detail('unplugged', true)
      else detail(`${t ? `${t.channel} · ` : ''}GPIO ${part.pins.forward}/${part.pins.backward}`, !t)
    }
    if (wheel?.teeth) {
      const partners = wheel.kind === 'pulley' ? [assembly.beltedTo(wheel)].filter((g) => !!g) : wheel.kind === 'worm' ? assembly.wormTurns(wheel) : [...assembly.meshingWith(wheel), ...assembly.wheels.filter((w) => assembly.wormTurns(w).includes(wheel))]
      const verb = wheel.kind === 'pulley' ? 'belted to' : wheel.kind === 'worm' ? 'turns' : 'meshes with'
      if (wheel.kind === 'ujoint') { const across = assembly.ujointTurns(wheel); detail(across.length ? `turns #${across.map((p) => p.id).join(', #')}` : 'not joined', !across.length) }
      else detail(partners.length ? `${verb} #${partners.map((g) => g.id).join(', #')}` : wheel.kind === 'pulley' ? 'no belt' : 'not meshing', !partners.length)
    }
    const drive = part?.type === 'axle' ? assembly.driveOf(part.id) : null
    if (drive && drive.ratio !== 1) detail(ratioWords(drive.ratio))
    if (part?.type === 'driver') { const pins = assembly.driverPins(part.id); detail(pins ? `A ${pins.A.forward}/${pins.A.backward} · B ${pins.B.forward}/${pins.B.backward}` : 'spare') }
    if (part && part.type.startsWith('battery')) detail(assembly.battery() !== part ? 'spare' : part.off ? 'off' : `${Math.round((part.charge ?? 1) * 100)}%`, !!part.off)
    const eye = Object.assign(document.createElement('button'), { className: 'eye', innerHTML: isHidden ? EYE_OFF : EYE, title: isHidden ? 'Show' : 'Hide' })
    eye.addEventListener('click', (e) => { e.stopPropagation(); tool.setHidden(id, !isHidden); refresh() })
    el.append(fold, dot, name, eye)
    el.addEventListener('click', () => actions.open(id))
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!tool.selected.has(id)) tool.select([id]); tool.onContextMenu(id, e.clientX, e.clientY) }) // like the 3D view: right-clicking picks that part
    el.addEventListener('pointerenter', () => tool.glowPart(id))
    el.addEventListener('pointerleave', () => tool.glowPart(null))
    return el
  }

  refresh()
  return { refresh }
}

const svg = (body: string): string => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${body}</svg>`
const EYE = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')
const EYE_OFF = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><path d="M4 4l16 16"/>')

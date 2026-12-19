import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import type { BuildTool } from './build-tool'

export interface TreeActions {
  open: (id: number) => void // show Properties
}

/**
 * The build tree, like SolidWorks' FeatureManager: every part in the build, with its wheels under it.
 * Click a row for Properties, right-click for the part menu, the eye to hide or show it. Hovering a row lights up the part.
 */
export function createBuildTree(container: HTMLElement, assembly: Assembly, tool: BuildTool, actions: TreeActions) {
  const refresh = () => {
    if (assembly.parts.length === 0) {
      container.replaceChildren(Object.assign(document.createElement('div'), { className: 'tree-empty', textContent: 'Nothing built yet. Pick a part above, then click the floor.' }))
      return
    }
    const hidden = new Set(tool.hiddenIds())
    const rows: HTMLElement[] = []
    for (const part of assembly.parts) {
      rows.push(row(part.id, `${CATALOG[part.type].name} #${part.id}`, CATALOG[part.type].color, false, hidden.has(part.id)))
      for (const w of assembly.wheels.filter((w) => w.motorId === part.id)) rows.push(row(w.id, `Wheel #${w.id}`, 0x202224, true, hidden.has(w.id)))
    }
    container.replaceChildren(...rows)
  }

  function row(id: number, name: string, color: number, child: boolean, isHidden: boolean): HTMLElement {
    const el = document.createElement('div')
    el.className = `tree-row${child ? ' child' : ''}${isHidden ? ' hidden-part' : ''}`
    const dot = Object.assign(document.createElement('span'), { className: 'dot' })
    dot.style.background = `#${color.toString(16).padStart(6, '0')}`
    const eye = Object.assign(document.createElement('button'), { className: 'eye', innerHTML: isHidden ? EYE_OFF : EYE, title: isHidden ? 'Show' : 'Hide' })
    eye.addEventListener('click', (e) => { e.stopPropagation(); tool.setHidden(id, !isHidden); refresh() })
    el.append(dot, Object.assign(document.createElement('span'), { className: 'tree-name', textContent: name }), eye)
    el.addEventListener('click', () => actions.open(id))
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); tool.onContextMenu(id, e.clientX, e.clientY) })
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

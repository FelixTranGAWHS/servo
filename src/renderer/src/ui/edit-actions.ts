import type { Assembly, Clip } from '../parts/assembly'
import type { History } from '../parts/history'
import type { BuildTool } from './build-tool'

export type EditActions = ReturnType<typeof createEditActions>

/** Copy, cut, paste, delete and hide for the selected parts: used by the right-click menu and the keyboard shortcuts. */
export function createEditActions(tool: BuildTool, assembly: Assembly, history: History) {
  let clip: Clip | null = null
  const exists = (id: number) => assembly.parts.some((p) => p.id === id) || assembly.wheels.some((w) => w.id === id)
  const actions = {
    hasClip: () => clip !== null,
    copy(): void { clip = assembly.copy(tool.selected) ?? clip }, // a lone wheel can't be copied: keep what was copied before
    cut(): void { actions.copy(); actions.remove() },
    /** Pastes next to where the parts were copied from, and selects the copies. */
    paste(): void {
      if (!clip) return
      let ids: number[] | null = null
      history.batch(() => { ids = assembly.paste(clip!); tool.reload() })
      if (ids) tool.select(ids)
    },
    remove(): void {
      // Deleting a part also takes what it held up, so some later ids may be gone already.
      history.batch(() => { for (const id of [...tool.selected]) if (exists(id)) tool.deletePart(id) })
      tool.select([])
    },
    hide(): void { for (const id of tool.selected) tool.setHidden(id, true); tool.select([]) },
  }
  return actions
}

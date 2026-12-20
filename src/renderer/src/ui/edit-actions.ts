import type { Assembly, Clip } from '../parts/assembly'
import type { History } from '../parts/history'
import type { BuildTool, Tool } from './build-tool'
import { confirmDelete } from './confirm-delete'

export type EditActions = ReturnType<typeof createEditActions>

/** Copy, cut, paste, delete and hide for the selected parts: used by the right-click menu and the keyboard shortcuts. */
export function createEditActions(tool: BuildTool, assembly: Assembly, history: History, pickTool: (t: Tool, clicked: boolean) => void) {
  let clip: Clip | null = null
  const exists = (id: number) => assembly.parts.some((p) => p.id === id) || assembly.wheels.some((w) => w.id === id)
  const actions = {
    hasClip: () => clip !== null,
    copy(): void { clip = assembly.copy(tool.selected) ?? clip }, // a lone wheel can't be copied: keep what was copied before
    cut(): Promise<void> { actions.copy(); return actions.remove() },
    /** Picks up the copy: a hologram follows the mouse, and a click places it (see BuildTool). */
    paste(): void {
      if (!clip) return
      tool.pasteClip = clip
      pickTool('paste', false)
    },
    /** Deletes the selection, after asking if that takes other parts along. Resolves once done (or cancelled). */
    async remove(): Promise<void> {
      const ids = [...tool.selected]
      if (!ids.length || !(await confirmDelete(assembly, ids))) return
      // Deleting a part also takes what it held up, so some later ids may be gone already.
      history.batch(() => { for (const id of ids) if (exists(id)) tool.deletePart(id) })
      tool.select([])
    },
    /** The trash button: deletes the whole build, after asking. */
    async clearAll(): Promise<void> {
      const ids = [...assembly.parts, ...assembly.wheels].map((p) => p.id)
      if (!ids.length || !(await confirmDelete(assembly, ids, true))) return
      history.batch(() => { for (const id of ids) if (exists(id)) tool.deletePart(id) })
      tool.select([])
    },
    hide(): void { for (const id of tool.selected) tool.setHidden(id, true); tool.select([]) },
  }
  return actions
}

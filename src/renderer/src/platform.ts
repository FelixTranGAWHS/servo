// The one place Servo touches files on the computer, so a lighter build (a browser version) can swap in its own.
// Chromium's file pickers (also inside Electron) give real Open and Save dialogs, and let Save write back to the same file.
// Where they're missing, Save downloads the file and Open asks for one with a file input.

/** A file Save wrote or Open read: its name, and (with the file pickers) a handle for saving back to it. */
export interface OpenedFile { name: string; handle?: FileHandle }
interface FileHandle { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }> }
interface Pickers {
  showSaveFilePicker?: (o: object) => Promise<FileHandle>
  showOpenFilePicker?: (o: object) => Promise<FileHandle[]>
}
const pickers = window as unknown as Pickers
const TYPES = [{ description: 'Servo build', accept: { 'application/json': ['.servo'] } }]
/** Cancel in a file dialog is not an error: it just means "never mind". */
const cancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/**
 * Saves text: back to `to` if given (Ctrl+S on a build you opened or saved before), else to a file the student picks.
 * Returns the file it went to, or null if they cancelled.
 */
export async function saveText(text: string, suggestedName: string, to?: FileHandle): Promise<OpenedFile | null> {
  if (pickers.showSaveFilePicker) {
    try {
      const handle = to ?? await pickers.showSaveFilePicker({ suggestedName, types: TYPES })
      const out = await handle.createWritable()
      await out.write(text)
      await out.close()
      return { name: handle.name, handle }
    } catch (e) { if (cancelled(e)) return null; throw e }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: suggestedName })
  a.click()
  URL.revokeObjectURL(a.href)
  return { name: suggestedName }
}

/** Asks for a .servo file and reads it. Null if the student cancelled. */
export async function openText(): Promise<(OpenedFile & { text: string }) | null> {
  if (pickers.showOpenFilePicker) {
    try {
      const [handle] = await pickers.showOpenFilePicker({ types: TYPES, multiple: false })
      return { name: handle.name, handle, text: await (await handle.getFile()).text() }
    } catch (e) { if (cancelled(e)) return null; throw e }
  }
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.servo,application/json' })
  return new Promise((resolve) => {
    input.addEventListener('change', async () => { const f = input.files?.[0]; resolve(f ? { name: f.name, text: await f.text() } : null) })
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}

/**
 * Opens one of Servo's pages in a second window (the code, on a second monitor). It's a same-site window, so the page in it
 * reaches this one through window.opener. Null if no window could be opened: the panels stay docked.
 */
export function openWindow(page: string, name: string): Window | null {
  return window.open(new URL(page, location.href).href, name, 'popup,width=1100,height=850')
}

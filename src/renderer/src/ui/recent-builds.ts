import type { OpenedFile } from '../platform'

// The builds shown in Open: ones saved or opened lately, and autosaves. Kept in the browser's own database (IndexedDB) on
// this computer, with a copy of the file and a picture, so they open even if the file has moved.

export interface RecentBuild {
  id: string
  name: string
  text: string
  /** A JPEG data URL. */
  thumb: string
  savedAt: number
  handle?: OpenedFile['handle']
  autosave?: boolean
}

const KEEP = { files: 12, autosaves: 5 }

const db = new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('servo', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('builds', { keyPath: 'id' })
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

async function request<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const store = (await db).transaction('builds', mode).objectStore('builds')
  return new Promise((resolve, reject) => {
    const r = make(store)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

/** Newest first. */
export async function recentBuilds(): Promise<RecentBuild[]> {
  return ((await request('readonly', (s) => s.getAll())) as RecentBuild[]).sort((a, b) => b.savedAt - a.savedAt)
}

/** Adds (or updates) one, then forgets the oldest past 12 files and 5 autosaves. */
export async function rememberBuild(b: RecentBuild): Promise<void> {
  await request('readwrite', (s) => s.put(b))
  const all = await recentBuilds()
  const old = [...all.filter((r) => !r.autosave).slice(KEEP.files), ...all.filter((r) => r.autosave).slice(KEEP.autosaves)]
  for (const r of old) await request('readwrite', (s) => s.delete(r.id))
}

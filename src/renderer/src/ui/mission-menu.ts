import type { MissionId } from '../parts/save-file'
import { showGallery } from './gallery'

/** A picture of each lesson, mission and story (src/missions/pictures/<id>.jpg), so students see what they'll do before picking. */
const PICTURES = import.meta.glob('../missions/pictures/*.jpg', { query: '?url', import: 'default', eager: true }) as Record<string, string>

/**
 * Mission: a gallery like File ▸ Starters, with a picture card for each lesson, the Delivery Bot mission and each story.
 * One at a time; picking another turns the one that's on off, and "Turn off" ends it.
 */
export function setupMissionMenu(entries: { id: MissionId; title: string; about: string; set(on: boolean): void }[]) {
  const button = document.getElementById('mission')!
  let current: MissionId | null = null

  function set(id: MissionId | null): void {
    for (const e of entries) if (e.id !== id) e.set(false)
    current = id
    entries.find((e) => e.id === id)?.set(true)
    button.classList.toggle('active', !!id)
    document.body.classList.toggle('mission-on', !!id) // its card sits top left: Properties moves over (styles.css)
  }
  /** The gallery. `picked` runs after one is picked (the main menu closes then). */
  function open(picked?: () => void): void {
    const on = entries.find((e) => e.id === current)
    showGallery('Pick a lesson, mission or story', entries.map((e) => ({
      name: `${current === e.id ? '✓ ' : ''}${e.title}`, thumb: PICTURES[`../missions/pictures/${e.id}.jpg`], note: e.about,
      pick: () => { set(e.id); picked?.() },
    })), 'No missions found.', on ? { label: `Turn off ${on.title}`, pick: () => set(null) } : undefined)
  }
  button.addEventListener('click', () => open())

  return { current: () => current, set, open }
}

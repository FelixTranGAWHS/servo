import type { MissionId } from '../parts/save-file'

/**
 * ⚑ Mission ▾: pick the Delivery Bot mission or a story. One at a time; picking the one that's on turns it off.
 */
export function setupMissionMenu(entries: { id: MissionId; title: string; about: string; set(on: boolean): void }[]) {
  const button = document.getElementById('mission')!
  const menu = document.getElementById('mission-menu')!
  let current: MissionId | null = null

  function set(id: MissionId | null): void {
    for (const e of entries) if (e.id !== id) e.set(false)
    current = id
    entries.find((e) => e.id === id)?.set(true)
    button.classList.toggle('active', !!id)
    document.body.classList.toggle('mission-on', !!id) // its card sits top left: Properties moves over (styles.css)
    draw()
  }
  function draw(): void {
    menu.replaceChildren(...entries.map((e) => {
      const b = Object.assign(document.createElement('button'), { title: e.about })
      b.textContent = `${current === e.id ? '✓ ' : ''}${e.title}`
      b.addEventListener('click', () => { menu.hidden = true; set(current === e.id ? null : e.id) })
      return b
    }))
    if (current) {
      const off = Object.assign(document.createElement('button'), { textContent: 'Turn off' })
      off.addEventListener('click', () => { menu.hidden = true; set(null) })
      menu.append(off)
    }
  }
  function toggleMenu(): void {
    menu.hidden = !menu.hidden
    const r = button.getBoundingClientRect()
    Object.assign(menu.style, { left: `${Math.min(r.left, innerWidth - 260)}px`, top: `${r.bottom + 6}px` })
  }
  button.addEventListener('click', toggleMenu)
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target as Node) && !button.contains(e.target as Node)) menu.hidden = true })
  addEventListener('keydown', (e) => { if (e.code === 'Escape') menu.hidden = true })
  draw()

  return { current: () => current, set, toggleMenu }
}

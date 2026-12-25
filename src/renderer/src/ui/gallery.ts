/** One build in a gallery: its picture, name and a short note (when it was saved). */
export interface GalleryCard { name: string; thumb?: string; note?: string; pick(): void }

/**
 * A dialog with a picture card for each build (Starters, and Open's recent builds). Clicking a card closes it and picks
 * that build; Esc or Close just closes it. `extra` adds a button next to Close (Open's "Browse this computer…").
 */
export function showGallery(heading: string, cards: GalleryCard[], empty: string, extra?: { label: string; pick(): void }): void {
  const d = Object.assign(document.createElement('dialog'), { className: 'confirm gallery' })
  const grid = Object.assign(document.createElement('div'), { className: 'gallery-grid' })
  for (const c of cards) {
    const b = Object.assign(document.createElement('button'), { className: 'gallery-card', title: `Open ${c.name}` })
    const img = Object.assign(document.createElement('img'), { src: c.thumb ?? '', alt: '' })
    b.append(img, Object.assign(document.createElement('b'), { textContent: c.name }))
    if (c.note) b.append(Object.assign(document.createElement('small'), { textContent: c.note }))
    b.addEventListener('click', () => { d.close(); c.pick() })
    grid.append(b)
  }
  if (!cards.length) grid.append(Object.assign(document.createElement('p'), { className: 'hint', textContent: empty }))
  const row = Object.assign(document.createElement('div'), { className: 'confirm-buttons' })
  if (extra) {
    const b = Object.assign(document.createElement('button'), { textContent: extra.label })
    b.addEventListener('click', () => { d.close(); extra.pick() })
    row.append(b)
  }
  const close = Object.assign(document.createElement('button'), { textContent: 'Close', className: 'primary' })
  close.addEventListener('click', () => d.close())
  row.append(close)
  d.append(Object.assign(document.createElement('h3'), { textContent: heading }), grid, row)
  d.addEventListener('close', () => d.remove())
  document.body.append(d)
  d.showModal()
  ;((grid.querySelector('button') as HTMLElement | null) ?? close).focus()
}

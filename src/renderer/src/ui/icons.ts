// Small line icons (like the trash can in the top bar) for the top bar, tools and buttons: Servo uses no emoji.
const icon = (body: string, fill = false) =>
  `<svg class="ico" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const ICONS = {
  play: icon('<path d="M7 5l12 7-12 7z" />', true),
  stop: icon('<rect x="6" y="6" width="12" height="12" rx="2" />', true),
  menu: icon('<path d="M4 6h16M4 12h16M4 18h16" />'),
  flag: icon('<path d="M5 21V4" /><path d="M5 4h12l-2.5 4 2.5 4H5" />'),
  sun: icon('<circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />'),
  bolt: icon('<path d="M13 2L4 14h7l-1 8 9-12h-7z" />'),
  ruler: icon('<rect x="2" y="8" width="20" height="8" rx="1.5" /><path d="M6 8v3M10 8v4M14 8v3M18 8v4" />'),
  pencil: icon('<path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 6l3 3" />'),
  book: icon('<path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2z" /><path d="M22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z" />'),
}

/** Fills each element marked data-icon="name" in the page with that icon. */
export function fillIcons(): void {
  for (const e of document.querySelectorAll<HTMLElement>('[data-icon]')) e.insertAdjacentHTML('afterbegin', ICONS[e.dataset.icon as keyof typeof ICONS])
}

/** The little dark label beside the mouse in the 3D view: a title, and a line about what a click would do. */
export function showHoverLabel(e: PointerEvent, view: HTMLElement, title: string, sub: string): void {
  const label = document.getElementById('hover-label')!
  const rect = view.getBoundingClientRect()
  label.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }),
    Object.assign(document.createElement('span'), { className: 'sub', textContent: sub }))
  label.hidden = false
  // Beside the mouse, but pushed back inside the view near its edges (14 px is the label's offset from the mouse).
  label.style.left = `${Math.max(0, Math.min(e.clientX - rect.left, rect.width - label.offsetWidth - 22))}px`
  const y = e.clientY - rect.top
  label.style.top = `${y + label.offsetHeight + 22 > rect.height ? y - label.offsetHeight - 28 : y}px`
}

export function hideHoverLabel(): void { document.getElementById('hover-label')!.hidden = true }

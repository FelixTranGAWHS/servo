/**
 * A color circle: drag around the ring to pick the hue, toward the edge for a stronger color, and the slider for brightness.
 * Swatches under it give quick picks from Servo's palette. The color shows on the part live while you drag.
 * Done (or a click outside) keeps it, Esc puts the old color back, Reset goes back to the part's usual color.
 */
export interface PickerOptions {
  x: number; y: number
  color: number
  onInput: (color: number) => void
  /** The color to keep, 'reset' for the part's usual color, or null if cancelled. */
  onClose: (result: number | 'reset' | null) => void
}

const SIZE = 168
const SWATCHES = [0x4f7cff, 0x2fbf71, 0xffc93c, 0xff8a3d, 0xff5a5f, 0xff7ac6, 0x8b5cf6, 0xf4f4f0, 0x9aa3ad, 0x2a2d33]

export function openColorPicker(o: PickerOptions): void {
  document.querySelector('.color-picker')?.remove()
  let [h, s, v] = toHsv(o.color)
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => Object.assign(document.createElement(tag), { className })
  const box = el('div', 'color-picker')
  const wheelBox = el('div', 'cp-wheel')
  const canvas = Object.assign(el('canvas'), { width: SIZE * 2, height: SIZE * 2 }) // drawn at 2× so it's crisp on hi-dpi screens
  const knob = el('div', 'cp-knob')
  wheelBox.append(canvas, knob)
  const slider = Object.assign(el('input', 'cp-bright'), { type: 'range', min: '15', max: '100', value: String(Math.round(v * 100)), title: 'Brightness' })
  const row = el('div', 'cp-swatches')
  for (const c of SWATCHES) {
    const b = el('button', 'cp-swatch')
    b.style.background = hex(c)
    b.title = hex(c)
    b.addEventListener('click', () => { [h, s, v] = toHsv(c); slider.value = String(Math.round(v * 100)); update(true) })
    row.append(b)
  }
  const foot = el('div', 'cp-foot')
  const preview = el('span', 'cp-preview')
  const reset = Object.assign(el('button', 'cp-reset'), { textContent: 'Reset' })
  const done = Object.assign(el('button', 'cp-done'), { textContent: 'Done' })
  foot.append(preview, reset, done)
  box.append(wheelBox, slider, row, foot)
  document.body.append(box)
  // Open at the cursor, but keep it on screen.
  box.style.left = `${Math.min(o.x, innerWidth - box.offsetWidth - 8)}px`
  box.style.top = `${Math.min(o.y, innerHeight - box.offsetHeight - 8)}px`

  const ctx = canvas.getContext('2d')!
  /** Paints the circle at the current brightness: hue by angle, saturation by distance from the middle. */
  function drawWheel(): void {
    const n = SIZE * 2, img = ctx.createImageData(n, n), r = n / 2
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x - r, dy = y - r, d = Math.hypot(dx, dy) / r
        if (d > 1) continue
        const [R, G, B] = toRgb((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, d, v)
        const i = (y * n + x) * 4
        img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B
        img.data[i + 3] = d > 0.985 ? Math.round((1 - d) / 0.015 * 255) : 255 // soft edge
      }
    }
    ctx.putImageData(img, 0, 0)
  }
  let drawnV = -1
  function update(live: boolean): void {
    if (v !== drawnV) { drawWheel(); drawnV = v }
    const a = h * 2 * Math.PI
    knob.style.left = `${SIZE / 2 + Math.cos(a) * s * SIZE / 2}px`
    knob.style.top = `${SIZE / 2 + Math.sin(a) * s * SIZE / 2}px`
    const c = color()
    knob.style.background = preview.style.background = hex(c)
    preview.textContent = hex(c)
    preview.style.color = v > 0.6 && s < 0.5 ? '#1f2633' : '#fff'
    if (live) o.onInput(c)
  }
  const color = () => { const [R, G, B] = toRgb(h, s, v); return (R << 16) | (G << 8) | B }

  const pick = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    const dx = e.clientX - rect.left - rect.width / 2, dy = e.clientY - rect.top - rect.height / 2
    h = (Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1
    s = Math.min(1, Math.hypot(dx, dy) / (rect.width / 2))
    update(true)
  }
  wheelBox.addEventListener('pointerdown', (e) => {
    wheelBox.setPointerCapture(e.pointerId)
    pick(e)
    const move = (m: PointerEvent) => pick(m)
    wheelBox.addEventListener('pointermove', move)
    wheelBox.addEventListener('pointerup', () => wheelBox.removeEventListener('pointermove', move), { once: true })
  })
  slider.addEventListener('input', () => { v = Number(slider.value) / 100; update(true) })

  let closed = false
  function close(result: number | 'reset' | null): void {
    if (closed) return
    closed = true
    box.remove()
    removeEventListener('pointerdown', outside, true)
    removeEventListener('keydown', key, true)
    o.onClose(result)
  }
  const outside = (e: PointerEvent) => { if (!box.contains(e.target as Node)) close(color()) }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(null) }
    if (e.key === 'Enter') close(color())
  }
  addEventListener('pointerdown', outside, true)
  addEventListener('keydown', key, true)
  done.addEventListener('click', () => close(color()))
  reset.addEventListener('click', () => close('reset'))
  update(false)
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`

/** Hue, saturation, value (each 0–1) to 0–255 red, green, blue. */
function toRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))) }
  return [f(5), f(3), f(1)]
}

function toHsv(c: number): [number, number, number] {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, max === 0 ? 0 : d / max, max]
}

/** What an OLED screen shows below its status bar: the program's error, its last OLED.show() text, or its last printed lines. */
export interface ScreenView {
  /** The status bar (top, yellow): left and right text. */
  status: [string, string]
  error: string | null
  text: string | null
  lines: string[]
  /** Shown when nothing else is: "Starting Python…", "Ready". */
  idle: string
}

/** How many printed lines fit under the status bar, and how many letters across. */
export const ROWS = 5, COLS = 25

/** Breaks text into lines of at most `cols` letters, at spaces where it can. */
export function wrap(text: string, cols: number): string[] {
  const out: string[] = []
  for (const line of text.split('\n')) {
    let rest = line
    while (rest.length > cols) {
      const cut = rest.lastIndexOf(' ', cols) > 0 ? rest.lastIndexOf(' ', cols) : cols
      out.push(rest.slice(0, cut))
      rest = rest.slice(cut).trimStart()
    }
    out.push(rest)
  }
  return out
}

/** The printed lines that fit: the newest at the bottom, long ones wrapped (like a terminal scrolling up). */
export function lastLines(lines: string[]): string[] {
  return lines.flatMap((l) => wrap(l, COLS)).slice(-ROWS)
}

/**
 * Draws a two-color OLED (yellow status bar on top, blue below, like a common 128×64 module) on its canvas, any size 2:1.
 * show() text is drawn as big as fits; printed lines small, like a terminal.
 */
export function drawScreen(ctx: CanvasRenderingContext2D, v: ScreenView | null): void {
  const { width: W, height: H } = ctx.canvas
  ctx.fillStyle = '#05070a'
  ctx.fillRect(0, 0, W, H)
  if (!v) return // no power: dark
  const bar = H * 0.22, pad = W * 0.03, font = (px: number) => `${Math.round(px)}px ui-monospace, Menlo, Consolas, monospace`
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffd23f'
  ctx.font = font(bar * 0.7)
  ctx.textAlign = 'left'
  ctx.fillText(v.status[0], pad, bar / 2)
  ctx.textAlign = 'right'
  ctx.fillText(v.status[1], W - pad, bar / 2)
  ctx.fillStyle = '#7fd4ff'
  const body = H - bar, small = body / ROWS
  if (v.error !== null || v.text === null) {
    const lines = v.error !== null ? ['Error:', ...wrap(v.error, COLS)].slice(0, ROWS) : v.lines.length ? lastLines(v.lines) : [v.idle]
    ctx.font = font(small * 0.78)
    ctx.textAlign = 'left'
    lines.forEach((l, i) => ctx.fillText(l, pad, bar + small * (i + 0.5)))
    return
  }
  // Big text: the largest size at which every line fits.
  const lines = v.text.split('\n').slice(0, ROWS)
  const longest = Math.max(1, ...lines.map((l) => l.length))
  const size = Math.min((body * 0.9) / lines.length, (W - 2 * pad) / (longest * 0.62))
  ctx.font = font(size)
  ctx.textAlign = 'center'
  lines.forEach((l, i) => ctx.fillText(l, W / 2, bar + body / 2 + (i - (lines.length - 1) / 2) * size))
}

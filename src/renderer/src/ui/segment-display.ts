/** Which of a digit's 7 segments light up (a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle). */
export const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
  A: 'abcefg', B: 'cdefg', C: 'adef', D: 'bcdeg', E: 'adefg', F: 'aefg', G: 'acdef', H: 'bcefg', I: 'ef', J: 'bcde', L: 'def',
  N: 'ceg', O: 'cdeg', P: 'abefg', R: 'eg', S: 'acdfg', T: 'defg', U: 'bcdef', Y: 'bcdfg', Z: 'abdeg', '-': 'g', '_': 'd', ' ': '',
}

/** What the 4 digits show for this text, and whether the colon is lit ("12:59"): letters it can't draw are blank. */
export function digitsOf(text: string): { digits: string[]; colon: boolean } {
  const colon = text.length === 5 && text[2] === ':'
  const chars = [...(colon ? text.slice(0, 2) + text.slice(3) : text).toUpperCase()].slice(0, 4)
  while (chars.length < 4) chars.push(' ')
  return { digits: chars.map((c) => SEGMENTS[c] ?? ''), colon }
}

/** Draws the display's face: dark glass, each digit's segments red when lit and faint when not (like the real thing). */
export function drawDisplay(ctx: CanvasRenderingContext2D, text: string): void {
  const { width: W, height: H } = ctx.canvas
  ctx.fillStyle = '#16181b'
  ctx.fillRect(0, 0, W, H)
  const { digits, colon } = digitsOf(text)
  const cell = W / 4.4, t = cell * 0.14, h = H * 0.36, w = cell * 0.56
  const seg: Record<string, [number, number, number, number]> = { // x, y, width, height, relative to a digit's top-left
    a: [t, 0, w, t], g: [t, h, w, t], d: [t, 2 * h, w, t],
    f: [0, t * 0.6, t, h - t * 0.2], b: [w + t, t * 0.6, t, h - t * 0.2], e: [0, h + t * 0.6, t, h - t * 0.2], c: [w + t, h + t * 0.6, t, h - t * 0.2],
  }
  digits.forEach((lit, i) => {
    const x0 = cell * 0.3 + i * cell + (i >= 2 ? cell * 0.4 : 0), y0 = (H - 2 * h - t) / 2
    for (const [name, [x, y, sw, sh]] of Object.entries(seg)) {
      ctx.fillStyle = lit.includes(name) ? '#ff3b30' : '#2a2023'
      ctx.fillRect(x0 + x, y0 + y, sw, sh)
    }
  })
  ctx.fillStyle = colon ? '#ff3b30' : '#2a2023'
  for (const y of [H * 0.36, H * 0.6]) ctx.fillRect(W / 2 - t / 2 + cell * 0.05, y, t, t)
}

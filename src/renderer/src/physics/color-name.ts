/**
 * A color's everyday name, from its red, green and blue (0–255 each): the names a Color Sensor program checks for.
 * Very light is white, very dark black, washed-out gray; anything else goes by its hue (where it sits on the color wheel).
 */
export function colorName([r, g, b]: [number, number, number]): string {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255
  const l = (max + min) / 2, s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  if (l > 0.85) return 'white'
  if (l < 0.12) return 'black'
  if (s < 0.2) return 'gray'
  const d = max - min, [R, G, B] = [r / 255, g / 255, b / 255]
  const hue = (60 * (max === R ? (G - B) / d : max === G ? (B - R) / d + 2 : (R - G) / d + 4) + 360) % 360
  return hue < 15 || hue >= 330 ? 'red' : hue < 40 ? 'orange' : hue < 70 ? 'yellow' : hue < 165 ? 'green' : hue < 255 ? 'blue' : 'purple'
}

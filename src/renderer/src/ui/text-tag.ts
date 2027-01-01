import * as THREE from 'three'

/**
 * A floating text tag in the 3D view: the same size on screen however far away, drawn over everything, never in the way
 * of clicks. set() paints new text only when it changed.
 */
export function textTag(width = 320) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height: 64 })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false }))
  sprite.scale.set((0.03 * width) / 64, 0.03, 1)
  sprite.center.set(0.5, -0.4) // just above the point it marks
  sprite.renderOrder = 11
  sprite.raycast = () => {}
  let shown = ''
  return {
    sprite,
    set(text: string, background: string, color = '#fff'): void {
      if (text + background === shown) return
      shown = text + background
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = background
      ctx.beginPath(); ctx.roundRect(4, 6, width - 8, 52, 26); ctx.fill()
      ctx.fillStyle = color
      ctx.font = 'bold 28px system-ui, sans-serif'
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(text, width / 2, 33, width - 20)
      texture.needsUpdate = true
    },
  }
}

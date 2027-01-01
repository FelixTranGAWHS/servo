import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

// Settings that cost performance, in one place so a lighter build can turn them down.
// bloom: lit LEDs glow like neon (an extra blur pass each frame); off, they're just bright.
export const GRAPHICS = { antialias: true, maxPixelRatio: 2, shadows: true, shadowMapSize: 2048, bloom: true }

const HOME = { position: new THREE.Vector3(0.3, 0.24, 0.36), target: new THREE.Vector3(0, 0.02, 0) }
const WHITE = 0xffffff

/** The 3D view: renderer sized to the viewport, soft studio lighting with shadows, and an endless white floor with a grid. */
export function createScene(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: GRAPHICS.antialias, alpha: true }) // see-through sky shows the CSS gradient
  renderer.setPixelRatio(Math.min(devicePixelRatio, GRAPHICS.maxPixelRatio))
  renderer.shadowMap.enabled = GRAPHICS.shadows
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  container.prepend(renderer.domElement)
  // Bloom: anything far brighter than white (only lit LEDs are) bleeds soft light around it. Drawn in HDR so it can be.
  const composer = GRAPHICS.bloom ? new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: GRAPHICS.antialias ? 4 : 0 })) : null

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(WHITE, 1.4, 4.5) // the floor and grid fade out into white, like a photo studio
  // A soft studio "room" reflected in every part: gives plastic a sheen and metal its shine, computed once at start.
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
  scene.environmentIntensity = 0.85

  // The sun casts the shadows. It follows the camera's focus point, so shadows work wherever the robot drives.
  const sun = new THREE.DirectionalLight(WHITE, 1.4)
  const sunOffset = new THREE.Vector3(1.2, 3, 0.8)
  sun.castShadow = GRAPHICS.shadows
  sun.shadow.mapSize.set(GRAPHICS.shadowMapSize, GRAPHICS.shadowMapSize)
  Object.assign(sun.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.5, far: 6 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.0015
  scene.add(sun, sun.target)

  const camera = new THREE.PerspectiveCamera(50, 1, 0.005, 50)
  camera.position.copy(HOME.position)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(HOME.target)
  controls.enableDamping = true // the camera glides to a stop instead of halting
  controls.maxPolarAngle = Math.PI * 0.49 // never look up from under the floor
  controls.minDistance = 0.08
  controls.maxDistance = 4
  controls.update()
  // strength, radius, threshold: only what's 2.5× brighter than white glows, so sunlit white plastic never does.
  for (const pass of [new RenderPass(scene, camera), new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0, 2.5), new OutputPass()]) composer?.addPass(pass)

  // Floor: unlit white (so it reads as a clean slate), plus a see-through layer that only shows shadows.
  // The plain floor mesh is also what the build tool clicks on.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: WHITE }))
  floor.rotation.x = -Math.PI / 2
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.16 }))
  shadowCatcher.rotation.x = -Math.PI / 2
  shadowCatcher.position.y = 0.0002
  shadowCatcher.receiveShadow = true
  shadowCatcher.raycast = () => {} // clicks go through it to the floor
  const studGrid = new THREE.GridHelper(4, 100, 0xe6e9f0, 0xe6e9f0) // 4 m / 100 = one cell per stud
  const majorGrid = new THREE.GridHelper(4, 10, 0xc9cfda, 0xc9cfda) // a darker line every 10 studs
  studGrid.position.y = 0.0004 // just above the floor so it doesn't flicker
  majorGrid.position.y = 0.0005
  scene.add(floor, shadowCatcher, studGrid, majorGrid)
  for (const grid of [studGrid, majorGrid]) (grid.material as THREE.Material).transparent = true // so night can fade the lines

  // Fill the viewport, and follow it when panels open or the window resizes.
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = container
    renderer.setSize(w, h)
    composer?.setPixelRatio(renderer.getPixelRatio())
    composer?.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw() // resizing wipes the canvas: redraw now, or it shows white until the next frame
  }
  const draw = () => (composer ? composer.render() : renderer.render(scene, camera))
  new ResizeObserver(fit).observe(container)
  fit()

  // Night: the sun and the studio light dim, and the floor, fog and sky go dark blue. k: 1 is full day (the usual look), 0 is night.
  const dark = new THREE.Color(0x151b28), white = new THREE.Color(WHITE), shade = new THREE.Color()
  let shown = 1
  function setDaylight(k: number): void {
    if (Math.abs(k - shown) < 0.002) return
    shown = k
    sun.intensity = 1.4 * (0.06 + 0.94 * k)
    scene.environmentIntensity = 0.85 * (0.22 + 0.78 * k)
    shade.copy(dark).lerp(white, k)
    ;(floor.material as THREE.MeshBasicMaterial).color.copy(shade)
    ;(scene.fog as THREE.Fog).color.copy(shade)
    container.style.background = `#${shade.getHexString()}`
    for (const grid of [studGrid, majorGrid]) (grid.material as THREE.Material).opacity = 0.12 + 0.88 * k // faint lines on a dark floor
  }

  const resetView = () => { camera.position.copy(HOME.position); controls.target.copy(HOME.target) }

  // Fly in: the camera starts further out and higher, and glides to where it was (leaving the main menu). A drag stops it.
  let fly: { from: THREE.Vector3; to: THREE.Vector3; start: number } | null = null
  function flyIn(): void {
    const to = camera.position.clone(), out = to.clone().sub(controls.target).multiplyScalar(2.2)
    fly = { from: controls.target.clone().add(out).add(new THREE.Vector3(0, 0.3, 0)), to, start: performance.now() }
  }
  controls.addEventListener('start', () => (fly = null))

  // A small second view in a corner (during a story's Play: the build up close), drawn where the #build-inset box is.
  const insetBox = document.getElementById('build-inset')!
  const insetCamera = new THREE.PerspectiveCamera(35, 1, 0.005, 50)
  let insetOn = false
  /** Shows the inset looking at this sphere (the build), or hides it (null). */
  function inset(sphere: THREE.Sphere | null): void {
    insetBox.hidden = !sphere
    insetOn = !!sphere
    if (!sphere) return
    const d = sphere.radius / Math.sin((insetCamera.fov * Math.PI) / 360) * 1.1
    insetCamera.position.copy(HOME.position).sub(HOME.target).normalize().multiplyScalar(d).add(sphere.center)
    insetCamera.lookAt(sphere.center)
  }
  function drawInset(): void {
    const view = renderer.domElement.getBoundingClientRect(), r = insetBox.getBoundingClientRect()
    insetCamera.aspect = r.width / r.height
    insetCamera.updateProjectionMatrix()
    const x = r.left - view.left, y = view.bottom - r.bottom
    renderer.setScissorTest(true)
    renderer.setScissor(x, y, r.width, r.height)
    renderer.setViewport(x, y, r.width, r.height)
    renderer.render(scene, insetCamera)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, view.width, view.height)
  }

  /** Call once per frame. */
  const render = () => {
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.start) / 1200)
      camera.position.lerpVectors(fly.from, fly.to, 1 - (1 - k) ** 3) // fast, then easing to a stop
      if (k === 1) fly = null
    }
    controls.update()
    sun.target.position.copy(controls.target)
    sun.position.copy(controls.target).add(sunOffset)
    // With the inset on, the view's middle moves left by half its width: what the camera looks at isn't under it.
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight
    if (insetOn) camera.setViewOffset(w, h, (insetBox.offsetWidth + 16) / 2, 0, w, h)
    else if (camera.view?.enabled) camera.clearViewOffset()
    draw()
    if (insetOn) drawInset()
  }
  /**
   * A small JPEG picture of `objects`, seen from the usual front corner: for the previews in Open and Starters. It's drawn
   * into a corner of the 3D view's own canvas and copied out at once, so it never shows (the next frame redraws it all).
   */
  const photoCamera = new THREE.PerspectiveCamera(32, 1, 0.005, 30)
  function photo(objects: THREE.Object3D[], w = 480, h = 330): string {
    const out = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = out.getContext('2d')!
    g.fillStyle = '#f3f5f9'
    g.fillRect(0, 0, w, h)
    const box = new THREE.Box3()
    for (const o of objects) if (o.visible) box.expandByObject(o)
    const size = renderer.getSize(new THREE.Vector2())
    if (box.isEmpty() || size.x < w || size.y < h) return out.toDataURL('image/jpeg', 0.85)
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    photoCamera.aspect = w / h
    photoCamera.updateProjectionMatrix()
    photoCamera.position.copy(HOME.position).normalize().multiplyScalar(sphere.radius / Math.sin((photoCamera.fov * Math.PI) / 360) * 1.05).add(sphere.center)
    photoCamera.lookAt(sphere.center)
    renderer.setViewport(0, 0, w, h)
    renderer.render(scene, photoCamera)
    const r = renderer.getPixelRatio()
    g.drawImage(renderer.domElement, 0, renderer.domElement.height - h * r, w * r, h * r, 0, 0, w, h) // WebGL's corner is bottom left
    renderer.setViewport(0, 0, size.x, size.y)
    draw()
    return out.toDataURL('image/jpeg', 0.85)
  }

  /** Shows or hides the studio floor and its grids (a story with a stand has its own floor, lower down). Clicks still land on it. */
  const studioFloor = (v: boolean) => { for (const o of [floor, shadowCatcher, studGrid, majorGrid]) o.visible = v }
  return { renderer, scene, camera, controls, floor, render, resetView, flyIn, photo, setDaylight, inset, studioFloor }
}

/** Parts cast soft shadows on the floor and on each other. */
export function castShadows(o: THREE.Object3D): void {
  o.traverse((c) => { if (c instanceof THREE.Mesh) { c.castShadow = true; c.receiveShadow = true } })
}

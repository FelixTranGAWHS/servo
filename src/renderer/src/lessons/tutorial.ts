import { B, BASE_PARTS, onPlate, type HoloPart } from '../missions/story.ts'
import type { Lesson, Look } from './lessons.ts'

// The full tutorial: from an empty floor to a robot that drives from blocks, then from Python. One idea a step, each ticked
// by itself when Servo sees it done (or skipped), in four chapters with a line on what each taught. Its progress is kept on
// this computer (see Lesson.remember).

const PLATE = BASE_PARTS[0]
const PI: HoloPart = { type: 'pi', box: [5, 2, 15, 15, 4, 10] }
const BATTERY: HoloPart = { type: 'battery', box: [10, 2, 0, 10, 4, 10] }
const DRIVER: HoloPart = { type: 'driver', box: [20, 2, 15, 10, 4, 10] }
const MOTORS: HoloPart[] = [{ type: 'motor', box: [0, 2, 0, 5, 4, 10] }, { type: 'motor', box: [25, 2, 0, 5, 4, 10] }]
const CASTER: HoloPart = { type: 'caster', box: [10, 2, 30, 5, 2, 5] }
const LED = onPlate('led', 20, 30)
/** The pin the tutorial wires its LED to: a free one (the Motor Driver has 17, 18, 22 and 23). */
export const TUTORIAL_PIN = 27
/** How far it must turn the camera (radians, about 35°), zoom (a share of the distance) and drive (m), and watch the power (s), to count. */
export const TUTORIAL_MIN = { turn: 0.6, zoom: 0.25, drive: 0.2, watch: 5 }

const has = (parts: readonly { type: string }[], t: (type: string) => boolean) => parts.some((p) => t(p.type))

/** The sidebar button for a part (a size pill if it has sizes), lit until the student picks it. */
const pick = (part: string, pill = false) => (look: Look) => (look.ui?.tool === part ? null : pill ? `.size[data-part=${part}]` : `.part-card[data-part=${part}]`)
/** In the code panel: open it, then the Blocks (or Python) tab, then this. */
const inCode = (language: 'blocks' | 'python', then: string | null) => (look: Look) =>
  !look.ui?.codeOpen ? '#toggle-code' : look.code?.language !== language ? `#code-tabs [data-lang=${language}]` : then

export const tutorial: Lesson = {
  title: 'Tutorial: your first robot',
  about: 'From an empty screen to a robot that drives, step by step',
  remember: 'servo.tutorial',
  chapters: [
    { title: 'Look around', from: 0, learned: 'You can turn the camera and zoom.' },
    { title: 'Build', from: 2, learned: 'Parts snap onto the bumps (studs). R turns a part before you place it.' },
    { title: 'Electronics', from: 5, learned: 'The Pi runs your code, the battery powers it, and each part connects to a numbered pin.' },
    { title: 'Code', from: 13, learned: 'Blocks and Python are the same program. Play runs it.' },
  ],
  steps: [
    { title: 'Turn the camera', hint: 'Click and hold on the floor, then move the mouse.' },
    { title: 'Zoom in and out', hint: 'Roll the mouse wheel to zoom in, then zoom back out.' },
    { title: 'Put down a plate', hint: 'Click Plate 6×8 on the left. Then click the blue shape on the floor.', holo: [PLATE], spot: pick('plate6x8', true) },
    { title: 'Turn a brick', hint: 'Click Brick 2×4. Press R to turn it. Then click on the plate.', spot: pick('brick2x4', true) },
    { title: 'Delete the brick', hint: 'Click Delete, then click the brick.', spot: (look) => (look.ui?.tool === 'delete' ? null : '[data-part=delete]') },
    { title: 'Add the Servo Pi', hint: 'This small computer runs your code. Click Servo Pi, then the blue shape.', holo: [PI], spot: pick('pi') },
    { title: 'Add a battery', hint: 'Click Battery Pack, then the blue shape. It connects to the Pi by itself.', holo: [BATTERY], spot: pick('battery') },
    { title: 'Add a Motor Driver', hint: 'A Pi pin is too weak to spin a motor, so the Motor Driver helps. Click Motor Driver, then the blue shape.', holo: [DRIVER], spot: pick('driver') },
    { title: 'Add two motors', hint: 'Click Motor, then the two blue shapes at the front. They connect to the Motor Driver by themselves.', holo: MOTORS, spot: pick('motor') },
    { title: 'Put a wheel on each motor', hint: 'Click Wheel. Then click the outside end of each motor.', spot: pick('wheel') },
    { title: 'Add a caster', hint: 'A robot needs 3 points on the ground, or it tips over. Click Caster, then the blue shape.', holo: [CASTER], spot: pick('caster') },
    { title: 'Add an LED', hint: 'A light that shows the robot is on. Click LED, then the blue shape.', holo: [LED], spot: pick('led') },
    {
      title: `Connect the LED to pin ${TUTORIAL_PIN}`,
      hint: `Right-click the LED and click Properties. Set Pin to GPIO ${TUTORIAL_PIN}. (The motors already use 17, 18, 22 and 23.)`,
      spot: (look) => (look.ui?.propertiesOpen ? '#properties select' : look.ui?.menuOpen ? '#part-menu button|Properties' : '#build-tree .tree-row|LED'),
    },
    { title: 'Make it drive forward', hint: 'Click Code, then Motors. Drag the "run" block into "when program starts". In the block, pick All motors.', spot: inCode('blocks', '.blocklyToolboxCategory|Motors') },
    { title: 'Turn the LED on', hint: 'Click Lights. Drag the "turn LED on" block under the "run" block.', spot: inCode('blocks', '.blocklyToolboxCategory|Lights') },
    { title: 'Press Play', hint: 'Your robot drives! Press Stop to put it back where it started.', spot: (look) => (look.playing ? null : '#play') },
    {
      title: 'Watch the battery',
      hint: `Click Power to see how much power the robot uses. Then press Play and watch for ${TUTORIAL_MIN.watch} seconds.`,
      spot: (look) => (!look.powerShown ? '#toggle-power' : look.playing ? null : '#play'),
    },
    { title: 'See it as Python', hint: 'Click the Python tab. It is the same program, written as code.', spot: inCode('python', null) },
    { title: 'Change the speed', hint: 'In both forward(1) lines, change 1 to 0.5 (1 is full speed). Then press Play.', spot: (look) => (look.playing ? null : '#play') },
  ],
  challenge: 'Make it drive forward 2 s, turn, and come back. Then try the Delivery Bot mission.',
  solution: (part) => {
    const motor = part('motor'), led = part('led')
    return {
      build: `A 6×8 Plate; Servo Pi, Battery Pack and Motor Driver; two Motors with Wheels at the front; a Caster at the back; an LED on GPIO ${TUTORIAL_PIN}.`,
      blocks: motor === null ? null : [B.motor('all', 'forward'), ...(led === null ? [] : [B.led(led, 'on')])],
      parts: [PLATE, PI, BATTERY, DRIVER, ...MOTORS, CASTER, { ...LED, gpio: TUTORIAL_PIN }],
    }
  },
  checker() {
    let start: { turn: number; distance: number } | null = null, turned = false, zoomed = false, watched = 0, spun = false, programmed = false, lit = false, drove = false
    return (look) => {
      const cam = look.camera
      if (cam) {
        start ??= cam
        turned ||= Math.abs(Math.atan2(Math.sin(cam.turn - start.turn), Math.cos(cam.turn - start.turn))) >= TUTORIAL_MIN.turn
        zoomed ||= Math.abs(cam.distance - start.distance) >= start.distance * TUTORIAL_MIN.zoom
      }
      const code = look.code, blocks = code?.blocks ?? [], driving = look.playing && (look.moved ?? 0) >= TUTORIAL_MIN.drive
      if (look.playing && look.powerShown) watched = Math.max(watched, look.playTime ?? 0)
      const bricks = look.parts.filter((p) => p.type.startsWith('brick'))
      spun ||= bricks.some((p) => (p.rot ?? 0) % 2 === 1) && (look.mates ?? 0) > 0 // stays done: the next step deletes the brick
      // These stay done once the program is in Python.
      programmed ||= blocks.includes('servo_motor_run')
      lit ||= blocks.includes('servo_led')
      drove ||= programmed && driving && code?.language === 'blocks'
      return [
        turned,
        zoomed,
        has(look.parts, (t) => t.startsWith('plate')),
        spun,
        spun && bricks.length === 0,
        has(look.parts, (t) => t === 'pi'),
        look.powered,
        has(look.parts, (t) => t === 'driver'),
        (look.driven ?? 0) >= 2,
        (look.wheels ?? 0) >= 2,
        has(look.parts, (t) => t === 'caster'),
        has(look.parts, (t) => t.startsWith('led')),
        look.parts.some((p) => p.type.startsWith('led') && p.gpio === TUTORIAL_PIN),
        programmed,
        lit,
        drove,
        watched >= TUTORIAL_MIN.watch,
        code?.language === 'python',
        driving && code?.language === 'python',
      ]
    }
  },
}

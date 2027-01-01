import { B, BASE_PARTS, onPlate, type HoloPart } from '../missions/story.ts'
import type { Lesson } from './lessons.ts'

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

export const tutorial: Lesson = {
  title: 'Tutorial: your first robot',
  about: 'From an empty screen to a robot that drives, step by step',
  remember: 'servo.tutorial',
  chapters: [
    { title: 'Look around', from: 0, learned: 'Drag to turn the camera, scroll to zoom. WASD moves it, ⌂ brings it home.' },
    { title: 'Build', from: 2, learned: 'Parts snap onto studs (a Fixed mate). R turns the part in your hand; Del deletes; Ctrl+Z undoes.' },
    { title: 'Electronics', from: 5, learned: 'The Pi runs code, the battery powers it, the Motor Driver boosts its pins for motors. Every part wires to a numbered pin.' },
    { title: 'Code', from: 13, learned: 'Blocks and Python are the same program. Play runs it, and the power meter shows what it costs.' },
  ],
  steps: [
    { title: 'Look around', hint: 'Drag the empty floor with the mouse to turn the camera.' },
    { title: 'Zoom', hint: 'Scroll the mouse wheel to move closer, then back out.' },
    { title: 'Put down a Plate', hint: 'Parts ▸ Structure ▸ Plate ▸ 6×8, then click the blue spot.', holo: [PLATE] },
    { title: 'Turn a part', hint: 'Pick Brick ▸ 2×4, press R to turn it, then click the plate. It snaps onto the studs: a Fixed mate.' },
    { title: 'Delete it', hint: 'Pick ✕ Delete (or press Del), then click the brick. Ctrl+Z would bring it back.' },
    { title: 'Add a Servo Pi', hint: 'Electronics ▸ Servo Pi, on the blue spot. It runs your code.', holo: [PI] },
    { title: 'Give it power', hint: 'Electronics ▸ Battery Pack. It plugs into the Pi by itself.', holo: [BATTERY] },
    { title: 'Add a Motor Driver', hint: 'Electronics ▸ Motor Driver. A Pi pin is too weak to run a motor: the driver boosts it.', holo: [DRIVER] },
    { title: 'Add two Motors', hint: 'Motion ▸ Motor, on the two front corners. They wire to the driver by themselves.', holo: MOTORS },
    { title: 'A Wheel on each Motor', hint: 'Motion ▸ Wheel, then click the outer end of each motor.' },
    { title: 'Add a Caster', hint: 'Motion ▸ Caster, at the back: a robot needs 3 points on the ground, or it tips.', holo: [CASTER] },
    { title: 'Add an LED', hint: 'Electronics ▸ LED: a light to show the robot is on.', holo: [LED] },
    { title: `Wire it to GPIO ${TUTORIAL_PIN}`, hint: `Right-click the LED ▸ Properties ▸ Pin ▸ GPIO ${TUTORIAL_PIN}. The motors have 17, 18, 22 and 23: one pin, one job.` },
    { title: 'Drive forward, in blocks', hint: '{ } Code ▸ Motors: drag “run … forward” under “when program starts”, and pick All motors.' },
    { title: 'Light the LED', hint: '{ } Code ▸ Lights: “turn LED … on”, under the motor block.' },
    { title: 'Press ▶ Play', hint: 'Watch it drive! ■ Stop puts it back where it was.' },
    { title: 'Watch the power', hint: `⚡ Power shows the battery's volts, current and time left. Play ${TUTORIAL_MIN.watch} s with it open.` },
    { title: 'See it as Python', hint: '{ } Code ▸ Python: the same program, typed the way a real Pi runs it.' },
    { title: 'Run your Python', hint: 'Change a speed: forward(1) is full power, try forward(0.5). Then ▶ Play.' },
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

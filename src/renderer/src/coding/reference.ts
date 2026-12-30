// The command reference in the code panel (📖 Commands): every command a program can use, with a short example in Python
// and in JavaScript. Plain data, so adding a part's commands is one more entry here. The examples use the same names and
// pin numbers as the Python a real Raspberry Pi runs (gpiozero), so they work there too.
import type { Assembly, Part } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'

export interface Command {
  title: string
  /** What it does, in a sentence or two. */
  about: string
  /** The example, and the import line it needs at the top (Insert adds it if the program doesn't have it yet). */
  py: string; pyImport?: string
  js: string
}
export interface Section { title: string; commands: Command[] }

const GPIO = (name: string) => `from gpiozero import ${name}`
const COLOR_IMPORT = "from servo import ColorSensor  # gpiozero has no color sensor: this one is Servo's"

export const REFERENCE: Section[] = [
  { title: 'Basics', commands: [
    { title: 'Wait', about: 'Pauses the program for some seconds. Motors keep doing what they were told while it waits.',
      py: 'sleep(1.5)', pyImport: 'from time import sleep', js: 'await sleep(1.5)' },
    { title: 'Print', about: 'Shows a message or a value below the code. Handy to see what a sensor reads.',
      py: "print('distance:', sensor.distance)", js: "print('distance:', sensor.distance)" },
    { title: 'Variable', about: 'A name for a value, to use (and change) later.',
      py: 'speed = 0.5\nspeed = speed + 0.1', js: 'let speed = 0.5\nspeed = speed + 0.1' },
    { title: 'If … else', about: 'Does something only when a test is true; else does something different.',
      py: "if sensor.distance < 0.2:\n    print('too close!')\nelse:\n    print('all clear')",
      js: "if (sensor.distance < 0.2) {\n  print('too close!')\n} else {\n  print('all clear')\n}" },
    { title: 'Repeat a number of times', about: 'Runs the lines inside again and again, this many times.',
      py: 'for i in range(3):\n    led.toggle()\n    sleep(0.5)', pyImport: 'from time import sleep',
      js: 'for (let i = 0; i < 3; i++) {\n  led.toggle()\n  await sleep(0.5)\n}' },
    { title: 'Repeat forever', about: 'Runs the lines inside until you press Stop. Put a wait inside, so it doesn\'t race.',
      py: 'while True:\n    print(sensor.distance)\n    sleep(0.2)', pyImport: 'from time import sleep',
      js: 'while (true) {\n  print(sensor.distance)\n  await sleep(0.2)\n}' },
    { title: 'Repeat while', about: 'Runs the lines inside as long as a test stays true.',
      py: 'while sensor.distance > 0.3:\n    sleep(0.05)', pyImport: 'from time import sleep',
      js: 'while (sensor.distance > 0.3) {\n  await sleep(0.05)\n}' },
    { title: 'And, or, not', about: 'Joins tests: and (both true), or (either true), not (the opposite).',
      py: 'if button.is_pressed and not motion.motion_detected:\n    print(\'pressed, nobody there\')',
      js: "if (button.is_pressed && !motion.motion_detected) {\n  print('pressed, nobody there')\n}" },
    { title: 'Your own command (function)', about: 'Gives a name to some lines, so you can run them with one word.',
      py: 'def blink():\n    led.on()\n    sleep(0.2)\n    led.off()\n\nblink()', pyImport: 'from time import sleep',
      js: 'async function blink() {\n  led.on()\n  await sleep(0.2)\n  led.off()\n}\n\nawait blink()' },
  ] },
  { title: 'Motors', commands: [
    { title: 'Motor', about: 'A Gear Motor on a Motor Driver. Speed goes from 0 (stopped) to 1 (full). Its pins are in its Properties.',
      py: 'motor = Motor(forward=17, backward=18)\nmotor.forward(0.5)\nmotor.backward(1)\nmotor.stop()', pyImport: GPIO('Motor'),
      js: 'const motor = new Motor({ forward: 17, backward: 18 })\nmotor.forward(0.5)\nmotor.backward(1)\nmotor.stop()' },
    { title: 'Servo Motor', about: 'Turns its horn to an angle and holds it. min_angle=0, max_angle=180 makes the angles 0° to 180° (90° is the middle). min(), mid() and max() go to the ends and the middle; detach() lets it go limp.',
      py: 'servo = AngularServo(8, min_angle=0, max_angle=180)\nservo.angle = 45\nservo.mid()', pyImport: GPIO('AngularServo'),
      js: 'const servo = new AngularServo(8, { min_angle: 0, max_angle: 180 })\nservo.angle = 45\nservo.mid()' },
    { title: 'Claw', about: 'A gripper with its own little servo. close() grabs what is between its jaws; open() lets it go.',
      py: 'claw = Claw(9)\nclaw.close()\nclaw.open()', pyImport: 'from servo import Claw',
      js: 'const claw = new Claw(9)\nclaw.close()\nclaw.open()' },
    { title: 'Continuous Servo', about: 'Spins and keeps spinning. value is its speed: 1 full forward, -1 full backward, 0 stops.',
      py: 'wheel = Servo(10)\nwheel.value = 0.5\nwheel.value = 0', pyImport: GPIO('Servo'),
      js: 'const wheel = new Servo(10)\nwheel.value = 0.5\nwheel.value = 0' },
    { title: 'Stepper Motor', about: 'Turns an exact number of steps and holds there: 200 steps is one turn. step() waits until it gets there.',
      py: 'stepper = Stepper(11)\nstepper.step(50)   # a quarter turn\nstepper.step(-50)  # and back', pyImport: 'from servo import Stepper',
      js: 'const stepper = new Stepper(11)\nawait stepper.step(50)\nawait stepper.step(-50)' },
    { title: 'Wheel Encoder', about: 'Put it against a Gear Motor: it counts the motor’s turns, 20 steps a turn (up, whichever way). Steps × the wheel’s distance a turn ÷ 20 = how far you’ve gone.',
      py: 'counter = WheelEncoder(16)\nwhile counter.steps < 100:\n    sleep(0.01)', pyImport: 'from servo import WheelEncoder',
      js: 'const counter = new WheelEncoder(16)\nwhile (counter.steps < 100) await sleep(0.01)' },
    { title: 'Linear Actuator', about: 'Pushes its top straight out, slowly (about 2 cm a second) and strongly, and holds it there.',
      py: 'door = LinearActuator(12)\ndoor.extend()\ndoor.position = 0.5  # halfway\ndoor.retract()', pyImport: 'from servo import LinearActuator',
      js: 'const door = new LinearActuator(12)\ndoor.extend()\ndoor.retract()' },
    { title: 'Solenoid', about: 'A quick, short push while it is on; its spring pulls it back when it is off. Don\'t leave it on: coils get hot.',
      py: 'kicker = Solenoid(13)\nkicker.on()\nsleep(0.2)\nkicker.off()', pyImport: 'from servo import Solenoid',
      js: 'const kicker = new Solenoid(13)\nkicker.on()\nawait sleep(0.2)\nkicker.off()' },
    { title: 'Relay (Fan, Water Pump)', about: 'A GPIO pin can’t power a fan or pump, so a Relay switches battery power to it. on() runs it; off() stops it.',
      py: 'fan = OutputDevice(17)\nfan.on()\nsleep(5)\nfan.off()', pyImport: GPIO('OutputDevice'),
      js: 'const fan = new OutputDevice(17)\nfan.on()\nawait sleep(5)\nfan.off()' },
  ] },
  { title: 'Lights and sound', commands: [
    { title: 'LED', about: 'Lights up, turns off, or flips. led.is_lit says whether it\'s on.',
      py: 'led = LED(4)\nled.on()\nled.off()\nled.toggle()', pyImport: GPIO('LED'),
      js: 'const led = new LED(4)\nled.on()\nled.off()\nled.toggle()' },
    { title: 'RGB LED', about: 'color = (red, green, blue), each 0 to 1: (1, 0, 1) is purple, (1, 1, 1) white. on() and off() too.',
      py: 'rgb = RGBLED(red=9, green=10, blue=11)\nrgb.color = (1, 0, 1)\nrgb.off()', pyImport: GPIO('RGBLED'),
      js: 'const rgb = new RGBLED(9, 10, 11)\nrgb.color = [1, 0, 1]\nrgb.off()' },
    { title: 'OLED Screen', about: 'Shows what print() prints. show() writes big text instead (\\n starts a new line). clear() blanks it.',
      py: "screen = OLED()\nprint('Hello')\nscreen.show('Hi!')\nscreen.show(f'{sensor.distance:.2f} m')\nscreen.clear()", pyImport: 'from oled import OLED',
      js: "const screen = new OLED()\nprint('Hello')\nscreen.show('Hi!')\nscreen.show(`${sensor.distance.toFixed(2)} m`)\nscreen.clear()" },
    { title: 'Buzzer', about: 'Sounds while on. beep(on_time, off_time, n) beeps by itself, n times (or until on() or off()).',
      py: 'buzzer = Buzzer(14)\nbuzzer.on()\nbuzzer.off()\nbuzzer.beep(0.2, 0.2, 3)', pyImport: GPIO('Buzzer'),
      js: 'const buzzer = new Buzzer(14)\nbuzzer.on()\nbuzzer.off()\nbuzzer.beep(0.2, 0.2, 3)' },
  ] },
  { title: 'Sensors', commands: [
    { title: 'Push Button', about: 'is_pressed is True while it\'s held down (click it, or hold B, during Play). wait_for_press() waits until it is.',
      py: "button = Button(15)\nbutton.wait_for_press()\nif button.is_pressed:\n    print('pressed')", pyImport: GPIO('Button'),
      js: "const button = new Button(15)\nawait button.wait_for_press()\nif (button.is_pressed) print('pressed')" },
    { title: 'Limit Switch', about: 'A Button in code: is_pressed is True while something pushes its lever (a wall, a door, an arm at the end of its swing).',
      py: "stop = Button(5)\nstop.wait_for_press()\nprint('hit something')", pyImport: GPIO('Button'),
      js: "const stop = new Button(5)\nawait stop.wait_for_press()\nprint('hit something')" },
    { title: 'Knob (through the MCP3008 chip)', about: 'A Pi has no analog pins, so a Knob goes through the MCP3008 chip. value is 0 to 1: drag the knob up or down during Play.',
      py: "knob = MCP3008(channel=0)\nprint(knob.value)", pyImport: GPIO('MCP3008'),
      js: "const knob = new MCP3008({ channel: 0 })\nprint(knob.value)" },
    { title: 'Joystick (two channels)', about: 'Its left–right is on one channel and up–down on the next. Each reads 0 to 1, 0.5 in the middle. Drag it during Play.',
      py: "x = MCP3008(channel=1)\ny = MCP3008(channel=2)\nif x.value > 0.7:\n    print('right')", pyImport: GPIO('MCP3008'),
      js: "const x = new MCP3008({ channel: 1 })\nconst y = new MCP3008({ channel: 2 })\nif (x.value > 0.7) print('right')" },
    { title: 'Temperature Sensor', about: 'temperature is how warm the air is, in °C (a room is about 21). Set the room’s in ☀ Light, or a story sets it.',
      py: 'sensor = TemperatureSensor(4)\nif sensor.temperature > 28:\n    print("Too hot!")', pyImport: 'from servo import TemperatureSensor',
      js: 'const sensor = new TemperatureSensor(4)\nif (sensor.temperature > 28) print("Too hot!")' },
    { title: 'Clock', about: 'clock.hour is the time of day in hours: 7 is 7:00, 17.5 is 5:30 pm. Set it (or run it fast) in ☀ Light; a story runs its own.',
      py: 'from time import sleep\nwhile clock.hour < 7:\n    sleep(0.2)\nprint("Breakfast!")', pyImport: 'from servo import clock',
      js: 'while (clock.hour < 7) await sleep(0.2)\nprint("Breakfast!")' },
    { title: 'Moisture Sensor (through the MCP3008 chip)', about: 'value is how wet the soil is: 0 dry, 1 soaked. Like a Knob, it goes through the MCP3008 chip.',
      py: 'soil = MCP3008(channel=0)\nif soil.value < 0.3:\n    print("Water me!")', pyImport: GPIO('MCP3008'),
      js: 'const soil = new MCP3008({ channel: 0 })\nif (soil.value < 0.3) print("Water me!")' },
    { title: 'Motion Sensor', about: 'motion_detected is True while it sees a person or animal move (and for 1.5 s after). wait_for_motion() waits until it does.',
      py: "motion = MotionSensor(7)\nmotion.wait_for_motion()\nprint('someone is there')", pyImport: GPIO('MotionSensor'),
      js: "const motion = new MotionSensor(7)\nawait motion.wait_for_motion()\nprint('someone is there')" },
    { title: 'Light Sensor', about: 'value is how bright it is, from 0 (dark) to 1 (bright). light_detected is True above its threshold (0.1 unless you give one). wait_for_dark() waits until it gets dark.',
      py: "light = LightSensor(18)\nprint(light.value)\nlight.wait_for_dark()\nprint('night time')", pyImport: GPIO('LightSensor'),
      js: "const light = new LightSensor(18)\nprint(light.value)\nawait light.wait_for_dark()\nprint('night time')" },
    { title: 'Line Sensor', about: 'line_detected is True while it\'s over a dark line. Mount it low: 5 cm or closer to the floor.',
      py: "line = LineSensor(17)\nif line.line_detected:\n    print('on the line')\nline.wait_for_no_line()", pyImport: GPIO('LineSensor'),
      js: "const line = new LineSensor(17)\nif (line.line_detected) print('on the line')\nawait line.wait_for_no_line()" },
    { title: 'Light Sensor: your own switch point', about: 'threshold sets how bright counts as light. Or compare value with a number yourself.',
      py: "light = LightSensor(18, threshold=0.3)\nif light.value < 0.3:\n    print('getting dark')", pyImport: GPIO('LightSensor'),
      js: "const light = new LightSensor(18, { threshold: 0.3 })\nif (light.value < 0.3) print('getting dark')" },
    { title: 'Distance Sensor', about: 'distance is how far away the thing in front is, in meters (0.25 is 25 cm). It reads 1 when nothing is within 1 m.',
      py: 'sensor = DistanceSensor(echo=9, trigger=8)\nprint(sensor.distance)', pyImport: GPIO('DistanceSensor'),
      js: 'const sensor = new DistanceSensor({ echo: 9, trigger: 8 })\nprint(sensor.distance)' },
    { title: 'Color Sensor', about: "color is the name of the color below it: 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'gray' or 'black'. rgb is its red, green and blue, 0–255 each.",
      py: "color = ColorSensor()\nif color.color == 'red':\n    print('stop!')", pyImport: COLOR_IMPORT,
      js: "const color = new ColorSensor()\nif (color.color === 'red') print('stop!')" },
  ] },
]

/** One line per part in the build that code can use, with its real pins: what to write to use that part. */
export function buildLines(assembly: Assembly, python: boolean): { part: string; code: string; pyImport?: string }[] {
  const name = (p: Part) => `${CATALOG[p.type].name} #${p.id}`
  const out: { part: string; code: string; pyImport?: string }[] = []
  for (const p of assembly.parts) {
    const v = (base: string) => `${base}_${p.id}`
    const make = (cls: string, args: string, jsArgs = args) =>
      out.push({ part: name(p), code: python ? `${v(varName(p))} = ${cls}(${args})` : `const ${v(varName(p))} = new ${cls}(${jsArgs})`, pyImport: cls === 'TemperatureSensor' || cls === 'Claw' || cls === 'Stepper' || cls === 'LinearActuator' || cls === 'Solenoid' || cls === 'WheelEncoder' ? `from servo import ${cls}` : GPIO(cls) })
    if (p.type === 'motor') {
      const pins = assembly.codePins(p)
      if (pins) make('Motor', `forward=${pins.forward}, backward=${pins.backward}`, `{ forward: ${pins.forward}, backward: ${pins.backward} }`)
    } else if (p.gpio !== undefined) {
      if (p.type === 'servo') make('AngularServo', `${p.gpio}, min_angle=0, max_angle=180`, `${p.gpio}, { min_angle: 0, max_angle: 180 }`)
      else make(onePinClass(p.type), String(p.gpio))
    } else if (p.channel !== undefined && (p.type === 'knob' || p.type === 'moisture')) {
      make('MCP3008', `channel=${p.channel}`, `{ channel: ${p.channel} }`)
    } else if (p.type === 'distance' && p.echo !== undefined) {
      make('DistanceSensor', `echo=${p.echo}, trigger=${p.trigger}`, `{ echo: ${p.echo}, trigger: ${p.trigger} }`)
    } else if (p.type === 'color') {
      out.push({ part: name(p), code: python ? 'color_sensor = ColorSensor()' : 'const color_sensor = new ColorSensor()', pyImport: COLOR_IMPORT })
    }
  }
  return out
}

/** The variable names blocks use for each part, so code from blocks and from here match. */
const varName = (p: Part) => (p.type === 'motion' ? 'motion_sensor' : p.type === 'lightSensor' ? 'light_sensor' : p.type === 'line' ? 'line_sensor' : p.type === 'limit' ? 'limit_switch' : p.type === 'temp' ? 'temperature_sensor' : p.type === 'moisture' ? 'moisture_sensor' : p.type === 'servo' ? 'servo_motor' : p.type === 'servo360' ? 'spin_servo' : p.type === 'distance' ? 'distance_sensor' : p.type.startsWith('led') ? 'led' : p.type)

/** The gpiozero class for a part on one pin (not a Servo Motor: AngularServo takes its angles too). */
export const onePinClass = (type: Part['type']) =>
  type === 'button' || type === 'limit' ? 'Button' : type === 'buzzer' ? 'Buzzer' : type === 'motion' ? 'MotionSensor' : type === 'lightSensor' ? 'LightSensor' : type === 'line' ? 'LineSensor' : type === 'relay' ? 'OutputDevice' : type === 'temp' ? 'TemperatureSensor' : type === 'claw' ? 'Claw' : type === 'servo360' ? 'Servo' : type === 'stepper' ? 'Stepper' : type === 'actuator' ? 'LinearActuator' : type === 'solenoid' ? 'Solenoid' : type === 'encoder' ? 'WheelEncoder' : 'LED'

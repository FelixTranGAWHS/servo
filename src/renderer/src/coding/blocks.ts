import * as Blockly from 'blockly'
import { javascriptGenerator, Order as JsOrder } from 'blockly/javascript'
import { pythonGenerator, Order as PyOrder } from 'blockly/python'
import type { Part } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'

/**
 * Servo's own blocks. Each one generates JavaScript (what actually runs) and Python (shown to students,
 * in the same gpiozero style a real Raspberry Pi uses).
 */
export function defineServoBlocks(motors: () => Part[], leds: () => Part[], sensors: () => Part[], colorSensors: () => Part[], buttons: () => Part[], buzzers: () => Part[], motions: () => Part[], servos: () => Part[], lights: () => Part[], lineSensors: () => Part[] = () => [], rgbs: () => Part[] = () => [], dials: () => Part[] = () => [], relays: () => Part[] = () => [], temps: () => Part[] = () => [], claws: () => Part[] = () => [], spinners: () => Part[] = () => []): void {
  /** A dropdown of the build's parts of one kind ("Push Button #4 (pin 5)"), or a hint to add one. */
  const onePinOptions = (list: () => Part[], none: string) => (): [string, string][] => {
    const parts = list()
    return parts.length ? parts.map((p): [string, string] => [`${CATALOG[p.type].name} #${p.id} (pin ${p.gpio})`, String(p.id)]) : [[none, 'none']]
  }
  const buttonOptions = onePinOptions(buttons, '(add a Push Button first)')
  const buzzerOptions = onePinOptions(buzzers, '(add a Buzzer first)')
  const motionOptions = onePinOptions(motions, '(add a Motion Sensor first)')
  const servoOptions = onePinOptions(servos, '(add a Servo Motor first)')
  const lightOptions = onePinOptions(lights, '(add a Light Sensor first)')
  const lineOptions = onePinOptions(lineSensors, '(add a Line Sensor first)')
  const relayOptions = onePinOptions(relays, '(add a Relay first)')
  const tempOptions = onePinOptions(temps, '(add a Temperature Sensor first)')
  const clawOptions = onePinOptions(claws, '(add a Claw first)')
  const spinOptions = onePinOptions(() => spinners().filter((p) => p.type === 'servo360'), '(add a Continuous Servo first)')
  const stepperOptions = onePinOptions(() => spinners().filter((p) => p.type === 'stepper'), '(add a Stepper Motor first)')
  const encoderOptions = onePinOptions(() => spinners().filter((p) => p.type === 'encoder'), '(add a Wheel Encoder first)')
  const sliderOptions = onePinOptions(() => spinners().filter((p) => p.type === 'actuator' || p.type === 'solenoid'), '(add a Linear Actuator or Solenoid first)')
  const rgbOptions = (): [string, string][] => rgbs().length ? rgbs().map((p): [string, string] => [`RGB LED #${p.id}`, String(p.id)]) : [['(add an RGB LED first)', 'none']]
  /** Each Knob, and each Joystick's x and y: its id, and ':y' for a joystick's y. */
  const dialOptions = (): [string, string][] => {
    const out = dials().filter((p) => p.channel !== undefined).flatMap((p): [string, string][] => p.type === 'joystick'
      ? [[`Joystick #${p.id} left–right`, `${p.id}`], [`Joystick #${p.id} up–down`, `${p.id}:y`]]
      : [[`${CATALOG[p.type].name} #${p.id}`, `${p.id}`]])
    return out.length ? out : [['(add a Knob, Joystick or Moisture Sensor first)', 'none']]
  }
  /** The colors the RGB LED block offers: how much red, green and blue each one mixes. */
  const RGB_COLORS: [string, string][] = [['red', '1, 0, 0'], ['green', '0, 1, 0'], ['blue', '0, 0, 1'], ['yellow', '1, 1, 0'], ['purple', '1, 0, 1'], ['cyan', '0, 1, 1'], ['white', '1, 1, 1'], ['off', '0, 0, 0']]
  const lineOrNot = (): [string, string][] => [['sees the line', 'line'], ['sees no line', 'no_line']]
  const lightOrDark = (): [string, string][] => [['sees light', 'light'], ['sees dark', 'dark']]
  const sensorOptions = (): [string, string][] => {
    const list = sensors()
    return list.length ? list.map((s): [string, string] => [`${CATALOG.distance.name} #${s.id}`, String(s.id)]) : [['(add a Distance Sensor first)', 'none']]
  }
  const ledOptions = (): [string, string][] => {
    const list = leds()
    return list.length ? list.map((l): [string, string] => [`${CATALOG[l.type].name} #${l.id} (pin ${l.gpio})`, String(l.id)]) : [['(add an LED first)', 'none']]
  }
  const motorOptions = (): [string, string][] => {
    const list = motors()
    return list.length
      ? [...list.map((m): [string, string] => [`${CATALOG.motor.name} #${m.id} (pins ${m.pins!.forward}/${m.pins!.backward})`, String(m.id)]), ['All motors', 'all']]
      : [['(add a motor first)', 'none']]
  }

  Blockly.common.defineBlocks({
    // Like Scratch's green flag: a program is the blocks under this hat. Loose blocks don't run (they turn gray).
    servo_on_start: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('when program starts')
        this.appendStatementInput('DO')
        this.hat = 'cap' // the rounded "hat" top that says: programs start here
        this.setColour(20)
        this.setTooltip('Press Run and the blocks inside run from top to bottom.')
      },
    },
    servo_motor_run: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField('run')
          .appendField(new Blockly.FieldDropdown(motorOptions), 'MOTOR')
          .appendField(new Blockly.FieldDropdown([['forward', 'forward'], ['backward', 'backward']]), 'DIR')
          .appendField('at')
          .appendField(new Blockly.FieldNumber(50, 0, 100, 1), 'SPEED')
          .appendField('% power')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Spin a motor. More power is faster, but uses up the battery quicker.')
      },
    },
    servo_motor_stop: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('stop').appendField(new Blockly.FieldDropdown(motorOptions), 'MOTOR')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Stop a motor.')
      },
    },
    servo_servo_angle: {
      init(this: Blockly.Block) {
        this.appendValueInput('ANGLE').setCheck('Number').appendField('turn').appendField(new Blockly.FieldDropdown(servoOptions), 'SERVO').appendField('to')
        this.appendDummyInput().appendField('°')
        this.setInputsInline(true)
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Turn the Servo Motor\'s horn to an angle from 0° to 180°, and hold it there. 90° is the middle (how you built it).')
      },
    },
    servo_spin: {
      init(this: Blockly.Block) {
        this.appendValueInput('SPEED').setCheck('Number').appendField('spin').appendField(new Blockly.FieldDropdown(spinOptions), 'SERVO').appendField('at')
        this.appendDummyInput().appendField('% speed')
        this.setInputsInline(true)
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Spin the Continuous Servo: 100 is full speed forward, -100 full backward, 0 stops it.')
      },
    },
    servo_step: {
      init(this: Blockly.Block) {
        this.appendValueInput('STEPS').setCheck('Number').appendField('step').appendField(new Blockly.FieldDropdown(stepperOptions), 'STEPPER')
        this.appendDummyInput().appendField('steps')
        this.setInputsInline(true)
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Turn the Stepper Motor an exact number of steps (200 is one whole turn, negative turns it back), and wait until it gets there.')
      },
    },
    servo_slide: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField(new Blockly.FieldDropdown([['push out', 'out'], ['pull in', 'in']]), 'STATE')
          .appendField(new Blockly.FieldDropdown(sliderOptions), 'PART')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Push a Linear Actuator\'s or Solenoid\'s top out, or pull it back in. An actuator takes about a second; a solenoid is instant.')
      },
    },
    servo_claw: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField(new Blockly.FieldDropdown([['close', 'close'], ['open', 'open']]), 'STATE')
          .appendField(new Blockly.FieldDropdown(clawOptions), 'CLAW')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Close the Claw to grab what is between its jaws, or open it to let go.')
      },
    },
    servo_screen: {
      init(this: Blockly.Block) {
        this.appendValueInput('TEXT').appendField('show')
        this.appendDummyInput().appendField('on the OLED Screen')
        this.setInputsInline(true)
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(65)
        this.setTooltip('Show words or a number on the OLED Screen, as big as fits. Printing shows on it too.')
      },
    },
    servo_relay: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField('switch')
          .appendField(new Blockly.FieldDropdown(relayOptions), 'RELAY')
          .appendField(new Blockly.FieldDropdown([['on', 'on'], ['off', 'off']]), 'STATE')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(45)
        this.setTooltip('Switch a Relay on or off: it turns its Fan or Water Pump on or off, from the battery.')
      },
    },
    servo_temperature: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('temperature of').appendField(new Blockly.FieldDropdown(tempOptions), 'SENSOR').appendField('°C')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('How warm the air is at the Temperature Sensor, in °C. A room is about 21.')
      },
    },
    servo_encoder: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('steps of').appendField(new Blockly.FieldDropdown(encoderOptions), 'ENCODER')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('How many steps the Wheel Encoder has counted: 20 for each turn of its motor.')
      },
    },
    servo_encoder_reset: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('reset').appendField(new Blockly.FieldDropdown(encoderOptions), 'ENCODER')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(290)
        this.setTooltip('Start the Wheel Encoder\'s count again from 0.')
      },
    },
    servo_hour: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('hour of the day')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('The time on the clock, in hours: 7 is 7:00 in the morning, 17.5 is 5:30 in the afternoon. Set it in ☀ Light (a story runs its own).')
      },
    },
    servo_led: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField('turn')
          .appendField(new Blockly.FieldDropdown(ledOptions), 'LED')
          .appendField(new Blockly.FieldDropdown([['on', 'on'], ['off', 'off'], ['the other way', 'toggle']]), 'STATE')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(65)
        this.setTooltip('Light an LED up, turn it off, or flip it (on if it was off).')
      },
    },
    servo_rgb: {
      init(this: Blockly.Block) {
        this.appendDummyInput()
          .appendField('set').appendField(new Blockly.FieldDropdown(rgbOptions), 'LED')
          .appendField('to').appendField(new Blockly.FieldDropdown(RGB_COLORS), 'COLOR')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(65)
        this.setTooltip('Light an RGB LED in a color: it mixes red, green and blue.')
      },
    },
    servo_button: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(new Blockly.FieldDropdown(buttonOptions), 'BUTTON').appendField('is pressed')
        this.setOutput(true, 'Boolean')
        this.setColour(290)
        this.setTooltip('True while the Push Button is held down (click it, or hold B, while Play is on). Use it in an "if" or "repeat until".')
      },
    },
    servo_button_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait until').appendField(new Blockly.FieldDropdown(buttonOptions), 'BUTTON')
          .appendField('is').appendField(new Blockly.FieldDropdown([['pressed', 'press'], ['let go', 'release']]), 'WHEN')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(290)
        this.setTooltip('Wait here until the Push Button is pressed (or let go), then go on to the next block.')
      },
    },
    servo_motion: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(new Blockly.FieldDropdown(motionOptions), 'SENSOR').appendField('sees movement')
        this.setOutput(true, 'Boolean')
        this.setColour(290)
        this.setTooltip('True while the Motion Sensor sees a person or animal move (and for 1.5 s after). Use it in an "if" or "repeat until".')
      },
    },
    servo_motion_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait until').appendField(new Blockly.FieldDropdown(motionOptions), 'SENSOR')
          .appendField(new Blockly.FieldDropdown([['sees movement', 'motion'], ['sees no movement', 'no_motion']]), 'WHEN')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(290)
        this.setTooltip('Wait here until the Motion Sensor sees movement (or until everything is still), then go on to the next block.')
      },
    },
    servo_line_is: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(new Blockly.FieldDropdown(lineOptions), 'SENSOR').appendField(new Blockly.FieldDropdown(lineOrNot), 'WHEN')
        this.setOutput(true, 'Boolean')
        this.setColour(290)
        this.setTooltip('True while the Line Sensor is over a dark line (or off it). Use it in an "if" to steer.')
      },
    },
    servo_line_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait until').appendField(new Blockly.FieldDropdown(lineOptions), 'SENSOR').appendField(new Blockly.FieldDropdown(lineOrNot), 'WHEN')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(290)
        this.setTooltip('Wait here until the Line Sensor sees the line (or no line), then go on.')
      },
    },
    servo_light_is: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(new Blockly.FieldDropdown(lightOptions), 'SENSOR').appendField(new Blockly.FieldDropdown(lightOrDark), 'WHEN')
        this.setOutput(true, 'Boolean')
        this.setColour(290)
        this.setTooltip('True while the Light Sensor sees light (or dark). It counts as light above 0.1 on its 0 to 1 scale. Use it in an "if" or "repeat until".')
      },
    },
    servo_light_value: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('light level of').appendField(new Blockly.FieldDropdown(lightOptions), 'SENSOR')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('How bright it is at the Light Sensor: 0 is dark, 1 is bright. Compare it with a number to pick your own switch point.')
      },
    },
    servo_dial: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('value of').appendField(new Blockly.FieldDropdown(dialOptions), 'DIAL')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('Where a Knob is turned, a Joystick is pushed (0.5 in the middle), or how wet a Moisture Sensor’s soil is: 0 to 1. Read through the MCP3008 chip.')
      },
    },
    servo_light_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait until').appendField(new Blockly.FieldDropdown(lightOptions), 'SENSOR').appendField(new Blockly.FieldDropdown(lightOrDark), 'WHEN')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(290)
        this.setTooltip('Wait here until the Light Sensor sees light (or dark), then go on to the next block.')
      },
    },
    servo_buzzer: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('turn').appendField(new Blockly.FieldDropdown(buzzerOptions), 'BUZZER')
          .appendField(new Blockly.FieldDropdown([['on', 'on'], ['off', 'off'], ['beeping', 'beep']]), 'STATE')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(345)
        this.setTooltip('Sound the Buzzer, stop it, or make it beep on and off by itself (once a second) until you turn it on or off.')
      },
    },
    servo_distance: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('distance from').appendField(new Blockly.FieldDropdown(sensorOptions), 'SENSOR').appendField('in cm')
        this.setOutput(true, 'Number')
        this.setColour(290)
        this.setTooltip('How far away the thing in front of the sensor is, in centimeters (0 to 100: it reads 100 when nothing is that close).')
      },
    },
    servo_color_is: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('Color Sensor sees').appendField(new Blockly.FieldDropdown(COLORS.map((c) => [c, c])), 'COLOR')
        this.setOutput(true, 'Boolean')
        this.setColour(290)
        this.setTooltip('True when the Color Sensor sees this color below it: use it in an "if" or "repeat until".')
      },
    },
    servo_color: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('color Color Sensor sees')
        this.setOutput(true, 'String')
        this.setColour(290)
        this.setTooltip('The name of the color below the Color Sensor, like "red" or "white". Print it to see what your sensor sees.')
      },
    },
    servo_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait').appendField(new Blockly.FieldNumber(1, 0), 'SECONDS').appendField('seconds')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(120)
        this.setTooltip('Wait, then go on to the next block. Motors keep running while you wait.')
      },
    },
    servo_forever: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('repeat forever')
        this.appendStatementInput('DO')
        this.setPreviousStatement(true)
        this.setColour(120)
        this.setTooltip('Run the blocks inside again and again, until you press Stop.')
      },
    },
  })

  // Lines placed once at the top of the program (imports, motor setup). Blockly keeps this list internal, so reach it via a cast.
  const defs = (gen: object) => (gen as unknown as { definitions_: Record<string, string> }).definitions_

  /** Variable names of the motors a block's dropdown picks (one, or every motor for "All motors"), each declared once at the top. */
  const motorVars = (block: Blockly.Block, gen: typeof javascriptGenerator | typeof pythonGenerator): string[] =>
    motorIdsOf(block.getFieldValue('MOTOR'), motors).flatMap((id) => motorVar(id, gen) ?? [])
  /** Variable name for a motor, declared once at the top of the program. */
  const motorVar = (id: string, gen: typeof javascriptGenerator | typeof pythonGenerator): string | null => {
    const motor = motors().find((m) => String(m.id) === id)
    if (!motor?.pins) return null
    const name = `motor_${motor.id}`
    const { forward, backward } = motor.pins
    defs(gen)[name] = gen === javascriptGenerator
      ? `const ${name} = new Motor({ forward: ${forward}, backward: ${backward} })`
      : `${name} = Motor(forward=${forward}, backward=${backward})`
    if (gen === pythonGenerator) defs(gen)['import_gpiozero'] = 'from gpiozero import Motor'
    return name
  }
  const missing = (gen: unknown) => (gen === javascriptGenerator ? '// (motor not found: pick one in the block)\n' : '# (motor not found: pick one in the block)\n')

  for (const gen of [javascriptGenerator, pythonGenerator] as const) {
    const js = gen === javascriptGenerator
    gen.forBlock.servo_motor_run = (block: Blockly.Block) => {
      const names = motorVars(block, gen)
      if (!names.length) return missing(gen)
      const speed = Number(block.getFieldValue('SPEED')) / 100
      return names.map((name) => `${name}.${block.getFieldValue('DIR')}(${speed})${js ? ';' : ''}\n`).join('')
    }
    gen.forBlock.servo_motor_stop = (block: Blockly.Block) => {
      const names = motorVars(block, gen)
      return names.length ? names.map((name) => `${name}.stop()${js ? ';' : ''}\n`).join('') : missing(gen)
    }
    gen.forBlock.servo_led = (block: Blockly.Block) => {
      const led = leds().find((l) => String(l.id) === block.getFieldValue('LED'))
      if (led?.gpio === undefined) return js ? '// (LED not found: pick one in the block)\n' : '# (LED not found: pick one in the block)\n'
      const name = `led_${led.id}`
      defs(gen)[name] = js ? `const ${name} = new LED(${led.gpio})` : `${name} = LED(${led.gpio})`
      if (!js) defs(gen)['import_gpiozero_led'] = 'from gpiozero import LED'
      return `${name}.${block.getFieldValue('STATE')}()${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_screen = (block: Blockly.Block) => {
      const name = 'screen'
      defs(gen)[name] = js ? `const ${name} = new OLED()` : `${name} = OLED()`
      if (!js) defs(gen)['import_oled'] = 'from oled import OLED'
      const text = gen.valueToCode(block, 'TEXT', js ? JsOrder.NONE : PyOrder.NONE) || (js ? "''" : "''")
      return `${name}.show(${text})${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_rgb = (block: Blockly.Block) => {
      const led = rgbs().find((l) => String(l.id) === block.getFieldValue('LED'))
      if (led?.red === undefined) return js ? '// (RGB LED not found: pick one in the block)\n' : '# (RGB LED not found: pick one in the block)\n'
      const name = `rgb_led_${led.id}`
      defs(gen)[name] = js ? `const ${name} = new RGBLED(${led.red}, ${led.green}, ${led.blue})` : `${name} = RGBLED(red=${led.red}, green=${led.green}, blue=${led.blue})`
      if (!js) defs(gen)['import_gpiozero_RGBLED'] = 'from gpiozero import RGBLED'
      const c = block.getFieldValue('COLOR')
      return js ? `${name}.color = [${c}];\n` : `${name}.color = (${c})\n`
    }
    /** The variable for the part a block's dropdown picks, set up once at the top (like LED(4)); null if it's gone. */
    const onePinVar = (part: Part | undefined, kind: 'Button' | 'Buzzer' | 'MotionSensor' | 'LightSensor' | 'LineSensor' | 'OutputDevice' | 'TemperatureSensor' | 'WheelEncoder'): string | null => {
      if (part?.gpio === undefined) return null
      const name = `${part.type === 'limit' ? 'limit_switch' : part.type === 'relay' ? 'relay' : kind === 'TemperatureSensor' ? 'temperature_sensor' : kind === 'WheelEncoder' ? 'encoder' : kind === 'MotionSensor' ? 'motion_sensor' : kind === 'LightSensor' ? 'light_sensor' : kind === 'LineSensor' ? 'line_sensor' : kind.toLowerCase()}_${part.id}`
      defs(gen)[name] = js ? `const ${name} = new ${kind}(${part.gpio})` : `${name} = ${kind}(${part.gpio})`
      if (!js) defs(gen)[`import_gpiozero_${kind}`] = `from ${kind === 'TemperatureSensor' || kind === 'WheelEncoder' ? 'servo' : 'gpiozero'} import ${kind}`
      return name
    }
    gen.forBlock.servo_servo_angle = (block: Blockly.Block) => {
      const servo = servos().find((p) => String(p.id) === block.getFieldValue('SERVO'))
      if (servo?.gpio === undefined) return js ? '// (Servo Motor not found: pick one in the block)\n' : '# (Servo Motor not found: pick one in the block)\n'
      const name = `servo_motor_${servo.id}`
      defs(gen)[name] = js ? `const ${name} = new AngularServo(${servo.gpio}, { min_angle: 0, max_angle: 180 })` : `${name} = AngularServo(${servo.gpio}, min_angle=0, max_angle=180)`
      if (!js) defs(gen)['import_gpiozero_AngularServo'] = 'from gpiozero import AngularServo'
      const angle = gen.valueToCode(block, 'ANGLE', js ? JsOrder.ASSIGNMENT : PyOrder.NONE) || '90'
      return `${name}.angle = ${angle}${js ? ';' : ''}\n`
    }
    const pick = (list: () => Part[], block: Blockly.Block, field: string) => list().find((p) => String(p.id) === block.getFieldValue(field))
    gen.forBlock.servo_spin = (block: Blockly.Block) => {
      const servo = pick(spinners, block, 'SERVO')
      if (servo?.gpio === undefined) return js ? '// (Continuous Servo not found: pick one in the block)\n' : '# (Continuous Servo not found: pick one in the block)\n'
      const name = `spin_servo_${servo.id}`
      defs(gen)[name] = js ? `const ${name} = new Servo(${servo.gpio})` : `${name} = Servo(${servo.gpio})`
      if (!js) defs(gen)['import_gpiozero_Servo'] = 'from gpiozero import Servo'
      const speed = gen.valueToCode(block, 'SPEED', js ? JsOrder.DIVISION : PyOrder.MULTIPLICATIVE) || '0'
      return js ? `${name}.value = Math.max(-1, Math.min(1, ${speed} / 100));\n` : `${name}.value = max(-1, min(1, ${speed} / 100))\n`
    }
    gen.forBlock.servo_step = (block: Blockly.Block) => {
      const stepper = pick(spinners, block, 'STEPPER')
      if (stepper?.gpio === undefined) return js ? '// (Stepper Motor not found: pick one in the block)\n' : '# (Stepper Motor not found: pick one in the block)\n'
      const name = `stepper_${stepper.id}`
      defs(gen)[name] = js ? `const ${name} = new Stepper(${stepper.gpio})` : `${name} = Stepper(${stepper.gpio})`
      if (!js) defs(gen)['import_servo_Stepper'] = 'from servo import Stepper'
      const steps = gen.valueToCode(block, 'STEPS', js ? JsOrder.NONE : PyOrder.NONE) || '0'
      return js ? `await ${name}.step(Math.round(${steps}));\n` : `${name}.step(round(${steps}))\n`
    }
    gen.forBlock.servo_slide = (block: Blockly.Block) => {
      const part = pick(spinners, block, 'PART')
      if (part?.gpio === undefined) return js ? '// (Linear Actuator or Solenoid not found: pick one in the block)\n' : '# (Linear Actuator or Solenoid not found: pick one in the block)\n'
      const actuator = part.type === 'actuator', cls = actuator ? 'LinearActuator' : 'Solenoid', name = `${actuator ? 'actuator' : 'solenoid'}_${part.id}`
      defs(gen)[name] = js ? `const ${name} = new ${cls}(${part.gpio})` : `${name} = ${cls}(${part.gpio})`
      if (!js) defs(gen)[`import_servo_${cls}`] = `from servo import ${cls}`
      const out = block.getFieldValue('STATE') === 'out'
      return `${name}.${actuator ? (out ? 'extend' : 'retract') : out ? 'on' : 'off'}()${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_claw = (block: Blockly.Block) => {
      const claw = pick(claws, block, 'CLAW')
      if (claw?.gpio === undefined) return js ? '// (Claw not found: pick one in the block)\n' : '# (Claw not found: pick one in the block)\n'
      const name = `claw_${claw.id}`
      defs(gen)[name] = js ? `const ${name} = new Claw(${claw.gpio})` : `${name} = Claw(${claw.gpio})`
      if (!js) defs(gen)['import_servo_Claw'] = 'from servo import Claw'
      return `${name}.${block.getFieldValue('STATE')}()${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_relay = (block: Blockly.Block) => {
      const name = onePinVar(pick(relays, block, 'RELAY'), 'OutputDevice')
      if (!name) return js ? '// (Relay not found: pick one in the block)\n' : '# (Relay not found: pick one in the block)\n'
      return `${name}.${block.getFieldValue('STATE')}()${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_temperature = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(temps, block, 'SENSOR'), 'TemperatureSensor')
      return name ? [`${name}.temperature`, js ? JsOrder.MEMBER : PyOrder.MEMBER] : ['21', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
    }
    gen.forBlock.servo_encoder = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(spinners, block, 'ENCODER'), 'WheelEncoder')
      return name ? [`${name}.steps`, js ? JsOrder.MEMBER : PyOrder.MEMBER] : ['0', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
    }
    gen.forBlock.servo_encoder_reset = (block: Blockly.Block) => {
      const name = onePinVar(pick(spinners, block, 'ENCODER'), 'WheelEncoder')
      return name ? `${name}.reset()${js ? ';' : ''}\n` : ''
    }
    gen.forBlock.servo_hour = (): [string, number] => {
      if (!js) defs(gen)['import_servo_clock'] = 'from servo import clock'
      return ['clock.hour', js ? JsOrder.MEMBER : PyOrder.MEMBER]
    }
    gen.forBlock.servo_button = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(buttons, block, 'BUTTON'), 'Button')
      return name ? [`${name}.is_pressed`, js ? JsOrder.MEMBER : PyOrder.MEMBER] : [js ? 'false' : 'False', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
    }
    gen.forBlock.servo_button_wait = (block: Blockly.Block) => {
      const name = onePinVar(pick(buttons, block, 'BUTTON'), 'Button')
      if (!name) return js ? '// (Push Button not found: pick one in the block)\n' : '# (Push Button not found: pick one in the block)\n'
      return js ? `await ${name}.wait_for_${block.getFieldValue('WHEN')}();\n` : `${name}.wait_for_${block.getFieldValue('WHEN')}()\n`
    }
    gen.forBlock.servo_motion = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(motions, block, 'SENSOR'), 'MotionSensor')
      return name ? [`${name}.motion_detected`, js ? JsOrder.MEMBER : PyOrder.MEMBER] : [js ? 'false' : 'False', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
    }
    gen.forBlock.servo_motion_wait = (block: Blockly.Block) => {
      const name = onePinVar(pick(motions, block, 'SENSOR'), 'MotionSensor')
      if (!name) return js ? '// (Motion Sensor not found: pick one in the block)\n' : '# (Motion Sensor not found: pick one in the block)\n'
      return js ? `await ${name}.wait_for_${block.getFieldValue('WHEN')}();\n` : `${name}.wait_for_${block.getFieldValue('WHEN')}()\n`
    }
    gen.forBlock.servo_line_is = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(lineSensors, block, 'SENSOR'), 'LineSensor')
      if (!name) return [js ? 'false' : 'False', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
      return block.getFieldValue('WHEN') === 'line' ? [`${name}.line_detected`, js ? JsOrder.MEMBER : PyOrder.MEMBER]
        : js ? [`!${name}.line_detected`, JsOrder.LOGICAL_NOT] : [`not ${name}.line_detected`, PyOrder.LOGICAL_NOT]
    }
    gen.forBlock.servo_line_wait = (block: Blockly.Block) => {
      const name = onePinVar(pick(lineSensors, block, 'SENSOR'), 'LineSensor')
      if (!name) return js ? '// (Line Sensor not found: pick one in the block)\n' : '# (Line Sensor not found: pick one in the block)\n'
      return js ? `await ${name}.wait_for_${block.getFieldValue('WHEN')}();\n` : `${name}.wait_for_${block.getFieldValue('WHEN')}()\n`
    }
    gen.forBlock.servo_light_is = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(lights, block, 'SENSOR'), 'LightSensor')
      if (!name) return [js ? 'false' : 'False', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
      return block.getFieldValue('WHEN') === 'light' ? [`${name}.light_detected`, js ? JsOrder.MEMBER : PyOrder.MEMBER]
        : js ? [`!${name}.light_detected`, JsOrder.LOGICAL_NOT] : [`not ${name}.light_detected`, PyOrder.LOGICAL_NOT]
    }
    gen.forBlock.servo_light_value = (block: Blockly.Block): [string, number] => {
      const name = onePinVar(pick(lights, block, 'SENSOR'), 'LightSensor')
      return name ? [`${name}.value`, js ? JsOrder.MEMBER : PyOrder.MEMBER] : ['0', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
    }
    gen.forBlock.servo_dial = (block: Blockly.Block): [string, number] => {
      const [id, axis] = String(block.getFieldValue('DIAL')).split(':')
      const part = dials().find((p) => String(p.id) === id)
      if (part?.channel === undefined) return ['0', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
      const channel = part.channel + (axis === 'y' ? 1 : 0)
      const name = part.type === 'joystick' ? `joystick_${part.id}_${axis === 'y' ? 'y' : 'x'}` : part.type === 'moisture' ? `moisture_sensor_${part.id}` : `knob_${part.id}`
      defs(gen)[name] = js ? `const ${name} = new MCP3008({ channel: ${channel} })` : `${name} = MCP3008(channel=${channel})`
      if (!js) defs(gen)['import_gpiozero_MCP3008'] = 'from gpiozero import MCP3008'
      return [`${name}.value`, js ? JsOrder.MEMBER : PyOrder.MEMBER]
    }
    gen.forBlock.servo_light_wait = (block: Blockly.Block) => {
      const name = onePinVar(pick(lights, block, 'SENSOR'), 'LightSensor')
      if (!name) return js ? '// (Light Sensor not found: pick one in the block)\n' : '# (Light Sensor not found: pick one in the block)\n'
      return js ? `await ${name}.wait_for_${block.getFieldValue('WHEN')}();\n` : `${name}.wait_for_${block.getFieldValue('WHEN')}()\n`
    }
    gen.forBlock.servo_buzzer = (block: Blockly.Block) => {
      const name = onePinVar(pick(buzzers, block, 'BUZZER'), 'Buzzer')
      if (!name) return js ? '// (Buzzer not found: pick one in the block)\n' : '# (Buzzer not found: pick one in the block)\n'
      return `${name}.${block.getFieldValue('STATE')}()${js ? ';' : ''}\n`
    }
    gen.forBlock.servo_distance = (block: Blockly.Block): [string, number] => {
      const s = sensors().find((p) => String(p.id) === block.getFieldValue('SENSOR'))
      if (s?.echo === undefined) return ['0', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
      const name = `distance_sensor_${s.id}`
      defs(gen)[name] = js ? `const ${name} = new DistanceSensor({ echo: ${s.echo}, trigger: ${s.trigger} })` : `${name} = DistanceSensor(echo=${s.echo}, trigger=${s.trigger})`
      if (!js) defs(gen)['import_gpiozero_distance'] = 'from gpiozero import DistanceSensor'
      // Rounded to 0.1 cm, so it prints neatly; a function call, so it's safe inside any math around it.
      return [js ? `Math.round(${name}.distance * 1000) / 10` : `round(${name}.distance * 100, 1)`, js ? JsOrder.DIVISION : PyOrder.FUNCTION_CALL]
    }
    /** The Color Sensor's variable, set up once at the top; null (and a note) with no Color Sensor in the build. */
    const colorVar = (): string | null => {
      if (!colorSensors().length) return null
      defs(gen)['color_sensor'] = js ? 'const color_sensor = new ColorSensor()' : 'color_sensor = ColorSensor()'
      if (!js) defs(gen)['import_servo_color'] = 'from servo import ColorSensor  # gpiozero has no color sensor: this one is Servo\'s'
      return 'color_sensor'
    }
    gen.forBlock.servo_color_is = (block: Blockly.Block): [string, number] => {
      const name = colorVar()
      const want = `'${block.getFieldValue('COLOR')}'`
      if (!name) return [js ? 'false' : 'False', js ? JsOrder.ATOMIC : PyOrder.ATOMIC]
      return [js ? `${name}.color === ${want}` : `${name}.color == ${want}`, js ? JsOrder.EQUALITY : PyOrder.RELATIONAL]
    }
    gen.forBlock.servo_color = (): [string, number] => {
      const name = colorVar()
      return [name ? `${name}.color` : "'black'", js ? JsOrder.MEMBER : PyOrder.MEMBER]
    }
    gen.forBlock.servo_wait = (block: Blockly.Block) => {
      if (!js) defs(gen)['import_sleep'] = 'from time import sleep'
      return js ? `await sleep(${Number(block.getFieldValue('SECONDS'))});\n` : `sleep(${Number(block.getFieldValue('SECONDS'))})\n`
    }
    gen.forBlock.servo_on_start = (block: Blockly.Block) => {
      const first = block.getInputTargetBlock('DO')
      return first ? (gen.blockToCode(first) as string) : '' // the inside, not indented: it's the program's top level
    }
    gen.forBlock.servo_forever = (block: Blockly.Block) => {
      const body = gen.statementToCode(block, 'DO') || (js ? '' : gen.INDENT + 'pass\n')
      // The tiny sleep lets Stop and other messages through even if the loop has no wait block.
      return js ? `while (true) {\n${body}${gen.INDENT}await sleep(0);\n}\n` : `while True:\n${body}`
    }
  }
  // Blockly's "print" block normally shows a browser alert; ours writes to the program output instead.
  // Every other loop (repeat, repeat until …) pauses a moment each time round too: with an empty body, "repeat until the
  // Color Sensor sees red" would otherwise spin forever without new sensor readings (or Stop) ever reaching it.
  javascriptGenerator.INFINITE_LOOP_TRAP = 'await sleep(0);\n'
  javascriptGenerator.forBlock.text_print = (block) => `print(${javascriptGenerator.valueToCode(block, 'TEXT', JsOrder.NONE) || "''"});\n`
}

/** The color names a Color Sensor reports (see physics/color-name.ts). */
const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'gray', 'black']

/** The motor ids a motor dropdown value stands for: one motor, or all of them for "all". */
export function motorIdsOf(value: string, motors: () => Part[]): string[] {
  return value === 'all' ? motors().map((m) => String(m.id)) : [value]
}

/** The block palette, grouped into categories like Scratch. */
export const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    { kind: 'category', name: 'Start', colour: '20', contents: [
      { kind: 'block', type: 'servo_on_start' },
    ] },
    { kind: 'category', name: 'Motors', colour: '45', contents: [
      { kind: 'block', type: 'servo_motor_run' },
      { kind: 'block', type: 'servo_motor_stop' },
      { kind: 'block', type: 'servo_servo_angle', inputs: { ANGLE: { shadow: { type: 'math_number', fields: { NUM: 90 } } } } },
      { kind: 'block', type: 'servo_spin', inputs: { SPEED: { shadow: { type: 'math_number', fields: { NUM: 50 } } } } },
      { kind: 'block', type: 'servo_step', inputs: { STEPS: { shadow: { type: 'math_number', fields: { NUM: 200 } } } } },
      { kind: 'block', type: 'servo_slide' },
      { kind: 'block', type: 'servo_claw' },
      { kind: 'block', type: 'servo_relay' },
    ] },
    { kind: 'category', name: 'Lights', colour: '65', contents: [
      { kind: 'block', type: 'servo_led' },
      { kind: 'block', type: 'servo_rgb' },
      { kind: 'block', type: 'servo_screen', inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: 'Hello' } } } } },
    ] },
    { kind: 'category', name: 'Sound', colour: '345', contents: [
      { kind: 'block', type: 'servo_buzzer' },
    ] },
    { kind: 'category', name: 'Sensors', colour: '290', contents: [
      { kind: 'block', type: 'servo_button' },
      { kind: 'block', type: 'servo_button_wait' },
      { kind: 'block', type: 'servo_motion' },
      { kind: 'block', type: 'servo_motion_wait' },
      { kind: 'block', type: 'servo_light_is' },
      { kind: 'block', type: 'servo_light_value' },
      { kind: 'block', type: 'servo_dial' },
      { kind: 'block', type: 'servo_temperature' },
      { kind: 'block', type: 'servo_encoder' },
      { kind: 'block', type: 'servo_encoder_reset' },
      { kind: 'block', type: 'servo_hour' },
      { kind: 'block', type: 'servo_light_wait' },
      { kind: 'block', type: 'servo_line_is' },
      { kind: 'block', type: 'servo_line_wait' },
      { kind: 'block', type: 'servo_distance' },
      { kind: 'block', type: 'servo_color_is' },
      { kind: 'block', type: 'servo_color' },
    ] },
    { kind: 'category', name: 'Control', colour: '120', contents: [
      { kind: 'block', type: 'servo_wait' },
      { kind: 'block', type: 'servo_forever' },
      { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: { shadow: { type: 'math_number', fields: { NUM: 3 } } } } },
      { kind: 'block', type: 'controls_if' },
      { kind: 'block', type: 'controls_whileUntil' },
    ] },
    { kind: 'category', name: 'Logic', colour: '210', contents: [
      { kind: 'block', type: 'logic_compare' },
      { kind: 'block', type: 'logic_operation' },
      { kind: 'block', type: 'logic_boolean' },
    ] },
    { kind: 'category', name: 'Math', colour: '230', contents: [
      { kind: 'block', type: 'math_number' },
      { kind: 'block', type: 'math_arithmetic' },
    ] },
    { kind: 'category', name: 'Text', colour: '160', contents: [
      { kind: 'block', type: 'text' },
      { kind: 'block', type: 'text_print', inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: 'Hello!' } } } } },
    ] },
    { kind: 'category', name: 'Variables', colour: '330', custom: 'VARIABLE' },
  ],
}

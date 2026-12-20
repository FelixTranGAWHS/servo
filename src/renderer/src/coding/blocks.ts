import * as Blockly from 'blockly'
import { javascriptGenerator, Order as JsOrder } from 'blockly/javascript'
import { pythonGenerator } from 'blockly/python'
import type { Part } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'

/**
 * Servo's own blocks. Each one generates JavaScript (what actually runs) and Python (shown to students,
 * in the same gpiozero style a real Raspberry Pi uses).
 */
export function defineServoBlocks(motors: () => Part[]): void {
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
        this.setTooltip('Spin a motor. 100% is twice as fast as 50%, but uses about 1.5–2 times the battery per meter.')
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
    servo_wait: {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField('wait').appendField(new Blockly.FieldNumber(1, 0), 'SECONDS').appendField('seconds')
        this.setPreviousStatement(true)
        this.setNextStatement(true)
        this.setColour(120)
        this.setTooltip('Pause the program. The motors keep doing what they were doing.')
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
  javascriptGenerator.forBlock.text_print = (block) => `print(${javascriptGenerator.valueToCode(block, 'TEXT', JsOrder.NONE) || "''"});\n`
}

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

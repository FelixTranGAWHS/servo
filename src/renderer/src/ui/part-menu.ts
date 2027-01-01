import { LAYER_U, STUD_U, WORM_U, CAM_U, UJOINT_U, canRecolor, isRod, isRack, isBracket, isPivot, hasHorn, pinsOf, gearRadius, isBattery, isLed, onOnePin, onRelay, onHorn, SPI_PINS, ratioWords, wheelName, type Assembly, type Part, type Wheel, type WireEnd } from '../parts/assembly'
import { CATALOG, GEAR, LAYER, STUD, TREAD, U, WHEEL, defaultColor, gearMass, partMass, wheelRadius } from '../parts/catalog'
import { openColorPicker } from './color-picker'
import { BATTERIES, PHYSICS, type BatteryType } from '../physics/config'
import { openVolts } from '../electricity/power'
import type { BuildTool } from './build-tool'
import type { EditActions } from './edit-actions'
import { physicalPin } from '../parts/servo-pi'
import { onePinClass } from '../coding/reference'

/** GPIO numbers a motor can be wired to (the general-purpose pins on a 40-pin header). */
const GPIO = Array.from({ length: 26 }, (_, i) => i + 2) // 2–27

/** Right-click menu on the selected parts (Properties, Hide, Copy, Cut, Delete), like SolidWorks, plus the Properties panel it opens. */
export function setupPartMenu(tool: BuildTool, assembly: Assembly, edit: EditActions, edited: () => void): { showProperties: (id: number) => void; refresh: () => void } {
  const menu = document.getElementById('part-menu')!
  const panel = document.getElementById('properties')!
  const close = () => (menu.hidden = true)
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target as Node)) close() })
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); panel.hidden = true } })

  tool.onContextMenu = (id, x, y) => {
    const hidden = tool.hiddenIds()
    const count = tool.selected.size
    const paintable = [...tool.selected].map((s) => find(assembly, s)!).filter((item) => item && (!('type' in item) || canRecolor(item.type)))
    const items: [string, () => void][] = id === null
      ? [
          ...(edit.hasClip() ? [['Paste', edit.paste] as [string, () => void]] : []),
          ...(hidden.length ? [[`Show all hidden parts (${hidden.length})`, () => hidden.forEach((h) => tool.setHidden(h, false))] as [string, () => void]] : []),
        ]
      : [
          ...(count === 1 ? [['Properties', () => showProperties(id)] as [string, () => void]] : []),
          ...(paintable.length ? [[paintable.length > 1 ? `Recolor (${paintable.length})` : 'Recolor', () => recolor(paintable, x, y)] as [string, () => void]] : []),
          ['Hide', () => { edit.hide(); refresh() }],
          ['Copy', edit.copy],
          ['Cut', () => edit.cut().then(refresh)],
          ['Delete', () => edit.remove().then(refresh)],
        ]
    if (items.length === 0) return // nothing to offer on empty space
    menu.replaceChildren(
      ...(id === null ? [] : [Object.assign(document.createElement('div'), { className: 'menu-title', textContent: count > 1 ? `${count} parts selected` : title(assembly, id) })]),
      ...items.map(([label, run]) => {
        const b = Object.assign(document.createElement('button'), { textContent: label, className: label === 'Delete' ? 'danger' : '' })
        b.addEventListener('click', () => { close(); run() })
        return b
      })
    )
    menu.hidden = false
    // Open at the cursor, but keep it on screen.
    menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`
    menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 8)}px`
  }

  /** Opens the color circle for these plates, bricks and wheels (a wheel's hub changes; its tire stays black). */
  function recolor(items: (Part | Wheel)[], x: number, y: number): void {
    const usual = (item: Part | Wheel) => defaultColor('type' in item ? item.type : item.teeth ? 'gear' : 'wheel')
    const before = items.map((item) => item.color)
    openColorPicker({
      x, y,
      color: items[0].color ?? usual(items[0]),
      onInput: (c) => items.forEach((item) => tool.paint(item.id, c)),
      onClose: (result) => {
        items.forEach((item, i) => {
          const next = result === null ? before[i] : result === 'reset' ? undefined : result
          if (next === undefined) delete item.color; else item.color = next
          tool.paint(item.id, next ?? usual(item))
        })
        if (result !== null) edited() // one undo step for the whole recolor
      },
    })
  }

  let shownId: number | null = null
  function showProperties(id: number): void {
    const item = find(assembly, id)
    if (!item) return
    shownId = id
    const rows: [string, string | HTMLElement][] = [['Name', title(assembly, id)]]
    if ('motorId' in item && item.teeth) {
      const worm = item.kind === 'worm', pulley = item.kind === 'pulley', cam = item.kind === 'cam' || item.kind === 'crank', joint = item.kind === 'ujoint'
      if (!item.kind) rows.push(['Teeth', String(item.teeth)])
      rows.push(['Size', cam ? `${mm((CAM_U.base + CAM_U.lobe) * U)} across × ${mm(GEAR.width)}` : worm ? `⌀ ${mm(WORM_U.radius * U * 2)} × ${mm(WORM_U.length * U)}` : joint ? `⌀ ${mm(UJOINT_U.radius * U * 2)} × ${mm(GEAR.width)}` : `⌀ ${mm(gearRadius(item.teeth) * U * 2)} × ${mm(GEAR.width)}`])
      rows.push(['Mass', grams(gearMass(item.teeth))])
      rows.push(['Mates', `Concentric with ${title(assembly, item.motorId)}`])
      const partners = pulley ? [assembly.beltedTo(item)].filter((g) => !!g) : worm ? assembly.wormTurns(item) : [...assembly.meshingWith(item), ...assembly.wheels.filter((w) => assembly.wormTurns(w).includes(item))]
      if (joint) rows.push(['Turns', assembly.ujointTurns(item).map((p) => title(assembly, p.id)).join('\n') || 'Nothing yet'])
      else if (!cam) rows.push([pulley ? 'Belted to' : worm ? 'Turns' : 'Meshes with', partners.map((g) => title(assembly, g.id)).join('\n') || 'Nothing yet'])
      const drive = assembly.driveOf(item.motorId)
      if (drive) rows.push(['Turned by', `${title(assembly, drive.motor.id)} · ${ratioWords(drive.ratio)}${drive.locked ? ' · holds with the power off' : ''}`])
      if (pulley) rows.push(['About', 'A belt joins it to the nearest pulley in line: a shaft beside it, the same way out. Like gears, small turning big is slower and stronger, but both turn the same way, and they can be far apart.'])
      if (item.kind === 'cam') rows.push(['About', 'A pear-shaped disk: each turn, its bump presses whatever rests on its edge (a Spring’s top) quickly, then lets it rest.'])
      if (item.kind === 'crank') rows.push(['About', 'A disk off-center on its shaft: each turn it pushes what rests on it smoothly in and out. A Spring brings it back.'])
      if (joint) rows.push(['About', 'Turns a Rod across it, round a corner, at the same speed: one whose end meets it (held by a bar’s hole). A real one only bends about 45°; Servo lets it turn a right angle.'])
      if (worm) rows.push(['About', 'Each turn of the worm moves a gear on a shaft across it by one tooth: a 24-tooth gear turns 24× slower and stronger. Nothing can turn it back, so what it lifts stays up with the power off.'])
    } else if ('motorId' in item) {
      const R = wheelRadius(item.big), rollers = item.tread ? 3 : 1
      rows.push(['Size', item.tread ? `${mm(4 * TREAD.spread / 2 + R * 2)} long × ${mm(R * 2)} tall × ${mm(WHEEL.width)}` : `⌀ ${mm(R * 2)} × ${mm(WHEEL.width)}`])
      rows.push(['Mass', grams(rollers * Math.PI * R ** 2 * WHEEL.width * PHYSICS.partDensity)])
      rows.push(['Mates', `Concentric with ${title(assembly, item.motorId)}`])
      if (item.roller === 'omni') rows.push(['About', 'Rollers round its rim: it grips only the way it rolls, and slides sideways. Turned across a robot (an H-drive), it pushes it sideways.'])
      if (item.roller === 'mecanum') rows.push(['About', 'Rollers at 45°. Four in an X (Servo leans each one for you) drive sideways: front pair one way, back pair the other.'])
      if (item.tread) rows.push(['About', 'Three rollers in a track, all turned by its shaft: it grips like three wheels and turns by skidding. Put one on each side.'])
    } else {
      const c = CATALOG[item.type]
      rows.push(['Size', isRod(item.type) ? `${c.w} studs long (${mm(c.w * STUD)})`
        : `${c.w} × ${c.d} studs, ${c.h} layer${c.h > 1 ? 's' : ''} (${mm(c.w * STUD)} × ${mm(c.d * STUD)} × ${mm(c.h * LAYER)})`])
      rows.push(['Mass', grams(partMass(item.type, item))])
      const n = (v: number) => String(Math.round(v * 10) / 10)
      rows.push(['Position', `x ${n(item.x / STUD_U)}, z ${n(item.z / STUD_U)} studs, layer ${n(item.y / LAYER_U)}, turned ${(item.rot ?? 0) * 90}°${item.up ? ', standing on its side' : ''}`])
      const mates = assembly.mates.filter((m) => m.a === id || m.b === id)
        .map((m) => {
          const other = m.a === id ? m.b : m.a, part = assembly.parts.find((p) => p.id === other)
          const pins = m.kind === 'fixed' && part ? pinsOf(item, part).length : 0
          if (m.kind === 'slide') return m.a === id ? `Slides on ${title(assembly, other)}` : `${title(assembly, other)} slides on it`
          if (m.kind === 'revolute') return part && 'type' in part && isPivot(part.type) && onHorn(part, item) ? `Turns on the ${hasHorn(part.type) ? 'horn' : part.type === 'hinge' ? 'leaf' : 'top'} of ${title(assembly, other)}` : `Turns ${title(assembly, other)} (on its ${'type' in item && item.type === 'hinge' ? 'leaf' : 'type' in item && item.type === 'turntable' ? 'top' : 'horn'})`
          return `${m.kind === 'fixed' ? 'Fixed to' : 'Concentric with'} ${title(assembly, other)}${pins ? ` · ${pins} pin${pins > 1 ? 's' : ''}` : ''}`
        })
      rows.push(['Mates', mates.join('\n') || 'None (resting on the floor)'])
      if (item.type === 'motor' && item.pins) {
        rows.push(['Forward pin', pinPicker(item, 'forward')])
        rows.push(['Backward pin', pinPicker(item, 'backward')])
        const code = assembly.codePins(item)!, swapped = code.forward !== item.pins.forward
        rows.push(['In code', `Motor(forward=${code.forward}, backward=${code.backward})${swapped ? '\nWires swapped: forward turns it backward.' : ''}`])
        rows.push(['Wires', !assembly.hasPi() ? 'Add a Servo Pi to plug this motor in.'
          : `${wire(item, 'forward')}\n${wire(item, 'backward')}${assembly.isPlugged(item) ? '' : '\nPlug in both wires to run it.'}`])
        if (assembly.isPlugged(item) && !(assembly.onDriver(item, 'forward') && assembly.onDriver(item, 'backward'))) {
          rows.push(['Careful', "Wired straight to the Servo Pi's pins: a pin can't give a motor enough current. Add a Motor Driver and the wires move onto it."])
        }
      }
      if (onOnePin(item.type) && item.gpio !== undefined) {
        rows.push(['Pin', gpioPicker(item, 'gpio')])
        rows.push(['Wires', `Signal → Servo Pi pin ${physicalPin(item.gpio)} (GPIO ${item.gpio}) · ground → a GND pin`])
        rows.push(['In code', item.type === 'servo' ? `servo = AngularServo(${item.gpio}, min_angle=0, max_angle=180)\nservo.angle = 90` : item.type === 'servo360' ? `wheel = Servo(${item.gpio})\nwheel.value = 0.5` : item.type === 'stepper' ? `stepper = Stepper(${item.gpio})\nstepper.step(200)` : item.type === 'actuator' ? `door = LinearActuator(${item.gpio})\ndoor.extend()` : item.type === 'solenoid' ? `kicker = Solenoid(${item.gpio})\nkicker.on()` : item.type === 'encoder' ? `counter = WheelEncoder(${item.gpio})\nprint(counter.steps)` : item.type === 'claw' ? `claw = Claw(${item.gpio})\nclaw.close()` : `${onePinClass(item.type)}(${item.gpio})`])
        if (hasHorn(item.type)) {
          const on = assembly.onServoHorn(item.id)
          rows.push(['On its horn', on.length ? on.map((o) => title(assembly, o)).join('\n') : 'Nothing yet'])
          if (assembly.jammedServos().includes(item)) rows.push(['Careful', "It can't turn: its horn touches other parts."])
        }
        rows.push(['About', item.type === 'servo'
          ? 'Turns its horn to an angle (0–180°) and holds it.'
          : item.type === 'servo360'
          ? 'Its horn keeps spinning, at the speed you set (Servo(pin).value, -1 to 1). It can’t go to an angle.'
          : item.type === 'stepper'
          ? 'Turns its hub an exact number of steps (200 a turn) and holds there while it has power.'
          : item.type === 'actuator'
          ? 'Pushes its top 2.5 cm straight out, slowly and strongly. Its screw holds it where it stops.'
          : item.type === 'encoder'
          ? (assembly.encoderMotor(item) ? `Counts the turns of ${title(assembly, assembly.encoderMotor(item)!.id)}: 20 steps a turn.` : 'Put it against a Gear Motor: it counts that motor’s turns.')
          : item.type === 'solenoid'
          ? 'Pushes its plunger 1 cm out the moment its pin is on; a spring pulls it back when it’s off.'
          : item.type === 'claw'
          ? 'Its jaws reach out the front. close() grabs what is between them (up to 0.5 kg); open() lets go.'
          : item.type === 'button'
          ? 'Click it during Play to press it.'
          : item.type === 'buzzer'
            ? 'Beeps while its pin is on.'
            : item.type === 'lightSensor'
              ? 'Reads light at its orange window: 0 dark, 1 bright.'
            : item.type === 'motion'
              ? 'Its dome sees people and animals move.'
            : item.type === 'limit'
              ? 'Pressed while something pushes its lever. In code it’s a Button.'
            : item.type === 'line'
              ? 'Sees a dark line under its head. Keep it within 5 cm of the floor.'
            : item.type === 'temp'
              ? 'Reads the air in °C. Set the room’s in ☀ Light (a story sets its own).'
            : item.type === 'relay'
              ? `Switches battery power to ${(() => { const l = assembly.parts.find((p) => p.relay === item.id); return l ? title(assembly, l.id) : 'a Fan or Water Pump (add one)' })()}.`
            : 'Lights up when its pin is on.'])
      }
      if (item.type === 'distance' && item.echo !== undefined) {
        rows.push(['Trigger pin', gpioPicker(item, 'trigger')])
        rows.push(['Echo pin', gpioPicker(item, 'echo')])
        rows.push(['In code', `DistanceSensor(echo=${item.echo}, trigger=${item.trigger})`])
        rows.push(['Wires', `5V → Servo Pi pin 4 · trigger → pin ${physicalPin(item.trigger!)} (GPIO ${item.trigger}) · echo → pin ${physicalPin(item.echo)} (GPIO ${item.echo}) · ground → a GND pin`])
        rows.push(['About', 'Measures how far away things are (2 cm–4 m).'])
      }
      if (item.type === 'rgb' && item.red !== undefined) {
        for (const leg of ['red', 'green', 'blue'] as const) rows.push([`${leg[0].toUpperCase()}${leg.slice(1)} pin`, gpioPicker(item, leg)])
        rows.push(['In code', `RGBLED(red=${item.red}, green=${item.green}, blue=${item.blue})`])
        rows.push(['Wires', `Red, green, blue → GPIO ${item.red}, ${item.green}, ${item.blue} · long leg → a GND pin`])
        rows.push(['About', 'Three LEDs in one: mix red, green and blue to make any color.'])
      }
      if ((item.type === 'knob' || item.type === 'joystick' || item.type === 'moisture') && item.channel !== undefined) {
        const joystick = item.type === 'joystick'
        const select = document.createElement('select')
        for (let c = 0; c <= (joystick ? 6 : 7); c++) select.add(new Option(joystick ? `channels ${c} and ${c + 1}` : `channel ${c}`, String(c), false, item.channel === c))
        select.addEventListener('change', () => { item.channel = Number(select.value); edited(); showProperties(item.id) })
        rows.push(['MCP3008', select])
        rows.push(['In code', joystick ? `MCP3008(channel=${item.channel})  # left–right\nMCP3008(channel=${item.channel + 1})  # up–down` : `MCP3008(channel=${item.channel}).value`])
        rows.push(['About', !assembly.parts.some((p) => p.type === 'adc') ? 'Add an MCP3008 Chip: a Pi can’t read a knob on its own.'
          : joystick ? 'Drag it during Play. Reads 0–1 each way, 0.5 in the middle.' : item.type === 'moisture' ? 'How wet the soil is: 0 dry, 1 soaked. Set it in ☀ Light (a story plants it in its own pot).' : 'Drag it up or down during Play. Reads 0 to 1.'])
      }
      if (onRelay(item.type)) {
        const select = document.createElement('select')
        const relays = assembly.parts.filter((p) => p.type === 'relay')
        select.add(new Option(relays.length ? 'nothing (it won’t run)' : 'add a Relay first', ''))
        for (const r of relays) select.add(new Option(`Relay #${r.id} (pin ${r.gpio})`, String(r.id), false, assembly.relayOf(item) === r))
        select.addEventListener('change', () => { item.relay = select.value ? Number(select.value) : undefined; edited(); showProperties(item.id) })
        rows.push(['Switched by', select])
        const relay = assembly.relayOf(item)
        rows.push(['In code', relay ? `${item.type} = OutputDevice(${relay.gpio})\n${item.type}.on()` : 'Add a Relay: code switches the Relay.'])
        rows.push(['About', `${item.type === 'fan' ? 'Blows air forward: cools what’s in front.' : 'Pours water out of its tube.'} Runs from the battery through its Relay: a GPIO pin can’t power it.`])
      }
      if (item.type === 'oled') {
        rows.push(['In code', "screen = OLED()\nscreen.show('Hi!')"])
        rows.push(['Wires', 'VCC → pin 17 (3V3) · SDA → pin 3 · SCL → pin 5 · GND → a GND pin (the I2C pins, shared with the Color Sensor)'])
        rows.push(['About', 'Shows what your program prints, or big text from show(). The top bar shows the battery and the time since Play.'])
      }
      if (item.type === 'adc') {
        rows.push(['Wires', 'Power → pin 17 (3V3) · clock → GPIO 11 · MISO → GPIO 9 · MOSI → GPIO 10 · select → GPIO 8 · ground → pin 25'])
        const clash = assembly.parts.filter((p) => [p.gpio, p.trigger, p.echo, p.red, p.green, p.blue].some((n) => n !== undefined && SPI_PINS.includes(n)))
        if (clash.length) rows.push(['Careful', `GPIO 8–11 are the chip’s now: move ${clash.map((p) => title(assembly, p.id)).join(', ')} to another pin.`])
        rows.push(['About', 'Turns a knob’s or joystick’s position into a number the Pi can read. 8 channels (0–7).'])
      }
      if (item.type === 'color') {
        rows.push(['In code', 'ColorSensor().color'])
        rows.push(['Wires', '3V3 → pin 1 · SDA → pin 3 · SCL → pin 5 · GND → pin 9'])
        rows.push(['About', 'Sees the color below it. Hang it over the floor.'])
      }
      if (item.type === 'pi') rows.push(['About', 'Runs your code. Parts plug into its pins.'])
      if (item.type === 'conveyor') {
        const drive = assembly.driveOf(item.id)
        rows.push(['Driven by', drive ? `${title(assembly, drive.motor.id)}${drive.ratio !== 1 ? ` · ${ratioWords(drive.ratio)}` : ''}` : 'Nothing yet: put a motor against its side at its far end, in line with the roller (or a gear on it)'])
        rows.push(['About', 'Its belt carries what sits on it toward its far end (where the roller hub is), with the motor forward.'])
      }
      if (isRack(item.type)) {
        const gear = assembly.rackGear(item), shaft = gear && assembly.parts.find((p) => p.id === gear.motorId)
        const turn = gear ? Math.round(2 * Math.PI * gearRadius(gear.teeth!) * U * 1000) : 0
        rows.push(['Gear', gear && shaft ? `${wheelName(gear)} on ${title(assembly, shaft.id)} · one turn slides it ${turn} mm` : 'None yet: put a gear’s teeth on its toothed side'])
        if (assembly.jammedRacks().includes(item)) rows.push(['Careful', "It can't slide: what's built on it is also fixed to its gear's motor."])
        rows.push(['About', 'A gear turning on its teeth slides it along: spin becomes a straight line. A small gear pushes harder; a big one goes faster.'])
      }
      if (isBracket(item.type)) rows.push(['About', 'An L shape: one leaf lies flat, one stands up. Parts snap onto either leaf.'])
      if (item.type === 'panel') rows.push(['About', 'A thin metal sheet: light walls, decks and boxes. Rods go through its holes.'])
      if (item.type === 'collar') rows.push(['About', 'Clamps onto a Rod and spins with it. A gear or wheel goes against either side, so one long rod can carry gears anywhere along it, not just at its ends.'])
      if (item.type === 'standoff') rows.push(['About', 'A hollow post: lifts what’s on it as high as a brick, at a fifth of the weight.'])
      if (item.type === 'weight') rows.push(['About', 'Heavy for its size. Put it on the far side of a crane’s pivot to balance the load.'])
      if (item.type === 'hinge' || item.type === 'turntable') {
        const on = assembly.onServoHorn(item.id)
        rows.push([item.type === 'hinge' ? 'On its leaf' : 'On its top', on.length ? on.map((o) => title(assembly, o)).join('\n') : 'Nothing yet'])
        if (assembly.jammedPivots().includes(item)) rows.push(['Careful', "It can't turn: what's on it touches other parts."])
        rows.push(['About', item.type === 'hinge' ? 'Its top leaf swings up on a pin (0–180°). No motor: gravity and pushes move it.' : 'Its top spins freely all the way round. No motor: push it, or let a gear or wheel turn it.'])
      }
      if (item.type === 'spring') rows.push(['About', 'A soft spring: push its top in (up to 2 cm) and it pushes back. A Cam or Crank pressing on it makes a pump or a hammer.'])
      if (item.type === 'driver') driverRows(item, rows)
      if (isBattery(item.type)) batteryRows(item, rows)
    }
    panel.replaceChildren(
      Object.assign(document.createElement('h3'), { textContent: 'Properties' }),
      closeButton(), // at the top, so a tall panel never hides it
      ...rows.flatMap(([label, value]) => [
        Object.assign(document.createElement('div'), { className: 'prop-label', textContent: label }),
        typeof value === 'string' ? Object.assign(document.createElement('div'), { className: 'prop-value', textContent: value }) : value,
      ])
    )
    panel.hidden = false
  }

  function wire(motor: Part, end: WireEnd): string {
    const gpio = motor.pins![end], t = assembly.terminalFor(gpio)
    return `${end === 'forward' ? 'Red' : 'Black'} wire → ` + (
      !assembly.piEndIn(motor, end) ? 'unplugged from the Servo Pi'
      : !assembly.motorEndIn(motor, end) ? 'unplugged from the motor'
      : t ? `${title(assembly, t.driver.id)} channel ${t.channel} OUT${t.out} (GPIO ${gpio})`
      : `Servo Pi pin ${physicalPin(gpio)} (GPIO ${gpio})`)
  }

  function driverRows(driver: Part, rows: [string, string | HTMLElement][]): void {
    const pins = assembly.driverPins(driver.id)
    if (!pins) {
      rows.push(['Signal wires', assembly.hasPi() ? 'Spare: the Servo Pi has room for 4 Motor Drivers.' : 'Add a Servo Pi: the driver\'s signal wires plug into it.'])
      return
    }
    const on = (gpio: number) => assembly.parts.find((m) => m.type === 'motor' && m.pins && (m.pins.forward === gpio || m.pins.backward === gpio) && assembly.isPlugged(m))
    for (const c of ['A', 'B'] as const) {
      const motor = on(pins[c].forward) ?? on(pins[c].backward)
      rows.push([`Channel ${c}`, `IN1/IN2 ← GPIO ${pins[c].forward}/${pins[c].backward}\n${motor ? `runs ${title(assembly, motor.id)}` : 'no motor yet'}\nIn code: Motor(forward=${pins[c].forward}, backward=${pins[c].backward})`])
    }
    rows.push(['About', 'Lets the Pi run 2 motors. Makes 5 V for the Pi.'])
  }

  function batteryRows(battery: Part, rows: [string, string | HTMLElement][]): void {
    const spec = BATTERIES[battery.type as BatteryType]
    const charge = battery.charge ?? 1
    rows.push(['Cells', spec.name])
    rows.push(['Voltage', `${openVolts(battery.type as BatteryType, charge).toFixed(2)} V now (${spec.volts[0]} V full, ${spec.volts.at(-1)} V empty)`])
    rows.push(['Capacity', `${spec.capacityMah} mAh at robot currents`])
    const slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(charge * 100)) })
    const label = Object.assign(document.createElement('div'), { className: 'prop-value', textContent: `${slider.value}%` })
    slider.addEventListener('input', () => { label.textContent = `${slider.value}%` })
    slider.addEventListener('change', () => {
      const v = Number(slider.value) / 100
      if (v === 1) delete battery.charge; else battery.charge = v
      edited(); showProperties(battery.id)
    })
    const chargeBox = document.createElement('div')
    chargeBox.append(slider, label)
    rows.push(['Charge', chargeBox])
    const box = Object.assign(document.createElement('label'), { className: 'switch' })
    const check = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !battery.off })
    check.addEventListener('change', () => {
      if (check.checked) delete battery.off; else battery.off = true
      edited(); showProperties(battery.id)
    })
    box.append(check, document.createTextNode(check.checked ? 'On' : 'Off'))
    rows.push(['Switch', box])
    const used = assembly.battery() === battery
    const driver = assembly.powerDriver()
    rows.push(['Lead', !assembly.hasPi() ? 'Add a Servo Pi: the lead plugs into it by itself.'
      : !used ? 'Spare: only the first battery is plugged in. This one is just weight.'
      : driver ? `Plugged into ${title(assembly, driver.id)}'s Battery in. The driver powers the motors, and the Servo Pi through its 5V wire.`
      : 'Plugged into the Servo Pi\'s Power in.'])
  }

  function pinPicker(motor: Part, which: 'forward' | 'backward'): HTMLElement {
    const select = document.createElement('select')
    for (const n of GPIO) {
      const t = assembly.terminalFor(n)
      select.add(new Option(t ? `GPIO ${n} · ${CATALOG.driver.name} #${t.driver.id} ${t.channel} OUT${t.out}` : `GPIO ${n}`, String(n), false, motor.pins![which] === n))
    }
    select.addEventListener('change', () => { assembly.plugWire(motor, which, Number(select.value)); edited(); showProperties(motor.id) })
    return select
  }

  /** A pin picker for an LED's pin, or a Distance Sensor's trigger or echo pin. */
  function gpioPicker(part: Part, key: 'gpio' | 'trigger' | 'echo' | 'red' | 'green' | 'blue'): HTMLElement {
    const select = document.createElement('select')
    for (const n of GPIO) select.add(new Option(`GPIO ${n}`, String(n), false, part[key] === n))
    select.addEventListener('change', () => { part[key] = Number(select.value); edited(); showProperties(part.id) })
    return select
  }

  /** Redraws the Properties panel if it's open, e.g. after a wire moved; closes it if its part is gone or hidden. */
  function refresh(): void {
    if (panel.hidden || shownId === null) return
    if (find(assembly, shownId) && !tool.hiddenIds().includes(shownId)) showProperties(shownId)
    else panel.hidden = true
  }

  return { showProperties, refresh }

  function closeButton(): HTMLElement {
    const b = Object.assign(document.createElement('button'), { className: 'prop-close', textContent: '✕', title: 'Close (Esc)' })
    b.addEventListener('click', () => (panel.hidden = true))
    return b
  }
}

const find = (a: Assembly, id: number | null): Part | Wheel | undefined =>
  a.parts.find((p) => p.id === id) ?? a.wheels.find((w) => w.id === id)

/** "Gear Motor #3", "Wheel #5": the number tells apart parts of the same kind. */
function title(a: Assembly, id: number): string {
  const item = find(a, id)
  return `${item && 'type' in item ? CATALOG[item.type].name : item ? wheelName(item) : 'Wheel'} #${id}`
}

const mm = (m: number) => `${Math.round(m * 1000)} mm`
const grams = (kg: number) => `${Math.round(kg * 1000)} g`

import type { Assembly } from '../parts/assembly'
import { CATALOG } from '../parts/catalog'
import { BATTERIES, ELECTRIC, type BatteryType } from '../physics/config'
import { powerBudget, type PowerReading } from '../electricity/power'

/**
 * The power meter, floating over the 3D view (⚡ Power in the top bar shows or hides it).
 * Building: a power budget, meaning what the build would draw idle, driving and stalled, and how long the battery lasts each way.
 * Playing: live battery voltage, current, power, time left and what's using it.
 * Also holds the Unlimited power switch, for classes that want to skip batteries.
 */
export function createPowerMeter(assembly: Assembly) {
  const panel = document.getElementById('power-panel')!
  const toggle = document.getElementById('toggle-power')!
  let unlimited = false
  let last: PowerReading | null = null
  let lastDraw = 0

  toggle.classList.add('active')
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden
    toggle.classList.toggle('active', !panel.hidden)
    draw()
  })

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text })
  const name = (id: number) => { const p = assembly.parts.find((q) => q.id === id); return p ? `${CATALOG[p.type].name} #${id}` : `#${id}` }

  // The readings are redrawn a few times a second; the switch below them is made once, so clicks on it never get lost.
  const content = el('div', 'pm-content')
  const box = el('label', 'pm-unlimited')
  const check = Object.assign(document.createElement('input'), { type: 'checkbox' })
  check.addEventListener('change', () => { unlimited = check.checked; draw() })
  box.append(check, el('span', '', 'Unlimited power'), el('span', 'pm-hint', 'a perfect 6 V supply, no battery needed'))
  panel.replaceChildren(content, box)

  function draw(): void {
    if (panel.hidden) return
    const battery = assembly.battery()
    const type = battery?.type as BatteryType | undefined
    const head = el('div', 'pm-head')
    head.append(el('span', 'pm-title', '⚡ Power'), el('span', 'pm-battery', unlimited ? 'Unlimited' : type ? BATTERIES[type].name : 'No battery'))
    content.replaceChildren(head, ...(last ? live(last) : budget()))
  }

  /** Big voltage, and a battery bar showing the charge. */
  function gauge(volts: number, charge: number, sub: string): HTMLElement {
    const g = el('div', 'pm-gauge')
    const bar = el('div', 'pm-bar')
    const fill = el('div', `pm-fill ${charge > 0.5 ? 'good' : charge > 0.2 ? 'mid' : 'low'}`)
    fill.style.width = `${Math.round(charge * 100)}%`
    bar.append(fill)
    g.append(el('div', 'pm-volts', `${volts.toFixed(2)} V`), el('div', 'pm-charge', sub), bar)
    return g
  }

  function budget(): HTMLElement[] {
    const b = powerBudget(assembly)
    const out: HTMLElement[] = []
    if (!assembly.hasPi()) return [note('Add a Servo Pi: the battery, Motor Drivers and motors all connect to it.')]
    if (unlimited) out.push(gauge(6, 1, 'never runs down'))
    else if (!b.battery) return [note('No battery yet. Add a Battery Pack (Electronics): its lead plugs into the Servo Pi by itself.'), ...(b.direct ? [directNote(b.direct)] : [])]
    else out.push(gauge(b.volts, b.charge, `${Math.round(b.charge * 100)}% of ${b.capacityMah} mAh${b.battery.off ? ' · switched off' : ''}`))
    const table = el('div', 'pm-table')
    table.append(el('span', 'pm-th', 'Power budget'), el('span', 'pm-th', 'Current'), el('span', 'pm-th', 'Lasts'))
    for (const r of b.rows) {
      if (r.label !== 'Just the Servo Pi' && !b.motors) continue
      table.append(el('span', '', r.label), el('span', 'pm-num', amps(r.amps)), el('span', 'pm-num', unlimited ? '∞' : r.hours === null ? '–' : duration(r.hours * 3600)))
    }
    out.push(table)
    const [, half, full] = b.rows
    if (b.motors) out.push(note(`${b.motors} motor${b.motors === 1 ? '' : 's'} on Motor Drivers. 100% drives twice as fast as 50%, but drains the battery ${(full.amps / half.amps).toFixed(1)}× faster. Stuck (stalled) motors drain it fastest of all.`, 'pm-note soft'))
    if (b.direct) out.push(directNote(b.direct))
    if (b.battery?.off && !unlimited) out.push(note('The battery is switched off: turn it on in its Properties (right-click it).', 'pm-note warn'))
    const spares = assembly.parts.filter((p) => p.type.startsWith('battery') && p !== b.battery).length
    if (spares) out.push(note(`${spares} spare battery pack${spares === 1 ? ' is' : 's are'} just weight: only the first one is plugged in.`, 'pm-note soft'))
    return out
  }

  function live(r: PowerReading): HTMLElement[] {
    const out: HTMLElement[] = []
    if (r.state === 'no-battery') return [note('No battery: the Servo Pi is off, so your program can\'t run anything. Stop, then add a Battery Pack.', 'pm-note warn')]
    if (r.state === 'off') return [note('The battery is switched off, so the Servo Pi is off. Stop, then turn it on in its Properties.', 'pm-note warn')]
    out.push(gauge(r.volts, r.charge, r.state === 'unlimited' ? 'never runs down' : r.state === 'empty' ? 'flat' : `${Math.round(r.charge * 100)}% · ${r.usedMah.toFixed(1)} mAh used`))
    if (r.state === 'empty') return [...out, note('The battery is flat and the Servo Pi has shut down. Stop, then set its charge back up in its Properties.', 'pm-note warn')]
    const stats = el('div', 'pm-stats')
    for (const [label, value] of [['Current', amps(r.amps)], ['Power', `${r.watts.toFixed(1)} W`], ['Time left', r.timeLeft === null ? '∞' : duration(r.timeLeft)]]) {
      const s = el('div', 'pm-stat')
      s.append(el('span', 'pm-num big', value), el('span', 'pm-label', label))
      stats.append(s)
    }
    out.push(stats)
    const list = el('div', 'pm-loads')
    for (const l of r.loads) {
      const row = el('div', 'pm-load')
      const bar = el('div', 'pm-load-bar')
      bar.style.width = `${Math.min(100, (l.amps / 1.5) * 100)}%`
      bar.classList.add(l.kind)
      row.append(el('span', 'pm-load-name', name(l.id)), el('span', 'pm-num', amps(l.amps)), bar)
      list.append(row)
    }
    out.push(list)
    if (r.low) out.push(note(`⚠ Under-voltage: the battery sagged below ${ELECTRIC.piLowVolts} V. A real Pi glitches here. Try fewer motors pushing at once, or a Li-ion pack.`, 'pm-note warn'))
    return out
  }

  const note = (text: string, className = 'pm-note') => el('div', className, text)
  const directNote = (n: number) => note(`${n} motor${n === 1 ? ' is' : 's are'} wired straight to the Servo Pi's pins, not a Motor Driver.`, 'pm-note soft')

  return {
    /** Is Unlimited power on? */
    unlimited: () => unlimited,
    /** Turns Unlimited power on or off (opening a saved build). */
    setUnlimited(on: boolean): void { unlimited = check.checked = on; draw() },
    /** Every frame while playing (redraws a few times a second), or null when building. */
    update(reading: PowerReading | null): void {
      const now = performance.now()
      if (reading && last && now - lastDraw < 200) { last = reading; return }
      const changedMode = !!reading !== !!last
      last = reading
      if (reading || changedMode) { lastDraw = now; draw() }
    },
    /** The build changed: redraw the budget. */
    refresh: draw,
  }
}

const amps = (a: number) => (a < 1 ? `${Math.round(a * 1000)} mA` : `${a.toFixed(2)} A`)
function duration(seconds: number): string {
  if (!isFinite(seconds)) return '∞'
  if (seconds < 60) return `${Math.round(seconds)} s`
  const min = Math.round(seconds / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

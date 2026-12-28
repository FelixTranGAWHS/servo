import { ADD, type Frame, type Has, type Story, BASE_PARTS, onPlate, type PartOf, B, needs } from './story.ts'

// Server room: the build sits on a desk in a small room full of computers that heat it up, faster while they're busy (at
// times that change every run, so a timer can't win). A Temperature Sensor and a Fan on a Relay must keep it under 30 °C,
// without running the fan all the time (it wastes power and wears out).

/** The room starts at this (°C); above HOT the servers shut down; below COOL the fan isn't needed. */
export const SERVER = { start: 24, hot: 30, cool: 24 }
/** How fast the servers heat the room (°C/s): resting, and busy; how fast the fan cools it. */
const HEAT = { rest: 0.5, busy: 1.1, fan: 1.6 }
/** How long the story runs (s), and how long the fan may run while it's cool before it counts as always on (s). */
export const SERVER_TIME = 40
const WASTE_LIMIT = 4

export function serverRoom(rand = Math.random): Story {
  // Two busy spells, each 6–9 s long, somewhere in the run.
  const busy = [4 + rand() * 6, 22 + rand() * 6].map((t0) => ({ t0, t1: t0 + 6 + rand() * 3 }))
  const isBusy = (t: number) => busy.some((b) => t >= b.t0 && t < b.t1)
  let temp = SERVER.start, now = 0, peak = SERVER.start, wasted = 0, everFan = false

  return {
    title: 'Server room',
    brief: 'The computers heat the room. Keep it under 30 °C, but don’t run the fan all the time.',
    goals: [`Never over ${SERVER.hot} °C`, 'Fan off when it’s cool'],
    cast: [],
    stand: { kind: 'table', height: 0.75 },
    step(f: Frame) {
      const dt = f.t - now
      now = f.t
      if (f.fan) everFan = true
      if (f.fan && temp < SERVER.cool) wasted += dt
      // Heat from the servers, the fan's cooling, and a little leaking out toward the hall's 22 °C.
      temp += dt * ((isBusy(f.t) ? HEAT.busy : HEAT.rest) - (f.fan ? HEAT.fan : 0) - 0.04 * (temp - 22))
      temp = Math.max(18, temp)
      peak = Math.max(peak, temp)
    },
    status: () => [peak > SERVER.hot ? false : now >= SERVER_TIME ? true : null, wasted > WASTE_LIMIT ? false : now >= SERVER_TIME ? true : null],
    done: () => now >= SERVER_TIME,
    caption: (t) => `${temp.toFixed(1)} °C. ${peak > SERVER.hot ? 'Too hot: the servers shut down!' : isBusy(t) ? 'The servers are busy: heating up fast!' : 'The servers hum along.'}`,
    notes(has: Has) {
      const out: string[] = []
      if (!has.temp) out.push(ADD.temp)
      if (!has.fan) out.push(ADD.fan)
      if (has.fan && !has.relay) out.push(ADD.relay)
      if (now < SERVER_TIME) return out
      if (peak > SERVER.hot) out.push(everFan ? 'It got too hot. Turn the fan on sooner.' : 'The fan never came on.')
      if (wasted > WASTE_LIMIT) out.push(`The fan ran while it was cool. Turn it off below ${SERVER.cool + 1} °C or so.`)
      return out
    },
    climate: () => ({ temperature: temp, moisture: 0 }),
    solution: (part: PartOf) => {
      const ids = needs(part, ...([['temp'], ['relay']] as [string, number?][]))
      return {
        build: 'A Temperature Sensor, and a Fan on a Relay.',
        blocks: ids && (([sensor, relay]) => [B.forever(B.ifElse(B.compare('GT', B.temperature(sensor), B.num(26)), [B.relay(relay, 'on')], [B.relay(relay, 'off')]), B.wait(0.2))])(ids),
        parts: [...BASE_PARTS, onPlate('temp', 5, 30), onPlate('relay', 15, 30), { type: 'fan', box: [25, 2, 30, 5, 6, 5] }],
      }
    },
    pressing: () => false,
  }
}

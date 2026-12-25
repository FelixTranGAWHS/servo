// The Buzzers' beep, through the computer's speakers (the browser's Web Audio). One tone for every buzzer.
// Softer than a real buzzer on purpose: a triangle wave at A5 (880 Hz) is a gentle "boop", not a shrill alarm,
// and kept quiet because a class may have 30 of them going. (A real one is a harsh ~2300 Hz square wave.)
const TONE = { hz: 880, volume: 0.015 }

/** Returns a function to call each frame: true while any Buzzer is sounding. */
export function createBuzzerSound(): (on: boolean) => void {
  let audio: { ctx: AudioContext; gain: GainNode } | null = null
  let playing = false
  return (on) => {
    if (on === playing) return
    playing = on
    if (!audio) {
      if (!on) return
      const ctx = new AudioContext() // made on the first beep: Play was just clicked, so the browser lets it make sound
      const gain = ctx.createGain()
      gain.gain.value = 0
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = TONE.hz
      osc.connect(gain).connect(ctx.destination)
      osc.start()
      audio = { ctx, gain }
    }
    void audio.ctx.resume()
    audio.gain.gain.setTargetAtTime(on ? TONE.volume : 0, audio.ctx.currentTime, 0.01) // a short fade in and out, so it doesn't click
  }
}

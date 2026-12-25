// The Buzzers' beep, through the computer's speakers (the browser's Web Audio). One tone for every buzzer: real active
// buzzers all sound about the same. A square wave, like a buzzer's click-click-click, kept quiet: a class may have 30 of them.
const TONE = { hz: 2300, volume: 0.035 }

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
      osc.type = 'square'
      osc.frequency.value = TONE.hz
      osc.connect(gain).connect(ctx.destination)
      osc.start()
      audio = { ctx, gain }
    }
    void audio.ctx.resume()
    audio.gain.gain.setTargetAtTime(on ? TONE.volume : 0, audio.ctx.currentTime, 0.004) // a few-ms fade, so it doesn't click
  }
}

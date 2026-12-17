import type { Pendant } from '../panel/pendant'
import { TOOLS } from '../cnc/machine'

// Entirely synthesized locally and initialized only on a user gesture.
export function setupAudio(s: Pendant) {
  let audio: AudioContext | undefined
  let gain: GainNode, spin: OscillatorNode, teeth: OscillatorNode
  let noise: GainNode, filter: BiquadFilterNode
  let phase = 0
  let last = ''
  const sync = () => {
    if (!audio) return
    const rpm = Math.abs(s.actualRpm),
      audible = s.sound && !document.hidden && s.powered && !s.emergency
    const cutting = s.stock.cutting && rpm > 0 && s.running
    const stage =
      s.toolChange > 0 ? 1 + [0.29, 0.39, 0.48, 0.66, 0.75, 0.85].filter((t) => t <= s.toolChange).length : 0
    const key = [audible, rpm, s.modal.tool, cutting, s.modal.coolant, stage, s.auger].join()
    if (last === key) return
    last = key
    const t = audio.currentTime
    if (stage !== phase && stage && audible) {
      const impact = audio.createOscillator(),
        env = audio.createGain()
      impact.type = 'triangle'
      impact.frequency.setValueAtTime(stage === 3 || stage === 6 ? 880 : 215, t)
      impact.frequency.exponentialRampToValueAtTime(56, t + 0.11)
      env.gain.setValueAtTime(0.075, t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
      impact.connect(env).connect(audio.destination)
      impact.start(t)
      impact.stop(t + 0.17)
    }
    phase = stage
    filter.frequency.setTargetAtTime(
      cutting ? (s.stock.blank.material === 'steel' ? 3600 : 2100) : s.modal.coolant ? 1200 : 190,
      t,
      0.04,
    )
    noise.gain.setTargetAtTime(
      audible ? (cutting ? 0.055 : s.modal.coolant ? 0.023 : stage || s.auger ? 0.014 : 0) : 0,
      t,
      0.035,
    )
    gain.gain.setTargetAtTime(audible && rpm ? (cutting ? 0.027 : 0.013) : 0, t, 0.05)
    spin.frequency.setTargetAtTime(46 + (rpm / 60) * 2, t, 0.16)
    const flutes = TOOLS[s.modal.tool - 1]?.flutes ?? 1
    teeth.frequency.setTargetAtTime((rpm / 60) * (cutting ? flutes : 1), t, 0.16)
  }
  const click = (e: Event) => {
    if (!s.sound || !window.AudioContext) return
    if (!audio) {
      audio = new AudioContext()
      const bed = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate)
      const samples = bed.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      const source = audio.createBufferSource()
      source.buffer = bed
      source.loop = true
      filter = audio.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 1.75
      noise = audio.createGain()
      noise.gain.value = 0
      source.connect(filter).connect(noise).connect(audio.destination)
      source.start()
      gain = audio.createGain()
      gain.gain.value = 0
      gain.connect(audio.destination)
      spin = audio.createOscillator()
      teeth = audio.createOscillator()
      spin.type = 'triangle'
      for (const osc of [spin, teeth]) {
        osc.connect(gain)
        osc.start()
      }
    }
    if (audio.state === 'suspended') void audio.resume()
    sync()
    if (!(e.target instanceof Element && e.target.closest('.metal-face button'))) return
    const tick = audio.createOscillator(),
      env = audio.createGain(),
      t = audio.currentTime
    tick.type = 'triangle'
    tick.frequency.value = 1300
    tick.frequency.exponentialRampToValueAtTime(80, t + 0.037)
    env.gain.value = 0.115
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.042)
    tick.connect(env).connect(audio.destination)
    tick.start(t)
    tick.stop(t + 0.045)
  }
  const unsubscribe = s.subscribe(sync)
  window.addEventListener('click', click)
  document.addEventListener('visibilitychange', sync)
  return () => {
    window.removeEventListener('click', click)
    document.removeEventListener('visibilitychange', sync)
    unsubscribe()
    void audio?.close()
  }
}

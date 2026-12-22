import type { Pendant } from '../panel/pendant'
import { toolEvents } from '../cnc/realism'
import { TOOLS } from '../cnc/machine'

// CC0, soundsofscienceupf, https://freesound.org/people/soundsofscienceupf/sounds/460830/
// A short crossfaded loop from the recording sits under the machine voices.
import recording from './cnc-bed.mp3'

export function setupAudio(s: Pendant) {
  let audio: AudioContext | undefined
  let motor: AudioBufferSourceNode | undefined, motorGain: GainNode
  let gain: GainNode, spin: OscillatorNode, teeth: OscillatorNode
  let noise: GainNode, filter: BiquadFilterNode
  let servo: OscillatorNode, ring: OscillatorNode
  let pumpGain: GainNode, servoGain: GainNode, ringGain: GainNode, hiss: GainNode
  let wasPowered = s.powered,
    homing = false
  let phase = 0
  let last = ''
  const sync = () => {
    if (!audio) return
    const rpm = Math.abs(s.actualRpm),
      audible = s.sound && !document.hidden && s.powered && !s.emergency
    const cutting = s.stock.cutting && rpm > 0 && s.running
    const stage =
      s.toolChange > 0 ? 1 + [0.29, 0.39, 0.48, 0.66, 0.75, 0.85].filter((t) => t <= s.toolChange).length : 0
    const purging = toolEvents(s.toolChange).purge || s.realism.airTime > 0
    const home = s.runKind === 'home' && s.running
    const travel = s.running && (home || s.segment?.kind === 'rapid' || s.segment?.kind === 'feed')
    const load = cutting ? Math.min(1.5, s.dynamics.current.load / 100) : 0
    const key = [
      audible,
      home,
      travel,
      s.feed,
      load,
      s.chatter,
      purging,
      rpm,
      s.modal.tool,
      cutting,
      s.modal.coolant,
      stage,
      s.auger,
    ].join()
    if (last === key) return
    last = key
    const t = audio.currentTime
    motorGain.gain.setTargetAtTime(
      audible && rpm ? 0.11 + Math.min(0.08, rpm / 120000) + load * 0.075 : 0,
      t,
      0.065,
    )
    motor?.playbackRate.setTargetAtTime(0.58 + Math.min(1.13, rpm / 14500), t, 0.12)
    const opened = audible && purging
    hiss.gain.setTargetAtTime(opened ? 0.048 : 0, t, opened ? 0.009 : 0.06)
    pumpGain.gain.setTargetAtTime(audible && s.modal.coolant ? 0.019 : 0, t, 0.115)
    servoGain.gain.setTargetAtTime(audible && travel ? 0.011 : 0, t, 0.04)
    servo.frequency.setTargetAtTime((home ? 195 : 105) + Math.min(890, s.feed * 0.024), t, 0.025)
    ringGain.gain.setTargetAtTime(audible ? s.chatter * 0.024 : 0, t, 0.03)
    ring.frequency.setTargetAtTime(730 + rpm * 0.055 + load * 135, t, 0.04)
    if (audible && ((!wasPowered && s.powered) || (homing && !home && s.homed))) {
      const relay = audio.createOscillator(),
        env = audio.createGain()
      relay.frequency.value = wasPowered ? 550 : 92
      relay.frequency.exponentialRampToValueAtTime(wasPowered ? 370 : 295, t + 0.22)
      env.gain.setValueAtTime(0.032, t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
      relay.connect(env).connect(audio.destination)
      relay.start(t)
      relay.stop(t + 0.28)
    }
    wasPowered = s.powered
    homing = home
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
      cutting
        ? { steel: 3600, aluminum: 2100, stainless: 2900, brass: 4500 }[s.stock.blank.material] + load * 700
        : s.modal.coolant
          ? 1200
          : 190,
      t,
      0.04,
    )
    noise.gain.setTargetAtTime(
      audible ? (cutting ? 0.036 + load * 0.044 : s.modal.coolant ? 0.023 : stage || s.auger ? 0.014 : 0) : 0,
      t,
      0.035,
    )
    gain.gain.setTargetAtTime(audible && rpm ? (cutting ? 0.022 + 0.016 * load : 0.013) : 0, t, 0.05)
    spin.frequency.setTargetAtTime(46 + (rpm / 60) * 2, t, 0.16)
    const flutes = TOOLS[s.modal.tool - 1]?.flutes ?? 1
    teeth.frequency.setTargetAtTime((rpm / 60) * (cutting ? flutes : 1), t, 0.16)
  }
  const click = (e: Event) => {
    if (!s.sound || !window.AudioContext) return
    if (!audio) {
      audio = new AudioContext()
      const context = audio
      motorGain = context.createGain()
      motorGain.gain.value = 0
      motorGain.connect(context.destination)
      void fetch(recording)
        .then((response) => response.arrayBuffer())
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => {
          if (context.state === 'closed') return
          motor = context.createBufferSource()
          motor.buffer = buffer
          motor.loop = true
          motor.connect(motorGain)
          motor.start()
          last = ''
          sync()
        })
        .catch(() => {
          /* Retain the synthesized voices when decoding is unavailable. */
        })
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
      const jet = audio.createBiquadFilter()
      jet.type = 'highpass'
      jet.frequency.value = 2600
      hiss = audio.createGain()
      hiss.gain.value = 0
      source.connect(jet).connect(hiss).connect(audio.destination)
      const voice = (frequency: number, type: OscillatorType) => {
        const tone = audio!.createOscillator(),
          level = audio!.createGain()
        tone.type = type
        tone.frequency.value = frequency
        level.gain.value = 0
        tone.connect(level).connect(audio!.destination)
        tone.start()
        return [tone, level] as const
      }
      ;[, pumpGain] = voice(118, 'triangle')
      ;[servo, servoGain] = voice(230, 'sine')
      ;[ring, ringGain] = voice(980, 'triangle')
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

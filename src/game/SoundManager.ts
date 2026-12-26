/** Every sound is made on the spot with the Web Audio API. There are no audio files. */

export type SoundName =
  | 'coin' | 'thud' | 'knock' | 'pop' | 'happy' | 'buzz' | 'whoosh' | 'strike' | 'putt' | 'cup' | 'splash'
  | 'horn' | 'plane' | 'flap' | 'thwack' | 'bounce' | 'glass' | 'net' | 'whistle' | 'applause' | 'clack' | 'rifle' | 'shotgun' | 'shatter' | 'fanfare' | 'gate' | 'thunder'

export interface Ambience {
  /** Each 0 to 1. */
  waves: number
  wind: number
  birds: number
  lapping: number
  crickets: number
  rain: number
  /** Jet ski engine, or null when there is none. */
  engine: number | null
}

const STORE = 'grand-estate:sound'
/** The least time between two of the same sound, in seconds. */
const GAP: Partial<Record<SoundName, number>> = { coin: 0.35, thud: 0.09, knock: 0.09, pop: 0.08, happy: 2.5, buzz: 2.5, flap: 0.5, bounce: 0.05 }
const VOICES = 26

interface Loop {
  gain: GainNode
  level: number
}

export class SoundManager {
  volume = 0.7
  muted = false
  private context: AudioContext | null = null
  private out!: GainNode
  private echo!: GainNode
  private white!: AudioBuffer
  private pink!: AudioBuffer
  private loops: Record<'waves' | 'wind' | 'lapping' | 'rain' | 'engine', Loop> | null = null
  private motor: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode } | null = null
  private readonly last = new Map<SoundName, number>()
  private voices = 0
  private nextBird = 0
  private nextCricket = 0
  private readonly abort = new AbortController()

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}')
      if (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) this.volume = saved.volume
      this.muted = saved.muted === true
    } catch {
      // Defaults are fine.
    }
    // Browsers only allow sound after the player does something.
    const options = { signal: this.abort.signal, capture: true }
    for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, () => this.unlock(), options)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend()
      else void this.context?.resume()
    }, { signal: this.abort.signal })
  }

  private unlock(): void {
    if (!this.context) this.start()
    if (this.context && this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  private start(): void {
    if (typeof AudioContext === 'undefined') return
    const c = (this.context = new AudioContext())
    this.out = c.createGain()
    this.out.gain.value = this.muted ? 0 : this.volume
    const limit = c.createDynamicsCompressor()
    limit.threshold.value = -12
    this.out.connect(limit).connect(c.destination)
    const noise = (pink: boolean) => {
      const buffer = c.createBuffer(1, c.sampleRate * 4, c.sampleRate)
      const data = buffer.getChannelData(0)
      const b = [0, 0, 0]
      for (let i = 0; i < data.length; i++) {
        const w = Math.random() * 2 - 1
        if (!pink) data[i] = w
        else {
          b[0] = 0.99765 * b[0] + w * 0.099046
          b[1] = 0.963 * b[1] + w * 0.2965164
          b[2] = 0.57 * b[2] + w * 1.0526913
          data[i] = (b[0] + b[1] + b[2] + w * 0.1848) * 0.2
        }
      }
      return buffer
    }
    this.white = noise(false)
    this.pink = noise(true)
    // A short outdoor echo for gunshots.
    this.echo = c.createGain()
    const delay = c.createDelay(1)
    delay.delayTime.value = 0.27
    const back = c.createGain()
    back.gain.value = 0.42
    const dull = c.createBiquadFilter()
    dull.type = 'lowpass'
    dull.frequency.value = 1100
    this.echo.connect(delay).connect(dull).connect(back).connect(delay)
    dull.connect(this.out)

    const loop = (type: BiquadFilterType, frequency: number, swell: number, depth: number): Loop => {
      const source = c.createBufferSource()
      source.buffer = this.pink
      source.loop = true
      const filter = c.createBiquadFilter()
      filter.type = type
      filter.frequency.value = frequency
      const gain = c.createGain()
      gain.gain.value = 0
      const surge = c.createGain()
      surge.gain.value = 1 - depth
      const lfo = c.createOscillator()
      lfo.frequency.value = swell
      const amount = c.createGain()
      amount.gain.value = depth
      lfo.connect(amount).connect(surge.gain)
      source.connect(filter).connect(surge).connect(gain).connect(this.out)
      source.start(0, Math.random() * 3)
      lfo.start()
      return { gain, level: 0 }
    }
    const engine = c.createGain()
    engine.gain.value = 0
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 420
    const [a, b] = [c.createOscillator(), c.createOscillator()]
    a.type = 'sawtooth'
    b.type = 'square'
    a.connect(filter)
    b.connect(filter).connect(engine).connect(this.out)
    a.start()
    b.start()
    this.motor = { a, b, filter }
    this.loops = { waves: loop('lowpass', 620, 0.11, 0.45), wind: loop('bandpass', 480, 0.07, 0.4), lapping: loop('bandpass', 900, 0.6, 0.45), rain: loop('highpass', 1500, 0.05, 0.15), engine: { gain: engine, level: 0 } }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume))
    this.muted = this.volume === 0
    this.keep()
  }

  toggleMute(): void {
    this.muted = !this.muted
    if (!this.muted && this.volume === 0) this.volume = 0.5
    this.keep()
  }

  private keep(): void {
    if (this.context) this.out.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, 0.03)
    try {
      localStorage.setItem(STORE, JSON.stringify({ volume: this.volume, muted: this.muted }))
    } catch {
      // The setting lasts until the page closes.
    }
  }

  // ---- Voices ----

  /** Free a voice's nodes when it ends. */
  private track(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    this.voices++
    source.onended = () => {
      this.voices--
      source.disconnect()
      for (const n of nodes) n.disconnect()
    }
  }

  private tone(from: number, to: number, start: number, length: number, level: number, type: OscillatorType = 'sine', attack = 0.004): void {
    const c = this.context!
    const t = c.currentTime + start
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(level, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.out)
    o.start(t)
    o.stop(t + length + 0.02)
    this.track(o, [g])
  }

  private hiss(type: BiquadFilterType, from: number, to: number, start: number, length: number, level: number, q = 0.8, attack = 0.003, echo = false): void {
    const c = this.context!
    const t = c.currentTime + start
    const s = c.createBufferSource()
    s.buffer = this.white
    const f = c.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + length)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(level, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.out)
    if (echo) g.connect(this.echo)
    s.start(t, Math.random() * 3)
    s.stop(t + length + 0.02)
    this.track(s, [f, g])
  }

  private brass(note: number, start: number, length: number, level: number): void {
    for (const [ratio, share] of [[1, 1], [1.004, 0.7], [2, 0.25]]) this.tone(note * ratio, note * ratio, start, length, level * share, 'sawtooth', 0.04)
  }

  /** Level is 0 to 1, for things that happen far away. */
  play(name: SoundName, level = 1): void {
    const c = this.context
    if (!c || c.state !== 'running' || this.muted || this.voices > VOICES || level < 0.02) return
    const now = c.currentTime
    if (now - (this.last.get(name) ?? -9) < (GAP[name] ?? 0)) return
    this.last.set(name, now)
    const v = level
    switch (name) {
      case 'coin':
        this.tone(988, 988, 0, 0.09, 0.1 * v, 'triangle')
        this.tone(1319, 1319, 0.075, 0.28, 0.12 * v, 'triangle')
        break
      case 'thud':
        this.tone(110, 46, 0, 0.2, 0.42 * v)
        this.hiss('lowpass', 500, 120, 0, 0.14, 0.3 * v)
        break
      case 'knock':
        this.tone(420, 260, 0, 0.09, 0.26 * v, 'triangle')
        this.tone(980, 700, 0, 0.035, 0.12 * v, 'square')
        break
      case 'pop':
        this.tone(320, 720, 0, 0.09, 0.22 * v)
        break
      case 'happy':
        ;[784, 988, 1175].forEach((f, i) => this.tone(f, f, i * 0.07, 0.3, 0.05 * v))
        break
      case 'buzz':
        this.tone(148, 118, 0, 0.26, 0.06 * v, 'square')
        break
      case 'whoosh':
        this.hiss('bandpass', 500, 2600, 0, 0.24, 0.32 * v, 1.4, 0.13)
        break
      case 'strike':
        this.tone(2500, 1700, 0, 0.13, 0.17 * v, 'triangle', 0.001)
        this.tone(5200, 4100, 0, 0.05, 0.09 * v, 'square', 0.001)
        this.hiss('highpass', 2500, 1800, 0, 0.05, 0.4 * v)
        break
      case 'putt':
        this.tone(1150, 800, 0, 0.05, 0.2 * v, 'triangle', 0.001)
        break
      case 'cup':
        ;[0, 0.09, 0.16, 0.21, 0.25].forEach((t, i) => this.tone(640 - i * 35, 380, t, 0.07, (0.24 - i * 0.035) * v, 'triangle', 0.001))
        break
      case 'splash':
        this.hiss('bandpass', 1500, 380, 0, 0.6, 0.55 * v, 0.6, 0.01)
        this.tone(260, 700, 0.12, 0.12, 0.08 * v)
        this.tone(330, 820, 0.24, 0.1, 0.06 * v)
        break
      case 'horn':
        for (const f of [147, 185, 220]) this.tone(f, f, 0, 1.5, 0.11 * v, 'sawtooth', 0.09)
        break
      case 'plane':
        for (const f of [92, 95]) this.tone(f * 1.25, f * 0.8, 0, 3.4, 0.07 * v, 'sawtooth', 1.2)
        this.hiss('lowpass', 700, 240, 0, 3.2, 0.2 * v, 0.5, 1.2)
        break
      case 'flap':
        ;[0, 0.07, 0.15].forEach((t) => this.hiss('bandpass', 700, 260, t, 0.09, 0.3 * v, 0.9))
        break
      case 'thwack':
        this.tone(540, 190, 0, 0.09, 0.42 * v, 'triangle', 0.001)
        this.hiss('bandpass', 1900, 900, 0, 0.05, 0.4 * v)
        break
      case 'bounce':
        this.tone(230, 120, 0, 0.07, 0.24 * v, 'sine', 0.001)
        break
      case 'glass':
        this.tone(310, 175, 0, 0.2, 0.32 * v, 'triangle', 0.001)
        this.tone(1240, 1100, 0, 0.16, 0.07 * v)
        break
      case 'net':
        this.hiss('lowpass', 900, 240, 0, 0.16, 0.34 * v)
        break
      case 'whistle':
        for (const f of [2350, 2440]) this.tone(f, f * 1.02, 0, 0.32, 0.07 * v, 'sine', 0.02)
        break
      case 'applause':
        for (let i = 0; i < 14; i++) this.hiss('bandpass', 1100 + Math.random() * 1300, 900, i * 0.085 + Math.random() * 0.06, 0.07, (0.16 + Math.random() * 0.1) * v * Math.min(1, (15 - i) / 6), 1.2)
        break
      case 'clack':
        this.tone(700, 240, 0, 0.05, 0.3 * v, 'square', 0.001)
        this.hiss('bandpass', 900, 2200, 0.03, 0.2, 0.2 * v, 2)
        break
      case 'rifle':
        this.hiss('highpass', 1600, 500, 0, 0.09, 0.95 * v, 0.5, 0.001, true)
        this.hiss('lowpass', 1500, 90, 0, 0.55, 0.8 * v, 0.5, 0.001, true)
        this.tone(170, 42, 0, 0.3, 0.6 * v, 'sine', 0.001)
        break
      case 'thunder':
        this.hiss('lowpass', 900, 60, 0, 0.5, 0.5 * v, 0.4, 0.01, true)
        this.hiss('lowpass', 260, 45, 0.15, 3.2, 0.9 * v, 0.5, 0.25, true)
        break
      case 'shotgun':
        this.hiss('lowpass', 2600, 70, 0, 0.75, 1 * v, 0.4, 0.001, true)
        this.tone(105, 32, 0, 0.5, 0.85 * v, 'sine', 0.001)
        break
      case 'shatter':
        for (let i = 0; i < 9; i++) this.tone(2400 + Math.random() * 3600, 1900, Math.random() * 0.13, 0.07 + Math.random() * 0.12, 0.05 * v, 'triangle', 0.001)
        this.hiss('highpass', 3400, 5200, 0, 0.13, 0.26 * v)
        break
      case 'gate':
        this.tone(880, 880, 0, 0.1, 0.12 * v, 'triangle')
        this.tone(1175, 1175, 0.08, 0.16, 0.12 * v, 'triangle')
        break
      case 'fanfare':
        ;([[392, 0, 0.17], [392, 0.18, 0.1], [392, 0.29, 0.1], [523, 0.4, 0.32], [659, 0.73, 0.32], [784, 1.06, 0.85]] as const).forEach(([f, t, l]) => this.brass(f, t, l, 0.09 * v))
        break
    }
  }

  // ---- Background ----

  /** Set the mix for where the camera is. Called every frame. */
  ambience(mix: Ambience): void {
    const c = this.context
    if (!c || !this.loops || c.state !== 'running') return
    const now = c.currentTime
    const set = (loop: Loop, level: number) => {
      if (Math.abs(level - loop.level) < 0.004) return
      loop.level = level
      loop.gain.gain.setTargetAtTime(level, now, 0.5)
    }
    set(this.loops.waves, mix.waves * 0.5)
    set(this.loops.wind, mix.wind * 0.3)
    set(this.loops.lapping, mix.lapping * 0.3)
    set(this.loops.rain, mix.rain * 0.4)
    const speed = mix.engine
    if (this.motor && speed !== null) {
      this.motor.a.frequency.setTargetAtTime(46 + speed * 74, now, 0.08)
      this.motor.b.frequency.setTargetAtTime(23 + speed * 37, now, 0.08)
      this.motor.filter.frequency.setTargetAtTime(320 + speed * 1100, now, 0.08)
    }
    const hum = speed === null ? 0 : 0.05 + speed * 0.08
    if (Math.abs(hum - this.loops.engine.level) > 0.002) {
      this.loops.engine.level = hum
      this.loops.engine.gain.gain.setTargetAtTime(hum, now, 0.12)
    }
    if (this.muted) return
    if (mix.birds > 0.05 && now > this.nextBird) {
      this.nextBird = now + (1.4 + Math.random() * 5) / (0.4 + mix.birds)
      const note = 2300 + Math.random() * 1900
      const trills = 1 + Math.floor(Math.random() * 4)
      for (let i = 0; i < trills; i++) this.tone(note * (1 + Math.random() * 0.12), note * (0.82 + Math.random() * 0.5), i * 0.11, 0.09, 0.035 * mix.birds, 'sine', 0.012)
    }
    if (mix.crickets > 0.05 && now > this.nextCricket) {
      this.nextCricket = now + 0.7 + Math.random() * 1.1
      for (let i = 0; i < 4; i++) this.tone(4300, 4250, i * 0.045, 0.03, 0.014 * mix.crickets, 'sine', 0.006)
    }
  }

  dispose(): void {
    this.abort.abort()
    void this.context?.close()
    this.context = null
  }
}

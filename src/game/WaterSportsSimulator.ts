import type { Medal } from './SailingSimulator'

/** A jet ski run through the slalom gates, in map tiles and seconds. */

/** Gates are ridden in the order they were placed, in either direction. */
export interface Gate {
  x: number
  z: number
  /** Unit vector from the middle to the right-hand buoy. */
  ax: number
  az: number
}

export interface Ramp {
  x: number
  z: number
  /** Unit vector pointing up the slope. */
  ux: number
  uz: number
}

export interface Lagoon {
  /** Whether a jet ski can float here. */
  openAt(x: number, z: number): boolean
}

export type SkiEvent = 'start' | 'gate' | 'finish' | 'jump' | 'land' | 'bump'

export const MIN_GATES = 2
export const GATE_HALF = 1.3
const TOP_SPEED = 7
const BOOST_SPEED = 10
const RAMP_HALF_WIDTH = 0.6
const RAMP_HALF_LENGTH = 1
const RAMP_HEIGHT = 0.55
const GRAVITY = 7
/** Seconds taken off the clock for each jump during a run. */
export const JUMP_BONUS = 1

export interface SkiInput {
  /** -1 left to 1 right. */
  steer: number
  /** -1 brake to 1 throttle. */
  throttle: number
  boost: boolean
}

export function runLength(gates: Gate[]): number {
  return gates.slice(1).reduce((sum, g, i) => sum + Math.hypot(g.x - gates[i].x, g.z - gates[i].z), 0)
}

/** Medal times for a course. */
export function parTimes(gates: Gate[]): { gold: number; silver: number; bronze: number } {
  const length = runLength(gates)
  const turns = Math.max(0, gates.length - 2) * 0.25
  return { gold: length / 6.4 + turns + 0.5, silver: length / 5 + turns + 1, bronze: length / 3.4 + turns + 3 }
}

export class WaterSportsSimulator {
  x: number
  z: number
  /** Height above the water. */
  y = 0
  heading: number
  speed = 0
  /** Lean into the turn, -1 to 1. */
  lean = 0
  /** Boost left, 0 to 1. */
  energy = 1
  boosting = false
  jumps = 0
  /** Seconds on the clock, or null before the first gate. */
  time: number | null = null
  next = 0
  readonly gates: Gate[]
  readonly par: { gold: number; silver: number; bronze: number }
  private rise = 0
  private readonly ramps: Ramp[]
  private readonly lagoon: Lagoon
  private bumped = 0

  constructor(start: { x: number; z: number; heading: number }, lagoon: Lagoon, gates: Gate[], ramps: Ramp[]) {
    this.x = start.x
    this.z = start.z
    this.heading = start.heading
    this.lagoon = lagoon
    this.gates = gates.length >= MIN_GATES ? gates : []
    this.ramps = ramps
    this.par = parTimes(this.gates)
  }

  get airborne(): boolean {
    return this.y > 0
  }

  get finished(): boolean {
    return this.gates.length > 0 && this.next >= this.gates.length
  }

  get medal(): Medal {
    if (!this.finished || this.time === null) return null
    const { gold, silver, bronze } = this.par
    return this.time <= gold ? 'gold' : this.time <= silver ? 'silver' : this.time <= bronze ? 'bronze' : null
  }

  step(dt: number, { steer, throttle, boost }: SkiInput): SkiEvent[] {
    const events: SkiEvent[] = []
    if (this.time !== null && !this.finished) this.time += dt
    this.bumped = Math.max(0, this.bumped - dt)

    this.boosting = boost && this.energy > 0 && throttle > 0
    this.energy = Math.max(0, Math.min(1, this.energy + (this.boosting ? -dt / 1.8 : dt / 7)))
    if (!this.airborne) {
      const top = this.boosting ? BOOST_SPEED : TOP_SPEED
      const goal = throttle > 0 ? top : throttle < 0 ? -1.2 : 0
      const rate = throttle > 0 ? (this.boosting ? 9 : 5) : throttle < 0 ? 8 : 2.4
      this.speed += Math.sign(goal - this.speed) * Math.min(Math.abs(goal - this.speed), rate * dt)
      // Hard turns scrub speed, and a ski with no way on barely steers.
      const grip = Math.max(throttle > 0 ? 0.4 : 0, Math.min(1, Math.abs(this.speed) / 2.5))
      this.heading += steer * 2.3 * grip * Math.sign(this.speed || 1) * dt * (this.boosting ? 0.8 : 1)
      if (this.speed > 4.5) this.speed -= Math.abs(steer) * 1.6 * dt
    }
    this.lean += (steer * Math.min(1, Math.abs(this.speed) / 4) - this.lean) * (1 - Math.exp(-dt * 7))

    const from = { x: this.x, z: this.z }
    const x = this.x + Math.cos(this.heading) * this.speed * dt
    const z = this.z + Math.sin(this.heading) * this.speed * dt
    if (this.lagoon.openAt(x, z)) {
      this.x = x
      this.z = z
    } else {
      if (!this.bumped) events.push('bump')
      this.bumped = 1
      this.speed *= -0.35
      if (Math.abs(this.speed) < 0.4) this.speed = -0.8
    }

    if (this.airborne || this.rise > 0) {
      this.rise -= GRAVITY * dt
      this.y += this.rise * dt
      if (this.y <= 0) {
        this.y = this.rise = 0
        events.push('land')
      }
    } else this.climb(events)
    this.passGates(from, events)
    return events
  }

  private climb(events: SkiEvent[]): void {
    for (const r of this.ramps) {
      const dx = this.x - r.x
      const dz = this.z - r.z
      const along = dx * r.ux + dz * r.uz
      const across = dx * -r.uz + dz * r.ux
      if (Math.abs(along) > RAMP_HALF_LENGTH || Math.abs(across) > RAMP_HALF_WIDTH) continue
      const uphill = Math.cos(this.heading) * r.ux + Math.sin(this.heading) * r.uz
      if (uphill < 0.5 || this.speed < 2.5) {
        // The side or the back of a ramp is a wall.
        if (!this.bumped) events.push('bump')
        this.bumped = 1
        this.speed = Math.min(this.speed, 1.5)
        const push = Math.sign(uphill < 0.5 && along > 0 ? 1 : -1) * 0.06
        this.x += r.ux * push
        this.z += r.uz * push
        return
      }
      if (along < 0.55) return
      this.y = RAMP_HEIGHT
      this.rise = 1.2 + this.speed * 0.26
      this.jumps++
      this.energy = Math.min(1, this.energy + 0.35)
      if (this.time !== null && !this.finished) this.time = Math.max(0, this.time - JUMP_BONUS)
      events.push('jump')
      return
    }
  }

  private passGates(from: { x: number; z: number }, events: SkiEvent[]): void {
    const gate = this.gates[this.next]
    if (!gate) return
    // Signed distance either side of the line between the buoys.
    const side = (p: { x: number; z: number }) => (p.x - gate.x) * -gate.az + (p.z - gate.z) * gate.ax
    const a = side(from)
    const b = side(this)
    if (a === b || Math.sign(a) === Math.sign(b)) return
    const f = a / (a - b)
    const along = (from.x + (this.x - from.x) * f - gate.x) * gate.ax + (from.z + (this.z - from.z) * f - gate.z) * gate.az
    if (Math.abs(along) > GATE_HALF + 0.1) return
    if (this.next === 0) this.time = 0
    this.next++
    events.push(this.next === 1 ? 'start' : this.finished ? 'finish' : 'gate')
  }
}

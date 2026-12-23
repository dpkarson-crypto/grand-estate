import { BOATS, turnTo } from './MarinaManager'
import type { BoatKind } from './MarinaManager'
import { GRID } from './types'

/** World speed of one knot, in tiles/s. */
export const KNOT = 0.32
export const MIN_BUOYS = 3
const GATE_RADIUS = 1.7
/** Closer to the wind than this, the sails only flap. */
export const NO_GO_DEG = 35
export const MIN_BOOM = 5
export const MAX_BOOM = 90
const DEG = Math.PI / 180

/** The only view of the world that sailing needs. */
export interface Sea {
  /** Water depth at a point. Zero or less is land. */
  depthAt(x: number, z: number): number
  /** Piers, slips and other solid things in the water. */
  blockedAt(x: number, z: number): boolean
}

export interface Helm {
  /** -1 is left, 1 is right. */
  rudder: number
  /** 1 hauls the sail in, -1 lets it out. */
  trim: number
}

export type Medal = 'gold' | 'silver' | 'bronze' | null
export type SailEvent = 'aground' | 'bump' | 'start' | 'gate' | 'finish'

/** Share of full speed at each angle off the wind, in degrees. A beam reach is quickest. */
const POLAR: [number, number][] = [[0, 0], [NO_GO_DEG, 0], [45, 0.6], [60, 0.8], [90, 1], [120, 0.92], [150, 0.74], [180, 0.6]]

export function polar(angleDeg: number): number {
  for (let i = 1; i < POLAR.length; i++) {
    const [a, from] = POLAR[i - 1]
    const [b, to] = POLAR[i]
    if (angleDeg <= b) return from + ((to - from) * (angleDeg - a)) / (b - a)
  }
  return POLAR[POLAR.length - 1][1]
}

/** Best boom angle for a wind angle: hauled in when close to the wind, let out when running. */
export const bestBoom = (angleDeg: number) => 10 + Math.max(0, Math.min(1, (angleDeg - 40) / 130)) * 75

export function pointOfSail(angleDeg: number): string {
  if (angleDeg < NO_GO_DEG) return 'In irons'
  if (angleDeg < 60) return 'Close hauled'
  if (angleDeg < 80) return 'Close reach'
  if (angleDeg < 110) return 'Beam reach'
  return angleDeg < 160 ? 'Broad reach' : 'Running'
}

/** Slowly shifting wind. Headings point the way the wind blows toward. */
export class Wind {
  toward: number
  knots = 12
  private time: number
  private readonly base: number

  constructor(random: () => number = Math.random) {
    this.base = this.toward = random() * Math.PI * 2
    this.time = random() * 100
  }

  step(dt: number): void {
    this.time += dt
    this.toward = this.base + 0.3 * Math.sin(this.time * 0.021) + 0.12 * Math.sin(this.time * 0.09)
    this.knots = 12.5 + 3 * Math.sin(this.time * 0.05) + 1.5 * Math.sin(this.time * 0.23)
  }
}

export interface Race {
  gates: { x: number; z: number }[]
  /** Index of the next gate. */
  next: number
  /** Seconds since the first gate, or null before the start. */
  time: number | null
  finished: boolean
  medal: Medal
  par: { gold: number; silver: number; bronze: number }
}

/** Wind, sail trim, steering, grounding and the regatta clock for one boat. */
export class SailingSimulator {
  readonly kind: BoatKind
  readonly race: Race | null
  x: number
  z: number
  heading: number
  /** Boat speed in knots. */
  speed = 0
  rudder = 0
  /** Angle of the boom off the centreline, in degrees. */
  boom = 45
  aground = false
  private readonly sea: Sea
  private readonly wind: Wind

  constructor(kind: BoatKind, start: { x: number; z: number; heading: number }, sea: Sea, wind: Wind, buoys: { x: number; z: number }[] = []) {
    this.kind = kind
    this.x = start.x
    this.z = start.z
    this.heading = start.heading
    this.sea = sea
    this.wind = wind
    this.boom = bestBoom(this.windAngle)
    this.race = buoys.length >= MIN_BUOYS ? newRace(buoys, kind, wind) : null
  }

  /** Degrees between the bow and where the wind comes from. 0 is head to wind. */
  get windAngle(): number {
    return Math.abs(turnTo(this.heading, this.wind.toward + Math.PI)) / DEG
  }

  /** How well the sail is trimmed for the current angle, 0 to 1. */
  get trimQuality(): number {
    return Math.max(0, 1 - ((this.boom - bestBoom(this.windAngle)) / 42) ** 2)
  }

  /** Share of the wind's full drive in use, 0 to 1. */
  get efficiency(): number {
    return polar(this.windAngle) * this.trimQuality
  }

  /** 1 when the wind pushes the sail to the boat's right, -1 to its left. */
  get sailSide(): number {
    return turnTo(this.heading, this.wind.toward) > 0 ? 1 : -1
  }

  step(dt: number, helm: Helm): SailEvent | null {
    const spec = BOATS[this.kind]
    this.rudder += (helm.rudder - this.rudder) * Math.min(1, dt * 5)
    this.boom = Math.max(MIN_BOOM, Math.min(MAX_BOOM, this.boom - helm.trim * 45 * dt))

    const wanted = Math.min(spec.hullSpeed, this.wind.knots * 0.72 * this.efficiency)
    // Boats gather way slowly and carry it a little longer, which is what makes a tack possible.
    const response = (wanted > this.speed ? 0.75 : 0.42) * spec.agility
    this.speed += (wanted - this.speed) * Math.min(1, dt * response)
    // A little steering at a standstill lets a boat caught in irons fall off the wind.
    this.heading += this.rudder * (0.4 + Math.min(1, this.speed / 5) * 0.9) * spec.agility ** 0.5 * dt

    const event = this.advance(dt, spec.draft)
    return this.updateRace(dt) ?? event
  }

  private advance(dt: number, draft: number): SailEvent | null {
    const move = this.speed * KNOT * dt
    const nx = this.x + Math.cos(this.heading) * move
    const nz = this.z + Math.sin(this.heading) * move
    const bowX = nx + Math.cos(this.heading) * 0.45
    const bowZ = nz + Math.sin(this.heading) * 0.45

    if (nx < 1 || nz < 1 || nx > GRID - 1 || nz > GRID - 1) {
      this.speed = Math.min(this.speed, 0.5)
      this.x = Math.max(1, Math.min(GRID - 1, this.x))
      this.z = Math.max(1, Math.min(GRID - 1, this.z))
      return 'bump'
    }
    if (this.sea.blockedAt(bowX, bowZ) || this.sea.blockedAt(nx, nz)) {
      const hit = this.speed > 0.8
      this.speed *= 0.2
      this.driftToDepth(dt, draft)
      return hit ? 'bump' : null
    }
    if (this.sea.depthAt(nx, nz) < draft || this.sea.depthAt(bowX, bowZ) < draft) {
      const first = !this.aground
      this.aground = true
      this.speed = Math.min(this.speed, 0.6) * Math.max(0, 1 - dt * 4)
      this.driftToDepth(dt, draft)
      return first ? 'aground' : null
    }
    this.aground = false
    this.x = nx
    this.z = nz
    return null
  }

  /** The tide works a stuck boat gently back toward open, deeper water. */
  private driftToDepth(dt: number, draft: number): void {
    let best = -Infinity
    let bx = 0
    let bz = 0
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const x = this.x + Math.cos(a) * 1.4
      const z = this.z + Math.sin(a) * 1.4
      if (x < 1 || z < 1 || x > GRID - 1 || z > GRID - 1) continue
      const score = this.sea.blockedAt(x, z) ? -9 : Math.min(this.sea.depthAt(x, z), draft + 0.6)
      if (score > best) {
        best = score
        bx = Math.cos(a)
        bz = Math.sin(a)
      }
    }
    const x = this.x + bx * dt * 0.7
    const z = this.z + bz * dt * 0.7
    if (this.sea.blockedAt(x, z) && !this.sea.blockedAt(this.x, this.z)) return
    this.x = x
    this.z = z
  }

  private updateRace(dt: number): SailEvent | null {
    const { race } = this
    if (!race || race.finished) return null
    if (race.time !== null) race.time += dt
    const gate = race.gates[race.next]
    if (Math.hypot(gate.x - this.x, gate.z - this.z) > GATE_RADIUS) return null
    race.next++
    if (race.time === null) {
      race.time = 0
      return 'start'
    }
    if (race.next < race.gates.length) return 'gate'
    race.finished = true
    race.medal = race.time <= race.par.gold ? 'gold' : race.time <= race.par.silver ? 'silver' : race.time <= race.par.bronze ? 'bronze' : null
    return 'finish'
  }
}

/** Medal times come from how fast this boat could sail each leg in the present wind, plus time to turn. */
function newRace(gates: { x: number; z: number }[], kind: BoatKind, wind: Wind): Race {
  const full = Math.min(BOATS[kind].hullSpeed, wind.knots * 0.72)
  const close = 50 * DEG
  let seconds = 0
  for (let i = 1; i < gates.length; i++) {
    const dx = gates[i].x - gates[i - 1].x
    const dz = gates[i].z - gates[i - 1].z
    const angle = Math.abs(turnTo(Math.atan2(dz, dx), wind.toward + Math.PI))
    // Legs into the wind have to be tacked, so only part of the speed counts toward the mark.
    const share = angle < close ? (polar(50) * Math.cos(close)) / Math.cos(angle) : polar(angle / DEG)
    seconds += Math.hypot(dx, dz) / (Math.min(BOATS[kind].hullSpeed, full * share) * KNOT)
  }
  const gold = Math.round(seconds * 1.15 + (gates.length - 2) * 1.5 + 1)
  return { gates, next: 0, time: null, finished: false, medal: null, par: { gold, silver: Math.round(gold * 1.35), bronze: Math.round(gold * 1.8) } }
}

export const raceLength = (gates: { x: number; z: number }[]) =>
  gates.slice(1).reduce((sum, g, i) => sum + Math.hypot(g.x - gates[i].x, g.z - gates[i].z), 0)

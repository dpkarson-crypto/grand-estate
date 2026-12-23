import { GolfSimulator, lieFactor } from './GolfSimulator'
import type { Ground, Obstacle } from './GolfSimulator'
import { CLUBS, CLUB_ORDER, SURFACES, Surface, YARDS_PER_TILE } from './types'
import type { ClubId, Hole } from './types'

export type RoundPhase = 'power' | 'accuracy' | 'swing' | 'flight' | 'pause' | 'holed'

/** Lowest meter position. The accuracy needle falls past zero to here. */
export const METER_MIN = -0.2
const POWER_SWEEP_SECONDS = 1.5
const ACCURACY_SPEED = 0.85
const SWING_SECONDS = 0.22
const STEP = 1 / 120

export type RoundEvent = 'strike' | 'splash' | 'holed' | 'next'

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in One'
  const names: Record<string, string> = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', '0': 'Par', '1': 'Bogey', '2': 'Double Bogey' }
  const diff = strokes - par
  return names[diff] ?? (diff > 0 ? `${diff} over par` : `${-diff} under par`)
}

/** One playthrough of a hole: strokes, club choice, the swing meter and penalties. */
export class GolfRound {
  readonly hole: Hole
  readonly number: number
  readonly sim: GolfSimulator
  readonly tee: { x: number; z: number }
  readonly cup: { x: number; z: number }
  phase: RoundPhase = 'power'
  club: ClubId = 'driver'
  aim = 0
  strokes = 0
  /** Meter needle, from METER_MIN to 1. */
  meter = 0
  power = 0
  message = ''
  private ground: Ground
  private error = 0
  private clock = 0
  private carry = 0
  private lastLie: { x: number; z: number }

  constructor(hole: Hole, number: number, ground: Ground, tee: { x: number; z: number }, cup: { x: number; z: number }, obstacles: Obstacle[]) {
    this.hole = hole
    this.number = number
    this.ground = ground
    this.tee = tee
    this.cup = cup
    this.lastLie = { ...tee }
    this.sim = new GolfSimulator(ground, cup, obstacles)
    this.sim.placeBall(tee.x, tee.z)
    this.setUpShot()
    this.message = 'Click to aim, then swing'
  }

  get lie(): Surface {
    return this.ground.surfaceAt(this.sim.ball.x, this.sim.ball.z)
  }

  get atTee(): boolean {
    return this.sim.ball.x === this.tee.x && this.sim.ball.z === this.tee.z
  }

  get lieName(): string {
    return this.atTee ? 'Tee Box' : SURFACES[this.lie].name
  }

  get tilesToPin(): number {
    return Math.hypot(this.cup.x - this.sim.ball.x, this.cup.z - this.sim.ball.z)
  }

  get yardsToPin(): number {
    return Math.round(this.tilesToPin * YARDS_PER_TILE)
  }

  /** Full-power distance from the current lie, in tiles. */
  rangeOf(club: ClubId): number {
    return CLUBS[club].range * lieFactor(club, this.lie)
  }

  /** Meter position that reaches the pin on flat ground, or null if it is out of range. */
  get pinPower(): number | null {
    const p = this.tilesToPin / this.rangeOf(this.club)
    return p <= 1 ? p : null
  }

  get canAim(): boolean {
    return this.phase === 'power'
  }

  setClub(club: ClubId): void {
    if (this.canAim) this.club = club
  }

  aimAt(x: number, z: number): void {
    const dx = x - this.sim.ball.x
    const dz = z - this.sim.ball.z
    if (this.canAim && Math.hypot(dx, dz) > 0.1) this.aim = Math.atan2(dz, dx)
  }

  turn(radians: number): void {
    if (this.canAim) this.aim += radians
  }

  /** First press locks power, second press locks accuracy and swings. */
  press(): void {
    if (this.phase === 'power') {
      this.power = Math.max(0.02, this.meter)
      this.phase = 'accuracy'
    } else if (this.phase === 'accuracy') {
      this.swing(Math.max(-1, Math.min(1, this.meter / -METER_MIN)))
    }
  }

  update(dt: number): RoundEvent | null {
    this.clock += dt
    switch (this.phase) {
      case 'power': {
        const t = (this.clock / POWER_SWEEP_SECONDS) % 2
        this.meter = t < 1 ? t : 2 - t
        return null
      }
      case 'accuracy':
        this.meter -= ACCURACY_SPEED * dt
        if (this.meter <= METER_MIN) {
          this.meter = METER_MIN
          this.swing(-1)
        }
        return null
      case 'swing':
        if (this.clock < SWING_SECONDS) return null
        this.lastLie = { x: this.sim.ball.x, z: this.sim.ball.z }
        this.strokes++
        this.sim.strike({ club: this.club, power: this.power, error: this.error, aim: this.aim })
        this.phase = 'flight'
        this.carry = 0
        return 'strike'
      case 'flight':
        return this.fly(dt)
      case 'pause':
        if (this.clock < 1.1) return null
        if (this.sim.state === 'water') this.sim.placeBall(this.lastLie.x, this.lastLie.z)
        this.setUpShot()
        return 'next'
      default:
        return null
    }
  }

  private swing(error: number): void {
    this.error = error
    this.phase = 'swing'
    this.clock = 0
    this.message = Math.abs(error) < 0.2 ? 'Perfect strike' : error > 0 ? 'Early: pushed right' : 'Late: pulled left'
  }

  private fly(dt: number): RoundEvent | null {
    this.carry += dt
    while (this.carry >= STEP && this.sim.moving) {
      this.carry -= STEP
      this.sim.step(STEP)
    }
    if (this.sim.moving) return null
    this.clock = 0
    if (this.sim.state === 'cup') {
      this.phase = 'holed'
      this.message = scoreName(this.strokes, this.hole.par)
      return 'holed'
    }
    this.phase = 'pause'
    if (this.sim.state === 'water') {
      this.strokes++
      this.message = 'Splash! One stroke penalty'
      return 'splash'
    }
    const moved = Math.hypot(this.sim.ball.x - this.lastLie.x, this.sim.ball.z - this.lastLie.z)
    this.message = `${Math.round(moved * YARDS_PER_TILE)} yards, on ${SURFACES[this.lie].name}`
    return null
  }

  /** Aim at the pin and suggest the shortest club that gets there. */
  private setUpShot(): void {
    this.phase = 'power'
    this.clock = 0
    this.meter = 0
    this.power = 0
    this.aim = Math.atan2(this.cup.z - this.sim.ball.z, this.cup.x - this.sim.ball.x)
    if (this.lie === Surface.Green && this.tilesToPin <= CLUBS.putter.range) {
      this.club = 'putter'
      return
    }
    const longestFirst = CLUB_ORDER.filter((c) => c !== 'putter')
    this.club =
      longestFirst.findLast((c) => this.rangeOf(c) >= this.tilesToPin) ??
      longestFirst.reduce((a, b) => (this.rangeOf(b) > this.rangeOf(a) ? b : a))
  }
}

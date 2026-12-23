import type { CourtType } from './types'

/**
 * One tiebreak of tennis or padel, in metres. The player stands at the negative end of u and looks toward the net at u = 0.
 * v runs to the player's right, and y is height above the court.
 */

export type ShotKind = 'topspin' | 'slice' | 'lob'
export const SHOT_KINDS: ShotKind[] = ['topspin', 'slice', 'lob']
export type Side = 'you' | 'rival'
export type MatchPhase = 'serve' | 'rally' | 'point' | 'over'
export type MatchEvent = 'hit' | 'bounce' | 'glass' | 'net' | 'won' | 'lost' | 'over'

interface CourtPlay {
  /** Half the length and half the width of the playing area. */
  half: [number, number]
  net: number
  /** Share of speed kept by a bounce: upward, then along the ground. */
  bounce: number
  pace: number
  walls: boolean
}

export const COURT_PLAY: Record<CourtType, CourtPlay> = {
  tennisgrass: { half: [11.9, 5.5], net: 1, bounce: 0.6, pace: 0.82, walls: false },
  tennisclay: { half: [11.9, 5.5], net: 1, bounce: 0.82, pace: 0.62, walls: false },
  tennis: { half: [11.9, 5.5], net: 1, bounce: 0.73, pace: 0.72, walls: false },
  padel: { half: [10, 5], net: 0.9, bounce: 0.68, pace: 0.7, walls: true },
}

const SHOTS: Record<ShotKind, { slow: number; fast: number; gravity: number; bounce: number; pace: number }> = {
  topspin: { slow: 12, fast: 23, gravity: 13, bounce: 1.1, pace: 1.05 },
  slice: { slow: 9, fast: 15, gravity: 8, bounce: 0.68, pace: 0.8 },
  lob: { slow: 6.5, fast: 8.5, gravity: 9.8, bounce: 1.1, pace: 0.8 },
}

export const WIN_AT = 7
const PLAYER_SPEED = 7.5
const REACH = 2.2
const HIGHEST_HIT = 2.7
/** Seconds a released swing stays live, so a slightly early press still connects. */
const SWING_BUFFER = 0.35
export const CHARGE_SECONDS = 0.8
/** Holding much longer than a full charge costs accuracy. */
const OVERHELD_SECONDS = 1.7
const ASSIST_SPEED = 2.6
const GLASS_HEIGHT = 4
const POINT_PAUSE = 1.7
const RIVAL_SERVE_DELAY = 1.1
const BALL_RADIUS = 0.07

interface Ball {
  u: number
  v: number
  y: number
  du: number
  dv: number
  dy: number
  gravity: number
  spin: ShotKind
  bounces: number
}

export interface Player {
  u: number
  v: number
  moving: boolean
  /** Seconds since the last swing. */
  swung: number
}

export interface MatchInput {
  /** -1 to 1: to the right, and toward the net. */
  right: number
  forward: number
  /** A spot on the far court from the mouse, or null to aim with the direction keys. */
  aim: { u: number; v: number } | null
}

const rivalSpeed = (skill: number) => 3.9 + skill * 1.5
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

export class RacketSimulator {
  readonly court: CourtPlay
  readonly skill: number
  readonly you: Player = { u: -11, v: 0, moving: false, swung: 9 }
  readonly rival: Player = { u: 11, v: 0, moving: false, swung: 9 }
  ball: Ball
  phase: MatchPhase = 'serve'
  server: Side = 'you'
  score = { you: 0, rival: 0 }
  kind: ShotKind = 'topspin'
  /** Why the last point ended. */
  reason = ''
  /** Shots in the current or last rally. */
  shots = 0
  private charge: number | null = null
  private swing: { power: number; wild: number; time: number } | null = null
  private hitter: Side = 'you'
  private timer = 0
  private points = 0
  private plan: { u: number; v: number } = { u: 11, v: 0 }
  private readonly random: () => number

  constructor(type: CourtType, skill: number, random: () => number = Math.random) {
    this.court = COURT_PLAY[type]
    this.skill = skill
    this.random = random
    this.ball = this.held(this.you)
    this.setUp()
  }

  /** 0 to 1 while the swing is being charged, or null. */
  get power(): number | null {
    return this.charge === null ? null : Math.min(1, this.charge / CHARGE_SECONDS)
  }

  get overheld(): boolean {
    return (this.charge ?? 0) > OVERHELD_SECONDS
  }

  get winner(): Side | null {
    return this.score.you >= WIN_AT ? 'you' : this.score.rival >= WIN_AT ? 'rival' : null
  }

  press(): void {
    if (this.phase === 'serve' ? this.server === 'you' : this.phase === 'rally') this.charge ??= 0
  }

  release(): void {
    if (this.charge === null) return
    const power = this.power!
    this.swing = { power, wild: this.overheld ? 1 : 0, time: SWING_BUFFER }
    this.charge = null
    this.you.swung = 0
  }

  step(dt: number, input: MatchInput): MatchEvent[] {
    const events: MatchEvent[] = []
    if (this.phase === 'over') return events
    this.you.swung += dt
    this.rival.swung += dt
    this.timer += dt
    if (this.charge !== null) this.charge += dt
    if (this.phase === 'point') {
      this.fly(dt, events, true)
      if (this.timer > POINT_PAUSE) this.next(events)
      return events
    }
    this.move(dt, input)
    if (this.phase === 'serve') this.serve(input, events)
    else {
      this.moveRival(dt)
      this.fly(dt, events, false)
      if (this.phase === 'rally') this.tryHits(dt, input, events)
    }
    return events
  }

  // ---- Serving ----

  private held(p: Player): Ball {
    return { u: p.u, v: p.v, y: 1.1, du: 0, dv: 0, dy: 0, gravity: 9.8, spin: 'topspin', bounces: 0 }
  }

  private setUp(): void {
    const [length, width] = this.court.half
    // Serves come from alternate sides.
    const side = this.points % 2 ? -1 : 1
    const back = this.court.walls ? length - 3 : length - 0.2
    this.you.u = -back
    this.rival.u = back
    this.you.v = side * width * 0.3
    this.rival.v = -side * width * 0.3
    this.phase = 'serve'
    this.timer = 0
    this.shots = 0
    this.charge = this.swing = null
    this.ball = this.held(this.server === 'you' ? this.you : this.rival)
  }

  private serve(input: MatchInput, events: MatchEvent[]): void {
    const mine = this.server === 'you'
    const p = mine ? this.you : this.rival
    this.ball.u = p.u + (mine ? 0.3 : -0.3)
    this.ball.v = p.v + 0.35
    this.ball.y = 1.1 + (this.charge !== null ? Math.min(1.1, this.charge * 2) : 0)
    if (mine) {
      if (!this.swing) return
      const { power, wild } = this.swing
      this.swing = null
      const aim = this.target(input, 0.5)
      this.strike('you', 'topspin', clamp(aim.u, 2.5, this.court.half[0] * 0.56), aim.v, 0.35 + power * 0.6, wild * 2.5 + 0.2, events)
    } else if (this.timer > RIVAL_SERVE_DELAY) {
      this.rival.swung = 0
      this.strike('rival', 'topspin', -this.court.half[0] * 0.5, (this.random() - 0.5) * this.court.half[1] * 1.5, 0.15 + this.skill * 0.35, 0.3, events)
    }
    this.phase = this.shots ? 'rally' : 'serve'
  }

  // ---- Moving ----

  private move(dt: number, { right, forward }: MatchInput): void {
    const { you } = this
    const [length, width] = this.court.half
    const serving = this.phase === 'serve' && this.server === 'you'
    // Direction keys aim while the swing is charging, and the feet slow down.
    const pace = PLAYER_SPEED * (this.charge !== null ? 0.45 : 1) * (right && forward ? 0.75 : 1)
    let du = serving ? 0 : forward * pace * dt
    let dv = right * pace * dt * (serving ? 0.4 : 1)
    if (!right && !forward && this.phase === 'rally' && this.hitter === 'rival') {
      // A short step toward the ball when it is close.
      const spot = this.meet(-1, you, PLAYER_SPEED)
      const gap = Math.hypot(spot.u - you.u, spot.v - you.v)
      if (gap > 0.25 && gap < 4.5) {
        du = ((spot.u - you.u) / gap) * Math.min(gap, ASSIST_SPEED * dt)
        dv = ((spot.v - you.v) / gap) * Math.min(gap, ASSIST_SPEED * dt)
      }
    }
    const back = this.court.walls ? length - 0.4 : length + 4.5
    const side = this.court.walls ? width - 0.4 : width + 3
    you.u = clamp(you.u + du, -back, -0.7)
    you.v = clamp(you.v + dv, -side, side)
    you.moving = Math.hypot(du, dv) > 1e-4
  }

  private moveRival(dt: number): void {
    const { rival } = this
    const [length] = this.court.half
    const home = { u: this.court.walls ? length - 3 : length - 0.5, v: 0 }
    const goal = this.hitter === 'you' ? this.plan : home
    const speed = rivalSpeed(this.skill)
    const gap = Math.hypot(goal.u - rival.u, goal.v - rival.v)
    rival.moving = gap > 0.1
    if (!rival.moving) return
    const step = Math.min(gap, speed * dt)
    rival.u += ((goal.u - rival.u) / gap) * step
    rival.v += ((goal.v - rival.v) / gap) * step
  }

  /** The best place for someone at this end to meet the ball after it bounces. */
  private meet(end: 1 | -1, from: { u: number; v: number }, speed: number): { u: number; v: number } {
    const b = { ...this.ball }
    let best = { u: from.u, v: from.v }
    for (let t = 0; t < 3.2; t += 0.04) {
      this.travel(b, 0.04)
      if (b.bounces > 1) break
      if (Math.sign(b.u) !== end || !b.bounces || b.y > 1.7) continue
      best = { u: b.u, v: b.v }
      if (b.y < 1.25 && Math.hypot(b.u - from.u, b.v - from.v) - 1 < speed * t) break
    }
    return best
  }

  // ---- The ball ----

  /** Move a ball, with bounces and glass. Returns what it touched. */
  private travel(b: Ball, dt: number): 'ground' | 'glass' | null {
    const [length, width] = this.court.half
    b.dy -= b.gravity * dt
    b.u += b.du * dt
    b.v += b.dv * dt
    b.y += b.dy * dt
    let touched: 'ground' | 'glass' | null = null
    if (this.court.walls && b.y < GLASS_HEIGHT && b.bounces > 0) {
      if (Math.abs(b.u) > length && b.u * b.du > 0) {
        b.u = Math.sign(b.u) * length
        b.du *= -0.72
        touched = 'glass'
      }
      if (Math.abs(b.v) > width && b.v * b.dv > 0) {
        b.v = Math.sign(b.v) * width
        b.dv *= -0.72
        touched = 'glass'
      }
    }
    if (b.y <= BALL_RADIUS && b.dy < 0) {
      const spin = SHOTS[b.spin]
      b.y = BALL_RADIUS
      b.dy *= -this.court.bounce * spin.bounce
      b.du *= this.court.pace * spin.pace
      b.dv *= this.court.pace * spin.pace
      b.gravity = 9.8
      b.bounces++
      touched = 'ground'
    }
    return touched
  }

  private fly(dt: number, events: MatchEvent[], dead: boolean): void {
    const b = this.ball
    const from = b.u
    const [length, width] = this.court.half
    const beyond = Math.abs(b.u) > length || Math.abs(b.v) > width
    const touched = this.travel(b, dt)
    if (Math.sign(from) !== Math.sign(b.u) && b.y < this.court.net && Math.abs(b.v) < width + 0.4) {
      b.u = from
      b.du *= -0.08
      b.dv *= 0.2
      events.push('net')
      if (!dead) return this.end(this.other(this.hitter), 'Into the net', events)
    }
    if (touched) events.push(touched === 'glass' ? 'glass' : 'bounce')
    if (dead) return
    const far = this.hitter === 'you' ? 1 : -1
    if (touched === 'ground') {
      if (b.bounces > 1) return this.end(this.hitter, this.shots === 1 ? 'Ace!' : 'Winner!', events)
      const inside = Math.sign(b.u) === far && Math.abs(b.u) <= length + BALL_RADIUS && Math.abs(b.v) <= width + BALL_RADIUS
      if (!inside) this.end(this.other(this.hitter), 'Out', events)
      return
    }
    if (this.court.walls && !beyond && !b.bounces && (Math.abs(b.u) > length || Math.abs(b.v) > width)) {
      // Straight onto the glass without a bounce, or clean over it.
      events.push('glass')
      if (b.y < GLASS_HEIGHT) {
        b.du *= -0.5
        b.dv *= -0.5
      }
      return this.end(this.other(this.hitter), 'Out, off the glass', events)
    }
    if (b.bounces && (Math.abs(b.u) > length + 9 || Math.abs(b.v) > width + 8)) this.end(this.hitter, 'Winner!', events)
  }

  // ---- Hitting ----

  private tryHits(dt: number, input: MatchInput, events: MatchEvent[]): void {
    const b = this.ball
    if (this.swing) {
      this.swing.time -= dt
      const gap = Math.hypot(b.u - this.you.u, b.v - this.you.v)
      if (this.hitter === 'rival' && b.u < 0 && gap < REACH && b.y < HIGHEST_HIT) {
        const { power, wild } = this.swing
        this.swing = null
        this.you.swung = 0
        const { u, v } = this.target(input, this.kind === 'slice' ? 0.35 + power * 0.4 : 0.72)
        // Stretching for the ball costs a little control.
        return this.strike('you', this.kind, u, v, power, 0.15 + (gap / REACH) * 0.75 + wild * 2.5, events)
      }
      if (this.swing.time <= 0) this.swing = null
    }
    if (this.hitter !== 'you' || b.u <= 0) return
    const gap = Math.hypot(b.u - this.rival.u, b.v - this.rival.v)
    if (gap > 1.5 || b.y > HIGHEST_HIT || (!b.bounces && b.u > 4)) return
    // Let it come down to a comfortable height unless it is getting away.
    if (b.y > 1.3 && b.dy > -2 && b.bounces) return
    this.rivalHit(gap, events)
  }

  private rivalHit(gap: number, events: MatchEvent[]): void {
    const { ball: b, skill } = this
    const [length, width] = this.court.half
    const speed = Math.hypot(b.du, b.dv)
    const pressure = clamp((speed - 6) / 16, 0, 1) * 0.5 + (gap / 1.5) * 0.3 + Math.min(0.25, this.shots * 0.012)
    const slip = this.random() < 0.03 + pressure * (0.5 - skill * 0.25)
    const net = this.you.u > -length * 0.45
    const kind: ShotKind = net && this.random() < 0.35 + skill * 0.4 ? 'lob' : this.random() < 0.2 ? 'slice' : 'topspin'
    // Better players hit further from where you are standing.
    const away = this.you.v > 0 ? -1 : 1
    const v = (this.random() < 0.4 + skill * 0.25 ? away * (0.3 + skill * 0.24) : (this.random() - 0.5) * 1.2) * width
    const u = -length * (kind === 'slice' ? 0.45 + this.random() * 0.2 : 0.6 + this.random() * 0.25)
    this.rival.swung = 0
    if (slip) return this.strike('rival', kind, this.random() < 0.5 ? -length * 1.25 : -length * 0.6, this.random() < 0.5 ? v * 1.9 + away * width * 0.7 : v, 0.6, 1, events, true)
    this.strike('rival', kind, u, v, 0.12 + skill * 0.3, 0.4, events)
  }

  /** Where the player is aiming, kept inside the lines. */
  target(input: MatchInput, depth: number): { u: number; v: number } {
    const [length, width] = this.court.half
    if (input.aim) return { u: clamp(input.aim.u, 1.6, length * 0.93), v: clamp(input.aim.v, -width * 0.92, width * 0.92) }
    return { u: length * clamp(depth + input.forward * 0.2, 0.18, 0.9), v: input.right * width * 0.78 }
  }

  private strike(by: Side, kind: ShotKind, u: number, v: number, power: number, scatter: number, events: MatchEvent[], careless = false): void {
    const b = this.ball
    const shot = SHOTS[kind]
    u += (this.random() - 0.5) * scatter * 2
    v += (this.random() - 0.5) * scatter * 1.6
    const distance = Math.hypot(u - b.u, v - b.v)
    let time = distance / (shot.slow + (shot.fast - shot.slow) * power)
    if (kind === 'lob') time = Math.max(time, 1.5)
    const rise = (t: number) => (BALL_RADIUS - b.y + (shot.gravity * t * t) / 2) / t
    // Hit high enough to clear the net, unless this is a mistake.
    const crossing = Math.abs(b.u) / Math.max(0.1, Math.abs(u - b.u))
    const clears = (t: number) => {
      const at = crossing * t
      return b.y + rise(t) * at - (shot.gravity * at * at) / 2 > this.court.net + 0.18
    }
    for (let i = 0; i < 40 && !clears(time) && !careless; i++) time *= 1.05
    Object.assign(b, { du: (u - b.u) / time, dv: (v - b.v) / time, dy: rise(time), gravity: shot.gravity, spin: kind, bounces: 0 })
    this.hitter = by
    this.shots++
    this.phase = 'rally'
    if (by === 'you') this.plan = this.meet(1, this.rival, rivalSpeed(this.skill))
    events.push('hit')
  }

  // ---- Scoring ----

  private other(side: Side): Side {
    return side === 'you' ? 'rival' : 'you'
  }

  private end(winner: Side, reason: string, events: MatchEvent[]): void {
    this.score[winner]++
    this.points++
    this.reason = reason
    this.phase = 'point'
    this.timer = 0
    this.charge = this.swing = null
    this.you.moving = this.rival.moving = false
    events.push(winner === 'you' ? 'won' : 'lost')
  }

  private next(events: MatchEvent[]): void {
    if (this.winner) {
      this.phase = 'over'
      events.push('over')
      return
    }
    // As in a tiebreak: one serve, then two each.
    this.server = Math.floor((this.points + 1) / 2) % 2 ? 'rival' : 'you'
    this.setUp()
  }
}

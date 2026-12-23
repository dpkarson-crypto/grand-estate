import { CLUBS, SURFACES, WATER_LEVEL } from './types'
import type { ClubId, Surface } from './types'

export const GRAVITY = 6
export const CUP_RADIUS = 0.2
/** A ball crossing the cup faster than this rolls over it. */
export const CUP_SPEED = 1.9
const MAX_SHOT_SECONDS = 30
/** Trees this close to the ball are played through, so a ball at a trunk is never trapped. */
const PLAY_THROUGH = 0.7

/** The only view of the world the ball physics needs. */
export interface Ground {
  groundAt(x: number, z: number): number
  gradientAt(x: number, z: number): [number, number]
  surfaceAt(x: number, z: number): Surface
}

export type Obstacle =
  | { kind: 'tree'; id: number; x: number; z: number; base: number; top: number }
  | { kind: 'box'; id: number; x: number; z: number; w: number; d: number; top: number }

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Shot {
  club: ClubId
  /** 0 to 1. */
  power: number
  /** -1 to 1. Zero is a perfectly timed swing, positive pushes right. */
  error: number
  /** Direction in radians, where 0 is east and positive turns toward south. */
  aim: number
}

export type BallState = 'rest' | 'air' | 'roll' | 'water' | 'cup'

/** Power left after the lie takes its share. */
export function lieFactor(club: ClubId, lie: Surface): number {
  return SURFACES[lie].liePower[CLUBS[club].lie]
}

/** Ball flight, bounce and roll over the heightmap. Has no rendering or input code. */
export class GolfSimulator {
  readonly ball: Vec3 = { x: 0, y: 0, z: 0 }
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 }
  state: BallState = 'rest'
  private ground: Ground
  private cup: { x: number; z: number }
  private obstacles: Obstacle[]
  private elapsed = 0
  private touching = -1
  private playedThrough = new Set<number>()

  constructor(ground: Ground, cup: { x: number; z: number }, obstacles: Obstacle[] = []) {
    this.ground = ground
    this.cup = cup
    this.obstacles = obstacles
  }

  placeBall(x: number, z: number): void {
    Object.assign(this.ball, { x, y: this.ground.groundAt(x, z), z })
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 })
    this.state = 'rest'
  }

  get moving(): boolean {
    return this.state === 'air' || this.state === 'roll'
  }

  strike(shot: Shot): void {
    const club = CLUBS[shot.club]
    const lie = this.ground.surfaceAt(this.ball.x, this.ball.z)
    const distance = club.range * Math.max(0.02, Math.min(1, shot.power)) * lieFactor(shot.club, lie)
    // Squaring the error forgives near misses and punishes wild ones.
    const drift = Math.sign(shot.error) * shot.error ** 2 * club.maxErrorDeg
    const angle = shot.aim + (drift * Math.PI) / 180
    const loft = (club.loftDeg * Math.PI) / 180

    let speed: number
    if (loft === 0) {
      speed = Math.sqrt(2 * SURFACES[2].rollDrag * distance)
      this.state = 'roll'
    } else {
      speed = Math.sqrt((distance * GRAVITY) / Math.sin(2 * loft))
      this.state = 'air'
    }
    this.velocity.x = Math.cos(angle) * Math.cos(loft) * speed
    this.velocity.z = Math.sin(angle) * Math.cos(loft) * speed
    this.velocity.y = Math.sin(loft) * speed
    this.elapsed = 0
    this.touching = -1
    this.playedThrough = new Set(
      this.obstacles
        .filter((o) => o.kind === 'tree' && Math.hypot(o.x - this.ball.x, o.z - this.ball.z) < PLAY_THROUGH)
        .map((o) => o.id),
    )
  }

  step(dt: number): void {
    if (!this.moving) return
    this.elapsed += dt
    const from = { ...this.ball }
    if (this.state === 'air') this.fly(dt)
    else this.roll(dt)
    if (!this.moving) return
    this.collide(from)
    this.checkCup()
    if (this.moving && this.elapsed > MAX_SHOT_SECONDS) this.settle()
  }

  private fly(dt: number): void {
    const { ball, velocity: v } = this
    const fromX = ball.x
    const fromZ = ball.z
    v.y -= GRAVITY * dt
    ball.x += v.x * dt
    ball.y += v.y * dt
    ball.z += v.z * dt

    const ground = this.ground.groundAt(ball.x, ball.z)
    if (ground < WATER_LEVEL && ball.y <= WATER_LEVEL) return this.splash()
    if (ball.y > ground) return
    if (ground - ball.y > 0.3) {
      // A vertical face, such as the side of a pier.
      ball.x = fromX
      ball.z = fromZ
      v.x *= -0.3
      v.z *= -0.3
      return
    }

    ball.y = ground
    const surface = SURFACES[this.ground.surfaceAt(ball.x, ball.z)]
    const [gx, gz] = this.ground.gradientAt(ball.x, ball.z)
    const len = Math.hypot(gx, 1, gz)
    const n = { x: -gx / len, y: 1 / len, z: -gz / len }
    const into = v.x * n.x + v.y * n.y + v.z * n.z
    if (into >= 0) return
    const rebound = -into * surface.bounce
    v.x = (v.x - into * n.x) * surface.grip + rebound * n.x
    v.y = (v.y - into * n.y) * surface.grip + rebound * n.y
    v.z = (v.z - into * n.z) * surface.grip + rebound * n.z
    if (rebound < 0.45) {
      v.y = 0
      this.state = 'roll'
    }
  }

  private roll(dt: number): void {
    const { ball, velocity: v } = this
    const drag = SURFACES[this.ground.surfaceAt(ball.x, ball.z)].rollDrag
    const [gx, gz] = this.ground.gradientAt(ball.x, ball.z)
    const slope = GRAVITY / (1 + gx * gx + gz * gz)
    const pullX = -gx * slope
    const pullZ = -gz * slope

    const speed = Math.hypot(v.x, v.z)
    // Grass grips a stopped ball harder than a moving one, so gentle slopes hold it.
    if (speed < 0.06 && Math.hypot(pullX, pullZ) <= drag * 1.5) return this.settle()

    v.x += pullX * dt
    v.z += pullZ * dt
    const pushed = Math.hypot(v.x, v.z)
    const kept = pushed > 0 ? Math.max(0, pushed - drag * dt) / pushed : 0
    v.x *= kept
    v.z *= kept

    const nextX = ball.x + v.x * dt
    const nextZ = ball.z + v.z * dt
    const ground = this.ground.groundAt(nextX, nextZ)
    if (ground - ball.y > 0.2) {
      v.x *= -0.3
      v.z *= -0.3
      return
    }
    ball.x = nextX
    ball.z = nextZ
    if (ball.y - ground > 0.15) {
      v.y = 0
      this.state = 'air'
      return
    }
    ball.y = ground
    if (ground < WATER_LEVEL) this.splash()
  }

  private obstacleAt(): Obstacle | null {
    const { x, y, z } = this.ball
    for (const o of this.obstacles) {
      if (y >= o.top || this.playedThrough.has(o.id)) continue
      if (o.kind === 'box') {
        if (x > o.x && x < o.x + o.w && z > o.z && z < o.z + o.d) return o
      } else {
        const radius = y - o.base > 0.3 ? 0.36 : 0.09
        if ((x - o.x) ** 2 + (z - o.z) ** 2 < radius * radius) return o
      }
    }
    return null
  }

  private collide(from: Vec3): void {
    const { ball, velocity: v } = this
    const hit = this.obstacleAt()
    if (!hit) {
      this.touching = -1
      return
    }
    if (hit.kind === 'tree') {
      if (hit.id === this.touching) return
      this.touching = hit.id
      // Leaves soak up most of the speed and knock the ball back.
      v.x *= -0.22
      v.z *= -0.22
      v.y *= 0.3
      return
    }
    if (from.y >= hit.top) {
      // Bounce off the roof and always away from the middle, so it cannot rest up there.
      ball.y = hit.top
      v.y = Math.abs(v.y) * 0.35 + 0.4
      const dx = ball.x - (hit.x + hit.w / 2)
      const dz = ball.z - (hit.z + hit.d / 2)
      const len = Math.hypot(dx, dz) || 1
      v.x += ((dx || 1) / len) * 0.8
      v.z += (dz / len) * 0.8
      return
    }
    const outsideX = from.x <= hit.x || from.x >= hit.x + hit.w
    ball.x = from.x
    ball.z = from.z
    if (outsideX) v.x *= -0.4
    else v.z *= -0.4
  }

  private checkCup(): void {
    const { ball, velocity: v } = this
    if (Math.hypot(ball.x - this.cup.x, ball.z - this.cup.z) > CUP_RADIUS) return
    if (ball.y - this.ground.groundAt(ball.x, ball.z) > 0.12) return
    if (Math.hypot(v.x, v.y, v.z) > CUP_SPEED) return
    ball.x = this.cup.x
    ball.z = this.cup.z
    this.settle()
    this.state = 'cup'
  }

  private splash(): void {
    this.settle()
    this.ball.y = WATER_LEVEL
    this.state = 'water'
  }

  private settle(): void {
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 })
    this.state = 'rest'
  }
}

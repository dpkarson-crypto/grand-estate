/** Aiming, recoil, wind and shot, seen from one spot. Distances are in tiles and angles in radians. */

export type Weapon = 'rifle' | 'shotgun'

interface Vec {
  x: number
  y: number
  z: number
}

/** A ball that a shot can strike. An animal is two: a body, and a smaller vital zone inside it. */
export interface Target extends Vec {
  id: number
  radius: number
  vital: boolean
  /** Speed in each direction, for leading a moving mark. */
  vx: number
  vy: number
  vz: number
}

export interface Hit {
  id: number
  vital: boolean
  distance: number
}

/** Whether something solid stands between the muzzle and a point. */
export type Blocked = (from: Vec, direction: Vec, distance: number) => boolean

export const VIEW_FOV = 50
export const SCOPE_FOV = 11
const MAX_PITCH = 1.25
const MIN_PITCH = -1.1
/** Tiles per second. Rifle bullets arrive at once, near enough, and shot needs a little lead. */
const MUZZLE_SPEED: Record<Weapon, number> = { rifle: 220, shotgun: 55 }
const RANGE: Record<Weapon, number> = { rifle: 60, shotgun: 15 }
const RELOAD: Record<Weapon, number> = { rifle: 1.2, shotgun: 0.55 }
const KICK: Record<Weapon, number> = { rifle: 0.075, shotgun: 0.06 }
/** Half-angle of the shot pattern. */
const PATTERN = 0.034

export interface AimInput {
  /** Turn by this much this frame, already scaled to the view. */
  yaw: number
  pitch: number
  steady: boolean
}

export class HuntingSimulator {
  readonly weapon: Weapon
  readonly wind: { toward: number; knots: number }
  yaw: number
  pitch = 0
  scoped = false
  /** 1 rested, 0 out of breath. */
  breath = 1
  steady = false
  /** Seconds until the next shot. */
  reload = 0
  /** Muzzle climb still to settle. */
  kick = 0
  shots = 0
  private time = 0
  private winded = false

  constructor(weapon: Weapon, yaw: number, wind: { toward: number; knots: number }) {
    this.weapon = weapon
    this.yaw = yaw
    this.wind = wind
  }

  get fov(): number {
    return this.scoped ? SCOPE_FOV : VIEW_FOV
  }

  /** Turning is slower through the scope, in step with the magnification. */
  get sensitivity(): number {
    return this.fov / VIEW_FOV
  }

  toggleScope(): void {
    this.scoped = !this.scoped
  }

  step(dt: number, input: AimInput): void {
    this.time += dt
    this.reload = Math.max(0, this.reload - dt)
    this.kick *= Math.exp(-dt * 5.5)
    this.yaw += input.yaw
    this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch + input.pitch))
    // Holding steady uses breath, and running out leaves you panting for a moment.
    this.steady = input.steady && !this.winded && this.breath > 0
    this.breath = Math.max(0, Math.min(1, this.breath + (this.steady ? -dt / 4 : dt / 3)))
    if (this.breath === 0) this.winded = true
    if (this.breath > 0.4) this.winded = false
  }

  /** Where the muzzle really points, with sway and recoil. */
  get aim(): { yaw: number; pitch: number } {
    const sway = this.steady ? 0.0012 : this.winded ? 0.011 : 0.0055
    return {
      yaw: this.yaw + Math.sin(this.time * 1.1) * sway + Math.sin(this.time * 2.7) * sway * 0.4,
      pitch: this.pitch + Math.cos(this.time * 1.6) * sway * 0.8 + this.kick,
    }
  }

  direction(): Vec {
    const { yaw, pitch } = this.aim
    return { x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(yaw) * Math.cos(pitch) }
  }

  /** Sideways push of the wind on a shot at this distance, in tiles along each axis. */
  drift(distance: number): { x: number; z: number } {
    const push = (this.wind.knots / 15) * (distance / 14) ** 2 * (this.weapon === 'rifle' ? 0.11 : 0.16)
    return { x: Math.cos(this.wind.toward) * push, z: Math.sin(this.wind.toward) * push }
  }

  /** Fire. Returns what was struck, or null while reloading. */
  fire(muzzle: Vec, targets: Target[], blocked: Blocked): { hits: Hit[] } | null {
    if (this.reload > 0) return null
    const d = this.direction()
    this.reload = RELOAD[this.weapon]
    this.shots++
    this.kick += KICK[this.weapon] * (this.scoped ? 0.45 : 1)
    const found = new Map<number, Hit>()
    for (const t of targets) {
      const straight = Math.hypot(t.x - muzzle.x, t.y - muzzle.y, t.z - muzzle.z)
      if (straight > RANGE[this.weapon]) continue
      // Where the target will be when the shot arrives, less what the wind does to the shot.
      const flight = straight / MUZZLE_SPEED[this.weapon]
      const drift = this.drift(straight)
      const to = { x: t.x + t.vx * flight - drift.x - muzzle.x, y: t.y + t.vy * flight - muzzle.y, z: t.z + t.vz * flight - drift.z - muzzle.z }
      const along = to.x * d.x + to.y * d.y + to.z * d.z
      if (along <= 0) continue
      const miss = Math.hypot(to.x - d.x * along, to.y - d.y * along, to.z - d.z * along)
      if (miss > t.radius + (this.weapon === 'shotgun' ? along * PATTERN : 0)) continue
      if (blocked(muzzle, d, along - t.radius)) continue
      const old = found.get(t.id)
      found.set(t.id, { id: t.id, vital: t.vital || (old?.vital ?? false), distance: along })
    }
    const hits = [...found.values()].sort((a, b) => a.distance - b.distance)
    // A bullet stops in the first thing it meets, and a shot pattern can take more than one.
    return { hits: this.weapon === 'rifle' ? hits.slice(0, 1) : hits }
  }
}

// ---- Sporting clays ----

export const CLAYS = 10
const CLAY_GRAVITY = 2.3

export interface Clay extends Vec {
  id: number
  vx: number
  vy: number
  vz: number
}

/** Throws ten clays, one at a time, each on a different line. */
export class ClayThrower {
  clay: Clay | null = null
  thrown = 0
  broken = 0
  /** One entry per clay so far: broken or lost. */
  readonly card: boolean[] = []
  private wait = 2.4
  private readonly from: Vec
  private readonly bearing: number
  private readonly random: () => number

  constructor(from: Vec, bearing: number, random: () => number = Math.random) {
    this.from = from
    this.bearing = bearing
    this.random = random
  }

  get finished(): boolean {
    return this.card.length >= CLAYS
  }

  step(dt: number, groundAt: (x: number, z: number) => number): 'thrown' | 'lost' | null {
    if (this.finished) return null
    if (!this.clay) {
      this.wait -= dt
      if (this.wait > 0) return null
      const angle = this.bearing + (this.random() - 0.5) * 1.5
      const speed = 4.2 + this.random() * 1.5
      this.clay = { id: ++this.thrown, ...this.from, vx: Math.cos(angle) * speed, vy: 2.7 + this.random() * 0.9, vz: Math.sin(angle) * speed }
      return 'thrown'
    }
    const c = this.clay
    c.vy -= CLAY_GRAVITY * dt
    c.x += c.vx * dt
    c.y += c.vy * dt
    c.z += c.vz * dt
    if (c.y > Math.max(0, groundAt(c.x, c.z)) + 0.05) return null
    this.score(false)
    return 'lost'
  }

  break(): void {
    if (this.clay) this.score(true)
  }

  private score(hit: boolean): void {
    this.card.push(hit)
    if (hit) this.broken++
    this.clay = null
    this.wait = 1.5
  }
}

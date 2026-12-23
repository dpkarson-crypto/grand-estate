import { toWorld } from './CourseManager'
import type { Obstacle } from './GolfSimulator'
import { PRIZES } from './GameBalanceConfig'
import type { FinalResult } from './EventManager'
import { CLAYS, ClayThrower, HuntingSimulator, SCOPE_FOV, VIEW_FOV } from './HuntingSimulator'
import type { Target } from './HuntingSimulator'
import { awardTrophy, axis } from './MiniGames'
import type { HuntView, MiniEvent, MiniGame, MiniResult, MiniScene, MiniWorld, Ray } from './MiniGames'
import type { Animal, PreserveManager, Species } from './PreserveManager'
import type { Wind } from './SailingSimulator'
import type { PlacedObject } from './types'

export type HuntPlace = 'treestand' | 'duckblind' | 'clays'
export const isHuntPlace = (type: string): type is HuntPlace => type === 'treestand' || type === 'duckblind' || type === 'clays'

const HUNT_SECONDS = 90
const BAG_LIMIT = 3
const EYE = { treestand: 1.95, duckblind: 0.74, clays: 0.72 }
/** Deer smell a hunter this far downwind. */
const SCENT_RANGE = 9
const SCENT_ANGLE = 0.6
const SHOT_NOISE = 13
const TURN_RATE = 1.1
/** Mouse this close to the edge keeps turning, as a share of half the screen. */
const EDGE = 0.86

export const SPECIES_NAMES: Record<Species, string> = { deer: 'Whitetail Deer', turkey: 'Wild Turkey', pheasant: 'Pheasant', duck: 'Mallard' }
const WORTH: Record<Species, number> = { deer: 20, turkey: 25, pheasant: 15, duck: 15 }
const FEATHERS: Record<Species, string> = { deer: '#b58a5a', turkey: '#6b4a34', pheasant: '#b5652f', duck: '#8a8f86' }

/** Where a shot can land on an animal, in its own space: forward, up, radius. */
const BODY: Record<Species, { ahead: number; up: number; radius: number; vital?: boolean }[]> = {
  deer: [{ ahead: -0.12, up: 0.34, radius: 0.1 }, { ahead: 0.08, up: 0.34, radius: 0.11 }, { ahead: 0.24, up: 0.52, radius: 0.07 }, { ahead: 0.1, up: 0.32, radius: 0.065, vital: true }],
  turkey: [{ ahead: 0, up: 0.2, radius: 0.12 }, { ahead: 0.05, up: 0.2, radius: 0.055, vital: true }],
  pheasant: [{ ahead: 0, up: 0.12, radius: 0.09 }],
  duck: [{ ahead: 0, up: 0.08, radius: 0.09 }],
}

/** A hunt from a stand or a blind, or a round of clays. */
export class HuntGame implements MiniGame {
  readonly kind = 'hunt'
  readonly placeId: number
  readonly final: string | null
  readonly sim: HuntingSimulator
  readonly thrower: ClayThrower | null
  private readonly world: MiniWorld
  private readonly preserve: PreserveManager
  private readonly place: PlacedObject & { type: HuntPlace }
  private readonly center: { x: number; z: number }
  private readonly ground: number
  private readonly bearing: number
  private readonly trees: Obstacle[]
  private readonly random: () => number
  private readonly bag: { name: string; clean: boolean }[] = []
  private readonly pending: MiniEvent[] = []
  private readonly turn = { yaw: 0, pitch: 0 }
  private left = HUNT_SECONDS
  private next = 1
  private sniff = 0
  private score = 0
  private fov = VIEW_FOV
  private message: string
  private messageTime = 4
  /** Seconds since something was hit, for the hit marker. */
  hitAge = Infinity
  private result: MiniResult | null = null

  constructor(world: MiniWorld, preserve: PreserveManager, wind: Wind, place: PlacedObject & { type: HuntPlace }, final: string | null, random: () => number = Math.random) {
    this.world = world
    this.preserve = preserve
    this.place = place
    this.placeId = place.id
    this.final = final
    this.random = random
    this.center = world.course.centerOf(place)
    this.ground = Math.max(0, world.terrain.groundAt(this.center.x, this.center.z))
    this.trees = world.course.obstacles()
    this.bearing = this.outlook()
    this.sim = new HuntingSimulator(place.type === 'treestand' ? 'rifle' : 'shotgun', this.bearing, wind)
    if (place.type === 'clays') {
      const from = toWorld(place, 0.65, 0.65)
      this.thrower = new ClayThrower({ ...from, y: this.ground + 0.55 }, this.bearing, random)
      this.sim.pitch = 0.18
      this.message = 'Ten clays. Lead them a little, and fire'
    } else {
      this.thrower = null
      this.sim.pitch = place.type === 'treestand' ? -0.12 : 0.16
      this.message = place.type === 'treestand' ? 'Wait for deer and turkey. Aim just behind the shoulder' : 'Watch the sky for ducks and pheasants'
    }
  }

  /** The way the open side faces, or toward the water from a blind. */
  private outlook(): number {
    const { terrain } = this.world
    const ahead = toWorld(this.place, 0, 1)
    if (this.place.type !== 'duckblind') return Math.atan2(ahead.z - this.center.z, ahead.x - this.center.x)
    let [x, z] = [0, 0]
    for (let dz = -7; dz <= 7; dz++) {
      for (let dx = -7; dx <= 7; dx++) {
        const tile = { x: Math.floor(this.center.x) + dx, z: Math.floor(this.center.z) + dz }
        if (!terrain.inBounds(tile.x, tile.z) || terrain.tileHeight(tile.x, tile.z) >= 0) continue
        x += dx
        z += dz
      }
    }
    return Math.atan2(z, x)
  }

  private get eye(): { x: number; y: number; z: number } {
    // Lean out past the rail on whichever side is being watched.
    const out = this.place.type === 'treestand' ? 0.6 : 0.5
    return { x: this.center.x + Math.cos(this.sim.yaw) * out, y: this.ground + EYE[this.place.type], z: this.center.z + Math.sin(this.sim.yaw) * out }
  }

  /** Turn by a drag, measured as a share of the screen height. */
  look(dx: number, dy: number): void {
    const view = (this.fov * Math.PI) / 180
    this.turn.yaw += dx * view * 1.5
    this.turn.pitch -= dy * view * 1.5
  }

  /** The scope is on the rifle only. */
  toggle(): void {
    if (this.sim.weapon === 'rifle') this.sim.toggleScope()
  }

  choose(): void {}
  release(): void {}

  press(): void {
    if (this.result) return
    const { sim } = this
    const muzzle = this.eye
    const shot = sim.fire(muzzle, this.targets(), (from, d, distance) => this.blocked(from, d, distance))
    if (!shot) return
    this.pending.push(sim.weapon)
    if (this.thrower) {
      const c = this.thrower.clay
      if (c && shot.hits.length) {
        this.world.burst(c.x, c.y, c.z, '#ff6b1f', 16)
        this.thrower.break()
        this.strike('Broken!', 'break')
      }
      return
    }
    for (const hit of shot.hits) this.take(hit.id, hit.vital)
    if (!shot.hits.length) this.puff(muzzle)
    this.preserve.alarm(this.center.x, this.center.z, SHOT_NOISE)
    if (this.bag.length >= BAG_LIMIT) this.finish()
  }

  private strike(message: string, event: MiniEvent): void {
    this.hitAge = 0
    this.pending.push(event)
    this.say(message)
  }

  private say(text: string): void {
    this.message = text
    this.messageTime = 2.2
  }

  private take(id: number, vital: boolean): void {
    if (this.bag.length >= BAG_LIMIT) return
    const animal = this.preserve.take(id)
    if (!animal) return
    const { kind, points } = animal
    const clean = vital || this.sim.weapon === 'shotgun'
    this.score += (WORTH[kind] + points * 3) * (vital ? 1.5 : 1)
    this.bag.push({ name: points ? `${points}-Point Buck` : SPECIES_NAMES[kind], clean })
    this.world.burst(animal.x, this.heightOf(animal) + 0.25, animal.z, FEATHERS[kind], 10)
    this.strike(clean ? `Clean shot! ${this.bag.at(-1)!.name}` : `${this.bag.at(-1)!.name}, but not a clean shot`, 'strike')
    const { economy } = this.world
    const won = kind === 'turkey' ? 'turkey' : kind === 'deer' && points >= 10 && clean ? 'buck' : this.bag.filter((b) => b.name === SPECIES_NAMES.duck || b.name === SPECIES_NAMES.pheasant).length >= 3 ? 'bird' : null
    const name = won && awardTrophy(economy, won)
    if (name) this.trophy = name
  }

  private trophy: string | null = null

  /** Dust where a bullet meets the ground. */
  private puff(from: { x: number; y: number; z: number }): void {
    if (this.sim.weapon !== 'rifle') return
    const d = this.sim.direction()
    for (let t = 1; t < 40; t += 0.25) {
      const p = { x: from.x + d.x * t, y: from.y + d.y * t, z: from.z + d.z * t }
      if (p.y > Math.max(0, this.world.terrain.groundAt(p.x, p.z))) continue
      this.world.burst(p.x, p.y + 0.05, p.z, '#c9b48a', 8)
      return
    }
  }

  private heightOf(a: Animal): number {
    return Math.max(0, this.world.terrain.groundAt(a.x, a.z)) + a.lift
  }

  private targets(): Target[] {
    if (this.thrower) {
      const c = this.thrower.clay
      return c ? [{ ...c, radius: 0.1, vital: false }] : []
    }
    return this.preserve.animals.filter((a) => a.state !== 'down').flatMap((a) => {
      const [c, s] = [Math.cos(a.heading), Math.sin(a.heading)]
      const base = this.heightOf(a)
      return BODY[a.kind].map((b): Target => ({ id: a.id, x: a.x + c * b.ahead * a.size, y: base + b.up * a.size, z: a.z + s * b.ahead * a.size, radius: b.radius * a.size, vital: b.vital ?? false, vx: c * a.speed, vy: 0, vz: s * a.speed }))
    })
  }

  /** Hills, trunks and buildings stop a shot. Leaves do not. */
  private blocked(from: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, distance: number): boolean {
    for (let t = 0.6; t < distance; t += 0.2) {
      const [x, y, z] = [from.x + d.x * t, from.y + d.y * t, from.z + d.z * t]
      if (y < this.world.terrain.groundAt(x, z) - 0.03) return true
    }
    return this.trees.some((o) => {
      if (o.id === this.placeId) return false
      if (o.kind === 'box') {
        for (let t = 0.6; t < distance; t += 0.2) {
          const [x, y, z] = [from.x + d.x * t, from.y + d.y * t, from.z + d.z * t]
          if (y < o.top && x > o.x && x < o.x + o.w && z > o.z && z < o.z + o.d) return true
        }
        return false
      }
      const flat = d.x * d.x + d.z * d.z
      const t = ((o.x - from.x) * d.x + (o.z - from.z) * d.z) / Math.max(1e-6, flat)
      if (t < 0.3 || t > distance) return false
      return Math.hypot(from.x + d.x * t - o.x, from.z + d.z * t - o.z) < 0.06 && from.y + d.y * t < o.top
    })
  }

  update(dt: number, held: ReadonlySet<string>, pointer: Ray | null): MiniEvent[] {
    const { sim } = this
    const events = this.pending.splice(0)
    this.hitAge += dt
    const goal = sim.fov
    this.fov += (goal - this.fov) * (1 - Math.exp(-dt * 12))
    const push = (v: number) => (Math.abs(v) > EDGE ? (Math.sign(v) * (Math.abs(v) - EDGE)) / (1 - EDGE) : 0)
    const rate = TURN_RATE * dt * (this.fov / VIEW_FOV)
    const across = axis(held, ['a', 'arrowleft'], ['d', 'arrowright']) + (pointer ? push(pointer.at.x) : 0)
    const up = axis(held, ['s', 'arrowdown'], ['w', 'arrowup']) + (pointer ? push(pointer.at.y) : 0)
    sim.step(dt, { yaw: this.turn.yaw + across * rate, pitch: this.turn.pitch + up * rate * 0.7, steady: held.has('shift') })
    this.turn.yaw = this.turn.pitch = 0
    this.messageTime -= dt
    if (this.messageTime < 0) this.message = ''
    if (this.result) return events
    if (this.thrower) {
      const event = this.thrower.step(dt, (x, z) => this.world.terrain.groundAt(x, z))
      if (event === 'thrown') events.push('throw')
      if (event === 'lost') this.say('Lost')
      if (this.thrower.finished) this.finish()
    } else {
      this.left -= dt
      this.drive(dt)
      if (this.left <= 0) this.finish()
    }
    if (this.result) events.push('finish')
    return events
  }

  /** Keep game coming past, faster on a better preserve, and let deer catch the scent. */
  private drive(dt: number): void {
    const { preserve, center, sim } = this
    const wanted: Species[] = this.place.type === 'treestand' ? ['deer', 'deer', 'turkey'] : ['duck', 'duck', 'pheasant']
    this.next -= dt
    if (this.next < 0) {
      const near = preserve.animals.filter((a) => wanted.includes(a.kind) && a.state !== 'down' && Math.hypot(a.x - center.x, a.z - center.z) < 15).length
      this.next = 7 - (preserve.habitat.rating / 100) * 4.5
      if (near < 5) preserve.bring(wanted[Math.floor(this.random() * 3)], center, this.bearing)
    }
    this.sniff -= dt
    if (this.sniff > 0 || this.place.type !== 'treestand') return
    this.sniff = 0.5
    for (const a of preserve.animals) {
      if (a.kind !== 'deer' || a.state === 'flee' || a.state === 'down') continue
      const off = Math.atan2(a.z - center.z, a.x - center.x) - sim.wind.toward
      if (Math.hypot(a.x - center.x, a.z - center.z) > SCENT_RANGE || Math.cos(off) < Math.cos(SCENT_ANGLE) || this.random() > 0.12) continue
      preserve.alarm(a.x, a.z, 0.5)
      this.say('A deer caught your scent on the wind')
    }
  }

  private finish(): void {
    if (this.result) return
    const { economy } = this.world
    this.message = ''
    const { records } = economy.state
    if (this.thrower) {
      const { broken } = this.thrower
      const title = `${broken} of ${CLAYS} clays broken`
      records.clays = Math.max(records.clays ?? 0, broken)
      const share = broken / CLAYS
      const prize = this.final || !broken ? 0 : economy.prize('clays', PRIZES.clays.cash * share, PRIZES.clays.prestige * share)
      const trophy = !this.final && broken >= 9 ? awardTrophy(economy, 'clays') : null
      this.result = { title, won: broken >= 5, prize, trophy, note: !this.final && broken && !prize ? 'Prize money is paid once a day' : '' }
      return
    }
    if (!this.bag.length) {
      this.result = { title: 'Nothing in the bag', won: false, prize: 0, trophy: null, note: 'More trees and full feeders bring more game' }
      return
    }
    records.hunts = (records.hunts ?? 0) + 1
    const share = this.score / 50
    const prize = economy.prize('hunt', PRIZES.hunt.cash * share, PRIZES.hunt.prestige * share)
    this.result = { title: `${this.bag.length} in the bag, ${Math.round(this.score)} points`, won: true, prize, trophy: this.trophy, note: prize ? 'The Lodge will be talking about it' : 'Prize money is paid once a day' }
  }

  /** Leaving early still counts what was taken. */
  leave(): void {
    if (!this.thrower && this.bag.length) this.finish()
  }

  outcome(): FinalResult | null {
    return this.thrower?.finished ? { value: this.thrower.broken, label: `${this.thrower.broken} of ${CLAYS}` } : null
  }

  get scoped(): boolean {
    return this.fov < (VIEW_FOV + SCOPE_FOV) / 3
  }

  scene(): MiniScene {
    const { sim } = this
    const eye = this.eye
    const d = sim.direction()
    const { yaw, pitch } = sim.aim
    return {
      shot: { x: eye.x + d.x, y: eye.y + d.y, z: eye.z + d.z, azimuth: yaw + Math.PI, elevation: -pitch, distance: 1, fov: this.fov, rigid: true },
      actors: [], actorScale: 1, balls: [], guide: null,
      clay: this.thrower?.clay ?? null,
      weapon: this.scoped ? null : { kind: sim.weapon, kick: sim.kick },
    }
  }

  view(): HuntView {
    const { sim, thrower } = this
    return {
      kind: 'hunt', name: thrower ? 'Sporting Clays' : this.place.type === 'treestand' ? 'Tree Stand Hunt' : 'Marsh Hunt', weapon: sim.weapon, clays: thrower ? [...thrower.card] : null,
      left: Math.max(0, Math.ceil(this.left)), bag: [...this.bag], score: Math.round(this.score), scoped: sim.scoped, message: this.message, result: this.result, final: this.final,
    }
  }
}

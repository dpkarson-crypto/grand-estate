import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import type { TerrainManager } from './TerrainManager'
import { placeOf } from './levels'
import { GRID, OBJECT_DEFS, Surface, isTree } from './types'
import type { PlacedObject, Tile } from './types'

export type Species = 'deer' | 'turkey' | 'pheasant' | 'duck'
export type AnimalState = 'roam' | 'graze' | 'drink' | 'flee' | 'fly' | 'down'

export interface Animal {
  id: number
  kind: Species
  x: number
  /** Height above the ground or the water. */
  lift: number
  z: number
  heading: number
  state: AnimalState
  timer: number
  goal: { x: number; z: number } | null
  /** Tiles per second right now. */
  speed: number
  /** Antler points on a buck, or 0. */
  points: number
  size: number
}

export interface Habitat {
  /** 0 to 100. */
  rating: number
  /** Parts of the rating, for the inspector. */
  woods: number
  high: number
  water: number
  feeders: number
}

const PACE: Record<Species, { walk: number; flee: number }> = {
  deer: { walk: 0.45, flee: 3.4 },
  turkey: { walk: 0.35, flee: 2.4 },
  pheasant: { walk: 0.3, flee: 3.6 },
  duck: { walk: 0.3, flee: 3.8 },
}
/** Most of each kind on a perfect preserve. */
const HERD: Record<Species, number> = { deer: 9, turkey: 6, pheasant: 5, duck: 8 }
const BIRDS: Species[] = ['pheasant', 'duck']
const HIGH_GROUND = 2.5
const FEEDER_RANGE = 22
const SHY_OF_PEOPLE = 2.2

/** Works out how good the land is for wildlife, and lives the animals' lives. */
export class PreserveManager {
  animals: Animal[] = []
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly random: () => number
  private seen = -1
  private woodland: Tile[] = []
  private marsh: Tile[] = []
  private land = { woods: 0, high: 0, water: 0 }
  private nextId = 1
  private clock = 0
  private feederList: PlacedObject[] = []

  constructor(terrain: TerrainManager, course: CourseManager, economy: EconomyManager, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.random = random
  }

  reset(): void {
    this.animals = []
    this.seen = -1
  }

  /** The Habitat Rating. Trees come first, then high ground, water close by and full feeders. */
  get habitat(): Habitat {
    this.survey()
    const stocked = this.feederList.reduce((sum, f) => sum + (this.economy.conditionOf(f.id) - 20) / 80, 0)
    const feeders = Math.min(25, stocked * 7)
    const { woods, high, water } = this.land
    // Feeders draw animals to woods, but cannot stand in for them.
    return { rating: Math.min(100, Math.round(woods + high + water + (feeders + this.economy.boost.habitat) * Math.min(1, woods / 12))), woods, high, water, feeders }
  }

  private survey(): void {
    const version = this.terrain.heightVersion + this.terrain.surfaceVersion + this.course.version
    if (version === this.seen) return
    this.seen = version
    const trees = new Uint8Array(GRID * GRID)
    const closed = new Uint8Array(GRID * GRID)
    this.feederList = []
    const spread = (o: PlacedObject, r: number, into: Uint8Array) => {
      const [w, d] = OBJECT_DEFS[o.type].size
      for (let z = Math.max(0, o.z - r); z < Math.min(GRID, o.z + d + r); z++) {
        for (let x = Math.max(0, o.x - r); x < Math.min(GRID, o.x + w + r); x++) into[z * GRID + x] = Math.min(250, into[z * GRID + x] + 1)
      }
    }
    for (const o of this.course.objects.values()) {
      if (isTree(o.type)) spread(o, 2, trees)
      else if (o.type === 'feeder') this.feederList.push(o)
      // Animals keep off the lawns around busy buildings, but do not mind the hunters' own.
      else if (OBJECT_DEFS[o.type].building && placeOf(o.type)?.dept !== 'hunting') spread(o, 3, closed)
      else if (o.type === 'tee' || o.type === 'pin') spread(o, 2, closed)
    }
    this.woodland = []
    this.marsh = []
    let high = 0
    let watered = 0
    for (let z = 1; z < GRID - 1; z++) {
      for (let x = 1; x < GRID - 1; x++) {
        const i = z * GRID + x
        const h = this.terrain.tileHeight(x, z)
        if (h < -0.15 && h > -1.3 && this.terrain.tileSurface(x, z) !== Surface.Pier && !this.course.objectAt({ x, z }) && !closed[i]) this.marsh.push({ x, z })
        if (h < 0.2 || trees[i] < 3 || closed[i]) continue
        this.woodland.push({ x, z })
        if (h > HIGH_GROUND) high++
        if (this.nearWater(x, z)) watered++
      }
    }
    const n = this.woodland.length
    this.land = {
      woods: 45 * Math.min(1, n / 420),
      high: 15 * Math.min(1, high / 120),
      water: 15 * Math.min(1, n ? watered / Math.min(n, 90) : 0),
    }
  }

  private nearWater(x: number, z: number): boolean {
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4], [-4, -4]]) {
      if (this.terrain.inBounds(x + dx, z + dz) && this.terrain.tileHeight(x + dx, z + dz) < 0) return true
    }
    return false
  }

  // ---- Living ----

  private wanted(kind: Species): number {
    const share = this.habitat.rating / 100
    if (kind === 'duck') return this.marsh.length < 20 ? 0 : Math.round(HERD.duck * Math.min(1, 0.25 + share))
    return this.woodland.length < 12 ? 0 : Math.round(HERD[kind] * share)
  }

  private pick<T>(list: readonly T[]): T | undefined {
    return list[Math.floor(this.random() * list.length)]
  }

  spawn(kind: Species, x: number, z: number): Animal {
    const r = this.random
    const buck = kind === 'deer' && r() < 0.55
    const a: Animal = {
      id: this.nextId++, kind, x, z, lift: 0, heading: r() * 6.28, state: 'roam', timer: 1 + r() * 4, goal: null, speed: 0,
      points: buck ? 4 + 2 * Math.floor(r() * 5) : 0,
      size: 0.9 + r() * 0.2,
    }
    this.animals.push(a)
    return a
  }

  /** Startle everything within earshot. */
  alarm(x: number, z: number, radius: number): void {
    for (const a of this.animals) {
      if (a.state === 'down' || a.state === 'fly') continue
      const far = Math.hypot(a.x - x, a.z - z)
      if (far < radius) this.flee(a, x, z)
    }
  }

  private flee(a: Animal, x: number, z: number): void {
    a.heading = Math.atan2(a.z - z, a.x - x) + (this.random() - 0.5) * 0.9
    a.goal = null
    a.timer = 3 + this.random() * 2.5
    a.state = BIRDS.includes(a.kind) ? 'fly' : 'flee'
    a.speed = PACE[a.kind].flee
  }

  private openTo(a: Animal, x: number, z: number): boolean {
    const tile = { x: Math.floor(x), z: Math.floor(z) }
    if (!this.terrain.inBounds(tile.x, tile.z)) return false
    const wet = this.terrain.tileHeight(tile.x, tile.z) < 0.02
    if (a.kind === 'duck' ? !wet : wet) return false
    const o = this.course.objectAt(tile)
    return !o || OBJECT_DEFS[o.type].height === 0 || isTree(o.type)
  }

  step(dt: number, people: readonly { x: number; z: number; visible: boolean; pose: string }[]): void {
    this.survey()
    this.clock += dt
    if (this.clock > 0.5) {
      this.clock = 0
      this.balance()
      this.watchPeople(people)
    }
    for (const a of this.animals) this.live(a, dt)
    this.animals = this.animals.filter((a) => a.timer > -90 && a.x > -4 && a.z > -4 && a.x < GRID + 4 && a.z < GRID + 4)
  }

  private balance(): void {
    for (const kind of Object.keys(HERD) as Species[]) {
      const herd = this.animals.filter((a) => a.kind === kind)
      const want = this.wanted(kind)
      if (herd.length < want && this.random() < 0.25) {
        const at = this.pick(kind === 'duck' ? this.marsh : this.woodland)
        if (at) this.spawn(kind, at.x + 0.5, at.z + 0.5)
      } else if (herd.length > want + 4) {
        const extra = herd.find((a) => a.state === 'roam')
        if (extra) this.animals = this.animals.filter((a) => a !== extra)
      }
    }
  }

  private watchPeople(people: readonly { x: number; z: number; visible: boolean; pose: string }[]): void {
    for (const a of this.animals) {
      if (a.state === 'flee' || a.state === 'fly' || a.state === 'down') continue
      // A hunter keeps still. Anyone else is noisy.
      const near = people.find((p) => p.visible && p.pose !== 'aim' && Math.abs(p.x - a.x) < SHY_OF_PEOPLE && Math.abs(p.z - a.z) < SHY_OF_PEOPLE)
      if (near) this.flee(a, near.x, near.z)
    }
  }

  private live(a: Animal, dt: number): void {
    a.timer -= dt
    if (a.state === 'down') {
      a.lift = Math.max(0, a.lift - 3.5 * dt)
      if (a.timer < 0) a.timer = -100
      return
    }
    if (a.state === 'fly') {
      const landing = a.timer < 0.8
      a.lift = Math.max(0, a.lift + (landing ? -2.6 : a.lift < 2.6 ? 2.4 : 0) * dt)
      a.x += Math.cos(a.heading) * a.speed * dt
      a.z += Math.sin(a.heading) * a.speed * dt
      if (a.timer > 0) return
      if (this.openTo(a, a.x, a.z)) this.settle(a)
      else a.timer = 1.4
      return
    }
    if (a.state === 'graze' || a.state === 'drink') {
      a.speed = 0
      if (a.timer < 0) this.settle(a)
      return
    }
    if (a.state === 'flee') {
      if (a.timer < 0) return this.settle(a)
      this.walk(a, dt)
      return
    }
    // Roaming: stand a while, then wander somewhere worth going.
    if (!a.goal) {
      a.speed = 0
      if (a.timer < 0) this.choose(a)
      return
    }
    const gap = Math.hypot(a.goal.x - a.x, a.goal.z - a.z)
    if (gap < 0.4) {
      a.goal = null
      a.speed = 0
      a.state = this.random() < 0.7 ? 'graze' : 'roam'
      a.timer = 3 + this.random() * 7
      return
    }
    const turn = Math.atan2(a.goal.z - a.z, a.goal.x - a.x) - a.heading
    a.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 3)
    a.speed = PACE[a.kind].walk
    this.walk(a, dt)
  }

  private settle(a: Animal): void {
    Object.assign(a, { state: 'roam', lift: 0, speed: 0, goal: null, timer: 1 + this.random() * 4 })
  }

  private walk(a: Animal, dt: number): void {
    const x = a.x + Math.cos(a.heading) * a.speed * dt
    const z = a.z + Math.sin(a.heading) * a.speed * dt
    if (this.openTo(a, x, z) || !this.openTo(a, a.x, a.z)) {
      a.x = x
      a.z = z
      return
    }
    // Something is in the way. Turn along it.
    a.heading += (a.id % 2 ? 1 : -1) * (0.9 + this.random())
    if (a.state === 'roam') a.goal = null
  }

  /** Somewhere to go: a full feeder, a drink, or another patch of cover. */
  private choose(a: Animal): void {
    const near = (list: Tile[], reach: number) => {
      for (let i = 0; i < 14; i++) {
        const t = this.pick(list)
        if (t && Math.hypot(t.x - a.x, t.z - a.z) < reach) return { x: t.x + 0.5, z: t.z + 0.5 }
      }
      return null
    }
    a.timer = 2 + this.random() * 4
    if (a.kind === 'duck') {
      a.goal = near(this.marsh, 7)
      return
    }
    const feeder = this.feederList.find((f) => Math.hypot(f.x - a.x, f.z - a.z) < FEEDER_RANGE && this.economy.conditionOf(f.id) > 30)
    const roll = this.random()
    if (feeder && roll < 0.45) {
      const angle = this.random() * 6.28
      a.goal = { x: feeder.x + 0.5 + Math.cos(angle) * 0.9, z: feeder.z + 0.5 + Math.sin(angle) * 0.9 }
    } else if (roll < 0.6 && this.shoreNear(a)) {
      a.goal = this.shoreNear(a)
    } else a.goal = near(this.woodland, 9)
  }

  /** Dry ground beside the closest water, for a drink. */
  private shoreNear(a: Animal): { x: number; z: number } | null {
    for (let r = 1; r < 9; r++) {
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
        const x = Math.floor(a.x) + dx
        const z = Math.floor(a.z) + dz
        if (this.terrain.inBounds(x, z) && this.terrain.tileHeight(x, z) < 0) return { x: x + 0.5 - Math.sign(dx), z: z + 0.5 - Math.sign(dz) }
      }
    }
    return null
  }

  // ---- For the player's hunt ----

  /** Bring an animal past a stand from out of sight. */
  bring(kind: Species, stand: { x: number; z: number }, bearing: number): Animal | null {
    for (let i = 0; i < 30; i++) {
      // Mostly from the side the hunter is watching.
      const angle = bearing + (this.random() - 0.5) * (i < 15 ? 2 : 6.28)
      if (kind === 'duck' || kind === 'pheasant') {
        // Birds cross in front, a little to one side of the stand.
        const a = this.spawn(kind, stand.x + Math.cos(angle) * 15, stand.z + Math.sin(angle) * 15)
        const past = { x: stand.x + Math.cos(angle + 1.57) * (3 + this.random() * 4), z: stand.z + Math.sin(angle + 1.57) * (3 + this.random() * 4) }
        Object.assign(a, { state: 'fly', lift: 1.8 + this.random() * 1.6, speed: 3 + this.random() * 1.2, heading: Math.atan2(past.z - a.z, past.x - a.x), timer: 9 })
        return a
      }
      const far = 9 + this.random() * 5
      const from = { x: stand.x + Math.cos(angle) * far, z: stand.z + Math.sin(angle) * far }
      const probe = { kind } as Animal
      if (!this.openTo(probe, from.x, from.z)) continue
      const a = this.spawn(kind, from.x, from.z)
      const near = 4 + this.random() * 4
      a.goal = { x: stand.x + Math.cos(angle + 0.5) * near, z: stand.z + Math.sin(angle + 0.5) * near }
      a.heading = Math.atan2(a.goal.z - a.z, a.goal.x - a.x)
      return a
    }
    return null
  }

  take(id: number): Animal | null {
    const a = this.animals.find((b) => b.id === id && b.state !== 'down')
    if (!a) return null
    Object.assign(a, { state: 'down', speed: 0, goal: null, timer: 5 })
    return a
  }
}

import { lift } from './Club'
import { tilesIn } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { DAY_SECONDS, DOCKHAND_PRESTIGE, DOCKHAND_SPEED, SLIP_TERMS, SUPERYACHT_STARS } from './GameBalanceConfig'
import type { EconomyManager } from './EconomyManager'
import type { Sale } from './AgentManager'
import { Heap } from './Heap'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isSlip } from './types'
import type { ObjectType, PlacedObject, Result, SlipType, Tile, TileRect, Turn } from './types'

export type BoatKind = 'dinghy' | 'sailboat' | 'cruiser' | 'superyacht' | 'sloop'

export interface BoatSpec {
  name: string
  draft: number
  /** Cruising speed for visitors, in tiles/s. */
  cruise: number
  /** Sailing: hull speed limit in knots, and how fast it answers the helm and the wind. */
  hullSpeed: number
  agility: number
}

export const BOATS: Record<BoatKind, BoatSpec> = {
  dinghy: { name: 'Dinghy', draft: 0.35, cruise: 2, hullSpeed: 8, agility: 1.5 },
  sailboat: { name: 'Sailboat', draft: 0.75, cruise: 2.2, hullSpeed: 10, agility: 1 },
  cruiser: { name: 'Motor Cruiser', draft: 0.75, cruise: 2.8, hullSpeed: 10, agility: 1 },
  superyacht: { name: 'Superyacht', draft: 1.7, cruise: 2, hullSpeed: 12, agility: 0.6 },
  sloop: { name: 'Racing Sloop', draft: 1.7, cruise: 2, hullSpeed: 14, agility: 0.8 },
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const VACANCY_SECONDS = 40
const ROUTE_RETRY_SECONDS = 4
const TRIP_LIMIT = 150
/** Boats come from and leave for a point this far off, or the edge of the map if that is nearer. */
const OFFING = 110

// ---- Placement rules ----

function touches(rect: TileRect, test: (t: Tile) => boolean): boolean {
  for (const t of tilesIn(rect)) {
    for (const [dx, dz] of NEIGHBOURS) {
      const n = { x: t.x + dx, z: t.z + dz }
      const inside = n.x >= rect.x && n.x < rect.x + rect.w && n.z >= rect.z && n.z < rect.z + rect.d
      if (!inside && n.x >= 0 && n.z >= 0 && n.x < GRID && n.z < GRID && test(n)) return true
    }
  }
  return false
}

const onPier = (rect: TileRect, terrain: TerrainManager) => touches(rect, (t) => terrain.tileSurface(t.x, t.z) === Surface.Pier)

/** Whether the water under a marina object is still deep enough. */
export function checkMarinaTerrain(type: ObjectType, rect: TileRect, terrain: TerrainManager): boolean {
  const need = OBJECT_DEFS[type].marina?.minDepth ?? 0
  for (const t of tilesIn(rect)) if (terrain.depthOf(t.x, t.z) < need - 1e-3) return false
  return true
}

export function checkMarinaPlacement(type: ObjectType, rect: TileRect, terrain: TerrainManager, course: CourseManager): Result {
  if (type === 'yachtclub') {
    const near = { x: Math.max(0, rect.x - 3), z: Math.max(0, rect.z - 3), w: rect.w + 6, d: rect.d + 6 }
    for (const t of tilesIn(near)) if (terrain.depthOf(t.x, t.z) > 0) return { ok: true }
    return { ok: false, reason: 'The Yacht Club must be within 3 tiles of the water' }
  }
  const rule = OBJECT_DEFS[type].marina
  if (!rule) return { ok: true }
  for (const t of tilesIn(rect)) {
    if (terrain.tileSurface(t.x, t.z) === Surface.Pier) return { ok: false, reason: 'That goes beside the pier, not on it' }
  }
  if (!checkMarinaTerrain(type, rect, terrain)) {
    const deep = rule.minDepth >= 1.8 ? 'deep harbor water (navy on the Depth Chart)' : rule.minDepth >= 0.8 ? 'medium or deep water' : 'open water'
    return { ok: false, reason: rule.kind === 'course' ? 'That floats on open water' : `Every tile needs ${deep}. Dredge first` }
  }
  if (rule.onPier && !onPier(rect, terrain)) return { ok: false, reason: 'That must touch a pier' }
  if (type === 'slipsuper' && !course.built.some((o) => o.type === 'yachtclub')) {
    return { ok: false, reason: 'Superyachts need a Yacht Club first' }
  }
  return { ok: true }
}

/** The requested turn if it fits, or else the first one that does. */
export function fitTurn(type: ObjectType, center: Tile, turn: Turn, course: CourseManager): Turn {
  if (!OBJECT_DEFS[type].marina?.onPier) return turn
  for (let i = 0; i < 4; i++) {
    const t = ((turn + i) % 4) as Turn
    if (course.canPlace(type, center, t).ok) return t
  }
  return turn
}

/** Pier tiles that could be laid from this list, in an order that keeps each one connected. */
export function connectedPiers(tiles: Tile[], terrain: TerrainManager, course: CourseManager): Tile[] {
  const laid = new Set<number>()
  const key = (x: number, z: number) => z * GRID + x
  const anchored = (t: Tile) => {
    if (terrain.depthOf(t.x, t.z) <= 0) return true
    return NEIGHBOURS.some(([dx, dz]) => {
      const x = t.x + dx
      const z = t.z + dz
      return terrain.inBounds(x, z) && (laid.has(key(x, z)) || terrain.tileSurface(x, z) === Surface.Pier || terrain.depthOf(x, z) <= 0)
    })
  }
  const open = tiles.filter((t) => terrain.inBounds(t.x, t.z) && terrain.tileSurface(t.x, t.z) !== Surface.Pier && !course.objectAt(t))
  const out: Tile[] = []
  for (let grew = true; grew; ) {
    grew = false
    for (const t of open) {
      if (laid.has(key(t.x, t.z)) || !anchored(t)) continue
      laid.add(key(t.x, t.z))
      out.push(t)
      grew = true
    }
  }
  return out
}

/** A stem of three tiles with a five-tile head. Turn 0 points north. */
export function tDockTiles(center: Tile, turn: Turn): Tile[] {
  const shape = [[0, 1], [0, 0], [0, -1], [-2, -2], [-1, -2], [0, -2], [1, -2], [2, -2]]
  return shape.map(([x, z]) => {
    for (let i = 0; i < turn; i++) [x, z] = [-z, x]
    return { x: center.x + x, z: center.z + z }
  })
}

// ---- Boats ----

export interface Boat {
  id: number
  kind: BoatKind
  slipId: number
  state: 'arriving' | 'docked' | 'leaving'
  x: number
  z: number
  heading: number
  /** Current speed in tiles/s. */
  speed: number
  route: Tile[]
  leg: number
  timer: number
}

export type SlipStatus = 'yours' | 'occupied' | 'expected' | 'vacant' | 'cut off'

/** Piers, slips, visiting boats and what they earn. */
export class MarinaManager {
  boats: Boat[] = []
  readonly owned = new Set<number>()
  onSale: (sale: Sale, slipId: number) => void = () => {}
  /** A boat has tied up with a party aboard. */
  onBerth: (slip: PlacedObject, party: number) => void = () => {}
  /** Draw fuel for one boat. False when the tanks are empty. */
  refuel: () => boolean = () => true
  /** Dockhands on duty. */
  hands = 0
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly random: () => number
  private readonly routes = new Map<number, { version: number; at: number; route: Tile[] | null }>()
  private clock = 0
  private nextId = 1

  constructor(terrain: TerrainManager, course: CourseManager, economy: EconomyManager, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.random = random
  }

  reset(): void {
    this.boats = []
    this.routes.clear()
  }

  /** Give up a player's boat for half its price. Returns the refund. */
  sell(slipId: number, type: ObjectType): number {
    return this.owned.delete(slipId) && isSlip(type) ? SLIP_TERMS[type].ownCost / 2 : 0
  }

  /** Lift pier tiles, unless something still needs them. */
  liftPiers(rect: TileRect): { lifted: number; blocked: boolean } {
    let lifted = 0
    let blocked = false
    for (const t of tilesIn(rect)) {
      if (!this.terrain.inBounds(t.x, t.z) || this.terrain.tileSurface(t.x, t.z) !== Surface.Pier) continue
      this.terrain.setPier(t, false)
      const stranded = this.course.built.some((o) => OBJECT_DEFS[o.type].marina?.onPier && !onPier(this.course.rectOf(o), this.terrain))
      if (stranded) {
        this.terrain.setPier(t, true)
        blocked = true
      } else lifted++
    }
    return { lifted, blocked }
  }

  restoreOwned(ids: number[]): void {
    this.owned.clear()
    for (const id of ids) this.owned.add(id)
  }

  get slips(): PlacedObject[] {
    return this.course.built.filter((o) => isSlip(o.type))
  }

  /** Buoys in the order they were placed. */
  get buoys(): { x: number; z: number }[] {
    return this.course.built.filter((o) => o.type === 'buoy').sort((a, b) => a.id - b.id).map((o) => this.course.centerOf(o))
  }

  get hasClub(): boolean {
    return this.has('yachtclub')
  }

  /** Daily membership fees from every slip once the Yacht Club is open. */
  get membershipPerDay(): number {
    if (!this.hasClub) return 0
    return this.slips.reduce((sum, s) => sum + this.economy.priceOf('marina', SLIP_TERMS[s.type as SlipType].membership, s.id), 0)
  }

  /** Why a slip is empty, when there is something to do about it. */
  waitingFor(slip: PlacedObject): string | null {
    return slip.type === 'slipsuper' && this.economy.stars < SUPERYACHT_STARS ? `Superyachts call once Club Prestige reaches ${SUPERYACHT_STARS} stars` : null
  }

  status(slipId: number): SlipStatus {
    if (this.owned.has(slipId)) return 'yours'
    const boat = this.boats.find((b) => b.slipId === slipId)
    if (boat) return boat.state === 'arriving' ? 'expected' : 'occupied'
    const known = this.routes.get(slipId)
    return known && !known.route ? 'cut off' : 'vacant'
  }

  /** The way boats in a slip point: away from its pier. */
  slipHeading(slip: PlacedObject): number {
    const rect = this.course.rectOf(slip)
    const pierAt = (r: TileRect) => {
      let n = 0
      for (const t of tilesIn(r)) if (this.terrain.tileSurface(t.x, t.z) === Surface.Pier) n++
      return n / (r.w * r.d)
    }
    const vertical = rect.d >= rect.w
    if (vertical) {
      const north = pierAt({ x: rect.x, z: rect.z - 1, w: rect.w, d: 1 })
      return north > pierAt({ x: rect.x, z: rect.z + rect.d, w: rect.w, d: 1 }) ? Math.PI / 2 : -Math.PI / 2
    }
    const west = pierAt({ x: rect.x - 1, z: rect.z, w: 1, d: rect.d })
    return west > pierAt({ x: rect.x + rect.w, z: rect.z, w: 1, d: rect.d }) ? 0 : Math.PI
  }

  /** Whether a boat of this draft can float over a tile without hitting anything. */
  navigable(x: number, z: number, draft: number, ownSlip = -1): boolean {
    if (!this.terrain.inBounds(x, z) || this.terrain.depthOf(x, z) < draft || this.terrain.tileSurface(x, z) === Surface.Pier) return false
    const o = this.course.objectAt({ x, z })
    return !o || o.type === 'buoy' || o.type === 'slalom' || o.id === ownSlip
  }

  /** Shortest deep-water route from a slip to the edge of the map, or null. Remembered until the map changes. */
  routeToSea(slip: PlacedObject): Tile[] | null {
    const version = this.terrain.heightVersion + this.terrain.surfaceVersion + this.course.version
    const known = this.routes.get(slip.id)
    if (known && known.version === version) return known.route
    const terms = SLIP_TERMS[slip.type as SlipType]
    const draft = Math.max(...terms.visitors.map((k) => BOATS[k].draft))
    const route = this.findRoute(slip, draft)
    this.routes.set(slip.id, { version, at: this.clock, route })
    return route
  }

  /** Where a boat starts sailing: just outside its slip, or in open water near the marina or the middle of the map. */
  launchPoint(slip: PlacedObject | null): { x: number; z: number; heading: number } | null {
    const route = slip && this.routeToSea(slip)
    if (slip && route) {
      const rect = this.course.rectOf(slip)
      const i = route.findIndex((t) => t.x < rect.x - 1 || t.z < rect.z - 1 || t.x > rect.x + rect.w || t.z > rect.z + rect.d)
      const a = route[Math.max(0, i)]
      const b = route[Math.min(route.length - 1, i + 3)]
      return { x: a.x + 0.5, z: a.z + 0.5, heading: Math.atan2(b.z - a.z, b.x - a.x) }
    }
    if (slip) return null
    const near = this.slips[0] ?? { x: GRID / 2, z: GRID / 2 }
    // Room to turn is best. Any water a boat can sit in will do if there is none.
    for (const room of [6, 1]) {
      let best: Tile | null = null
      let bestDistance = Infinity
      const around = [-room, 0, room]
      for (let z = room + 1; z < GRID - room - 1; z++) {
        for (let x = room + 1; x < GRID - room - 1; x++) {
          const d = Math.hypot(x - near.x, z - near.z)
          if (d < bestDistance && around.every((i) => around.every((j) => this.navigable(x + i, z + j, 1)))) {
            best = { x, z }
            bestDistance = d
          }
        }
      }
      if (best) return { x: best.x + 0.5, z: best.z + 0.5, heading: Math.PI / 2 }
    }
    return null
  }

  step(dt: number): void {
    this.clock += dt
    for (const id of this.owned) if (!this.course.objects.has(id)) this.owned.delete(id)
    const fees = (this.membershipPerDay * dt) / DAY_SECONDS
    if (fees) this.economy.earn('marina', fees)

    const eager = (0.6 + Math.min(1.4, this.economy.prestigePoints / 110) + (this.hasClub ? 0.4 : 0)) * lift(this.economy.state.club, 'sport') * (1 + this.economy.boost.boats)
    for (const slip of this.slips) {
      // The grandest yachts only call at a club with a name.
      if (slip.type === 'slipsuper' && this.economy.stars < SUPERYACHT_STARS) continue
      const level = this.economy.levelOf('marina', slip.id)
      const chance = (dt / VACANCY_SECONDS) * eager * Math.max(0.05, 1.95 - level * 0.95)
      if (this.owned.has(slip.id) || this.boats.some((b) => b.slipId === slip.id)) continue
      const known = this.routes.get(slip.id)
      if (known && !known.route && this.clock - known.at < ROUTE_RETRY_SECONDS) continue
      if (known && this.random() > chance) continue
      const route = this.routeToSea(slip)
      if (route && known) this.dispatch(slip, route)
    }
    for (const b of this.boats) this.move(b, dt)
    this.boats = this.boats.filter((b) => b.timer > -1)
  }

  private has(type: ObjectType): boolean {
    for (const o of this.course.built) if (o.type === type && !this.economy.unfinished(o.id)) return true
    return false
  }

  private dispatch(slip: PlacedObject, route: Tile[]): void {
    const terms = SLIP_TERMS[slip.type as SlipType]
    const inbound = route.toReversed()
    const [a, b] = [inbound[0], inbound[Math.min(3, inbound.length - 1)]]
    this.boats.push({
      id: this.nextId++,
      kind: terms.visitors[Math.floor(this.random() * terms.visitors.length)],
      slipId: slip.id,
      state: 'arriving',
      x: a.x + 0.5,
      z: a.z + 0.5,
      heading: Math.atan2(b.z - a.z, b.x - a.x),
      speed: 0,
      route: inbound,
      leg: 0,
      timer: TRIP_LIMIT,
    })
  }

  private move(boat: Boat, dt: number): void {
    boat.timer -= boat.state === 'docked' ? dt * (1 + DOCKHAND_SPEED * this.hands + this.economy.boost.boats * 0.5) : dt
    const slip = this.course.objects.get(boat.slipId)
    if (!slip && boat.state !== 'leaving') {
      // The slip was demolished, so head back out the way it came.
      boat.route = boat.route.slice(0, Math.max(2, boat.leg + 1)).reverse()
      boat.leg = 0
      boat.state = 'leaving'
      boat.slipId = -1
      boat.timer = TRIP_LIMIT
    }
    if (boat.state === 'docked') {
      boat.speed = 0
      if (boat.timer <= 0 && slip) this.castOff(boat, slip)
      return
    }
    if (boat.timer <= 0) {
      boat.timer = -2
      return
    }

    const spec = BOATS[boat.kind]
    if (boat.state === 'arriving' && slip) {
      const c = this.course.centerOf(slip)
      const left = Math.hypot(c.x - boat.x, c.z - boat.z)
      const rect = this.course.rectOf(slip)
      if (left < Math.max(rect.w, rect.d) / 2 + 0.8) {
        // Ease into the berth and line up with it.
        const ease = 1 - Math.exp(-dt * 1.8 * (1 + DOCKHAND_SPEED * this.hands + this.economy.boost.boats * 0.5))
        boat.x += (c.x - boat.x) * ease
        boat.z += (c.z - boat.z) * ease
        boat.heading += turnTo(boat.heading, this.slipHeading(slip)) * ease
        boat.speed = Math.min(boat.speed, left)
        if (left < 0.08) this.berth(boat, slip)
        return
      }
    }
    while (boat.leg < boat.route.length - 1 && Math.hypot(boat.route[boat.leg].x + 0.5 - boat.x, boat.route[boat.leg].z + 0.5 - boat.z) < 1.1) boat.leg++
    const goal = boat.route[boat.leg]
    const dx = goal.x + 0.5 - boat.x
    const dz = goal.z + 0.5 - boat.z
    if (boat.state === 'leaving' && boat.leg === boat.route.length - 1 && Math.hypot(dx, dz) < 1.1) {
      boat.timer = -2
      return
    }
    const off = turnTo(boat.heading, Math.atan2(dz, dx))
    const rate = 1.9 * dt
    boat.heading += Math.max(-rate, Math.min(rate, off))
    const wanted = spec.cruise * Math.max(0.12, Math.cos(Math.min(Math.PI / 2, Math.abs(off))))
    boat.speed += (wanted - boat.speed) * Math.min(1, dt * 1.5)
    boat.x += Math.cos(boat.heading) * boat.speed * dt
    boat.z += Math.sin(boat.heading) * boat.speed * dt
  }

  private berth(boat: Boat, slip: PlacedObject): void {
    const terms = SLIP_TERMS[slip.type as SlipType]
    boat.state = 'docked'
    boat.timer = 50 + this.random() * 40
    this.onBerth(slip, { dinghy: 1, sailboat: 2, cruiser: 2, superyacht: 4, sloop: 1 }[boat.kind])
    boat.heading = this.slipHeading(slip)
    this.economy.state.boatVisits++
    this.economy.state.prestige += terms.prestige * (1 + DOCKHAND_PRESTIGE * this.hands)
    this.charge(slip, terms.rent)
  }

  private castOff(boat: Boat, slip: PlacedObject): void {
    const terms = SLIP_TERMS[slip.type as SlipType]
    if (this.has('fueldock')) {
      const big = terms.fuel > 0 && boat.kind !== 'sailboat'
      if (this.refuel()) this.charge(slip, big ? terms.fuel : 45)
    }
    // With the channel closed the boat waits for it to be cleared.
    const route = this.routeToSea(slip)
    if (!route) {
      boat.timer = 5
      return
    }
    Object.assign(boat, { state: 'leaving', route, leg: 0, timer: TRIP_LIMIT })
  }

  private charge(slip: PlacedObject, base: number): void {
    const amount = this.economy.priceOf('marina', base * (1 + this.economy.boost.fee.marina), slip.id)
    this.economy.earn('marina', amount)
    this.onSale({ ...this.course.centerOf(slip), amount }, slip.id)
  }

  /** Dijkstra over navigable tiles, keeping clear of the shallows where there is room. */
  private findRoute(slip: PlacedObject, draft: number): Tile[] | null {
    return this.routeFrom(this.course.centerOf(slip), draft, slip.id)
  }

  /** The way out to sea from any point on the water. A vessel may cross its own berth, but not what stands on `solid` ground. */
  routeFrom(c: { x: number; z: number }, draft: number, ownId: number, solid?: (x: number, z: number) => boolean): Tile[] | null {
    const size = GRID * GRID
    const distance = new Float32Array(size).fill(Infinity)
    const from = new Int32Array(size).fill(-1)
    const heap = new Heap()
    const open = (x: number, z: number) => this.navigable(x, z, draft, ownId) && !solid?.(x, z)
    const start = Math.floor(c.z) * GRID + Math.floor(c.x)
    distance[start] = 0
    heap.push(0, start)
    while (heap.size) {
      const d = heap.least
      const i = heap.pop()
      if (d > distance[i]) continue
      const x = i % GRID
      const z = Math.floor(i / GRID)
      if (x === 0 || z === 0 || x === GRID - 1 || z === GRID - 1 || (d >= OFFING && Math.hypot(x - c.x, z - c.z) > OFFING * 0.6)) {
        const route: Tile[] = []
        for (let n = i; n >= 0; n = from[n]) route.push({ x: n % GRID, z: Math.floor(n / GRID) })
        return route.reverse()
      }
      for (const [dx, dz] of NEIGHBOURS) {
        const nx = x + dx
        const nz = z + dz
        if (!open(nx, nz)) continue
        const crowded = NEIGHBOURS.some(([ox, oz]) => this.terrain.inBounds(nx + ox, nz + oz) && !open(nx + ox, nz + oz))
        const next = Math.fround(d + (crowded ? 3 : 1))
        const n = nz * GRID + nx
        if (next < distance[n]) {
          distance[n] = next
          from[n] = i
          heap.push(next, n)
        }
      }
    }
    return null
  }
}

/** Smallest signed turn from one heading to another. */
export function turnTo(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

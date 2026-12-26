import { areaOf } from './AgentManager'
import type { AgentManager, Guest } from './AgentManager'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { finely, lotOf } from './Parking'
import type { Lot } from './Parking'
import { streetsOf } from './Streets'
import type { EconomyManager } from './EconomyManager'
import { Heap } from './Heap'
import { smoothLine, wantsPath } from './PathPlanner'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isLodging } from './types'
import type { Archetype, PlacedObject, Tile, TileRect } from './types'

/** Cars that bring guests in and wait in the car parks until they leave, and shuttles that carry them between buildings. Both keep to Estate Roads. */

export type VehicleKind = 'sedan' | 'wagon' | 'shuttle'
interface Spot {
  x: number
  z: number
}

export interface Vehicle {
  id: number
  kind: VehicleKind
  color: string
  x: number
  z: number
  /** Radians from east, turning towards south. */
  heading: number
  speed: number
  /** From 0 to 1 as it comes into view or drives off. */
  shown: number
  line: Spot[]
  /** Distance along the line at each point. */
  along: number[]
  gone: number
  tiles: number[]
  timer: number
  held: number
  /** Guests still to be let out of a car. */
  party: Archetype[]
  /** Where a car is in its visit: waiting to set off, bringing guests, going to its bay, parked, backing out, being brought back by the valet, at the kerb for its guests, or driving off. */
  stage: 'new' | 'drop' | 'bay' | 'parked' | 'back' | 'fetch' | 'door' | 'out'
  /** The bay it has. */
  lot: number
  bay: number
  /** The guests who came in it. It waits until they have all gone. */
  owners: number[]
  /** The valet is bringing it back to its guests. */
  called: boolean
  /** Seconds at the kerb for them. */
  stood: number
  /** Distances along the line between which it is off the road, going slowly. */
  yard: [number, number]
  /** How far it has climbed onto the paving of a car park. */
  raised: number
  /** Seconds spent waiting at a crossing. */
  waited: number
  /** The road tile of the kerb it has to itself, or -1. */
  kerb: number
  /** Seconds spent standing in traffic. */
  still: number
  /** Slipping out of sight, to finish its trip there. */
  fading: boolean
  /** How far short of the kerb it waits. */
  back: number
  /** Seconds spent waiting to enter a junction. */
  boxed: number
  /** When it, or whoever heads its queue, last had to wait for a kerb. */
  queued: number
  riders: { guest: Guest; stop: number }[]
  /** The stop a shuttle is at or heading for. */
  stop: number
}

interface Stop {
  tile: number
  /** The building it serves. */
  rect: TileRect
  drop: number
}

const TOP_SPEED: Record<VehicleKind, number> = { sedan: 5.6, wagon: 5.2, shuttle: 4.6 }
export const VEHICLE_LENGTH: Record<VehicleKind, number> = { sedan: 1.17, wagon: 1.2, shuttle: 1.8 }
const COLORS = ['#f2f1ec', '#23262b', '#8b9199', '#5d1f24', '#1f3553', '#d8d2c2', '#33443a', '#6f7f8c']
const SHUTTLE_COLOR = '#1f6b4a'
const ACCELERATION = 4.5
const MAX_CARS = 9
const CAR_SEATS = 4
const SHUTTLE_SEATS = 10
/** A shuttle needs this many places to stop and tiles of road before it is worth running. */
const SHUTTLE_STOPS = 3
const SHUTTLE_ROAD = 24
const WAITS = 2.6
const VALET_FEE = 35
/** How far back to stop at least while the kerb is taken. */
const KERB_BACK = 2.5
/** Longest wait to enter a junction. */
const BOX_PATIENCE = 12
/** Cars for one door set off at least this many seconds apart, and no more than this many at once, so that they never queue. */
const APART = 7
const KERB_CARS = 2
/** Seconds a vehicle may stand behind another before it finishes its trip some other way. */
const STANDS = 1.5
/** Longest a car stops for people on a crossing. */
const YIELDS = 4
/** Seconds a car takes to let its guests out. */
const SETS_DOWN = 1.8
/** The valet sets off once a whole party is this near to the stand. */
const VALET_CALL = 14
/** Longest a car stands at the kerb for its guests. */
const VALET_STANDS = 10
/** How far a road may be from a building it serves, with a bike lane and sidewalk between. */
const KERB = 4
/** Guests with less far to walk than this do not wait for a lift. */
const WORTH_RIDING = 14
const AHEAD: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const at = (i: number): Tile => ({ x: i % GRID, z: Math.floor(i / GRID) })
const middle = (i: number): Spot => ({ x: (i % GRID) + 0.5, z: Math.floor(i / GRID) + 0.5 })
const centre = (r: TileRect): Spot => ({ x: r.x + r.w / 2, z: r.z + r.d / 2 })
const inMap = (x: number, z: number) => x >= 0 && z >= 0 && x < GRID && z < GRID

export class Traffic {
  vehicles: Vehicle[] = []
  /** Lifts given since the game was opened. */
  rides = 0
  private road = new Uint8Array(GRID * GRID)
  private piece = new Int32Array(GRID * GRID)
  /** Road tiles to keep clear: crossings, and where ways meet. */
  private box = new Uint8Array(GRID * GRID)
  private entry = -1
  private stops: Stop[] = []
  private lots = new Map<number, Lot>()
  private valet = -1
  private valetTile = -1
  private clock = 0
  /** When a car last set off for each door. */
  private sentTo = new Map<number, number>()
  private seen = ''
  private nextId = 1
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly agents: AgentManager
  private readonly random: () => number

  constructor(terrain: TerrainManager, course: CourseManager, economy: EconomyManager, agents: AgentManager, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.agents = agents
    this.random = random
    agents.onArrive = (kind) => this.bring(kind)
  }

  /** Catch up with a change made while the game is paused. */
  sync(): void {
    this.refresh()
  }

  reset(): void {
    this.vehicles = []
    this.sentTo.clear()
    this.agents.enRoute = 0
    this.agents.finder.taken = new Set()
    this.seen = ''
  }

  // ---- The road network ----

  private refresh(): void {
    const { terrain, course, economy } = this
    const works = Object.keys(economy.state.works).length
    const version = `${terrain.surfaceVersion}/${terrain.heightVersion}/${course.version}/${works}/${economy.state.shuttles}`
    if (version === this.seen) return
    this.seen = version
    for (let i = 0; i < this.road.length; i++) {
      if (terrain.surfaces[i] !== Surface.Road) {
        this.road[i] = 0
        continue
      }
      const o = course.objectAt(at(i))
      this.road[i] = !o || OBJECT_DEFS[o.type].walkable ? 1 : 0
    }
    this.label()
    this.findBoxes()
    this.findStops()
    this.findLots()
    const fine = (v: Vehicle) => v.tiles.every((i) => this.road[i]) && (v.kind !== 'shuttle' || this.stops[v.stop]) && (v.lot < 0 || this.lots.get(v.lot)?.bays[v.bay] !== undefined)
    for (const v of this.vehicles) if (!fine(v)) this.unload(v)
    this.vehicles = this.vehicles.filter(fine)
    this.keepShuttles()
  }

  /** A tile is part of a junction when the road runs on for more than its width both ways. */
  private findBoxes(): void {
    const { crossing } = streetsOf(this.terrain)
    const run = (i: number, step: number) => {
      let n = 1
      for (const way of [step, -step]) for (let j = i + way; n < 7 && j >= 0 && j < this.road.length && this.road[j]; j += way) n++
      return n
    }
    for (let i = 0; i < this.road.length; i++) this.box[i] = this.road[i] && (crossing[i] || (run(i, 1) > 5 && run(i, GRID) > 5)) ? 1 : 0
  }

  private inBox(p: Spot): boolean {
    return this.box[Math.floor(p.z) * GRID + Math.floor(p.x)] === 1
  }

  /** How far short of the kerb to wait: the nearest stretch of plain road that a vehicle fits on. */
  private backFrom(v: Vehicle): number {
    const end = v.along[v.along.length - 1]
    const half = VEHICLE_LENGTH[v.kind] / 2
    for (let d = KERB_BACK; d < 7 && d < end; d += 0.3) if (![-half, 0, half].some((k) => this.inBox(this.pointAt(v, end - d + k)))) return d
    return 5
  }

  private label(): void {
    this.piece.fill(0)
    let n = 0
    for (let i = 0; i < this.road.length; i++) {
      if (!this.road[i] || this.piece[i]) continue
      this.piece[i] = ++n
      const queue = [i]
      for (const q of queue) {
        const { x, z } = at(q)
        for (const [dx, dz] of AHEAD) {
          const m = (z + dz) * GRID + x + dx
          if (!inMap(x + dx, z + dz) || !this.road[m] || this.piece[m]) continue
          this.piece[m] = n
          queue.push(m)
        }
      }
    }
  }

  /** The road tile nearest to a building's front door, or -1. */
  private doorstep(o: PlacedObject): number {
    const { crossing } = streetsOf(this.terrain)
    const rect = this.course.rectOf(o)
    const door = toWorld(o, 0, OBJECT_DEFS[o.type].size[1] / 2 + 0.5)
    let tile = -1
    let near = Infinity
    for (const t of tilesIn({ x: rect.x - KERB, z: rect.z - KERB, w: rect.w + KERB * 2, d: rect.d + KERB * 2 })) {
      if (!inMap(t.x, t.z) || !this.road[t.z * GRID + t.x]) continue
      // Do not stop on a crossing, nor with an end over one.
      const over = [0, 1, -1, GRID, -GRID].findIndex((k) => crossing[t.z * GRID + t.x + k])
      const far = Math.hypot(t.x + 0.5 - door.x, t.z + 0.5 - door.z) + (over === 0 ? 6 : over > 0 ? 2 : 0)
      if (far < near) [tile, near] = [t.z * GRID + t.x, far]
    }
    return tile
  }

  /** The road tile nearest to where the pier of a ferry dock meets the land, or -1. */
  private quayside(rect: TileRect): number {
    const { terrain } = this
    const seen = new Set<number>()
    const queue = [...tilesIn({ x: rect.x - 1, z: rect.z - 1, w: rect.w + 2, d: rect.d + 2 })].filter((t) => terrain.tileSurface(t.x, t.z) === Surface.Pier)
    for (const t of queue) {
      if (seen.size > 400) break
      for (const n of tilesIn({ x: t.x - 2, z: t.z - 2, w: 5, d: 5 })) if (this.road[n.z * GRID + n.x]) return n.z * GRID + n.x
      for (const [dx, dz] of AHEAD) {
        const i = (t.z + dz) * GRID + t.x + dx
        if (!inMap(t.x + dx, t.z + dz) || seen.has(i) || terrain.tileSurface(t.x + dx, t.z + dz) !== Surface.Pier) continue
        seen.add(i)
        queue.push(at(i))
      }
    }
    return -1
  }

  private findStops(): void {
    const { course, economy } = this
    const all: Stop[] = []
    let gate: PlacedObject | undefined
    for (const o of course.built) {
      if ((!wantsPath(o.type) && o.type !== 'ferryport') || o.type === 'tee' || economy.unfinished(o.id)) continue
      const rect = course.rectOf(o)
      const tile = o.type === 'ferryport' ? this.quayside(rect) : this.doorstep(o)
      if (tile < 0) continue
      if (o.type === 'gate') gate = o
      all.push({ tile, rect, drop: o.type === 'clubhouse' ? 3 : isLodging(o.type) ? 1.5 : 0 })
    }
    // One piece of road is served: the one with most places on it.
    const count = new Map<number, number>()
    for (const s of all) count.set(this.piece[s.tile], (count.get(this.piece[s.tile]) ?? 0) + 1)
    const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
    const served = all.filter((s) => this.piece[s.tile] === main).sort((a, b) => b.drop - a.drop)
    // Neighbours share a stop.
    this.stops = []
    let left = served
    while (left.length && this.stops.length < 12) {
      const from = this.stops[this.stops.length - 1] ?? left[0]
      const far = (s: Stop) => Math.hypot(at(s.tile).x - at(from.tile).x, at(s.tile).z - at(from.tile).z)
      const next = left.reduce((a, b) => (far(b) < far(a) ? b : a))
      this.stops.push(next)
      left = left.filter((s) => s !== next && Math.hypot(at(s.tile).x - at(next.tile).x, at(s.tile).z - at(next.tile).z) > 5)
    }
    // Cars come in from the edge of the map if the road runs that far, or else through the gate.
    this.entry = -1
    if (main === undefined) return
    for (let k = 0; k < GRID && this.entry < 0; k++) {
      for (const i of [k, (GRID - 1) * GRID + k, k * GRID, k * GRID + GRID - 1]) if (this.piece[i] === main) this.entry = i
    }
    if (this.entry < 0 && gate) this.entry = all.find((s) => this.piece[s.tile] === main && s.rect.x === course.rectOf(gate).x && s.rect.z === course.rectOf(gate).z)?.tile ?? -1
  }

  private findLots(): void {
    const { course, economy, terrain } = this
    this.lots.clear()
    this.valet = this.valetTile = -1
    const main = this.stops.length ? this.piece[this.stops[0].tile] : 0
    const roadAt = (x: number, z: number) => {
      if (!inMap(x, z)) return -1
      const i = z * GRID + x
      if (this.road[i]) return this.piece[i] === main ? i : -1
      const o = course.objectAt({ x, z })
      return (o && OBJECT_DEFS[o.type].protected) || terrain.tileHeight(x, z) <= 0.01 ? -1 : null
    }
    for (const o of course.built) {
      if (economy.unfinished(o.id)) continue
      if (o.type === 'valetstand') {
        this.valet = o.id
        const tile = this.doorstep(o)
        if (main && tile >= 0 && this.piece[tile] === main) this.valetTile = tile
      }
      const lot = main ? lotOf(o, course.rectOf(o), roadAt) : null
      if (lot?.bays.length) this.lots.set(o.id, lot)
    }
  }

  /** A free bay near where a party is going. */
  private freeBay(near: TileRect): { lot: number; bay: number } | null {
    const to = centre(near)
    let best: { lot: number; bay: number } | null = null
    let least = Infinity
    for (const lot of this.lots.values()) {
      const c = centre(lot.rect)
      const far = Math.hypot(c.x - to.x, c.z - to.z)
      // Nearer and cheaper is better, but drivers do not all choose alike.
      const whim = (far + 6) * (0.4 + this.random() * 1.2) * this.economy.levelOf('leisure', lot.id) ** 2
      if (far > 45 || whim >= least) continue
      const used = new Set(this.vehicles.filter((v) => v.lot === lot.id).map((v) => v.bay))
      const free = lot.bays.map((_, i) => i).filter((i) => !used.has(i))
      if (free.length) [best, least] = [{ lot: lot.id, bay: free[Math.floor(this.random() * free.length)] }, whim]
    }
    return best
  }

  /** Cars in a car park now, and how many of its bays the road reaches. */
  parkedAt(id: number): { cars: number; bays: number } {
    this.refresh()
    return { cars: this.vehicles.filter((v) => v.lot === id && (v.stage === 'parked' || v.stage === 'back')).length, bays: this.lots.get(id)?.bays.length ?? 0 }
  }

  private charge(id: number, fee: number, v: Vehicle): void {
    const amount = Math.round(this.economy.priceOf('leisure', fee, id))
    this.economy.earn('leisure', amount)
    const s = this.agents.statsOf(id)
    s.income += amount
    s.visits++
    this.agents.onSale({ x: v.x, z: v.z, amount })
    // A dear car park is a poor welcome.
    const over = this.economy.levelOf('leisure', id) - 1
    for (const g of this.agents.guests) if (v.owners.includes(g.id)) g.mood = Math.max(0, Math.min(100, g.mood - over * 12))
  }

  /** Shuttles in service. */
  get shuttles(): number {
    return this.vehicles.reduce((n, v) => n + (v.kind === 'shuttle' ? 1 : 0), 0)
  }

  private keepShuttles(): void {
    const main = this.stops.length ? this.piece[this.stops[0].tile] : 0
    const length = main ? this.piece.reduce((n, p) => n + (p === main ? 1 : 0), 0) : 0
    // The road that came with the land is long from the start, so only what is added to it calls for more shuttles.
    const wanted = this.economy.state.shuttles && this.stops.length >= SHUTTLE_STOPS && length >= SHUTTLE_ROAD ? Math.min(3, Math.max(1, Math.ceil((length - this.economy.state.given.tiles) / 110))) : 0
    const running = this.vehicles.filter((v) => v.kind === 'shuttle')
    for (const v of running.slice(wanted)) {
      this.unload(v)
      this.vehicles = this.vehicles.filter((other) => other !== v)
    }
    for (let n = running.length; n < wanted; n++) {
      const stop = Math.floor((n * this.stops.length) / wanted)
      const v = this.vehicle('shuttle', this.stops[stop].tile, SHUTTLE_COLOR)
      v.stop = stop
      v.timer = WAITS
      this.vehicles.push(v)
    }
  }

  /** The way from one road tile to another, keeping to the right and turning round only when there is no choice. */
  private route(from: number, to: number, heading: number | null): number[] | null {
    if (from === to) return [from]
    const score = new Map<number, number>()
    const back = new Map<number, number>()
    const heap = new Heap()
    const facing = heading === null ? -1 : ((Math.round(heading / (Math.PI / 2)) % 4) + 4) % 4
    for (let d = 0; d < 4; d++) {
      const cost = facing < 0 || d === facing ? 0 : (d - facing + 4) % 4 === 2 ? 6 : 1
      score.set(from * 4 + d, cost)
      heap.push(cost, from * 4 + d)
    }
    while (heap.size) {
      const far = heap.least
      const state = heap.pop()
      if (far > score.get(state)! + 1e-6) continue
      const i = state >> 2
      if (i === to) {
        const out = [i]
        for (let s = back.get(state); s !== undefined; s = back.get(s)) if (out[out.length - 1] !== s >> 2) out.push(s >> 2)
        return out.reverse()
      }
      const { x, z } = at(i)
      for (let d = 0; d < 4; d++) {
        const [dx, dz] = AHEAD[d]
        const n = (z + dz) * GRID + x + dx
        if (!inMap(x + dx, z + dz) || !this.road[n]) continue
        const [rx, rz] = [x + dx - dz, z + dz + dx]
        // Only a lane that runs alongside counts, not a side road.
        const lane = [-1, 0, 1].every((k) => inMap(rx + dx * k, rz + dz * k) && this.road[(rz + dz * k) * GRID + rx + dx * k])
        const wrongSide = lane ? 1.6 : 0
        const turned = (d - (state & 3) + 4) % 4
        const next = far + 1 + wrongSide + (turned === 2 ? 5 : turned ? 0.3 : 0)
        const key = n * 4 + d
        if (next >= (score.get(key) ?? Infinity) - 1e-6) continue
        score.set(key, next)
        back.set(key, state)
        heap.push(next, key)
      }
    }
    return null
  }

  private send(v: Vehicle, to: number, fresh = false): boolean {
    const from = Math.floor(v.z) * GRID + Math.floor(v.x)
    const tiles = this.route(this.road[from] ? from : v.tiles[v.tiles.length - 1], to, fresh ? null : v.heading)
    if (!tiles) return false
    const points = tiles.map(middle)
    if (!fresh) points[0] = { x: v.x, z: v.z }
    v.tiles = tiles
    v.yard = [Infinity, Infinity]
    const line = smoothLine(smoothLine(points, 2), 2)
    // At the end of a street, stop with the nose still on the road.
    const [last, before] = [line[line.length - 1], line[line.length - 2]]
    if (before && to !== this.entry) {
      const far = Math.hypot(last.x - before.x, last.z - before.z) || 1
      const [dx, dz] = [(last.x - before.x) / far, (last.z - before.z) / far]
      const reach = VEHICLE_LENGTH[v.kind] / 2
      const [x, z] = [Math.floor(last.x + dx * reach), Math.floor(last.z + dz * reach)]
      let over = inMap(x, z) && this.road[z * GRID + x] ? 0 : reach - 0.45
      while (over > 0 && line.length > 3) {
        const [b, a] = [line[line.length - 1], line[line.length - 2]]
        const step = Math.hypot(b.x - a.x, b.z - a.z)
        if (step > over) line[line.length - 1] = { x: b.x + ((a.x - b.x) / step) * over, z: b.z + ((a.z - b.z) / step) * over }
        else line.pop()
        over -= step
      }
    }
    this.follow(v, line)
    if (fresh && v.line.length > 1) {
      const next = this.pointAt(v, 0.6)
      v.heading = Math.atan2(next.z - v.z, next.x - v.x)
    }
    return true
  }

  /** From the road into its bay. */
  private park(v: Vehicle, fresh: boolean): boolean {
    const bay = this.lots.get(v.lot)?.bays[v.bay]
    if (!bay || !this.send(v, bay.tile, fresh)) return false
    const last = v.along[v.along.length - 1]
    const line = [...v.line.slice(0, -1), ...bay.way]
    this.follow(v, smoothLine(smoothLine(finely(line), 3), 2))
    v.yard = [Math.max(0, last - 0.6), Infinity]
    v.stage = 'bay'
    return true
  }

  /** From its bay to the way out. */
  private depart(v: Vehicle): boolean {
    const bay = this.lots.get(v.lot)?.bays[v.bay]
    const to = v.called && this.valetTile >= 0 ? this.valetTile : this.entry
    const tiles = bay && to >= 0 ? this.route(bay.tile, to, null) : null
    if (!bay || !tiles) return false
    const start = bay.out.length && v.stage === 'parked' ? bay.out[0] : { x: v.x, z: v.z }
    const lead = [start, ...(v.stage === 'parked' ? bay.out.slice(1) : bay.out)]
    ;[v.x, v.z] = [start.x, start.z]
    v.tiles = tiles
    this.follow(v, smoothLine(smoothLine(finely([...lead, ...tiles.map(middle)]), 3), 2))
    let off = 0.8
    for (let i = 1; i < lead.length; i++) off += Math.hypot(lead[i].x - lead[i - 1].x, lead[i].z - lead[i - 1].z)
    v.yard = [0, off]
    v.stage = v.called ? 'fetch' : 'out'
    // Its bay is free for someone else.
    if (v.called) v.lot = v.bay = -1
    return true
  }

  private follow(v: Vehicle, line: Spot[]): void {
    v.line = line
    v.along = [0]
    for (let i = 1; i < v.line.length; i++) v.along.push(v.along[i - 1] + Math.hypot(v.line[i].x - v.line[i - 1].x, v.line[i].z - v.line[i - 1].z))
    v.gone = 0
    v.back = this.backFrom(v)
  }

  private pointAt(v: Vehicle, s: number): Spot {
    const last = v.line.length - 1
    if (s <= 0 || !last) return v.line[0]
    if (s >= v.along[last]) return v.line[last]
    let i = 1
    while (v.along[i] < s) i++
    const f = (s - v.along[i - 1]) / Math.max(1e-6, v.along[i] - v.along[i - 1])
    return { x: v.line[i - 1].x + (v.line[i].x - v.line[i - 1].x) * f, z: v.line[i - 1].z + (v.line[i].z - v.line[i - 1].z) * f }
  }

  private vehicle(kind: VehicleKind, tile: number, color: string): Vehicle {
    const { x, z } = middle(tile)
    return { id: this.nextId++, kind, color, x, z, heading: 0, speed: 0, shown: 0, line: [{ x, z }], along: [0], gone: 0, tiles: [tile], timer: 0, held: 0, party: [], stage: 'new', lot: -1, bay: -1, owners: [], called: false, stood: 0, yard: [Infinity, Infinity], raised: 0, waited: 0, kerb: -1, still: 0, fading: false, back: 5, boxed: 0, queued: -Infinity, riders: [], stop: 0 }
  }

  // ---- Arrivals ----

  /** Seat a new guest in a car. Returns false when no car can come, so they walk in instead. */
  private bring(kind: Archetype): boolean {
    this.refresh()
    if (this.entry < 0) return false
    const cars = this.vehicles.filter((v) => v.kind !== 'shuttle' && v.stage !== 'parked')
    const waiting = cars.find((v) => v.timer > 0 && v.stage === 'new' && v.party.length < CAR_SEATS)
    if (waiting) {
      waiting.party.push(kind)
      this.agents.enRoute++
      return true
    }
    if (cars.length >= MAX_CARS) return false
    const drops = this.stops.filter((s) => s.drop > 0 && s.tile !== this.entry && this.queueAt(s.tile) < KERB_CARS && this.clock - (this.sentTo.get(s.tile) ?? -Infinity) >= APART)
    if (!drops.length) return false
    let roll = this.random() * drops.reduce((sum, s) => sum + s.drop, 0)
    const drop = drops.find((s) => (roll -= s.drop) < 0) ?? drops[0]
    const v = this.vehicle(this.random() < 0.6 ? 'sedan' : 'wagon', this.entry, COLORS[Math.floor(this.random() * COLORS.length)])
    const bay = this.freeBay(drop.rect)
    if (bay) Object.assign(v, bay)
    else if (this.random() < 0.1) this.agents.want('somewhere to park')
    // With a valet, guests step out at the door. Otherwise they walk from the car park.
    if (!(bay && this.valet < 0 ? this.park(v, true) : this.send(v, drop.tile, true))) return false
    v.stage = 'new'
    v.party.push(kind)
    v.timer = 1.5
    this.sentTo.set(drop.tile, this.clock)
    this.agents.enRoute++
    this.vehicles.push(v)
    return true
  }

  // ---- Driving ----

  step(dt: number): void {
    this.refresh()
    this.clock += dt
    for (const v of this.vehicles) this.leaveKerb(v)
    if (this.vehicles.length) this.watchCrossings()
    let here: Map<number, Guest> | null = null
    const ownersOf = (v: Vehicle) => {
      here ??= new Map(this.agents.guests.map((g) => [g.id, g]))
      return v.owners.flatMap((id) => here!.get(id) ?? [])
    }
    const done = new Set<Vehicle>()
    for (const v of this.vehicles) {
      if (v.timer > 0) {
        v.timer -= dt
        v.speed = 0
        // A car is out of sight until it sets off.
        if (v.kind === 'shuttle' || (v.stage !== 'new' && !(v.stage === 'parked' && this.lots.get(v.lot)?.indoors))) v.shown = Math.min(1, v.shown + dt * 2)
        continue
      }
      if (v.stage === 'parked') {
        const owners = ownersOf(v)
        if (owners.length && !this.callFor(v, owners)) v.timer = 0.5
        else if (v.stood < 8 && !this.clear(v, middle(this.lots.get(v.lot)!.bays[v.bay].tile))) {
          // Look before pulling out.
          v.stood += 0.3
          v.timer = 0.3
        } else if (v.stood = 0, !this.leaveBay(v)) done.add(v)
        continue
      }
      if (v.stage === 'door') {
        const owners = ownersOf(v)
        v.stood += dt
        for (const g of owners) if (g.waited !== undefined) g.car = { x: v.x, z: v.z }
        if (owners.length && v.stood < VALET_STANDS) continue
        for (const g of owners) g.car = undefined
        if (this.entry >= 0 && this.send(v, this.entry)) v.stage = 'out'
        else done.add(v)
        continue
      }
      if (v.stage === 'new' && v.stood < 12 && !this.clear(v, v)) {
        v.stood += 0.3
        v.timer = 0.3
        continue
      }
      if (v.stage === 'new') v.stood = 0
      if (v.stage === 'new') v.stage = v.lot >= 0 && this.valet < 0 ? 'bay' : 'drop'
      if (v.gone >= v.along[v.along.length - 1] - 0.02) {
        if (!this.arrived(v)) done.add(v)
        continue
      }
      if (v.fading) {
        v.shown = Math.max(0, v.shown - dt * 3)
        // It comes back into view once there is room for it.
        if (!v.shown && (!this.calls(v) || this.clear(v, v.line[v.line.length - 1])) && !this.finish(v)) done.add(v)
        continue
      }
      this.move(v, dt)
      // Nobody queues.
      const over = v.speed < 0.1 && this.under(v, streetsOf(this.terrain).crossing).length > 0
      v.still = v.speed < 0.1 && (over || !v.waited) ? v.still + dt : 0
      if (v.still < (over ? STANDS / 2 : STANDS)) continue
      v.still = 0
      // Close to the door is good enough.
      if (this.calls(v) && !this.blocks(v) && v.along[v.along.length - 1] - v.gone < 6) this.stopHere(v)
      else v.fading = true
    }
    if (done.size) this.vehicles = this.vehicles.filter((v) => !done.has(v))
  }

  /** Whether nothing is on the road near a spot. */
  private clear(v: Vehicle, { x, z }: Spot): boolean {
    return !this.vehicles.some((o) => {
      if (o === v || o.stage === 'parked' || o.stage === 'new' || (o.fading && !o.shown)) return false
      // Only one at a time in the lanes of a car park.
      const inYard = o.gone > o.yard[0] && o.gone < o.yard[1]
      return Math.hypot(o.x - x, o.z - z) < (inYard && v.stage === 'parked' ? 4 : 1.7)
    })
  }

  /** Whether the valet should bring a car round: its whole party is on the way out and close by. */
  private callFor(v: Vehicle, owners: Guest[]): boolean {
    const stand = this.course.objects.get(this.valet)
    if (!stand || this.valetTile < 0 || !owners.every((g) => g.activity === 'leave' && g.valetId === stand.id)) return false
    for (const g of owners) g.car ??= 'coming'
    const { x, z } = centre(this.course.rectOf(stand))
    v.called = owners.every((g) => Math.hypot(g.x - x, g.z - z) < VALET_CALL) && this.queueAt(this.valetTile) < KERB_CARS
    return v.called
  }

  /** Which crossings people are on or stepping onto, and which have a vehicle over them. */
  private readonly walked = new Set<number>()
  private watchCrossings(): void {
    const { crossing } = streetsOf(this.terrain)
    this.walked.clear()
    for (const g of this.agents.guests) {
      if (!g.visible || g.aboard) continue
      const on = crossing[Math.floor(g.z) * GRID + Math.floor(g.x)]
      if (on) this.walked.add(on)
      const next = g.route?.[g.leg]
      if (next && g.moving) this.walked.add(crossing[next.z * GRID + next.x])
    }
    this.walked.delete(0)
    const taken = new Set<number>()
    for (const v of this.vehicles) if (v.stage !== 'parked' && v.shown > 0.3) for (const id of this.under(v, crossing)) taken.add(id)
    this.agents.finder.taken = taken
  }

  /** The crossings under a vehicle. */
  private under(v: Vehicle, crossing: Uint16Array): number[] {
    const half = VEHICLE_LENGTH[v.kind] / 2
    return [-half, 0, half].map((s) => {
      const [x, z] = [Math.floor(v.x + Math.cos(v.heading) * s), Math.floor(v.z + Math.sin(v.heading) * s)]
      return inMap(x, z) ? crossing[z * GRID + x] : 0
    }).filter((id) => id > 0)
  }

  /** How far it is to a crossing with someone on it, measured from the front bumper. */
  private toCrossing(v: Vehicle): number {
    if (!this.walked.size) return Infinity
    const { crossing } = streetsOf(this.terrain)
    const over = this.under(v, crossing)
    const half = VEHICLE_LENGTH[v.kind] / 2
    for (let s = 0.1; s < 2.8; s += 0.3) {
      const p = this.pointAt(v, v.gone + half + s)
      const [x, z] = [Math.floor(p.x), Math.floor(p.z)]
      const id = inMap(x, z) ? crossing[z * GRID + x] : 0
      if (id && this.walked.has(id) && !over.includes(id)) return s
    }
    return Infinity
  }

  private leaveBay(v: Vehicle): boolean {
    const bay = this.lots.get(v.lot)?.bays[v.bay]
    if (!bay) return false
    if (!bay.back.length) {
      if (!this.depart(v)) return false
      const next = this.pointAt(v, 0.4)
      v.heading = Math.atan2(next.z - v.z, next.x - v.x)
      return true
    }
    v.stage = 'back'
    v.yard = [0, Infinity]
    this.follow(v, smoothLine(finely(bay.back), 2))
    return true
  }

  /** The most speed that keeps a vehicle clear of the others on its way. */
  private roomFor(v: Vehicle, left: number, dt: number): number {
    const brake = (room: number) => Math.sqrt(2 * ACCELERATION * Math.max(0, room))
    let top = Infinity
    // One at a time at the kerb. The next sets down a little way back.
    if (this.calls(v) && left < v.back + 0.8 && !this.takeKerb(v)) {
      top = brake(left - v.back)
      if (v.speed < 0.3 && !this.blocks(v)) this.stopHere(v)
    }
    const { other, room, box } = this.onTheWay(v)
    // Do not enter a junction without room to leave it.
    if (box < Infinity && v.boxed < BOX_PATIENCE) {
      top = Math.min(top, brake(box - 0.15))
      if (v.speed < 0.3) {
        v.boxed += dt
        v.queued = this.clock
      }
    } else if (box === Infinity) v.boxed = 0
    if (!other) {
      v.held = Math.max(0, v.held - dt * 2)
      return top
    }
    // One at the kerb will be off again soon, and so will those behind it. The time goes stale if they only wait for each other.
    v.queued = other.stage === 'door' || other.timer > 0 ? this.clock : Math.max(v.queued, other.queued)
    if (this.clock - v.queued >= 1 && v.speed < 0.3) v.held += dt
    // Nobody waits for ever behind something that will not move.
    if (v.held > 3) {
      if (v.held > 4) v.held = 0
      v.held += dt
      return Math.min(top, 1.2)
    }
    return Math.min(top, brake(room - 0.35))
  }

  /** The first vehicle on the way ahead, how far off it is from the front bumper, and how far off a junction is that has no room beyond. */
  private onTheWay(v: Vehicle): { other: Vehicle | null; room: number; box: number } {
    const half = VEHICLE_LENGTH[v.kind] / 2
    const facing = v.heading + (v.stage === 'back' ? Math.PI : 0)
    const near = this.vehicles.filter((o) => {
      if (o === v || o.stage === 'parked' || o.stage === 'new' || o.shown <= 0.3 || Math.hypot(o.x - v.x, o.z - v.z) > 10) return false
      // Going the same way, the one behind keeps clear of the one in front.
      const ahead = (o.x - v.x) * Math.cos(facing) + (o.z - v.z) * Math.sin(facing)
      return Math.cos(o.heading - v.heading) < 0.5 || ahead > 0.1 || (ahead > -0.1 && o.id < v.id)
    })
    if (!near.length) return { other: null, room: Infinity, box: Infinity }
    const bodies = near.map((o) => {
      const reach = VEHICLE_LENGTH[o.kind] / 2 - 0.2
      return [-1, -0.5, 0, 0.5, 1].map((k) => ({ x: o.x + Math.cos(o.heading) * reach * k, z: o.z + Math.sin(o.heading) * reach * k }))
    })
    const end = v.along[v.along.length - 1]
    const front = v.gone + half
    let [into, out] = [-1, Infinity]
    let watching = this.inBox(this.pointAt(v, front)) || v.stage === 'back' ? -1 : 0
    for (let s = 0; s < 9 && front + s <= end + 0.25; s += 0.25) {
      if (s >= 3.6 && watching !== 1) break
      const p = this.pointAt(v, front + s)
      const inside = this.inBox(p)
      if (!watching && inside) [watching, into] = [1, s]
      if (watching === 1 && !inside && out === Infinity) out = s
      if (s > out + half * 2 + 0.3) break
      const k = bodies.findIndex((body) => body.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.48))
      if (k < 0) continue
      const box = watching === 1 && s > into && near[k].speed < 1 ? into : Infinity
      return s < 3.6 ? { other: near[k], room: s, box } : { other: null, room: Infinity, box }
    }
    return { other: null, room: Infinity, box: Infinity }
  }

  /** Whether a vehicle is on its way to a kerb, not to a bay or off the map. */
  private calls(v: Vehicle): boolean {
    return v.kind === 'shuttle' || v.stage === 'drop' || v.stage === 'fetch' || v.stage === 'door'
  }

  /** Cars at a kerb or on their way to it. */
  private queueAt(tile: number): number {
    const p = at(tile)
    return this.vehicles.filter((v) => {
      if (v.kind === 'shuttle' || (!this.calls(v) && v.stage !== 'new' && !(v.stage === 'back' && v.called)) || !v.tiles.length) return false
      const to = at(v.tiles[v.tiles.length - 1])
      return Math.hypot(to.x - p.x, to.z - p.z) < 3
    }).length
  }

  /** Whether any of it is over a crossing or junction. */
  private blocks(v: Vehicle): boolean {
    const half = VEHICLE_LENGTH[v.kind] / 2
    return [-half, 0, half].some((k) => this.inBox({ x: v.x + Math.cos(v.heading) * k, z: v.z + Math.sin(v.heading) * k }))
  }

  /** Let people out or in where it stands. */
  private stopHere(v: Vehicle): void {
    v.speed = 0
    this.follow(v, [{ x: v.x, z: v.z }])
  }

  /** The end of a trip out of sight: in its bay, or gone. */
  private finish(v: Vehicle): boolean {
    v.fading = false
    if (v.stage === 'out' || v.stage === 'back') return false
    v.gone = v.along[v.along.length - 1]
    Object.assign(v, this.pointAt(v, v.gone), { shown: 0.01 })
    return this.arrived(v)
  }

  /** Claim the kerb a vehicle is heading for, unless another has one close by. */
  private takeKerb(v: Vehicle): boolean {
    const to = v.tiles[v.tiles.length - 1]
    if (v.kerb === to) return true
    const p = at(to)
    const left = (o: Vehicle) => o.along[o.along.length - 1] - o.gone
    const others = this.vehicles.filter((o) => o !== v && o.kerb >= 0 && Math.hypot(at(o.kerb).x - p.x, at(o.kerb).z - p.z) < 3)
    // Whoever is nearer goes first, or one could be stuck behind another that waits for it.
    if (others.some((o) => o.timer > 0 || o.stage === 'door' || !this.calls(o) || left(o) < left(v) + 0.4)) return false
    for (const o of others) o.kerb = -1
    v.kerb = to
    return true
  }

  /** Give up a kerb once clear of it. */
  private leaveKerb(v: Vehicle): void {
    if (v.kerb < 0 || (this.calls(v) && v.tiles[v.tiles.length - 1] === v.kerb)) return
    const p = middle(v.kerb)
    if (v.stage === 'parked' || Math.hypot(v.x - p.x, v.z - p.z) > 1.8) v.kerb = -1
  }

  private move(v: Vehicle, dt: number): void {
    const back = v.stage === 'back'
    const facing = v.heading + (back ? Math.PI : 0)
    const length = v.along[v.along.length - 1]
    const left = length - v.gone
    let top = TOP_SPEED[v.kind]
    // Slow for bends and for the stop at the end.
    const near = this.pointAt(v, v.gone + 0.7)
    const far = this.pointAt(v, v.gone + 1.6)
    const bend = left > 1.6 ? Math.abs(Math.sin((Math.atan2(far.z - near.z, far.x - near.x) - facing) / 2)) : 0
    top *= 1 - Math.min(0.7, bend * 1.3)
    if (v.gone > v.yard[0] && v.gone < v.yard[1]) top = Math.min(top, back ? 1 : 1.7)
    if (v.stage !== 'out') top = Math.min(top, Math.sqrt(2 * ACCELERATION * 0.7 * left) + 0.15)
    const [hx, hz] = [Math.cos(facing), Math.sin(facing)]
    top = Math.min(top, this.roomFor(v, left, dt))
    for (const g of this.agents.guests) {
      if (!g.visible || g.aboard) continue
      const [dx, dz] = [g.x - v.x, g.z - v.z]
      const ahead = dx * hx + dz * hz
      if (ahead > 0 && ahead < 1.6 && Math.abs(dz * hx - dx * hz) < 0.5) top = Math.min(top, 1.8)
    }
    // People on a crossing go first, but not for ever.
    const gap = back ? Infinity : this.toCrossing(v)
    if (gap < Infinity && v.waited < YIELDS) {
      top = Math.min(top, Math.sqrt(2 * ACCELERATION * Math.max(0, gap - 0.35)))
      if (v.speed < 0.3) v.waited += dt
    } else if (gap === Infinity) v.waited = Math.max(0, v.waited - dt)
    v.speed += Math.max(-ACCELERATION * 2.2 * dt, Math.min(ACCELERATION * dt, top - v.speed))
    v.speed = Math.max(0, v.speed)
    v.gone = Math.min(length, v.gone + v.speed * dt)
    const p = this.pointAt(v, v.gone)
    // The nose leads the way round a corner, and the back follows.
    const nose = this.pointAt(v, v.gone + 0.45)
    const tail = v.gone > 0.45 ? this.pointAt(v, v.gone - 0.45) : { x: p.x - hx * 0.45, z: p.z - hz * 0.45 }
    if (Math.hypot(nose.x - tail.x, nose.z - tail.z) > 0.2) {
      const aim = Math.atan2(nose.z - tail.z, nose.x - tail.x) + (back ? Math.PI : 0)
      const turn = Math.atan2(Math.sin(aim - v.heading), Math.cos(aim - v.heading))
      v.heading += Math.max(-4 * dt, Math.min(4 * dt, turn))
    }
    v.x = p.x
    v.z = p.z
    const lot = this.lots.get(v.lot)
    const inside = lot && v.x > lot.rect.x && v.z > lot.rect.z && v.x < lot.rect.x + lot.rect.w && v.z < lot.rect.z + lot.rect.d
    v.raised += Math.max(-dt * 0.12, Math.min(dt * 0.12, (inside ? 0.05 : 0) - v.raised))
    v.shown = v.stage === 'out' && left < 1.2 ? Math.max(0, left / 1.2) : v.stage === 'bay' && lot?.indoors ? Math.min(1, v.shown + dt * 2.5, left) : Math.min(1, v.shown + dt * 2.5)
    for (const { guest } of v.riders) [guest.x, guest.z] = [v.x, v.z]
    if (v.kind === 'shuttle' && v.speed > 1 && left > 4 && !this.blocks(v)) this.hail(v)
  }

  /** At the end of a drive. Returns false when the vehicle is finished with. */
  private arrived(v: Vehicle): boolean {
    v.speed = 0
    if (v.kind !== 'shuttle') {
      if (v.stage === 'out') return false
      if (v.stage === 'back') return this.depart(v)
      if (v.stage === 'fetch') {
        v.stage = 'door'
        return true
      }
      const lot = this.lots.get(v.lot)
      const parked = v.stage === 'bay'
      // A garage lets people out in front, because nobody can walk through it.
      const { x, z } = parked && lot?.indoors ? this.doorOf(lot, v.bay) : parked ? { x: v.x + Math.sin(v.heading) * 0.32, z: v.z - Math.cos(v.heading) * 0.32 } : this.kerb(v)
      for (const kind of v.party) {
        const g = this.agents.admitAt(kind, x, z)
        if (!g) continue
        g.mood += parked ? 1 : 2
        if (lot) g.lotId = lot.id
        if (lot && !parked && this.valet >= 0) g.valetId = this.valet
        v.owners.push(g.id)
      }
      this.agents.enRoute -= v.party.length
      v.party = []
      if (parked && lot) {
        this.charge(lot.id, lot.fee, v)
        v.stage = 'parked'
        v.heading = lot.bays[v.bay].face
        v.timer = 1
        if (lot.indoors) v.shown = 0
        return true
      }
      if (lot && this.valet >= 0) {
        this.charge(this.valet, VALET_FEE, v)
        if (!this.park(v, false)) return false
      } else {
        v.lot = v.bay = -1
        if (this.entry < 0 || !this.send(v, this.entry)) return false
        v.stage = 'out'
      }
      v.timer = SETS_DOWN
      return true
    }
    if (v.timer <= 0 && v.held !== -1) {
      // Doors open: let people off, then see who wants a lift.
      for (const r of v.riders.filter((r) => r.stop === v.stop)) this.setDown(v, r.guest)
      v.riders = v.riders.filter((r) => r.stop !== v.stop)
      for (const g of this.agents.guests) this.offer(v, g, 3.5)
      v.timer = WAITS
      v.held = -1
      return true
    }
    v.held = 0
    v.stop = (v.stop + 1) % this.stops.length
    if (this.send(v, this.stops[v.stop].tile)) return true
    this.unload(v)
    return false
  }

  // ---- Riding ----

  /** Stop for someone with a long walk ahead of them. */
  private hail(v: Vehicle): void {
    for (const g of this.agents.guests) {
      if (!this.offer(v, g, 1.1)) continue
      v.timer = 1
      return
    }
  }

  private offer(v: Vehicle, g: Guest, reach: number): boolean {
    if (v.riders.length >= SHUTTLE_SEATS || g.riding || g.jog || !g.moving || !g.visible || g.aboard || g.guided || !g.route) return false
    if (Math.hypot(g.x - v.x, g.z - v.z) > reach) return false
    const left = g.route.length - g.leg
    if (left < WORTH_RIDING) return false
    const goal = centre(areaOf(g.goal))
    let stop = -1
    let near = left * 0.45
    this.stops.forEach((s, i) => {
      const p = middle(s.tile)
      const far = Math.hypot(p.x - goal.x, p.z - goal.z)
      if (far < near && Math.hypot(p.x - v.x, p.z - v.z) > 6) [stop, near] = [i, far]
    })
    if (stop < 0) return false
    Object.assign(g, { aboard: true, visible: false, moving: false, route: null })
    v.riders.push({ guest: g, stop })
    this.rides++
    return true
  }

  private setDown(v: Vehicle, g: Guest): void {
    const { x, z } = this.kerb(v)
    Object.assign(g, { aboard: false, visible: true, x, z, shownX: x, shownZ: z, route: null, goal: -1 })
    g.mood += 2
  }

  /** Where people step out: the pavement on the right, or the road itself where that is blocked. */
  private kerb(v: Vehicle): Spot {
    for (const reach of [0.75, -0.75, 0]) {
      const p = { x: v.x - Math.sin(v.heading) * reach, z: v.z + Math.cos(v.heading) * reach }
      if (this.agents.finder.isOpen(Math.floor(p.x), Math.floor(p.z))) return p
    }
    return { x: v.x, z: v.z }
  }

  private doorOf(lot: Lot, bay: number): Spot {
    const [mouth, inside] = lot.bays[bay].way
    const far = Math.hypot(mouth.x - inside.x, mouth.z - inside.z)
    return { x: mouth.x + ((mouth.x - inside.x) / far) * 0.5, z: mouth.z + ((mouth.z - inside.z) / far) * 0.5 }
  }

  /** Everyone out, because the road or the stop has gone. */
  private unload(v: Vehicle): void {
    for (const { guest } of v.riders) this.setDown(v, guest)
    v.riders = []
    const { x, z } = this.kerb(v)
    for (const kind of v.party) this.agents.admitAt(kind, x, z)
    this.agents.enRoute -= v.party.length
    v.party = []
  }
}

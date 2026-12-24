import type { AgentManager, Guest } from './AgentManager'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import { Heap } from './Heap'
import { smoothLine, wantsPath } from './PathPlanner'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isLodging } from './types'
import type { Archetype, PlacedObject, Tile, TileRect } from './types'

/** Cars that bring guests in, and shuttles that carry them between buildings. Both keep to Estate Roads. */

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
  leaving: boolean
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
  private entry = -1
  private stops: Stop[] = []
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

  reset(): void {
    this.vehicles = []
    this.agents.enRoute = 0
    this.seen = ''
  }

  // ---- The road network ----

  private refresh(): void {
    const { terrain, course, economy } = this
    const works = Object.keys(economy.state.works).length
    const version = `${terrain.surfaceVersion}/${terrain.heightVersion}/${course.version}/${works}`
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
    this.findStops()
    for (const v of this.vehicles) if (!v.tiles.every((i) => this.road[i])) this.unload(v)
    this.vehicles = this.vehicles.filter((v) => v.tiles.every((i) => this.road[i]) && (v.kind !== 'shuttle' || this.stops[v.stop]))
    this.keepShuttles()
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

  private findStops(): void {
    const { course, economy } = this
    const all: Stop[] = []
    let gate: PlacedObject | undefined
    for (const o of course.objects.values()) {
      if (!wantsPath(o.type) || o.type === 'tee' || economy.unfinished(o.id)) continue
      const rect = course.rectOf(o)
      const door = toWorld(o, 0, OBJECT_DEFS[o.type].size[1] / 2 + 0.5)
      let tile = -1
      let near = Infinity
      for (const t of tilesIn({ x: rect.x - 2, z: rect.z - 2, w: rect.w + 4, d: rect.d + 4 })) {
        if (!inMap(t.x, t.z) || !this.road[t.z * GRID + t.x]) continue
        const far = Math.hypot(t.x + 0.5 - door.x, t.z + 0.5 - door.z)
        if (far < near) [tile, near] = [t.z * GRID + t.x, far]
      }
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

  private keepShuttles(): void {
    const main = this.stops.length ? this.piece[this.stops[0].tile] : 0
    const length = main ? this.piece.reduce((n, p) => n + (p === main ? 1 : 0), 0) : 0
    const wanted = this.stops.length >= SHUTTLE_STOPS && length >= SHUTTLE_ROAD ? Math.min(3, Math.ceil(length / 110)) : 0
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
      const [far, state] = heap.pop()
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
        const wrongSide = inMap(rx, rz) && this.road[rz * GRID + rx] ? 0.7 : 0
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
    v.line = smoothLine(smoothLine(points, 2), 2)
    v.along = [0]
    for (let i = 1; i < v.line.length; i++) v.along.push(v.along[i - 1] + Math.hypot(v.line[i].x - v.line[i - 1].x, v.line[i].z - v.line[i - 1].z))
    v.gone = 0
    if (fresh && v.line.length > 1) {
      const next = this.pointAt(v, 0.6)
      v.heading = Math.atan2(next.z - v.z, next.x - v.x)
    }
    return true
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
    return { id: this.nextId++, kind, color, x, z, heading: 0, speed: 0, shown: 0, line: [{ x, z }], along: [0], gone: 0, tiles: [tile], timer: 0, held: 0, party: [], leaving: false, riders: [], stop: 0 }
  }

  // ---- Arrivals ----

  /** Seat a new guest in a car. Returns false when no car can come, so they walk in instead. */
  private bring(kind: Archetype): boolean {
    this.refresh()
    if (this.entry < 0) return false
    const cars = this.vehicles.filter((v) => v.kind !== 'shuttle')
    const waiting = cars.find((v) => v.timer > 0 && !v.leaving && v.gone === 0 && v.party.length < CAR_SEATS)
    if (waiting) {
      waiting.party.push(kind)
      this.agents.enRoute++
      return true
    }
    if (cars.length >= MAX_CARS) return false
    const drops = this.stops.filter((s) => s.drop > 0 && s.tile !== this.entry)
    if (!drops.length) return false
    let roll = this.random() * drops.reduce((sum, s) => sum + s.drop, 0)
    const drop = drops.find((s) => (roll -= s.drop) < 0) ?? drops[0]
    const v = this.vehicle(this.random() < 0.6 ? 'sedan' : 'wagon', this.entry, COLORS[Math.floor(this.random() * COLORS.length)])
    if (!this.send(v, drop.tile, true)) return false
    v.party.push(kind)
    v.timer = 1.5
    this.agents.enRoute++
    this.vehicles.push(v)
    return true
  }

  // ---- Driving ----

  step(dt: number): void {
    this.refresh()
    const done = new Set<Vehicle>()
    for (const v of this.vehicles) {
      if (v.timer > 0) {
        v.timer -= dt
        v.speed = 0
        // A car is out of sight until it sets off.
        if (v.kind === 'shuttle' || v.leaving) v.shown = Math.min(1, v.shown + dt * 2)
        continue
      }
      if (v.gone >= v.along[v.along.length - 1] - 0.02) {
        if (!this.arrived(v)) done.add(v)
        continue
      }
      this.move(v, dt)
    }
    if (done.size) this.vehicles = this.vehicles.filter((v) => !done.has(v))
  }

  private move(v: Vehicle, dt: number): void {
    const length = v.along[v.along.length - 1]
    const left = length - v.gone
    let top = TOP_SPEED[v.kind]
    // Slow for bends and for the stop at the end.
    const near = this.pointAt(v, v.gone + 0.7)
    const far = this.pointAt(v, v.gone + 1.6)
    const bend = left > 1.6 ? Math.abs(Math.sin((Math.atan2(far.z - near.z, far.x - near.x) - v.heading) / 2)) : 0
    top *= 1 - Math.min(0.7, bend * 1.3)
    if (!(v.leaving && v.kind !== 'shuttle')) top = Math.min(top, Math.sqrt(2 * ACCELERATION * 0.7 * left) + 0.15)
    const [hx, hz] = [Math.cos(v.heading), Math.sin(v.heading)]
    let blocked = false
    for (const other of this.vehicles) {
      if (other === v || other.shown < 0.3) continue
      const [dx, dz] = [other.x - v.x, other.z - v.z]
      const ahead = dx * hx + dz * hz
      const room = (VEHICLE_LENGTH[v.kind] + VEHICLE_LENGTH[other.kind]) / 2 + 0.35
      // Traffic coming the other way keeps to its own side.
      if (ahead > 0 && ahead < room + 1 && Math.abs(dz * hx - dx * hz) < 0.45 && Math.cos(other.heading - v.heading) > 0.2) {
        top = Math.min(top, Math.max(0, (ahead - room) * 2.5))
        blocked ||= ahead < room + 0.1
      }
    }
    // Nobody waits for ever behind something that will not move.
    v.held = blocked ? v.held + dt : Math.max(0, v.held - dt * 2)
    if (v.held > 6) top = 1
    for (const g of this.agents.guests) {
      if (!g.visible || g.aboard) continue
      const [dx, dz] = [g.x - v.x, g.z - v.z]
      const ahead = dx * hx + dz * hz
      if (ahead > 0 && ahead < 1.6 && Math.abs(dz * hx - dx * hz) < 0.5) top = Math.min(top, 1.8)
    }
    v.speed += Math.max(-ACCELERATION * 2.2 * dt, Math.min(ACCELERATION * dt, top - v.speed))
    v.speed = Math.max(0, v.speed)
    v.gone = Math.min(length, v.gone + v.speed * dt)
    const p = this.pointAt(v, v.gone)
    // The nose leads the way round a corner, and the back follows.
    const nose = this.pointAt(v, v.gone + 0.45)
    const tail = v.gone > 0.45 ? this.pointAt(v, v.gone - 0.45) : { x: p.x - hx * 0.45, z: p.z - hz * 0.45 }
    if (Math.hypot(nose.x - tail.x, nose.z - tail.z) > 0.2) {
      const aim = Math.atan2(nose.z - tail.z, nose.x - tail.x)
      const turn = Math.atan2(Math.sin(aim - v.heading), Math.cos(aim - v.heading))
      v.heading += Math.max(-4 * dt, Math.min(4 * dt, turn))
    }
    v.x = p.x
    v.z = p.z
    v.shown = v.leaving && v.kind !== 'shuttle' && left < 1.2 ? Math.max(0, left / 1.2) : Math.min(1, v.shown + dt * 2.5)
    for (const { guest } of v.riders) [guest.x, guest.z] = [v.x, v.z]
    if (v.kind === 'shuttle' && v.speed > 1 && left > 4) this.hail(v)
  }

  /** At the end of a drive. Returns false when the vehicle is finished with. */
  private arrived(v: Vehicle): boolean {
    v.speed = 0
    if (v.kind !== 'shuttle') {
      if (v.leaving) return false
      const { x, z } = this.kerb(v)
      for (const kind of v.party) {
        const g = this.agents.admitAt(kind, x, z)
        if (g) g.mood += 2
      }
      this.agents.enRoute -= v.party.length
      v.party = []
      v.leaving = true
      if (this.entry < 0 || !this.send(v, this.entry)) return false
      v.timer = WAITS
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
    if (v.riders.length >= SHUTTLE_SEATS || !g.moving || !g.visible || g.aboard || g.guided || !g.route) return false
    if (Math.hypot(g.x - v.x, g.z - v.z) > reach) return false
    const left = g.route.length - g.leg
    if (left < WORTH_RIDING) return false
    const [x, z, w, d] = g.goal.split(',').map(Number)
    const goal = centre({ x, z, w, d })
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
    Object.assign(g, { aboard: false, visible: true, x, z, shownX: x, shownZ: z, route: null, goal: '' })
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

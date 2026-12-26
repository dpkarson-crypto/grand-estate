import type { AgentManager } from './AgentManager'
import { BERTH, FERRY_DRAFT, ferryRoute } from './Arrivals'
import { toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import type { MarinaManager } from './MarinaManager'
import { smoothLine } from './PathPlanner'
import type { TerrainManager } from './TerrainManager'
import type { Archetype, PlacedObject } from './types'

/** Planes and ferries. Each airport has one plane and each dock one ferry, which come when there are guests to bring. */

export type PortType = 'airport' | 'ferryport'
export const PORTS: Record<PortType, { seats: number; fare: number; category: 'leisure' | 'marina'; vessel: string }> = {
  airport: { seats: 9, fare: 18, category: 'leisure', vessel: 'plane' },
  ferryport: { seats: 14, fare: 8, category: 'marina', vessel: 'ferry' },
}
export const isPort = (type: string): type is PortType => Object.hasOwn(PORTS, type)

/** A point on a trip, with the speed to have there. */
interface Leg {
  x: number
  y: number
  z: number
  speed: number
}

export interface Craft {
  /** The airport or dock it serves. */
  id: number
  type: PortType
  phase: 'away' | 'in' | 'docked' | 'out'
  x: number
  /** Height above the water, or above the runway for a plane. */
  y: number
  z: number
  /** Radians from east, turning towards south. */
  heading: number
  /** Nose up, in radians. */
  pitch: number
  speed: number
  /** From 0 to 1 as it comes into view or goes. */
  shown: number
  /** Guests with a seat on it. */
  party: Archetype[]
  legs: Leg[]
  along: number[]
  gone: number
  timer: number
  /** Seconds since the first of its party asked for a seat, or since it last left. */
  waited: number
}

/** The share of guests who would sooner fly or sail than drive. */
const PREFER = 0.4
/** Seconds between trips at least, and at most while the resort is open. */
const TURNROUND = 6
const QUIET = 60
/** Longest a party waits for more to join it. */
const GATHER = 7
const STAYS = 9
/** Seconds between guests stepping off. */
const STEP_OFF = 0.45
const ROUTE_RETRY = 5

// The way in and out of the airport in its own space, where the runway lies to the north and the terminal to the south.
const LANDING: [number, number, number, number][] = [
  [-150, -3.2, 27, 15], [-60, -3.2, 9, 13], [-22, -3.2, 1.3, 11], [-15, -3.2, 0.35, 10], [-11, -3.2, 0, 9], [4, -3.2, 0, 4], [10, -3.2, 0, 1.8], [12, -2.8, 0, 1.3], [12.8, -1.7, 0, 1.2], [12, -0.5, 0, 1.2], [10, 0, 0, 1.6], [4, 0, 0, 1.6], [1.5, 0, 0, 0.3],
]
const TAKE_OFF: [number, number, number, number][] = [
  [1.5, 0, 0, 0.5], [-6, 0, 0, 1.6], [-10, 0, 0, 1.6], [-12, -0.5, 0, 1.2], [-12.8, -1.7, 0, 1.2], [-12, -2.8, 0, 1.2], [-10, -3.2, 0, 1.6], [0, -3.2, 0, 7], [6, -3.2, 0, 10], [11, -3.2, 0.5, 11.5], [16, -3.2, 1.5, 12], [60, -3.2, 11, 15], [150, -3.2, 34, 17],
]

export class Transport {
  crafts: Craft[] = []
  /** Guests brought in since the game was opened. */
  brought = 0
  /** A ferry sounds its horn as it comes in, and a plane is heard as it lands. */
  onCall: (craft: Craft) => void = () => {}
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly agents: AgentManager
  private readonly marina: MarinaManager
  private readonly random: () => number
  private readonly routes = new Map<number, { version: number; at: number; open: boolean; legs: Leg[] }>()
  private clock = 0
  private seen = -1

  constructor(terrain: TerrainManager, course: CourseManager, economy: EconomyManager, agents: AgentManager, marina: MarinaManager, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.agents = agents
    this.marina = marina
    this.random = random
    const drive = agents.onArrive
    agents.onArrive = (kind) => (this.random() < PREFER && this.take(kind)) || drive?.(kind) || this.take(kind)
  }

  reset(): void {
    this.crafts = []
    this.routes.clear()
    this.seen = -1
  }

  /** Whether vessels can get in. */
  reachable(o: PlacedObject): boolean {
    return o.type === 'airport' || this.wayIn(o).length > 0
  }

  /** Keep one craft for each place that is open. */
  private refresh(): void {
    const works = Object.keys(this.economy.state.works).length
    const version = this.course.version * 1000 + works
    if (version === this.seen) return
    this.seen = version
    const ports = this.course.built.filter((o) => isPort(o.type) && !this.economy.unfinished(o.id))
    const gone = this.crafts.filter((c) => !ports.some((o) => o.id === c.id))
    for (const c of gone) this.agents.enRoute = Math.max(0, this.agents.enRoute - c.party.length)
    this.crafts = this.crafts.filter((c) => !gone.includes(c))
    for (const o of ports) {
      if (this.crafts.some((c) => c.id === o.id)) continue
      this.crafts.push({ id: o.id, type: o.type as PortType, phase: 'away', x: 0, y: 0, z: 0, heading: 0, pitch: 0, speed: 0, shown: 0, party: [], legs: [], along: [], gone: 0, timer: 2, waited: 0 })
    }
  }

  /** Give a new guest a seat. False when none is to be had. */
  private take(kind: Archetype): boolean {
    this.refresh()
    const free = this.crafts.filter((c) => (c.phase === 'away' || c.phase === 'in') && c.party.length < PORTS[c.type].seats && this.reachable(this.course.objects.get(c.id)!))
    if (!free.length) return false
    // Fill one that has people waiting before starting another.
    const c = free.find((f) => f.phase === 'away' && f.party.length > 0) ?? free[Math.floor(this.random() * free.length)]
    if (c.phase === 'away' && !c.party.length) c.waited = 0
    c.party.push(kind)
    this.agents.enRoute++
    return true
  }

  step(dt: number): void {
    this.refresh()
    this.clock += dt
    for (const c of this.crafts) this.move(c, dt)
  }

  private move(c: Craft, dt: number): void {
    const o = this.course.objects.get(c.id)
    if (!o) return
    const { seats } = PORTS[c.type]
    c.timer -= dt
    c.waited += dt
    if (c.phase === 'away') {
      c.shown = 0
      if (c.timer > 0) return
      const full = c.party.length >= seats / 2 || (c.party.length > 0 && c.waited > GATHER)
      const { hour } = this.economy
      const quiet = !c.party.length && c.waited > QUIET && hour > 7 && hour < 19 && this.agents.demandPerDay > 0
      if (!full && !quiet) return
      const legs = this.wayIn(o)
      if (!legs.length) return this.standDown(c)
      this.start(c, 'in', legs)
      this.onCall(c)
      return
    }
    if (c.phase === 'docked') {
      c.speed = 0
      if (c.timer > 0) return
      const kind = c.party.shift()
      if (kind) {
        this.land(o, c, kind)
        c.timer = c.party.length ? STEP_OFF : STAYS
        return
      }
      const legs = this.wayOut(o)
      if (legs.length) this.start(c, 'out', legs)
      else c.timer = ROUTE_RETRY
      return
    }
    const last = c.along[c.along.length - 1]
    c.gone = Math.min(last, c.gone + Math.max(0.25, c.speed) * dt)
    this.pose(c)
    const edge = c.phase === 'in' ? c.gone : last - c.gone
    c.shown = Math.min(1, 0.02 + edge / 9)
    if (c.gone < last) return
    if (c.phase === 'in') {
      c.phase = 'docked'
      c.timer = 0.8
      return
    }
    Object.assign(c, { phase: 'away', shown: 0, timer: TURNROUND, waited: 0 })
  }

  private start(c: Craft, phase: 'in' | 'out', legs: Leg[]): void {
    const along = [0]
    for (let i = 1; i < legs.length; i++) along.push(along[i - 1] + Math.hypot(legs[i].x - legs[i - 1].x, legs[i].z - legs[i - 1].z))
    // A ferry has a bow at each end, so it never needs to turn round.
    Object.assign(c, { phase, legs, along, gone: 0 })
    this.pose(c)
  }

  private pose(c: Craft): void {
    let i = 1
    while (i < c.along.length - 1 && c.along[i] < c.gone) i++
    const [a, b] = [c.legs[i - 1], c.legs[i]]
    const span = Math.max(1e-6, c.along[i] - c.along[i - 1])
    const f = Math.min(1, (c.gone - c.along[i - 1]) / span)
    c.x = a.x + (b.x - a.x) * f
    c.y = a.y + (b.y - a.y) * f
    c.z = a.z + (b.z - a.z) * f
    c.speed = a.speed + (b.speed - a.speed) * f
    c.heading = Math.atan2(b.z - a.z, b.x - a.x)
    // A plane keeps its nose a little up as it comes in, and well up as it climbs away.
    c.pitch = c.type === 'airport' && c.y > 0.02 ? (c.phase === 'in' ? 0.05 : 0.16) * Math.min(1, c.y) + ((b.y - a.y) / span) * 0.4 : 0
  }

  /** One guest steps off, and pays the fare. */
  private land(o: PlacedObject, c: Craft, kind: Archetype): void {
    this.agents.enRoute = Math.max(0, this.agents.enRoute - 1)
    const g = this.agents.stepAshore(kind, o)
    if (!g) return
    this.brought++
    const { fare, category } = PORTS[c.type]
    const stats = this.agents.statsOf(o.id)
    stats.visits++
    stats.income += fare
    this.economy.earn(category, fare)
    // One float for the whole party would be missed, and one for each is a crowd, so show every third.
    if (stats.visits % 3 === 1) this.agents.onSale({ x: g.x, z: g.z, amount: fare * 3 })
  }

  /** Nobody can get here, so those who meant to come this way stay at home. */
  private standDown(c: Craft): void {
    this.agents.enRoute = Math.max(0, this.agents.enRoute - c.party.length)
    c.party = []
    c.timer = ROUTE_RETRY
  }

  // ---- The ways in and out ----

  private wayIn(o: PlacedObject): Leg[] {
    return o.type === 'airport' ? this.flight(o, LANDING) : this.crossing(o).toReversed()
  }

  private wayOut(o: PlacedObject): Leg[] {
    return o.type === 'airport' ? this.flight(o, TAKE_OFF) : this.crossing(o)
  }

  /** A flight in the world, lifted over any hills and trees on the way. */
  private flight(o: PlacedObject, plan: [number, number, number, number][]): Leg[] {
    const legs: Leg[] = []
    const { x: cx, z: cz } = this.course.centerOf(o)
    const base = this.terrain.heightAt(cx, cz)
    plan.forEach(([x, z, y, speed], i) => {
      const [px, pz, py, ps] = plan[Math.max(0, i - 1)]
      const n = i ? Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / 3)) : 1
      for (let k = i ? 1 : n; k <= n; k++) {
        const f = k / n
        legs.push({ ...toWorld(o, px + (x - px) * f, pz + (z - pz) * f), y: py + (y - py) * f, speed: ps + (speed - ps) * f })
      }
    })
    const over = legs.map((l) => (l.y > 1.4 ? Math.max(l.y, Math.max(0, this.terrain.groundAt(l.x, l.z)) - base + 3) : l.y))
    const height = smoothLine(smoothLine(over.map((x) => ({ x, z: 0 })), 5), 4)
    const round = smoothLine(legs, 1)
    return legs.map((l, i) => ({ x: round[i].x, z: round[i].z, y: l.y > 0 ? Math.max(0, height[i].x) : 0, speed: l.speed }))
  }

  /** From the berth out to sea. Empty when the ferry is shut in. Remembered until the map changes. */
  private crossing(o: PlacedObject): Leg[] {
    const version = this.terrain.heightVersion + this.terrain.surfaceVersion + this.course.version
    const known = this.routes.get(o.id)
    if (known && (known.version === version || (!known.open && this.clock - known.at < ROUTE_RETRY))) return known.legs
    const route = ferryRoute(o, this.marina)
    const legs: Leg[] = []
    if (route) {
      const berth = toWorld(o, BERTH.x, BERTH.z)
      const off = toWorld(o, BERTH.x, BERTH.z - 6)
      // Straight out of the berth, then round into the channel.
      const clear = route.findIndex((t) => Math.hypot(t.x + 0.5 - berth.x, t.z + 0.5 - berth.z) > 7.5)
      const line = [...Array.from({ length: 7 }, (_, k) => ({ x: berth.x + ((off.x - berth.x) * k) / 6, z: berth.z + ((off.z - berth.z) * k) / 6 })), ...route.slice(Math.max(0, clear)).map((t) => ({ x: t.x + 0.5, z: t.z + 0.5 }))]
      const wet = (p: { x: number; z: number }) => this.marina.navigable(Math.floor(p.x), Math.floor(p.z), FERRY_DRAFT, o.id)
      const round = [6, 4, 2].map((reach) => smoothLine(smoothLine(line, reach), reach)).find((l) => l.every((p, i) => i < 7 || wet(p))) ?? line
      const last = round.length - 1
      round.forEach((p, i) => legs.push({ ...p, y: 0, speed: Math.min(4.6, 0.35 + i * 0.22, 2 + (last - i)) }))
    }
    this.routes.set(o.id, { version, at: this.clock, open: legs.length > 0, legs })
    return legs
  }
}

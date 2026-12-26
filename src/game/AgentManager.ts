import { calendar, lift } from './Club'
import type { Audience, Good } from './GameBalanceConfig'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import {
  CLINIC_FEE, DAY_SECONDS, GOODS, GRADES, GUIDED_FEE, NEED_DECAY, PAVILION_FEE, SHABBY, VIP_STARS, VISIT_WEAR, WALK_FATIGUE, WALK_SPEED, WALLETS, crowdLimit, greenFee,
} from './GameBalanceConfig'
import { Heap } from './Heap'
import { rateHole } from './HoleRating'
import type { HoleRating } from './HoleRating'
import { TERRAINS } from './Landforms'
import { catalogEntry } from './catalog'
import type { Dept, Part } from './catalog'
import { Demand, titleOf } from './Demand'
import type { NeedKey, Shortage } from './Demand'
import { courtHalf, isHunt, isRide, placeOf, spotsOf } from './levels'
import type { TerrainManager } from './TerrainManager'
import { rideOn, streetsOf } from './Streets'
import { GRID, OBJECT_DEFS, Surface, TREE_TYPES, isCourt, isLodging, isPaved } from './types'
import type { Archetype, BuildingDef, Category, Hole, Need, ObjectType, PlacedObject, Tile, TileRect } from './types'
import { indoors, outdoors, turnout, weatherAt } from './Weather'
import type { Weather } from './Weather'

const FAIR = weatherAt(0)

// ---- Routes ----

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
const ROUTES_PER_FRAME = 5
/** Corner to corner drop on one tile that nobody will climb. */
const CLIFF = 1.15
const TREES: ObjectType[] = [...TREE_TYPES, 'flowers', 'feeder', 'shrub', 'grasses', 'boulder', 'wildflowers', 'bench', 'lantern', 'topiary', 'urn', 'statue']

/** A* over the map. Slopes, woods and sand cost more, and cliffs, water and buildings are closed. */
export class PathFinder {
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly cost = new Float32Array(GRID * GRID)
  /** Connected areas, so a hopeless search is refused before it starts. */
  private readonly area = new Int32Array(GRID * GRID)
  private readonly score = new Float32Array(GRID * GRID)
  private readonly from = new Int32Array(GRID * GRID)
  private readonly stamp = new Uint32Array(GRID * GRID)
  private readonly done = new Uint32Array(GRID * GRID)
  private readonly heap = new Heap()
  private run = 0
  /** The least any tile costs to cross. */
  private smoothest = 0
  private seen = -1
  private budget = ROUTES_PER_FRAME
  /** Crossings with a vehicle on them. */
  taken: ReadonlySet<number> = new Set()

  constructor(terrain: TerrainManager, course: CourseManager) {
    this.terrain = terrain
    this.course = course
  }

  beginFrame(): void {
    this.budget = ROUTES_PER_FRAME
  }

  isOpen(x: number, z: number): boolean {
    this.refresh()
    return this.terrain.inBounds(x, z) && this.cost[z * GRID + x] < Infinity
  }

  /** Whether a car is on the crossing this step would lead onto. */
  mustWait(x: number, z: number, next: Tile): boolean {
    if (!this.taken.size) return false
    const { crossing } = streetsOf(this.terrain)
    const id = crossing[next.z * GRID + next.x]
    return id > 0 && this.taken.has(id) && crossing[z * GRID + x] !== id
  }

  /** Which part of a tile to aim for: the right-hand side of lanes and sidewalks, and the edge of a road with neither. */
  sideOf(from: Tile, to: Tile, whim: number): { x: number; z: number } | null {
    const s = this.terrain.tileSurface(to.x, to.z)
    const far = Math.hypot(to.x - from.x, to.z - from.z)
    if (!far) return null
    if (s === Surface.BikeLane || s === Surface.Sidewalk) {
      const off = s === Surface.BikeLane ? 0.24 : 0.12 + whim * 0.2
      return { x: 0.5 - ((to.z - from.z) / far) * off, z: 0.5 + ((to.x - from.x) / far) * off }
    }
    if (s !== Surface.Road) return null
    // Both ways keep right on a crossing too, so that they pass each other.
    if (streetsOf(this.terrain).crossing[to.z * GRID + to.x]) return { x: 0.5 - ((to.z - from.z) / far) * (0.14 + whim * 0.24), z: 0.5 + ((to.x - from.x) / far) * (0.14 + whim * 0.24) }
    let [ex, ez] = [0, 0]
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.terrain.inBounds(to.x + dx, to.z + dz) && this.terrain.tileSurface(to.x + dx, to.z + dz) !== s) [ex, ez] = [ex + dx, ez + dz]
    return ex || ez ? { x: 0.5 + ex * 0.42, z: 0.5 + ez * 0.42 } : null
  }

  /** The stretches of a route to cycle. */
  rides(route: Tile[]): boolean[] | null {
    return rideOn(this.terrain, route)
  }

  speedAt(x: number, z: number, riding = false): number {
    if (riding) return WALK_SPEED.bike
    const s = this.terrain.inBounds(x, z) ? this.terrain.tileSurface(x, z) : Surface.Grass
    return s === Surface.CartPath ? WALK_SPEED.cart : isPaved(s) ? WALK_SPEED.path : WALK_SPEED.grass
  }

  /** The way to any tile of an area. Null means wait for a turn, and an empty list means there is no way. */
  find(from: Tile, goal: TileRect): Tile[] | null {
    this.refresh()
    if (this.budget <= 0) return null
    const inside = (x: number, z: number) => x >= goal.x && z >= goal.z && x < goal.x + goal.w && z < goal.z + goal.d
    if (inside(from.x, from.z)) return [from]
    const around = (r: TileRect) => {
      const areas = new Set<number>()
      for (const t of tilesIn({ x: r.x - 1, z: r.z - 1, w: r.w + 2, d: r.d + 2 })) {
        const a = this.area[t.z * GRID + t.x]
        if (a) areas.add(a)
      }
      return areas
    }
    const own = this.area[from.z * GRID + from.x]
    const start = own ? new Set([own]) : around({ ...from, w: 1, d: 1 })
    if (![...around(goal)].some((a) => start.has(a))) return []

    this.budget--
    this.run++
    const guess = (x: number, z: number) => {
      const dx = Math.max(goal.x - x, 0, x - goal.x - goal.w + 1)
      const dz = Math.max(goal.z - z, 0, z - goal.z - goal.d + 1)
      return this.smoothest * (Math.max(dx, dz) + 0.414 * Math.min(dx, dz))
    }
    const { heap, done } = this
    heap.clear()
    const first = from.z * GRID + from.x
    this.score[first] = 0
    this.from[first] = -1
    this.stamp[first] = this.run
    heap.push(guess(from.x, from.z), first)
    while (heap.size) {
      const i = heap.pop()
      if (done[i] === this.run) continue
      done[i] = this.run
      const x = i % GRID
      const z = Math.floor(i / GRID)
      if (inside(x, z)) {
        const route: Tile[] = []
        for (let n = i; n >= 0; n = this.from[n]) route.push({ x: n % GRID, z: Math.floor(n / GRID) })
        return route.reverse()
      }
      for (let k = 0; k < STEPS.length; k++) {
        const dx = STEPS[k][0]
        const dz = STEPS[k][1]
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= GRID || nz >= GRID) continue
        const n = nz * GRID + nx
        const target = inside(nx, nz)
        const c = this.cost[n]
        if (c === Infinity && !target) continue
        // Cutting a corner needs both sides clear, so nobody clips a wall or a pier edge.
        if (dx && dz && (this.cost[z * GRID + nx] === Infinity || this.cost[nz * GRID + x] === Infinity)) continue
        const next = this.score[i] + (c === Infinity ? 1 : c) * (dx && dz ? 1.414 : 1)
        if (this.stamp[n] === this.run && next >= this.score[n]) continue
        this.stamp[n] = this.run
        this.score[n] = next
        this.from[n] = i
        heap.push(next + guess(nx, nz), n)
      }
    }
    return []
  }

  private refresh(): void {
    const version = this.terrain.heightVersion + this.terrain.surfaceVersion + this.course.version
    if (version === this.seen) return
    this.seen = version
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) this.cost[z * GRID + x] = this.costOf(x, z)
    }
    // Never guessing above the smoothest surface there is keeps routes the best there are.
    this.smoothest = this.cost.reduce((least, c) => (c < least ? c : least), Infinity)
    this.area.fill(0)
    let label = 0
    for (let i = 0; i < this.cost.length; i++) {
      if (this.area[i] || this.cost[i] === Infinity) continue
      const queue = [i]
      this.area[i] = ++label
      while (queue.length) {
        const n = queue.pop()!
        const x = n % GRID
        for (const m of [x > 0 ? n - 1 : -1, x < GRID - 1 ? n + 1 : -1, n - GRID, n + GRID]) {
          if (m < 0 || m >= this.cost.length || this.area[m] || this.cost[m] === Infinity) continue
          this.area[m] = label
          queue.push(m)
        }
      }
    }
  }

  private costOf(x: number, z: number): number {
    const s = this.terrain.tileSurface(x, z)
    const o = this.course.objectAt({ x, z })
    if (o && !TREES.includes(o.type) && !OBJECT_DEFS[o.type].walkable && o.type !== 'tee' && o.type !== 'pin') return Infinity
    if (s === Surface.Pier) return 0.67
    if (this.terrain.tileHeight(x, z) <= 0.01) return Infinity
    const corners = this.terrain.corners(x, z)
    const drop = Math.max(...corners) - Math.min(...corners)
    if (drop > CLIFF) return Infinity
    if (s === Surface.Road) {
      // Over the crossing, or along the edge where there is no sidewalk. Anywhere else is a last resort.
      const { crossing, kept } = streetsOf(this.terrain)
      const i = z * GRID + x
      return crossing[i] ? 0.6 : kept[i] ? 4 : 0.9
    }
    const footing = s === Surface.CartPath || s === Surface.BikeLane ? 0.45 : s === Surface.Sidewalk ? 0.6 : s === Surface.Path ? 0.67 : s === Surface.Rough || s === Surface.Bunker || s === Surface.Beach ? 1.6 : 1.2
    return footing + Math.max(0, drop - 0.3) * 2 + (o && TREES.includes(o.type) ? 3 : 0)
  }
}

// ---- People ----

export type Pose = 'golf' | 'stand' | 'walk' | 'sit' | 'lounge' | 'swing' | 'putt' | 'racket' | 'work' | 'cart' | 'bike' | 'jog' | 'jetski' | 'paddle' | 'aim' | 'cheer'
export type Prop = 'suitcase' | 'club' | 'racket' | 'mower' | 'broom' | 'gun' | 'sack' | null

/** Anyone drawn on the estate: guests and staff alike. */
export interface Person {
  /** Seconds held up behind another bike. */
  held?: number
  /** When they, or whoever heads their queue, last had to wait for a car at a crossing. */
  queued?: number
  id: number
  x: number
  z: number
  /** Where the person is drawn, which differs from x and z in a chair or on a court. */
  shownX: number
  shownZ: number
  heading: number
  visible: boolean
  moving: boolean
  pose: Pose
  prop: Prop
  shirt: string
  hat: string
  route: Tile[] | null
  leg: number
  goal: number
  tripTime: number
  /** Takes a bike where there is a lane for it. */
  cycles?: boolean
  rides?: boolean[] | null
  riding?: boolean
  /** Height to draw at, when not standing on the ground. */
  y?: number
  /** Lean to the right, in radians. */
  tilt?: number
  /** Seconds since a racket was last swung. Without it, guests swing in time. */
  swing?: number
}

const TRIP_TIMEOUT = 150
/** Longest wait for a valet to bring a car back. */
const VALET_PATIENCE = 30
/** Room to leave behind the bike in front, from middle to middle. */
const BIKE_GAP = 0.8
/** Seconds before a rider squeezes past others who are in each other's way. */
const SQUEEZE = 1.2

export function newPerson(id: number, x: number, z: number, shirt: string, hat: string): Person {
  return { id, x, z, shownX: x, shownZ: z, heading: Math.PI / 2, visible: true, moving: false, pose: 'stand', prop: null, shirt, hat, route: null, leg: 0, goal: -1, tripTime: 0 }
}

/** An area as one number, which is quick to compare, and back again. */
const goalOf = (r: TileRect): number => ((r.x * GRID + r.z) * GRID + r.w) * GRID + r.d
export const areaOf = (goal: number): TileRect => ({ x: Math.floor(goal / GRID ** 3), z: Math.floor(goal / GRID ** 2) % GRID, w: Math.floor(goal / GRID) % GRID, d: goal % GRID })

/** Move someone along their route, asking for a new one when the goal or the map changes. */
export function walkTo(p: Person, rect: TileRect, finder: PathFinder, dt: number, pace = 1): 'walking' | 'arrived' | 'stuck' {
  const goal = goalOf(rect)
  if (p.goal !== goal) {
    p.goal = goal
    p.route = null
    p.tripTime = 0
  }
  p.tripTime += dt
  const last = p.route?.length ?? 0
  const ahead = p.route?.[p.leg]
  // Only the last tile may be closed, because it belongs to the building being visited.
  if (ahead && p.leg < last - 1 && !finder.isOpen(ahead.x, ahead.z)) p.route = null
  if (!p.route) {
    const route = finder.find({ x: Math.floor(p.x), z: Math.floor(p.z) }, rect)
    if (!route) return 'walking'
    if (!route.length) return 'stuck'
    p.route = route
    p.leg = Math.min(1, route.length - 1)
    p.rides = p.cycles ? finder.rides(route) : null
  }
  if (p.tripTime > TRIP_TIMEOUT) return 'stuck'

  const next = p.route[p.leg]
  p.riding = !!p.rides?.[p.leg] && !p.prop
  // A fixed offset per person keeps crowds from walking in single file.
  const side = p.leg ? finder.sideOf(p.route[p.leg - 1], next, (p.id * 0.618) % 1) : null
  const dx = next.x + (side?.x ?? 0.3 + ((p.id * 0.618) % 1) * 0.4) - p.x
  const dz = next.z + (side?.z ?? 0.3 + ((p.id * 0.383) % 1) * 0.4) - p.z
  const length = Math.hypot(dx, dz)
  const tileX = Math.floor(p.x)
  const tileZ = Math.floor(p.z)
  const step = Math.min(length, finder.speedAt(tileX, tileZ, p.riding) * pace * dt)
  if (length > 1e-4) {
    p.x += (dx / length) * step
    p.z += (dz / length) * step
    p.heading = Math.atan2(dz, dx)
  }
  p.shownX = p.x
  p.shownZ = p.z
  p.moving = true
  if (length - step < 0.05) {
    if (p.leg >= p.route.length - 1) return 'arrived'
    p.leg++
  }
  return 'walking'
}

// ---- Rallies ----

const SHOT_SECONDS = 1.15
const noise = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** Where shot n is struck. Along runs from -1 to 1 between baselines, across from -1 to 1 between sidelines. */
function strikeAt(seed: number, n: number): { along: number; across: number } {
  return { along: (n % 2 ? 1 : -1) * (0.62 + 0.26 * noise(seed + n * 1.7)), across: (noise(seed + n * 3.1 + 5) - 0.5) * 1.3 }
}

/** The ball in a guests' rally at a given time. Drawn and played from the same maths, so they always agree. */
export function rallyBall(seed: number, time: number): { along: number; across: number; height: number } {
  const n = Math.floor(time / SHOT_SECONDS)
  const f = time / SHOT_SECONDS - n
  const a = strikeAt(seed, n)
  const b = strikeAt(seed, n + 1)
  const bounce = 0.74
  const height = f < bounce ? 0.3 * (1 - f / bounce) + 1.5 * (f / bounce) * (1 - f / bounce) : 0.3 * Math.sin(((f - bounce) / (1 - bounce)) * (Math.PI / 2))
  return { along: a.along + (b.along - a.along) * f, across: a.across + (b.across - a.across) * f, height }
}

export interface Rally {
  id: number
  time: number
  /** Guest ids. Even places play one end and odd places the other. */
  players: number[]
}

// ---- Guests ----

type Activity = 'idle' | 'walk' | 'use' | 'tee' | 'fairway' | 'putt' | 'stroll' | 'pause' | 'checkin' | 'sleep' | 'wait' | 'rally' | 'ride' | 'leave' | 'gone'
export type Tone = 'good' | 'bad' | 'info'

export interface Guest extends Person {
  kind: Archetype
  energy: number
  hunger: number
  fun: number
  mood: number
  wallet: number
  activity: Activity
  timer: number
  /** Outings left before heading home. */
  plans: number
  visited: Set<number>
  targetId: number
  roomId: number
  nights: number
  /** The slip a yachting guest came ashore from. */
  slipId: number
  seat: number
  /** Where a stroll leads, or the course of a jet ski ride. */
  waypoints: { x: number; z: number }[]
  thought: { text: string; tone: Tone; age: number } | null
  sceneryJoy: number
  guided: boolean
  /** Riding the shuttle, which moves them until they get off. */
  aboard?: boolean
  /** The car park their car is in, which is where they leave from. */
  lotId?: number
  /** The valet stand that took their car, and where they wait to have it back. */
  valetId?: number
  /** Seconds spent waiting at the stand. */
  waited?: number
  /** Their car: on its way back to them, or at the kerb with its doors open. */
  car?: 'coming' | { x: number; z: number }
  /** Out for a run. */
  jog?: boolean
  /** The bench they are heading for or sitting on. */
  benchId?: number
}

export interface PlaceStats {
  inUse: number
  visits: number
  income: number
  lastVisits: number
  lastIncome: number
}

export type Sale = { x: number; z: number; amount: number }

/** What a running tournament asks of the crowd. Set by the EventManager. */
export interface Gathering {
  /** Spots worth watching. */
  venues: TileRect[]
  /** Extra arrivals per day while the event is on. */
  spectators: number
  athletes: number
  ticket: number
  category: Category
}

const GOLFERS_PER_HOLE = 8
/** Above this many stars, the club draws people with more to spend: this share more for each star. */
const RICH_STARS = 3
const RICHER = 0.6
const SCENERY_RADIUS = 3
const LOOK: Record<Archetype, { shirts: string[]; hat: string }> = {
  member: { shirts: ['#ffffff', '#2f6fd0', '#e4572e', '#35a07a'], hat: '#ffffff' },
  yachter: { shirts: ['#1d3f66', '#ffffff', '#274257'], hat: '#1d3f66' },
  vacationer: { shirts: ['#ff8fa3', '#f2b632', '#c86bff', '#35b8c9', '#ff8c42'], hat: '#f6e7bf' },
  outdoorsman: { shirts: ['#7a6a3a', '#5f7a3a', '#8a5c33'], hat: '#ff7f2a' },
  spectator: { shirts: ['#e4572e', '#2f6fd0', '#f2b632', '#ffffff', '#c86bff'], hat: '#d8463c' },
  athlete: { shirts: ['#ffffff', '#ffe14d'], hat: '#103a2c' },
}
/** How much each kind of guest likes golf. */
const GOLF_LIKING: Record<Archetype, number> = { member: 2, yachter: 0.7, vacationer: 0.6, outdoorsman: 0.15, spectator: 0, athlete: 1.8 }
/** Chance of wanting a room for the night. */
/** Those who come of their own accord, and not for an event or by boat. */
const VISITS: Partial<Record<Archetype, boolean>> = { member: true, vacationer: true, outdoorsman: true }
/** How full a resort is before beds are kept, and the share of places that day visitors always have. */
const BUSY = 0.7
const DAY_SHARE = 0.3
const STAYS_OVER: Record<Archetype, number> = { member: 0.12, yachter: 0.6, vacationer: 0.8, outdoorsman: 0.95, spectator: 0.12, athlete: 0.4 }
/** Where to add something for guests who have run out of things to do. */
const FALLBACK: Partial<Record<Archetype, Dept>> = { member: 'racket', athlete: 'racket', yachter: 'resort', vacationer: 'beach', outdoorsman: 'hunting' }
const SURCHARGE_TOLERANCE: Record<Archetype, number> = { member: 0.12, yachter: 0.45, vacationer: -0.05, outdoorsman: 0.15, spectator: 0, athlete: 0 }

const HOLDS: Partial<Record<Pose, Prop>> = { swing: 'club', putt: 'club', aim: 'gun', racket: 'racket' }

/** Chairs and loungers in model space, with the way each faces. */
const SEATS: Partial<Record<ObjectType, { pose: Pose; at: [number, number, number][] }>> = {
  restaurant: { pose: 'sit', at: [[-0.95, 0.6], [0, 0.75], [0.95, 0.6], [-0.5, 1.15], [0.5, 1.15]].flatMap(([x, z]): [number, number, number][] => [[x - 0.27, z, 0], [x + 0.27, z, Math.PI]]) },
  beachbar: { pose: 'sit', at: [[-0.87, 0.75, 0], [-0.33, 0.75, Math.PI], [0.33, 0.75, 0], [0.87, 0.75, Math.PI], [-0.4, 0.42, -Math.PI / 2], [0, 0.42, -Math.PI / 2], [0.4, 0.42, -Math.PI / 2]] },
  yachtclub: { pose: 'sit', at: [-1.2, -0.4, 0.4].flatMap((x): [number, number, number][] => [[x - 0.27, 0.95, 0], [x + 0.27, 0.95, Math.PI]]) },
  racketclub: { pose: 'sit', at: [[-0.87, 0.65, 0], [-0.33, 0.65, Math.PI], [0.33, 0.65, 0], [0.87, 0.65, Math.PI]] },
  pool: { pose: 'lounge', at: [-1.5, -1, -0.5, 0, 0.5].map((x): [number, number, number] => [x, 1, Math.PI / 2]) },
  cabana: { pose: 'lounge', at: [[-0.45, 0.12, Math.PI / 2], [0.45, 0.12, Math.PI / 2]] },
}

function needOf(type: ObjectType): NeedKey {
  const { part, dept } = placeOf(type) ?? { part: 'service', dept: 'resort' }
  return part === 'play' || part === 'service' ? `${part}/${dept}` : part
}

/** Guests who arrive, look after their own needs, walk, pay and leave a review. */
export class AgentManager {
  guests: Guest[] = []
  readonly rallies = new Map<number, Rally>()
  readonly stats = new Map<number, PlaceStats>()
  /** What guests complained about recently, with a count that fades. */
  readonly wants = new Map<string, number>()
  /** Guests who could not get what they came for. */
  readonly missed = new Demand()
  readonly finder: PathFinder
  /** Places closed to guests, such as a court the player is using. */
  readonly closed = new Set<number>()
  gathering: Gathering | null = null
  /** 0 to 100, from the PreserveManager. Decides how well guided hunts go. */
  habitat = 0
  /** Wear multiplier, raised on tournament days. */
  wear = 1

  /** Use up what a visit needs from the stores, or only look when `take` is false. */
  serve: (type: ObjectType, take?: boolean) => { missing: Good | null; quality: number } = () => ({ missing: null, quality: 1 })
  sky: () => Weather = () => FAIR

  onSale: (sale: Sale) => void = () => {}
  onTicket: (price: number) => void = () => {}
  /** A guest has fired from a stand or blind. */
  onHunt: (place: PlacedObject) => void = () => {}
  onThought: (tone: Tone, guest: Guest) => void = () => {}
  /** Ask for a guide. Returns whether one is coming. */
  callGuide: (guest: Guest) => boolean = () => false
  /** Whether a coach is running a clinic on this court. */
  hasPro: (courtId: number) => boolean = () => false

  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly random: () => number
  private nextId = 1
  private arrivals = 0
  /** Offers a new guest a car. True means one is bringing them. */
  onArrive: ((kind: Archetype) => boolean) | null = null
  /** Guests in cars who have not stepped out yet. */
  enRoute = 0
  private ratings = new Map<number, HoleRating>()
  private scenery = new Uint8Array(GRID * GRID)
  private strolls: Tile[] = []
  private seen = ''

  constructor(terrain: TerrainManager, course: CourseManager, economy: EconomyManager, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.finder = new PathFinder(terrain, course)
    this.random = random
  }

  reset(): void {
    this.guests = []
    this.rallies.clear()
    this.stats.clear()
    this.wants.clear()
    this.missed.reset()
    this.arrivals = 0
  }

  // ---- Questions other systems ask ----

  ratingOf(holeId: number): HoleRating {
    this.refresh()
    return this.ratings.get(holeId) ?? { quality: 0, tip: '' }
  }

  /** How a building trades at its present level. Only for places that take guests. */
  private termsOf(o: PlacedObject): BuildingDef {
    return this.course.termsOf(o)!
  }

  /** The standard price at a building, with what its department's services add. */
  feeOf(o: PlacedObject): number {
    const place = placeOf(o.type)
    return this.termsOf(o).price * (1 + (place ? this.economy.boost.fee[place.dept] : 0))
  }

  /** The standard green fee for a hole today. */
  golfFee(holeId: number): number {
    return greenFee(this.playingQuality(holeId)) * (1 + this.economy.boost.fee.golf)
  }

  /** Share of wear that a department's own crews prevent. */
  careFor(type: ObjectType): number {
    const place = placeOf(type)
    return place ? this.economy.boost.care[place.dept] : 0
  }

  /** Hole quality after wear. This is what golfers pay for. */
  playingQuality(holeId: number): number {
    return this.ratingOf(holeId).quality * (0.45 + 0.55 * (this.economy.conditionOf(holeId) / 100))
  }

  statsOf(id: number): PlaceStats {
    let s = this.stats.get(id)
    if (!s) this.stats.set(id, (s = { inUse: 0, visits: 0, income: 0, lastVisits: 0, lastIncome: 0 }))
    return s
  }

  get rooms(): { total: number; taken: number } {
    let total = 0
    let taken = 0
    for (const o of this.running()) {
      if (!isLodging(o.type)) continue
      total += this.termsOf(o).capacity
      taken += this.statsOf(o.id).inUse
    }
    return { total, taken }
  }

  /** The most guests the estate takes at once, which grows with what there is for them. */
  get limit(): number {
    const { course } = this
    const open = this.running()
    if (this.sized.open !== open || this.sized.holes !== course.holes.length) {
      const places = open.reduce((sum, o) => sum + (this.termsOf(o)?.capacity ?? 0), course.holes.length * GOLFERS_PER_HOLE)
      this.sized = { open, holes: course.holes.length, limit: crowdLimit(places) }
    }
    return this.sized.limit
  }
  private sized: { open: PlacedObject[] | null; holes: number; limit: number } = { open: null, holes: 0, limit: 0 }

  /** Expected arrivals per day by kind. Yachting guests come by boat instead. */
  get demand(): Record<'member' | 'vacationer' | 'outdoorsman' | 'spectator' | 'athlete', number> {
    const none = { member: 0, vacationer: 0, outdoorsman: 0, spectator: 0, athlete: 0 }
    if (!this.entrance()) return none
    this.refresh()
    let member = 1
    let vacationer = 1
    let outdoorsman = 0
    let lodge = false
    const { draw } = this.economy.boost
    for (const o of this.running()) {
      const def = this.course.termsOf(o)
      if (!def) continue
      const place = placeOf(o.type)
      const pull = def.draw * (1 + (place ? draw[place.dept] : 0))
      if (place?.dept === 'hunting') {
        if (def.lodging) lodge = true
        outdoorsman += pull || (o.type === 'lodge' ? 0 : o.type === 'clays' ? 2.5 : 1.5)
      } else if (place?.dept === 'racket' || (place?.dept === 'golf' && o.type !== 'restaurant' && o.type !== 'proshop')) member += pull
      else vacationer += pull
    }
    for (const h of this.course.holes) member += (3 + this.playingQuality(h.id) * 0.09) * (1 + draw.golf)
    const pull = (0.35 + (this.economy.state.rating / 100) * 1.3) * (0.85 + (this.economy.stars - 1) * 0.12)
    const crowd = this.gathering
    const { club } = this.economy.state
    const now = calendar(this.economy.today)
    const trip = turnout(this.sky())
    const local = TERRAINS[this.terrain.land.kind].pull
    const by = (a: Audience) => local[a] * trip * pull * now.week * now.pull[a] * lift(club, a)
    // Members drop in every few days on top of the passing trade.
    member += club.members * 0.12
    return {
      member: member * by('golf'),
      vacationer: vacationer * by('holiday'),
      outdoorsman: lodge ? (3 + outdoorsman) * (1 + draw.hunting) * (0.5 + this.habitat / 100) * by('sport') : 0,
      spectator: (crowd?.spectators ?? 0) * (1 + this.economy.boost.crowd),
      athlete: crowd?.athletes ?? 0,
    }
  }

  get demandPerDay(): number {
    return Object.values(this.demand).reduce((a, b) => a + b, 0)
  }

  /** Clear the guests off a court so the player can use it. */
  reserve(id: number): void {
    this.closed.add(id)
    this.rallies.delete(id)
    for (const g of this.guests) if (g.targetId === id) this.free(g)
  }

  // ---- Time ----

  /** Settle overnight stays and roll the daily figures over. */
  endDay(): void {
    for (const g of this.guests) {
      const room = this.course.objects.get(g.roomId)
      if (!room || --g.nights <= 0) continue
      const { category } = this.termsOf(room)
      this.take(g, room.id, category, this.economy.priceOf(category, this.feeOf(room), room.id))
      if (this.serve(room.type).missing) g.mood -= 6
    }
    for (const s of this.stats.values()) {
      s.lastVisits = s.visits
      s.lastIncome = s.income
      s.visits = s.income = 0
    }
    this.missed.endDay()
    for (const [want, n] of this.wants) {
      if (n < 1) this.wants.delete(want)
      else this.wants.set(want, n * 0.6)
    }
  }

  /** Call once per rendered frame, before any steps. */
  beginFrame(): void {
    this.finder.beginFrame()
    this.refresh()
  }

  step(dt: number): void {
    const { hour } = this.economy
    // Arrivals are spread over the hours from six until eight in the evening.
    if (hour >= 6 && hour < 20) {
      const demand = this.demand
      this.arrivals += (this.demandPerDay * dt * (24 / 14)) / DAY_SECONDS
      while (this.arrivals >= 1) {
        this.arrivals--
        const here = this.guests.length + this.enRoute
        if (here >= this.limit) continue
        const kind = this.pickKind(demand)
        // Once day places have gone, only those who want a bed set out.
        if (VISITS[kind] && this.dayFull && this.random() >= STAYS_OVER[kind]) continue
        this.arrive(kind)
      }
    }
    this.stepRallies(dt)
    this.clock += dt
    this.riders = this.guests.filter((g) => g.riding && g.pose === 'bike' && g.visible && !g.aboard)
    for (const g of this.guests) this.update(g, dt)
    this.guests = this.guests.filter((g) => g.activity !== 'gone')
  }

  /** Whether a busy resort should keep its last places for people who will sleep in its empty beds. */
  get dayFull(): boolean {
    const { limit } = this
    if (this.guests.length + this.enRoute < limit * BUSY) return false
    const { total, taken } = this.rooms
    if (taken >= total) return false
    let day = 0
    for (const g of this.guests) if (g.roomId < 0) day++
    return day >= Math.max(limit * DAY_SHARE, limit - total)
  }

  private pickKind(demand: AgentManager['demand']): Archetype {
    let roll = this.random() * Object.values(demand).reduce((a, b) => a + b, 0)
    for (const [kind, n] of Object.entries(demand)) {
      roll -= n
      if (roll <= 0) return kind as Archetype
    }
    return 'member'
  }

  private riders: Guest[] = []
  private clock = 0

  // ---- World lookups ----

  private refresh(): void {
    const version = `${this.terrain.heightVersion}/${this.terrain.surfaceVersion}/${this.course.version}`
    if (version === this.seen) return
    this.seen = version
    this.ratings = new Map(this.course.holes.map((h) => [h.id, rateHole(h, this.terrain, this.course)]))
    this.scenery.fill(0)
    for (const o of this.course.objects.values()) {
      const joy = OBJECT_DEFS[o.type].scenery
      if (!joy) continue
      const c = this.course.centerOf(o)
      for (const t of tilesIn({ x: Math.floor(c.x - SCENERY_RADIUS), z: Math.floor(c.z - SCENERY_RADIUS), w: SCENERY_RADIUS * 2 + 1, d: SCENERY_RADIUS * 2 + 1 })) {
        this.scenery[t.z * GRID + t.x] = Math.min(20, this.scenery[t.z * GRID + t.x] + joy)
      }
    }
    this.strolls = []
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const s = this.terrain.tileSurface(x, z)
        if ((s === Surface.Beach || s === Surface.Pier || s === Surface.Path || s === Surface.Sidewalk) && this.finder.isOpen(x, z)) this.strolls.push({ x, z })
      }
    }
    for (const id of this.stats.keys()) if (!this.course.objects.has(id) && !this.ratings.has(id)) this.stats.delete(id)
  }

  /** Places that are finished, as against building sites. */
  private running(): PlacedObject[] {
    const { built } = this.course
    const works = Object.keys(this.economy.state.works).length
    // Asked for by every guest who decides something, so it is kept until something is built or finished.
    if (this.open.built !== built || this.open.works !== works) this.open = { built, works, list: built.filter((o) => !this.economy.unfinished(o.id)) }
    return this.open.list
  }
  private open: { built: readonly PlacedObject[] | null; works: number; list: PlacedObject[] } = { built: null, works: 0, list: [] }

  /** Guests come through the gate if there is one, or else by the Clubhouse door. */
  private entrance(): PlacedObject | undefined {
    let club: PlacedObject | undefined
    for (const o of this.running()) {
      if (o.type === 'gate') return o
      if (o.type === 'clubhouse') club ??= o
    }
    return club
  }

  private has(type: ObjectType): boolean {
    for (const o of this.running()) if (o.type === type) return true
    return false
  }

  want(what: string): void {
    this.wants.set(what, (this.wants.get(what) ?? 0) + 1)
  }

  // ---- Shortages ----

  /** Room for guests across everything that meets a need, with or without what is still being built. */
  private roomFor(key: NeedKey, planned = false): number {
    if (key === 'holes') return this.course.holes.length * GOLFERS_PER_HOLE
    let room = 0
    for (const o of planned ? this.course.built : this.running()) {
      if (OBJECT_DEFS[o.type].building && needOf(o.type) === key) room += this.termsOf(o).capacity
    }
    return room
  }

  /** Count a guest who came up short, once a day. The full place is given where there was one. */
  private missOut(g: Guest, key: NeedKey, outcome: 'elsewhere' | 'nothing', placeId?: number): boolean {
    return this.missed.note(key, g.id, outcome, this.roomFor(key), placeId)
  }

  /** What to build next, the most pressing first. */
  needs(): Shortage[] {
    return this.missed.list((key) => this.roomFor(key, true)).map(({ key, guests, leftOut, places }) => {
      const standing = places.filter((id) => this.nameOf(id))
      const placeId = standing[0] ?? null
      const several = standing.length > 1 && key !== 'holes'
      const who = `${guests} ${guests === 1 ? 'guest' : 'guests'}`
      const busy = placeId === null ? null : this.course.objects.get(placeId)
      const [part, dept] = key === 'holes' ? [null, 'golf' as Dept] : (key.split('/') as [Part, Dept | undefined])
      return {
        key, guests, leftOut, placeId, several,
        title: titleOf(key, this.roomFor(key) > 0),
        detail: placeId === null
          ? key === 'stay' ? `${who} wanted a room and could not get one` : key === 'holes' ? `${who} wanted golf and had no hole left to play` : key === 'dine' ? `${who} went hungry` : `${who} found nothing left to suit them`
          : `${who} found ${several ? `the ${this.nameOf(placeId)} and others` : `the ${this.nameOf(placeId)}`} full. ${leftOut ? `${leftOut} had nowhere else to go` : 'All of them went elsewhere'}`,
        // The first bar, shop and hotel are under Resort in the build tools.
        dept: dept ?? (busy && catalogEntry(busy.type) ? placeOf(busy.type)!.dept : 'resort'),
        part,
      }
    })
  }

  private nameOf(id: number): string | null {
    const hole = this.course.holes.findIndex((h) => h.id === id)
    if (hole >= 0) return 'golf holes'
    const o = this.course.objects.get(id)
    return o ? OBJECT_DEFS[o.type].name : null
  }

  /** Show a thought bubble. A fresh one is not replaced, so each can be read. */
  think(g: Guest, tone: Tone, text: string): void {
    if (g.thought && g.thought.age < 2) return
    g.thought = { text, tone, age: 0 }
    this.onThought(tone, g)
  }

  // ---- Arriving ----

  private arrive(kind: Archetype): void {
    const door = this.entrance()
    if (!door || this.onArrive?.(kind)) return
    const p = toWorld(door, (this.random() - 0.5) * 0.8, door.type === 'gate' ? 0 : 1.2)
    this.admit(kind, p.x, p.z, -1)
  }

  /** Let a guest out of a car. */
  admitAt(kind: Archetype, x: number, z: number): Guest | null {
    return this.guests.length < this.limit ? this.admit(kind, x, z, -1) : null
  }

  /** Yachting guests step ashore from a boat that has just tied up. */
  disembark(slip: PlacedObject, party: number): void {
    const c = this.pierBeside(slip)
    if (!c) return
    for (let i = 0; i < party && this.guests.length < this.limit; i++) this.admit('yachter', c.x, c.z, slip.id)
  }

  /** A guest steps off a plane or a ferry. They go home the same way. */
  stepAshore(kind: Archetype, port: PlacedObject): Guest | null {
    if (this.guests.length >= this.limit) return null
    const at = port.type === 'airport' ? toWorld(port, (this.random() - 0.5) * 2.4, OBJECT_DEFS.airport.size[1] / 2 + 0.4) : this.pierBeside(port)
    return at && this.admit(kind, at.x, at.z, port.id)
  }

  private pierBeside(slip: PlacedObject): { x: number; z: number } | null {
    const middle = this.course.centerOf(slip)
    const r = this.course.rectOf(slip)
    // They step onto the pier beside the boat, not into the water under it.
    const [pier] = [...tilesIn({ x: r.x - 1, z: r.z - 1, w: r.w + 2, d: r.d + 2 })]
      .filter((t) => this.finder.isOpen(t.x, t.z))
      .sort((a, b) => Math.hypot(a.x + 0.5 - middle.x, a.z + 0.5 - middle.z) - Math.hypot(b.x + 0.5 - middle.x, b.z + 0.5 - middle.z))
    return pier ? { x: pier.x + 0.5, z: pier.z + 0.5 } : null
  }

  private admit(kind: Archetype, x: number, z: number, slipId: number): Guest {
    const r = this.random
    const look = LOOK[kind]
    const [least, most] = WALLETS[kind]
    const id = this.nextId++
    const g: Guest = {
      ...newPerson(id, x, z, look.shirts[id % look.shirts.length], look.hat),
      kind,
      energy: 75 + r() * 25,
      hunger: 45 + r() * 45,
      fun: 35 + r() * 30,
      mood: 58 + this.economy.boost.welcome,
      wallet: (least + r() * (most - least)) * (1 + Math.max(0, this.economy.stars - RICH_STARS) * RICHER),
      activity: 'idle',
      timer: r(),
      plans: 4 + Math.floor(r() * 3),
      visited: new Set(),
      targetId: -1,
      roomId: -1,
      nights: 0,
      slipId,
      seat: -1,
      waypoints: [],
      thought: null,
      sceneryJoy: 0,
      guided: false,
      cycles: true,
    }
    if (kind === 'yachter' && this.economy.stars < VIP_STARS) {
      g.mood -= 14
      this.think(g, 'bad', 'I expected something grander')
      this.want('a more prestigious club')
    }
    if (kind === 'spectator' && this.gathering) {
      const { ticket, category } = this.gathering
      g.wallet += ticket
      this.economy.earn(category, ticket)
      this.onTicket(ticket)
      this.onSale({ x, z, amount: ticket })
    }
    const wants = r() < STAYS_OVER[kind]
    if (wants || (VISITS[kind] && this.dayFull)) this.bookRoom(g)
    this.guests.push(g)
    this.economy.state.today.arrivals++
    return g
  }

  private bookRoom(g: Guest): void {
    const likes = (o: PlacedObject) => {
      const { likes: l } = OBJECT_DEFS[o.type].building!
      return l[g.kind] ?? l.base
    }
    const all = [...this.running()].filter((o) => isLodging(o.type) && likes(o) > 0.15 && !this.closed.has(o.id))
    if (!all.length) {
      if (g.kind === 'spectator' || g.kind === 'athlete' || g.kind === 'member') return
      g.mood -= 2
      this.missOut(g, 'stay', 'nothing')
      return this.want(g.kind === 'yachter' ? 'a waterfront villa' : 'somewhere to stay the night')
    }
    const free = all.filter((o) => this.statsOf(o.id).inUse < this.termsOf(o).capacity)
    if (!free.length) {
      this.missOut(g, 'stay', 'nothing')
      return this.want('more rooms')
    }
    const score = new Map(free.map((o) => [o, likes(o) * (0.9 + this.course.levelOf(o) * 0.1) * (0.6 + this.random() * 0.8)]))
    const room = free.reduce((a, b) => (score.get(b)! > score.get(a)! ? b : a))
    const def = this.termsOf(room)
    const fee = this.feeOf(room)
    g.wallet += fee * 1.6
    if (!this.pay(g, room.id, def.category, fee)) return
    if (this.economy.conditionOf(room.id) < SHABBY) {
      g.mood -= 6
      this.think(g, 'bad', 'This room needs cleaning')
    } else g.mood += 5
    const linen = this.serve(room.type)
    if (linen.missing) {
      g.mood -= 8
      this.think(g, 'bad', 'No clean sheets!')
      this.want(`${GOODS[linen.missing].name.toLowerCase()} in stock`)
    } else g.mood += (linen.quality - 1) * 3
    this.statsOf(room.id).inUse++
    g.roomId = room.id
    g.nights = 1 + Math.floor(this.random() * 2)
    g.plans += 6
    g.prop = 'suitcase'
    g.activity = 'checkin'
  }

  // ---- Paying ----

  /** Charge a guest unless the price puts them off. */
  private pay(g: Guest, placeId: number, category: Category, base: number): boolean {
    const level = this.economy.levelOf(category, placeId)
    const price = this.economy.priceOf(category, base, placeId)
    if (this.random() > 1.95 - (level - SURCHARGE_TOLERANCE[g.kind]) * 0.95) {
      g.mood -= 4
      this.think(g, 'bad', 'Too expensive!')
      this.want(category === 'golf' ? 'cheaper green fees' : category === 'rooms' ? 'cheaper rooms' : category === 'food' ? 'cheaper food' : 'lower prices for extras')
      return false
    }
    if (g.wallet < price) return false
    g.mood += (1 - level) * 7
    if (level < 0.8 && this.random() < 0.3) this.think(g, 'good', 'What a bargain')
    this.take(g, placeId, category, price)
    return true
  }

  private take(g: Guest, placeId: number, category: Category, price: number): void {
    g.wallet -= price
    this.economy.earn(category, price)
    const s = this.statsOf(placeId)
    s.visits++
    s.income += price
    this.onSale({ x: g.shownX, z: g.shownZ, amount: price })
  }

  // ---- Living ----

  private update(g: Guest, dt: number): void {
    if (g.aboard) return
    g.timer -= dt
    g.moving = false
    if (g.thought && (g.thought.age += dt) > 4) g.thought = null
    if (g.activity !== 'sleep') this.live(g, dt)
    switch (g.activity) {
      case 'idle':
        g.pose = 'stand'
        if (g.timer <= 0) this.choose(g)
        return
      case 'walk':
        return this.walkToPlace(g, dt)
      case 'checkin':
      case 'sleep':
        return this.goToRoom(g, dt)
      case 'use':
        if (g.timer <= 0) this.finishVisit(g)
        return
      case 'tee':
        if (g.timer <= 0) g.activity = 'fairway'
        return
      case 'fairway':
        return this.walkToPin(g, dt)
      case 'putt':
        if (g.timer <= 0) this.finishHole(g)
        return
      case 'stroll':
        return this.stroll(g, dt)
      case 'pause':
        if (g.timer <= 0) this.free(g)
        return
      case 'wait':
        if (g.timer <= 0 || this.stoodUp(g)) this.giveUpWaiting(g)
        return
      case 'ride':
        return this.ride(g, dt)
      case 'leave':
        return this.leave(g, dt)
    }
  }

  /** Needs run down, and running on empty sours the mood. */
  private live(g: Guest, dt: number): void {
    g.energy = Math.max(0, g.energy - NEED_DECAY.energy * dt)
    g.hunger = Math.max(0, g.hunger - NEED_DECAY.hunger * dt)
    g.fun = Math.max(0, g.fun - NEED_DECAY.fun * dt)
    for (const need of ['energy', 'hunger', 'fun'] as const) {
      if (g[need] >= 18) continue
      g.mood -= 0.35 * dt
      if (this.random() < dt * 0.05) this.think(g, 'bad', { energy: 'Worn out', hunger: 'Hungry', fun: 'Bored' }[need])
    }
    const comfort = (g.energy + g.hunger + g.fun) / 3
    if (comfort > 60) g.mood += 0.05 * dt
    if (comfort > 60 && g.mood > 72 && this.random() < dt * 0.02) this.think(g, 'good', 'Loving it here')
    g.mood = Math.max(0, Math.min(100, g.mood))
  }

  private feel(g: Guest, need: Need, points: number): void {
    g[need] = Math.max(0, Math.min(100, g[need] + points))
  }

  /** The bike in the way of this one, if any. */
  private inFront(g: Guest): Guest | undefined {
    const [hx, hz] = [Math.cos(g.heading), Math.sin(g.heading)]
    return this.riders.find((o) => {
      if (o === g || o.pose !== 'bike') return false
      const [dx, dz] = [o.x - g.x, o.z - g.z]
      const far = Math.hypot(dx, dz)
      if (far > BIKE_GAP) return false
      const alike = Math.cos(o.heading - g.heading)
      // Those coming the other way pass on the left.
      if (alike < -0.5) return false
      const ahead = dx * hx + dz * hz
      if (Math.abs(dz * hx - dx * hz) > (alike > 0.95 ? 0.22 : 0.5)) return false
      const behind = -(dx * Math.cos(o.heading) + dz * Math.sin(o.heading))
      // Side by side, or each in the other's way: whoever came first goes first.
      return far < 0.05 || (ahead > 0 && behind > 0) || (alike > 0.5 && Math.abs(ahead) < 0.1) ? o.id < g.id : ahead > 0
    })
  }

  /** Whether to hold back for a bike. */
  private holdBack(g: Guest, front: Guest | undefined, dt: number): boolean {
    g.queued = front?.queued
    if (!front) {
      g.held = Math.max(0, (g.held ?? 0) - dt * 2)
      return false
    }
    // A queue for a crossing moves off by itself. The time goes stale if riders only wait for each other.
    if (this.clock - (g.queued ?? -Infinity) < 1) return true
    g.held = (g.held ?? 0) + dt
    if (g.held < SQUEEZE) return true
    // Squeeze past, then keep a gap again.
    if (g.held > SQUEEZE + 0.4) g.held = 0
    return false
  }

  private walk(g: Guest, rect: TileRect, dt: number): 'walking' | 'arrived' | 'stuck' {
    const [x, z] = [g.x, g.z]
    const next = g.route?.[g.leg]
    // Let a car clear the crossing first.
    if (next && this.finder.mustWait(Math.floor(x), Math.floor(z), next)) {
      if (g.pose !== 'bike') g.pose = 'stand'
      g.queued = this.clock
      return 'walking'
    }
    const { leg } = g
    const riding = !!g.riding && g.pose === 'bike'
    if (riding && this.holdBack(g, this.inFront(g), dt)) return 'walking'
    const progress = walkTo(g, rect, this.finder, dt, g.jog ? 1.6 : 1)
    if (g.riding && !riding) {
      // A party gets on one at a time, as there is room.
      if (this.holdBack(g, this.riders.find((o) => o !== g && o.pose === 'bike' && Math.hypot(o.x - x, o.z - z) < BIKE_GAP), dt)) {
        Object.assign(g, { x, z, shownX: x, shownZ: z, riding: false, moving: false, pose: 'stand', leg: g.leg > leg && leg ? leg : g.leg })
        return 'walking'
      }
    }
    const tileX = Math.min(GRID - 1, Math.floor(g.x))
    const tileZ = Math.min(GRID - 1, Math.floor(g.z))
    const surface = this.terrain.tileSurface(tileX, tileZ)
    const paved = isPaved(surface)
    const driven = surface === Surface.CartPath || g.riding
    g.pose = !g.moving ? 'stand' : g.riding ? 'bike' : driven ? 'cart' : g.jog ? 'jog' : 'walk'
    if (g.pose === 'bike' && !riding) this.riders.push(g)
    if (surface === Surface.Road && !g.riding && this.random() < dt * 0.006 && !streetsOf(this.terrain).kept[tileZ * GRID + tileX]) this.want('sidewalks beside the road')
    const moved = Math.hypot(g.x - x, g.z - z)
    if (!driven) g.energy = Math.max(0, g.energy - WALK_FATIGUE * dt)
    g.mood -= moved * (paved ? 0.01 : 0.045)
    if (g.sceneryJoy < 14) {
      const joy = this.scenery[tileZ * GRID + tileX] * moved * 0.05
      g.sceneryJoy += joy
      g.mood += joy
    }
    return progress
  }

  // ---- Deciding ----

  private choose(g: Guest): void {
    g.timer = 0.6 + this.random()
    const { hour } = this.economy
    const night = hour >= 22 || hour < 6
    if (this.course.objects.has(g.roomId)) {
      if (g.nights <= 0 && !night) return this.goHome(g)
      if (night || g.energy < 14) return this.turnIn(g)
    } else if (hour >= 21 || hour < 6 || g.plans <= 0 || g.energy < 8 || g.wallet < 20) return this.goHome(g)

    const crowd = this.gathering
    if (crowd?.venues.length && (g.kind === 'spectator' ? this.random() < 0.55 : this.random() < 0.08)) {
      const venue = crowd.venues[Math.floor(this.random() * crowd.venues.length)]
      return this.strollNear(g, venue, 'watch')
    }

    // Good sidewalks bring people out for the sake of it.
    if (g.fun > 25 && g.hunger > 30 && streetsOf(this.terrain).walks > 24 && this.random() < 0.12) return this.strollNear(g, null, 'stroll')

    const options: { id: number; score: number; room: boolean; place?: PlacedObject }[] = []
    const consider = (id: number, score: number, capacity: number, place?: PlacedObject) => {
      if (score > 0.16) options.push({ id, score, room: this.statsOf(id).inUse < capacity, place })
    }
    for (const h of this.course.holes) consider(h.id, this.golfAppeal(g, h), GOLFERS_PER_HOLE)
    for (const o of this.running()) if (OBJECT_DEFS[o.type].building && !isLodging(o.type)) consider(o.id, this.appeal(g, o), this.termsOf(o).capacity, o)
    options.sort((a, b) => b.score - a.score)
    this.noteGaps(g)
    const found = options.find((o) => o.room && (!o.place || !courtHalf(o.place.type) || this.hasGame(g, o.place)))
    const [first] = options
    // Nobody stands in line. They take the next best thing, and the player hears about it.
    if (first && !first.room) {
      const key = first.place ? needOf(first.place.type) : 'holes'
      // Going for a swim does not feed a hungry guest.
      const hungry = key === 'dine' && g.hunger < 40 && (!found?.place || needOf(found.place.type) !== 'dine')
      if (this.missOut(g, key, found && !hungry ? 'elsewhere' : 'nothing', first.id)) {
        if (found && !hungry) this.think(g, 'info', 'Full. I will try somewhere else')
        else {
          this.think(g, 'bad', hungry ? 'Nowhere to eat!' : 'Everything is full')
          g.mood -= 2
        }
      }
    } else if (!found && !night && hour > 8 && hour < 20 && g.fun < 45 && FALLBACK[g.kind] && outdoors(this.sky()) > 0.7) this.missOut(g, `play/${FALLBACK[g.kind]!}`, 'nothing')
    if (!found) {
      g.plans--
      return this.strollNear(g, null, 'stroll')
    }
    this.setOff(g, found.id)
    if (found.place && courtHalf(found.place.type)) this.findPartner(g, found.place)
  }

  private golfAppeal(g: Guest, h: Hole): number {
    const like = GOLF_LIKING[g.kind]
    if (!like || g.visited.has(h.id) || this.closed.has(h.id)) return 0
    const tee = this.course.objects.get(h.teeId)
    if (!tee) return 0
    return this.weigh(g, tee, (like * 0.45 + (1 - g.fun / 100) * 0.6) * (0.6 + this.playingQuality(h.id) / 130) * outdoors(this.sky()))
  }

  private appeal(g: Guest, o: PlacedObject): number {
    const def = this.termsOf(o)
    const like = def.likes[g.kind] ?? def.likes.base
    if (like < 0.1 || this.closed.has(o.id)) return 0
    const food = def.category === 'food'
    if (g.visited.has(o.id) && !food && this.random() < 0.75) return 0
    // Night-time swimming and jet skiing are off the menu.
    if (def.openAir && !isCourt(o.type) && def.category !== 'food' && o.type !== 'firepit' && (this.economy.hour > 20 || this.economy.hour < 7)) return 0
    if (food && g.hunger > 82) return 0
    let need = 0
    for (const [n, points] of Object.entries(def.gives) as [Need, number][]) if (points > 0) need += (points / 100) * (1 - g[n] / 100) ** 1.4 * 2
    const novelty = g.visited.has(o.id) ? 0.4 : 1
    const shabby = this.economy.conditionOf(o.id) < SHABBY ? 0.65 : 1
    const sky = def.openAir ? outdoors(this.sky()) : indoors(this.sky())
    return this.weigh(g, o, sky * (need * (0.4 + like * 0.6) + like * 0.32 * novelty) * shabby * (0.94 + this.course.levelOf(o) * 0.06))
  }

  /** Nearer is better, with some whim. */
  private weigh(g: Guest, o: PlacedObject, value: number): number {
    const c = this.course.centerOf(o)
    return (value * (0.6 + this.random() * 0.8)) / (1 + Math.hypot(c.x - g.x, c.z - g.z) / 45)
  }

  /** Ask for whatever would have met a need. */
  private noteGaps(g: Guest): void {
    if (this.random() > 0.35) return
    const food = [...this.running()].filter((o) => OBJECT_DEFS[o.type].building?.category === 'food')
    if (g.hunger < 40 && food.every((o) => o.type === 'clubhouse')) {
      this.want('a bar and grill')
      this.missOut(g, 'dine', 'nothing')
      this.think(g, 'bad', 'Hungry')
      g.mood -= 1.5
    } else if (GOLF_LIKING[g.kind] > 1 && !this.course.holes.length) {
      this.want('a golf hole to play')
      this.missOut(g, 'holes', 'nothing')
      g.mood -= 4
    } else if (GOLF_LIKING[g.kind] > 1 && this.course.holes.length < 9 && this.course.holes.every((h) => g.visited.has(h.id))) {
      this.want('more golf holes')
      this.missOut(g, 'holes', 'nothing')
    } else if (g.kind === 'vacationer' && g.fun < 35) {
      this.want('a pool, a beach or a spa')
      this.missOut(g, 'play/resort', 'nothing')
      g.mood -= 1.5
    } else if (g.kind === 'outdoorsman' && ![...this.running()].some((o) => isHunt(o.type))) {
      this.want('a hunting stand or blind')
      this.missOut(g, 'play/hunting', 'nothing')
      g.mood -= 2
    }
  }

  private setOff(g: Guest, id: number): void {
    // The spot is held from the moment a guest sets off, so nobody walks to a full place.
    this.statsOf(id).inUse++
    g.targetId = id
    g.activity = 'walk'
  }

  /** Courts are booked in pairs. */
  private findPartner(g: Guest, court: PlacedObject): void {
    if (this.statsOf(court.id).inUse % 2 === 0) return
    const friend = this.partnerFor(g, court)
    if (friend) this.setOff(friend, court.id)
  }

  /** The nearest guest who is free for a game. */
  private partnerFor(g: Guest, court: PlacedObject): Guest | undefined {
    const c = this.course.centerOf(court)
    const far = (o: Guest) => Math.hypot(o.x - c.x, o.z - c.z)
    let best: Guest | undefined
    for (const o of this.guests) {
      if (o === g || o.targetId >= 0 || o.energy <= 25 || !['idle', 'stroll', 'pause'].includes(o.activity)) continue
      if ((o.kind === 'member' || o.kind === 'vacationer' || o.kind === 'athlete') && !o.visited.has(court.id) && (!best || far(o) < far(best))) best = o
    }
    return best
  }

  /** Whether a guest would have someone to play: a coach, a player short of a partner, or a free guest. */
  private hasGame(g: Guest, court: PlacedObject): boolean {
    return this.hasPro(court.id) || this.statsOf(court.id).inUse % 2 === 1 || (this.statsOf(court.id).inUse + 2 <= this.termsOf(court).capacity && this.partnerFor(g, court) !== undefined)
  }

  /** Nobody else is at the court or on the way to make up a pair. */
  private stoodUp(g: Guest): boolean {
    return !this.hasPro(g.targetId) && !this.guests.some((o) => o !== g && o.targetId === g.targetId && (o.activity === 'walk' || o.activity === 'wait'))
  }

  // ---- Visiting ----

  private walkToPlace(g: Guest, dt: number): void {
    const hole = this.course.holes.find((h) => h.id === g.targetId)
    const place = this.course.objects.get(hole ? hole.teeId : g.targetId)
    if (!place || this.closed.has(g.targetId)) return this.free(g)
    const progress = this.walk(g, this.course.rectOf(place), dt)
    if (progress === 'walking') return
    g.plans--
    g.visited.add(g.targetId)
    if (progress === 'stuck') {
      this.want(`a way to reach ${hole ? 'the golf holes' : `the ${OBJECT_DEFS[place.type].name}`}`)
      this.think(g, 'bad', 'I cannot get there')
      g.mood -= 5
      return this.free(g)
    }
    if (hole) return this.teeOff(g, hole, place)
    if (courtHalf(place.type)) return this.joinCourt(g, place)

    const def = this.termsOf(place)
    g.guided = false
    if (isHunt(place.type)) g.guided = this.callGuide(g)
    if (this.soldOut(g, place) || !this.pay(g, place.id, def.category, this.feeOf(place) * (g.guided ? GUIDED_FEE : 1))) return this.free(g)
    this.provide(g, place)
    this.wearOut(place.id, (isHunt(place.type) || place.type === 'clays' ? VISIT_WEAR.hunting : VISIT_WEAR.other) * (1 - this.careFor(place.type)))
    g.activity = 'use'
    g.timer = def.stay * (0.8 + this.random() * 0.4)
    if (isRide(place.type)) return this.startRide(g, place)
    this.settle(g, place)
  }

  /** Without stock there is no sale. */
  private soldOut(g: Guest, place: PlacedObject): boolean {
    const { missing } = this.serve(place.type, false)
    if (!missing) return false
    g.mood -= 5
    this.think(g, 'bad', missing === 'food' || missing === 'wine' ? 'Nothing left to serve!' : 'Out of stock!')
    this.want(`${GOODS[missing].name.toLowerCase()} in stock`)
    return true
  }

  /** Serve a paying guest from the stores. */
  private provide(g: Guest, place: PlacedObject): void {
    const { quality } = this.serve(place.type)
    g.mood += quality < 1 ? GRADES[0].mood * (1 - quality) : GRADES[2].mood * (quality - 1)
    if (quality > 1.5 && OBJECT_DEFS[place.type].building!.category === 'food' && this.random() < 0.25) this.think(g, 'good', 'Superb ingredients!')
  }

  /** Take a seat, a lounger or a shooting position, or go indoors. */
  private settle(g: Guest, place: PlacedObject): void {
    if (place.type === 'treestand' || place.type === 'duckblind' || place.type === 'clays') {
      const p = toWorld(place, place.type === 'clays' ? (this.random() - 0.5) * 1.2 : 0, place.type === 'clays' ? 0.7 : 0)
      Object.assign(g, { shownX: p.x, shownZ: p.z, heading: (place.turn * Math.PI) / 2 - Math.PI / 2, pose: 'aim', prop: 'gun' })
      return
    }
    const spots = spotsOf(place.type)
    const seats = SEATS[place.type]
    const taken = new Set(this.guests.filter((o) => o !== g && o.targetId === place.id && o.activity === 'use').map((o) => o.seat))
    g.seat = (spots ?? seats?.at)?.findIndex((_, i) => !taken.has(i)) ?? -1
    if (spots) {
      const spot = spots[g.seat]
      // Anyone past the last seat outside goes in.
      if (!spot) {
        g.visible = false
        return
      }
      const p = toWorld(place, spot.x, spot.z)
      Object.assign(g, { shownX: p.x, shownZ: p.z, heading: spot.face + (place.turn * Math.PI) / 2, pose: spot.pose, prop: HOLDS[spot.pose] ?? null })
      return
    }
    if (seats && g.seat >= 0) {
      const [x, z, facing] = seats.at[g.seat]
      const p = toWorld(place, x, z)
      Object.assign(g, { shownX: p.x, shownZ: p.z, heading: facing + (place.turn * Math.PI) / 2, pose: seats.pose })
    } else if (OBJECT_DEFS[place.type].building!.openAir) {
      const rect = this.course.rectOf(place)
      g.shownX = rect.x + 0.3 + this.random() * (rect.w - 0.6)
      g.shownZ = rect.z + 0.3 + this.random() * (rect.d - 0.6)
      g.pose = 'stand'
    } else g.visible = false
  }

  private finishVisit(g: Guest): void {
    const place = this.course.objects.get(g.targetId)
    if (place) this.enjoy(g, place)
    this.free(g)
  }

  /** Meet the needs a place meets, and form an opinion of it. */
  private enjoy(g: Guest, place: PlacedObject): void {
    const def = this.termsOf(place)
    for (const [need, points] of Object.entries(def.gives) as [Need, number][]) this.feel(g, need, points)
    g.mood += 2.5 + Math.min(5, def.price / 20)
    const condition = this.economy.conditionOf(place.id)
    if (condition < SHABBY) this.grumble(g, place.type)
    if (isHunt(place.type)) {
      const lucky = this.random() < 0.3 + this.habitat / 160 + this.economy.boost.luck
      g.mood += (lucky ? 7 : -5) + (g.guided ? 6 : 0)
      this.think(g, lucky ? 'good' : 'bad', lucky ? (g.guided ? 'Superb guide!' : 'Great hunt!') : 'Not a thing out there')
      if (!lucky) this.want('better wildlife habitat')
      this.onHunt(place)
      this.economy.state.prestige += g.guided ? 0.15 : 0.05
    } else if (condition >= SHABBY && this.random() < 0.3) {
      this.think(g, 'good', def.category === 'food' ? 'Delicious!' : def.category === 'shop' ? 'Lovely things' : 'So relaxing')
    }
    if (def.category === 'shop') this.economy.state.prestige += 0.02
  }

  private grumble(g: Guest, type: ObjectType | 'hole'): void {
    g.mood -= 5
    const turf = type === 'hole' || OBJECT_DEFS[type].care === 'groundskeeper'
    this.think(g, 'bad', this.gathering ? 'Poor tournament conditions!' : turf ? 'Weeds everywhere!' : 'This place is grubby')
    this.want(turf ? 'better kept grounds' : 'a proper clean')
  }

  private wearOut(id: number, points: number): void {
    this.economy.changeCondition(id, -points * this.wear)
  }

  // ---- Golf ----

  private teeOff(g: Guest, hole: Hole, tee: PlacedObject): void {
    if (!this.pay(g, hole.id, 'golf', this.golfFee(hole.id))) return this.free(g)
    // Without seed and sand, divots stay unrepaired. Rain does some of the work.
    this.wearOut(hole.id, VISIT_WEAR.hole * (this.serve('tee').missing ? 2.5 : 1) * (1 - this.sky().rain * 0.4) * (1 - this.economy.boost.care.golf))
    const c = this.course.centerOf(tee)
    const pin = this.course.objects.get(hole.pinId)
    if (pin) g.heading = Math.atan2(pin.z - tee.z, pin.x - tee.x)
    Object.assign(g, { shownX: c.x, shownZ: c.z, pose: 'swing', prop: 'club', activity: 'tee', timer: 2.6 })
  }

  private walkToPin(g: Guest, dt: number): void {
    const hole = this.course.holes.find((h) => h.id === g.targetId)
    const pin = hole && this.course.objects.get(hole.pinId)
    if (!pin) return this.free(g)
    const progress = this.walk(g, this.course.rectOf(pin), dt)
    if (progress === 'walking') return
    if (progress === 'stuck') return this.finishHole(g)
    g.shownX = pin.x + 0.5 + Math.cos(g.id) * 0.7
    g.shownZ = pin.z + 0.5 + Math.sin(g.id) * 0.7
    g.heading = Math.atan2(pin.z + 0.5 - g.shownZ, pin.x + 0.5 - g.shownX)
    Object.assign(g, { activity: 'putt', pose: 'putt', timer: 2.6 })
  }

  private finishHole(g: Guest): void {
    const quality = this.playingQuality(g.targetId)
    this.feel(g, 'fun', 18 + quality * 0.35)
    g.mood += (quality - 35) / 7
    if (this.economy.conditionOf(g.targetId) < SHABBY) this.grumble(g, 'hole')
    else if (quality > 55 && this.random() < 0.5) this.think(g, 'good', 'Great course!')
    this.free(g)
  }

  // ---- Courts ----

  private joinCourt(g: Guest, court: PlacedObject): void {
    const waiting = this.guests.filter((o) => o.activity === 'wait' && o.targetId === court.id).length
    const half = courtHalf(court.type)!
    const p = toWorld(court, -half[0] * 0.5 + waiting * 0.35, half[1] + 0.28)
    Object.assign(g, { shownX: p.x, shownZ: p.z, heading: (court.turn * Math.PI) / 2 - Math.PI / 2, pose: 'stand', prop: court.type === 'volleyball' ? null : 'racket', activity: 'wait', timer: 22 })
  }

  private giveUpWaiting(g: Guest): void {
    this.think(g, 'info', 'I will find something else to do')
    this.free(g)
  }

  private stepRallies(dt: number): void {
    // Two or more waiting players start or join a game.
    const queues = new Map<number, Guest[]>()
    for (const g of this.guests) {
      if (g.activity !== 'wait') continue
      const queue = queues.get(g.targetId) ?? []
      queue.push(g)
      queues.set(g.targetId, queue)
    }
    for (const [id, queue] of queues) {
      const court = this.course.objects.get(id)
      if (!court) continue
      const coached = this.hasPro(id)
      const rally = this.rallies.get(id)
      if (!rally && queue.length < 2 && !coached) continue
      const joining = rally && rally.players.length % 2 === 0 ? queue.slice(0, queue.length - (queue.length % 2)) : queue.slice(0, coached ? 4 : queue.length - (queue.length % 2))
      const def = this.termsOf(court)
      const club = isCourt(court.type) && this.has('racketclub') ? PAVILION_FEE : 1
      const fee = this.feeOf(court) * club + (coached ? CLINIC_FEE : 0)
      for (const g of joining) {
        if (!this.pay(g, id, def.category, fee)) {
          this.free(g)
          continue
        }
        // Balls and grips. A match goes ahead without them.
        this.serve(court.type)
        const match = this.rallies.get(id) ?? { id, time: 0, players: [] }
        this.rallies.set(id, match)
        match.players.push(g.id)
        g.activity = 'rally'
        this.wearOut(id, (court.type === 'tennisgrass' || court.type === 'centrecourt' ? VISIT_WEAR.grassCourt : court.type === 'tennisclay' ? VISIT_WEAR.clayCourt : VISIT_WEAR.court) * (1 - this.careFor(court.type)))
      }
    }

    for (const rally of this.rallies.values()) {
      const court = this.course.objects.get(rally.id)
      rally.time += dt
      const players = rally.players.map((id) => this.guests.find((g) => g.id === id && g.activity === 'rally' && g.targetId === rally.id))
      if (!court || !players.some(Boolean)) {
        this.rallies.delete(rally.id)
        continue
      }
      this.pose(rally, court, players, dt)
      if (rally.time < OBJECT_DEFS[court.type].building!.stay) continue
      for (const g of players) {
        if (!g) continue
        this.enjoy(g, court)
        if (this.economy.conditionOf(court.id) >= SHABBY) this.think(g, 'good', this.hasPro(court.id) ? 'Brilliant lesson!' : 'Great rally!')
        this.free(g)
      }
      this.rallies.delete(rally.id)
    }
  }

  /** Run each player to where their next shot will land. */
  private pose(rally: Rally, court: PlacedObject, players: (Guest | undefined)[], dt: number): void {
    const half = courtHalf(court.type)!
    const shot = Math.floor(rally.time / SHOT_SECONDS)
    players.forEach((g, i) => {
      if (!g) return
      const end = i % 2
      const next = shot + 1 + ((shot + 1) % 2 === end ? 0 : 1)
      const at = strikeAt(rally.id, next)
      const pair = players.length > 2 ? (i < 2 ? -0.45 : 0.45) : 0
      const mine = !pair || Math.sign(at.across) === Math.sign(pair)
      const along = (end ? 1 : -1) * (mine ? Math.abs(at.along) + 0.08 : 0.5)
      const goal = toWorld(court, along * half[0], (mine ? at.across : pair) * half[1])
      const ease = 1 - Math.exp(-dt * 4)
      const moved = Math.hypot(goal.x - g.shownX, goal.z - g.shownZ)
      g.shownX += (goal.x - g.shownX) * ease
      g.shownZ += (goal.z - g.shownZ) * ease
      g.moving = moved > 0.12
      g.pose = 'racket'
      g.heading = (court.turn * Math.PI) / 2 + (end ? Math.PI : 0)
    })
  }

  // ---- On the water ----

  /** Plan a loop over open shallows from the shack and back again. */
  private startRide(g: Guest, shack: PlacedObject): void {
    const c = this.course.centerOf(shack)
    const wet: Tile[] = []
    for (const t of tilesIn({ x: Math.floor(c.x) - 12, z: Math.floor(c.z) - 12, w: 25, d: 25 })) if (this.rideable(t.x, t.z)) wet.push(t)
    if (!wet.length) return this.free(g)
    const near = (t: Tile) => Math.hypot(t.x + 0.5 - c.x, t.z + 0.5 - c.z)
    const launch = wet.reduce((a, b) => (near(b) < near(a) ? b : a))
    const out = [{ x: launch.x + 0.5, z: launch.z + 0.5 }]
    for (let tries = 0; tries < 60 && out.length < 6; tries++) {
      const t = wet[Math.floor(this.random() * wet.length)]
      const p = { x: t.x + 0.5, z: t.z + 0.5 }
      const from = out[out.length - 1]
      if (Math.hypot(p.x - from.x, p.z - from.z) > 3 && this.clearWater(from, p)) out.push(p)
    }
    g.waypoints = [...out, ...out.slice(0, -1).reverse()]
    Object.assign(g, { activity: 'ride', pose: g.id % 3 ? 'jetski' : 'paddle', shownX: out[0].x, shownZ: out[0].z, timer: 60 })
  }

  private rideable(x: number, z: number): boolean {
    if (!this.terrain.inBounds(x, z) || this.terrain.tileSurface(x, z) === Surface.Pier || this.course.objectAt({ x, z })) return false
    return this.terrain.depthOf(x, z) > 0.1 && this.terrain.tileHeight(x, z) > -1.6
  }

  private clearWater(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2)
    for (let i = 0; i <= steps; i++) if (!this.rideable(Math.floor(a.x + ((b.x - a.x) * i) / steps), Math.floor(a.z + ((b.z - a.z) * i) / steps))) return false
    return true
  }

  private ride(g: Guest, dt: number): void {
    const next = g.waypoints[0]
    if (!next || g.timer <= 0) {
      const shack = this.course.objects.get(g.targetId)
      if (shack) this.enjoy(g, shack)
      this.think(g, 'good', 'What a ride!')
      return this.free(g)
    }
    const dx = next.x - g.shownX
    const dz = next.z - g.shownZ
    const length = Math.hypot(dx, dz)
    const step = (g.pose === 'jetski' ? 4.5 : 1.5) * dt
    if (length <= step) {
      g.waypoints.shift()
      return
    }
    g.shownX += (dx / length) * step
    g.shownZ += (dz / length) * step
    const turn = Math.atan2(dz, dx) - g.heading
    g.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 5)
    g.moving = true
  }

  // ---- Strolling and watching ----

  private strollNear(g: Guest, venue: TileRect | null, why: 'watch' | 'stroll'): void {
    let spot: Tile | null = null
    if (!venue) {
      const { hour } = this.economy
      const early = (hour >= 6 && hour < 11) || (hour >= 17 && hour < 20)
      g.jog = early && g.energy > 45 && !g.prop && this.random() < (g.kind === 'athlete' ? 0.7 : g.kind === 'member' ? 0.35 : 0)
      g.cycles = !g.jog
      const bench = !g.jog && this.random() < 0.4 ? this.freeBench(g) : null
      if (bench) [spot, g.benchId] = [{ x: bench.x, z: bench.z }, bench.id]
    }
    const reach = g.jog ? 45 : 16
    for (let i = 0; i < 24 && !spot; i++) {
      let t: Tile
      if (venue) {
        const angle = this.random() * Math.PI * 2
        const gap = 1.6 + this.random() * 1.6
        t = { x: Math.floor(venue.x + venue.w / 2 + Math.cos(angle) * (venue.w / 2 + gap)), z: Math.floor(venue.z + venue.d / 2 + Math.sin(angle) * (venue.d / 2 + gap)) }
      } else {
        if (!this.strolls.length) break
        t = this.strolls[Math.floor(this.random() * this.strolls.length)]
        if (Math.hypot(t.x - g.x, t.z - g.z) > reach || (g.jog && Math.hypot(t.x - g.x, t.z - g.z) < 10)) continue
      }
      if (this.finder.isOpen(t.x, t.z)) spot = t
    }
    if (!spot) {
      g.plans--
      g.timer = 2
      return
    }
    g.waypoints = venue ? [spot, { x: venue.x + venue.w / 2, z: venue.z + venue.d / 2 }] : [spot]
    g.activity = 'stroll'
    if (why === 'watch') g.plans -= 0.5
  }

  private stroll(g: Guest, dt: number): void {
    const [spot, focus] = g.waypoints
    const progress = this.walk(g, { x: spot.x, z: spot.z, w: 1, d: 1 }, dt)
    if (progress === 'walking') return this.meet(g, dt)
    if (progress === 'stuck') return this.free(g)
    const bench = this.course.objects.get(g.benchId ?? -1)
    if (bench) {
      const seat = toWorld(bench, 0, 0.02)
      Object.assign(g, { shownX: seat.x, shownZ: seat.z, heading: Math.PI / 2 + (bench.turn * Math.PI) / 2, pose: 'sit', activity: 'pause', timer: 9 + this.random() * 8, moving: false })
      this.feel(g, 'energy', 14)
      this.feel(g, 'fun', 9)
      g.mood += 1.5
      if (this.random() < 0.25) this.think(g, 'good', 'Nice place to sit')
      return
    }
    this.feel(g, 'fun', focus ? 22 : g.jog ? 16 : 9)
    g.mood += focus ? 2 : 0.8
    g.activity = 'pause'
    g.pose = focus ? 'cheer' : 'stand'
    g.timer = focus ? 9 + this.random() * 8 : 2.5
    if (focus) {
      g.heading = Math.atan2(focus.z - g.z, focus.x - g.x)
      if (this.random() < 0.3) this.think(g, 'good', 'What a match!')
    } else if (this.random() < 0.2) this.think(g, 'good', 'Beautiful spot')
  }

  /** Two people out for a walk stop for a chat. */
  private meet(g: Guest, dt: number): void {
    if (g.jog || g.riding || this.random() > dt * 0.5) return
    const other = this.guests.find((o) => o !== g && o.activity === 'stroll' && !o.jog && !o.riding && !o.aboard && Math.hypot(o.x - g.x, o.z - g.z) < 1.4)
    if (!other || this.onRoad(g) || this.onRoad(other)) return
    const timer = 4 + this.random() * 5
    for (const [a, b] of [[g, other], [other, g]]) {
      Object.assign(a, { activity: 'pause', pose: 'stand', moving: false, timer, heading: Math.atan2(b.z - a.z, b.x - a.x) })
      this.feel(a, 'fun', 10)
      a.mood += 1.5
    }
    this.think(g, 'good', ['Lovely to see you', 'Dinner later?', 'Have you tried the spa?', 'What a morning'][Math.floor(this.random() * 4)])
  }

  private onRoad(g: Guest): boolean {
    const s = this.terrain.tileSurface(Math.min(GRID - 1, Math.floor(g.x)), Math.min(GRID - 1, Math.floor(g.z)))
    return s === Surface.Road || s === Surface.BikeLane || s === Surface.CartPath
  }

  private freeBench(g: Guest): PlacedObject | null {
    const near = this.course.built.filter((o) => o.type === 'bench' && Math.hypot(o.x - g.x, o.z - g.z) < 18 && !this.guests.some((other) => other.benchId === o.id))
    return near.length ? near[Math.floor(this.random() * near.length)] : null
  }

  // ---- Rooms and leaving ----

  private turnIn(g: Guest): void {
    g.activity = 'sleep'
    g.timer = Infinity
  }

  private goToRoom(g: Guest, dt: number): void {
    const room = this.course.objects.get(g.roomId)
    if (!room) {
      g.roomId = -1
      return this.free(g)
    }
    if (g.visible) {
      const progress = this.walk(g, this.course.rectOf(room), dt)
      if (progress === 'walking') return
      if (progress === 'stuck') {
        this.want(`a way to reach the ${OBJECT_DEFS[room.type].name}`)
        g.mood -= 8
        return this.goHome(g)
      }
      g.prop = null
      g.visible = false
      g.timer = g.activity === 'checkin' ? 2 : Infinity
    }
    if (g.activity === 'checkin') {
      if (g.timer <= 0) this.free(g)
      return
    }
    this.feel(g, 'energy', 4 * dt)
    this.feel(g, 'hunger', 0.4 * dt)
    const { hour } = this.economy
    if (g.energy >= 100 && hour >= 6 && hour < 22) {
      g.mood += 4
      this.free(g)
    }
  }

  private goHome(g: Guest): void {
    this.free(g)
    g.activity = 'leave'
    if (g.roomId >= 0) g.prop = 'suitcase'
  }

  private leave(g: Guest, dt: number): void {
    const slip = this.course.objects.get(g.slipId)
    const stand = slip ? undefined : this.course.objects.get(g.valetId ?? -1)
    if (stand && !this.collect(g, this.course.rectOf(stand), dt)) return
    const exit = slip ?? stand ?? this.course.objects.get(g.lotId ?? -1) ?? this.entrance()
    if (exit && !stand && this.walk(g, doorOf(exit, this.course), dt) === 'walking') return
    const room = this.stats.get(g.roomId)
    if (room) {
      room.inUse = Math.max(0, room.inUse - 1)
      this.wearOut(g.roomId, VISIT_WEAR.checkout)
    }
    this.economy.review(g.mood)
    g.activity = 'gone'
  }

  /** Go to the valet stand, wait for the car and get in. True once they are away. */
  private collect(g: Guest, rect: TileRect, dt: number): boolean {
    if (g.waited === undefined) {
      const near = g.x > rect.x - 1 && g.z > rect.z - 1 && g.x < rect.x + rect.w + 1 && g.z < rect.z + rect.d + 1
      if (!near) {
        const progress = this.walk(g, rect, dt)
        if (progress === 'walking') return false
        if (progress === 'stuck') return true
      }
      g.waited = 0
    }
    g.waited += dt
    if (typeof g.car === 'object') {
      const [dx, dz] = [g.car.x - g.x, g.car.z - g.z]
      const far = Math.hypot(dx, dz)
      const step = WALK_SPEED.path * dt
      if (far < 0.4 + step) {
        g.mood = Math.min(100, g.mood + 2)
        return true
      }
      g.x = g.shownX = g.x + (dx / far) * step
      g.z = g.shownZ = g.z + (dz / far) * step
      g.heading = Math.atan2(dz, dx)
      g.pose = 'walk'
      g.moving = true
      return false
    }
    g.pose = 'stand'
    g.moving = g.riding = false
    // Without a car on the way, the others in their party are staying on.
    return g.waited > (g.car ? VALET_PATIENCE : 2)
  }

  /** Let go of a held place and stand ready to choose again. */
  private free(g: Guest): void {
    const s = this.stats.get(g.targetId)
    if (s) s.inUse = Math.max(0, s.inUse - 1)
    Object.assign(g, { targetId: -1, visible: true, shownX: g.x, shownZ: g.z, activity: 'idle', pose: 'stand', prop: null, seat: -1, guided: false, jog: false, cycles: true, benchId: undefined, timer: 0.4 + this.random() })
  }
}

/** Where people go in. An airport is long, and only its terminal has doors. */
function doorOf(o: PlacedObject, course: CourseManager): TileRect {
  if (o.type !== 'airport') return course.rectOf(o)
  const [a, b] = [toWorld(o, -1.5, 4.5), toWorld(o, 1.5, 4.5)]
  const [x, z] = [Math.floor(Math.min(a.x, b.x)), Math.floor(Math.min(a.z, b.z))]
  return { x, z, w: Math.floor(Math.max(a.x, b.x)) - x + 1, d: Math.floor(Math.max(a.z, b.z)) - z + 1 }
}

import { SHUTTLE_COST } from './GameBalanceConfig'
import { CourseManager, sizeOf, tilesIn } from './CourseManager'
import { DEFAULT_LAND, TERRAINS } from './Landforms'
import type { Land } from './Landforms'
import { sketch } from './mapSketch'
import { MAX_FILES, ResortFiles, adoptOldSaves, browserStore } from './ResortFiles'
import type { FileFacts, FileInfo } from './ResortFiles'
import { EconomyManager, GOALS, demolitionRefund, incomeOf, newEconomy, profitOf, surfaceCost, upkeepPerDay, waysUpkeep } from './EconomyManager'
import type { DayRecord, EconomyState, GoalFacts, Tier } from './EconomyManager'
import { calendar, creditLimit, duesPerDay, enterpriseValue, marketingPerDay, memberTarget, perksOf } from './Club'
import type { Budget, ClubState } from './Club'
import { AgentManager } from './AgentManager'
import { catalogEntry } from './catalog'
import type { Dept, Part } from './catalog'
import type { Shortage } from './Demand'
import { LEVEL_NAMES, isHunt, paidFor, termsAt, topLevel, upgradeCost, upkeepAt } from './levels'
import { effectText } from './Services'
import { layArrivals } from './Arrivals'
import { PORTS, Transport, isPort } from './Transport'
import { StaffManager } from './StaffManager'
import { EventManager, placeName } from './EventManager'
import type { ClubEvent, EventKind, FinalResult } from './EventManager'
import type { Audience, EventTier, Good } from './GameBalanceConfig'
import { DREDGE_COST, EARTH_COST, EVENT_TIERS, GOODS, MAKES, MAX_PRICE, MEDAL_SHARE, MIN_PRICE, PARTIES, PRIZES, PAVILION_FEE, PRIZE_PER_STAR, RANKS, REGATTA_MAX_TILES, REGATTA_PER_TILE, REGATTA_PRESTIGE, SLIP_TERMS, USES, WORK_UPKEEP } from './GameBalanceConfig'
import { BOATS, MarinaManager, connectedPiers, fitTurn, tDockTiles } from './MarinaManager'
import type { SlipStatus } from './MarinaManager'
import { SailingSimulator, Wind, bestBoom, pointOfSail, raceLength } from './SailingSimulator'
import type { Medal, Sea } from './SailingSimulator'
import { GolfRound } from './GolfRound'
import type { RoundPhase } from './GolfRound'
import { TerrainManager } from './TerrainManager'
import { CLUB_ORDER, GRID, OBJECT_DEFS, ROLES, Surface, isCourt, isLodging, isPaved, isSlip, isTree } from './types'
import { Traffic } from './Traffic'
import { layPaths, proposePaths, stopAt, wantsPath } from './PathPlanner'
import type { PathProposal, Paving, RouteStyle, Stop } from './PathPlanner'
import { canScatter, scatterOver } from './Scatter'
import type { Density, Mix } from './Scatter'
import type { BrushSize, Category, ClubId, Hole, ObjectType, PlacedObject, Result, Role, Tile, TileRect, Tool, Turn } from './types'
import { WorldRenderer } from './WorldRenderer'
import { MatchGame, SkiGame, awardTrophy, skiLaunch } from './MiniGames'
import type { MiniEvent, MiniGame, MiniView, MiniWorld } from './MiniGames'
import { HuntGame, isHuntPlace } from './HuntGame'
import { CLAYS } from './HuntingSimulator'
import { SoundManager } from './SoundManager'
import type { SoundName } from './SoundManager'
import { Operations, hoursToBuild, rankOf, starsFor } from './Operations'
import type { News } from './Operations'
import { GOOD_LIST, expectedUse, marketPrice, outputOf, storageOf } from './Supplies'
import type { Cover, Grade } from './Supplies'
import { SKY_NAMES, forecast } from './Weather'
import type { Sky } from './Weather'
import { PreserveManager } from './PreserveManager'
import { trophyDef } from './Trophies'
import type { TrophyShape } from './Trophies'
import { History, captureWorld, parseWorld, restoreWorld, serializeWorld } from './WorldState'
import type { ParsedWorld, World, WorldState } from './WorldState'

export interface PlayView {
  /** Seen from the air. */
  overhead: boolean
  holeId: number
  number: number
  par: number
  strokes: number
  yardsToPin: number
  lie: string
  club: ClubId
  phase: RoundPhase
  message: string
  pinPower: number | null
}

export interface HoleView extends Hole {
  quality: number
  tip: string
  condition: number
  fee: number
}

export interface EstateView {
  cash: number
  loan: number
  day: number
  /** Share of the current day that has passed. */
  dayPart: number
  /** Time of day in hours. */
  hour: number
  /** Club Prestige, 1 to 5. */
  stars: number
  staff: { role: Role; count: number; block: string | null }[]
  /** The most staff in one team. */
  team: number
  /** The most guests at once. */
  crowd: number
  wages: number
  rating: number
  reviews: number
  prestige: number
  guests: number
  rooms: { total: number; taken: number }
  arrivals: number
  boats: number
  slips: number
  upkeep: { buildings: number; grounds: number; shuttles: number }
  shuttles: number
  shuttlesOn: boolean
  memberships: number
  prices: Record<Category, number>
  today: DayRecord
  yesterday: DayRecord | null
  wants: string[]
  /** What to build next, the most pressing first. */
  needs: Shortage[]
  goals: { id: string; text: string; reward: number }[]
  goalsDone: number
  weekday: string
  season: { name: string; daysLeft: number }
  club: ClubState & { target: number; income: number; marketing: number }
  /** Buildings and earning power, before debt. */
  value: number
  credit: number
  report: VenueReport[]
  weather: { sky: Sky; name: string }
  forecast: { weekday: string; sky: Sky; name: string }[]
  supplies: SupplyView[]
  storage: number
  /** The morning truck has yet to come today. */
  truckDue: boolean
  party: { name: string; day: number; fee: number; accepted: boolean; goods: { name: string; have: number; need: number }[] } | null
  news: { day: number; time: string; text: string; tone: News['tone'] }[]
  rank: { name: string; next: { name: string; stars: number } | null }
  bestStars: number
  /** The sides each department has open, out of five. */
  depts: Record<Dept, Part[]>
  /** Up to 60 finished days, oldest first. */
  history: { profit: number; income: number; arrivals: number; supplies: number }[]
}

export interface SupplyView {
  good: Good
  name: string
  unit: string
  stock: number
  cover: Cover
  grade: Grade
  quality: number
  /** Price of a standard unit today, and how that compares with usual. */
  price: number
  swing: number
  use: number
  made: number
  sell: boolean
  short: boolean
  /** Nothing on the estate uses or makes it yet. */
  idle: boolean
}

/** One place's trading for the last full day. */
export interface VenueReport {
  id: number
  name: string
  income: number
  cost: number
  visits: number
  /** Days of this profit to earn back the price of building it, or null. */
  payback: number | null
}

export interface TrophyView {
  id: string
  name: string
  /** The engraving, or how it was won. */
  note: string
  shape: TrophyShape
  color: string
  /** Its place in the Trophy Room, or null in the cupboard. */
  place: number | null
}

/** Shown for a moment after a hole under par. */
export interface ScoreCard {
  title: string
  detail: string
}

export interface SelectedView {
  id: number
  name: string
  facts: [string, string][]
  refund: number
  /** Null for things that never wear out. */
  condition: number | null
  /** Null for things that charge nothing. */
  tier: Tier | null
  /** Takings less running costs for the last full day. */
  profit: number | null
  hole: { id: number; number: number } | null
  /** The Grand Clubhouse holds the Trophy Room and the tournament desk. */
  clubhouse: boolean
  /** What the player can do here. */
  play: { label: string; block: string | null } | null
  slip: { status: SlipStatus; boat: string; cost: number; note: string | null } | null
  /** Set while it is being built. */
  site: { progress: number; hours: number; rush: number; upgrading: boolean } | null
  /** For buildings with levels. */
  upgrade: { level: number; top: number; name: string; next: { name: string; cost: number; gains: string[]; block: string | null } | null } | null
  /** Why it is not working as it should, or null. */
  trouble: string | null
}

export interface SailView {
  boat: string
  aground: boolean
  /** Knots. */
  speed: number
  wind: number
  /** Percent. */
  efficiency: number
  point: string
  advice: string
  autoTrim: boolean
  message: string
  race: { gate: number; gates: number; time: number | null; finished: boolean; medal: Medal; prize: number; best: number | null; par: { gold: number; silver: number; bronze: number } } | null
}

/** A building set out on the ground, waiting for the player to confirm it. */
export interface PlanView {
  title: string
  note: string
  hint: string
  /** Everything it takes, with the path if one is added. */
  cost: number
  cash: number
  turns: boolean
  /** A path from the front door to the rest of the estate, where one is needed. */
  link: { on: boolean; cost: number } | null
  /** What the auto-connect tool would pave with, or null for other tools. */
  paving: Paving | null
  style: RouteStyle
  /** Only one place is being connected. */
  single: boolean
  /** Why it cannot be built here, or null. */
  block: string | null
}

export type Speed = 0 | 1 | 2 | 3

/** Immutable picture of the game for React. */
export interface GameView {
  tool: Tool | null
  /** The build tab last asked for from another panel. A new object each time. */
  toolTab: { dept: Dept; part: Part | null } | null
  brush: BrushSize
  /** How thickly plants and decor go down, or null for one at a time. */
  density: Density | null
  turn: Turn
  speed: Speed
  chart: boolean
  plan: PlanView | null
  estate: EstateView
  selected: SelectedView | null
  sail: SailView | null
  mini: MiniView | null
  trophies: TrophyView[]
  /** How the player did in a tournament final. */
  verdict: string
  card: ScoreCard | null
  shelf: (string | null)[]
  holes: HoleView[]
  hasTee: boolean
  hasPin: boolean
  notice: { id: number; text: string } | null
  /** Name of the open resort. */
  resort: string
  resortId: string | null
  /** There are no resorts yet, so the player should choose some land. */
  welcome: boolean
  canUndo: boolean
  canRedo: boolean
  play: PlayView | null
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const SCULPT_REPEAT_MS = 90
const AUTOSAVE_DELAY_MS = 600
/** A second finger this soon after the first means a pinch, not an edit. */
const PINCH_GRACE_MS = 300
const BRUSHES: BrushSize[] = [1, 3, 5, 9]
const TDOCK_SIZE = 8
const MAX_STEP_SECONDS = 0.1
const VIEW_MS = 250
const SAIL_VIEW_MS = 100
const AUTOSAVE_EVERY_MS = 10_000
const LOANER = -1
/** Dots along each side of the small map kept with a resort. */
export const SKETCH_SIZE = 40
/** Fingers rather than a mouse. */
const COARSE = window.matchMedia('(pointer: coarse)').matches
const DIRECTIONS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's']

interface Point {
  x: number
  y: number
}

/** Connects input, simulation and renderer, and publishes view state to the UI. */
export class GameEngine {
  private readonly touches = new Map<number, Point>()
  private touchMode: 'none' | 'tool' | 'place' | 'pan' | 'aim' | 'pinch' | 'spent' = 'none'
  private aimBeforeTouch = 0
  private touchStartedAt = 0
  readonly terrain: TerrainManager
  readonly course: CourseManager
  readonly economy = new EconomyManager()
  readonly marina: MarinaManager
  readonly agents: AgentManager
  readonly traffic: Traffic
  readonly transport: Transport
  readonly staff: StaffManager
  readonly events: EventManager
  readonly preserve: PreserveManager
  readonly operations: Operations
  /** Set while a full-screen room hides the map, so it is not drawn for nothing. */
  private covered = false
  readonly sound = new SoundManager()
  /** The booked event the current game decides. */
  private finalId: number | null = null
  private dressed = ''
  private perks = 0
  private value = 0
  private around = { coast: 0, woods: 0, near: 0 }
  private heardAt = 0
  private verdict = ''
  private card: ScoreCard | null = null
  readonly wind = new Wind()
  /** The boat being sailed, if any. */
  sail: { boat: SailingSimulator; slipId: number; message: string; messageUntil: number; prize: number } | null = null
  private autoTrim = COARSE
  private speed: Speed = 1
  private chart = false
  private turn: Turn = 0
  private selectedId: number | null = null
  private upkeep = { key: '', buildings: 0, grounds: 0 }
  private publishedAt = 0
  private savedAt = 0
  private tapFrom: Point | null = null
  readonly renderer: WorldRenderer
  round: GolfRound | null = null
  /** A close-up mini-game: tennis, padel or the jet ski. */
  mini: MiniGame | null = null
  /** The mouse has moved since a direction key was last used, so it does the aiming. */
  private mouseAims = false
  private tool: Tool | null = null
  private brush: BrushSize = 3
  private toolTab: GameView['toolTab'] = null
  private density: Density | null = null
  /** Offer a path with each new building. */
  private linking = true
  private paving: Paving = Surface.Path
  private style: RouteStyle = 'scenic'
  private proposed: { key: string; paths: PathProposal } | null = null
  private notice: GameView['notice'] = null
  private noticeTimer = 0
  private view!: GameView
  private readonly listeners = new Set<() => void>()
  private readonly abort = new AbortController()

  private pointer: { x: number; y: number } | null = null
  private hover: Tile | null = null
  /** Where the next building is set out. Nothing is paid until the player confirms. */
  private plan: Tile | null = null
  /** The mouse button is down, so the plan follows the pointer. */
  private planning = false
  private stroke: { target: number; tile: Tile; lastApplied: number; before: WorldState } | null = null
  private history = new History()
  private readonly store = browserStore()
  readonly files = new ResortFiles(this.store)
  /** The open resort file. Null until the first save. */
  private fileId: string | null = null
  private fileName = ''
  private welcome = false
  private saveTimer: number | null = null
  private saveFailed = false
  private panFrom: { x: number; y: number } | null = null
  /** Keys and on-screen buttons held down. */
  private readonly turning = new Set<string>()
  private frame = 0
  private lastTime = 0

  constructor(container: HTMLElement) {
    this.terrain = new TerrainManager()
    this.course = new CourseManager(this.terrain)
    this.marina = new MarinaManager(this.terrain, this.course, this.economy)
    this.agents = new AgentManager(this.terrain, this.course, this.economy)
    this.traffic = new Traffic(this.terrain, this.course, this.economy, this.agents)
    this.transport = new Transport(this.terrain, this.course, this.economy, this.agents, this.marina)
    this.transport.onCall = (c) => {
      if (this.building) this.sound.play(c.type === 'ferryport' ? 'horn' : 'plane', this.loudness(...this.portAt(c.id)) * 0.7)
    }
    this.staff = new StaffManager(this.course, this.economy, this.agents, this.marina)
    this.events = new EventManager(this.course, this.economy, this.agents, this.staff)
    this.preserve = new PreserveManager(this.terrain, this.course, this.economy)
    this.operations = new Operations(this.course, this.economy, this.agents, this.marina)
    this.operations.onNews = (news, loud) => {
      if (loud) this.say(news.text)
      if (loud && this.building) this.sound.play(news.tone === 'good' ? 'happy' : news.tone === 'bad' ? 'buzz' : 'coin', 0.6)
      this.scheduleSave()
    }
    this.operations.onOpen = (o) => {
      const c = this.course.centerOf(o)
      this.renderer.celebrate(c.x, c.z)
    }
    this.agents.onHunt = (place) => this.preserve.alarm(place.x, place.z, 8)
    this.staff.onMow = (x, z) => this.renderer.particles.burst(x, Math.max(0, this.terrain.groundAt(x, z)) + 0.08, z, '#7fae4a', 3, 0.7)
    this.agents.onThought = (tone, g) => {
      if (tone === 'info' || !this.building) return
      this.sound.play(tone === 'good' ? 'happy' : 'buzz', this.loudness(g.shownX, g.shownZ) * 0.7)
    }
    this.events.onNews = (kind, event) => {
      if (kind === 'open') this.sound.play('fanfare')
      if (kind === 'close') this.sound.play('applause')
      this.say(kind === 'open' ? `${event.name} is under way` : kind === 'close' ? `${event.name} is over` : `${event.name} was called off, with half the fee back`)
      this.scheduleSave()
    }
    this.marina.onBerth = (slip, party) => this.agents.disembark(slip, party)
    const resumed = this.resume()
    if (!resumed.ok) {
      this.plantTrees(DEFAULT_LAND.seed)
      this.economy.state.given = layArrivals(this.terrain, this.course, this.marina)
      this.welcome = true
    }
    this.renderer = new WorldRenderer(container, this.terrain, this.course, this.marina)
    this.showResort(true)
    this.renderer.clouds.onStrike = (delay) => {
      window.setTimeout(() => this.sound.play('thunder', 1 - delay / 6), delay * 1000)
    }
    this.agents.onSale = ({ x, z, amount }) => {
      this.renderer.floatMoney(x, z, amount)
      if (this.building) this.sound.play('coin', this.loudness(x, z) * 0.6)
    }
    this.marina.onSale = ({ x, z, amount }, slipId) => {
      const stats = this.agents.statsOf(slipId)
      stats.visits++
      stats.income += amount
      this.renderer.floatMoney(x, z, amount)
    }
    this.publish()
    if (!resumed.ok && resumed.reason) this.say(resumed.reason)
    this.listen()
    this.frame = requestAnimationFrame(this.tick)
  }

  private get building(): boolean {
    return !this.playing
  }

  private portAt(id: number): [number, number] {
    const o = this.course.objects.get(id)
    const c = o ? this.course.centerOf(o) : { x: 0, z: 0 }
    return [c.x, c.z]
  }

  /** Whether this building came with the land. */
  private isGiven(id: number): boolean {
    return this.economy.state.given.ids.includes(id)
  }

  /** How well a spot is heard from where the camera is. */
  private loudness(x: number, z: number): number {
    const { x: fx, z: fz, zoom } = this.renderer.listener
    return Math.max(0, 1 - Math.hypot(x - fx, z - fz) / (zoom * 1.6)) * Math.min(1, 14 / zoom)
  }

  // ---- Tournaments ----

  bookEvent(kind: EventKind, tier: EventTier, name: string, daysAhead: number): boolean {
    const result = this.events.book(kind, tier, name, daysAhead)
    if (result.ok) {
      this.sound.play('coin')
      this.say(`Booked for day ${this.economy.today + daysAhead + 1}. It opens at 8 in the morning`)
      this.scheduleSave()
    } else this.say(result.reason)
    return result.ok
  }

  cancelEvent(id: number): void {
    this.events.cancel(id)
    this.scheduleSave()
    this.publish()
  }

  simulateEvent(): void {
    const event = this.events.simulate()
    if (event) this.settle(event)
  }

  dismissSummary(): void {
    this.events.dismissSummary()
    this.scheduleSave()
    this.publish()
  }

  /** Play the live event's final yourself. The clock waits while you do. */
  compete(): void {
    const event = this.events.live
    if (!event || event.board) return
    this.endStroke()
    const { kind, name, id } = event
    const { skill } = EVENT_TIERS[event.tier]
    const pick = (...types: string[]) => [...this.course.built].filter((o) => types.includes(o.type)).sort((a, b) => this.economy.conditionOf(b.id) - this.economy.conditionOf(a.id))[0]
    this.verdict = ''
    if (kind === 'golf') {
      const best = [...this.course.holes].sort((a, b) => this.agents.ratingOf(b.id).quality - this.agents.ratingOf(a.id).quality)[0]
      if (best) this.playHole(best.id)
      if (!this.round) return
    } else if (kind === 'regatta') {
      this.goSailing()
      if (!this.sail?.boat.race) return this.say('The regatta needs a course of three buoys or more')
    } else if (kind === 'racket') {
      const court = pick('tennis', 'tennisgrass', 'tennisclay', 'padel')
      if (!court || !isCourt(court.type)) return
      this.begin(new MatchGame(this.miniWorld, { ...court, type: court.type }, 0.35 + skill * 0.5, name))
    } else if (kind === 'watersports') {
      const shack = pick('watershack')
      const start = shack && skiLaunch(this.world, shack)
      if (!start) return this.say('There is no open water near the Water Sports Shack')
      this.begin(new SkiGame(this.miniWorld, shack, start, name))
    } else {
      const clays = pick('clays')
      if (!clays || !isHuntPlace(clays.type)) return
      this.begin(new HuntGame(this.miniWorld, this.preserve, this.wind, { ...clays, type: clays.type }, name))
    }
    this.finalId = id
    this.publish()
  }

  /** Rank a finished final against the field. */
  private decide(result: FinalResult | null): void {
    const event = this.events.live
    if (this.finalId === null || !result || !event || event.id !== this.finalId) return
    this.finalId = null
    const noise = Math.random
    const race = event.kind === 'regatta' ? this.sail?.boat.race?.par.gold : this.mini instanceof SkiGame ? this.mini.sim.par.gold : 0
    const seconds = (v: number) => `${v.toFixed(1)}s`
    const over = (v: number) => (v === 0 ? 'Even' : v > 0 ? `+${v}` : String(v))
    const fields: Record<EventKind, [boolean, (v: number) => string, (skill: number) => number]> = {
      golf: [true, over, (s) => Math.round(1.9 - s * 2.4 + (noise() - 0.5) * 1.6)],
      regatta: [true, seconds, (s) => (race ?? 60) * (1.75 - s * 0.62 + noise() * 0.3)],
      watersports: [true, seconds, (s) => (race ?? 30) * (1.8 - s * 0.66 + noise() * 0.35)],
      racket: [false, (v) => `Won ${Math.max(0, Math.round(v))}`, (s) => Math.round(s * 5 + noise() * 1.5)],
      preserve: [false, (v) => `${v} of ${CLAYS}`, (s) => Math.min(CLAYS, Math.max(2, Math.round(3.5 + s * 5 + (noise() - 0.5) * 2)))],
    }
    const [lower, format, spread] = fields[event.kind]
    // Winning the racket final wins the event. Losing it still ranks by how close it was.
    const mine = event.kind === 'racket' ? { value: result.value > 0 ? 99 : result.value + 6, label: result.label } : result
    const done = this.events.finish(mine, lower, format, spread)
    if (done) this.settle(done)
  }

  private settle(event: ClubEvent): void {
    const place = event.board!.findIndex((s) => s.you)
    this.verdict = `${place < 3 ? `You took ${placeName(event.board!)} place` : `You finished ${placeName(event.board!)}`} in ${event.name}${event.prize ? `, for $${event.prize.toLocaleString('en-US')}` : ''}${place === 0 ? '. Your trophy is in the Trophy Room' : ''}`
    this.sound.play(place < 3 ? 'applause' : 'whistle')
    if (this.building) this.say(this.verdict)
    this.scheduleSave()
    this.publish()
  }

  // ---- React store ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getView = (): GameView => this.view

  // ---- Commands ----

  setTool(tool: Tool | null): void {
    this.endStroke()
    this.tool = tool
    this.plan = null
    this.selectedId = null
    this.showChart()
    this.publish()
  }

  /** Open the build tools at the buildings that meet a need. */
  openTools(dept: Dept, part: Part | null): void {
    this.toolTab = { dept, part }
    this.setTool(null)
  }

  setBrush(brush: BrushSize): void {
    this.brush = brush
    this.publish()
  }

  /** Null plants one at a time. Mixes are always scattered. */
  setDensity(density: Density | null): void {
    this.density = density
    this.publish()
  }

  setPaving(paving: Paving): void {
    this.paving = paving
    this.publish()
  }

  setStyle(style: RouteStyle): void {
    this.style = style
    this.publish()
  }

  toggleLink(): void {
    this.linking = !this.linking
    this.publish()
  }

  /** What the tool in hand scatters, or null when it works another way. */
  private get scatters(): { what: Mix | { object: ObjectType }; density: Density } | null {
    const { tool } = this
    if (tool?.kind === 'scatter') return { what: tool.mix, density: this.density ?? 'normal' }
    return tool?.kind === 'place' && this.density && canScatter(tool.object) ? { what: { object: tool.object }, density: this.density } : null
  }

  /** The best paths for the auto-connect tool, or for a building that is set out. Worked out again only when something changes. */
  private proposal(only?: Stop, planned?: TileRect): PathProposal {
    const { terrain, course } = this
    const paving = planned ? Surface.Path : this.paving
    const key = JSON.stringify([course.version, terrain.surfaceVersion, terrain.heightVersion, paving, only, !!planned, this.style])
    if (this.proposed?.key !== key) this.proposed = { key, paths: proposePaths(terrain, course, paving, only, planned, this.style) }
    return this.proposed.paths
  }

  /** What auto-connect works on: one place or spot if the player picked it, or else everything. */
  private get stop(): Stop | undefined {
    if (!this.plan) return undefined
    const o = this.course.objectAt(this.plan)
    return o && OBJECT_DEFS[o.type].protected ? stopAt(this.course, o) : { rect: { ...this.plan, w: 1, d: 1 } }
  }

  setSpeed(speed: Speed): void {
    this.speed = speed
    this.publish()
  }

  toggleChart(): void {
    this.chart = !this.chart
    this.showChart()
    this.publish()
  }

  /** Build what is set out, and pay for it. */
  confirmPlan(): void {
    const { plan } = this
    if (this.tool?.kind === 'connect') return this.buildPaths()
    const site = plan && this.siteAt(plan)
    if (!plan || !site) return
    if (site.block) return this.say(site.block)
    this.endStroke()
    const before = this.capture()
    const { cash } = this.economy.state
    const path = site.link?.on ? site.link.tiles : []
    this.applyTool(plan, true)
    // The ground can still refuse, for example when levelling it would flood a neighbour.
    if (this.economy.state.cash < cash) {
      this.plan = null
      if (path.length) this.economy.build(layPaths(this.terrain, this.course, Surface.Path, path))
    }
    this.recordEdit(before)
    this.publish()
  }

  /** Pave what auto-connect proposes. */
  private buildPaths(): void {
    const view = this.planView()
    if (!view) return
    if (view.block) return this.say(view.block)
    const { tiles, sides, joined } = this.proposal(this.stop)
    this.endStroke()
    const before = this.capture()
    this.economy.build(layPaths(this.terrain, this.course, this.paving, tiles, sides))
    this.sound.play('knock')
    this.recordEdit(before)
    this.setTool(null)
    this.say(!joined ? 'Sidewalks laid' : joined === 1 ? 'Connected' : `${joined} places connected`)
  }

  cancelPlan(): void {
    if (this.tool?.kind === 'connect' && !this.plan) return this.setTool(null)
    this.plan = null
    this.publish()
  }

  /** Buildings and docks are set out first and built once confirmed. Trees, flowers, paint and earthworks go straight down. */
  private get confirms(): boolean {
    return this.tool?.kind === 'tdock' || this.tool?.kind === 'connect' || (this.tool?.kind === 'place' && OBJECT_DEFS[this.tool.object].protected)
  }

  /** What building here would take, and what stands in the way. */
  private siteAt(tile: Tile): { name: string; cost: number; hours: number; turn: Turn; turns: boolean; block: string | null; link: { on: boolean; cost: number; tiles: Tile[] } | null } | null {
    const { tool } = this
    if (tool?.kind === 'tdock') {
      const fits = connectedPiers(tDockTiles(tile, this.turn), this.terrain, this.course).length === TDOCK_SIZE
      const cost = TDOCK_SIZE * surfaceCost(Surface.Pier)
      return { name: 'T-Dock', cost, hours: 0, turn: this.turn, turns: true, link: null, block: fits ? this.shortBy(cost) : 'Piers must connect to the shore or to another pier' }
    }
    if (tool?.kind !== 'place') return null
    const def = OBJECT_DEFS[tool.object]
    const turn = fitTurn(tool.object, tile, this.turn, this.course)
    const fits = this.course.canPlace(tool.object, tile, turn)
    const stars = starsFor(tool.object)
    const block = !fits.ok ? fits.reason : this.economy.state.bestStars < stars ? `The ${def.name} opens at ${stars} stars of Club Prestige. Raise reviews and add amenities` : this.shortBy(def.cost)
    let link = null
    if (fits.ok && tile === this.plan && tool.object !== 'tee' && wantsPath(tool.object)) {
      const rect = this.course.footprint(tool.object, tile, turn)
      const { tiles, cost } = this.proposal({ rect, turn }, rect)
      // A path never stands in the way of a building the player can pay for.
      if (tiles.length && !this.shortBy(def.cost + cost)) link = { on: this.linking, cost, tiles }
    }
    return { name: def.name, cost: def.cost, link, hours: hoursToBuild(tool.object) * (1 - this.economy.boost.works), turn, turns: def.size[0] > 1 || def.size[1] > 1, block }
  }

  private planView(): PlanView | null {
    if (this.round || this.sail || this.mini) this.plan = null
    const { cash } = this.economy.state
    if (this.tool?.kind === 'connect') {
      if (this.round || this.sail || this.mini) return null
      const { tiles, sides, cost, joined, cutOff, cleared, hub } = this.proposal(this.stop)
      const single = this.plan !== null
      const block = !hub ? 'Build a Clubhouse first, so there is somewhere to connect to'
        : !joined && !sides.length ? (cutOff ? 'No path can reach it. Water, cliffs or buildings are in the way' : single ? 'This is already connected' : 'Every place is already connected')
        : this.shortBy(cost)
      const count = tiles.length + sides.length
      const extras = [`${count} ${count === 1 ? 'tile' : 'tiles'}`, cleared && `clears ${cleared} ${cleared === 1 ? 'plant' : 'plants'}`, joined && cutOff && `${cutOff} cannot be reached`].filter(Boolean)
      return {
        title: single ? 'Connect this place?' : joined ? `Connect ${joined} ${joined === 1 ? 'place' : 'places'}?` : sides.length ? (this.paving === 'boulevard' ? 'Add sidewalks and bike lanes to your roads?' : 'Add sidewalks to your roads?') : 'Auto-connect', note: `${extras.join(', ')}. ${money(cash - cost)} left after paying`,
        hint: 'Click one place or spot to connect only that.', cost, cash, turns: false, link: null, paving: this.paving, style: this.style, single, block,
      }
    }
    const site = this.plan && this.siteAt(this.plan)
    if (!site) return null
    const { hours, link } = site
    const cost = site.cost + (link?.on ? link.cost : 0)
    const time = hours <= 0 ? 'Opens at once' : hours < 24 ? `${Math.round(hours)} hours to build` : `${Math.round((hours / 24) * 10) / 10} days to build`
    return {
      title: `Build ${site.name} here?`, note: `${time}. ${money(cash - cost)} left after paying`, hint: 'Click another spot to move it. Nothing is paid until you press Build.',
      cost, cash, turns: site.turns, link: link && { on: link.on, cost: link.cost }, paving: null, style: this.style, single: false, block: site.block,
    }
  }

  /** Turn the next building a quarter clockwise. */
  turnBuilding(): void {
    this.turn = ((this.turn + 1) % 4) as Turn
    this.publish()
  }

  setPrice(category: Category, level: number): void {
    this.economy.setPrice(category, level)
    this.publish()
  }

  /** Set the price at one building, hole or slip. */
  setTier(id: number, tier: Tier): void {
    this.economy.setTier(id, tier)
    this.publish()
  }

  hire(role: Role, count = 1): void {
    const result = this.staff.hire(role, count)
    if (!result.ok) this.say(result.reason)
    this.publish()
  }

  fire(role: Role): void {
    this.staff.fire(role)
    this.publish()
  }

  /** Run the shuttles, or send them away. */
  runShuttles(on: boolean): void {
    this.economy.state.shuttles = on
    this.traffic.sync()
    this.publish()
  }

  borrow(): void {
    if (!this.economy.borrow()) this.say('The bank will not lend any more')
    this.publish()
  }

  repay(): void {
    if (!this.economy.repay()) this.say('There is not enough cash to repay')
    this.publish()
  }

  select(id: number | null): void {
    this.plan = null
    this.selectedId = id
    this.publish()
  }

  /** Move the camera to a place and select it. */
  /** Today's map as text, with the middle of the view as a share of its width and height. */
  overview(): { map: string; kind: Land['kind']; x: number; z: number } {
    const { x, z } = this.renderer.center
    return { map: this.drawMap(this.capture(), 120), kind: this.terrain.land.kind, x: x / GRID, z: z / GRID }
  }

  /** Move the view to a place on the map, given as shares of its width and height. */
  goTo(x: number, z: number): void {
    this.renderer.lookAt(x * GRID, z * GRID, 34)
  }

  showPlace(id: number): void {
    const o = this.course.objects.get(id)
    if (!o) return
    const c = this.course.centerOf(o)
    this.renderer.lookAt(c.x, c.z, 8)
    this.select(id)
  }

  /** Buy a boat to keep in a slip. */
  buyBoat(slipId: number): void {
    const slip = this.course.objects.get(slipId)
    if (!slip || !isSlip(slip.type) || this.marina.owned.has(slipId)) return
    const terms = SLIP_TERMS[slip.type]
    if (this.marina.status(slipId) !== 'vacant' && this.marina.status(slipId) !== 'cut off') return this.say('Wait until the visiting boat has left')
    if (!this.afford(terms.ownCost)) return
    const before = this.capture()
    this.economy.build(terms.ownCost)
    this.marina.owned.add(slipId)
    this.recordEdit(before)
    this.say(`Your ${BOATS[terms.own].name} is in its slip`)
  }

  sellBoat(slipId: number): void {
    const slip = this.course.objects.get(slipId)
    if (!slip) return
    const before = this.capture()
    this.economy.build(-this.marina.sell(slipId, slip.type))
    this.recordEdit(before)
    this.publish()
  }

  demolish(id: number): void {
    const o = this.course.objects.get(id)
    if (!o) return
    const before = this.capture()
    this.clearArea(this.course.rectOf(o))
    this.selectedId = null
    this.recordEdit(before)
    this.publish()
  }

  /** Take out a boat: the one in this slip, or else the player's best, or else a club dinghy. */
  goSailing(slipId?: number): void {
    this.endStroke()
    const mine = this.marina.slips.filter((s) => this.marina.owned.has(s.id)).sort((a, b) => OBJECT_DEFS[b.type].cost - OBJECT_DEFS[a.type].cost)
    const reachable = mine.find((s) => (slipId === undefined || s.id === slipId) && this.marina.routeToSea(s))
    if (slipId !== undefined && slipId !== LOANER && !reachable) return this.say('That slip has no channel deep enough to reach the sea. Dredge one')
    const slip = reachable && isSlip(reachable.type) ? reachable : null
    const start = this.marina.launchPoint(slip)
    if (!start) return this.say('There is no open water to sail on')
    const kind = slip && isSlip(slip.type) ? SLIP_TERMS[slip.type].own : 'dinghy'
    const sea: Sea = {
      depthAt: (x, z) => -this.terrain.heightAt(x, z),
      blockedAt: (x, z) => {
        const tile = { x: Math.floor(x), z: Math.floor(z) }
        if (!this.terrain.inBounds(tile.x, tile.z)) return false
        const o = this.course.objectAt(tile)
        return this.terrain.tileSurface(tile.x, tile.z) === Surface.Pier || (o !== null && o.type !== 'buoy')
      },
    }
    this.leaveMini()
    if (!this.sail) this.renderer.saveView()
    this.round = null
    this.tool = null
    this.selectedId = null
    this.turning.clear()
    const boat = new SailingSimulator(kind, start, sea, this.wind, this.marina.buoys)
    this.sail = { boat, slipId: slip?.id ?? LOANER, message: boat.race ? 'Sail to the Start buoy' : 'Set sail', messageUntil: performance.now() + 3500, prize: 0 }
    this.renderer.setCursor(null)
    this.renderer.lookAt(start.x, start.z, 7.5)
    this.showChart()
    this.publish()
  }

  /** Start the same boat again from its slip. */
  restartSail(): void {
    const id = this.sail?.slipId
    if (id !== undefined) this.goSailing(id)
  }

  /** Play the game that belongs to a building. */
  playAt(id: number): void {
    const place = this.course.objects.get(id)
    if (!place) return
    this.endStroke()
    const block = this.playBlock(place)
    if (block) return this.say(block)
    let game: MiniGame | null = null
    const stage = this.stageOf(place)
    if (isCourt(stage.type)) game = new MatchGame(this.miniWorld, { ...stage, type: stage.type }, 0.32 + this.economy.stars * 0.07, null)
    else if (place.type === 'watershack') game = new SkiGame(this.miniWorld, place, skiLaunch(this.world, place)!, null)
    else if (isHuntPlace(stage.type)) game = new HuntGame(this.miniWorld, this.preserve, this.wind, { ...stage, type: stage.type }, null)
    if (game) this.begin(game)
  }

  /** A larger place that holds a court or a stand is played as that core building, standing in its middle. */
  private stageOf(o: PlacedObject): PlacedObject {
    const type = catalogEntry(o.type)?.plays
    if (!type) return o
    const c = this.course.centerOf(o)
    const [w, d] = sizeOf(type, o.turn)
    return { ...o, type, x: c.x - w / 2, z: c.z - d / 2 }
  }

  /** Why the game at a building cannot start, or null when it can. */
  private playBlock(place: PlacedObject): string | null {
    if (this.economy.unfinished(place.id)) return 'The builders are still at work here'
    if (place.type === 'watershack' && !skiLaunch(this.world, place)) return 'There is no open water near this Shack'
    if (this.stageOf(place).type === 'treestand' && this.preserve.habitat.rating < 8) return 'There is no game here yet. Plant more trees and add a feeder'
    return null
  }

  /** What the game panel shows, under the name of the place it is played at. */
  private miniView(): MiniView | null {
    const view = this.mini?.view()
    const place = this.mini && this.course.objects.get(this.mini.placeId)
    return view ? { ...view, name: place && catalogEntry(place.type) ? OBJECT_DEFS[place.type].name : view.name } : null
  }

  private get miniWorld(): MiniWorld {
    return { terrain: this.terrain, course: this.course, economy: this.economy, burst: (x, y, z, color, count) => this.renderer.particles.burst(x, y, z, color, count) }
  }

  private begin(game: MiniGame): void {
    this.verdict = ''
    this.mini?.leave?.()
    if (this.mini) this.agents.closed.delete(this.mini.placeId)
    else if (!this.round && !this.sail) this.renderer.saveView()
    this.round = this.sail = null
    this.tool = null
    this.selectedId = null
    this.turning.clear()
    this.mouseAims = false
    this.mini = game
    if (game.kind !== 'ski') this.agents.reserve(game.placeId)
    this.renderer.setCursor(null)
    this.showChart()
    this.publish()
  }

  private leaveMini(): void {
    this.finalId = null
    this.verdict = ''
    this.card = null
    this.mini?.leave?.()
    if (this.mini) this.agents.closed.delete(this.mini.placeId)
    this.mini = null
  }

  /** Play the same game again. */
  replay(): void {
    if (this.mini) this.playAt(this.mini.placeId)
  }

  /** Hold and release the swing. */
  pressAction(held: boolean): void {
    if (held) {
      this.turning.add(' ')
      this.mini?.press()
    } else {
      this.turning.delete(' ')
      this.mini?.release()
    }
    this.publish()
  }

  /** Hold any key from an on-screen button. */
  hold(key: string, held: boolean): void {
    if (held) this.turning.add(key)
    else this.turning.delete(key)
  }

  /** The second action of a mini-game: the scope. */
  /** Stop drawing the estate while a full-screen window hides it. */
  cover(on: boolean): void {
    this.covered = on
    this.publish()
  }

  /** Golf from behind the player, or from the air to plan a shot. */
  toggleOverhead(): void {
    this.renderer.golfClose = !this.renderer.golfClose
    this.publish()
  }

  toggleScope(): void {
    this.mini?.toggle?.()
    this.publish()
  }

  /** Put a trophy on show, or away with a null place. */
  showTrophy(id: string, place: number | null): void {
    this.economy.showTrophy(id, place)
    this.scheduleSave()
    this.publish()
  }

  // ---- Resort files ----

  /** Open new land in a file of its own. The open resort is saved first. */
  createResort(name: string, land: Land): boolean {
    if (this.playing) return false
    if (this.files.list().length >= MAX_FILES) {
      this.say(`There is room for ${MAX_FILES} resorts. Delete one first`)
      return false
    }
    this.endStroke()
    if (!this.welcome && !this.saveNow()) return false
    const last = this.fileId
    this.layOut(land)
    try {
      const state = this.capture()
      this.adopt(this.files.create(name, serializeWorld(state), this.factsOf(state)))
    } catch (error) {
      if (last) this.openResort(last)
      this.say(error instanceof DOMException ? 'This browser has no room for another resort. Delete one or export it first' : (error as Error).message)
      return false
    }
    this.enter()
    this.say(`Welcome to ${this.fileName}`)
    return true
  }

  openResort(id: string): boolean {
    if (this.playing || (id === this.fileId && !this.welcome)) return false
    this.endStroke()
    if (this.fileId && this.files.read(this.fileId) !== null && !this.saveNow()) return false
    try {
      this.putWorld(parseWorld(this.files.read(id) ?? ''))
    } catch (error) {
      this.say(error instanceof Error ? error.message : 'That resort could not be opened')
      return false
    }
    this.adopt(id)
    this.enter()
    this.say(`Opened ${this.fileName}`)
    return true
  }

  /** Every resort, with the open one up to date. */
  listResorts(): FileInfo[] {
    this.saveNow()
    return this.files.list()
  }

  renameResort(id: string, name: string): void {
    this.attempt(() => this.files.rename(id, name))
    if (id === this.fileId) this.adopt(id)
    this.publish()
  }

  duplicateResort(id: string): void {
    if (id === this.fileId) this.saveNow()
    const file = this.files.list().find((f) => f.id === id)
    const text = this.files.read(id)
    if (file && text) this.attempt(() => this.files.create(`${file.name.slice(0, 27)} copy`, text, file))
  }

  /** Clear a resort back to untouched land with the opening money. Undo brings it back until another resort is opened. */
  restartResort(id: string): void {
    if (this.playing || (id !== this.fileId && !this.openResort(id))) return
    this.endStroke()
    const before = this.capture()
    this.layOut({ kind: this.terrain.land.kind, seed: this.terrain.land.seed })
    this.recordEdit(before)
    this.saveNow()
    this.showResort()
    this.say(`${this.fileName} starts again. Undo brings the old one back`)
  }

  deleteResort(id: string): void {
    if (this.playing) return
    const open = id === this.fileId
    this.files.remove(id)
    if (!open) return this.publish()
    this.fileId = null
    for (const next of this.files.list()) if (this.openResort(next.id)) return
    // Nothing is left to open, so the player picks new land.
    this.welcome = true
    this.layOut(DEFAULT_LAND)
    this.enter()
    this.publish()
  }

  /** A resort as text, for moving to another device. */
  exportResort(id: string): string {
    if (id === this.fileId) this.saveNow()
    const file = this.files.list().find((f) => f.id === id)
    return JSON.stringify({ ...JSON.parse(this.files.read(id) ?? '{}'), name: file?.name })
  }

  /** Add a resort from an exported file and open it. Other resorts are not touched. */
  importResort(text: string): boolean {
    if (this.playing) return false
    try {
      const { text: tidy, facts } = this.convert(text)
      const { name } = JSON.parse(text) as { name?: unknown }
      const id = this.files.create(typeof name === 'string' ? name : 'Imported Resort', tidy, facts)
      return this.openResort(id)
    } catch (error) {
      this.say(error instanceof DOMException ? 'This browser has no room for another resort. Delete one or export it first' : error instanceof Error ? error.message : 'That file could not be read')
      return false
    }
  }

  private attempt(change: () => void): void {
    try {
      change()
    } catch (error) {
      this.say(error instanceof DOMException ? 'This browser has no room to store that' : (error as Error).message)
    }
  }

  /** Bring any readable save up to date. */
  private readonly convert = (text: string): { text: string; facts: FileFacts } => {
    const parsed = parseWorld(text)
    const state = { ...parsed, economy: parsed.economy ?? newEconomy() }
    return { text: serializeWorld(state), facts: this.factsOf(state) }
  }

  private factsOf(state: Pick<WorldState, 'land' | 'heights' | 'surfaces' | 'objects' | 'economy'> & { holes: unknown[] }): FileFacts {
    const { land, economy } = state
    return { land, day: Math.floor(economy.time) + 1, cash: Math.round(economy.cash), stars: economy === this.economy.state ? this.economy.stars : economy.bestStars, holes: state.holes.length, map: this.drawMap(state, SKETCH_SIZE) }
  }

  private drawMap({ land, heights, surfaces, objects }: Pick<WorldState, 'land' | 'heights' | 'surfaces' | 'objects'>, size: number): string {
    const on = new Map<number, boolean>()
    for (const o of objects) {
      if (!isTree(o.type) && !OBJECT_DEFS[o.type].protected) continue
      const [w, d] = sizeOf(o.type, o.turn)
      for (let z = o.z; z < o.z + d; z++) for (let x = o.x; x < o.x + w; x++) on.set(z * GRID + x, isTree(o.type))
    }
    return sketch(size, TERRAINS[land.kind].snow, (x, z) => {
      // One dot covers several tiles, so look for buildings and paths over all of them.
      const half = Math.floor(GRID / size / 2)
      let built = false
      for (let b = Math.max(0, z - half); b <= Math.min(GRID - 1, z + half) && !built; b++) {
        for (let a = Math.max(0, x - half); a <= Math.min(GRID - 1, x + half) && !built; a++) built = on.get(b * GRID + a) === false || isPaved(surfaces[b * GRID + a] as Surface)
      }
      return { height: heights[z * (GRID + 1) + x], surface: surfaces[z * GRID + x] as Surface, tree: on.get(z * GRID + x) === true, built }
    })
  }

  /** Fresh land with a way in and the opening money. */
  private layOut(land: Land): void {
    this.terrain.generate(land)
    this.course.restore([], [], false)
    this.marina.restoreOwned([])
    this.economy.restore(newEconomy())
    this.plantTrees(land.seed)
    this.economy.state.given = layArrivals(this.terrain, this.course, this.marina)
    this.resetLife()
    this.operations.climate = TERRAINS[land.kind].sky
  }

  private putWorld(world: ParsedWorld): void {
    restoreWorld(world, this.world, false)
    this.economy.restore(world.economy ?? newEconomy())
    this.operations.syncLevels()
    this.resetLife()
    this.operations.climate = TERRAINS[world.land.kind].sky
  }

  private adopt(id: string): void {
    this.fileId = id
    this.fileName = this.files.list().find((f) => f.id === id)?.name ?? ''
    this.welcome = false
    this.attempt(() => (this.files.current = id))
  }

  /** Start fresh in a different resort. */
  private enter(): void {
    this.history = new History()
    this.setTool(null)
    this.showResort(true)
  }

  /** Point the camera at the buildings, or at good open ground when there are none. */
  private showResort(jump = false): void {
    const built = this.course.built.filter((o) => OBJECT_DEFS[o.type].protected && !this.isGiven(o.id)).map((o) => this.course.centerOf(o))
    const mean = (k: 'x' | 'z') => built.reduce((sum, c) => sum + c[k], 0) / built.length
    const { x, z } = built.length ? { x: mean('x'), z: mean('z') } : this.terrain.clearing()
    this.renderer.lookAt(x, z, 34)
    if (jump) this.renderer.jump()
  }

  choose(index: number): void {
    this.mini?.choose(index)
    this.publish()
  }

  toggleAutoTrim(): void {
    this.autoTrim = !this.autoTrim
    this.publish()
  }

  linkHole(): void {
    this.endStroke()
    const before = this.capture()
    const result = this.course.linkHole()
    this.recordEdit(before)
    this.say(result.ok ? `Hole ${this.course.holes.length} is ready to play` : result.reason)
    if (result.ok) this.setTool(null)
  }

  unlinkHole(id: number): void {
    this.endStroke()
    const before = this.capture()
    this.course.unlinkHole(id)
    this.recordEdit(before)
    this.publish()
  }

  undo(): void {
    this.stepHistory('undo')
  }

  redo(): void {
    this.stepHistory('redo')
  }

  playHole(id: number): void {
    this.endStroke()
    const index = this.course.holes.findIndex((h) => h.id === id)
    const hole = this.course.holes[index]
    const tee = hole && this.course.objects.get(hole.teeId)
    const pin = hole && this.course.objects.get(hole.pinId)
    if (!hole || !tee || !pin) return
    const inPlay = this.playing
    this.leaveMini()
    if (!inPlay) this.renderer.saveView()
    this.sail = null
    this.tool = null
    this.selectedId = null
    this.showChart()
    this.turning.clear()
    this.round = new GolfRound(hole, index + 1, this.terrain, this.course.centerOf(tee), this.course.centerOf(pin), this.course.obstacles())
    this.renderer.setCursor(null)
    this.renderer.resetGolfer()
    this.frameShot(this.round)
    this.publish()
  }

  /** Leave golf or sailing and go back to building. */
  exitPlay(): void {
    if (!this.playing) return
    // Guests may use the court again. Everything else kept running.
    const { verdict } = this
    this.leaveMini()
    this.round = null
    this.sail = null
    this.turning.clear()
    this.renderer.restoreView()
    if (verdict) this.say(verdict)
    this.publish()
  }

  setClub(club: ClubId): void {
    this.round?.setClub(club)
    this.publish()
  }

  swing(): void {
    this.round?.press()
    this.publish()
  }

  /** Press or release an on-screen direction button. */
  holdTurn(direction: 'left' | 'right' | 'up' | 'down', held: boolean): void {
    const key = `arrow${direction}`
    if (held) this.turning.add(key)
    else this.turning.delete(key)
  }

  rotateCamera(quarterTurns: number): void {
    this.renderer.rotate(quarterTurns)
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.noticeTimer)
    this.endStroke()
    this.saveNow()
    this.abort.abort()
    this.listeners.clear()
    this.renderer.dispose()
    this.sound.dispose()
  }

  // ---- Loop ----

  private tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick)
    const dt = Math.min((now - this.lastTime) / 1000, 0.05)
    this.lastTime = now
    this.live(dt)
    if (this.round) this.updateRound(this.round, dt)
    else if (this.sail) this.updateSail(this.sail, dt, now)
    else if (this.mini) this.updateMini(this.mini, dt)
    else this.updateBuild(now)
    this.updateAmbience(now)
    if (this.covered) return
    this.renderer.render({
      round: this.round,
      sail: this.sail && { boat: this.sail.boat, slipId: this.sail.slipId, flogging: this.sail.boat.efficiency < 0.12 },
      guests: this.agents.guests,
      staff: this.staff.members,
      vehicles: this.traffic.vehicles,
      crafts: this.transport.crafts,
      highway: this.economy.state.given.road,
      rallies: this.agents.rallies.values(),
      animals: this.preserve.animals,
      hour: this.economy.hour,
      mini: this.mini?.scene() ?? null,
      weather: this.operations.weather,
      sites: this.sites(),
    })
    if (now - this.publishedAt > (this.sail || this.mini ? SAIL_VIEW_MS : VIEW_MS)) this.publish()
    if (now - this.savedAt > AUTOSAVE_EVERY_MS && !this.stroke) this.saveNow()
  }

  private sites(): Map<number, number> {
    const { works, time } = this.economy.state
    return new Map(Object.entries(works).filter(([id]) => {
      const o = this.course.objects.get(Number(id))
      return o !== undefined && this.operations.workOn(o) !== undefined
    }).map(([id, w]) => [Number(id), Math.max(0, Math.min(1, (time - w.start) / (w.done - w.start)))]))
  }

  /** The estate keeps running in every mode. */
  private live(dt: number): void {
    this.wind.step(dt)
    // Animals keep real time during a hunt, whatever the clock is doing.
    const hunting = this.mini?.kind === 'hunt'
    const people = [...this.agents.guests, ...this.staff.members]
    if (hunting) this.preserve.step(dt, people)
    if (!this.speed || this.welcome) return
    this.agents.habitat = this.preserve.habitat.rating
    this.agents.beginFrame()
    const { buildings, grounds } = this.dailyUpkeep()
    // The clock waits for the player during a final.
    const waiting = this.finalId !== null
    for (let left = dt * this.speed; left > 1e-6; left -= MAX_STEP_SECONDS) {
      const step = Math.min(left, MAX_STEP_SECONDS)
      this.agents.step(step)
      this.traffic.step(step)
      this.transport.step(step)
      this.staff.step(step)
      this.marina.step(step)
      if (!hunting) this.preserve.step(step, people)
      if (waiting) continue
      this.operations.step(step)
      this.events.step()
      if (this.economy.advance(step, { upkeep: buildings + grounds + this.traffic.shuttles * SHUTTLE_COST, wages: this.economy.wagesPerDay, perks: this.perks })) {
        this.valueEstate()
        this.agents.endDay()
        this.operations.endDay()
        if (this.economy.state.cash < 0) this.say('You are in debt. Raise income, take a loan or demolish something')
      }
    }
    this.checkGoals()
    this.dressEvent()
  }

  private dressEvent(): void {
    const event = this.events.live
    const key = event ? `${event.id}/${this.course.version}` : ''
    if (key === this.dressed) return
    this.dressed = key
    const club = event ? this.course.built.find((o) => o.type === 'clubhouse') : undefined
    this.renderer.dressEvent(event ? [...(club ? [this.course.rectOf(club)] : []), ...this.events.venues(event.kind)].slice(0, 14) : [])
  }

  private dailyUpkeep(): { buildings: number; grounds: number } {
    const key = `${this.course.version}/${this.terrain.surfaceVersion}/${Object.keys(this.economy.state.works).length}`
    if (key !== this.upkeep.key) {
      this.upkeep = { key, ...upkeepPerDay(this.course.objects.values(), this.terrain.surfaces, (id) => this.economy.unfinished(id) || this.isGiven(id), (o) => this.course.levelOf(o)) }
      // Reading what is open also brings the service effects up to date.
      const { open } = this.operations
      // The roads, paths and pier that came with the land are kept up for free.
      this.upkeep.grounds -= Math.min(this.economy.state.given.upkeep, waysUpkeep(this.terrain.surfaces))
      this.upkeep.grounds *= TERRAINS[this.terrain.land.kind].turf
      this.perks = perksOf(open, this.course.holes.length)
      this.valueEstate()
      this.upkeep.buildings *= 1 - this.economy.boost.upkeep
    }
    return this.upkeep
  }

  private valueEstate(): void {
    const { past } = this.economy.state
    const recent = past.slice(-7)
    const average = recent.length ? recent.reduce((sum, d) => sum + profitOf(d), 0) / recent.length : 0
    let buildings = 0
    for (const o of this.course.built) buildings += Math.max(0, this.refundOf(o))
    this.value = enterpriseValue(buildings, average)
    this.economy.credit = creditLimit(this.value)
  }

  setDues(level: number): void {
    this.economy.state.club.dues = Math.round(Math.min(MAX_PRICE, Math.max(MIN_PRICE, level)) * 10) / 10
    this.scheduleSave()
    this.publish()
  }

  setBudget(audience: Audience, budget: Budget): void {
    this.economy.state.club.budget[audience] = budget
    this.scheduleSave()
    this.publish()
  }

  setSupply(good: Good, change: Partial<{ cover: Cover; grade: Grade; sell: boolean }>): void {
    Object.assign(this.economy.state.supplies.lines[good], change)
    this.scheduleSave()
    this.publish()
  }

  /** Have what is running low brought over at once. */
  orderNow(): void {
    const cost = this.operations.express()
    this.say(cost ? `A van is unloading $${Math.round(cost).toLocaleString('en-US')} of supplies` : 'The stores are as full as you asked for')
    if (cost) this.sound.play('thud', 0.6)
    this.scheduleSave()
  }

  answerParty(yes: boolean): void {
    this.operations.answerParty(yes)
    if (yes) this.say('Booked. The morning truck will bring what they need the day before')
    this.scheduleSave()
    this.publish()
  }

  rushWork(id: number): void {
    const o = this.course.objects.get(id)
    if (!o) return
    const cost = this.operations.rushCost(o)
    if (!this.afford(cost)) return
    this.economy.build(cost)
    this.operations.finishNow(o)
    this.scheduleSave()
    this.publish()
  }

  private supplyViews(): SupplyView[] {
    const { lines } = this.economy.state.supplies
    const { open } = this.operations
    const day = this.economy.today
    return GOOD_LIST.map((good) => {
      const line = lines[good]
      const price = marketPrice(good, day)
      const wanted = open.some((t) => USES[t]?.[good] || MAKES[t]?.good === good || MAKES[t]?.from === good)
      const use = expectedUse(line, good, open)
      return {
        good, name: GOODS[good].name, unit: GOODS[good].unit, stock: line.stock, cover: line.cover, grade: line.grade, quality: line.quality, price, swing: price / GOODS[good].price - 1, use,
        made: line.yesterday.made, sell: line.sell, short: line.short > 0 || (wanted && use > 0 && line.stock < use * 0.25), idle: !wanted,
      }
    })
  }

  /** Yesterday's trading for every place that earns, best first. */
  private report(): VenueReport[] {
    const rows: VenueReport[] = this.course.holes.map((h, i) => {
      const s = this.agents.statsOf(h.id)
      return { id: h.teeId, name: `Hole ${i + 1}`, income: s.lastIncome, cost: 0, visits: s.lastVisits, payback: null }
    })
    for (const o of this.course.built) {
      const def = OBJECT_DEFS[o.type]
      if ((!def.building && !isSlip(o.type)) || this.economy.unfinished(o.id)) continue
      const s = this.agents.statsOf(o.id)
      const cost = this.course.termsOf(o)?.upkeep ?? 0
      const profit = s.lastIncome - cost
      rows.push({ id: o.id, name: def.name, income: s.lastIncome, cost, visits: s.lastVisits, payback: profit > 0 ? paidFor(o.type, this.course.levelOf(o)) / profit : null })
    }
    return rows.sort((a, b) => b.income - b.cost - (a.income - a.cost))
  }

  private checkGoals(): void {
    const { state } = this.economy
    const buildings = new Set<string>()
    let slips = 0
    for (const o of this.course.built) {
      if (OBJECT_DEFS[o.type].building && !this.economy.unfinished(o.id)) buildings.add(o.type)
      if (isSlip(o.type)) slips++
    }
    const facts: GoalFacts = {
      buildings,
      slips,
      holes: this.course.holes.length,
      guests: this.agents.guests.length,
      rooms: this.agents.rooms.total,
      staff: ROLES.reduce((sum, role) => sum + state.staff[role], 0),
      stars: this.economy.stars,
      matches: state.records.matches ?? 0,
      slaloms: state.records.slaloms ?? 0,
      hunts: state.records.hunts ?? 0,
      shown: state.shelf.filter(Boolean).length,
      eventsHeld: state.events.held,
      members: state.club.members,
      value: this.value,
      reviews: state.totalGuests,
      bestProfit: Math.max(0, ...state.past.map(profitOf)),
      boatVisits: state.boatVisits,
      raced: state.regatta !== null,
      made: Object.values(state.supplies.lines).reduce((sum, l) => sum + l.yesterday.made, 0),
      parties: state.records.parties ?? 0,
    }
    const goal = GOALS.find((g) => !state.goalsDone.includes(g.id) && g.met(facts))
    if (!goal) return
    state.goalsDone.push(goal.id)
    this.economy.reward(goal.reward)
    this.sound.play('happy')
    this.say(`Goal reached: ${goal.text}. +$${goal.reward.toLocaleString('en-US')}`)
  }

  private updateMini(mini: MiniGame, dt: number): void {
    if (COARSE) this.turning.add('throttle')
    const pointer = this.pointer && this.mouseAims ? this.renderer.ray(this.pointer.x, this.pointer.y) : null
    const events = mini.update(dt, this.turning, pointer)
    for (const e of events) this.hear(e)
    if (mini instanceof SkiGame) {
      if (events.includes('land')) this.renderer.startSplash(mini.sim.x, mini.sim.z)
    }
    if (mini.final && mini.view().result) this.decide(mini.outcome())
    if (events.length) this.publish()
    if (events.includes('over') || events.includes('finish')) this.scheduleSave()
  }

  private hear(event: MiniEvent): void {
    const sounds: Partial<Record<MiniEvent, SoundName[]>> = {
      hit: ['thwack'], bounce: ['bounce'], glass: ['glass'], net: ['net'], won: ['applause'], lost: ['whistle'], over: ['whistle'], start: ['gate'], gate: ['gate'], finish: ['horn', 'applause'],
      jump: ['whoosh'], land: ['splash'], bump: ['knock'], rifle: ['rifle'], shotgun: ['shotgun'], strike: ['happy'], break: ['shatter'], throw: ['clack'],
    }
    for (const name of sounds[event] ?? []) this.sound.play(name)
  }

  private updateAmbience(now: number): void {
    if (now - this.heardAt > 250) {
      this.heardAt = now
      this.around = this.renderer.surroundings()
    }
    const { coast, woods, near } = this.around
    const { rain, wind } = this.operations.weather
    const night = this.economy.hour < 6 || this.economy.hour > 20 ? 1 : 0
    const ski = this.mini instanceof SkiGame && !this.mini.view().result ? this.mini.sim : null
    const afloat = this.sail !== null || ski !== null
    this.sound.ambience({
      waves: afloat ? 0.5 : coast, wind: Math.min(1, Math.max(woods, this.sail ? 0.7 : near * 0.15) + wind * wind * 0.6), birds: night ? 0 : Math.max(woods, near * 0.2) * (1 - rain), lapping: this.sail ? Math.min(1, 0.35 + this.sail.boat.speed * 0.08) : 0,
      crickets: night * near * (1 - rain), rain: rain * (0.5 + near * 0.5), engine: ski ? Math.min(1, Math.abs(ski.speed) / 9 + (ski.boosting ? 0.2 : 0)) : null,
    })
  }

  private updateSail(sail: NonNullable<GameEngine['sail']>, dt: number, now: number): void {
    const { boat } = sail
    const held = (...keys: string[]) => (keys.some((k) => this.turning.has(k)) ? 1 : 0)
    let trim = held('arrowup', 'w') - held('arrowdown', 's')
    if (this.autoTrim && !trim) trim = Math.max(-1, Math.min(1, (boat.boom - bestBoom(boat.windAngle)) / 6))
    if (boat.efficiency < 0.12 && boat.speed > 0.2) this.sound.play('flap', 0.6)
    const event = boat.step(dt, { rudder: held('arrowright', 'd') - held('arrowleft', 'a'), trim })
    if (!event) return
    const { race } = boat
    let text = 'Run Aground! Steer for deeper water'
    if (event === 'bump') text = 'Careful! Something is in the way'
    if (event === 'start') text = 'Go! Follow the arrows'
    if (event === 'gate' && race) text = `Gate ${race.next} of ${race.gates.length}`
    this.sound.play(event === 'finish' ? 'horn' : event === 'gate' || event === 'start' ? 'gate' : 'knock')
    if (event === 'finish') text = this.finishRace(sail)
    sail.message = text
    sail.messageUntil = now + 3000
    this.publish()
  }

  /** Record the time and pay the prize, at most once a day. */
  private finishRace(sail: NonNullable<GameEngine['sail']>): string {
    const { race } = sail.boat
    if (!race || race.time === null) return ''
    const { state } = this.economy
    const key = race.gates.map((g) => `${g.x},${g.z}`).join(' ')
    const today = Math.floor(state.time)
    const last = state.regatta
    const best = last?.course === key ? Math.min(last.best, race.time) : race.time
    const paid = last?.prizeDay === today
    if (this.finalId !== null) {
      this.decide({ value: race.time, label: `${race.time.toFixed(1)}s` })
      return this.verdict
    }
    if (race.medal && !paid) {
      const share = MEDAL_SHARE[race.medal]
      sail.prize = Math.round(Math.min(REGATTA_MAX_TILES, raceLength(race.gates)) * REGATTA_PER_TILE * share * (1 + (this.economy.stars - 1) * PRIZE_PER_STAR))
      this.economy.reward(sail.prize)
      state.prestige += REGATTA_PRESTIGE * share
    }
    state.regatta = { course: key, best, prizeDay: race.medal ? today : (last?.prizeDay ?? -1) }
    if (!race.medal) return 'Finished, but outside the medal times'
    return paid ? `${medalName(race.medal)} medal. Prize money is paid once a day` : `${medalName(race.medal)} medal!`
  }

  private updateRound(round: GolfRound, dt: number): void {
    const left = this.turning.has('arrowleft') || this.turning.has('a')
    const right = this.turning.has('arrowright') || this.turning.has('d')
    if (left !== right) round.turn((right ? 1 : -1) * dt * 0.7)

    const phase = round.phase
    const event = round.update(dt)
    // A disabled button never sends its release, so drop held turns once aiming ends.
    if (!round.canAim) this.turning.clear()
    if (event === 'strike') {
      this.renderer.clearTrail()
      this.sound.play(round.club === 'putter' ? 'putt' : 'strike')
    }
    if (phase !== 'swing' && round.phase === 'swing' && round.club !== 'putter') this.sound.play('whoosh')
    if (event === 'splash') {
      this.renderer.startSplash(round.sim.ball.x, round.sim.ball.z)
      this.sound.play('splash')
    }
    if (event === 'holed') {
      this.course.recordScore(round.hole.id, round.strokes)
      const { par } = round.hole
      const under = par - round.strokes
      this.sound.play('cup')
      const first = this.golfPrize(round.strokes, par)
      if (under > 0) {
        this.sound.play('applause')
        this.renderer.celebrate(round.sim.ball.x, round.sim.ball.z)
        this.card = { title: round.strokes === 1 ? 'Hole in one!' : under === 1 ? 'Birdie!' : under === 2 ? 'Eagle!' : 'Albatross!', detail: `Hole ${round.number}, par ${par}, in ${round.strokes}${first}` }
      }
      this.decide({ value: round.strokes - par, label: under === 0 ? 'Even' : under > 0 ? String(-under) : `+${-under}` })
      this.scheduleSave()
    }
    if (event === 'next') {
      this.renderer.clearTrail()
      this.frameShot(round)
    }
    if (event || round.phase !== phase || round.yardsToPin !== this.view.play?.yardsToPin) this.publish()
  }

  /** Pay for a hole under par, once a day, and award the trophies. Returns a note for the scorecard. */
  private golfPrize(strokes: number, par: number): string {
    if (strokes >= par) return ''
    const won = [strokes < par && awardTrophy(this.economy, 'birdie'), strokes === 1 && awardTrophy(this.economy, 'ace')].filter(Boolean)
    const prize = this.finalId === null ? this.economy.prize('golf', PRIZES.golf.cash, PRIZES.golf.prestige) : 0
    return `${prize ? `. $${prize.toLocaleString('en-US')} prize` : ''}${won.length ? `. New trophy: ${won.join(' and ')}` : ''}`
  }

  /** Show the ball and the shot ahead, zooming in as the pin gets closer. */
  private frameShot(round: GolfRound): void {
    const { ball } = round.sim
    const reach = Math.min(round.tilesToPin, round.rangeOf(round.club))
    this.renderer.lookAt(ball.x + Math.cos(round.aim) * reach * 0.4, ball.z + Math.sin(round.aim) * reach * 0.4, Math.min(20, Math.max(5, reach * 0.8)))
  }

  private updateBuild(now: number): void {
    const hit = this.pointer && !this.panFrom ? this.renderer.pick(this.pointer.x, this.pointer.y) : null
    this.hover = hit?.tile ?? null
    if (this.stroke && this.hover) {
      const moved = this.hover.x !== this.stroke.tile.x || this.hover.z !== this.stroke.tile.z
      const repeats = this.tool?.kind === 'sculpt' && now - this.stroke.lastApplied > SCULPT_REPEAT_MS
      if (repeats || (moved && this.tool?.kind !== 'sculpt')) {
        this.stroke.tile = this.hover
        this.stroke.lastApplied = now
        this.applyTool(this.hover, false)
      }
    }
    if (this.planning && this.hover && (this.hover.x !== this.plan?.x || this.hover.z !== this.plan.z)) {
      this.plan = this.hover
      this.publish()
    }
    const chosen = this.selectedId === null ? undefined : this.course.objects.get(this.selectedId)
    if (chosen) {
      this.renderer.setCursor(this.course.rectOf(chosen), 'valid')
      return
    }
    if (this.tool?.kind === 'connect') {
      const spot = this.touchMode === 'place' ? this.hover : (this.plan ?? this.hover)
      const o = spot && this.course.objectAt(spot)
      this.renderer.setCursor(o && OBJECT_DEFS[o.type].protected ? this.course.rectOf(o) : spot && this.terrain.brush(spot, 1), this.plan ? 'valid' : 'neutral')
      this.renderer.setMarks(this.proposal(this.stop).tiles, '#ffd34d')
      return
    }
    // A finger lining up a new spot takes over from the last one.
    const hover = this.touchMode === 'place' ? (this.hover ?? this.plan) : (this.plan ?? this.hover)
    if (!hover) {
      this.renderer.setCursor(null)
      return
    }
    const tool = this.tool
    const scatters = this.scatters
    if (scatters) {
      const area = this.brushRect(hover)
      const picks = scatterOver(this.terrain, this.course, area, scatters.what, scatters.density)
      this.renderer.setCursor(area, picks.length ? 'valid' : 'neutral')
      this.renderer.setMarks(picks.map((p) => p.tile), '#c8f08a')
      return
    }
    const site = this.siteAt(hover)
    if (tool?.kind === 'place' && site) {
      const area = this.course.footprint(tool.object, hover, site.turn)
      const fits = this.course.canPlace(tool.object, hover, site.turn).ok
      this.renderer.setCursor(area, fits ? 'valid' : 'invalid')
      if (this.confirms) this.renderer.setGhost({ id: -1, type: tool.object, x: area.x, z: area.z, turn: site.turn }, fits)
      if (site.link?.on) this.renderer.setMarks(site.link.tiles, '#ffd34d')
    } else if (tool?.kind === 'tdock') {
      const tiles = tDockTiles(hover, this.turn)
      this.renderer.setCursor(tiles, connectedPiers(tiles, this.terrain, this.course).length === TDOCK_SIZE ? 'valid' : 'invalid')
    } else if (tool?.kind === 'paint' && tool.surface === Surface.Pier) {
      const rect = this.brushRect(hover)
      const fits = connectedPiers([...tilesIn(rect)], this.terrain, this.course).length > 0
      this.renderer.setCursor(rect, fits ? 'valid' : 'invalid')
    } else {
      this.renderer.setCursor(this.brushRect(hover), tool ? 'valid' : 'neutral')
    }
  }

  private brushRect(tile: Tile): TileRect {
    return this.terrain.brush(tile, this.tool ? this.brush : 1)
  }

  private applyTool(tile: Tile, first: boolean): void {
    const tool = this.tool
    if (!tool) return
    let result: Result = { ok: true }
    if (tool.kind === 'sculpt') {
      if (!this.afford(1)) return
      const target = this.stroke?.target ?? 0
      const before = this.terrain.snapshotHeights()
      result = this.course.editTerrain(() => this.terrain.sculpt(tool.op, this.brushRect(tile), target))
      if (result.ok) {
        const moved = this.terrain.heights.reduce((sum, h, i) => sum + Math.abs(h - before[i]), 0)
        if (moved > 0) this.sound.play(tool.op === 'dredge' ? 'splash' : 'thud', 0.8)
        this.economy.build(Math.round(moved * (tool.op === 'dredge' ? DREDGE_COST : EARTH_COST)))
      }
    } else if (tool.kind === 'tdock' || (tool.kind === 'paint' && tool.surface === Surface.Pier)) {
      const dock = tool.kind === 'tdock'
      if (dock && !first) return
      const tiles = connectedPiers(dock ? tDockTiles(tile, this.turn) : [...tilesIn(this.brushRect(tile))], this.terrain, this.course)
      if (dock ? tiles.length < TDOCK_SIZE : !tiles.length) {
        if (first) this.say('Piers must connect to the shore or to another pier')
        return
      }
      const cost = tiles.length * surfaceCost(Surface.Pier)
      if (!this.afford(cost)) return
      for (const t of tiles) this.terrain.setPier(t, true)
      this.sound.play('knock')
      this.economy.build(cost)
    } else if (tool.kind === 'paint') {
      if (!this.afford(1)) return
      const changed = this.terrain.paint(this.brushRect(tile), tool.surface)
      this.economy.build(changed * surfaceCost(tool.surface))
      if (changed) this.sound.play('pop', 0.35)
    } else if (tool.kind === 'connect') {
      return
    } else if (this.scatters) {
      const { what, density } = this.scatters
      const picks = scatterOver(this.terrain, this.course, this.brushRect(tile), what, density)
      let spent = 0
      for (const { tile: spot, type, turn } of picks) {
        const { cost } = OBJECT_DEFS[type]
        if (!this.afford(spent + cost)) break
        if (this.course.place(type, spot, turn).ok) spent += cost
      }
      this.economy.build(spent)
      if (spent) this.sound.play('pop', 0.5)
      else if (first && !picks.length) this.say('There is no more room here at this density. Paths, golf turf, water and buildings are kept clear')
    } else if (tool.kind === 'scatter') {
      return
    } else if (tool.kind === 'bulldoze') {
      this.clearArea(this.brushRect(tile))
    } else {
      // Dragging plants rows of trees and flowers. Everything else is placed one click at a time.
      const def = OBJECT_DEFS[tool.object]
      if (!first && def.protected) return
      const turn = fitTurn(tool.object, tile, this.turn, this.course)
      result = this.course.canPlace(tool.object, tile, turn)
      if (!result.ok && !first) return
      if (result.ok) {
        const stars = starsFor(tool.object)
        if (this.economy.state.bestStars < stars) return this.say(`The ${def.name} opens at ${stars} stars of Club Prestige. Raise reviews and add amenities`)
        if (!this.afford(def.cost)) return
        result = this.course.place(tool.object, tile, turn)
        if (result.ok) {
          const placed = this.course.objectAt(tile)
          if (placed) this.operations.startWork(placed)
          this.economy.build(def.cost)
          this.sound.play(def.marina ? 'knock' : 'pop')
        }
      }
      if (result.ok && tool.object === 'pin' && this.terrain.tileSurface(tile.x, tile.z) !== Surface.Green) {
        this.say('Paint a Putting Green around the pin so putts roll true')
      }
      if (result.ok && tool.object === 'clubhouse') this.say('The builders are on site. Guests arrive once the Clubhouse is finished, from 6 in the morning until 8 at night')
    }
    if (!result.ok) this.say(result.reason)
    this.publish()
  }

  private afford(cost: number): boolean {
    const short = this.shortBy(cost)
    if (short) this.say(short)
    return !short
  }

  private shortBy(cost: number): string | null {
    const short = Math.ceil(cost - this.economy.state.cash)
    return short <= 0 ? null : `You are $${short.toLocaleString('en-US')} short`
  }

  /** Demolish everything in an area, piers included, and pay out what it is worth. */
  private clearArea(rect: TileRect): void {
    let refund = 0
    for (const o of this.course.clear(rect)) refund += (this.isGiven(o.id) ? 0 : demolitionRefund(o)) + this.marina.sell(o.id, o.type)
    const piers = this.marina.liftPiers(rect)
    refund += (piers.lifted * surfaceCost(Surface.Pier)) / 2
    if (refund) this.economy.build(-refund)
    if (piers.blocked) this.say('Remove the slips on that pier first')
  }

  /** Show the depth chart when asked for, or when the tool in hand depends on depth. */
  private showChart(): void {
    const { tool } = this
    const needsDepth = (tool?.kind === 'place' && OBJECT_DEFS[tool.object].marina !== undefined) || (tool?.kind === 'sculpt' && tool.op === 'dredge')
    this.renderer.setChart(this.chart || needsDepth)
  }

  // ---- Input ----

  private listen(): void {
    const { canvas } = this.renderer
    const options = { signal: this.abort.signal }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    canvas.addEventListener('pointerdown', (e) => (e.pointerType === 'touch' ? this.onTouchDown(e) : this.onPointerDown(e)), options)
    canvas.addEventListener('pointermove', (e) => (e.pointerType === 'touch' ? this.onTouchMove(e) : this.onPointerMove(e)), options)
    canvas.addEventListener('pointerleave', () => (this.pointer = null), options)
    const release = (e?: PointerEvent) => {
      if (this.mini) this.pressAction(false)
      this.endStroke()
      // A click that never became a drag picks what is under it.
      if (e && this.tapFrom && this.panFrom && !this.mini) this.select(this.renderer.pickObject(e.clientX, e.clientY))
      this.panFrom = this.tapFrom = null
      canvas.style.cursor = ''
    }
    canvas.addEventListener('pointerup', (e) => (e.pointerType === 'touch' ? this.onTouchEnd(e, true) : release(e)), options)
    canvas.addEventListener('pointercancel', (e) => (e.pointerType === 'touch' ? this.onTouchEnd(e, false) : release()), options)
    // Safari zooms the whole page on a pinch unless this is stopped.
    document.addEventListener('gesturestart', (e) => e.preventDefault(), options)
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        if (this.mini) {
          // Roll forward to look through the scope, and back to lower it.
          if (this.mini instanceof HuntGame && this.mini.sim.scoped === e.deltaY > 0) this.toggleScope()
          return
        }
        const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY
        this.renderer.zoomBy(Math.exp(Math.max(-200, Math.min(200, pixels)) * 0.0013), e.clientX, e.clientY)
      },
      { ...options, passive: false },
    )
    window.addEventListener('pagehide', () => this.saveNow(), options)
    document.addEventListener('visibilitychange', () => document.hidden && this.saveNow(), options)
    window.addEventListener('keydown', (e) => this.onKeyDown(e), options)
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.key === ' ' && this.mini) this.pressAction(false)
        this.turning.delete(e.key.toLowerCase())
      },
      options,
    )
    window.addEventListener(
      'blur',
      () => {
        this.turning.clear()
        this.touches.clear()
        this.touchMode = 'none'
        release()
      },
      options,
    )
  }

  private onPointerDown(e: PointerEvent): void {
    const { canvas } = this.renderer
    canvas.setPointerCapture(e.pointerId)
    this.pointer = { x: e.clientX, y: e.clientY }
    if (e.button === 2 || e.button === 1) {
      e.preventDefault()
      if (this.mini) return this.toggleScope()
      this.panFrom = this.pointer
      this.tapFrom = null
      this.endStroke()
      canvas.style.cursor = 'grabbing'
      return
    }
    if (e.button !== 0) return
    if (this.mini) {
      this.mouseAims = true
      this.pressAction(true)
      return
    }
    const hit = this.renderer.pick(e.clientX, e.clientY)
    if (!hit) return
    if (this.round) {
      this.round.aimAt(hit.x, hit.z)
      return
    }
    if (this.sail) return
    if (this.tool) this.beginStroke(hit.tile)
    else this.panFrom = this.tapFrom = this.pointer
  }

  private beginStroke(tile: Tile): void {
    if (!this.tool) return
    this.endStroke()
    if (this.confirms) {
      this.plan = tile
      this.planning = this.touchMode !== 'place'
      this.selectedId = null
      this.publish()
      return
    }
    this.stroke = {
      target: this.terrain.tileHeight(tile.x, tile.z),
      tile,
      lastApplied: performance.now(),
      before: this.capture(),
    }
    this.applyTool(tile, true)
  }

  // One finger uses the tool, aims, or moves the map when no tool is picked.
  // Two fingers always move and zoom the map.

  private onTouchDown(e: PointerEvent): void {
    const point = { x: e.clientX, y: e.clientY }
    this.renderer.canvas.setPointerCapture(e.pointerId)
    if (this.mini) {
      this.pointer = point
      // Dragging looks around, and a button fires.
      if (this.mini.look) return
      // Hold where the ball should go, and lift to hit it there.
      this.mouseAims = true
      this.pressAction(true)
      return
    }
    this.touches.set(e.pointerId, point)
    if (this.touches.size === 2) {
      this.cancelTouch(e.timeStamp)
      this.touchMode = 'pinch'
    }
    if (this.touches.size > 1) return
    // Event times are when the finger landed, so slow frames do not stretch the gap.
    this.touchStartedAt = e.timeStamp
    this.tapFrom = point

    const hit = this.renderer.pick(point.x, point.y)
    if (this.round) {
      this.touchMode = 'aim'
      this.aimBeforeTouch = this.round.aim
      if (hit) this.round.aimAt(hit.x, hit.z)
    } else if (!this.tool || this.sail) {
      this.touchMode = 'pan'
    } else {
      this.pointer = point
      // Buildings are set out when the finger lifts, so the outline can be lined up first.
      this.touchMode = this.confirms ? 'place' : 'tool'
      if (this.touchMode === 'tool' && hit) this.beginStroke(hit.tile)
    }
  }

  private onTouchMove(e: PointerEvent): void {
    if (this.mini) {
      if (this.pointer) this.lookBy(this.pointer.x - e.clientX, this.pointer.y - e.clientY)
      this.pointer = { x: e.clientX, y: e.clientY }
      return
    }
    const last = this.touches.get(e.pointerId)
    if (!last) return
    const point = { x: e.clientX, y: e.clientY }
    const before = pinchOf(this.touches)
    this.touches.set(e.pointerId, point)
    if (this.tapFrom && Math.hypot(point.x - this.tapFrom.x, point.y - this.tapFrom.y) > 10) this.tapFrom = null
    if (this.touchMode === 'pan') {
      this.renderer.pan(last.x, last.y, point.x, point.y)
    } else if (this.touchMode === 'pinch') {
      const after = pinchOf(this.touches)
      this.renderer.pan(before.x, before.y, after.x, after.y)
      this.renderer.zoomBy(before.spread / after.spread, after.x, after.y, true)
    } else if (this.touchMode === 'aim') {
      const hit = this.renderer.pick(point.x, point.y)
      if (hit) this.round?.aimAt(hit.x, hit.z)
    } else if (this.touchMode !== 'spent') {
      this.pointer = point
    }
  }

  private onTouchEnd(e: PointerEvent, lifted: boolean): void {
    if (this.mini) {
      this.pointer = null
      if (!this.mini.look) this.pressAction(false)
      return
    }
    if (!this.touches.delete(e.pointerId)) return
    if (this.touchMode === 'pan' && lifted && this.tapFrom && !this.sail) this.select(this.renderer.pickObject(e.clientX, e.clientY))
    if (this.touchMode === 'place' && lifted) {
      const hit = this.renderer.pick(e.clientX, e.clientY)
      if (hit) this.beginStroke(hit.tile)
    }
    this.endStroke()
    this.pointer = null
    // After a pinch, the finger still down does nothing until it lifts too.
    this.touchMode = this.touches.size ? 'spent' : 'none'
  }

  /** Drop what the first finger began once a second finger shows it was a pinch. */
  private cancelTouch(now: number): void {
    this.tapFrom = null
    if (this.touchMode === 'aim' && this.round?.canAim) this.round.aim = this.aimBeforeTouch
    if (this.stroke && now - this.touchStartedAt < PINCH_GRACE_MS) {
      restoreWorld(this.stroke.before, this.world)
      this.economy.rewind(this.stroke.before.economy)
      this.stroke = null
      this.publish()
    }
    this.endStroke()
    this.pointer = null
  }

  private lookBy(dx: number, dy: number): void {
    const h = this.renderer.canvas.clientHeight
    this.mini?.look?.(dx / h, dy / h)
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.pointer) this.lookBy(e.clientX - this.pointer.x, e.clientY - this.pointer.y)
    this.pointer = { x: e.clientX, y: e.clientY }
    this.mouseAims = true
    if (this.panFrom) {
      if (this.tapFrom) {
        if (Math.hypot(e.clientX - this.tapFrom.x, e.clientY - this.tapFrom.y) < 5) return
        this.tapFrom = null
        this.renderer.canvas.style.cursor = 'grabbing'
      }
      this.renderer.pan(this.panFrom.x, this.panFrom.y, e.clientX, e.clientY)
      this.panFrom = this.pointer
    } else if (this.round && e.buttons & 1) {
      const hit = this.renderer.pick(e.clientX, e.clientY)
      if (hit) this.round.aimAt(hit.x, hit.z)
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const key = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      e.preventDefault()
      if (key === 'y' || e.shiftKey) this.redo()
      else this.undo()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (this.mini) {
      if (key === 'escape') this.exitPlay()
      else if (key === ' ') {
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur()
        if (!e.repeat) this.pressAction(true)
      } else if (key === 'shift') this.turning.add(key)
      else if (DIRECTIONS.includes(key)) {
        e.preventDefault()
        // Arrow keys aim as well as move, so they take over from the mouse.
        if (key.startsWith('arrow')) this.mouseAims = false
        this.turning.add(key)
      } else if (Number(key)) this.choose(Number(key) - 1)
      return
    }
    if (!e.repeat && (key === 'q' || key === 'e')) this.rotateCamera(key === 'q' ? 1 : -1)

    if (this.sail) {
      if (key === 'escape') this.exitPlay()
      else if (key === 't' && !e.repeat) this.toggleAutoTrim()
      else if (DIRECTIONS.includes(key)) {
        e.preventDefault()
        this.turning.add(key)
      }
      return
    }
    if (this.round) {
      if (key === ' ') {
        // Drop focus so the space bar does not also press a focused button.
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur()
        if (!e.repeat) this.swing()
      } else if (['arrowleft', 'arrowright', 'a', 'd'].includes(key)) {
        e.preventDefault()
        this.turning.add(key)
      } else if (key === 'escape') this.exitPlay()
      else if (CLUB_ORDER[Number(key) - 1]) this.setClub(CLUB_ORDER[Number(key) - 1])
      return
    }
    if (key === 'enter' && this.view.plan && !document.activeElement?.closest('[data-plan]')) {
      // Keep Enter from also pressing the toolbar button that was clicked last.
      e.preventDefault()
      if (!e.repeat) this.confirmPlan()
    } else if (key === 'escape' && this.view.plan) this.cancelPlan()
    else if (key === 'escape') this.setTool(null)
    else if (key === 'r' && !e.repeat) this.turnBuilding()
    else if (BRUSHES[Number(key) - 1]) this.setBrush(BRUSHES[Number(key) - 1])
  }

  // ---- History and saving ----

  /** In a mini-game, when building is on hold. */
  private get playing(): boolean {
    return this.round !== null || this.sail !== null || this.mini !== null
  }

  private get world(): World {
    return { terrain: this.terrain, course: this.course, marina: this.marina, economy: this.economy }
  }

  private capture(): WorldState {
    return captureWorld(this.world)
  }

  /** Clear guests and boats when the course under them is replaced. */
  private resetLife(): void {
    this.agents.reset()
    this.traffic.reset()
    this.transport.reset()
    this.preserve.reset()
    this.staff.reset()
    this.marina.reset()
    this.selectedId = null
  }

  /** Close the current drag, so one press and release is one undo step. */
  private endStroke(): void {
    this.planning = false
    if (!this.stroke) return
    const { before } = this.stroke
    this.stroke = null
    this.recordEdit(before)
    this.publish()
  }

  private recordEdit(before: WorldState): void {
    if (this.history.record(before, this.capture())) this.scheduleSave()
  }

  private stepHistory(direction: 'undo' | 'redo'): void {
    if (this.playing) return
    this.endStroke()
    const state = this.history[direction](this.capture())
    if (!state) return
    const otherCourse = state.economy.courseId !== this.economy.state.courseId
    restoreWorld(state, this.world)
    this.economy.rewind(state.economy)
    this.operations.syncLevels()
    if (otherCourse) this.resetLife()
    this.operations.climate = TERRAINS[state.land.kind].sky
    this.scheduleSave()
    this.publish()
  }

  private plantTrees(seed: number): void {
    let s = seed
    this.course.plantStarterTrees(() => (s = (s * 48271) % 2147483647) / 2147483647)
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => this.saveNow(), AUTOSAVE_DELAY_MS)
  }

  /** Write the open resort. Time and money move on their own, so this runs regularly as well as after edits. Returns false when the browser would not store it. */
  private saveNow(): boolean {
    // Nothing can have changed before the first frame.
    if (!this.lastTime || this.welcome) return true
    if (this.saveTimer !== null) clearTimeout(this.saveTimer)
    this.saveTimer = null
    this.savedAt = performance.now()
    try {
      const state = this.capture()
      const facts = { ...this.factsOf(state), stars: this.economy.stars }
      if (this.fileId) this.files.write(this.fileId, serializeWorld(state), facts)
      else this.adopt(this.files.create('My Resort', serializeWorld(state), facts))
      this.saveFailed = false
      return true
    } catch {
      // Warn once per run of failures instead of after every edit.
      if (!this.saveFailed) this.say('Saving is not working here. Export this resort in My Resorts to keep it')
      this.saveFailed = true
      return false
    }
  }

  /** Open the resort last played. One that cannot be read is left alone in the list. */
  private resume(): Result {
    adoptOldSaves(this.files, this.store, this.convert)
    const files = this.files.list()
    const { current } = this.files
    files.sort((a, b) => Number(b.id === current) - Number(a.id === current))
    for (const file of files) {
      try {
        this.putWorld(parseWorld(this.files.read(file.id) ?? ''))
        this.adopt(file.id)
        return { ok: true }
      } catch {
        // Try the next one.
      }
    }
    return { ok: false, reason: files.length ? 'Your resort could not be opened. It is still in My Resorts' : '' }
  }

  /** Play on with the land in view, without choosing any. */
  skipWelcome(): void {
    if (!this.welcome) return
    this.welcome = false
    this.saveNow()
    this.publish()
  }

  // ---- View state ----

  private say(text: string): void {
    if (this.notice?.text !== text) this.notice = { id: (this.notice?.id ?? 0) + 1, text }
    clearTimeout(this.noticeTimer)
    this.noticeTimer = window.setTimeout(() => {
      this.notice = null
      this.publish()
    }, 3400)
    this.publish()
  }

  private publish(): void {
    const { tee, pin } = this.course.unlinked()
    const r = this.round
    this.publishedAt = performance.now()
    if (this.selectedId !== null && !this.course.objects.has(this.selectedId)) this.selectedId = null
    this.view = {
      turn: this.turn,
      speed: this.speed,
      chart: this.chart,
      plan: this.planView(),
      estate: this.estateView(),
      selected: this.selectedView(),
      sail: this.sailView(),
      mini: this.miniView(),
      trophies: this.trophyViews(),
      verdict: this.verdict,
      card: this.card,
      shelf: [...this.economy.state.shelf],
      tool: this.tool,
      toolTab: this.toolTab,
      brush: this.brush,
      density: this.density,
      holes: this.course.holes.map((h) => {
        const { quality, tip } = this.agents.ratingOf(h.id)
        return { ...h, quality, tip, condition: Math.round(this.economy.conditionOf(h.id)), fee: this.holeFee(h.id) }
      }),
      hasTee: tee !== null,
      hasPin: pin !== null,
      notice: this.notice,
      resort: this.fileName,
      resortId: this.fileId,
      welcome: this.welcome,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      play: r && {
        holeId: r.hole.id,
        number: r.number,
        par: r.hole.par,
        strokes: r.strokes,
        yardsToPin: r.yardsToPin,
        lie: r.lieName,
        club: r.club,
        phase: r.phase,
        message: r.message,
        pinPower: r.pinPower,
        overhead: !this.renderer.golfClose,
      },
    }
    for (const listener of this.listeners) listener()
  }

  private trophyViews(): TrophyView[] {
    const { trophies, engraved, shelf } = this.economy.state
    return Object.keys(trophies).flatMap((id) => {
      const def = trophyDef(id)
      const place = shelf.indexOf(id)
      return def ? [{ id, name: def.name, note: engraved[id] ?? `${def.how}. Won on day ${trophies[id] + 1}`, shape: def.shape, color: def.color, place: place < 0 ? null : place }] : []
    })
  }

  private estateView(): EstateView {
    const s: EconomyState = this.economy.state
    const now = calendar(this.economy.today)
    return {
      cash: s.cash,
      loan: s.loan,
      day: Math.floor(s.time) + 1,
      dayPart: s.time % 1,
      hour: this.economy.hour,
      stars: this.economy.stars,
      staff: ROLES.map((role) => {
        const check = this.staff.canHire(role)
        return { role, count: s.staff[role], block: check.ok ? null : check.reason }
      }),
      team: this.staff.limit,
      wages: this.economy.wagesPerDay,
      rating: s.rating,
      reviews: s.totalGuests,
      prestige: this.economy.prestigePoints,
      guests: this.agents.guests.length,
      crowd: this.agents.limit,
      rooms: this.agents.rooms,
      arrivals: this.agents.demandPerDay,
      boats: this.marina.boats.length,
      slips: this.marina.slips.length,
      upkeep: { ...this.dailyUpkeep(), shuttles: this.traffic.shuttles * SHUTTLE_COST },
      shuttles: this.traffic.shuttles,
      shuttlesOn: s.shuttles,
      memberships: this.marina.membershipPerDay,
      prices: { ...s.prices },
      today: { ...s.today, income: { ...s.today.income } },
      yesterday: s.past.at(-1) ?? null,
      wants: [...this.agents.wants].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([want]) => want),
      needs: this.agents.needs().slice(0, 5),
      goals: GOALS.filter((g) => !s.goalsDone.includes(g.id)).slice(0, 3).map(({ id, text, reward }) => ({ id, text, reward })),
      goalsDone: s.goalsDone.length,
      weekday: now.weekday,
      season: { name: now.season, daysLeft: now.daysLeft },
      club: { ...structuredClone(s.club), target: memberTarget(s.club, this.perks, this.economy.stars, s.rating), income: duesPerDay(s.club), marketing: marketingPerDay(s.club) },
      value: this.value,
      credit: this.economy.credit,
      report: s.past.length ? this.report() : [],
      weather: { sky: this.operations.weather.sky, name: SKY_NAMES[this.operations.weather.sky] },
      forecast: [1, 2, 3, 4].map((n) => {
        const sky = forecast(this.economy.today + n, this.operations.climate)
        return { weekday: calendar(this.economy.today + n).weekday, sky, name: SKY_NAMES[sky] }
      }),
      supplies: this.supplyViews(),
      storage: storageOf(this.operations.open, this.economy.boost.store),
      truckDue: s.supplies.delivered < this.economy.today,
      party: s.party && {
        name: PARTIES[s.party.kind].name, day: s.party.day + 1, fee: s.party.fee, accepted: s.party.accepted,
        goods: Object.entries(PARTIES[s.party.kind].goods).map(([g, need]) => ({ name: GOODS[g as Good].name, have: Math.floor(s.supplies.lines[g as Good].stock), need })),
      },
      news: s.news.map((n) => ({ day: Math.floor(n.time) + 1, time: clockTime((n.time % 1) * 24), text: n.text, tone: n.tone })),
      depts: this.economy.boost.parts,
      rank: { name: RANKS[rankOf(s.bestStars)].name, next: RANKS[rankOf(s.bestStars) + 1] ?? null },
      bestStars: s.bestStars,
      history: s.past.map((d) => ({ profit: profitOf(d), income: incomeOf(d), arrivals: d.arrivals, supplies: d.supplies })),
    }
  }

  private holeFee(id: number): number {
    return this.economy.priceOf('golf', this.agents.golfFee(id), id)
  }

  private selectedView(): SelectedView | null {
    const o = this.selectedId === null ? undefined : this.course.objects.get(this.selectedId)
    if (!o) return null
    const def = OBJECT_DEFS[o.type]
    const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
    const facts: [string, string][] = []
    const index = this.course.holes.findIndex((h) => h.teeId === o.id || h.pinId === o.id)
    const hole = this.course.holes[index]
    // Prices, wear and takings belong to the hole, not to its tee.
    const place = hole?.id ?? o.id
    const s = this.agents.statsOf(place)
    const work = this.operations.workOn(o)
    const site = work ? { progress: Math.min(1, (this.economy.state.time - work.start) / (work.done - work.start)), hours: Math.max(1, Math.ceil((work.done - this.economy.state.time) * 24)), rush: this.operations.rushCost(o), upgrading: work.from !== undefined } : null
    const base = { site, trouble: site && !site.upgrading ? null : this.operations.trouble(o), id: o.id, name: hole ? `Hole ${index + 1}, Par ${hole.par}` : def.name, facts, refund: this.refundOf(o), hole: hole ? { id: hole.id, number: index + 1 } : null, play: site && !site.upgrading ? null : this.playOffer(o), clubhouse: o.type === 'clubhouse', upgrade: this.upgradeView(o) }
    if (site && !site.upgrading) return { ...base, condition: null, tier: null, profit: null, slip: null }
    const tier = this.economy.state.tiers[place] ?? 'fair'
    const condition = hole || def.care ? Math.round(this.economy.conditionOf(place)) : null
    if (hole) {
      facts.push(['Golfers now', String(s.inUse)], ['Green fee', usd(this.holeFee(hole.id))], ['Rounds today', String(s.visits)], ['Income today', usd(s.income)], ['Income yesterday', usd(s.lastIncome)])
      return { ...base, condition, tier, profit: s.lastIncome, slip: null }
    }
    if (def.building) {
      const b = this.course.termsOf(o)!
      const rooms = isLodging(o.type)
      const club = isCourt(o.type) && this.course.built.some((c) => c.type === 'racketclub') ? PAVILION_FEE : 1
      if (catalogEntry(o.type)) facts.push(...this.effectFacts(o))
      facts.push(
        [rooms ? 'Rooms taken' : 'Guests', `${s.inUse} of ${b.capacity}`],
        [rooms ? 'Per night' : 'Per visit', usd(this.economy.priceOf(b.category, this.agents.feeOf(o) * club, o.id))],
        ['Income today', usd(s.income)],
        ['Running cost', `${usd(b.upkeep)} a day`],
      )
      if (isHunt(o.type) || o.type === 'lodge') facts.push(['Habitat Rating', `${this.preserve.habitat.rating} of 100`])
      if (o.type === 'yachtclub') facts.push(['Memberships', `${usd(this.marina.membershipPerDay)} a day`])
      return { ...base, condition, tier, profit: s.lastIncome - b.upkeep, slip: null }
    }
    if (isSlip(o.type)) {
      const terms = SLIP_TERMS[o.type]
      facts.push(['Rent per visit', usd(this.economy.priceOf('marina', terms.rent, o.id))], ['Income today', usd(s.income)], ['Depth needed', String(def.marina?.minDepth)])
      if (this.marina.hasClub) facts.push(['Membership', `${usd(this.economy.priceOf('marina', terms.membership, o.id))} a day`])
      const slip = { status: this.marina.status(o.id), boat: BOATS[terms.own].name, cost: terms.ownCost, note: this.marina.waitingFor(o) }
      return { ...base, condition, tier, profit: s.lastIncome, slip }
    }
    facts.push(...this.effectFacts(o))
    if (o.type === 'fueldock') facts.push(['Fuels', 'Visiting boats as they leave'])
    if (o.type === 'feeder') facts.push(['Habitat Rating', `${this.preserve.habitat.rating} of 100`], ['Animals about', String(this.preserve.animals.length)])
    const recipe = MAKES[o.type]
    if (recipe) {
      const { unit, price } = GOODS[recipe.good]
      const output = outputOf(this.operations.makerOf(o), this.economy.today, this.operations.weather.rain)
      facts.push(['Makes', `${Math.round(output)} ${unit} a day`], ['Worth', `${usd(output * price)} a day`], ['In store', `${Math.round(this.economy.state.supplies.lines[recipe.good].stock)} ${unit}`])
    }
    if (o.type === 'storehouse') facts.push(['Room for each good', String(storageOf(this.operations.open, this.economy.boost.store))], ['Food lost each night', 'Two thirds less'])
    if (isPort(o.type)) {
      const { fare, seats, vessel } = PORTS[o.type]
      const craft = this.transport.crafts.find((c) => c.id === o.id)
      const open = this.transport.reachable(o)
      facts.push(['Brings', `Up to ${seats} guests a trip`], ['Next', !craft || !open ? 'None' : craft.phase === 'docked' ? `The ${vessel} is in` : craft.phase === 'in' ? `The ${vessel} is coming in` : craft.party.length ? `${craft.party.length} waiting to travel` : 'When guests want to come'])
      facts.push(['Arrived today', String(s.visits)], ['Fares today', `${usd(s.income)} at ${usd(fare)} each`])
      facts.push(['Running cost', this.isGiven(o.id) ? 'None. It came with the land' : `${usd(upkeepAt(o.type, 1) * (1 - this.economy.boost.upkeep))} a day`])
      return { ...base, trouble: open ? base.trouble : 'No ferry can get in. It needs medium water all the way from the dock to the open sea', condition, tier: null, profit: s.lastIncome - (this.isGiven(o.id) ? 0 : upkeepAt(o.type, 1)), slip: null }
    }
    if (WORK_UPKEEP[o.type]) facts.push(['Running cost', `${usd(upkeepAt(o.type, this.course.levelOf(o)) * (1 - this.economy.boost.upkeep))} a day`])
    if (o.type === 'gate') facts.push(['Guests arrive', 'Here, on foot or by car'])
    const parking = catalogEntry(o.type)?.parking
    if (parking) {
      const { cars, bays } = this.traffic.parkedAt(o.id)
      facts.push(['Cars parked', `${cars} of ${bays}`], ['Fee', usd(this.economy.priceOf('leisure', parking.fee, o.id))], ['Parked today', String(s.visits)], ['Income today', usd(s.income)])
      return { ...base, trouble: bays ? base.trouble : 'No car can get in. The front must face an Estate Road that leads to the gate or the edge of the map', condition, tier, profit: s.lastIncome - upkeepAt(o.type, 1), slip: null }
    }
    if (o.type === 'valetstand') {
      facts.push(['Cars taken today', String(s.visits)], ['Income today', usd(s.income)])
      return { ...base, condition, tier, profit: s.lastIncome - upkeepAt(o.type, 1), slip: null }
    }
    if (o.type === 'shed') facts.push(['Team', `${this.staff.members.length} on duty`], ['Wages', `${usd(this.economy.wagesPerDay)} a day`])
    return { ...base, condition, tier: null, profit: null, slip: null }
  }

  /** What a service building does, one fact to a line. */
  private effectFacts(o: PlacedObject): [string, string][] {
    const effects = catalogEntry(o.type)?.effects ?? []
    return effects.map((e, i) => [i ? '' : 'Effect', effectText(e, this.course.levelOf(o))])
  }

  /** The next level of a building, or null at the top or for things that have none. */
  private upgradeView(o: PlacedObject): SelectedView['upgrade'] {
    const top = topLevel(o.type)
    if (top < 2) return null
    const level = o.level ?? 1
    const base = { level, top, name: LEVEL_NAMES[level] }
    if (level >= top || !this.course.objects.has(o.id)) return { ...base, next: null }
    const to = level + 1
    const check = this.operations.canUpgrade(o)
    const now = termsAt(o.type, level)
    const then = termsAt(o.type, to)
    const gains: string[] = []
    if (now && then) {
      if (then.capacity > now.capacity) gains.push(`${now.capacity} to ${then.capacity} ${now.lodging ? 'rooms' : 'guests'}`)
      gains.push(`$${now.price} to $${then.price} ${now.lodging ? 'a night' : 'a visit'}`)
    } else gains.push('Stronger effect')
    return { ...base, next: { name: LEVEL_NAMES[to], cost: upgradeCost(o.type, to), gains, block: check.ok ? null : check.reason } }
  }

  /** Build a place up to its next level. */
  upgrade(id: number): void {
    const o = this.course.objects.get(id)
    if (!o) return
    const check = this.operations.canUpgrade(o)
    if (!check.ok) return this.say(check.reason)
    const cost = upgradeCost(o.type, (o.level ?? 1) + 1)
    if (!this.afford(cost)) return
    const before = this.capture()
    this.economy.build(cost)
    this.operations.startUpgrade(o)
    this.recordEdit(before)
    this.sound.play('knock')
    this.publish()
  }

  private playOffer(o: PlacedObject): SelectedView['play'] {
    const { type } = this.stageOf(o)
    const label = isCourt(type) ? 'Play Match' : type === 'watershack' ? 'Play Jet Ski Slalom' : type === 'clays' ? 'Shoot Clays' : isHuntPlace(type) ? 'Start Hunt' : null
    return label && { label, block: this.playBlock(o) }
  }

  private refundOf(o: PlacedObject): number {
    const boat = this.marina.owned.has(o.id) && isSlip(o.type) ? SLIP_TERMS[o.type].ownCost / 2 : 0
    return (this.isGiven(o.id) ? 0 : demolitionRefund(o)) + boat
  }

  private sailView(): SailView | null {
    if (!this.sail) return null
    const { boat, prize } = this.sail
    const { race } = boat
    const off = boat.boom - bestBoom(boat.windAngle)
    const inIrons = pointOfSail(boat.windAngle) === 'In irons'
    const { regatta } = this.economy.state
    const key = race?.gates.map((g) => `${g.x},${g.z}`).join(' ')
    return {
      boat: BOATS[boat.kind].name,
      aground: boat.aground,
      speed: boat.speed,
      wind: this.wind.knots,
      efficiency: Math.round(boat.efficiency * 100),
      point: pointOfSail(boat.windAngle),
      advice: inIrons ? 'Too close to the wind. Turn away from the red zone' : Math.abs(off) < 9 ? 'Sails set well' : off > 0 ? 'Pull the sails in' : 'Let the sails out',
      autoTrim: this.autoTrim,
      message: boat.aground ? 'Run Aground!' : performance.now() < this.sail.messageUntil ? this.sail.message : '',
      race: race && {
        gate: race.next,
        gates: race.gates.length,
        time: race.time,
        finished: race.finished,
        medal: race.medal,
        prize,
        best: regatta && regatta.course === key ? regatta.best : null,
        par: race.par,
      },
    }
  }
}

/** For the news, such as 2 pm. */
const clockTime = (hour: number) => `${Math.floor(hour) % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`

const medalName = (medal: Exclude<Medal, null>) => medal[0].toUpperCase() + medal.slice(1)

/** Midpoint of the first two fingers and the distance between them. */
function pinchOf(touches: Map<number, Point>): Point & { spread: number } {
  const [a, b = a] = touches.values()
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }
}

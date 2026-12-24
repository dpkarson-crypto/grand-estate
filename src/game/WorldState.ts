import { AUDIENCES, newClub } from './Club'
import type { Budget, ClubState } from './Club'
import { sizeOf } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { CATEGORIES, HISTORY_DAYS, SHELF_SIZE, TIERS, emptyDay, newEconomy } from './EconomyManager'
import type { DayRecord, EconomyManager, EconomyState } from './EconomyManager'
import { parseEvents } from './EventManager'
import { MAX_LOAN, MAX_PER_ROLE, MAX_PRICE, MIN_PRICE, PARTIES, PERFECT, WORN_OUT } from './GameBalanceConfig'
import type { MarinaManager } from './MarinaManager'
import type { News, Party, Work } from './Operations'
import { GOOD_LIST, newSupplies } from './Supplies'
import type { Cover, Grade, SupplyState } from './Supplies'
import { MAX_HEIGHT, MIN_HEIGHT, TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, ROLES, SURFACES, Surface, VERTS, isSlip } from './types'
import type { Category, Hole, ObjectType, PlacedObject, Turn } from './types'

/** Everything the player has built. New systems add their data here to gain undo and saving. */
export interface WorldState {
  heights: Float32Array
  surfaces: Uint8Array
  objects: PlacedObject[]
  holes: Hole[]
  /** Slips that hold a boat the player bought. */
  owned: number[]
  economy: EconomyState
}

/** The parts of the game that hold saved state. */
export interface World {
  terrain: TerrainManager
  course: CourseManager
  marina: MarinaManager
  economy: EconomyManager
}

export function captureWorld({ terrain, course, marina, economy }: World): WorldState {
  return {
    heights: terrain.heights.slice(),
    surfaces: terrain.surfaces.slice(),
    ...course.capture(),
    owned: [...marina.owned],
    economy: economy.capture(),
  }
}

/** Put a state back. Money is handled by the caller, because undo refunds and loading replaces. */
export function restoreWorld(state: ParsedWorld, { terrain, course, marina }: World, keepScores = true): void {
  terrain.restore(state.heights, state.surfaces)
  course.restore(state.objects, state.holes, keepScores)
  marina.restoreOwned(state.owned)
}

const sameList = <T>(a: ArrayLike<T>, b: ArrayLike<T>, same: (x: T, y: T) => boolean = Object.is) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false
  return true
}

/** Ignores best scores and money, which are results rather than edits. */
export function sameWorld(a: WorldState, b: WorldState): boolean {
  return (
    sameList(a.heights, b.heights) &&
    sameList(a.surfaces, b.surfaces) &&
    sameList(a.owned, b.owned) &&
    sameList(a.objects, b.objects, (x, y) => x.id === y.id && x.type === y.type && x.x === y.x && x.z === y.z && x.turn === y.turn) &&
    sameList(a.holes, b.holes, (x, y) => x.id === y.id && x.teeId === y.teeId && x.pinId === y.pinId)
  )
}

/** Undo and redo stacks of whole-world states. A state is about 60 KB. */
export class History {
  private readonly past: WorldState[] = []
  private readonly future: WorldState[] = []
  private readonly limit: number

  constructor(limit = 100) {
    this.limit = limit
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  /** Record an edit. Returns false when nothing changed. */
  record(before: WorldState, after: WorldState): boolean {
    if (sameWorld(before, after)) return false
    this.past.push(before)
    if (this.past.length > this.limit) this.past.shift()
    this.future.length = 0
    return true
  }

  undo(current: WorldState): WorldState | null {
    const state = this.past.pop()
    if (!state) return null
    this.future.push(current)
    return state
  }

  redo(current: WorldState): WorldState | null {
    const state = this.future.pop()
    if (!state) return null
    this.past.push(current)
    return state
  }
}

// ---- Save format ----

const FORMAT = 'grand-estate'
const VERSION = 3
/** Version 2 lacks staff, trophies and events, which start fresh. */
const READABLE = [1, 2, VERSION]
/** Version 1 maps were 64 tiles wide. They are pasted into the middle of the larger map. */
const OLD_GRID = 64
const OLD_OFFSET = (GRID - OLD_GRID) / 2

/** Heights are stored as whole thousandths of a tile to keep files small. */
export function serializeWorld(state: WorldState): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    heights: Array.from(state.heights, (h) => Math.round(h * 1000)),
    surfaces: Array.from(state.surfaces),
    objects: state.objects.map(({ id, type, x, z, turn }) => ({ id, type, x, z, turn })),
    // Yardage and par follow from the objects, so they are worked out again on load.
    holes: state.holes.map(({ id, teeId, pinId, best }) => ({ id, teeId, pinId, best })),
    owned: state.owned,
    economy: state.economy,
  })
}

export interface SavedHole {
  id: number
  teeId: number
  pinId: number
  best: number | null
}

/** Economy is null for saves from before the game had money. */
export type ParsedWorld = Omit<WorldState, 'holes' | 'economy'> & { holes: SavedHole[]; economy: EconomyState | null }

/** Read a save, checking every value because the file may be damaged or edited. Throws a readable error. */
export function parseWorld(text: string): ParsedWorld {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file is not a Grand Estate save')
  }
  if (!isRecord(data) || data.format !== FORMAT) throw new Error('That file is not a Grand Estate save')
  const old = data.version === 1
  if (!READABLE.includes(data.version as number)) throw new Error('That save is from a different version of the game')

  const heights = listOf(data.heights, (h) => isInt(h, MIN_HEIGHT * 1000, MAX_HEIGHT * 1000))
  const surfaces = listOf(data.surfaces, (s) => isInt(s, 0, Object.keys(SURFACES).length - 1))
  const grid = old ? OLD_GRID : GRID
  if (heights.length !== (grid + 1) ** 2 || surfaces.length !== grid * grid) throw damaged()

  const ids = new Set<number>()
  const claimId = (id: unknown) => {
    if (!isInt(id, 1, 1e9) || ids.has(id)) throw damaged()
    ids.add(id)
    return id
  }

  const used = new Set<number>()
  const objects = listOf(data.objects, isRecord).map((o): PlacedObject => {
    if (typeof o.type !== 'string' || !Object.hasOwn(OBJECT_DEFS, o.type)) throw damaged()
    const type = o.type as ObjectType
    const turn = (old ? 0 : o.turn) as Turn
    if (!isInt(turn, 0, 3)) throw damaged()
    const [w, d] = sizeOf(type, turn)
    if (!isInt(o.x, 0, grid - w) || !isInt(o.z, 0, grid - d)) throw damaged()
    for (let z = o.z; z < o.z + d; z++) {
      for (let x = o.x; x < o.x + w; x++) {
        if (used.has(z * GRID + x)) throw damaged()
        used.add(z * GRID + x)
      }
    }
    const shift = old ? OLD_OFFSET : 0
    return { id: claimId(o.id), type, x: o.x + shift, z: o.z + shift, turn }
  })

  const typeOf = new Map(objects.map((o) => [o.id, o.type]))
  const linked = new Set<number>()
  const holes = listOf(data.holes, isRecord).map((h): SavedHole => {
    const { teeId, pinId, best } = h
    if (!isInt(teeId, 1, 1e9) || !isInt(pinId, 1, 1e9)) throw damaged()
    if (typeOf.get(teeId) !== 'tee' || typeOf.get(pinId) !== 'pin' || linked.has(teeId) || linked.has(pinId)) throw damaged()
    if (best !== null && !isInt(best, 1, 1e6)) throw damaged()
    linked.add(teeId).add(pinId)
    return { id: claimId(h.id), teeId, pinId, best }
  })

  const land = { heights: Float32Array.from(heights, (h) => h / 1000), surfaces: Uint8Array.from(surfaces) }
  if (old) return { ...enlarge(land), objects, holes, owned: [], economy: null }
  const owned = listOf(data.owned, (id): id is number => typeof id === 'number' && isSlip(typeOf.get(id) ?? 'tee'))
  return { ...land, objects, holes, owned, economy: parseEconomy(data.economy) }
}

/** Set an old map in open sea and let its edges slope down into the water. */
function enlarge(small: Pick<WorldState, 'heights' | 'surfaces'>): Pick<WorldState, 'heights' | 'surfaces'> {
  const terrain = new TerrainManager()
  terrain.heights.fill(-2.6)
  terrain.surfaces.fill(Surface.Beach)
  for (let z = 0; z <= OLD_GRID; z++) {
    for (let x = 0; x <= OLD_GRID; x++) {
      terrain.heights[(z + OLD_OFFSET) * VERTS + x + OLD_OFFSET] = small.heights[z * (OLD_GRID + 1) + x]
      if (x < OLD_GRID && z < OLD_GRID) terrain.surfaces[(z + OLD_OFFSET) * GRID + x + OLD_OFFSET] = small.surfaces[z * OLD_GRID + x]
    }
  }
  terrain.settle()
  return { heights: terrain.heights, surfaces: terrain.surfaces }
}

function parseEconomy(v: unknown): EconomyState {
  if (!isRecord(v)) throw damaged()
  const money = (n: unknown): number => {
    if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e12) throw damaged()
    return n
  }
  const within = (n: unknown, min: number, max: number) => Math.min(max, Math.max(min, money(n)))
  /** Categories added since the save was made fall back to a default. */
  const perCategory = (r: unknown, missing: number, read: (n: unknown) => number) => {
    if (!isRecord(r)) throw damaged()
    return Object.fromEntries(CATEGORIES.map((c) => [c, r[c] === undefined ? missing : read(r[c])])) as Record<Category, number>
  }
  const day = (d: unknown): DayRecord => {
    if (!isRecord(d)) throw damaged()
    return { ...emptyDay(), income: perCategory(d.income, 0, money), upkeep: money(d.upkeep), wages: money(d.wages ?? 0), interest: money(d.interest), build: money(d.build), rewards: money(d.rewards), dues: money(d.dues ?? 0), marketing: money(d.marketing ?? 0), supplies: money(d.supplies ?? 0), trade: money(d.trade ?? 0), arrivals: money(d.arrivals ?? 0) }
  }
  const table = <T>(r: unknown, read: (value: unknown) => T): Record<string, T> => {
    if (r === undefined) return {}
    if (!isRecord(r)) throw damaged()
    return Object.fromEntries(Object.entries(r).slice(0, 20_000).map(([k, value]) => [k, read(value)]))
  }
  const { regatta } = v
  const fresh = newEconomy()
  const staff = isRecord(v.staff) ? v.staff : fresh.staff
  const trophies = table(v.trophies, money)
  const shown = new Set<string>()
  const shelf = Array.isArray(v.shelf) ? v.shelf : []
  return {
    courseId: money(v.courseId),
    cash: money(v.cash),
    spent: money(v.spent),
    loan: within(v.loan, 0, MAX_LOAN),
    time: within(v.time, 0, 1e9),
    rating: within(v.rating, 0, 100),
    totalGuests: within(v.totalGuests, 0, 1e12),
    prestige: within(v.prestige, 0, 1e6),
    boatVisits: within(v.boatVisits, 0, 1e12),
    regatta: isRecord(regatta) ? { course: String(regatta.course), best: within(regatta.best, 0, 1e6), prizeDay: money(regatta.prizeDay) } : null,
    prices: perCategory(v.prices, 1, (n) => within(n, MIN_PRICE, MAX_PRICE)),
    today: day(v.today),
    past: listOf(v.past, isRecord).slice(-HISTORY_DAYS).map(day),
    goalsDone: listOf(v.goalsDone, (g): g is string => typeof g === 'string'),
    staff: Object.fromEntries(ROLES.map((r) => [r, Math.round(within(staff[r] ?? 0, 0, MAX_PER_ROLE))])) as EconomyState['staff'],
    condition: table(v.condition, (n) => within(n, WORN_OUT, PERFECT)),
    tiers: table(v.tiers, (t) => TIERS.find((known) => known === t) ?? 'fair'),
    trophies,
    // Only trophies that were won can be on show, and only once each.
    shelf: Array.from({ length: SHELF_SIZE }, (_, i) => {
      const id: unknown = shelf[i]
      if (typeof id !== 'string' || !Object.hasOwn(trophies, id) || shown.has(id)) return null
      shown.add(id)
      return id
    }),
    records: table(v.records, money),
    prizeDays: table(v.prizeDays, money),
    engraved: table(v.engraved, (name) => String(name).slice(0, 60)),
    events: parseEvents(v.events),
    club: parseClub(v.club),
    supplies: parseSupplies(v.supplies),
    works: parseWorks(v.works),
    news: parseNews(v.news),
    party: parseParty(v.party),
    bestStars: number(v.bestStars, 0, 5, 0),
  }
}

/** A number within limits, or a default for anything else. */
const number = (value: unknown, min: number, max: number, missing: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : missing)

/** Saves from before supplies open with the starting stock. */
function parseSupplies(v: unknown): SupplyState {
  const fresh = newSupplies()
  if (!isRecord(v) || !isRecord(v.lines)) return fresh
  for (const good of GOOD_LIST) {
    const r = v.lines[good]
    if (!isRecord(r)) continue
    const line = fresh.lines[good]
    const flow = (f: unknown) => Object.fromEntries(Object.keys(line.today).map((k) => [k, number(isRecord(f) ? f[k] : 0, 0, 1e6, 0)])) as unknown as typeof line.today
    fresh.lines[good] = {
      stock: number(r.stock, 0, 1e6, line.stock), cover: Math.round(number(r.cover, 0, 3, 2)) as Cover, grade: Math.round(number(r.grade, 0, 2, 1)) as Grade, quality: number(r.quality, 0, 2, 1),
      pace: number(r.pace, 0, 1e6, 0), sell: r.sell !== false, today: flow(r.today), yesterday: flow(r.yesterday), short: number(r.short, 0, 1e6, 0),
    }
  }
  fresh.delivered = number(v.delivered, 0, 1e9, 0)
  return fresh
}

function parseWorks(v: unknown): Record<number, Work> {
  if (!isRecord(v)) return {}
  return Object.fromEntries(Object.entries(v).slice(0, 5000).flatMap(([id, w]) => (isRecord(w) ? [[id, { start: number(w.start, 0, 1e9, 0), done: number(w.done, 0, 1e9, 0) }]] : [])))
}

function parseNews(v: unknown): News[] {
  if (!Array.isArray(v)) return []
  return v.filter(isRecord).slice(0, 40).map((n) => ({ time: number(n.time, 0, 1e9, 0), text: String(n.text).slice(0, 240), tone: n.tone === 'good' || n.tone === 'bad' ? n.tone : 'info' }))
}

function parseParty(v: unknown): Party | null {
  if (!isRecord(v) || typeof v.kind !== 'string' || !Object.hasOwn(PARTIES, v.kind)) return null
  return { id: number(v.id, 0, 1e12, 0), kind: v.kind as Party['kind'], day: number(v.day, 0, 1e9, 0), fee: number(v.fee, 0, 1e6, 0), accepted: v.accepted === true }
}

/** Saves from before memberships and advertising start both fresh. */
function parseClub(v: unknown): ClubState {
  const fresh = newClub()
  if (!isRecord(v)) return fresh
  const each = (r: unknown, max: number) => Object.fromEntries(AUDIENCES.map((a) => [a, number(isRecord(r) ? r[a] : 0, 0, max, 0)])) as ClubState['awareness']
  const budget = each(v.budget, 2)
  for (const a of AUDIENCES) fresh.budget[a] = Math.round(budget[a]) as Budget
  return { ...fresh, members: number(v.members, 0, 1e5, 0), peak: number(v.peak, 0, 1e5, 0), dues: number(v.dues, MIN_PRICE, MAX_PRICE, 1), awareness: each(v.awareness, 1) }
}

const damaged = () => new Error('That save is damaged and cannot be loaded')

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isInt(v: unknown, min: number, max: number): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max
}

function listOf<T>(v: unknown, check: (item: unknown) => item is T): T[] {
  if (!Array.isArray(v) || !v.every(check)) throw damaged()
  return v
}

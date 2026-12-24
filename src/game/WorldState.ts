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
import { DEFAULT_LAND, TERRAINS } from './Landforms'
import type { Land } from './Landforms'
import { topLevel } from './levels'
import { fbm, smoothstep } from './noise'
import { MAX_HEIGHT, MIN_HEIGHT, TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, ROLES, SURFACES, Surface, VERTS, isSlip } from './types'
import type { Category, Hole, ObjectType, PlacedObject, Turn } from './types'

/** Everything the player has built. New systems add their data here to gain undo and saving. */
export interface WorldState {
  /** The land it was built on, for the country beyond the map and for starting again. */
  land: Land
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
    land: terrain.land,
    heights: terrain.heights.slice(),
    surfaces: terrain.surfaces.slice(),
    ...course.capture(),
    owned: [...marina.owned],
    economy: economy.capture(),
  }
}

/** Put a state back. Money is handled by the caller, because undo refunds and loading replaces. */
export function restoreWorld(state: ParsedWorld, { terrain, course, marina }: World, keepScores = true): void {
  terrain.restore(state.heights, state.surfaces, state.land)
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
    a.land.kind === b.land.kind &&
    a.land.seed === b.land.seed &&
    sameList(a.heights, b.heights) &&
    sameList(a.surfaces, b.surfaces) &&
    sameList(a.owned, b.owned) &&
    sameList(a.objects, b.objects, (x, y) => x.id === y.id && x.type === y.type && x.x === y.x && x.z === y.z && x.turn === y.turn && x.level === y.level) &&
    sameList(a.holes, b.holes, (x, y) => x.id === y.id && x.teeId === y.teeId && x.pinId === y.pinId)
  )
}

/** Undo and redo stacks of whole-world states. A state is about 170 KB. */
export class History {
  private readonly past: WorldState[] = []
  private readonly future: WorldState[] = []
  private readonly limit: number

  constructor(limit = 80) {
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
const VERSION = 4
/** Width of the map in each older version. Those maps are pasted into the middle of today's. Version 2 also lacks staff, trophies and events. */
const OLD_GRIDS: Record<number, number> = { 1: 64, 2: 96, 3: 96 }

/** Whole numbers as text, two bytes each. A resort with thousands of trees then fits in about 100 KB. */
function pack(values: ArrayLike<number>): string {
  let bytes = ''
  for (let i = 0; i < values.length; i++) {
    const v = values[i] & 0xffff
    bytes += String.fromCharCode(v & 255, v >> 8)
  }
  return btoa(bytes)
}

function unpack(text: string): number[] {
  let bytes: string
  try {
    bytes = atob(text)
  } catch {
    throw damaged()
  }
  return Array.from({ length: bytes.length >> 1 }, (_, i) => ((bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8)) << 16) >> 16)
}

/** Runs of the same value, as value and length in turn. Painted land is mostly long runs. */
function runs(values: ArrayLike<number>): number[] {
  const out: number[] = []
  for (let i = 0; i < values.length; i++) {
    if (i && values[i] === values[i - 1] && out[out.length - 1] < 30_000) out[out.length - 1]++
    else out.push(values[i], 1)
  }
  return out
}

/** Heights are stored as whole thousandths of a tile, and objects in groups by type, turn and level as id, x, z. */
export function serializeWorld(state: Omit<WorldState, 'holes'> & { holes: SavedHole[] }, name?: string): string {
  const objects: Record<string, number[]> = {}
  for (const { id, type, x, z, turn, level } of state.objects) (objects[level ? `${type}/${turn}/${level}` : `${type}/${turn}`] ??= []).push(id, x, z)
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    name,
    land: state.land,
    heights: pack(Float32Array.from(state.heights, (h) => Math.round(h * 1000))),
    surfaces: runs(state.surfaces),
    objects,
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
  const version = data.version as number
  const grid = version === VERSION ? GRID : Object.hasOwn(OLD_GRIDS, version) ? OLD_GRIDS[version] : 0
  if (!grid) throw new Error('That save is from a different version of the game')
  const old = grid !== GRID
  const shift = (GRID - grid) / 2

  const heights = listOf(typeof data.heights === 'string' ? unpack(data.heights) : data.heights, (h) => isInt(h, MIN_HEIGHT * 1000, MAX_HEIGHT * 1000))
  const surfaces = listOf(old ? data.surfaces : unrun(data.surfaces), (s) => isInt(s, 0, Object.keys(SURFACES).length - 1))
  if (heights.length !== (grid + 1) ** 2 || surfaces.length !== grid * grid) throw damaged()

  const ids = new Set<number>()
  const claimId = (id: unknown) => {
    if (!isInt(id, 1, 1e9) || ids.has(id)) throw damaged()
    ids.add(id)
    return id
  }

  const used = new Set<number>()
  const objects = listOf(old ? data.objects : ungroup(data.objects), isRecord).map((o): PlacedObject => {
    if (typeof o.type !== 'string' || !Object.hasOwn(OBJECT_DEFS, o.type)) throw damaged()
    const type = o.type as ObjectType
    const turn = (version === 1 ? 0 : o.turn) as Turn
    if (!isInt(turn, 0, 3)) throw damaged()
    const [w, d] = sizeOf(type, turn)
    if (!isInt(o.x, 0, grid - w) || !isInt(o.z, 0, grid - d)) throw damaged()
    for (let z = o.z; z < o.z + d; z++) {
      for (let x = o.x; x < o.x + w; x++) {
        if (used.has(z * GRID + x)) throw damaged()
        used.add(z * GRID + x)
      }
    }
    const level = o.level ?? 1
    if (!isInt(level, 1, topLevel(type))) throw damaged()
    return { id: claimId(o.id), type, x: o.x + shift, z: o.z + shift, turn, ...(level > 1 ? { level } : {}) }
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

  const ground = { heights: Float32Array.from(heights, (h) => h / 1000), surfaces: Uint8Array.from(surfaces) }
  const land = parseLand(data.land)
  const base = { land, ...(old ? enlarge(ground, grid, land) : ground), objects, holes }
  if (version === 1) return { ...base, owned: [], economy: null }
  const owned = listOf(data.owned, (id): id is number => typeof id === 'number' && isSlip(typeOf.get(id) ?? 'tee'))
  const economy = parseEconomy(data.economy)
  // A regatta record remembers where its buoys were.
  if (economy.regatta) economy.regatta.course = economy.regatta.course.split(' ').map((at) => at.split(',').map((n) => Number(n) + shift).join()).join(' ')
  return { ...base, owned, economy }
}

/** Older saves were all made on islands. */
function parseLand(v: unknown): Land {
  if (!isRecord(v) || typeof v.kind !== 'string' || !Object.hasOwn(TERRAINS, v.kind) || !isInt(v.seed, 0, 1e9)) return DEFAULT_LAND
  return { kind: v.kind as Land['kind'], seed: v.seed }
}

function unrun(v: unknown): number[] {
  const list = listOf(v, (n) => isInt(n, 0, 65_535))
  const out: number[] = []
  for (let i = 0; i + 1 < list.length; i += 2) {
    if (out.length + list[i + 1] > GRID * GRID) throw damaged()
    for (let n = 0; n < list[i + 1]; n++) out.push(list[i])
  }
  return out
}

function ungroup(v: unknown): Record<string, unknown>[] {
  if (!isRecord(v)) throw damaged()
  const out: { id: number; type: string; x: number; z: number; turn: number; level?: number }[] = []
  for (const [key, list] of Object.entries(v)) {
    const [type, turn, level] = key.split('/')
    const values = listOf(list, (n) => isInt(n, 0, 1e9))
    if (values.length % 3) throw damaged()
    for (let i = 0; i < values.length; i += 3) out.push({ id: values[i], type, x: values[i + 1], z: values[i + 2], turn: Number(turn), ...(level === undefined ? {} : { level: Number(level) }) })
  }
  // Ids only ever grow, so this is the order they were placed in.
  return out.sort((a, b) => a.id - b.id)
}

/** Set an older, smaller map in the middle of open sea, with new islands around it. */
function enlarge(small: Pick<WorldState, 'heights' | 'surfaces'>, grid: number, land: Land): Pick<WorldState, 'heights' | 'surfaces'> {
  const offset = (GRID - grid) / 2
  const terrain = new TerrainManager(land)
  // New land keeps to the corners, so boats can still leave on every side.
  const isles = [[17, 18, 15], [142, 20, 17], [19, 141, 17], [141, 142, 15]]
  terrain.heights.forEach((_, i) => {
    const [x, z] = [i % VERTS, Math.floor(i / VERTS)]
    let d = -99
    for (const [cx, cz, size] of isles) d = Math.max(d, size - Math.hypot(x - cx, z - cz) + (fbm(x / 9, z / 9, land.seed) - 0.5) * 11)
    d = Math.min(d, Math.min(x, z, GRID - x, GRID - z) - 1.5)
    terrain.heights[i] = d < 0 ? Math.max(-2.6, d * 0.45) : 0.3 * Math.min(1, d / 2) + smoothstep(2, 9, d) * (0.4 + 3 * fbm(x / 12, z / 12, land.seed + 1))
  })
  for (let z = 0; z <= grid; z++) {
    for (let x = 0; x <= grid; x++) terrain.heights[(z + offset) * VERTS + x + offset] = small.heights[z * (grid + 1) + x]
  }
  terrain.settle()
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) terrain.surfaces[z * GRID + x] = terrain.tileHeight(x, z) < 0.3 ? Surface.Beach : Surface.Grass
  for (let z = 0; z < grid; z++) {
    for (let x = 0; x < grid; x++) terrain.surfaces[(z + offset) * GRID + x + offset] = small.surfaces[z * grid + x]
  }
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
    shuttles: v.shuttles !== false,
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
  return Object.fromEntries(Object.entries(v).slice(0, 5000).flatMap(([id, w]) => (isRecord(w) ? [[id, { start: number(w.start, 0, 1e9, 0), done: number(w.done, 0, 1e9, 0), ...(isInt(w.from, 1, 5) ? { from: w.from } : {}) }]] : [])))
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

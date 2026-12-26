import {
  DAY_SECONDS, LOAN_RATE, LOAN_STEP, MAX_PRICE, MIN_PRICE, OPENING_HOUR, PERFECT, PRESTIGE_SCALE, PRIZE_PER_STAR, START_CASH, TIER_LEVEL, TILE_UPKEEP, TROPHY_STANDING, WAGES, WORN_OUT,
} from './GameBalanceConfig'
import { clubDay, duesPerDay, marketingPerDay, newClub } from './Club'
import type { ClubState } from './Club'
import { newEvents } from './EventManager'
import type { EventState } from './EventManager'
import type { News, Party, Work } from './Operations'
import { newSupplies } from './Supplies'
import type { SupplyState } from './Supplies'
import { paidFor, upkeepAt } from './levels'
import { noBoost } from './Services'
import { OBJECT_DEFS, SURFACES, Surface } from './types'
import type { Category, PlacedObject, Role } from './types'

const SURGING: Category[] = ['food', 'shop', 'beach', 'rooms']
export const HISTORY_DAYS = 60

export const CATEGORIES: Category[] = ['golf', 'food', 'shop', 'leisure', 'rooms', 'marina', 'racket', 'beach', 'hunting']

/** Price setting for one building, tee or slip, on top of the price level for its category. */
export type Tier = 'low' | 'fair' | 'luxury'
export const TIERS: Tier[] = ['low', 'fair', 'luxury']
export const SHELF_SIZE = 16

export interface DayRecord {
  income: Record<Category, number>
  upkeep: number
  wages: number
  interest: number
  /** Net building spend. Kept apart from operating profit. */
  build: number
  rewards: number
  /** Membership dues and joining fees. */
  dues: number
  marketing: number
  /** Food, linen, fuel and other stock bought in. */
  supplies: number
  /** Produce sold on, and private parties. */
  trade: number
  /** People who arrived. */
  arrivals: number
}

export interface EconomyState {
  /** Identifies one course, so undo knows when it is crossing between two. */
  courseId: number
  cash: number
  /** Net amount ever spent on building. Undo uses the difference to work out refunds. */
  spent: number
  loan: number
  /** Days since opening, with the time of day as the fraction. */
  time: number
  /** Guest satisfaction, 0 to 100. One star is 20. */
  rating: number
  totalGuests: number
  /** Marina reputation. Draws more boats and guests. */
  prestige: number
  boatVisits: number
  /** Best regatta time for the current buoy layout. */
  regatta: { course: string; best: number; prizeDay: number } | null
  prices: Record<Category, number>
  today: DayRecord
  /** Finished days, oldest first. */
  past: DayRecord[]
  goalsDone: string[]
  /** How many of each role are on the payroll. */
  staff: Record<Role, number>
  /** Condition from 20 to 100 by object or hole id. Missing means perfect. */
  condition: Record<number, number>
  /** Price settings by object or hole id. Missing means fair. */
  tiers: Record<number, Tier>
  /** Trophies won, with the day of the win. */
  trophies: Record<string, number>
  /** The trophy hall, slot by slot. */
  shelf: (string | null)[]
  /** Best results and career counts from the mini-games. */
  records: Record<string, number>
  /** The last day each event paid prize money. */
  prizeDays: Record<string, number>
  /** Names engraved on trophies. */
  engraved: Record<string, string>
  events: EventState
  club: ClubState
  supplies: SupplyState
  /** Building sites by object id. */
  works: Record<number, Work>
  /** Newest first. */
  news: News[]
  party: Party | null
  /** Best star rating so far, which decides what may be built. */
  bestStars: number
  /** Whether shuttles may run where the roads are long enough. */
  shuttles: boolean
  /** The road, airport and dock that came with the land. They cost nothing to keep and pay nothing back. */
  given: Given
}

const perCategory = (n: number) => Object.fromEntries(CATEGORIES.map((c) => [c, n])) as Record<Category, number>

export const emptyDay = (): DayRecord => ({ income: perCategory(0), upkeep: 0, wages: 0, interest: 0, build: 0, rewards: 0, dues: 0, marketing: 0, supplies: 0, trade: 0, arrivals: 0 })
export const incomeOf = (d: DayRecord) => CATEGORIES.reduce((sum, c) => sum + d.income[c], d.dues + d.trade)
/** Operating profit: income less running costs, supplies, wages, advertising and interest, before building. */
export const profitOf = (d: DayRecord) => incomeOf(d) - d.upkeep - d.wages - d.marketing - d.supplies - d.interest

export function newEconomy(): EconomyState {
  return {
    courseId: 1 + Math.floor(Math.random() * 1e9),
    cash: START_CASH,
    spent: 0,
    loan: 0,
    time: OPENING_HOUR / 24,
    rating: 50,
    totalGuests: 0,
    prestige: 0,
    boatVisits: 0,
    regatta: null,
    prices: perCategory(1),
    today: emptyDay(),
    past: [],
    goalsDone: [],
    staff: { groundskeeper: 0, housekeeper: 0, grower: 0, dockhand: 0, pro: 0, guide: 0 },
    condition: {},
    tiers: {},
    trophies: {},
    shelf: Array(SHELF_SIZE).fill(null),
    records: {},
    prizeDays: {},
    engraved: {},
    events: newEvents(),
    club: newClub(),
    supplies: newSupplies(),
    works: {},
    news: [],
    party: null,
    bestStars: 0,
    shuttles: true,
    given: { ids: [], road: [], tiles: 0, upkeep: 0 },
  }
}

const UPKEEP_OF = new Map(Object.entries(TILE_UPKEEP).map(([name, cost]) => [Surface[name as keyof typeof TILE_UPKEEP] as number, cost]))

export function upkeepPerDay(objects: Iterable<PlacedObject>, surfaces: Uint8Array, unfinished: (id: number) => boolean = () => false, levelOf: (o: PlacedObject) => number = (o) => o.level ?? 1): { buildings: number; grounds: number } {
  let buildings = 0
  for (const o of objects) if (!unfinished(o.id)) buildings += upkeepAt(o.type, levelOf(o))
  let grounds = 0
  for (const s of surfaces) grounds += UPKEEP_OF.get(s) ?? 0
  return { buildings, grounds }
}

/** What roads, paths and piers cost to keep each day. */
export function waysUpkeep(surfaces: Uint8Array): number {
  let sum = 0
  for (const s of surfaces) if (s === Surface.Road || s === Surface.Path || s === Surface.Pier) sum += UPKEEP_OF.get(s) ?? 0
  return sum
}

/** Half the price back for anything substantial. Clearing plants costs a little. */
export function demolitionRefund(o: PlacedObject): number {
  const def = OBJECT_DEFS[o.type]
  return def.cost >= 500 ? paidFor(o.type, o.level ?? 1) / 2 : -10
}

export const surfaceCost = (s: Surface) => SURFACES[s].cost

/** What came with the land. */
export interface Given {
  /** Buildings, by id. */
  ids: number[]
  /** The middle of the main road from the edge of the map inwards: x, z, x, z. */
  road: number[]
  /** Road tiles laid with it. */
  tiles: number
  /** What its roads, paths and pier would cost to keep each day. */
  upkeep: number
}

/** What falls due at midnight. */
export interface Bills {
  upkeep: number
  wages: number
  /** What the grounds offer members. */
  perks?: number
}

/** Cash, the clock, loans, prices, payroll, trophies and the daily books. The one ledger every part of the estate uses. */
export class EconomyManager {
  state: EconomyState = newEconomy()
  /** Prestige points from what is built. Worked out from the map, so it is not saved. */
  standing = 0
  /** What service buildings and complete departments bring. Also worked out from the map. */
  boost = noBoost()
  /** Price multiplier for food, shopping, beach hire and rooms, raised on tournament days. */
  surge = 1
  /** Extra taken because of the surge since it was last read. */
  surgeTakings = 0
  /** What the bank will lend, set from the value of the estate. */
  credit = 200_000

  capture(): EconomyState {
    return structuredClone(this.state)
  }

  restore(state: EconomyState): void {
    this.state = structuredClone(state)
  }

  /** Whole days since opening. */
  get today(): number {
    return Math.floor(this.state.time)
  }

  /** Time of day in hours, 0 to 24. */
  get hour(): number {
    return (this.state.time % 1) * 24
  }

  /** Everything the club is known for: past successes, buildings and trophies on show. */
  get prestigePoints(): number {
    return this.state.prestige + this.standing + this.state.shelf.filter(Boolean).length * TROPHY_STANDING
  }

  /** Club Prestige from 1 to 5 stars, part guest reviews and part reputation. */
  get stars(): number {
    return 1 + 4 * (0.45 * (this.state.rating / 100) + 0.55 * (1 - Math.exp(-this.prestigePoints / PRESTIGE_SCALE)))
  }

  /** Pay for building work. A negative amount is a refund. */
  build(amount: number): void {
    this.state.cash -= amount
    this.state.spent += amount
    this.state.today.build += amount
  }

  /** Match an undone or redone edit. Money earned since then is kept. */
  rewind(to: EconomyState): void {
    if (to.courseId !== this.state.courseId) this.restore(to)
    else this.build(to.spent - this.state.spent)
  }

  earn(category: Category, amount: number): void {
    this.state.cash += amount
    this.state.today.income[category] += amount
    if (SURGING.includes(category)) this.surgeTakings += amount * (1 - 1 / this.surge)
  }

  /** Money in from the trade and private parties, or back out again. */
  trade(amount: number): void {
    this.state.cash += amount
    this.state.today.trade += amount
  }

  spend(on: 'supplies', amount: number): void {
    this.state.cash -= amount
    this.state.today[on] += amount
  }

  /** Still a building site. A place being built up a level stays open meanwhile. */
  unfinished(id: number): boolean {
    const work = this.state.works[id]
    return work !== undefined && work.from === undefined
  }

  reward(amount: number): void {
    this.state.cash += amount
    this.state.today.rewards += amount
  }

  /** Price level at one place. 1 is the standard price. */
  levelOf(category: Category, placeId = -1): number {
    return this.state.prices[category] * TIER_LEVEL[this.state.tiers[placeId] ?? 'fair']
  }

  priceOf(category: Category, base: number, placeId = -1): number {
    return Math.max(1, Math.round(base * this.levelOf(category, placeId) * (SURGING.includes(category) ? this.surge : 1)))
  }

  setPrice(category: Category, level: number): void {
    this.state.prices[category] = Math.round(Math.min(MAX_PRICE, Math.max(MIN_PRICE, level)) * 10) / 10
  }

  setTier(placeId: number, tier: Tier): void {
    if (tier === 'fair') delete this.state.tiers[placeId]
    else this.state.tiers[placeId] = tier
  }

  conditionOf(id: number): number {
    return this.state.condition[id] ?? PERFECT
  }

  /** Wear something down with a negative amount, or restore it. */
  changeCondition(id: number, amount: number): void {
    const next = Math.min(PERFECT, Math.max(WORN_OUT, this.conditionOf(id) + amount))
    if (next >= PERFECT) delete this.state.condition[id]
    else this.state.condition[id] = next
  }

  get wagesPerDay(): number {
    return Object.entries(this.state.staff).reduce((sum, [role, n]) => sum + WAGES[role as Role] * n, 0) * (1 - this.boost.wages)
  }

  /** Pay a mini-game prize, at most once a day for each event. A better club pays bigger prizes. Returns what was paid. */
  prize(event: string, base: number, prestige: number): number {
    const cash = Math.round(base * (1 + (this.stars - 1) * PRIZE_PER_STAR))
    if (this.state.prizeDays[event] === this.today) return 0
    this.state.prizeDays[event] = this.today
    this.reward(cash)
    this.state.prestige += prestige
    return cash
  }

  /** Record a trophy. Returns true the first time it is won. */
  award(trophy: string): boolean {
    if (this.state.trophies[trophy] !== undefined) return false
    this.state.trophies[trophy] = this.today
    return true
  }

  /** Put a trophy in a place in the Trophy Room, swapping with whatever is there. A null place puts it away. */
  showTrophy(id: string, place: number | null): void {
    const { shelf, trophies } = this.state
    if (!Object.hasOwn(trophies, id) || (place !== null && !(place in shelf))) return
    const from = shelf.indexOf(id)
    if (place === null) {
      if (from >= 0) shelf[from] = null
      return
    }
    const there = shelf[place]
    shelf[place] = id
    if (from >= 0 && from !== place) shelf[from] = there
  }

  borrow(): boolean {
    if (this.state.loan + LOAN_STEP > this.credit) return false
    this.state.loan += LOAN_STEP
    this.state.cash += LOAN_STEP
    return true
  }

  repay(): boolean {
    if (this.state.loan < LOAN_STEP || this.state.cash < LOAN_STEP) return false
    this.state.loan -= LOAN_STEP
    this.state.cash -= LOAN_STEP
    return true
  }

  /** Move the clock. At midnight, take dues, pay upkeep, wages, advertising and interest, close the books and return true. */
  advance(seconds: number, bills: Bills): boolean {
    const s = this.state
    const day = this.today
    s.time += seconds / DAY_SECONDS
    if (this.today === day) return false
    s.today.upkeep += bills.upkeep
    s.today.wages += bills.wages
    s.today.interest += s.loan * LOAN_RATE
    s.today.marketing += marketingPerDay(s.club)
    s.today.dues += duesPerDay(s.club) + clubDay(s.club, bills.perks ?? 0, this.stars, s.rating)
    s.cash += s.today.dues - s.today.marketing - bills.upkeep - bills.wages - s.loan * LOAN_RATE
    s.past.push(s.today)
    if (s.past.length > HISTORY_DAYS) s.past.shift()
    s.today = emptyDay()
    return true
  }

  /** Each departing guest nudges the rating toward their own mood. */
  review(mood: number): void {
    this.state.totalGuests++
    this.state.rating += (mood - this.state.rating) * 0.03
  }
}

// ---- Goals ----

export interface GoalFacts {
  buildings: ReadonlySet<string>
  holes: number
  guests: number
  rooms: number
  reviews: number
  bestProfit: number
  slips: number
  boatVisits: number
  raced: boolean
  staff: number
  stars: number
  matches: number
  slaloms: number
  hunts: number
  shown: number
  eventsHeld: number
  members: number
  value: number
  /** Units the estate made yesterday. */
  made: number
  parties: number
}

export interface Goal {
  id: string
  text: string
  reward: number
  met: (f: GoalFacts) => boolean
}

export const GOALS: Goal[] = [
  { id: 'clubhouse', text: 'Build a Clubhouse so guests can arrive', reward: 10_000, met: (f) => f.buildings.has('clubhouse') },
  { id: 'hole', text: 'Link and open your first golf hole', reward: 5_000, met: (f) => f.holes >= 1 },
  { id: 'guests10', text: 'Have 10 guests on the estate at once', reward: 10_000, met: (f) => f.guests >= 10 },
  { id: 'restaurant', text: 'Open a Clubhouse Bar & Grill', reward: 8_000, met: (f) => f.buildings.has('restaurant') },
  { id: 'staff', text: 'Build a Staff Maintenance Shed and hire someone', reward: 8_000, met: (f) => f.staff >= 1 },
  { id: 'holes3', text: 'Open 3 golf holes', reward: 15_000, met: (f) => f.holes >= 3 },
  { id: 'slip', text: 'Build a pier and a boat slip', reward: 8_000, met: (f) => f.slips >= 1 },
  { id: 'boats5', text: 'Welcome 5 visiting boats', reward: 12_000, met: (f) => f.boatVisits >= 5 },
  { id: 'regatta', text: 'Set out 3 buoys and finish a regatta', reward: 10_000, met: (f) => f.raced },
  { id: 'profit3', text: 'Make $3,000 profit in a day', reward: 15_000, met: (f) => f.bestProfit >= 3_000 },
  { id: 'rooms', text: 'Offer 24 guest rooms', reward: 20_000, met: (f) => f.rooms >= 24 },
  { id: 'match', text: 'Build a court and win a match on it', reward: 12_000, met: (f) => f.matches >= 1 },
  { id: 'slalom', text: 'Finish a jet ski slalom', reward: 10_000, met: (f) => f.slaloms >= 1 },
  { id: 'hunt', text: 'Build a stand or a blind and bring home game', reward: 12_000, met: (f) => f.hunts >= 1 },
  { id: 'trophies', text: 'Put 3 trophies on show in the Trophy Room', reward: 20_000, met: (f) => f.shown >= 3 },
  { id: 'members', text: 'Sign up 25 club members', reward: 15_000, met: (f) => f.members >= 25 },
  { id: 'made', text: 'Grow or make 50 units of your own supplies in a day', reward: 15_000, met: (f) => f.made >= 50 },
  { id: 'party', text: 'Host a private party', reward: 12_000, met: (f) => f.parties >= 1 },
  { id: 'guests60', text: 'Have 60 guests on the estate at once', reward: 30_000, met: (f) => f.guests >= 60 },
  { id: 'stars4', text: 'Reach 4 stars of Club Prestige', reward: 30_000, met: (f) => f.stars >= 4 && f.reviews >= 50 },
  { id: 'holes9', text: 'Open a 9-hole course', reward: 60_000, met: (f) => f.holes >= 9 },
  { id: 'event', text: 'Host a tournament', reward: 20_000, met: (f) => f.eventsHeld >= 1 },
  { id: 'million', text: 'Build an estate worth $1 million', reward: 50_000, met: (f) => f.value >= 1_000_000 },
  { id: 'profit15', text: 'Make $15,000 profit in a day', reward: 100_000, met: (f) => f.bestProfit >= 15_000 },
]

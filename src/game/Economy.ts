import { OBJECT_DEFS, SURFACES, Surface } from './types'
import type { Category, PlacedObject } from './types'

export const DAY_SECONDS = 60
export const START_CASH = 150_000
export const LOAN_STEP = 25_000
export const MAX_LOAN = 200_000
export const LOAN_RATE = 0.003
export const MIN_PRICE = 0.5
export const MAX_PRICE = 2
const HISTORY_DAYS = 30

export const CATEGORIES: Category[] = ['golf', 'food', 'shop', 'leisure', 'rooms', 'marina']

export interface DayRecord {
  income: Record<Category, number>
  upkeep: number
  interest: number
  /** Net building spend. Kept apart from operating profit. */
  build: number
  rewards: number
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
}

export const emptyDay = (): DayRecord => ({ income: { golf: 0, food: 0, shop: 0, leisure: 0, rooms: 0, marina: 0 }, upkeep: 0, interest: 0, build: 0, rewards: 0 })
export const incomeOf = (d: DayRecord) => CATEGORIES.reduce((sum, c) => sum + d.income[c], 0)
/** Operating profit: income less running costs and interest, before building. */
export const profitOf = (d: DayRecord) => incomeOf(d) - d.upkeep - d.interest

export function newEconomy(): EconomyState {
  return {
    courseId: 1 + Math.floor(Math.random() * 1e9),
    cash: START_CASH,
    spent: 0,
    loan: 0,
    time: 0,
    rating: 50,
    totalGuests: 0,
    prestige: 0,
    boatVisits: 0,
    regatta: null,
    prices: { golf: 1, food: 1, shop: 1, leisure: 1, rooms: 1, marina: 1 },
    today: emptyDay(),
    past: [],
    goalsDone: [],
  }
}

/** Daily grounds-keeping cost per tile. */
const TILE_UPKEEP: Partial<Record<Surface, number>> = { [Surface.Fairway]: 2, [Surface.Green]: 6, [Surface.Bunker]: 2, [Surface.Path]: 0.5, [Surface.Pier]: 1 }

export function upkeepPerDay(objects: Iterable<PlacedObject>, surfaces: Uint8Array): { buildings: number; grounds: number } {
  let buildings = 0
  for (const o of objects) buildings += OBJECT_DEFS[o.type].building?.upkeep ?? 0
  let grounds = 0
  for (const s of surfaces) grounds += TILE_UPKEEP[s as Surface] ?? 0
  return { buildings, grounds }
}

/** Half the price back for anything substantial. Clearing plants costs a little. */
export function demolitionRefund(o: PlacedObject): number {
  const def = OBJECT_DEFS[o.type]
  return def.cost >= 500 ? def.cost / 2 : -10
}

export const surfaceCost = (s: Surface) => SURFACES[s].cost

/** Cash, the clock, loans, prices and the daily books. */
export class Economy {
  state: EconomyState = newEconomy()

  capture(): EconomyState {
    return structuredClone(this.state)
  }

  restore(state: EconomyState): void {
    this.state = structuredClone(state)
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
  }

  reward(amount: number): void {
    this.state.cash += amount
    this.state.today.rewards += amount
  }

  priceOf(category: Category, base: number): number {
    return Math.max(1, Math.round(base * this.state.prices[category]))
  }

  setPrice(category: Category, level: number): void {
    this.state.prices[category] = Math.round(Math.min(MAX_PRICE, Math.max(MIN_PRICE, level)) * 10) / 10
  }

  borrow(): boolean {
    if (this.state.loan + LOAN_STEP > MAX_LOAN) return false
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

  /** Move the clock and charge running costs. Returns true when a day ends. */
  advance(seconds: number, dailyUpkeep: number): boolean {
    const s = this.state
    const days = seconds / DAY_SECONDS
    const interest = s.loan * LOAN_RATE * days
    s.cash -= dailyUpkeep * days + interest
    s.today.upkeep += dailyUpkeep * days
    s.today.interest += interest
    const day = Math.floor(s.time)
    s.time += days
    if (Math.floor(s.time) === day) return false
    s.past.push(s.today)
    if (s.past.length > HISTORY_DAYS) s.past.shift()
    s.today = emptyDay()
    return true
  }

  /** Each departing guest nudges the rating toward their own satisfaction. */
  review(satisfaction: number): void {
    this.state.totalGuests++
    this.state.rating += (satisfaction - this.state.rating) * 0.03
  }
}

// ---- Goals ----

export interface GoalFacts {
  buildings: ReadonlySet<string>
  holes: number
  guests: number
  rooms: number
  rating: number
  reviews: number
  bestProfit: number
  slips: number
  boatVisits: number
  raced: boolean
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
  { id: 'restaurant', text: 'Open a Restaurant', reward: 8_000, met: (f) => f.buildings.has('restaurant') },
  { id: 'holes3', text: 'Open 3 golf holes', reward: 15_000, met: (f) => f.holes >= 3 },
  { id: 'slip', text: 'Build a pier and a boat slip', reward: 8_000, met: (f) => f.slips >= 1 },
  { id: 'boats5', text: 'Welcome 5 visiting boats', reward: 12_000, met: (f) => f.boatVisits >= 5 },
  { id: 'regatta', text: 'Set out 3 buoys and finish a regatta', reward: 10_000, met: (f) => f.raced },
  { id: 'profit3', text: 'Make $3,000 profit in a day', reward: 15_000, met: (f) => f.bestProfit >= 3_000 },
  { id: 'rooms', text: 'Offer 24 guest rooms', reward: 20_000, met: (f) => f.rooms >= 24 },
  { id: 'guests60', text: 'Have 60 guests on the estate at once', reward: 30_000, met: (f) => f.guests >= 60 },
  { id: 'stars4', text: 'Reach a 4-star rating', reward: 30_000, met: (f) => f.rating >= 80 && f.reviews >= 50 },
  { id: 'holes9', text: 'Open a 9-hole course', reward: 60_000, met: (f) => f.holes >= 9 },
  { id: 'profit15', text: 'Make $15,000 profit in a day', reward: 100_000, met: (f) => f.bestProfit >= 15_000 },
]

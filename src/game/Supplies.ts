import { GOODS, GRADES, HARVEST, MAKES, SEASON_DAYS, SPOILAGE, STARTING_STOCK, STORAGE, STOREHOUSE_ROOM, STOREHOUSE_SPOILAGE, TRADE_PRICE, USES } from './GameBalanceConfig'
import type { Good } from './GameBalanceConfig'
import { chance } from './Weather'
import type { ObjectType } from './types'

/** What the estate buys in, grows, makes, stores and uses up. Plain functions over plain state. */

export const GOOD_LIST = Object.keys(GOODS) as Good[]
export type Grade = 0 | 1 | 2
/** Days of stock to keep, or 0 to order nothing. */
export type Cover = 0 | 1 | 2 | 3

export interface Flow {
  bought: number
  made: number
  used: number
  sold: number
  lost: number
}

export interface Line {
  stock: number
  cover: Cover
  grade: Grade
  /** Average quality of what is in store: 0 basic, 1 standard, 2 fine. */
  quality: number
  /** Running average of what a day uses. */
  pace: number
  /** Sell what the estate makes and cannot use. */
  sell: boolean
  today: Flow
  yesterday: Flow
  /** Times today that somebody asked and there was none. */
  short: number
}

export interface SupplyState {
  lines: Record<Good, Line>
  /** The last day a delivery came. */
  delivered: number
}

const noFlow = (): Flow => ({ bought: 0, made: 0, used: 0, sold: 0, lost: 0 })

export const newLine = (good: Good): Line => ({ stock: STARTING_STOCK[good], cover: 2, grade: 1, quality: 1, pace: 0, sell: true, today: noFlow(), yesterday: noFlow(), short: 0 })
export const newSupplies = (): SupplyState => ({ lines: Object.fromEntries(GOOD_LIST.map((g) => [g, newLine(g)])) as Record<Good, Line>, delivered: 0 })

/** The market price of a standard unit today. It drifts from day to day and with the seasons. */
export function marketPrice(good: Good, day: number): number {
  const { price, season } = GOODS[good]
  const salt = 20 + GOOD_LIST.indexOf(good)
  // Two slow waves and a little noise, all fixed by the day.
  const drift = Math.sin(day / 3.1 + salt * 1.7) * 0.1 + Math.sin(day / 7.3 + salt) * 0.08 + (chance(day, salt) - 0.5) * 0.08
  return price * (1 + drift) * season[Math.floor(day / SEASON_DAYS) % 4]
}

/** Room for each good. `extra` comes from other stores. */
export function storageOf(types: readonly ObjectType[], extra = 0): number {
  return STORAGE + types.filter((t) => t === 'storehouse').length * STOREHOUSE_ROOM + extra
}

/** Best guess at what a day will use: recent days, or a fresh estimate for a place that has just opened. */
export function expectedUse(line: Line, good: Good, types: readonly ObjectType[]): number {
  let guess = 0
  for (const t of types) guess += (USES[t]?.[good] ?? 0) * 6
  return Math.max(line.pace, line.pace ? 0 : guess)
}

export interface Delivery {
  cost: number
  items: { good: Good; amount: number }[]
}

/** Bring each line up to the cover asked for. Deliveries stop where the money does. `rate` is a surcharge for a rushed order. */
export function deliver(s: SupplyState, types: readonly ObjectType[], day: number, cash: number, extra: Partial<Record<Good, number>> = {}, rate = 1, more = 0): Delivery {
  const room = storageOf(types, more)
  const out: Delivery = { cost: 0, items: [] }
  for (const good of GOOD_LIST) {
    const line = s.lines[good]
    const unit = marketPrice(good, day) * GRADES[line.grade].cost * rate
    const goal = Math.min(room, expectedUse(line, good, types) * line.cover * 1.15 + (line.cover ? (extra[good] ?? 0) : 0))
    const amount = Math.min(Math.ceil(goal - line.stock), Math.floor(Math.max(0, cash - out.cost) / unit))
    if (amount < 1) continue
    receive(line, amount, line.grade)
    line.today.bought += amount
    out.cost += amount * unit
    out.items.push({ good, amount })
  }
  s.delivered = day
  return out
}

/** Put standard goods in store without paying for them. */
export const stockUp = (s: SupplyState, good: Good, amount: number) => receive(s.lines[good], amount, 1)

function receive(line: Line, amount: number, quality: number): void {
  line.quality = (line.quality * line.stock + quality * amount) / Math.max(1e-6, line.stock + amount)
  line.stock += amount
}

/** Use what one visit needs. Returns the good that ran out, or null, with how fine it was. Only looks when `take` is false. */
export function serve(s: SupplyState, type: ObjectType, take = true): { missing: Good | null; quality: number } {
  const needs = Object.entries(USES[type] ?? {}) as [Good, number][]
  for (const [good, amount] of needs) {
    if (s.lines[good].stock >= amount) continue
    s.lines[good].short++
    return { missing: good, quality: 0 }
  }
  let quality = 0
  for (const [good, amount] of needs) {
    const line = s.lines[good]
    if (take) {
      line.stock -= amount
      line.today.used += amount
    }
    quality += line.quality / needs.length
  }
  return { missing: null, quality: needs.length ? quality : 1 }
}

export interface Maker {
  type: ObjectType
  /** 0 to 1, from its condition. */
  health: number
  /** Output against a building at its first level. */
  scale?: number
}

/** Why a maker is not at full output, or null. */
export function troubleOf(s: SupplyState, maker: Maker, types: readonly ObjectType[], day: number, more = 0): string | null {
  const recipe = MAKES[maker.type]
  if (!recipe) return null
  if (s.lines[recipe.good].stock >= storageOf(types, more)) return 'Storage is full. Build a Storehouse or sell the extra'
  if (recipe.from && s.lines[recipe.from].stock < 1) return `Out of ${GOODS[recipe.from].name.toLowerCase()}`
  if (maker.health < 0.6) return recipe.outdoors ? 'Overgrown. An Estate Hand would put it right' : 'In poor condition'
  const season = Math.floor(day / SEASON_DAYS) % 4
  if (recipe.outdoors && HARVEST[season] < 0.6) return 'Little grows in winter'
  return null
}

/** Units a day at present. */
export function outputOf(maker: Maker, day: number, wet = 0): number {
  const recipe = MAKES[maker.type]
  if (!recipe) return 0
  const season = Math.floor(day / SEASON_DAYS) % 4
  return recipe.rate * maker.health * (maker.scale ?? 1) * (recipe.outdoors ? HARVEST[season] * (1 + wet * 0.2) : 1)
}

/** Grow and make things for part of a day. */
export function produce(s: SupplyState, makers: readonly Maker[], types: readonly ObjectType[], day: number, part: number, wet: number, more = 0): void {
  const room = storageOf(types, more)
  for (const maker of makers) {
    const recipe = MAKES[maker.type]
    if (!recipe) continue
    const line = s.lines[recipe.good]
    let amount = Math.min(outputOf(maker, day, wet) * part, Math.max(0, room - line.stock))
    if (recipe.from) {
      const source = s.lines[recipe.from]
      amount = Math.min(amount, source.stock)
      source.stock -= amount
      source.today.used += amount
    }
    if (amount <= 0) continue
    receive(line, amount, 2)
    line.today.made += amount
  }
}

/** Close the day: food goes off, extras go to market and the averages move. Returns what the market paid. */
export function closeDay(s: SupplyState, types: readonly ObjectType[], day: number): number {
  let takings = 0
  const cold = types.includes('storehouse') ? STOREHOUSE_SPOILAGE : 1
  for (const good of GOOD_LIST) {
    const line = s.lines[good]
    const lost = line.stock * SPOILAGE[good] * cold
    line.stock -= lost
    line.today.lost += lost
    line.pace = line.pace ? line.pace + (line.today.used - line.pace) * 0.4 : line.today.used
    // Only home-made goods are sold on, and never the stock the estate is about to need.
    const extra = line.stock - line.pace * Math.max(2, line.cover) * 1.15
    if (line.sell && line.today.made > 0 && extra >= 1) {
      const sold = Math.min(extra, line.today.made)
      line.stock -= sold
      line.today.sold += sold
      takings += sold * marketPrice(good, day) * (0.8 + line.quality * 0.2) * TRADE_PRICE
    }
    line.yesterday = line.today
    line.today = noFlow()
    line.short = 0
  }
  return takings
}

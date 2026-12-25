import { CATALOG_TYPES, catalogEntry } from './catalog'
import type { Dept, Part, Spot } from './catalog'
import { WORK_UPKEEP } from './GameBalanceConfig'
import { OBJECT_DEFS } from './types'
import type { BuildingDef, ObjectType } from './types'

/** Building up: what each level costs, needs and brings. Plain functions over plain data. */

export const LEVEL_NAMES = ['', 'Classic', 'Superior', 'Deluxe', 'Grand', 'Royal']

/** Share of the first price paid to reach each level, and what the place is then worth against a new one. Running costs keep pace with price times capacity. */
const STEPS = [
  { cost: 0, stars: 0, price: 1, capacity: 1, upkeep: 1, draw: 1, standing: 1, effect: 1 },
  { cost: 0, stars: 0, price: 1, capacity: 1, upkeep: 1, draw: 1, standing: 1, effect: 1 },
  { cost: 0.7, stars: 0, price: 1.25, capacity: 1.35, upkeep: 1.5, draw: 1.4, standing: 1.8, effect: 1.5 },
  { cost: 1.2, stars: 2.4, price: 1.6, capacity: 1.8, upkeep: 2.6, draw: 1.9, standing: 3, effect: 2 },
  { cost: 2, stars: 3.2, price: 2.1, capacity: 2.3, upkeep: 4.5, draw: 2.5, standing: 4.8, effect: 2.5 },
  { cost: 3.4, stars: 4, price: 3, capacity: 3, upkeep: 8.5, draw: 3.4, standing: 7.5, effect: 3 },
]

/** First buildings that can be built up too. */
const CORE_TOPS: Partial<Record<ObjectType, number>> = { clubhouse: 5, hotel: 5, lodge: 5, villa: 5, yachtclub: 5, racketclub: 5, spa: 5, restaurant: 3, cottage: 3, proshop: 3, winery: 3 }

export const topLevel = (type: ObjectType): number => catalogEntry(type)?.top ?? CORE_TOPS[type] ?? 1
/** Stars of Club Prestige needed for a level. */
export const levelStars = (level: number): number => STEPS[level].stars
export const effectAt = (level: number): number => STEPS[level].effect

/** Price of going up to a level from the one below. */
export const upgradeCost = (type: ObjectType, to: number): number => Math.round((OBJECT_DEFS[type].cost * STEPS[to].cost) / 500) * 500

/** Everything ever paid for a building at this level. */
export function paidFor(type: ObjectType, level: number): number {
  let sum = OBJECT_DEFS[type].cost
  for (let l = 2; l <= level; l++) sum += upgradeCost(type, l)
  return sum
}

const terms = new Map<string, BuildingDef | undefined>()

/** How a building trades at a level. */
export function termsAt(type: ObjectType, level: number): BuildingDef | undefined {
  const def = OBJECT_DEFS[type].building
  if (!def || level <= 1) return def
  const key = `${type}/${level}`
  if (!terms.has(key)) {
    const s = STEPS[level]
    // A court is still one court, however grand its stands.
    const fixed = catalogEntry(type)?.rally !== undefined
    terms.set(key, { ...def, price: Math.round(def.price * s.price), capacity: fixed ? def.capacity : Math.round(def.capacity * s.capacity), upkeep: Math.round(def.upkeep * s.upkeep), draw: def.draw * s.draw })
  }
  return terms.get(key)
}

export const standingAt = (type: ObjectType, level: number): number => (OBJECT_DEFS[type].standing ?? 0) * STEPS[level].standing
export const upkeepAt = (type: ObjectType, level: number): number => termsAt(type, level)?.upkeep ?? (WORK_UPKEEP[type] ?? 0) * STEPS[level].upkeep

// ---- Departments ----

const CORE_PLACES: [Dept, Part, ObjectType[]][] = [
  ['golf', 'play', ['tee', 'pin']], ['golf', 'dine', ['clubhouse', 'restaurant']], ['golf', 'shop', ['proshop']],
  ['resort', 'stay', ['hotel', 'cottage', 'villa']], ['resort', 'play', ['pool', 'spa']], ['resort', 'service', ['shed']],
  ['marina', 'play', ['slipsmall', 'slipmedium', 'slipsuper']], ['marina', 'dine', ['yachtclub']], ['marina', 'service', ['fueldock']],
  ['racket', 'play', ['tennis', 'tennisgrass', 'tennisclay', 'padel']], ['racket', 'dine', ['racketclub']],
  ['beach', 'play', ['cabana', 'volleyball', 'watershack']], ['beach', 'dine', ['beachbar']],
  ['hunting', 'stay', ['lodge']], ['hunting', 'play', ['treestand', 'duckblind', 'clays']], ['hunting', 'service', ['feeder']],
  ['farm', 'service', ['garden', 'vineyard', 'laundry', 'storehouse']], ['farm', 'dine', ['winery']],
]
const PLACES = new Map<ObjectType, { dept: Dept; part: Part }>(CORE_PLACES.flatMap(([dept, part, types]) => types.map((t): [ObjectType, { dept: Dept; part: Part }] => [t, { dept, part }])))
for (const type of CATALOG_TYPES) {
  const { dept, part } = catalogEntry(type)!
  PLACES.set(type, { dept, part })
}

/** Which department a building belongs to, and which side of it. */
export const placeOf = (type: ObjectType): { dept: Dept; part: Part } | undefined => PLACES.get(type)

/** Where guests play each other: along the court, then across, in tiles from the centre. */
const CORE_COURTS: Partial<Record<ObjectType, [number, number]>> = { tennis: [1.5, 0.75], tennisgrass: [1.5, 0.75], tennisclay: [1.5, 0.75], padel: [1.25, 0.72], volleyball: [1.25, 0.8] }
export const courtHalf = (type: ObjectType): [number, number] | undefined => catalogEntry(type)?.rally ?? CORE_COURTS[type]
export const isHunt = (type: ObjectType): boolean => type === 'treestand' || type === 'duckblind' || catalogEntry(type)?.hunts === true
export const isRide = (type: ObjectType): boolean => type === 'watershack' || catalogEntry(type)?.ride === true
export const spotsOf = (type: ObjectType): readonly Spot[] | undefined => catalogEntry(type)?.spots

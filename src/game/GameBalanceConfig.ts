import { CATALOG_TYPES, catalogEntry } from './catalog'
import type { CatalogType, Entry } from './catalog'
import type { BoatKind } from './MarinaManager'
import type { Archetype, CoreType, Need, ObjectType, Role, SlipType } from './types'

/**
 * Every number that sets the pace of the game: prices, wages, wear, needs and prizes.
 * Money is in dollars. The catalogue is the only thing imported here besides types, so any file can use this one.
 */

/** One fact from every catalogue entry that has it. */
function listed<T>(read: (e: Entry) => T | undefined): Partial<Record<CatalogType, T>> {
  return Object.fromEntries(CATALOG_TYPES.flatMap((t) => {
    const value = read(catalogEntry(t)!)
    return value === undefined ? [] : [[t, value]]
  })) as Partial<Record<CatalogType, T>>
}

// ---- Opening position and the bank ----

export const START_CASH = 75_000
/** Real seconds in a game day at normal speed. */
export const DAY_SECONDS = 120
/** New estates open at seven in the morning. */
export const OPENING_HOUR = 7
export const LOAN_STEP = 25_000
/** The bank never goes past this. Credit starts at $200,000 and grows with the value of the estate. */
export const MAX_LOAN = 2_000_000
/** Share of the estate's value the bank will lend. */
export const CREDIT_SHARE = 0.4
/** Days of average profit counted in the value of the estate. */
export const PROFIT_DAYS = 30
export const LOAN_RATE = 0.003
export const MIN_PRICE = 0.5
export const MAX_PRICE = 2

// ---- The calendar. Each multiplies arrivals, and each averages about 1. ----

export type Audience = 'golf' | 'holiday' | 'sport'
/** Day 1 is a Friday. */
export const WEEK = [
  { name: 'Fri', pull: 1.08 }, { name: 'Sat', pull: 1.2 }, { name: 'Sun', pull: 1.12 }, { name: 'Mon', pull: 0.88 }, { name: 'Tue', pull: 0.86 }, { name: 'Wed', pull: 0.9 }, { name: 'Thu', pull: 0.96 },
]
export const SEASON_DAYS = 10
export const SEASONS: { name: string; pull: Record<Audience, number> }[] = [
  { name: 'Spring', pull: { golf: 1.05, holiday: 1, sport: 0.9 } },
  { name: 'Summer', pull: { golf: 1.1, holiday: 1.25, sport: 0.75 } },
  { name: 'Autumn', pull: { golf: 1.05, holiday: 0.95, sport: 1.4 } },
  { name: 'Winter', pull: { golf: 0.8, holiday: 0.8, sport: 0.95 } },
]

// ---- Members ----

/** Daily dues at the standard level, and what a new member pays to join. */
export const DUES = 24
export const JOINING_FEE = 400
/** What each thing adds to a membership. Every golf hole counts 1. */
export const PERKS: Partial<Record<ObjectType, number>> = {
  clubhouse: 1, restaurant: 0.8, proshop: 0.4, pool: 1, spa: 1.2, yachtclub: 1.5, racketclub: 1, tennis: 0.4, tennisgrass: 0.8, tennisclay: 0.6, padel: 0.6, watershack: 0.5, lodge: 0.8, clays: 0.5,
  ...listed((e) => (e.def.building ? e.perk : undefined)),
}
export const MEMBERS_PER_PERK = 5

// ---- Advertising ----

/** Daily cost with no, some or heavy spending. */
export const CAMPAIGNS: Record<Audience, { name: string; reaches: string; cost: [number, number, number] }> = {
  golf: { name: 'Golf and club press', reaches: 'Golfers, players and new members', cost: [0, 120, 350] },
  holiday: { name: 'Travel magazines', reaches: 'Holiday guests', cost: [0, 140, 400] },
  sport: { name: 'Yachting and field sports', reaches: 'Hunters and visiting boats', cost: [0, 100, 300] },
}
/** Extra arrivals from an audience that knows the club as well as it can. */
export const AWARENESS_LIFT = 0.35

// ---- Building ----

/** Price to lay one tile. */
export const SURFACE_COST = { Grass: 10, Fairway: 40, Green: 120, Rough: 15, Bunker: 80, Beach: 10, Path: 25, Pier: 150, CartPath: 45, Dirt: 10, Road: 70, Sidewalk: 30, BikeLane: 40 }
/** Moving one tile of earth by one unit of height. */
export const EARTH_COST = 10
export const DREDGE_COST = 20
/** Daily running cost of places guests do not pay to visit. */
export const WORK_UPKEEP: Partial<Record<ObjectType, number>> = { garden: 60, vineyard: 60, laundry: 90, storehouse: 30, ...listed((e) => e.upkeep) }
/** Daily cost of a driver and fuel for each shuttle. */
export const SHUTTLE_COST = 120
/** Daily grounds-keeping cost per tile. */
export const TILE_UPKEEP = { Fairway: 2, Green: 6, Bunker: 2, Path: 0.5, Pier: 1, CartPath: 0.8, Road: 1, Sidewalk: 0.5, BikeLane: 0.6 }

export const COST: Record<CoreType, number> = {
  tee: 2_500,
  pin: 1_500,
  pine: 60,
  palm: 80,
  oak: 90,
  cactus: 70,
  flowers: 150,
  shrub: 30,
  grasses: 15,
  boulder: 50,
  wildflowers: 35,
  bench: 120,
  lantern: 140,
  topiary: 180,
  urn: 160,
  statue: 900,
  fountain: 5_000,
  gate: 3_000,
  shed: 6_000,
  clubhouse: 28_000,
  proshop: 17_000,
  restaurant: 30_000,
  beachbar: 15_000,
  hotel: 130_000,
  cottage: 28_000,
  villa: 110_000,
  pool: 30_000,
  spa: 52_000,
  yachtclub: 70_000,
  tennis: 14_000,
  tennisgrass: 30_000,
  tennisclay: 20_000,
  padel: 17_000,
  racketclub: 28_000,
  cabana: 4_500,
  volleyball: 8_000,
  watershack: 24_000,
  slalom: 400,
  ramp: 1_500,
  lodge: 75_000,
  treestand: 7_000,
  duckblind: 7_500,
  clays: 20_000,
  feeder: 800,
  slipsmall: 4_500,
  slipmedium: 13_000,
  slipsuper: 65_000,
  fueldock: 14_000,
  buoy: 200,
  garden: 9_000,
  vineyard: 12_000,
  winery: 26_000,
  laundry: 12_000,
  storehouse: 8_000,
}

/** Club Prestige points each building is worth while it stands. */
export const STANDING = {
  gate: 4,
  clubhouse: 10,
  proshop: 6,
  restaurant: 6,
  beachbar: 2,
  hotel: 12,
  cottage: 4,
  villa: 26,
  pool: 6,
  spa: 14,
  yachtclub: 18,
  tennis: 4,
  tennisgrass: 12,
  tennisclay: 8,
  padel: 7,
  racketclub: 12,
  cabana: 1,
  volleyball: 2,
  watershack: 5,
  lodge: 14,
  treestand: 1,
  duckblind: 1,
  clays: 5,
  garden: 2,
  vineyard: 5,
  winery: 10,
}

/**
 * How each building trades. Price is per visit, or per night for rooms, at the standard level.
 * Upkeep is per day, stay is in seconds, and draw is extra arrivals a day at an average rating.
 */
export const TRADE = {
  clubhouse: { price: 18, upkeep: 350, capacity: 14, stay: 8, draw: 4 },
  proshop: { price: 55, upkeep: 120, capacity: 6, stay: 6, draw: 1 },
  restaurant: { price: 48, upkeep: 320, capacity: 16, stay: 12, draw: 3 },
  beachbar: { price: 22, upkeep: 90, capacity: 8, stay: 7, draw: 2 },
  hotel: { price: 190, upkeep: 900, capacity: 24, stay: 14, draw: 9 },
  cottage: { price: 260, upkeep: 130, capacity: 3, stay: 14, draw: 1 },
  villa: { price: 620, upkeep: 420, capacity: 4, stay: 14, draw: 1 },
  pool: { price: 25, upkeep: 180, capacity: 18, stay: 14, draw: 5 },
  spa: { price: 110, upkeep: 380, capacity: 8, stay: 14, draw: 4 },
  yachtclub: { price: 65, upkeep: 420, capacity: 14, stay: 10, draw: 4 },
  tennis: { price: 40, upkeep: 80, capacity: 4, stay: 18, draw: 3 },
  tennisgrass: { price: 60, upkeep: 170, capacity: 4, stay: 18, draw: 4 },
  tennisclay: { price: 50, upkeep: 110, capacity: 4, stay: 18, draw: 3 },
  padel: { price: 45, upkeep: 90, capacity: 4, stay: 18, draw: 4 },
  racketclub: { price: 24, upkeep: 160, capacity: 8, stay: 7, draw: 2 },
  cabana: { price: 32, upkeep: 20, capacity: 2, stay: 14, draw: 1 },
  volleyball: { price: 12, upkeep: 30, capacity: 4, stay: 14, draw: 2 },
  watershack: { price: 65, upkeep: 150, capacity: 6, stay: 22, draw: 4 },
  lodge: { price: 240, upkeep: 380, capacity: 10, stay: 14, draw: 0 },
  treestand: { price: 360, upkeep: 20, capacity: 1, stay: 18, draw: 0 },
  duckblind: { price: 290, upkeep: 20, capacity: 2, stay: 18, draw: 0 },
  clays: { price: 70, upkeep: 90, capacity: 3, stay: 12, draw: 0 },
  winery: { price: 38, upkeep: 160, capacity: 8, stay: 10, draw: 3 },
}

/** Price settings for a single building, tee or slip. */
export const TIER_LEVEL = { low: 0.7, fair: 1, luxury: 1.45 }

/** Green fee for a hole of this quality, 0 to 100, in perfect condition. */
export const greenFee = (quality: number) => 30 + quality * 0.75
/** Court fees with a Racket Club Pavilion open, against without. */
export const PAVILION_FEE = 1.5
export const CLINIC_FEE = 35
/** Extra excursion fee when a guide comes along. */
export const GUIDED_FEE = 1.4

// ---- Staff ----

export const WAGES: Record<Role, number> = { groundskeeper: 130, housekeeper: 120, dockhand: 140, pro: 220, guide: 200, grower: 120 }
/** Staff in one team: enough for a small resort, then one more for every so many places that need care. */
export const TEAM = { base: 12, free: 100, each: 12, most: 40 }
export const teamLimit = (cared: number): number => Math.min(TEAM.most, TEAM.base + Math.floor(Math.max(0, cared - TEAM.free) / TEAM.each))

// ---- Wear and care. Condition runs from 100 down to WORN_OUT. ----

export const PERFECT = 100
export const WORN_OUT = 20
/** Points lost per day with no use, by who looks after it. */
export const DAILY_WEAR: Record<Role, number> = { groundskeeper: 16, housekeeper: 9, dockhand: 8, pro: 0, guide: 14, grower: 22 }
/** Points lost per visit. */
export const VISIT_WEAR = { hole: 0.5, court: 1.6, grassCourt: 3, clayCourt: 2.4, checkout: 5, other: 0.25, hunting: 4 }
/** Guests notice below this. */
export const SHABBY = 60
/** Staff leave anything above this alone. */
export const GOOD_ENOUGH = 88

// ---- Guests ----

/** Guests on the estate at once: a share of all it has room for, in beds, tables, holes and courts. */
export const CROWD = { least: 220, share: 1 / 3, most: 1600 }
export const crowdLimit = (places: number): number => Math.round(Math.min(CROWD.most, Math.max(CROWD.least, places * CROWD.share)))
/** Tiles per second. Paths are half as fast again as grass, and carts are quicker still. */
export const WALK_SPEED = { grass: 1.6, path: 2.4, cart: 3.5, bike: 5 }
/** Points lost per second. Walking adds a little to energy. */
export const NEED_DECAY: Record<Need, number> = { energy: 0.22, hunger: 0.42, fun: 0.4 }
export const WALK_FATIGUE = 0.14
export const WALLETS: Record<Archetype, [number, number]> = {
  member: [350, 900], yachter: [1500, 4000], vacationer: [450, 1100], outdoorsman: [1100, 2400], spectator: [220, 600], athlete: [250, 600],
}
/** Stars of Club Prestige before superyachts will call. */
export const SUPERYACHT_STARS = 2.5
/** Below this, Yachting VIPs find the place beneath them. */
export const VIP_STARS = 2.2

// ---- Marina ----

interface SlipTerms {
  visitors: BoatKind[]
  /** The boat a player can buy and keep here. */
  own: BoatKind
  ownCost: number
  rent: number
  fuel: number
  prestige: number
  /** Daily membership fee once there is a Yacht Club. */
  membership: number
}

export const SLIP_TERMS: Record<SlipType, SlipTerms> = {
  slipsmall: { visitors: ['dinghy'], own: 'dinghy', ownCost: 4_000, rent: 90, fuel: 0, prestige: 0.2, membership: 40 },
  slipmedium: { visitors: ['sailboat', 'cruiser'], own: 'sailboat', ownCost: 18_000, rent: 260, fuel: 110, prestige: 0.5, membership: 130 },
  slipsuper: { visitors: ['superyacht'], own: 'sloop', ownCost: 85_000, rent: 1_300, fuel: 600, prestige: 1.8, membership: 500 },
}
/** Each dockhand's effect on turnaround speed and on the prestige of a visit. */
export const DOCKHAND_SPEED = 0.25
export const DOCKHAND_PRESTIGE = 0.12

// ---- Prestige ----

/** Points for each trophy on display. */
export const TROPHY_STANDING = 7
/** Points at which reputation is about two thirds of the way to its ceiling. */
export const PRESTIGE_SCALE = 130

// ---- Mini-game prizes, each paid once a day ----

export type PrizeEvent = 'golf' | 'match' | 'slalom' | 'hunt' | 'clays'
export const PRIZES: Record<PrizeEvent, { cash: number; prestige: number }> = {
  golf: { cash: 600, prestige: 2 },
  match: { cash: 900, prestige: 4 },
  slalom: { cash: 700, prestige: 3 },
  hunt: { cash: 350, prestige: 1.5 },
  clays: { cash: 500, prestige: 2 },
}
/** Share of a prize for each medal. */
export const MEDAL_SHARE = { gold: 1, silver: 0.6, bronze: 0.3 }
/** Prize money grows with Club Prestige: this much more per star above the first. */
export const PRIZE_PER_STAR = 0.35
/** Regatta prize per tile of course, for gold. */
export const REGATTA_PER_TILE = 45
export const REGATTA_MAX_TILES = 120
export const REGATTA_PRESTIGE = 5

// ---- Tournaments ----

export interface TierTerms {
  name: string
  /** Promotion and prize purse, paid when booking. */
  fee: number
  purse: number
  /** Extra arrivals over the day. */
  spectators: number
  athletes: number
  ticket: number
  prestige: number
  /** Stars of Club Prestige needed to attract this field. */
  stars: number
  /** Skill of the rivals, 0 to 1. */
  skill: number
}

export type EventTier = 'mixer' | 'open' | 'proam'
export const EVENT_TIERS: Record<EventTier, TierTerms> = {
  mixer: { name: 'Club Mixer', fee: 3_500, purse: 3_000, spectators: 45, athletes: 8, ticket: 35, prestige: 6, stars: 1, skill: 0.35 },
  open: { name: 'Regional Open', fee: 12_000, purse: 12_000, spectators: 110, athletes: 16, ticket: 65, prestige: 15, stars: 2.4, skill: 0.6 },
  proam: { name: 'International Pro-Am', fee: 35_000, purse: 40_000, spectators: 200, athletes: 26, ticket: 120, prestige: 35, stars: 3.6, skill: 0.85 },
}
export const EVENT_HOURS = { start: 8, end: 18 }
export const EVENT_CONDITION = 75
/** Price multiplier on food, shopping, beach hire and rooms during an event. */
export const SURGE = 1.5
export const EVENT_WEAR = 2.2
/** Share of the purse for first, second and third. */
export const PURSE_SHARE = [1, 0.4, 0.2]
export const PLACE_PRESTIGE = [1, 0.5, 0.25]
/** Prestige lost by an event that averages below EVENT_CONDITION. */
export const SHABBY_EVENT_PENALTY = 5

// ---- Supplies ----

export type Good = 'food' | 'wine' | 'grapes' | 'linen' | 'gear' | 'turf' | 'fuel'
/** Price of a standard unit, and how it moves in spring, summer, autumn and winter. */
export const GOODS: Record<Good, { name: string; unit: string; price: number; season: [number, number, number, number] }> = {
  food: { name: 'Fresh food', unit: 'crates', price: 7, season: [1.02, 0.9, 0.95, 1.2] },
  wine: { name: 'Wine and bar', unit: 'cases', price: 15, season: [1, 1.08, 0.94, 1.04] },
  grapes: { name: 'Grapes', unit: 'baskets', price: 5, season: [1.2, 1.05, 0.75, 1.4] },
  linen: { name: 'Linen and toiletries', unit: 'bundles', price: 6, season: [1, 1.06, 1, 0.96] },
  gear: { name: 'Shop stock', unit: 'boxes', price: 18, season: [1.04, 1.04, 0.98, 0.94] },
  turf: { name: 'Seed, sand and feed', unit: 'sacks', price: 8, season: [1.12, 1.05, 0.95, 0.85] },
  fuel: { name: 'Fuel', unit: 'drums', price: 24, season: [1, 1.12, 0.98, 1.06] },
}
/** Supplier grades: what they cost, and what a guest makes of them. */
export const GRADES: { name: string; cost: number; mood: number }[] = [
  { name: 'Basic', cost: 0.85, mood: -3 }, { name: 'Standard', cost: 1, mood: 0 }, { name: 'Fine', cost: 1.3, mood: 4 },
]
/** Used by one visit, one night, one round of golf or one refuelling. */
export const USES: Partial<Record<ObjectType, Partial<Record<Good, number>>>> = {
  clubhouse: { food: 0.4, wine: 0.15 },
  restaurant: { food: 1.1, wine: 0.45 },
  beachbar: { food: 0.35, wine: 0.3 },
  yachtclub: { food: 1, wine: 0.8 },
  racketclub: { food: 0.5 },
  winery: { wine: 0.5, food: 0.3 },
  hotel: { linen: 2.5, food: 1 },
  cottage: { linen: 3, food: 1 },
  villa: { linen: 6, food: 3, wine: 2 },
  lodge: { linen: 2.5, food: 2, wine: 0.5 },
  spa: { linen: 2, gear: 0.4 },
  pool: { linen: 0.7 },
  cabana: { linen: 0.7 },
  proshop: { gear: 1 },
  tennis: { gear: 0.2 }, tennisclay: { gear: 0.2 }, tennisgrass: { gear: 0.2, turf: 0.5 }, padel: { gear: 0.25 },
  clays: { gear: 0.6 },
  tee: { turf: 0.7 },
  watershack: { fuel: 0.35 },
  fueldock: { fuel: 2.2 },
  ...listed((e) => e.uses),
}
export const STARTING_STOCK: Record<Good, number> = { food: 40, wine: 15, grapes: 0, linen: 25, gear: 10, turf: 40, fuel: 6 }
/** A new building comes with supplies for this many visits. */
export const OPENING_VISITS = 10
/** Units of each good the estate can hold without a Storehouse, and what each Storehouse adds. */
export const STORAGE = 150
export const STOREHOUSE_ROOM = 350
/** Share lost each night. */
export const SPOILAGE: Record<Good, number> = { food: 0.14, wine: 0, grapes: 0.06, linen: 0.02, gear: 0, turf: 0, fuel: 0 }
export const STOREHOUSE_SPOILAGE = 0.35
/** Share of the market price paid for what the estate sells on. */
export const TRADE_PRICE = 0.75
/** What the estate can grow and make, in units a day in perfect condition. */
export const MAKES: Partial<Record<ObjectType, { good: Good; rate: number; from?: Good; outdoors?: boolean }>> = {
  garden: { good: 'food', rate: 70, outdoors: true },
  vineyard: { good: 'grapes', rate: 55, outdoors: true },
  winery: { good: 'wine', rate: 60, from: 'grapes' },
  laundry: { good: 'linen', rate: 90 },
  ...listed((e) => e.makes),
}
/** Growth in spring, summer, autumn and winter. */
export const HARVEST = [1, 1.2, 1.35, 0.35]
/** The delivery truck comes at this hour. */
export const DELIVERY_HOUR = 6
/** Price of a special delivery, against the morning truck. */
export const EXPRESS = 1.25

// ---- Building work ----

/** Hours on site: a fixed start plus an hour for every so many dollars, up to a limit. */
export const WORKS = { cheapest: 2_500, start: 2, dollarsPerHour: 7_000, longest: 30 }
/** Extra share of the price to have a crew finish today. */
export const RUSH = 0.25

// ---- Standing of the club ----

/** Best star rating ever reached decides what may be built. It is never lost. */
export const RANKS: { name: string; stars: number; opens: ObjectType[] }[] = [
  { name: 'Country Club', stars: 0, opens: [] },
  { name: 'Resort', stars: 2.1, opens: ['hotel', 'spa', 'yachtclub', 'lodge', 'winery', 'racketclub'] },
  { name: 'Grand Resort', stars: 2.7, opens: ['villa', 'slipsuper', 'tennisgrass'] },
  { name: 'Grand Estate', stars: 4, opens: [] },
]

// ---- Bookings ----

export type PartyKind = 'wedding' | 'retreat' | 'dinner' | 'wine'
/** Private parties. Goods are needed on the day, and the fee is paid then. */
export const PARTIES: Record<PartyKind, { name: string; needs: ObjectType[]; goods: Partial<Record<Good, number>>; fee: number; prestige: number; stars: number }> = {
  dinner: { name: 'Charity dinner', needs: ['restaurant'], goods: { food: 45, wine: 18 }, fee: 2_200, prestige: 3, stars: 1 },
  retreat: { name: 'Company retreat', needs: ['clubhouse', 'hotel'], goods: { food: 60, linen: 60, wine: 15 }, fee: 4_200, prestige: 4, stars: 2.2 },
  wedding: { name: 'Wedding party', needs: ['restaurant', 'fountain'], goods: { food: 80, wine: 45, linen: 40 }, fee: 6_500, prestige: 8, stars: 2.4 },
  wine: { name: 'Hotel group wine order', needs: ['winery'], goods: { wine: 80 }, fee: 2_100, prestige: 2, stars: 1 },
}
/** Share of the fee paid back for letting a party down. */
export const PARTY_PENALTY = 0.3

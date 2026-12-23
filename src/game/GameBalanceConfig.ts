import type { BoatKind } from './MarinaManager'
import type { Archetype, Need, ObjectType, Role, SlipType } from './types'

/**
 * Every number that sets the pace of the game: prices, wages, wear, needs and prizes.
 * Money is in dollars. Imports here are types only, so any file can use this one.
 */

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
export const SURFACE_COST = { Grass: 10, Fairway: 40, Green: 120, Rough: 15, Bunker: 80, Beach: 10, Path: 25, Pier: 150, CartPath: 45 }
/** Moving one tile of earth by one unit of height. */
export const EARTH_COST = 10
export const DREDGE_COST = 20
/** Daily grounds-keeping cost per tile. */
export const TILE_UPKEEP = { Fairway: 2, Green: 6, Bunker: 2, Path: 0.5, Pier: 1, CartPath: 0.8 }

export const COST: Record<ObjectType, number> = {
  tee: 500,
  pin: 500,
  pine: 60,
  palm: 80,
  flowers: 150,
  fountain: 4_000,
  gate: 3_000,
  shed: 6_000,
  clubhouse: 22_000,
  proshop: 12_000,
  restaurant: 20_000,
  beachbar: 11_000,
  hotel: 80_000,
  cottage: 20_000,
  villa: 75_000,
  pool: 20_000,
  spa: 34_000,
  yachtclub: 48_000,
  tennis: 10_000,
  tennisgrass: 20_000,
  tennisclay: 14_000,
  padel: 12_000,
  racketclub: 20_000,
  cabana: 3_500,
  volleyball: 6_000,
  watershack: 16_000,
  slalom: 400,
  ramp: 1_500,
  lodge: 50_000,
  treestand: 4_000,
  duckblind: 4_500,
  clays: 14_000,
  feeder: 800,
  slipsmall: 3_000,
  slipmedium: 9_000,
  slipsuper: 40_000,
  fueldock: 10_000,
  buoy: 200,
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
}

/** Price settings for a single building, tee or slip. */
export const TIER_LEVEL = { low: 0.7, fair: 1, luxury: 1.45 }

/** Green fee for a hole of this quality, 0 to 100, in perfect condition. */
export const greenFee = (quality: number) => 38 + quality * 0.95
/** Court fees with a Racket Club Pavilion open, against without. */
export const PAVILION_FEE = 1.5
export const CLINIC_FEE = 35
/** Extra excursion fee when a guide comes along. */
export const GUIDED_FEE = 1.4

// ---- Staff ----

export const WAGES: Record<Role, number> = { groundskeeper: 130, housekeeper: 120, dockhand: 140, pro: 220, guide: 200 }
export const MAX_PER_ROLE = 12

// ---- Wear and care. Condition runs from 100 down to WORN_OUT. ----

export const PERFECT = 100
export const WORN_OUT = 20
/** Points lost per day with no use, by who looks after it. */
export const DAILY_WEAR: Record<Role, number> = { groundskeeper: 16, housekeeper: 9, dockhand: 8, pro: 0, guide: 14 }
/** Points lost per visit. */
export const VISIT_WEAR = { hole: 0.5, court: 1.6, grassCourt: 3, clayCourt: 2.4, checkout: 5, other: 0.25, hunting: 4 }
/** Guests notice below this. */
export const SHABBY = 60
/** Staff leave anything above this alone. */
export const GOOD_ENOUGH = 88

// ---- Guests ----

export const MAX_GUESTS = 220
/** Tiles per second. Paths are half as fast again as grass, and carts are quicker still. */
export const WALK_SPEED = { grass: 1.6, path: 2.4, cart: 3.5 }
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

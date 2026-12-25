/** Shared data types and object rules. No Three.js or React imports belong here. */
import { CATALOG_TYPES, catalogEntry } from './catalog'
import type { Mix } from './Scatter'
import type { CatalogType } from './catalog'
import { COST, STANDING, SURFACE_COST, TRADE } from './GameBalanceConfig'

/** Tiles per side of the map. Vertices per side is GRID + 1. */
export const GRID = 360
export const VERTS = GRID + 1
/** One tile is 10 yards. World units are tiles on every axis. */
export const YARDS_PER_TILE = 10
export const WATER_LEVEL = 0
export const PIER_HEIGHT = 0.35

// Axes: +x is east, +z is south, +y is up.

export const Surface = {
  Grass: 0,
  Fairway: 1,
  Green: 2,
  Rough: 3,
  Bunker: 4,
  Beach: 5,
  Path: 6,
  Pier: 7,
  CartPath: 8,
  Dirt: 9,
  Road: 10,
  Sidewalk: 11,
  BikeLane: 12,
} as const
export type Surface = (typeof Surface)[keyof typeof Surface]

export interface SurfaceDef {
  name: string
  color: string
  /** Price to lay one tile. */
  cost: number
  /** Rolling deceleration in tiles/s². */
  rollDrag: number
  /** Fraction of vertical speed kept on a bounce. */
  bounce: number
  /** Fraction of ground-parallel speed kept on a bounce. */
  grip: number
  /** Power multiplier for shots played from this surface, by club class. */
  liePower: { wood: number; iron: number; wedge: number; putter: number }
}

const cleanLie = { wood: 1, iron: 1, wedge: 1, putter: 1 }
const sandLie = { wood: 0.45, iron: 0.6, wedge: 0.85, putter: 0.35 }

export const SURFACES: Record<Surface, SurfaceDef> = {
  [Surface.Grass]: { name: 'Grass', color: '#6cb83f', cost: SURFACE_COST.Grass, rollDrag: 3.2, bounce: 0.28, grip: 0.52, liePower: { wood: 0.9, iron: 0.95, wedge: 1, putter: 0.7 } },
  [Surface.Fairway]: { name: 'Fairway', color: '#7fd13b', cost: SURFACE_COST.Fairway, rollDrag: 2.4, bounce: 0.33, grip: 0.6, liePower: cleanLie },
  [Surface.Green]: { name: 'Putting Green', color: '#34b52c', cost: SURFACE_COST.Green, rollDrag: 0.7, bounce: 0.22, grip: 0.55, liePower: cleanLie },
  [Surface.Rough]: { name: 'Rough', color: '#3f8a35', cost: SURFACE_COST.Rough, rollDrag: 4.5, bounce: 0.18, grip: 0.4, liePower: { wood: 0.75, iron: 0.85, wedge: 0.95, putter: 0.45 } },
  [Surface.Bunker]: { name: 'Sand Bunker', color: '#e3c07a', cost: SURFACE_COST.Bunker, rollDrag: 11, bounce: 0.02, grip: 0.15, liePower: sandLie },
  [Surface.Beach]: { name: 'Beach Sand', color: '#f3e0a6', cost: SURFACE_COST.Beach, rollDrag: 8, bounce: 0.05, grip: 0.25, liePower: sandLie },
  [Surface.Path]: { name: 'Stone Walkway', color: '#cfc4b2', cost: SURFACE_COST.Path, rollDrag: 0.9, bounce: 0.6, grip: 0.9, liePower: cleanLie },
  [Surface.Pier]: { name: 'Marina Pier', color: '#a9743f', cost: SURFACE_COST.Pier, rollDrag: 1.2, bounce: 0.5, grip: 0.85, liePower: cleanLie },
  [Surface.CartPath]: { name: 'Golf Cart Path', color: '#8b8f94', cost: SURFACE_COST.CartPath, rollDrag: 0.8, bounce: 0.65, grip: 0.92, liePower: cleanLie },
  [Surface.Dirt]: { name: 'Bare Earth', color: '#c08a58', cost: SURFACE_COST.Dirt, rollDrag: 3.6, bounce: 0.36, grip: 0.5, liePower: { wood: 0.7, iron: 0.85, wedge: 0.92, putter: 0.55 } },
  [Surface.Road]: { name: 'Estate Road', color: '#54575d', cost: SURFACE_COST.Road, rollDrag: 0.8, bounce: 0.65, grip: 0.92, liePower: cleanLie },
  [Surface.Sidewalk]: { name: 'Sidewalk', color: '#c9c7bf', cost: SURFACE_COST.Sidewalk, rollDrag: 0.8, bounce: 0.65, grip: 0.92, liePower: cleanLie },
  [Surface.BikeLane]: { name: 'Bike Lane', color: '#3f7f5f', cost: SURFACE_COST.BikeLane, rollDrag: 0.8, bounce: 0.65, grip: 0.92, liePower: cleanLie },
}

/** Built to be walked or driven on. */
export const isPaved = (s: Surface) => s === Surface.Path || s === Surface.CartPath || s === Surface.Road || s === Surface.Pier || s === Surface.Sidewalk || s === Surface.BikeLane

export type Category = 'golf' | 'food' | 'shop' | 'leisure' | 'rooms' | 'marina' | 'racket' | 'beach' | 'hunting'
export const CATEGORY_NAMES: Record<Category, string> = {
  golf: 'Golf', food: 'Food and drink', shop: 'Shopping', leisure: 'Leisure', rooms: 'Rooms', marina: 'Marina', racket: 'Racket club', beach: 'Beach', hunting: 'Hunting',
}

/** Kinds of guest. Each wants different things and arrives a different way. */
export type Archetype = 'member' | 'yachter' | 'vacationer' | 'outdoorsman' | 'spectator' | 'athlete'
export const ARCHETYPE_NAMES: Record<Archetype, string> = { member: 'Country Club Member', yachter: 'Yachting VIP', vacationer: 'Weekend Vacationer', outdoorsman: 'Outdoorsman', spectator: 'Tournament Spectator', athlete: 'Visiting Athlete' }

/** Jobs the player can hire for. */
export type Role = 'groundskeeper' | 'housekeeper' | 'dockhand' | 'pro' | 'guide' | 'grower'
export const ROLES: Role[] = ['groundskeeper', 'housekeeper', 'grower', 'dockhand', 'pro', 'guide']

/** What a visit restores. 100 is fully satisfied, so a hunger of 100 means well fed. */
export type Need = 'energy' | 'hunger' | 'fun'

export type TreeType = 'pine' | 'palm' | 'oak' | 'cactus'
export const TREE_TYPES: TreeType[] = ['pine', 'palm', 'oak', 'cactus']
export const isTree = (t: ObjectType | undefined): t is TreeType => (TREE_TYPES as (string | undefined)[]).includes(t)

/** The first buildings, and everything that is not a building. The rest are in the catalogue. */
/** Plants and rocks that are drawn with the countryside rather than as models. */
export type WildType = 'shrub' | 'grasses' | 'boulder'
export const isWild = (t: ObjectType | undefined): t is WildType => t === 'shrub' || t === 'grasses' || t === 'boulder'
export type DecorType = 'wildflowers' | 'bench' | 'lantern' | 'topiary' | 'urn' | 'statue'

export type CoreType =
  | WildType | DecorType
  | 'tee' | 'pin' | TreeType | 'flowers' | 'fountain'
  | 'clubhouse' | 'proshop' | 'restaurant' | 'beachbar' | 'hotel' | 'cottage' | 'villa' | 'pool' | 'spa' | 'gate' | 'shed'
  | 'yachtclub' | 'slipsmall' | 'slipmedium' | 'slipsuper' | 'fueldock' | 'buoy'
  | 'tennis' | 'tennisgrass' | 'tennisclay' | 'padel' | 'racketclub' | 'cabana' | 'volleyball' | 'watershack' | 'slalom' | 'ramp'
  | 'lodge' | 'treestand' | 'duckblind' | 'clays' | 'feeder'
  | 'garden' | 'vineyard' | 'winery' | 'laundry' | 'storehouse'

export type ObjectType = CoreType | CatalogType

/** Quarter turns clockwise, seen from above. */
export type Turn = 0 | 1 | 2 | 3

export interface MarinaDef {
  kind: 'slip' | 'fuel' | 'buoy' | 'course'
  /** Water needed over every tile. */
  minDepth: number
  /** Must touch a pier. */
  onPier: boolean
}

/** What a building does for guests and for the books. Money is in dollars. */
export interface BuildingDef {
  category: Category
  /** Price per visit, or per night for rooms, at the standard price level. */
  price: number
  /** Running cost per day. */
  upkeep: number
  /** Guests at once, or rooms. */
  capacity: number
  /** Seconds a visit lasts. */
  stay: number
  /** Extra arrivals per day at an average rating. */
  draw: number
  /** Guests stay visible, as at a pool or a court. */
  openAir?: boolean
  /** Overnight rooms, paid by the night. */
  lodging?: boolean
  /** Points of each need a visit restores. */
  gives: Partial<Record<Need, number>>
  /** How much each kind of guest likes it. 1 is neutral, and a missing kind uses `base`. */
  likes: Partial<Record<Archetype, number>> & { base: number }
}

/** Where an object may stand, beyond being on dry land. */
export type GroundRule = 'flat' | 'sand' | 'shore' | 'waterfront' | 'woods'

export interface ObjectDef {
  name: string
  /** Footprint in tiles, east-west by north-south. */
  size: [number, number]
  cost: number
  /** Level the ground under the footprint when placed. */
  levels: boolean
  /** Terrain edits may not flood this object. Unprotected objects are cleared instead. */
  protected: boolean
  /** Height used for ball collisions. 0 means the ball ignores it. */
  height: number
  /** How much it pleases guests who walk past. */
  scenery: number
  /** Club Prestige points while it stands. */
  standing?: number
  ground?: GroundRule
  /** Who keeps it in condition. Nothing listed means it never wears. */
  care?: Role
  /** Guests can walk through it. */
  walkable?: boolean
  building?: BuildingDef
  marina?: MarinaDef
}

const small = { size: [1, 1] as [number, number], levels: false, protected: false, height: 0, scenery: 0 }
const large = { levels: true, protected: true, scenery: 0 }
const court = { category: 'racket' as const, openAir: true, gives: { fun: 60, energy: -14 }, likes: { base: 0.15, member: 1.5, vacationer: 0.9 } }
const hunt = { category: 'hunting' as const, openAir: true, gives: { fun: 75, energy: -8 }, likes: { base: 0, outdoorsman: 2.2 } }

const CORE_DEFS: Record<CoreType, ObjectDef> = {
  tee: { ...small, name: 'Tee Box', cost: COST.tee, levels: true, protected: true },
  pin: { ...small, name: 'Pin & Flag', cost: COST.pin, protected: true },
  pine: { ...small, name: 'Pine Tree', cost: COST.pine, height: 1.7, scenery: 1 },
  palm: { ...small, name: 'Palm Tree', cost: COST.palm, height: 1.7, scenery: 1 },
  oak: { ...small, name: 'Oak Tree', cost: COST.oak, height: 1.5, scenery: 1 },
  cactus: { ...small, name: 'Saguaro Cactus', cost: COST.cactus, height: 1.1, scenery: 1 },
  flowers: { ...small, name: 'Flower Bed', cost: COST.flowers, scenery: 3 },
  shrub: { ...small, name: 'Shrub', cost: COST.shrub, scenery: 1 },
  grasses: { ...small, name: 'Long Grasses', cost: COST.grasses, scenery: 1 },
  boulder: { ...small, name: 'Boulders', cost: COST.boulder, scenery: 1 },
  wildflowers: { ...small, name: 'Wild Flowers', cost: COST.wildflowers, scenery: 2 },
  bench: { ...small, name: 'Garden Bench', cost: COST.bench, scenery: 1 },
  lantern: { ...small, name: 'Garden Lantern', cost: COST.lantern, scenery: 1 },
  topiary: { ...small, name: 'Topiary', cost: COST.topiary, scenery: 2 },
  urn: { ...small, name: 'Flower Urn', cost: COST.urn, scenery: 2 },
  statue: { ...small, name: 'Statue', cost: COST.statue, scenery: 5 },
  fountain: { ...large, name: 'Fountain', size: [2, 2], cost: COST.fountain, height: 0.8, scenery: 8 },
  gate: { ...large, name: 'Resort Entrance Gate', size: [3, 1], cost: COST.gate, height: 0, scenery: 3, standing: STANDING.gate, walkable: true },
  shed: { ...large, name: 'Staff Maintenance Shed', size: [2, 2], cost: COST.shed, height: 1.1 },
  clubhouse: { ...large, name: 'Grand Clubhouse', size: [5, 3], cost: COST.clubhouse, height: 1.7, standing: STANDING.clubhouse, care: 'housekeeper', building: { category: 'food', gives: { hunger: 35, fun: 12, energy: 12 }, likes: { base: 0.6, member: 1.3 }, ...TRADE.clubhouse } },
  proshop: { ...large, name: 'Pro Shop & Spa', size: [2, 2], cost: COST.proshop, height: 1.1, standing: STANDING.proshop, care: 'housekeeper', building: { category: 'shop', gives: { fun: 24, energy: 10 }, likes: { base: 0.7, vacationer: 1.3 }, ...TRADE.proshop } },
  restaurant: { ...large, name: 'Clubhouse Bar & Grill', size: [3, 3], cost: COST.restaurant, height: 1.2, standing: STANDING.restaurant, care: 'housekeeper', building: { category: 'food', gives: { hunger: 75, fun: 25 }, likes: { base: 1, member: 1.2, yachter: 1.6 }, ...TRADE.restaurant } },
  beachbar: { ...large, name: 'Beach Bar', size: [2, 2], cost: COST.beachbar, height: 1.3, standing: STANDING.beachbar, care: 'housekeeper', building: { category: 'food', openAir: true, gives: { hunger: 45, fun: 18 }, likes: { base: 0.8, vacationer: 1.4 }, ...TRADE.beachbar } },
  hotel: { ...large, name: 'Boutique Hotel Wing', size: [5, 4], cost: COST.hotel, height: 2.6, standing: STANDING.hotel, care: 'housekeeper', building: { category: 'rooms', lodging: true, gives: { energy: 100 }, likes: { base: 1, yachter: 0.2, outdoorsman: 0.4 }, ...TRADE.hotel } },
  cottage: { ...large, name: 'Cottage', size: [2, 2], cost: COST.cottage, height: 1.1, standing: STANDING.cottage, care: 'housekeeper', building: { category: 'rooms', lodging: true, gives: { energy: 100 }, likes: { base: 1.1, yachter: 0.5 }, ...TRADE.cottage } },
  villa: { ...large, name: 'Luxury Waterfront Villa', size: [3, 3], cost: COST.villa, height: 1.8, standing: STANDING.villa, ground: 'waterfront', care: 'housekeeper', building: { category: 'rooms', lodging: true, gives: { energy: 100, fun: 20 }, likes: { base: 0.4, yachter: 2.4 }, ...TRADE.villa } },
  pool: { ...large, name: 'Pool', size: [4, 3], cost: COST.pool, height: 0, standing: STANDING.pool, care: 'housekeeper', building: { category: 'leisure', openAir: true, gives: { fun: 45, energy: 20 }, likes: { base: 0.8, vacationer: 1.6 }, ...TRADE.pool } },
  spa: { ...large, name: 'Day Spa', size: [3, 3], cost: COST.spa, height: 1.6, standing: STANDING.spa, care: 'housekeeper', building: { category: 'leisure', gives: { energy: 45, fun: 35 }, likes: { base: 0.8, yachter: 1.5, vacationer: 1.1 }, ...TRADE.spa } },
  yachtclub: { ...large, name: 'Yacht Club', size: [4, 3], cost: COST.yachtclub, height: 1.8, standing: STANDING.yachtclub, care: 'housekeeper', building: { category: 'food', gives: { hunger: 60, fun: 30 }, likes: { base: 0.8, yachter: 1.8 }, ...TRADE.yachtclub } },
  tennis: { ...large, name: 'Tennis Court, Hardcourt', size: [4, 3], cost: COST.tennis, height: 0, standing: STANDING.tennis, ground: 'flat', care: 'groundskeeper', building: { ...court, ...TRADE.tennis } },
  tennisgrass: { ...large, name: 'Tennis Court, Championship Grass', size: [4, 3], cost: COST.tennisgrass, height: 0, standing: STANDING.tennisgrass, ground: 'flat', care: 'groundskeeper', building: { ...court, ...TRADE.tennisgrass } },
  tennisclay: { ...large, name: 'Tennis Court, European Red Clay', size: [4, 3], cost: COST.tennisclay, height: 0, standing: STANDING.tennisclay, ground: 'flat', care: 'groundskeeper', building: { ...court, ...TRADE.tennisclay } },
  padel: { ...large, name: 'Padel Court', size: [3, 2], cost: COST.padel, height: 0, standing: STANDING.padel, ground: 'flat', care: 'groundskeeper', building: { ...court, ...TRADE.padel } },
  racketclub: { ...large, name: 'Racket Club Pavilion', size: [3, 2], cost: COST.racketclub, height: 1.2, standing: STANDING.racketclub, ground: 'flat', care: 'housekeeper', building: { category: 'racket', gives: { hunger: 25, energy: 15, fun: 8 }, likes: { base: 0.6, member: 1.1 }, ...TRADE.racketclub } },
  cabana: { ...small, name: 'Beach Cabana & Loungers', size: [2, 1], cost: COST.cabana, protected: true, height: 0, standing: STANDING.cabana, ground: 'sand', care: 'housekeeper', building: { category: 'beach', openAir: true, gives: { energy: 40, fun: 28 }, likes: { base: 0.8, vacationer: 1.7 }, ...TRADE.cabana } },
  volleyball: { ...large, name: 'Beach Volleyball Court', size: [3, 2], cost: COST.volleyball, height: 0, standing: STANDING.volleyball, ground: 'sand', care: 'groundskeeper', building: { category: 'beach', openAir: true, gives: { fun: 50, energy: -8 }, likes: { base: 0.7, vacationer: 1.5, yachter: 0.3 }, ...TRADE.volleyball } },
  watershack: { ...large, name: 'Water Sports Shack', size: [2, 2], cost: COST.watershack, height: 1.2, standing: STANDING.watershack, ground: 'shore', care: 'housekeeper', building: { category: 'beach', openAir: true, gives: { fun: 70, energy: -12 }, likes: { base: 0.7, vacationer: 1.7, yachter: 1.2 }, ...TRADE.watershack } },
  slalom: { ...small, name: 'Slalom Gate Buoys', size: [3, 1], cost: COST.slalom, protected: true, marina: { kind: 'course', minDepth: 0.15, onPier: false } },
  ramp: { ...small, name: 'Water Jump Ramp', size: [1, 2], cost: COST.ramp, protected: true, marina: { kind: 'course', minDepth: 0.15, onPier: false } },
  lodge: { ...large, name: 'Timber Hunting Lodge', size: [4, 3], cost: COST.lodge, height: 1.8, standing: STANDING.lodge, care: 'housekeeper', building: { category: 'hunting', lodging: true, gives: { energy: 100, hunger: 40 }, likes: { base: 0.2, outdoorsman: 2.4 }, ...TRADE.lodge } },
  treestand: { ...small, name: 'Elevated Tree Stand', cost: COST.treestand, protected: true, height: 0, standing: STANDING.treestand, ground: 'woods', care: 'guide', building: { ...hunt, ...TRADE.treestand } },
  duckblind: { ...small, name: 'Marsh Duck Blind', size: [2, 1], cost: COST.duckblind, protected: true, height: 0, standing: STANDING.duckblind, ground: 'shore', care: 'guide', building: { ...hunt, ...TRADE.duckblind } },
  clays: { ...large, name: 'Sporting Clays Station', size: [2, 2], cost: COST.clays, height: 0, standing: STANDING.clays, care: 'guide', building: { category: 'hunting', openAir: true, gives: { fun: 45 }, likes: { base: 0.15, member: 0.6, outdoorsman: 1.6 }, ...TRADE.clays } },
  feeder: { ...small, name: 'Wildlife Grain Feeder', cost: COST.feeder, protected: true, height: 0, care: 'guide' },
  slipsmall: { ...small, care: 'dockhand', name: 'Small Slip', size: [1, 2], cost: COST.slipsmall, protected: true, marina: { kind: 'slip', minDepth: 0.4, onPier: true } },
  slipmedium: { ...small, care: 'dockhand', name: 'Medium Slip', size: [2, 3], cost: COST.slipmedium, protected: true, marina: { kind: 'slip', minDepth: 0.8, onPier: true } },
  slipsuper: { ...small, care: 'dockhand', name: 'Superyacht Slip', size: [3, 6], cost: COST.slipsuper, protected: true, marina: { kind: 'slip', minDepth: 1.8, onPier: true } },
  fueldock: { ...small, care: 'dockhand', name: 'Fuel Dock', size: [2, 2], cost: COST.fueldock, protected: true, marina: { kind: 'fuel', minDepth: 0.4, onPier: true } },
  garden: { ...large, name: 'Kitchen Garden', size: [3, 3], cost: COST.garden, height: 0, scenery: 3, standing: STANDING.garden, care: 'grower' },
  vineyard: { ...large, name: 'Vineyard', size: [4, 4], cost: COST.vineyard, height: 0, scenery: 4, standing: STANDING.vineyard, care: 'grower' },
  winery: { ...large, name: 'Winery & Cellar Door', size: [3, 3], cost: COST.winery, height: 1.5, standing: STANDING.winery, care: 'housekeeper', building: { category: 'food', gives: { hunger: 20, fun: 40 }, likes: { base: 0.8, yachter: 1.7, member: 1.1 }, ...TRADE.winery } },
  laundry: { ...large, name: 'Laundry', size: [2, 2], cost: COST.laundry, height: 1.1, care: 'housekeeper' },
  storehouse: { ...large, name: 'Storehouse', size: [3, 2], cost: COST.storehouse, height: 1.3 },
  buoy: { ...small, name: 'Regatta Buoy', cost: COST.buoy, protected: true, marina: { kind: 'buoy', minDepth: 0.4, onPier: false } },
}

export const OBJECT_DEFS = { ...CORE_DEFS, ...Object.fromEntries(CATALOG_TYPES.map((t) => [t, catalogEntry(t)!.def])) } as Record<ObjectType, ObjectDef>

export type CourtType = 'tennis' | 'tennisgrass' | 'tennisclay' | 'padel'
export const isCourt = (type: ObjectType): type is CourtType => type === 'tennis' || type === 'tennisgrass' || type === 'tennisclay' || type === 'padel'
export const isLodging = (type: ObjectType) => OBJECT_DEFS[type].building?.lodging === true

export type SlipType = 'slipsmall' | 'slipmedium' | 'slipsuper'
export const isSlip = (type: ObjectType): type is SlipType => OBJECT_DEFS[type].marina?.kind === 'slip'

export interface PlacedObject {
  id: number
  type: ObjectType
  /** North-west tile of the footprint. */
  x: number
  z: number
  turn: Turn
  /** Built up this far. Missing means the first level. */
  level?: number
}

export interface Hole {
  id: number
  teeId: number
  pinId: number
  yards: number
  par: 3 | 4 | 5
  best: number | null
}

export interface Tile {
  x: number
  z: number
}

export interface TileRect extends Tile {
  w: number
  d: number
}

export type SculptOp = 'raise' | 'lower' | 'flatten' | 'smooth' | 'dredge'
export type BrushSize = 1 | 3 | 5 | 9

export type Tool =
  | { kind: 'sculpt'; op: SculptOp }
  | { kind: 'paint'; surface: Surface }
  | { kind: 'place'; object: ObjectType }
  | { kind: 'tdock' }
  /** Plants a mix over the brush. */
  | { kind: 'scatter'; mix: Mix }
  /** Proposes paths between places. */
  | { kind: 'connect' }
  | { kind: 'bulldoze' }

export type ClubId = 'driver' | 'iron' | 'wedge' | 'putter'

export interface Club {
  id: ClubId
  name: string
  lie: keyof SurfaceDef['liePower']
  /** Full-power carry on flat ground, or roll distance on a flat green for the putter. In tiles. */
  range: number
  loftDeg: number
  /** Largest direction error, in degrees, for a fully mistimed swing. */
  maxErrorDeg: number
}

export const CLUBS: Record<ClubId, Club> = {
  driver: { id: 'driver', name: 'Driver', lie: 'wood', range: 25, loftDeg: 30, maxErrorDeg: 16 },
  iron: { id: 'iron', name: 'Iron', lie: 'iron', range: 16, loftDeg: 42, maxErrorDeg: 13 },
  wedge: { id: 'wedge', name: 'Wedge', lie: 'wedge', range: 8, loftDeg: 58, maxErrorDeg: 10 },
  putter: { id: 'putter', name: 'Putter', lie: 'putter', range: 6, loftDeg: 0, maxErrorDeg: 7 },
}
export const CLUB_ORDER: ClubId[] = ['driver', 'iron', 'wedge', 'putter']

export type Result = { ok: true } | { ok: false; reason: string }

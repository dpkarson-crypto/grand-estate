/** Shared data types and tuning tables. No Three.js or React imports belong here. */

/** Tiles per side of the map. Vertices per side is GRID + 1. */
export const GRID = 96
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
  [Surface.Grass]: { name: 'Grass', color: '#6cb83f', cost: 10, rollDrag: 3.2, bounce: 0.28, grip: 0.52, liePower: { wood: 0.9, iron: 0.95, wedge: 1, putter: 0.7 } },
  [Surface.Fairway]: { name: 'Fairway', color: '#7fd13b', cost: 40, rollDrag: 2.4, bounce: 0.33, grip: 0.6, liePower: cleanLie },
  [Surface.Green]: { name: 'Putting Green', color: '#34b52c', cost: 120, rollDrag: 0.7, bounce: 0.22, grip: 0.55, liePower: cleanLie },
  [Surface.Rough]: { name: 'Rough', color: '#3f8a35', cost: 15, rollDrag: 4.5, bounce: 0.18, grip: 0.4, liePower: { wood: 0.75, iron: 0.85, wedge: 0.95, putter: 0.45 } },
  [Surface.Bunker]: { name: 'Sand Bunker', color: '#e3c07a', cost: 80, rollDrag: 11, bounce: 0.02, grip: 0.15, liePower: sandLie },
  [Surface.Beach]: { name: 'Beach Sand', color: '#f3e0a6', cost: 10, rollDrag: 8, bounce: 0.05, grip: 0.25, liePower: sandLie },
  [Surface.Path]: { name: 'Path', color: '#cfc4b2', cost: 25, rollDrag: 0.9, bounce: 0.6, grip: 0.9, liePower: cleanLie },
  [Surface.Pier]: { name: 'Marina Pier', color: '#a9743f', cost: 150, rollDrag: 1.2, bounce: 0.5, grip: 0.85, liePower: cleanLie },
}

export type Category = 'golf' | 'food' | 'shop' | 'leisure' | 'rooms' | 'marina'
export const CATEGORY_NAMES: Record<Category, string> = { golf: 'Golf', food: 'Food and drink', shop: 'Shopping', leisure: 'Leisure', rooms: 'Rooms', marina: 'Marina' }

export type ObjectType =
  | 'tee' | 'pin' | 'pine' | 'palm' | 'flowers' | 'fountain'
  | 'clubhouse' | 'proshop' | 'restaurant' | 'beachbar' | 'hotel' | 'cottage' | 'pool' | 'tennis' | 'spa'
  | 'yachtclub' | 'slipsmall' | 'slipmedium' | 'slipsuper' | 'fueldock' | 'buoy'

/** Quarter turns clockwise, seen from above. */
export type Turn = 0 | 1 | 2 | 3

export interface MarinaDef {
  kind: 'slip' | 'fuel' | 'buoy'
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
}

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
  building?: BuildingDef
  marina?: MarinaDef
}

const small = { size: [1, 1] as [number, number], levels: false, protected: false, height: 0, scenery: 0 }
const large = { levels: true, protected: true, scenery: 0 }

export const OBJECT_DEFS: Record<ObjectType, ObjectDef> = {
  tee: { ...small, name: 'Tee Box', cost: 500, levels: true, protected: true },
  pin: { ...small, name: 'Pin & Flag', cost: 500, protected: true },
  pine: { ...small, name: 'Pine Tree', cost: 60, height: 1.7, scenery: 1 },
  palm: { ...small, name: 'Palm Tree', cost: 80, height: 1.7, scenery: 1 },
  flowers: { ...small, name: 'Flower Bed', cost: 150, scenery: 3 },
  fountain: { ...large, name: 'Fountain', size: [2, 2], cost: 4000, height: 0.8, scenery: 8 },
  clubhouse: { ...large, name: 'Clubhouse', size: [5, 3], cost: 50_000, height: 1.7, building: { category: 'food', price: 18, upkeep: 350, capacity: 14, stay: 8, draw: 4 } },
  proshop: { ...large, name: 'Pro Shop', size: [2, 2], cost: 16_000, height: 1.1, building: { category: 'shop', price: 55, upkeep: 120, capacity: 6, stay: 6, draw: 1 } },
  restaurant: { ...large, name: 'Restaurant', size: [3, 3], cost: 32_000, height: 1.2, building: { category: 'food', price: 48, upkeep: 320, capacity: 16, stay: 12, draw: 3 } },
  beachbar: { ...large, name: 'Beach Bar', size: [2, 2], cost: 11_000, height: 1.3, building: { category: 'food', price: 22, upkeep: 90, capacity: 8, stay: 7, draw: 2, openAir: true } },
  hotel: { ...large, name: 'Hotel', size: [5, 4], cost: 95_000, height: 2.6, building: { category: 'rooms', price: 190, upkeep: 900, capacity: 24, stay: 14, draw: 8 } },
  cottage: { ...large, name: 'Cottage', size: [2, 2], cost: 20_000, height: 1.1, building: { category: 'rooms', price: 260, upkeep: 130, capacity: 3, stay: 14, draw: 1 } },
  pool: { ...large, name: 'Pool', size: [4, 3], cost: 26_000, height: 0, building: { category: 'leisure', price: 25, upkeep: 180, capacity: 18, stay: 14, draw: 5, openAir: true } },
  tennis: { ...large, name: 'Tennis Court', size: [4, 3], cost: 15_000, height: 0, building: { category: 'leisure', price: 40, upkeep: 80, capacity: 4, stay: 14, draw: 3, openAir: true } },
  spa: { ...large, name: 'Spa', size: [3, 3], cost: 42_000, height: 1.6, building: { category: 'leisure', price: 110, upkeep: 380, capacity: 8, stay: 14, draw: 4 } },
  yachtclub: { ...large, name: 'Yacht Club', size: [4, 3], cost: 60_000, height: 1.8, building: { category: 'food', price: 65, upkeep: 420, capacity: 14, stay: 10, draw: 4 } },
  slipsmall: { ...small, name: 'Small Slip', size: [1, 2], cost: 3_000, protected: true, marina: { kind: 'slip', minDepth: 0.4, onPier: true } },
  slipmedium: { ...small, name: 'Medium Slip', size: [2, 3], cost: 9_000, protected: true, marina: { kind: 'slip', minDepth: 0.8, onPier: true } },
  slipsuper: { ...small, name: 'Superyacht Slip', size: [3, 6], cost: 40_000, protected: true, marina: { kind: 'slip', minDepth: 1.8, onPier: true } },
  fueldock: { ...small, name: 'Fuel Dock', size: [2, 2], cost: 14_000, protected: true, marina: { kind: 'fuel', minDepth: 0.4, onPier: true } },
  buoy: { ...small, name: 'Regatta Buoy', cost: 200, protected: true, marina: { kind: 'buoy', minDepth: 0.4, onPier: false } },
}

export type SlipType = 'slipsmall' | 'slipmedium' | 'slipsuper'
export const isSlip = (type: ObjectType): type is SlipType => OBJECT_DEFS[type].marina?.kind === 'slip'

export interface PlacedObject {
  id: number
  type: ObjectType
  /** North-west tile of the footprint. */
  x: number
  z: number
  turn: Turn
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
export type BrushSize = 1 | 3 | 5

export type Tool =
  | { kind: 'sculpt'; op: SculptOp }
  | { kind: 'paint'; surface: Surface }
  | { kind: 'place'; object: ObjectType }
  | { kind: 'tdock' }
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

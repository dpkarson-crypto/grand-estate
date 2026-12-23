/** Shared data types and tuning tables. No Three.js or React imports belong here. */

/** Tiles per side of the map. Vertices per side is GRID + 1. */
export const GRID = 64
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
  [Surface.Grass]: { name: 'Grass', color: '#6cb83f', rollDrag: 3.2, bounce: 0.28, grip: 0.52, liePower: { wood: 0.9, iron: 0.95, wedge: 1, putter: 0.7 } },
  [Surface.Fairway]: { name: 'Fairway', color: '#7fd13b', rollDrag: 2.4, bounce: 0.33, grip: 0.6, liePower: cleanLie },
  [Surface.Green]: { name: 'Putting Green', color: '#2fc86a', rollDrag: 0.7, bounce: 0.22, grip: 0.55, liePower: cleanLie },
  [Surface.Rough]: { name: 'Rough', color: '#3f8a35', rollDrag: 4.5, bounce: 0.18, grip: 0.4, liePower: { wood: 0.75, iron: 0.85, wedge: 0.95, putter: 0.45 } },
  [Surface.Bunker]: { name: 'Sand Bunker', color: '#e3c07a', rollDrag: 11, bounce: 0.02, grip: 0.15, liePower: sandLie },
  [Surface.Beach]: { name: 'Beach Sand', color: '#f3e0a6', rollDrag: 8, bounce: 0.05, grip: 0.25, liePower: sandLie },
  [Surface.Path]: { name: 'Path', color: '#cfc4b2', rollDrag: 0.9, bounce: 0.6, grip: 0.9, liePower: cleanLie },
  [Surface.Pier]: { name: 'Marina Pier', color: '#a9743f', rollDrag: 1.2, bounce: 0.5, grip: 0.85, liePower: cleanLie },
}

export type ObjectType = 'tee' | 'pin' | 'pine' | 'palm' | 'clubhouse'

export interface ObjectDef {
  name: string
  /** Footprint in tiles, east-west by north-south. */
  size: [number, number]
  /** Level the ground under the footprint when placed. */
  levels: boolean
  /** Terrain edits may not flood this object. Unprotected objects are cleared instead. */
  protected: boolean
  /** Height used for ball collisions. 0 means the ball ignores it. */
  height: number
}

export const OBJECT_DEFS: Record<ObjectType, ObjectDef> = {
  tee: { name: 'Tee Box', size: [1, 1], levels: true, protected: true, height: 0 },
  pin: { name: 'Pin & Flag', size: [1, 1], levels: false, protected: true, height: 0 },
  pine: { name: 'Pine Tree', size: [1, 1], levels: false, protected: false, height: 1.7 },
  palm: { name: 'Palm Tree', size: [1, 1], levels: false, protected: false, height: 1.7 },
  clubhouse: { name: 'Clubhouse', size: [5, 3], levels: true, protected: true, height: 1.7 },
}

export interface PlacedObject {
  id: number
  type: ObjectType
  /** North-west tile of the footprint. */
  x: number
  z: number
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

export type SculptOp = 'raise' | 'lower' | 'flatten' | 'smooth'
export type BrushSize = 1 | 3 | 5

export type Tool =
  | { kind: 'sculpt'; op: SculptOp }
  | { kind: 'paint'; surface: Surface }
  | { kind: 'place'; object: ObjectType }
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

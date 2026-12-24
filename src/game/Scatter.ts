import { tilesIn } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { TERRAINS } from './Landforms'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isPaved } from './types'
import type { ObjectType, Tile, TileRect, Turn } from './types'

/** Plants trees, shrubs and decor over an area, spaced as if they grew there. */

export type Density = 'sparse' | 'normal' | 'dense'
export type Mix = 'woods' | 'shrubs' | 'meadow' | 'rocks' | 'garden'
export const MIXES: Record<Mix, { name: string; note: string }> = {
  woods: { name: 'Woodland Mix', note: 'Trees that suit the land, with shrubs, grasses and a few rocks between them.' },
  shrubs: { name: 'Shrub Mix', note: 'Shrubs and long grasses, for the edges of woods and fairways.' },
  meadow: { name: 'Meadow Mix', note: 'Wild flowers in long grass.' },
  rocks: { name: 'Rock Garden Mix', note: 'Boulders with low planting around them.' },
  garden: { name: 'Garden Decor Mix', note: 'Topiary, urns and flower beds. Benches and lanterns are added beside paths.' },
}

type Weights = [ObjectType, number][]
export interface Planting {
  tile: Tile
  type: ObjectType
  turn: Turn
}

/** Plants and small decor can be scattered. Buildings are placed one at a time. */
export const canScatter = (type: ObjectType) => !OBJECT_DEFS[type].protected && OBJECT_DEFS[type].size[0] === 1

/** The same tile always gives the same number, so going over an area again adds nothing. */
function roll(x: number, z: number, k: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(z + 1, 668265263) ^ Math.imul(k + 1, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Whether a tile is chosen. Every sparse tile is also a normal one, and every normal tile a dense one. */
function chosen(x: number, z: number, density: Density): boolean {
  const own = roll(x, z, 0)
  if (density === 'dense' && own < 0.56) return true
  if (density !== 'sparse' && own < 0.07) return true
  // The lowest number for some way round, which keeps an uneven but fair distance between plants.
  const reach = density === 'sparse' ? 2 : 1
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
    if ((dx || dz) && roll(x + dx, z + dz, 0) <= own) return false
  }
  return true
}

function weightsOf(mix: Mix, sand: boolean, desert: boolean, height: number): Weights {
  if (mix === 'garden') return [['topiary', 4], ['flowers', 4], ['urn', 3], ['shrub', 2], ['statue', 0.25]]
  if (mix === 'meadow') return [['wildflowers', 7], ['grasses', 4], ['shrub', 0.6]]
  if (mix === 'rocks') return [['boulder', 6], ['grasses', 2], desert ? ['cactus', 1] : ['shrub', 2]]
  if (mix === 'shrubs') return [['shrub', 6], ['grasses', 3], ['boulder', 0.5]]
  const trees: Weights = desert ? [['cactus', 5]] : sand ? [['palm', 7]] : [['oak', height > 2.5 ? 1 : 4], ['pine', height > 2.5 ? 7 : 4]]
  return [...trees, ['shrub', 2.5], ['grasses', 1], ['boulder', desert ? 1.5 : 0.4]]
}

function pick(weights: Weights, r: number): ObjectType {
  let at = r * weights.reduce((sum, [, w]) => sum + w, 0)
  for (const [type, w] of weights) if ((at -= w) < 0) return type
  return weights[0][0]
}

const SIDES: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]]

/** What would be planted in an area. Paths, piers, fairways, greens, bunkers, water and buildings are left clear. */
export function scatterOver(terrain: TerrainManager, course: CourseManager, area: TileRect, what: Mix | { object: ObjectType }, density: Density): Planting[] {
  const out: Planting[] = []
  const desert = TERRAINS[terrain.land.kind].wild === Surface.Dirt
  for (const tile of tilesIn(area)) {
    const { x, z } = tile
    if (x < 0 || z < 0 || x >= GRID || z >= GRID) continue
    const s = terrain.tileSurface(x, z)
    if (isPaved(s) || s === Surface.Fairway || s === Surface.Green || s === Surface.Bunker || !chosen(x, z, density)) continue
    // Things that face a way look towards the nearest path.
    const path = SIDES.findIndex(([dx, dz]) => terrain.inBounds(x + dx, z + dz) && isPaved(terrain.tileSurface(x + dx, z + dz)))
    let type: ObjectType
    if (typeof what === 'object') type = what.object
    else if (what === 'garden' && path >= 0 && roll(x, z, 2) < 0.6) type = roll(x, z, 3) < 0.5 ? 'bench' : 'lantern'
    else type = pick(weightsOf(what, s === Surface.Beach, desert, terrain.tileHeight(x, z)), roll(x, z, 1))
    if (course.canPlace(type, tile).ok) out.push({ tile, type, turn: (path >= 0 ? path : Math.floor(roll(x, z, 4) * 4)) as Turn })
  }
  return out
}

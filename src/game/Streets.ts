import type { TerrainManager } from './TerrainManager'
import { GRID, Surface } from './types'
import type { Tile } from './types'

/** Pedestrian crossings and bike lanes, worked out from what is painted. */

export interface Streets {
  /** Which crossing each tile belongs to. 0 is none. */
  crossing: Uint16Array
  /** The way people walk over each crossing: 0 is along x, 1 along z. Entry 0 is unused. */
  axes: number[]
  /** Road tiles with a sidewalk or bike lane beside them. Nobody should walk there. */
  kept: Uint8Array
  /** Tiles of sidewalk. */
  walks: number
}

const SIDES: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const at = (i: number) => ({ x: i % GRID, z: Math.floor(i / GRID) })
const cache = new WeakMap<TerrainManager, { version: number; streets: Streets }>()
const forPeople = (s: number) => s === Surface.Sidewalk || s === Surface.BikeLane || s === Surface.Path
/** Crossings are at least this far apart along a road with nothing special about it. */
const APART = 9

export function streetsOf(terrain: TerrainManager): Streets {
  const known = cache.get(terrain)
  if (known?.version === terrain.surfaceVersion) return known.streets
  const streets = workOut(terrain)
  cache.set(terrain, { version: terrain.surfaceVersion, streets })
  return streets
}

function workOut(terrain: TerrainManager): Streets {
  const surface = (x: number, z: number): number => (x < 0 || z < 0 || x >= GRID || z >= GRID ? -1 : terrain.surfaces[z * GRID + x])
  const kept = new Uint8Array(GRID * GRID)
  let walks = 0
  // Only a few tiles are road, so they are picked out once.
  const road: number[] = []
  for (let i = 0; i < terrain.surfaces.length; i++) {
    if (terrain.surfaces[i] === Surface.Sidewalk) walks++
    else if (terrain.surfaces[i] === Surface.Road) road.push(i)
  }
  for (const i of road) {
    const { x, z } = at(i)
    if (SIDES.some(([dx, dz]) => [Surface.Sidewalk, Surface.BikeLane].includes(surface(x + dx, z + dz) as 11 | 12))) kept[i] = 1
  }

  // Every straight way over a road from one side to the other.
  const spans = new Map<string, { axis: number; x: number; z: number; length: number }>()
  for (const axis of [0, 1]) {
    const [dx, dz] = axis ? [0, 1] : [1, 0]
    for (const i of road) {
      const { x, z } = at(i)
      if (!forPeople(surface(x - dx, z - dz))) continue
      let length = 1
      while (length < 4 && surface(x + dx * length, z + dz * length) === Surface.Road) length++
      if (length < 4 && forPeople(surface(x + dx * length, z + dz * length))) spans.set(`${axis}/${x}/${z}`, { axis, x, z, length })
    }
  }
  const ranked = [...spans.values()].map((s) => {
    const [dx, dz] = s.axis ? [0, 1] : [1, 0]
    let score = 0
    // Best where a walkway comes out, then at the mouth of a side road.
    for (let k = 1; k <= 3; k++) if (surface(s.x - dx * k, s.z - dz * k) === Surface.Path || surface(s.x + dx * (s.length - 1 + k), s.z + dz * (s.length - 1 + k)) === Surface.Path) score = 2
    if (!score && (!spans.has(`${s.axis}/${s.x - dz}/${s.z - dx}`) || !spans.has(`${s.axis}/${s.x + dz}/${s.z + dx}`))) score = 1
    return { ...s, score, cx: s.x + (dx * (s.length - 1)) / 2, cz: s.z + (dz * (s.length - 1)) / 2 }
  }).sort((a, b) => b.score - a.score)
  const chosen: typeof ranked = []
  const crossing = new Uint16Array(GRID * GRID)
  const axes = [0]
  for (const s of ranked) {
    const room = s.score === 2 ? 3 : s.score === 1 ? 6 : APART
    if (chosen.some((o) => Math.hypot(o.cx - s.cx, o.cz - s.cz) < (o.axis === s.axis ? room : 2.5))) continue
    chosen.push(s)
    axes.push(s.axis)
    for (let k = 0; k < s.length; k++) crossing[(s.z + (s.axis ? k : 0)) * GRID + s.x + (s.axis ? 0 : k)] = axes.length - 1
  }
  return { crossing, axes, kept, walks }
}

/** The parts of a route worth taking a bike for: long stretches of bike lane, and the short gaps between them. */
export function rideOn(terrain: TerrainManager, route: Tile[]): boolean[] | null {
  const on = route.map((t) => terrain.tileSurface(t.x, t.z) === Surface.BikeLane)
  if (!on.includes(true)) return null
  const fill = (value: boolean, least: number, inside: boolean) => {
    for (let a = 0; a < on.length; ) {
      let b = a
      while (b < on.length && on[b] === on[a]) b++
      if (on[a] !== value && b - a < least && (!inside || (a > 0 && b < on.length))) on.fill(value, a, b)
      a = b
    }
  }
  fill(true, 4, true)
  fill(false, 6, false)
  return on.includes(true) ? on : null
}

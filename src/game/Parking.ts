import { toWorld } from './CourseManager'
import { catalogEntry } from './catalog'
import { OBJECT_DEFS } from './types'
import type { PlacedObject, TileRect } from './types'

/** Where cars go inside car parks. Lines are in world tiles. */

export interface Point {
  x: number
  z: number
}

export interface Bay {
  /** The road tile it is reached from. */
  tile: number
  /** From the road into the bay. */
  way: Point[]
  /** Backwards out of the bay, and then forwards to the road. */
  back: Point[]
  out: Point[]
  face: number
}

export interface Lot {
  id: number
  rect: TileRect
  fee: number
  indoors: boolean
  bays: Bay[]
}

/** Cars keep this far to the right of the middle of the entrance. */
const LANE = 0.27
/** How far the entrance may be from the road, with sidewalks and bike lanes between. */
const REACH = 5

/** The bays of a car park that a car can get to. `roadAt` gives a road tile, null for ground a car may cross, or -1 for a wall. */
export function lotOf(o: PlacedObject, rect: TileRect, roadAt: (x: number, z: number) => number | null): Lot | null {
  const parking = catalogEntry(o.type)?.parking
  if (!parking) return null
  const front = OBJECT_DEFS[o.type].size[1] / 2
  const { aisle, indoors = false } = parking
  /** The road out from a point on the front, or a little to one side. */
  const seek = (x: number): { tile: number; z: number } | null => {
    for (const aside of [0, 1, -1, 2, -2]) {
      for (let k = 0; k < REACH; k++) {
        const p = toWorld(o, x + aside, front + 0.5 + k)
        const tile = roadAt(Math.floor(p.x), Math.floor(p.z))
        if (tile === -1) break
        if (tile !== null) return { tile, z: front + 0.5 + k }
      }
    }
    return null
  }
  const gate = aisle === undefined ? null : seek(LANE)
  const bays: Bay[] = []
  for (const b of parking.bays) {
    const road = gate ?? (aisle === undefined ? seek(b.x) : null)
    if (!road) continue
    const world = (line: [number, number][]) => line.map(([x, z]) => toWorld(o, x, z))
    const stand: [number, number] = [b.x, b.z]
    const face = b.face + (o.turn * Math.PI) / 2
    if (indoors) bays.push({ tile: road.tile, face, way: world([[LANE, front], [LANE, b.z]]), back: [], out: world([[-LANE, b.z], [-LANE, front]]) })
    else if (aisle === undefined) {
      // The near lane runs to the building's left, so the tail swings right.
      bays.push({ tile: road.tile, face, way: world([[b.x, front], stand]), back: world([stand, [b.x, road.z], [b.x + 0.7, road.z]]), out: [] })
    } else {
      const side = Math.sign(-LANE - b.x)
      const swing = Math.abs(b.x) > 1.5 ? 0 : side * 0.5
      bays.push({
        tile: road.tile, face, way: world([[LANE, front], [LANE, aisle], [b.x, aisle], stand]),
        back: world([stand, [b.x, aisle], ...(swing ? [[b.x - swing, aisle] as [number, number]] : [])]), out: world([[-LANE, aisle], [-LANE, front]]),
      })
    }
  }
  return { id: o.id, rect, fee: parking.fee, indoors, bays }
}

/** Points no more than `gap` apart along a line, for smoothing. */
export function finely(line: Point[], gap = 0.25): Point[] {
  const out: Point[] = line.slice(0, 1)
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / gap))
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
  }
  return out
}

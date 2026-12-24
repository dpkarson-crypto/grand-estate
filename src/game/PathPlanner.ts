import { tilesIn } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { surfaceCost } from './EconomyManager'
import { Heap } from './Heap'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isPaved } from './types'
import type { ObjectType, PlacedObject, Tile, TileRect, Turn } from './types'

/** Works out where paths and roads should run so that every place can be reached from the Clubhouse. */

export type Paving = typeof Surface.Path | typeof Surface.CartPath | typeof Surface.Road

/** Something a path can lead to: a building with a front door, or a bare spot. */
export interface Stop {
  rect: TileRect
  /** The way the door faces. A bare spot has none. */
  turn?: Turn
}

export interface PathProposal {
  /** New ground to pave. */
  tiles: Tile[]
  cost: number
  /** Places that would gain a connection. */
  joined: number
  /** Places no path can get to. */
  cutOff: number
  /** Trees and plants in the way. */
  cleared: number
  /** There is a Clubhouse, gate or other building to lead back to. */
  hub: boolean
}

const STEPS: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]]
/** Steeper than this across one tile and nobody can walk it. */
const TOO_STEEP = 1.15
const CELLS = GRID * GRID
const ti = (t: Tile) => t.z * GRID + t.x
const at = (i: number): Tile => ({ x: i % GRID, z: Math.floor(i / GRID) })
const inMap = (x: number, z: number) => x >= 0 && z >= 0 && x < GRID && z < GRID

/** Whether guests walk to this from the Clubhouse. Decor, blinds in the woods and things on the water need no path. */
export function wantsPath(type: ObjectType): boolean {
  const def = OBJECT_DEFS[type]
  return def.protected && !def.marina && def.ground !== 'woods' && !['pin', 'feeder', 'fountain', 'duckblind'].includes(type)
}

export const stopAt = (course: CourseManager, o: PlacedObject): Stop => ({ rect: course.rectOf(o), turn: o.turn })

/** Tiles beside a stop, with how far each is from its front door. */
function doorsteps({ rect, turn }: Stop): [number, number][] {
  if (turn === undefined) return [[ti(rect), 0]]
  // Worth walking round to the front for, unless something is in the way.
  const round = 3 + (rect.w + rect.d) * 1.2
  const out: [number, number][] = []
  STEPS.forEach(([dx, dz], side) => {
    const length = dx ? rect.d : rect.w
    for (let k = 0; k < length; k++) {
      const x = dx ? (dx < 0 ? rect.x - 1 : rect.x + rect.w) : rect.x + k
      const z = dz ? (dz < 0 ? rect.z - 1 : rect.z + rect.d) : rect.z + k
      if (inMap(x, z)) out.push([z * GRID + x, (side === turn ? 0 : round) + Math.abs(k - (length - 1) / 2) * 0.4])
    }
  })
  return out
}

/** Paved ground in connected pieces. Corners count, as painted paths often meet there. */
function pieces(terrain: TerrainManager): { label: Int32Array; tiles: number[][] } {
  const label = new Int32Array(CELLS)
  const tiles: number[][] = [[]]
  for (let i = 0; i < CELLS; i++) {
    if (label[i] || !isPaved(terrain.surfaces[i] as Surface)) continue
    const piece = [i]
    label[i] = tiles.length
    for (const n of piece) {
      const { x, z } = at(n)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!inMap(x + dx, z + dz)) continue
        const m = (z + dz) * GRID + x + dx
        if (label[m] || !isPaved(terrain.surfaces[m] as Surface)) continue
        label[m] = tiles.length
        piece.push(m)
      }
    }
    tiles.push(piece)
  }
  return { label, tiles }
}

/**
 * The cheapest sensible network. It grows out from the Clubhouse and always joins the nearest place next,
 * so branches share what is already there. Routes favour existing paths, front doors, gentle ground and
 * straight runs, and keep off greens, bunkers and fairways.
 * With `only`, just that place is joined to the network. `planned` is a building that is not there yet.
 */
export function proposePaths(terrain: TerrainManager, course: CourseManager, paving: Paving, only?: Stop, planned?: TileRect): PathProposal {
  const solid = new Set(planned ? [...tilesIn(planned)].map(ti) : [])
  const costOf = (i: number): number => {
    const { x, z } = at(i)
    if (solid.has(i)) return Infinity
    const o = course.objectAt({ x, z })
    if (o && OBJECT_DEFS[o.type].protected && !OBJECT_DEFS[o.type].walkable) return Infinity
    const s = terrain.surfaces[i] as Surface
    if (isPaved(s)) return 0.03
    if (terrain.depthOf(x, z) >= 0 || terrain.tileHeight(x, z) <= 0.01) return Infinity
    const corners = terrain.corners(x, z)
    const drop = Math.max(...corners) - Math.min(...corners)
    if (drop > TOO_STEEP) return Infinity
    const turf = s === Surface.Green || s === Surface.Bunker ? 14 : s === Surface.Fairway ? 5 : 0
    return 1 + turf + drop * 2.5 + (o ? 2 + OBJECT_DEFS[o.type].cost / 400 : 0)
  }
  const costs = new Float32Array(CELLS).fill(-1)
  const cost = (i: number) => (costs[i] < 0 ? (costs[i] = costOf(i)) : costs[i])

  const places = [...course.objects.values()].filter((o) => wantsPath(o.type))
  const rank = (o: PlacedObject) => (o.type === 'clubhouse' ? 2e9 : o.type === 'gate' ? 1e9 : OBJECT_DEFS[o.type].cost)
  const hub = places.reduce<PlacedObject | null>((best, o) => (!best || rank(o) > rank(best) ? o : best), null)
  const none: PathProposal = { tiles: [], cost: 0, joined: 0, cutOff: 0, cleared: 0, hub: hub !== null }
  if (!hub) return none

  const { label, tiles: piece } = pieces(terrain)
  const network = new Uint8Array(CELLS)
  const dist = new Float32Array(CELLS).fill(Infinity)
  const from = new Int32Array(CELLS).fill(-1)
  let heap = new Heap()
  const absorb = (i: number) => {
    for (const n of label[i] ? piece[label[i]] : [i]) {
      if (network[n]) continue
      network[n] = 1
      dist[n] = 0
      from[n] = -1
      heap.push(0, n)
    }
  }
  const hubSteps = doorsteps(stopAt(course, hub))
  const paved = hubSteps.filter(([i]) => label[i])
  for (const [i] of paved) absorb(i)
  // With nothing paved at its door yet, the first path starts there.
  if (!paved.length) for (const [i, extra] of hubSteps) {
    if (cost(i) === Infinity) continue
    dist[i] = cost(i) + extra
    heap.push(dist[i], i)
  }

  const goals: [number, number][][] = only ? [doorsteps(only)] : places.filter((o) => o !== hub).map((o) => doorsteps(stopAt(course, o)))
  if (!only) for (const tiles of piece) if (tiles.some((i) => terrain.surfaces[i] === Surface.Pier)) goals.push(tiles.map((i) => [i, 0]))
  if (only && only.turn !== undefined && only.rect.x === hub.x && only.rect.z === hub.z && !planned) return none
  const reached = goals.map((steps) => steps.some(([i]) => network[i]))
  const near = new Map<number, [number, number][]>()
  goals.forEach((steps, g) => {
    if (!reached[g]) for (const [i, extra] of steps) near.set(i, [...(near.get(i) ?? []), [g, extra]])
  })
  let left = reached.filter((r) => !r).length
  const wanted = left
  const route = new Set<number>()
  const via = new Int32Array(goals.length)
  const best = new Float32Array(goals.length).fill(Infinity)

  let rooted = paved.length > 0

  while (heap.size && left) {
    const [far, i] = heap.pop()
    if (i >= CELLS) {
      const g = i - CELLS
      if (reached[g] || far > best[g] + 1e-4) continue
      // Lay the route, then carry on growing from it.
      const steps: number[] = []
      for (let n = via[g]; n >= 0; n = from[n]) steps.push(n)
      if (!rooted) {
        // Until now a path could leave the Clubhouse by any side. From here on, everything joins the first one.
        rooted = true
        dist.fill(Infinity)
        from.fill(-1)
        best.fill(Infinity)
        heap = new Heap()
      }
      for (const n of steps) {
        if (!label[n]) route.add(n)
        absorb(n)
      }
      goals.forEach((stops, other) => {
        if (reached[other] || !stops.some(([n]) => network[n])) return
        reached[other] = true
        left--
      })
      continue
    }
    if (far > dist[i] + 1e-4) continue
    for (const [g, extra] of near.get(i) ?? []) {
      if (reached[g] || far + extra >= best[g]) continue
      best[g] = far + extra
      via[g] = i
      heap.push(best[g], CELLS + g)
    }
    const { x, z } = at(i)
    for (const [dx, dz] of STEPS) {
      if (!inMap(x + dx, z + dz)) continue
      const n = i + dz * GRID + dx
      const c = cost(n)
      if (c === Infinity) continue
      const bend = from[i] >= 0 && i - from[i] !== n - i ? 0.2 : 0
      const next = far + c + bend
      if (next >= dist[n] - 1e-4) continue
      dist[n] = next
      from[n] = i
      heap.push(next, n)
    }
  }

  // A road is two tiles wide wherever there is room.
  if (paving === Surface.Road) {
    for (const i of [...route]) {
      const { x, z } = at(i)
      for (const [dx, dz] of [[1, 0], [0, 1], [1, 1]]) {
        const n = (z + dz) * GRID + x + dx
        if (inMap(x + dx, z + dz) && !label[n] && cost(n) < 3) route.add(n)
      }
    }
  }
  const tiles = [...route].map(at)
  return { tiles, cost: tiles.length * surfaceCost(paving), joined: wanted - left, cutOff: left, cleared: tiles.filter((t) => course.objectAt(t)).length, hub: true }
}

/** Pave a proposal, clearing the plants in its way. Returns the number of tiles laid. */
export function layPaths(terrain: TerrainManager, course: CourseManager, paving: Paving, tiles: Tile[]): number {
  let laid = 0
  for (const t of tiles) {
    const o = course.objectAt(t)
    if (o && !OBJECT_DEFS[o.type].protected) course.clear({ ...t, w: 1, d: 1 })
    laid += terrain.paint({ ...t, w: 1, d: 1 }, paving)
  }
  return laid
}

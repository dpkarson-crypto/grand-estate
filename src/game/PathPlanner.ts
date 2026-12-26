import { catalogEntry } from './catalog'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { surfaceCost } from './EconomyManager'
import { Heap } from './Heap'
import { noise } from './noise'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, isPaved } from './types'
import type { ObjectType, PlacedObject, Tile, TileRect, Turn } from './types'

/** Works out where paths and roads should run so that every place can be reached from the Clubhouse. */

/** A street is a road with sidewalks, and a boulevard has bike lanes between the two. */
export type Paving = typeof Surface.Path | typeof Surface.CartPath | typeof Surface.Road | 'street' | 'boulevard'

/** Scenic routes curve past the best views. Direct ones are the cheapest. */
export type RouteStyle = 'scenic' | 'direct'

/** Something a path can lead to: a building with a front door, or a bare spot. */
export interface Stop {
  rect: TileRect
  /** The way the door faces. A bare spot has none. */
  turn?: Turn
  /** The only tile it can be reached from, such as the entrance of a car park. */
  mouth?: Tile
}

export interface PathProposal {
  /** New ground to pave. */
  tiles: Tile[]
  /** Sidewalks and bike lanes, along new roads and those already there. */
  sides: { tile: Tile; surface: Surface }[]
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
const ALL_WAYS: [number, number][] = [...STEPS, [1, 1], [-1, 1], [-1, -1], [1, -1]]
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

export const stopAt = (course: CourseManager, o: PlacedObject): Stop => {
  const mouth = catalogEntry(o.type)?.parking ? frontOf(o)[OBJECT_DEFS[o.type].size[0] >> 1] : undefined
  return { rect: course.rectOf(o), turn: o.turn, ...(mouth ? { mouth } : {}) }
}

/** The row of tiles along a building's front, from its left. */
function frontOf(o: PlacedObject): Tile[] {
  const [w, d] = OBJECT_DEFS[o.type].size
  return Array.from({ length: w }, (_, i) => {
    const p = toWorld(o, i + 0.5 - w / 2, d / 2 + 0.5)
    return { x: Math.floor(p.x), z: Math.floor(p.z) }
  })
}

/** Tiles beside a stop, with how far each is from its front door. */
function doorsteps({ rect, turn, mouth }: Stop): [number, number][] {
  if (mouth && inMap(mouth.x, mouth.z)) return [[ti(mouth), 0]]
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

/** What there is to look at from each tile, from 0 to 1: water, trees, flowers, fountains and golf greens. */
export function viewsOver(terrain: TerrainManager, course: CourseManager): Float32Array {
  const views = new Float32Array(CELLS)
  const add = (x: number, z: number, reach: number, worth: number) => {
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      if (inMap(x + dx, z + dz)) views[(z + dz) * GRID + x + dx] += worth * Math.max(0, 1 - Math.hypot(dx, dz) / (reach + 1))
    }
  }
  for (const o of course.objects.values()) {
    const { scenery } = OBJECT_DEFS[o.type]
    if (!scenery) continue
    const c = course.centerOf(o)
    // Woods count for less per tree, or every path would head for the forest.
    add(Math.floor(c.x), Math.floor(c.z), 3, Math.min(1, scenery * 0.14))
  }
  for (let i = 0; i < CELLS; i++) {
    const { x, z } = at(i)
    const s = terrain.surfaces[i]
    if (s === Surface.Green) add(x, z, 4, 0.06)
    // Only the water's edge, seen from a few steps back.
    else if (terrain.depthOf(x, z) > 0 && STEPS.some(([dx, dz]) => inMap(x + dx, z + dz) && terrain.depthOf(x + dx, z + dz) < 0)) add(x, z, 4, 0.2)
  }
  for (let i = 0; i < CELLS; i++) views[i] = Math.min(1, views[i])
  return views
}

/** Pull a run of points into an even curve. The ends stay where they are. */
export function smoothLine(points: { x: number; z: number }[], reach: number): { x: number; z: number }[] {
  const last = points.length - 1
  return points.map((p, i) => {
    const r = Math.min(reach, i, last - i)
    if (!r) return p
    let [x, z, sum] = [0, 0, 0]
    for (let k = -r; k <= r; k++) {
      const w = r + 1 - Math.abs(k)
      x += points[i + k].x * w
      z += points[i + k].z * w
      sum += w
    }
    return { x: x / sum, z: z / sum }
  })
}

/** Tiles under a line, each sharing an edge with the next. */
export function tilesUnder(line: { x: number; z: number }[]): number[] {
  const out: number[] = []
  const push = (x: number, z: number) => {
    const i = z * GRID + x
    if (out[out.length - 1] !== i) out.push(i)
  }
  line.forEach((p, k) => {
    const q = line[k + 1] ?? p
    for (let s = 0; s < 4; s++) {
      const [fx, fz] = [p.x + ((q.x - p.x) * s) / 4 + 0.5, p.z + ((q.z - p.z) * s) / 4 + 0.5]
      const [x, z] = [Math.floor(fx), Math.floor(fz)]
      if (out.length) {
        const { x: px, z: pz } = at(out[out.length - 1])
        // Across a corner, step through whichever tile the line passes nearer.
        if (px !== x && pz !== z) push(...((Math.abs(fx - px - 0.5) > Math.abs(fz - pz - 0.5) ? [x, pz] : [px, z]) as [number, number]))
      }
      push(x, z)
    }
  })
  return out
}

/**
 * The best sensible network. It grows out from the Clubhouse and always joins the nearest place next,
 * so branches share what is already there. Routes favour existing paths, front doors, gentle ground and
 * straight runs, and keep off greens, bunkers and fairways.
 * A scenic one pays a little more to pass trees, flowers, water and greens, goes round plants instead of
 * through them, and is drawn as smooth curves.
 * With `only`, just that place is joined to the network. `planned` is a building that is not there yet.
 */
export function proposePaths(terrain: TerrainManager, course: CourseManager, paving: Paving, only?: Stop, planned?: TileRect, style: RouteStyle = 'scenic'): PathProposal {
  const scenic = style === 'scenic'
  const lined = paving === 'street' || paving === 'boulevard'
  const views = scenic ? viewsOver(terrain, course) : null
  const solid = new Set(planned ? [...tilesIn(planned)].map(ti) : [])
  const costOf = (i: number): number => {
    const { x, z } = at(i)
    if (solid.has(i)) return Infinity
    const o = course.objectAt({ x, z })
    if (o && OBJECT_DEFS[o.type].protected && (!OBJECT_DEFS[o.type].walkable || catalogEntry(o.type)?.parking)) return Infinity
    const s = terrain.surfaces[i] as Surface
    if (isPaved(s)) return 0.03
    if (terrain.depthOf(x, z) >= 0 || terrain.tileHeight(x, z) <= 0.01) return Infinity
    const corners = terrain.corners(x, z)
    const drop = Math.max(...corners) - Math.min(...corners)
    if (drop > TOO_STEEP) return Infinity
    const turf = s === Surface.Green || s === Surface.Bunker ? 14 : s === Surface.Fairway ? 5 : 0
    if (!views) return 1 + turf + drop * 2.5 + (o ? 2 + OBJECT_DEFS[o.type].cost / 400 : 0)
    // A street needs space for its sidewalks.
    const wide = lined ? (paving === 'boulevard' ? 3 : 2) : 0
    const tight = wide > 0 && [-wide, wide].some((k) => [[k, 0], [0, k]].some(([dx, dz]) => {
      const n = inMap(x + dx, z + dz) ? course.objectAt({ x: x + dx, z: z + dz }) : null
      return n !== null && n !== undefined && OBJECT_DEFS[n.type].protected
    }))
    // Room to breathe beside walls, and a slow drift from side to side where there is nothing to look at.
    const crowded = STEPS.some(([dx, dz]) => {
      const n = inMap(x + dx, z + dz) ? course.objectAt({ x: x + dx, z: z + dz }) : null
      return solid.has(i + dz * GRID + dx) || (n && OBJECT_DEFS[n.type].height > 0 && OBJECT_DEFS[n.type].protected)
    })
    return 1.1 + turf * 1.4 + drop * 4 + (o ? 7 + OBJECT_DEFS[o.type].cost / 200 : 0) + (crowded ? 0.7 : 0) + (tight ? 0.8 : 0) - views[i] * 0.5 + (noise(x / 11, z / 11, 91) - 0.5) * 0.9
  }
  const costs = new Float32Array(CELLS).fill(-1)
  const cost = (i: number) => (costs[i] < 0 ? (costs[i] = costOf(i)) : costs[i])

  const places = [...course.objects.values()].filter((o) => wantsPath(o.type))
  const rank = (o: PlacedObject) => (o.type === 'clubhouse' ? 2e9 : o.type === 'gate' ? 1e9 : OBJECT_DEFS[o.type].cost)
  const hub = places.reduce<PlacedObject | null>((best, o) => (!best || rank(o) > rank(best) ? o : best), null)
  const none: PathProposal = { tiles: [], sides: [], cost: 0, joined: 0, cutOff: 0, cleared: 0, hub: hub !== null }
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

  /** Ground a curve may cross. The route itself may use more, where there was no other way. */
  const open = (i: number) => cost(i) < 4.5
  /** Redraw new stretches of a route as curves, keeping off anything the route went round. */
  const curved = (steps: number[]): number[] => {
    const out: number[] = []
    for (let a = 0; a < steps.length; ) {
      let b = a
      while (b < steps.length && !!label[steps[b]] === !!label[steps[a]]) b++
      const run = steps.slice(a, b)
      const line = run.map(at)
      const own = new Set(run)
      const tries = label[steps[a]] ? [0] : [7, 4, 2, 0]
      for (const reach of tries) {
        // Twice over rounds off what is left of the corners.
        const tiles = tilesUnder(reach ? smoothLine(smoothLine(line, reach), reach) : line)
        if (reach && !tiles.every((i) => own.has(i) || open(i))) continue
        out.push(...tiles)
        break
      }
      a = b
    }
    // Where two stretches meet at a corner, fill it in.
    return tilesUnder(out.map(at)).filter((i, k, all) => all.indexOf(i) === k && cost(i) < Infinity)
  }

  while (heap.size && left) {
    const far = heap.least
    const i = heap.pop()
    if (i >= CELLS) {
      const g = i - CELLS
      if (reached[g] || far > best[g] + 1e-4) continue
      // Lay the route, then carry on growing from it.
      let steps: number[] = []
      for (let n = via[g]; n >= 0; n = from[n]) steps.push(n)
      if (scenic) steps = curved(steps)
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
    for (const [dx, dz] of scenic ? ALL_WAYS : STEPS) {
      if (!inMap(x + dx, z + dz)) continue
      const n = i + dz * GRID + dx
      const c = cost(n)
      if (c === Infinity) continue
      const across = dx !== 0 && dz !== 0
      if (across && (cost(i + dx) === Infinity || cost(i + dz * GRID) === Infinity)) continue
      const bend = from[i] >= 0 && i - from[i] !== n - i ? (scenic ? 0.12 : 0.2) : 0
      const next = far + c * (across ? 1.414 : 1) + bend
      if (next >= dist[n] - 1e-4) continue
      dist[n] = next
      from[n] = i
      heap.push(next, n)
    }
  }

  // A road is two tiles wide wherever there is room.
  if (paving === Surface.Road || lined) {
    // Bays that open onto the road need it all along their front.
    for (const o of places) {
      const parking = catalogEntry(o.type)?.parking
      if (!parking || parking.aisle !== undefined) continue
      const front = frontOf(o).filter((t) => inMap(t.x, t.z)).map(ti)
      if (front.some((i) => route.has(i))) for (const i of front) if (!label[i] && cost(i) < Infinity) route.add(i)
    }
    for (const i of [...route]) {
      const { x, z } = at(i)
      for (const [dx, dz] of [[1, 0], [0, 1], [1, 1]]) {
        const n = (z + dz) * GRID + x + dx
        if (inMap(x + dx, z + dz) && !label[n] && cost(n) < 3) route.add(n)
      }
    }
  }
  const tiles = [...route].map(at)
  const sides = lined ? sidesOf(terrain, course, route, paving === 'boulevard', solid, only !== undefined) : []
  const price = tiles.length * surfaceCost(surfaceOf(paving)) + sides.reduce((sum, s) => sum + surfaceCost(s.surface), 0)
  return { tiles, sides, cost: price, joined: wanted - left, cutOff: left, cleared: [...tiles, ...sides.map((s) => s.tile)].filter((t) => course.objectAt(t)).length, hub: true }
}

export const surfaceOf = (paving: Paving): Surface => (paving === 'street' || paving === 'boulevard' ? Surface.Road : paving)

/** Sidewalks along both sides of the roads, with bike lanes inside them on a boulevard. */
function sidesOf(terrain: TerrainManager, course: CourseManager, route: Set<number>, lanes: boolean, solid: Set<number>, only: boolean): PathProposal['sides'] {
  const road = new Set(route)
  if (!only) terrain.surfaces.forEach((s, i) => s === Surface.Road && road.add(i))
  const isRoad = (i: number) => road.has(i) || terrain.surfaces[i] === Surface.Road
  const found = new Map<number, Surface>()
  const free = (i: number) => {
    const { x, z } = at(i)
    const s = terrain.surfaces[i] as Surface
    const o = course.objectAt({ x, z })
    if (solid.has(i) || isRoad(i) || (o && OBJECT_DEFS[o.type].protected)) return false
    if ([Surface.Green, Surface.Bunker, Surface.Fairway, Surface.Pier, Surface.CartPath].includes(s as 1) || terrain.depthOf(x, z) >= 0 || terrain.tileHeight(x, z) <= 0.01) return false
    const corners = terrain.corners(x, z)
    return Math.max(...corners) - Math.min(...corners) <= TOO_STEEP
  }
  const around = (from: Iterable<number>) => {
    const ring = new Set<number>()
    for (const i of from) {
      const { x, z } = at(i)
      for (const [dx, dz] of ALL_WAYS) if (inMap(x + dx, z + dz)) ring.add((z + dz) * GRID + x + dx)
    }
    return ring
  }
  const edge = around(road)
  const lined = new Set<number>()
  if (lanes) {
    for (const i of edge) {
      if (!free(i)) continue
      lined.add(i)
      if (terrain.surfaces[i] !== Surface.BikeLane) found.set(i, Surface.BikeLane)
    }
  }
  for (const i of lanes ? around(lined) : edge) if (!lined.has(i) && free(i) && !isPaved(terrain.surfaces[i] as Surface)) found.set(i, Surface.Sidewalk)
  return [...found].map(([i, surface]) => ({ tile: at(i), surface }))
}

/** Pave a proposal, clearing the plants in its way. Returns what it cost. */
export function layPaths(terrain: TerrainManager, course: CourseManager, paving: Paving, tiles: Tile[], sides: PathProposal['sides'] = []): number {
  const all = [...tiles.map((tile) => ({ tile, surface: surfaceOf(paving) })), ...sides]
  let paid = 0
  for (const { tile: t, surface } of all) {
    const o = course.objectAt(t)
    if (o && !OBJECT_DEFS[o.type].protected) course.clear({ ...t, w: 1, d: 1 })
    paid += terrain.paint({ ...t, w: 1, d: 1 }, surface) * surfaceCost(surface)
  }
  return paid
}

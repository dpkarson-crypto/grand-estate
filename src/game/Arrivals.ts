import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import { waysUpkeep } from './EconomyManager'
import type { Given } from './EconomyManager'
import { Heap } from './Heap'
import type { MarinaManager } from './MarinaManager'
import { smoothLine, tilesUnder } from './PathPlanner'
import { noise, smoothstep } from './noise'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, VERTS } from './types'
import type { PlacedObject, Tile, TileRect, Turn } from './types'

/** How the world reaches a new resort: a main road in from the edge of the map, an airport and a ferry dock. Islands have no road. */

interface Point {
  x: number
  z: number
}

/** Open ground kept free of all this in the middle, for the first buildings. */
const CLEAR = 9
/** The airport keeps this far from the middle, which leaves the best ground free. */
const NEAREST = 50
/** The road meets the edge of the map head on for this far. */
const STRAIGHT = 10
const CELLS = GRID * GRID
const WAYS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]
/** The lowest ground a road runs on. */
const ROAD_LOW = 0.55
export const FERRY_DRAFT = 0.9
/** The middle of the ferry's berth, in the dock's own space. */
export const BERTH: Point = { x: 1, z: 0 }

const cell = (t: Point) => Math.floor(t.z) * GRID + Math.floor(t.x)
const inMap = (x: number, z: number) => x >= 0 && z >= 0 && x < GRID && z < GRID
const rectAt = (x: number, z: number, r = 0): TileRect => ({ x: x - r, z: z - r, w: r * 2 + 1, d: r * 2 + 1 })

/** The part of the dock people stand on. The rest is water for the ferry. */
export function onDeck(dock: PlacedObject, x: number, z: number): boolean {
  const a = toWorld(dock, -2.5, -4)
  const b = toWorld(dock, -0.5, 4)
  return x + 0.5 > Math.min(a.x, b.x) && x + 0.5 < Math.max(a.x, b.x) && z + 0.5 > Math.min(a.z, b.z) && z + 0.5 < Math.max(a.z, b.z)
}

/** The ferry's way out to sea from its berth, or null when it is shut in. */
export const ferryRoute = (dock: PlacedObject, marina: MarinaManager): Tile[] | null =>
  marina.routeFrom(toWorld(dock, BERTH.x, BERTH.z), FERRY_DRAFT, dock.id, (x, z) => onDeck(dock, x, z))

export function layArrivals(terrain: TerrainManager, course: CourseManager, marina: MarinaManager): Given {
  return new Surveyor(terrain, course, marina).lay()
}

class Surveyor {
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly marina: MarinaManager
  private readonly middle: Tile
  /** Tiles that roads keep off. */
  private readonly shut = new Uint8Array(CELLS)
  /** Corners that later work leaves alone. */
  private readonly fixed = new Uint8Array(VERTS * VERTS)
  /** Tiles that are part of the way in. */
  private readonly laid = new Uint8Array(CELLS)
  private readonly given: Given = { ids: [], road: [], tiles: 0, upkeep: 0 }

  constructor(terrain: TerrainManager, course: CourseManager, marina: MarinaManager) {
    this.terrain = terrain
    this.course = course
    this.marina = marina
    this.middle = terrain.clearing()
    for (const t of tilesIn(rectAt(this.middle.x, this.middle.z, CLEAR))) this.shut[t.z * GRID + t.x] = 1
  }

  lay(): Given {
    const roads = this.terrain.land.kind !== 'islands'
    if (roads) this.mainRoad()
    const airport = this.airport()
    if (airport) this.join(toWorld(airport, 0, 5.5), roads)
    const landing = this.dock()
    if (landing) this.join(landing, roads)
    if (roads) this.given.tiles = this.terrain.surfaces.reduce((n, s) => n + (s === Surface.Road ? 1 : 0), 0)
    this.given.upkeep = waysUpkeep(this.terrain.surfaces)
    return this.given
  }

  // ---- Roads ----

  /** What a tile costs a road: more on slopes and by the water. Infinite where none can go. */
  private costs(): Float32Array {
    const { terrain } = this
    const out = new Float32Array(CELLS)
    for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) {
      const c = terrain.corners(x, z)
      const low = Math.min(...c)
      const drop = Math.max(...c) - low
      out[z * GRID + x] = this.shut[z * GRID + x] || low < -0.35 ? Infinity : 1 + drop * 9 + (low < 0.05 ? 9 : low < 0.5 ? 3 : 0) + noise(x / 34, z / 34, 47) * 2
    }
    return out
  }

  /** The cheapest way from any of the starts to the first tile that will do. */
  private trace(starts: number[], goal: (i: number) => boolean): Tile[] | null {
    const { end, from } = this.flood(starts, goal)
    if (end < 0) return null
    const out: Tile[] = []
    for (let n = end; n >= 0; n = from[n]) out.push({ x: n % GRID, z: Math.floor(n / GRID) })
    return out.reverse()
  }

  /** What it costs to get to each tile, stopping at the first that will do. */
  private flood(starts: number[], goal: (i: number) => boolean): { end: number; far: Float32Array; from: Int32Array } {
    const costs = this.costs()
    const far = new Float32Array(CELLS).fill(Infinity)
    const from = new Int32Array(CELLS).fill(-1)
    const heap = new Heap()
    for (const i of starts) {
      far[i] = 0
      heap.push(0, i)
    }
    while (heap.size) {
      const d = heap.least
      const i = heap.pop()
      if (d > far[i]) continue
      if (goal(i)) return { end: i, far, from }
      const [x, z] = [i % GRID, Math.floor(i / GRID)]
      for (const [dx, dz] of WAYS) {
        if (!inMap(x + dx, z + dz)) continue
        const n = i + dz * GRID + dx
        const next = Math.fround(d + costs[n] * (dx && dz ? 1.414 : 1))
        if (next >= far[n]) continue
        far[n] = next
        from[n] = i
        heap.push(next, n)
      }
    }
    return { end: -1, far, from }
  }

  /** Tiles just outside the clearing. */
  private get ring(): number[] {
    const { middle } = this
    const out: number[] = []
    for (const { x, z } of tilesIn(rectAt(middle.x, middle.z, CLEAR + 8))) {
      const far = Math.hypot(x - middle.x, z - middle.z)
      if (far >= CLEAR + 5 && far < CLEAR + 6.5) out.push(z * GRID + x)
    }
    return out
  }

  /** Round off a route as far as the ground allows. */
  private curve(tiles: Tile[], reaches: number[]): Point[] {
    for (const reach of reaches) {
      const line = smoothLine(smoothLine(tiles, reach), reach)
      if (line.every((p) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dz) => {
        const [x, z] = [Math.round(p.x) + dx, Math.round(p.z) + dz]
        return !inMap(x, z) || (this.terrain.depthOf(x, z) < -0.1 && !this.shut[z * GRID + x])
      })))) return line
    }
    return tiles
  }

  /** From the edge of the map to just short of the clearing. */
  private mainRoad(): void {
    const { terrain } = this
    /** The way straight out to the edge from here, if it is dry there and beyond. */
    const outward = (i: number): Tile[] | null => {
      const [x, z] = [i % GRID, Math.floor(i / GRID)]
      const side = x === STRAIGHT ? [-1, 0] : x === GRID - 1 - STRAIGHT ? [1, 0] : z === STRAIGHT ? [0, -1] : z === GRID - 1 - STRAIGHT ? [0, 1] : null
      const along = side?.[0] ? z : x
      if (!side || along < 45 || along > GRID - 45) return null
      const heights: number[] = []
      for (let k = 0; k < STRAIGHT + 60; k++) for (const o of [-2, 0, 2]) {
        const [px, pz] = [x + side[0] * k + side[1] * o + 0.5, z + side[1] * k + side[0] * o + 0.5]
        heights.push(inMap(px, pz) ? terrain.heightAt(px, pz) : terrain.beyond(px, pz))
      }
      if (Math.min(...heights) < 0.4 || Math.max(...heights) - Math.min(...heights) > 7) return null
      return Array.from({ length: STRAIGHT }, (_, k) => ({ x: x + side[0] * (k + 1), z: z + side[1] * (k + 1) }))
    }
    const way = this.trace(this.ring, (i) => outward(i) !== null)
    if (!way) return
    const out = outward(cell(way[way.length - 1]))!
    const line = [...this.curve(way, [20, 14, 9, 5, 3, 0]), ...out].reverse()
    this.pave(line, 1.5, Surface.Road)
    this.given.road = line.filter((_, i) => i % 2 === 0 || i === line.length - 1).flatMap((p) => [Math.round((p.x + 0.5) * 100) / 100, Math.round((p.z + 0.5) * 100) / 100])
  }

  /** A side road, or a path on the islands, to the nearest part of what is there. */
  private join(start: Point, roads: boolean): void {
    const from = { x: Math.floor(start.x), z: Math.floor(start.z) }
    if (!inMap(from.x, from.z)) return
    const { middle } = this
    const joined = this.laid.some((n) => n > 0)
    const goal = joined || roads
      ? (i: number) => this.laid[i] === 1
      : (i: number) => Math.hypot((i % GRID) - middle.x, Math.floor(i / GRID) - middle.z) < CLEAR + 3.5
    const way = this.trace([cell(from)], goal)
    if (way) this.pave(this.curve(way, [14, 9, 6, 4, 2, 0]), 1, roads ? Surface.Road : Surface.Path)
  }

  /** Clear, grade and surface a strip along a line of tiles. */
  private pave(line: Point[], half: number, surface: Surface): void {
    const { terrain, course } = this
    // The road climbs more evenly than the land does.
    const raw = line.map((p) => ({ x: Math.max(ROAD_LOW, terrain.heightAt(p.x + 0.5, p.z + 0.5)), z: 0 }))
    const grade = smoothLine(smoothLine(raw, 12), 8).map((p) => p.x)
    const near = new Map<number, [number, number]>()
    const reach = half + 7
    /** Level this far to each side, which takes in every corner of the tiles to be laid. */
    const core = half + 1.4
    line.forEach((p, i) => {
      for (let z = Math.ceil(p.z + 0.5 - reach); z <= p.z + 0.5 + reach; z++) for (let x = Math.ceil(p.x + 0.5 - reach); x <= p.x + 0.5 + reach; x++) {
        if (x < 0 || z < 0 || x >= VERTS || z >= VERTS) continue
        const far = Math.hypot(x - p.x - 0.5, z - p.z - 0.5)
        const known = near.get(z * VERTS + x)
        if (far <= reach && (!known || far < known[0])) near.set(z * VERTS + x, [far, grade[i]])
      }
    })
    for (const [i, [far, height]] of near) {
      // Leave the bed of the sea as it is.
      if (this.fixed[i] || (terrain.heights[i] <= 0 && far > core)) continue
      const hold = 1 - smoothstep(core, reach, far)
      terrain.heights[i] += (height - terrain.heights[i]) * hold
      if (far <= core) this.fixed[i] = 1
    }
    terrain.settle()

    const tiles = new Set<number>()
    if (surface === Surface.Road && half > 1) {
      for (const p of line) for (const t of tilesIn(rectAt(Math.round(p.x), Math.round(p.z), 2))) if (Math.hypot(t.x - p.x, t.z - p.z) <= half) tiles.add(t.z * GRID + t.x)
    } else {
      for (const i of tilesUnder(line)) for (const k of surface === Surface.Road ? [0, 1, GRID, GRID + 1] : [0]) {
        const o = i + k < CELLS ? course.objectAt({ x: (i + k) % GRID, z: Math.floor((i + k) / GRID) }) : null
        if (i + k < CELLS && !(o && OBJECT_DEFS[o.type].protected)) tiles.add(i + k)
      }
    }
    for (const i of tiles) {
      const [x, z] = [i % GRID, Math.floor(i / GRID)]
      for (const t of tilesIn(rectAt(x, z, half > 1 ? 2 : 1))) {
        const o = course.objectAt(t)
        if (o && !OBJECT_DEFS[o.type].protected) course.clear({ ...t, w: 1, d: 1 })
      }
      if (terrain.tileSurface(x, z) !== Surface.Road) terrain.paint({ x, z, w: 1, d: 1 }, surface)
      this.laid[i] = 1
    }
  }

  // ---- The airport ----

  /** The nearest long, level strip with a clear way in, facing the road. */
  private airport(): PlacedObject | null {
    const { terrain, course, middle } = this
    const [long, deep] = OBJECT_DEFS.airport.size
    let best: { center: Tile; turn: Turn; height: number } | null = null
    let least = Infinity
    // How far each spot is from the middle by road, which may have to go round a lake.
    const { far } = this.flood(this.ring, () => false)
    for (const upright of [false, true]) {
      const [w, d] = upright ? [deep, long] : [long, deep]
      for (let z = 6; z + d < GRID - 6; z += 3) for (let x = 6; x + w < GRID - 6; x += 3) {
        const c = { x: x + w / 2, z: z + d / 2 }
        const away = Math.hypot(c.x - middle.x, c.z - middle.z)
        if (away < NEAREST || away > 170 || away >= least) continue
        if (x - 2 < middle.x + CLEAR && x + w + 2 > middle.x - CLEAR && z - 2 < middle.z + CLEAR && z + d + 2 > middle.z - CLEAR) continue
        let [low, high, sum, n, blocked] = [Infinity, -Infinity, 0, 0, false]
        for (let b = -1; b <= d + 1 && !blocked; b += 2) for (let a = -1; a <= w + 1; a += 2) {
          const h = terrain.vertexHeight(x + a, z + b)
          ;[low, high, sum, n] = [Math.min(low, h), Math.max(high, h), sum + h, n + 1]
          if (h < 0.35 || this.laid[(z + b) * GRID + x + a]) {
            blocked = true
            break
          }
        }
        if (blocked) continue
        let score = away + (high - low) * 22 + Math.max(0, far[cell(c)] - away * 1.6)
        if (score >= least) continue
        // Hills in the way of a plane coming in or going out.
        for (const way of [-1, 1]) for (let k = 18; k < 130; k += 6) {
          const [px, pz] = upright ? [c.x, c.z + way * k] : [c.x + way * k, c.z]
          const over = (inMap(px, pz) ? terrain.heightAt(px, pz) : terrain.beyond(px, pz)) - sum / n - (k - 14) * 0.2
          if (over > 0) score += over * 8
        }
        if (score >= least) continue
        // The terminal looks towards the middle of the resort.
        const turn: Turn = upright ? (middle.x < c.x ? 1 : 3) : middle.z > c.z ? 0 : 2
        best = { center: { x: x + Math.floor(w / 2), z: z + Math.floor(d / 2) }, turn, height: Math.max(0.7, sum / n) }
        least = score
      }
    }
    if (!best) return null
    const rect = course.footprint('airport', best.center, best.turn)
    const { x, z, w, d } = rect
    terrain.sculpt('flatten', { x: x - 1, z: z - 1, w: w + 2, d: d + 2 }, best.height)
    const flat = best.turn % 2 ? { x: x - 1, z: z - 9, w: w + 2, d: d + 18 } : { x: x - 9, z: z - 1, w: w + 18, d: d + 2 }
    for (const t of tilesIn(flat)) course.clear({ ...t, w: 1, d: 1 })
    if (!course.place('airport', best.center, best.turn).ok) return null
    for (const t of tilesIn({ x, z, w: w + 1, d: d + 1 })) this.fixed[t.z * VERTS + t.x] = 1
    for (const t of tilesIn({ x: x - 1, z: z - 1, w: w + 2, d: d + 2 })) this.shut[t.z * GRID + t.x] = 1
    const o = course.objectAt(best.center)!
    // Its forecourt stays open to the road.
    for (let k = -2; k <= 2; k++) this.shut[cell(toWorld(o, k, 5.5))] = 0
    this.given.ids.push(o.id)
    return o
  }

  // ---- The ferry dock ----

  /** A pier from the nearest shore out to deep water, with the dock at its end. Returns where the pier meets the land. */
  private dock(): Point | null {
    const { terrain, course, marina, middle } = this
    const deep = (x: number, z: number) => inMap(x, z) && terrain.depthOf(x, z) >= FERRY_DRAFT + 0.05
    const { far } = this.flood(this.ring, () => false)
    const sites: { land: Tile; tiles: Tile[]; turn: Turn; score: number }[] = []
    for (let z = 4; z < GRID - 4; z++) for (let x = 4; x < GRID - 4; x++) {
      if (terrain.depthOf(x, z) >= 0 || this.shut[z * GRID + x] || terrain.tileHeight(x, z) > 1.2) continue
      for (let turn = 0; turn < 4; turn++) {
        const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][turn]
        if (terrain.depthOf(x + dx, z + dz) < 0) continue
        let k = 1
        while (k < 26 && inMap(x + dx * k, z + dz * k) && !deep(x + dx * k, z + dz * k) && terrain.depthOf(x + dx * k, z + dz * k) >= 0) k++
        // The dock and a ferry's length beyond it need deep water, with room to either side.
        let fits = k < 26
        for (let a = 0; a < 17 && fits; a += 2) for (const b of [-6, -3, 0, 3, 6]) if (!deep(x + dx * (k + a) - dz * b, z + dz * (k + a) + dx * b)) fits = false
        if (!fits) continue
        const tiles = Array.from({ length: k }, (_, n) => ({ x: x + dx * (n + 1), z: z + dz * (n + 1) }))
        const away = Math.hypot(x - middle.x, z - middle.z)
        sites.push({ land: { x, z }, tiles, turn: turn as Turn, score: away + k * 1.5 + Math.max(0, far[z * GRID + x] - away * 1.6) })
      }
    }
    sites.sort((a, b) => a.score - b.score)
    let tries = 0
    const failed: Tile[] = []
    for (const { land, tiles, turn } of sites) {
      // One closed bay is enough to learn that the next spot along it is closed too.
      if (failed.some((f) => Math.hypot(f.x - land.x, f.z - land.z) < 14)) continue
      if (tries++ > 40) break
      const end = tiles[tiles.length - 1]
      const [w, d] = turn % 2 ? [8, 5] : [5, 8]
      let [ox, oz] = [-1.5, 4.5]
      for (let i = 0; i < turn; i++) [ox, oz] = [-oz, ox]
      const center = { x: Math.round(end.x + 0.5 - ox - w / 2) + Math.floor(w / 2), z: Math.round(end.z + 0.5 - oz - d / 2) + Math.floor(d / 2) }
      for (const t of tiles) terrain.setPier(t, true)
      const placed = course.place('ferryport', center, turn)
      const o = placed.ok ? course.objectAt(center) : null
      if (o && ferryRoute(o, marina)) {
        this.given.ids.push(o.id)
        for (const t of tiles) this.shut[t.z * GRID + t.x] = 1
        course.clear(rectAt(land.x, land.z, 1))
        return { x: land.x + 0.5, z: land.z + 0.5 }
      }
      if (o) course.clear(course.rectOf(o))
      for (const t of tiles) terrain.setPier(t, false)
      failed.push(land)
    }
    return null
  }
}

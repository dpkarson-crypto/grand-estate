import type { CourseManager } from './CourseManager'
import { tilesIn } from './CourseManager'
import type { TerrainManager } from './TerrainManager'
import { GRID, Surface } from './types'
import type { Tile, TileRect } from './types'

const REFRESH_MS = 500
const FIELDS_PER_FRAME = 3
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

interface Field {
  distance: Float32Array
  version: number
  builtAt: number
}

/** Walking routes. Each destination has one distance map that every guest shares. */
export class Navigation {
  private readonly fields = new Map<string, Field>()
  private readonly cost = new Float32Array(GRID * GRID)
  private costVersion = -1
  private budget = FIELDS_PER_FRAME
  private terrain: TerrainManager
  private course: CourseManager

  constructor(terrain: TerrainManager, course: CourseManager) {
    this.terrain = terrain
    this.course = course
  }

  beginFrame(): void {
    this.budget = FIELDS_PER_FRAME
  }

  private get version(): number {
    return this.terrain.heightVersion + this.terrain.surfaceVersion + this.course.version
  }

  /** Distances to a destination, or null while the map waits its turn to be built. */
  to(rect: TileRect, now: number): Float32Array | null {
    const key = `${rect.x},${rect.z},${rect.w},${rect.d}`
    const field = this.fields.get(key)
    if (field && (field.version === this.version || now - field.builtAt < REFRESH_MS || this.budget <= 0)) return field.distance
    if (this.budget <= 0) return null
    this.budget--
    if (this.fields.size > 80) this.fields.clear()
    const distance = this.build(rect)
    this.fields.set(key, { distance, version: this.version, builtAt: now })
    return distance
  }

  /** The neighbouring tile that gets a walker closer, or null if there is no route. */
  next(distance: Float32Array, from: Tile): Tile | null {
    let best: Tile | null = null
    let bestDistance = distance[from.z * GRID + from.x]
    for (const [dx, dz] of STEPS) {
      const x = from.x + dx
      const z = from.z + dz
      if (!this.terrain.inBounds(x, z) || (dx && dz && !this.canCut(from, dx, dz))) continue
      const d = distance[z * GRID + x]
      if (d < bestDistance) {
        best = { x, z }
        bestDistance = d
      }
    }
    return best
  }

  isPaved(tile: Tile): boolean {
    const s = this.terrain.tileSurface(tile.x, tile.z)
    return s === Surface.Path || s === Surface.Pier
  }

  private canCut(from: Tile, dx: number, dz: number): boolean {
    this.refreshCost()
    return this.cost[from.z * GRID + from.x + dx] < Infinity && this.cost[(from.z + dz) * GRID + from.x] < Infinity
  }

  /** Price of stepping onto each tile. Buildings and water are closed. */
  private refreshCost(): void {
    if (this.costVersion === this.version) return
    this.costVersion = this.version
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const s = this.terrain.tileSurface(x, z)
        const pier = s === Surface.Pier
        const corners = this.terrain.corners(x, z)
        let c = pier || s === Surface.Path ? 1 : s === Surface.Rough || s === Surface.Bunker || s === Surface.Beach ? 3 : 2
        if (!pier) {
          if (this.terrain.tileHeight(x, z) <= 0) c = Infinity
          c += Math.max(0, Math.max(...corners) - Math.min(...corners) - 0.3) * 4
        }
        const o = this.course.objectAt({ x, z })
        if (o && o.type !== 'tee' && o.type !== 'pin') c = o.type === 'pine' || o.type === 'palm' || o.type === 'flowers' ? c + 6 : o.type === 'buoy' ? c : Infinity
        this.cost[z * GRID + x] = c
      }
    }
  }

  /** Dijkstra outward from the destination. Buildings get a distance at their edge but are never crossed. */
  private build(rect: TileRect): Float32Array {
    this.refreshCost()
    const distance = new Float32Array(GRID * GRID).fill(Infinity)
    const heap = new Heap()
    for (const t of tilesIn(rect)) {
      distance[t.z * GRID + t.x] = 0
      heap.push(0, t.z * GRID + t.x)
    }
    while (heap.size) {
      const [d, i] = heap.pop()
      if (d > distance[i] || (d > 0 && this.cost[i] === Infinity)) continue
      const from = { x: i % GRID, z: Math.floor(i / GRID) }
      const step = this.cost[i] === Infinity ? 1 : this.cost[i]
      for (const [dx, dz] of STEPS) {
        const x = from.x + dx
        const z = from.z + dz
        if (!this.terrain.inBounds(x, z) || (dx && dz && !this.canCut(from, dx, dz))) continue
        const n = z * GRID + x
        // Match the array's precision, or rounding makes fresh entries look out of date.
        const next = Math.fround(d + step * (dx && dz ? 1.414 : 1))
        if (next < distance[n]) {
          distance[n] = next
          heap.push(next, n)
        }
      }
    }
    return distance
  }
}

/** Small binary heap of [priority, value] pairs. */
export class Heap {
  private readonly items: [number, number][] = []

  get size(): number {
    return this.items.length
  }

  push(priority: number, value: number): void {
    const a = this.items
    let i = a.push([priority, value]) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent][0] <= a[i][0]) break
      ;[a[parent], a[i]] = [a[i], a[parent]]
      i = parent
    }
  }

  pop(): [number, number] {
    const a = this.items
    const top = a[0]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      for (let i = 0; ; ) {
        let least = i
        for (const child of [i * 2 + 1, i * 2 + 2]) if (child < a.length && a[child][0] < a[least][0]) least = child
        if (least === i) break
        ;[a[least], a[i]] = [a[i], a[least]]
        i = least
      }
    }
    return top
  }
}

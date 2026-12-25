import { DEFAULT_LAND, TERRAINS, landform, sameLand } from './Landforms'
import type { Land, Landform } from './Landforms'
import { clamp, smoothstep } from './noise'
import { GRID, PIER_HEIGHT, Surface, VERTS } from './types'
import type { SculptOp, Tile, TileRect } from './types'

export const MIN_HEIGHT = -3
export const MAX_HEIGHT = 16
/** Natural peaks stop here, which leaves room to build on them. */
const PEAK = 14
/** Largest height difference allowed between neighbouring vertices. */
export const MAX_STEP = 0.75
export const SCULPT_STEP = 0.25
/** Dredging stops here, deep enough for any boat. */
export const DREDGE_DEPTH = -2.4

const vi = (x: number, z: number) => z * VERTS + x
const ti = (x: number, z: number) => z * GRID + x
/**
 * Owns vertex heights and per-tile surfaces. Consumers watch the version
 * counters to learn when to refresh their copies.
 */
export class TerrainManager {
  readonly heights = new Float32Array(VERTS * VERTS)
  readonly surfaces = new Uint8Array(GRID * GRID)
  heightVersion = 1
  surfaceVersion = 1

  /** What the land was before anyone built on it. */
  land: Land = DEFAULT_LAND
  shape: Landform = landform(DEFAULT_LAND)

  constructor(land: Land = DEFAULT_LAND) {
    this.generate(land)
  }

  /** Fresh land of a kind. */
  generate(land: Land): void {
    this.setLand(land)
    for (let z = 0; z < VERTS; z++) {
      for (let x = 0; x < VERTS; x++) this.heights[vi(x, z)] = clamp(this.shape.height(x, z), -2.6, PEAK)
    }
    this.spread(Array.from(this.heights.keys()), 1)
    this.paintWild()
    this.heightVersion++
    this.surfaceVersion++
  }

  /** Give every tile the surface it has in nature. */
  paintWild(): void {
    const { wild } = TERRAINS[this.land.kind]
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) this.surfaces[ti(x, z)] = this.tileHeight(x, z) < 0.3 ? Surface.Beach : wild === Surface.Dirt && this.shape.lush(x, z) > 0.5 ? Surface.Grass : wild
    }
  }

  private setLand(land: Land): void {
    if (sameLand(land, this.land)) return
    this.land = land
    this.shape = landform(land)
  }

  /** Land beyond the map. It meets the map at whatever height the edge has been given. */
  beyond(x: number, z: number): number {
    const ex = clamp(x, 0, GRID)
    const ez = clamp(z, 0, GRID)
    const blend = 1 - smoothstep(0, 9, Math.max(Math.abs(x - ex), Math.abs(z - ez)))
    const h = this.shape.height(x, z)
    return blend ? h + (this.heightAt(ex, ez) - this.shape.height(ex, ez)) * blend : h
  }

  /** The best open ground near the middle of the map, to start building on. */
  clearing(): Tile {
    const flat = new Float32Array(GRID * GRID)
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const c = this.corners(x, z)
        flat[ti(x, z)] = Math.min(...c) > 0.3 && Math.max(...c) - Math.min(...c) < 0.35 ? 1 : 0
      }
    }
    let best = { x: GRID / 2, z: GRID / 2 }
    let most = -Infinity
    const reach = 9
    for (let z = reach; z < GRID - reach; z += 3) {
      for (let x = reach; x < GRID - reach; x += 3) {
        let sum = 0
        for (let dz = -reach; dz <= reach; dz += 2) for (let dx = -reach; dx <= reach; dx += 2) sum += flat[ti(x + dx, z + dz)]
        const score = sum - Math.hypot(x - GRID / 2, z - GRID / 2) * 0.35
        if (score > most) [best, most] = [{ x, z }, score]
      }
    }
    return best
  }

  /** Lift anything steeper than the slope limit. Used after pasting in an older, smaller map. */
  settle(): void {
    this.spread(Array.from(this.heights.keys()), 1)
    this.heightVersion++
  }

  inBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < GRID && z < GRID
  }

  vertexHeight(x: number, z: number): number {
    return this.heights[vi(clamp(x, 0, GRID), clamp(z, 0, GRID))]
  }

  /** Heights of a tile's corners in the order NW, NE, SW, SE. */
  corners(x: number, z: number): [number, number, number, number] {
    return [this.heights[vi(x, z)], this.heights[vi(x + 1, z)], this.heights[vi(x, z + 1)], this.heights[vi(x + 1, z + 1)]]
  }

  tileHeight(x: number, z: number): number {
    const [a, b, c, d] = this.corners(x, z)
    return (a + b + c + d) / 4
  }

  tileSurface(x: number, z: number): Surface {
    return this.surfaces[ti(x, z)] as Surface
  }

  /** Deck height for a pier tile. The deck clears both the water and the land beneath it. */
  deckHeight(x: number, z: number): number {
    return Math.max(PIER_HEIGHT, Math.max(...this.corners(x, z)) + 0.05)
  }

  /** Terrain height at any point, on the same triangles the renderer draws. */
  heightAt(x: number, z: number): number {
    const tx = clamp(Math.floor(x), 0, GRID - 1)
    const tz = clamp(Math.floor(z), 0, GRID - 1)
    const fx = clamp(x - tx, 0, 1)
    const fz = clamp(z - tz, 0, 1)
    const [a, b, c, d] = this.corners(tx, tz)
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz)
  }

  /** What a ball or a guest stands on: terrain, or the pier deck. */
  groundAt(x: number, z: number): number {
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    if (!this.inBounds(tx, tz)) return this.beyond(x, z)
    return this.tileSurface(tx, tz) === Surface.Pier ? this.deckHeight(tx, tz) : this.heightAt(x, z)
  }

  /** Slope of the ground as [dh/dx, dh/dz]. */
  gradientAt(x: number, z: number): [number, number] {
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    if (!this.inBounds(tx, tz) || this.tileSurface(tx, tz) === Surface.Pier) return [0, 0]
    const [a, b, c, d] = this.corners(tx, tz)
    return x - tx + (z - tz) <= 1 ? [b - a, c - a] : [d - c, d - b]
  }

  /**
   * Surface at a point. Painted areas have rounded corners, and the terrain
   * shader uses the same rule, so the ball reacts to what the player sees.
   */
  surfaceAt(x: number, z: number): Surface {
    const tx = clamp(Math.floor(x), 0, GRID - 1)
    const tz = clamp(Math.floor(z), 0, GRID - 1)
    if (this.tileSurface(tx, tz) === Surface.Pier) return Surface.Pier

    const bx = Math.floor(x - 0.5)
    const bz = Math.floor(z - 0.5)
    const fx = x - 0.5 - bx
    const fz = z - 0.5 - bz
    const weights = new Map<Surface, number>()
    let best: Surface = Surface.Grass
    let bestWeight = -1
    for (const [ox, oz, w] of [
      [0, 0, (1 - fx) * (1 - fz)],
      [1, 0, fx * (1 - fz)],
      [0, 1, (1 - fx) * fz],
      [1, 1, fx * fz],
    ]) {
      const s = this.visibleSurface(clamp(bx + ox, 0, GRID - 1), clamp(bz + oz, 0, GRID - 1))
      const total = (weights.get(s) ?? 0) + w
      weights.set(s, total)
      if (total > bestWeight) {
        best = s
        bestWeight = total
      }
    }
    return best
  }

  /** Surface drawn on the terrain mesh. Piers are separate decks above sand. */
  visibleSurface(x: number, z: number): Surface {
    const s = this.tileSurface(x, z)
    return s === Surface.Pier ? Surface.Beach : s
  }

  /** Square brush centred on a tile, clipped to the map. */
  brush(center: Tile, size: number): TileRect {
    const r = Math.floor(size / 2)
    const x = Math.max(0, center.x - r)
    const z = Math.max(0, center.z - r)
    return { x, z, w: Math.min(GRID, center.x + r + 1) - x, d: Math.min(GRID, center.z + r + 1) - z }
  }

  sculpt(op: SculptOp, rect: TileRect, targetHeight = 0): void {
    const verts = this.vertsIn(rect)
    if (op === 'raise') {
      for (const i of verts) this.heights[i] = Math.min(MAX_HEIGHT, this.heights[i] + SCULPT_STEP)
      this.spread(verts, 1)
    } else if (op === 'lower') {
      for (const i of verts) this.heights[i] = Math.max(MIN_HEIGHT, this.heights[i] - SCULPT_STEP)
      this.spread(verts, -1)
    } else if (op === 'dredge') {
      for (const i of verts) if (this.heights[i] > DREDGE_DEPTH) this.heights[i] = Math.max(DREDGE_DEPTH, this.heights[i] - SCULPT_STEP * 2)
      this.spread(verts, -1)
    } else if (op === 'flatten') {
      const h = clamp(targetHeight, MIN_HEIGHT, MAX_HEIGHT)
      for (const i of verts) this.heights[i] = h
      this.spread(verts, 1)
      this.spread(verts, -1)
    } else {
      const next = verts.map((i) => {
        const x = i % VERTS
        const z = Math.floor(i / VERTS)
        const around =
          this.vertexHeight(x - 1, z) + this.vertexHeight(x + 1, z) + this.vertexHeight(x, z - 1) + this.vertexHeight(x, z + 1)
        return this.heights[i] * 0.5 + around * 0.125
      })
      verts.forEach((i, n) => (this.heights[i] = next[n]))
      // Untouched neighbours may now be too high for the smoothed ground, so they seed the spread too.
      const x = Math.max(0, rect.x - 1)
      const z = Math.max(0, rect.z - 1)
      this.spread(
        this.vertsIn({ x, z, w: Math.min(GRID, rect.x + rect.w + 1) - x, d: Math.min(GRID, rect.z + rect.d + 1) - z }),
        1,
      )
    }
    this.heightVersion++
  }

  /** Water over the shallowest part of a tile. Negative on land. */
  depthOf(x: number, z: number): number {
    return -Math.max(...this.corners(x, z))
  }

  /** Paint land. Water and piers are left alone. Returns the number of tiles changed. */
  paint(rect: TileRect, surface: Surface): number {
    let changed = 0
    for (let z = rect.z; z < rect.z + rect.d; z++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const i = ti(x, z)
        if (this.surfaces[i] === surface || this.surfaces[i] === Surface.Pier || this.depthOf(x, z) >= 0) continue
        this.surfaces[i] = surface
        changed++
      }
    }
    if (changed) this.surfaceVersion++
    return changed
  }

  /** Lay or lift pier decking. The caller checks the rules. */
  setPier(tile: Tile, laid: boolean): void {
    this.surfaces[ti(tile.x, tile.z)] = laid ? Surface.Pier : Surface.Beach
    this.surfaceVersion++
  }

  snapshotHeights(): Float32Array {
    return this.heights.slice()
  }

  restoreHeights(copy: Float32Array): void {
    this.heights.set(copy)
    this.heightVersion++
  }

  restore(heights: Float32Array, surfaces: Uint8Array, land: Land): void {
    this.setLand(land)
    this.heights.set(heights)
    this.surfaces.set(surfaces)
    this.heightVersion++
    this.surfaceVersion++
  }

  private vertsIn(rect: TileRect): number[] {
    const out: number[] = []
    for (let z = rect.z; z <= rect.z + rect.d; z++) {
      for (let x = rect.x; x <= rect.x + rect.w; x++) out.push(vi(x, z))
    }
    return out
  }

  /**
   * Push the slope limit outward from edited vertices. Direction 1 lifts
   * neighbours that are too low, and -1 drops neighbours that are too high.
   */
  private spread(seeds: number[], direction: 1 | -1): void {
    const queue = seeds.slice()
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]
      const x = i % VERTS
      const z = Math.floor(i / VERTS)
      const limit = this.heights[i] - MAX_STEP * direction
      const visit = (n: number) => {
        if ((limit - this.heights[n]) * direction > 1e-5) {
          this.heights[n] = limit
          queue.push(n)
        }
      }
      if (x > 0) visit(i - 1)
      if (x < GRID) visit(i + 1)
      if (z > 0) visit(i - VERTS)
      if (z < GRID) visit(i + VERTS)
    }
  }
}

import { GRID, PIER_HEIGHT, Surface, VERTS, WATER_LEVEL } from './types'
import type { SculptOp, Tile, TileRect } from './types'

export const MIN_HEIGHT = -3
export const MAX_HEIGHT = 9
/** Largest height difference allowed between neighbouring vertices. */
export const MAX_STEP = 0.75
export const SCULPT_STEP = 0.25

const vi = (x: number, z: number) => z * VERTS + x
const ti = (x: number, z: number) => z * GRID + x
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function hash(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth value noise in the range 0 to 1. */
function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smoothstep(0, 1, x - ix)
  const fz = smoothstep(0, 1, z - iz)
  const top = hash(ix, iz, seed) * (1 - fx) + hash(ix + 1, iz, seed) * fx
  const bottom = hash(ix, iz + 1, seed) * (1 - fx) + hash(ix + 1, iz + 1, seed) * fx
  return top * (1 - fz) + bottom * fz
}

/**
 * Owns vertex heights and per-tile surfaces. Consumers watch the version
 * counters to learn when to refresh their copies.
 */
export class TerrainManager {
  readonly heights = new Float32Array(VERTS * VERTS)
  readonly surfaces = new Uint8Array(GRID * GRID)
  heightVersion = 1
  surfaceVersion = 1

  constructor(seed = 7) {
    this.generate(seed)
  }

  /** Sea to the south and west, rolling grass inland, hills in the north-east. */
  generate(seed: number): void {
    for (let z = 0; z < VERTS; z++) {
      for (let x = 0; x < VERTS; x++) {
        const u = x / GRID
        const north = 1 - z / GRID
        const west = u - 0.17 - (noise(z / 9, 3, seed) - 0.5) * 0.17
        const south = north - 0.17 - (noise(x / 9, 11, seed) - 0.5) * 0.17
        // Smooth minimum rounds the corner where the two coasts meet.
        const k = 0.14
        const blend = Math.max(k - Math.abs(west - south), 0) / k
        const inland = Math.min(west, south) - blend * blend * k * 0.25

        let h: number
        if (inland < 0) {
          h = inland * 20
        } else {
          const beach = Math.min(inland / 0.055, 1) * 0.3
          const rolling = smoothstep(0.05, 0.25, inland) * (0.35 + 1.7 * noise(x / 10, z / 10, seed + 1))
          const hills = smoothstep(0.62, 0.92, (u + north) / 2) * (3.2 + 1.2 * noise(x / 6, z / 6, seed + 2))
          h = beach + rolling + hills
        }
        this.heights[vi(x, z)] = clamp(h, -2.6, 6)
      }
    }
    const all = Array.from(this.heights.keys())
    this.spread(all, 1)

    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        this.surfaces[ti(x, z)] = this.tileHeight(x, z) < 0.3 ? Surface.Beach : Surface.Grass
      }
    }
    this.heightVersion++
    this.surfaceVersion++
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

  /** What a ball or a guest stands on: terrain, or the pier deck. Off the map is open sea. */
  groundAt(x: number, z: number): number {
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    if (!this.inBounds(tx, tz)) return MIN_HEIGHT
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

  /** Paint a surface. Open water accepts only piers. Returns the number of tiles changed. */
  paint(rect: TileRect, surface: Surface): number {
    let changed = 0
    for (let z = rect.z; z < rect.z + rect.d; z++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const i = ti(x, z)
        if (this.surfaces[i] === surface) continue
        const underwater = Math.max(...this.corners(x, z)) <= WATER_LEVEL
        // Beach is the natural sea bed, so painting it over water removes a pier.
        if (underwater && surface !== Surface.Pier && surface !== Surface.Beach) continue
        this.surfaces[i] = surface
        changed++
      }
    }
    if (changed) this.surfaceVersion++
    return changed
  }

  snapshotHeights(): Float32Array {
    return this.heights.slice()
  }

  restoreHeights(copy: Float32Array): void {
    this.heights.set(copy)
    this.heightVersion++
  }

  restore(heights: Float32Array, surfaces: Uint8Array): void {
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

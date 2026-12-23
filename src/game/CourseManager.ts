import type { Obstacle } from './GolfSimulator'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, WATER_LEVEL, YARDS_PER_TILE } from './types'
import type { Hole, ObjectType, PlacedObject, Result, Tile, TileRect } from './types'

export function parForYards(yards: number): 3 | 4 | 5 {
  if (yards <= 250) return 3
  return yards <= 470 ? 4 : 5
}

/** Owns placed objects and golf holes, and guards them against terrain edits. */
export class CourseManager {
  readonly objects = new Map<number, PlacedObject>()
  holes: Hole[] = []
  version = 1
  private occupied = new Map<number, number>()
  private nextId = 1
  private terrain: TerrainManager

  constructor(terrain: TerrainManager) {
    this.terrain = terrain
  }

  /** Forest on the hills and a few palms along the beach. */
  plantStarterTrees(random: () => number): void {
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const h = this.terrain.tileHeight(x, z)
        if (h > 3 ? random() < 0.42 : h > 0.7 && random() < 0.012) this.add('pine', x, z)
        else if (h > 0.15 && h < 0.5 && random() < 0.09) this.add('palm', x, z)
      }
    }
    this.version++
  }

  footprint(type: ObjectType, center: Tile): TileRect {
    const [w, d] = OBJECT_DEFS[type].size
    return { x: center.x - Math.floor(w / 2), z: center.z - Math.floor(d / 2), w, d }
  }

  rectOf(o: PlacedObject): TileRect {
    const [w, d] = OBJECT_DEFS[o.type].size
    return { x: o.x, z: o.z, w, d }
  }

  centerOf(o: PlacedObject): { x: number; z: number } {
    const [w, d] = OBJECT_DEFS[o.type].size
    return { x: o.x + w / 2, z: o.z + d / 2 }
  }

  canPlace(type: ObjectType, center: Tile): Result {
    const rect = this.footprint(type, center)
    if (rect.x < 0 || rect.z < 0 || rect.x + rect.w > GRID || rect.z + rect.d > GRID) {
      return { ok: false, reason: 'That is off the edge of the map' }
    }
    for (const t of tilesIn(rect)) {
      if (this.occupied.has(t.z * GRID + t.x)) return { ok: false, reason: 'Something is already there' }
      if (Math.min(...this.terrain.corners(t.x, t.z)) <= WATER_LEVEL + 0.02) return { ok: false, reason: 'That needs dry land' }
      if (this.terrain.tileSurface(t.x, t.z) === Surface.Pier) return { ok: false, reason: 'That cannot go on a pier' }
    }
    return { ok: true }
  }

  place(type: ObjectType, center: Tile): Result {
    const check = this.canPlace(type, center)
    if (!check.ok) return check
    const rect = this.footprint(type, center)
    if (OBJECT_DEFS[type].levels) {
      let sum = 0
      for (const t of tilesIn(rect)) sum += this.terrain.tileHeight(t.x, t.z)
      const target = sum / (rect.w * rect.d)
      const levelled = this.editTerrain(() => this.terrain.sculpt('flatten', rect, target))
      if (!levelled.ok) return levelled
    }
    // Tee shots are always played from a mown lie.
    if (type === 'tee') this.terrain.paint(rect, Surface.Fairway)
    this.add(type, rect.x, rect.z)
    this.version++
    return { ok: true }
  }

  /** Remove every object touching the area. Returns the number removed. */
  clear(rect: TileRect): number {
    const ids = new Set<number>()
    for (const t of tilesIn(rect)) {
      const id = this.occupied.get(t.z * GRID + t.x)
      if (id !== undefined) ids.add(id)
    }
    for (const id of ids) this.remove(id)
    return ids.size
  }

  /**
   * Run a terrain edit, then undo it if it would flood a protected object or
   * tilt a building. Trees that end up underwater are cleared.
   */
  editTerrain(edit: () => void): Result {
    const before = this.terrain.snapshotHeights()
    edit()
    const flooded: number[] = []
    for (const o of this.objects.values()) {
      const def = OBJECT_DEFS[o.type]
      const rect = this.rectOf(o)
      let low = Infinity
      let high = -Infinity
      for (const t of tilesIn(rect)) {
        const c = this.terrain.corners(t.x, t.z)
        low = Math.min(low, ...c)
        high = Math.max(high, ...c)
      }
      const tilted = o.type === 'clubhouse' && high - low > 0.001
      if (def.protected && (low <= WATER_LEVEL + 0.02 || tilted)) {
        this.terrain.restoreHeights(before)
        return { ok: false, reason: `The ${def.name} is in the way` }
      }
      if (low <= WATER_LEVEL) flooded.push(o.id)
    }
    for (const id of flooded) this.remove(id)
    return { ok: true }
  }

  /** The newest tee and pin that are not yet part of a hole. */
  unlinked(): { tee: PlacedObject | null; pin: PlacedObject | null } {
    const used = new Set(this.holes.flatMap((h) => [h.teeId, h.pinId]))
    let tee: PlacedObject | null = null
    let pin: PlacedObject | null = null
    for (const o of this.objects.values()) {
      if (used.has(o.id)) continue
      if (o.type === 'tee') tee = o
      if (o.type === 'pin') pin = o
    }
    return { tee, pin }
  }

  linkHole(): Result {
    const { tee, pin } = this.unlinked()
    if (!tee || !pin) return { ok: false, reason: 'Place a Tee Box and a Pin first' }
    const a = this.centerOf(tee)
    const b = this.centerOf(pin)
    const yards = Math.round(Math.hypot(a.x - b.x, a.z - b.z) * YARDS_PER_TILE)
    if (yards < 30) return { ok: false, reason: 'The pin must be at least 30 yards from the tee' }
    this.holes.push({ id: this.nextId++, teeId: tee.id, pinId: pin.id, yards, par: parForYards(yards), best: null })
    this.version++
    return { ok: true }
  }

  unlinkHole(id: number): void {
    this.holes = this.holes.filter((h) => h.id !== id)
    this.version++
  }

  recordScore(id: number, strokes: number): void {
    const hole = this.holes.find((h) => h.id === id)
    if (hole && (hole.best === null || strokes < hole.best)) hole.best = strokes
  }

  obstacles(): Obstacle[] {
    const out: Obstacle[] = []
    for (const o of this.objects.values()) {
      const def = OBJECT_DEFS[o.type]
      if (!def.height) continue
      const c = this.centerOf(o)
      const base = this.terrain.heightAt(c.x, c.z)
      out.push(
        o.type === 'clubhouse'
          ? { kind: 'box', id: o.id, ...this.rectOf(o), top: base + def.height }
          : { kind: 'tree', id: o.id, x: c.x, z: c.z, base, top: base + def.height },
      )
    }
    return out
  }

  private add(type: ObjectType, x: number, z: number): void {
    const o: PlacedObject = { id: this.nextId++, type, x, z }
    this.objects.set(o.id, o)
    for (const t of tilesIn(this.rectOf(o))) this.occupied.set(t.z * GRID + t.x, o.id)
  }

  private remove(id: number): void {
    const o = this.objects.get(id)
    if (!o) return
    for (const t of tilesIn(this.rectOf(o))) this.occupied.delete(t.z * GRID + t.x)
    this.objects.delete(id)
    this.holes = this.holes.filter((h) => h.teeId !== id && h.pinId !== id)
    this.version++
  }
}

function* tilesIn(rect: TileRect): Generator<Tile> {
  for (let z = Math.max(0, rect.z); z < Math.min(GRID, rect.z + rect.d); z++) {
    for (let x = Math.max(0, rect.x); x < Math.min(GRID, rect.x + rect.w); x++) yield { x, z }
  }
}

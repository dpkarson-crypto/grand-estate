import type { Obstacle } from './GolfSimulator'
import { checkMarinaPlacement, checkMarinaTerrain } from './MarinaManager'
import { treeAt } from './Landforms'
import { termsAt } from './levels'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS, Surface, WATER_LEVEL, YARDS_PER_TILE, isTree, isWild } from './types'
import type { BuildingDef, Hole, ObjectType, PlacedObject, Result, Tile, TileRect, Turn } from './types'
import type { SavedHole } from './WorldState'

/** How far back from the water a waterfront building may stand: a second row behind the first, with a path between. */
export const WATERFRONT = 7

export function parForYards(yards: number): 3 | 4 | 5 {
  if (yards <= 250) return 3
  return yards <= 470 ? 4 : 5
}

/** Owns placed objects and golf holes, and guards them against terrain edits. */
export class CourseManager {
  readonly objects = new Map<number, PlacedObject>()
  holes: Hole[] = []
  version = 1
  /** The level each building under renovation still trades at, by id. Its new level is paid for but not finished. */
  private renovating = new Map<number, number>()
  private occupied = new Map<number, number>()
  private nextId = 1
  private terrain: TerrainManager

  constructor(terrain: TerrainManager) {
    this.terrain = terrain
  }

  /** Everything but trees, plants and rocks, in the order it was built. There can be thousands of those. */
  get built(): readonly PlacedObject[] {
    const key = this.version * 100_000 + this.objects.size
    if (key !== this.builtAt) {
      this.builtAt = key
      this.builtList = [...this.objects.values()].filter((o) => !isTree(o.type) && !isWild(o.type))
    }
    return this.builtList
  }
  private builtAt = -1
  private builtList: PlacedObject[] = []

  /** The trees that grow on this land. */
  plantStarterTrees(random: () => number): void {
    const grove = Math.floor(random() * 1e6)
    const { land, shape } = this.terrain
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const tree = treeAt(land.kind, x, z, this.terrain.tileHeight(x, z), shape.lush(x, z), grove, random)
        if (tree) this.add(tree, x, z)
      }
    }
    this.version++
  }

  footprint(type: ObjectType, center: Tile, turn: Turn = 0): TileRect {
    const [w, d] = sizeOf(type, turn)
    return { x: center.x - Math.floor(w / 2), z: center.z - Math.floor(d / 2), w, d }
  }

  rectOf(o: PlacedObject): TileRect {
    const [w, d] = sizeOf(o.type, o.turn)
    return { x: o.x, z: o.z, w, d }
  }

  centerOf(o: PlacedObject): { x: number; z: number } {
    const [w, d] = sizeOf(o.type, o.turn)
    return { x: o.x + w / 2, z: o.z + d / 2 }
  }

  canPlace(type: ObjectType, center: Tile, turn: Turn = 0): Result {
    const rect = this.footprint(type, center, turn)
    if (rect.x < 0 || rect.z < 0 || rect.x + rect.w > GRID || rect.z + rect.d > GRID) {
      return { ok: false, reason: 'That is off the edge of the map' }
    }
    for (const t of tilesIn(rect)) {
      if (this.occupied.has(t.z * GRID + t.x)) return { ok: false, reason: 'Something is already there' }
      if (OBJECT_DEFS[type].marina) continue
      if (Math.min(...this.terrain.corners(t.x, t.z)) <= WATER_LEVEL + 0.02) return { ok: false, reason: 'That needs dry land' }
      if (this.terrain.tileSurface(t.x, t.z) === Surface.Pier) return { ok: false, reason: 'That cannot go on a pier' }
    }
    const ground = this.checkGround(type, rect)
    return ground.ok ? checkMarinaPlacement(type, rect, this.terrain, this) : ground
  }

  /** Rules about slope, sand, water and woods. */
  private checkGround(type: ObjectType, rect: TileRect): Result {
    const rule = OBJECT_DEFS[type].ground
    const { name } = OBJECT_DEFS[type]
    if (rule === 'flat') {
      const corners = [...tilesIn(rect)].flatMap((t) => this.terrain.corners(t.x, t.z))
      if (Math.max(...corners) - Math.min(...corners) > 0.02) return { ok: false, reason: `The ${name} needs level ground. Use Flatten in the Land tab first` }
    } else if (rule === 'sand') {
      for (const t of tilesIn(rect)) {
        const h = this.terrain.tileHeight(t.x, t.z)
        if (this.terrain.tileSurface(t.x, t.z) !== Surface.Beach || h < 0 || h > 0.4) return { ok: false, reason: `The ${name} goes on low Beach Sand by the water` }
      }
    } else if (rule === 'shore') {
      const high = Math.max(...[...tilesIn(rect)].map((t) => this.terrain.tileHeight(t.x, t.z)))
      if (high > 0.7 || !this.waterWithin(rect, 2)) return { ok: false, reason: `The ${name} goes on low ground within 2 tiles of the water` }
    } else if (rule === 'waterfront') {
      if (!this.waterWithin(rect, WATERFRONT)) return { ok: false, reason: `The ${name} must be within ${WATERFRONT} tiles of the water` }
    } else if (rule === 'woods') {
      const near = { x: rect.x - 4, z: rect.z - 4, w: rect.w + 8, d: rect.d + 8 }
      let trees = 0
      for (const t of tilesIn(near)) if (isTree(this.objectAt(t)?.type)) trees++
      if (trees < 4) return { ok: false, reason: `The ${name} goes in the woods. Plant at least 4 trees nearby` }
    }
    return { ok: true }
  }

  // ---- Levels ----

  /** The level a building works at today. */
  levelOf(o: PlacedObject): number {
    return Math.min(o.level ?? 1, this.renovating.get(o.id) ?? Infinity)
  }

  /** How a building trades today. */
  termsOf(o: PlacedObject): BuildingDef | undefined {
    return termsAt(o.type, this.levelOf(o))
  }

  /** Take a building up to a level. The object is replaced, because undo keeps the old one. */
  setLevel(id: number, level: number): void {
    const o = this.objects.get(id)
    if (!o) return
    this.objects.set(id, { ...o, level })
    this.version++
  }

  /** Say which buildings are being renovated, and the level each still has. */
  setRenovating(next: ReadonlyMap<number, number>): void {
    const same = next.size === this.renovating.size && [...next].every(([id, level]) => this.renovating.get(id) === level)
    if (same) return
    this.renovating = new Map(next)
    this.version++
  }

  waterWithin(rect: TileRect, reach: number): boolean {
    const near = { x: rect.x - reach, z: rect.z - reach, w: rect.w + reach * 2, d: rect.d + reach * 2 }
    for (const t of tilesIn(near)) if (this.terrain.depthOf(t.x, t.z) > 0) return true
    return false
  }

  place(type: ObjectType, center: Tile, turn: Turn = 0): Result {
    const check = this.canPlace(type, center, turn)
    if (!check.ok) return check
    const rect = this.footprint(type, center, turn)
    if (OBJECT_DEFS[type].levels) {
      let sum = 0
      for (const t of tilesIn(rect)) sum += this.terrain.tileHeight(t.x, t.z)
      const target = sum / (rect.w * rect.d)
      const levelled = this.editTerrain(() => this.terrain.sculpt('flatten', rect, target))
      if (!levelled.ok) return levelled
    }
    // Tee shots are always played from a mown lie.
    if (type === 'tee') this.terrain.paint(rect, Surface.Fairway)
    this.add(type, rect.x, rect.z, turn)
    this.version++
    return { ok: true }
  }

  objectAt(tile: Tile): PlacedObject | null {
    const id = this.occupied.get(tile.z * GRID + tile.x)
    return id === undefined ? null : (this.objects.get(id) ?? null)
  }

  /** Remove every object touching the area and return them. */
  clear(rect: TileRect): PlacedObject[] {
    const ids = new Set<number>()
    for (const t of tilesIn(rect)) {
      const id = this.occupied.get(t.z * GRID + t.x)
      if (id !== undefined) ids.add(id)
    }
    const removed = [...ids].flatMap((id) => this.objects.get(id) ?? [])
    for (const { id } of removed) this.remove(id)
    return removed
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
      if (def.marina) {
        if (checkMarinaTerrain(o.type, rect, this.terrain)) continue
        this.terrain.restoreHeights(before)
        return { ok: false, reason: `The ${def.name} needs that depth` }
      }
      let low = Infinity
      let high = -Infinity
      for (const t of tilesIn(rect)) {
        const c = this.terrain.corners(t.x, t.z)
        low = Math.min(low, ...c)
        high = Math.max(high, ...c)
      }
      const tilted = def.levels && o.type !== 'tee' && high - low > 0.001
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
    const yards = this.yardsBetween(tee, pin)
    if (yards < 30) return { ok: false, reason: 'The pin must be at least 30 yards from the tee' }
    this.holes.push({ id: this.nextId++, teeId: tee.id, pinId: pin.id, yards, par: parForYards(yards), best: null })
    this.version++
    return { ok: true }
  }

  capture(): { objects: PlacedObject[]; holes: Hole[] } {
    // Placed objects never change after creation, so only holes need copying.
    return { objects: [...this.objects.values()], holes: this.holes.map((h) => ({ ...h })) }
  }

  /**
   * Replace all objects and holes. Best scores are kept for holes that exist on
   * both sides, so undoing an edit does not undo a round of golf. Pass
   * keepScores as false when switching to a different course.
   */
  restore(objects: PlacedObject[], holes: SavedHole[], keepScores = true): void {
    // Courses from different files can share ids, so a hole is matched by id and position.
    const keyOf = (id: number, tee: PlacedObject, pin: PlacedObject) => [id, tee.x, tee.z, pin.x, pin.z].join()
    const scores = new Map<string, number | null>()
    for (const h of keepScores ? this.holes : []) {
      const tee = this.objects.get(h.teeId)
      const pin = this.objects.get(h.pinId)
      if (tee && pin) scores.set(keyOf(h.id, tee, pin), h.best)
    }
    this.objects.clear()
    this.occupied.clear()
    for (const o of objects) this.put(o)
    this.holes = []
    for (const { id, teeId, pinId, best } of holes) {
      const tee = this.objects.get(teeId)
      const pin = this.objects.get(pinId)
      if (!tee || !pin) continue
      const yards = this.yardsBetween(tee, pin)
      const known = [best, scores.get(keyOf(id, tee, pin))].filter((s) => s != null)
      this.holes.push({ id, teeId, pinId, yards, par: parForYards(yards), best: known.length ? Math.min(...known) : null })
    }
    // Ids only ever grow, so an id from an undone edit is never reused.
    for (const { id } of [...objects, ...holes]) this.nextId = Math.max(this.nextId, id + 1)
    this.version++
  }

  private yardsBetween(tee: PlacedObject, pin: PlacedObject): number {
    const a = this.centerOf(tee)
    const b = this.centerOf(pin)
    return Math.round(Math.hypot(a.x - b.x, a.z - b.z) * YARDS_PER_TILE)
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
        def.levels
          ? { kind: 'box', id: o.id, ...this.rectOf(o), top: base + def.height }
          : { kind: 'tree', id: o.id, x: c.x, z: c.z, base, top: base + def.height },
      )
    }
    return out
  }

  private add(type: ObjectType, x: number, z: number, turn: Turn = 0): void {
    this.put({ id: this.nextId++, type, x, z, turn })
  }

  private put(o: PlacedObject): void {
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

/** Footprint after turning. */
export function sizeOf(type: ObjectType, turn: Turn): [number, number] {
  const [w, d] = OBJECT_DEFS[type].size
  return turn % 2 ? [d, w] : [w, d]
}

export function* tilesIn(rect: TileRect): Generator<Tile> {
  for (let z = Math.max(0, rect.z); z < Math.min(GRID, rect.z + rect.d); z++) {
    for (let x = Math.max(0, rect.x); x < Math.min(GRID, rect.x + rect.w); x++) yield { x, z }
  }
}

/** World position of a point given in a model's own space, where the front faces south. */
export function toWorld(o: PlacedObject, x: number, z: number): { x: number; z: number } {
  for (let i = 0; i < o.turn; i++) [x, z] = [-z, x]
  const [w, d] = sizeOf(o.type, o.turn)
  return { x: o.x + w / 2 + x, z: o.z + d / 2 + z }
}

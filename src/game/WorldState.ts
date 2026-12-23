import type { CourseManager } from './CourseManager'
import type { TerrainManager } from './TerrainManager'
import { MAX_HEIGHT, MIN_HEIGHT } from './TerrainManager'
import { GRID, OBJECT_DEFS, SURFACES, VERTS } from './types'
import type { Hole, ObjectType, PlacedObject } from './types'

/** Everything the player has built. New systems add their data here to gain undo and saving. */
export interface WorldState {
  heights: Float32Array
  surfaces: Uint8Array
  objects: PlacedObject[]
  holes: Hole[]
}

export function captureWorld(terrain: TerrainManager, course: CourseManager): WorldState {
  return { heights: terrain.heights.slice(), surfaces: terrain.surfaces.slice(), ...course.capture() }
}

export function restoreWorld(state: ParsedWorld, terrain: TerrainManager, course: CourseManager, keepScores = true): void {
  terrain.restore(state.heights, state.surfaces)
  course.restore(state.objects, state.holes, keepScores)
}

const sameList = <T>(a: ArrayLike<T>, b: ArrayLike<T>, same: (x: T, y: T) => boolean = Object.is) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false
  return true
}

/** Ignores best scores, which are results rather than edits. */
export function sameWorld(a: WorldState, b: WorldState): boolean {
  return (
    sameList(a.heights, b.heights) &&
    sameList(a.surfaces, b.surfaces) &&
    sameList(a.objects, b.objects, (x, y) => x.id === y.id && x.type === y.type && x.x === y.x && x.z === y.z) &&
    sameList(a.holes, b.holes, (x, y) => x.id === y.id && x.teeId === y.teeId && x.pinId === y.pinId)
  )
}

/** Undo and redo stacks of whole-world states. A state is about 25 KB. */
export class History {
  private readonly past: WorldState[] = []
  private readonly future: WorldState[] = []
  private readonly limit: number

  constructor(limit = 100) {
    this.limit = limit
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  /** Record an edit. Returns false when nothing changed. */
  record(before: WorldState, after: WorldState): boolean {
    if (sameWorld(before, after)) return false
    this.past.push(before)
    if (this.past.length > this.limit) this.past.shift()
    this.future.length = 0
    return true
  }

  undo(current: WorldState): WorldState | null {
    const state = this.past.pop()
    if (!state) return null
    this.future.push(current)
    return state
  }

  redo(current: WorldState): WorldState | null {
    const state = this.future.pop()
    if (!state) return null
    this.past.push(current)
    return state
  }
}

// ---- Save format ----

const FORMAT = 'grand-estate'
const VERSION = 1

/** Heights are stored as whole thousandths of a tile to keep files small. */
export function serializeWorld(state: WorldState): string {
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    heights: Array.from(state.heights, (h) => Math.round(h * 1000)),
    surfaces: Array.from(state.surfaces),
    objects: state.objects.map(({ id, type, x, z }) => ({ id, type, x, z })),
    // Yardage and par follow from the objects, so they are worked out again on load.
    holes: state.holes.map(({ id, teeId, pinId, best }) => ({ id, teeId, pinId, best })),
  })
}

export interface SavedHole {
  id: number
  teeId: number
  pinId: number
  best: number | null
}

export type ParsedWorld = Omit<WorldState, 'holes'> & { holes: SavedHole[] }

/** Read a save, checking every value because the file may be damaged or edited. Throws a readable error. */
export function parseWorld(text: string): ParsedWorld {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file is not a Grand Estate save')
  }
  if (!isRecord(data) || data.format !== FORMAT) throw new Error('That file is not a Grand Estate save')
  if (data.version !== VERSION) throw new Error('That save is from a different version of the game')

  const heights = listOf(data.heights, (h) => isInt(h, MIN_HEIGHT * 1000, MAX_HEIGHT * 1000))
  const surfaces = listOf(data.surfaces, (s) => isInt(s, 0, Object.keys(SURFACES).length - 1))
  if (heights.length !== VERTS * VERTS || surfaces.length !== GRID * GRID) throw damaged()

  const ids = new Set<number>()
  const claimId = (id: unknown) => {
    if (!isInt(id, 1, 1e9) || ids.has(id)) throw damaged()
    ids.add(id)
    return id
  }

  const used = new Set<number>()
  const objects = listOf(data.objects, isRecord).map((o): PlacedObject => {
    if (typeof o.type !== 'string' || !Object.hasOwn(OBJECT_DEFS, o.type)) throw damaged()
    const type = o.type as ObjectType
    const [w, d] = OBJECT_DEFS[type].size
    if (!isInt(o.x, 0, GRID - w) || !isInt(o.z, 0, GRID - d)) throw damaged()
    for (let z = o.z; z < o.z + d; z++) {
      for (let x = o.x; x < o.x + w; x++) {
        if (used.has(z * GRID + x)) throw damaged()
        used.add(z * GRID + x)
      }
    }
    return { id: claimId(o.id), type, x: o.x, z: o.z }
  })

  const typeOf = new Map(objects.map((o) => [o.id, o.type]))
  const linked = new Set<number>()
  const holes = listOf(data.holes, isRecord).map((h): SavedHole => {
    const { teeId, pinId, best } = h
    if (!isInt(teeId, 1, 1e9) || !isInt(pinId, 1, 1e9)) throw damaged()
    if (typeOf.get(teeId) !== 'tee' || typeOf.get(pinId) !== 'pin' || linked.has(teeId) || linked.has(pinId)) throw damaged()
    if (best !== null && !isInt(best, 1, 1e6)) throw damaged()
    linked.add(teeId).add(pinId)
    return { id: claimId(h.id), teeId, pinId, best }
  })

  return { heights: Float32Array.from(heights, (h) => h / 1000), surfaces: Uint8Array.from(surfaces), objects, holes }
}

const damaged = () => new Error('That save is damaged and cannot be loaded')

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isInt(v: unknown, min: number, max: number): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max
}

function listOf<T>(v: unknown, check: (item: unknown) => item is T): T[] {
  if (!Array.isArray(v) || !v.every(check)) throw damaged()
  return v
}

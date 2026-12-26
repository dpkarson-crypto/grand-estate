import { describe, expect, it } from 'vitest'
import { CourseManager, WATERFRONT, tilesIn } from './CourseManager'
import { TERRAIN_KINDS } from './Landforms'
import type { TerrainKind } from './Landforms'
import { connectedPiers } from './MarinaManager'
import { TerrainManager } from './TerrainManager'
import { isPort } from './Transport'
import { GRID, OBJECT_DEFS, Surface, isTree, isWild } from './types'
import type { ObjectType, Tile, TileRect } from './types'

/** Clear tiles kept round every building: a path with a strip of green on each side. */
const GAP = 3
const TYPES = (Object.keys(OBJECT_DEFS) as ObjectType[]).filter((t) => !isTree(t) && !isWild(t) && t !== 'tee' && t !== 'pin')
const ruleOf = (t: ObjectType) => (OBJECT_DEFS[t].marina ? 'marina' : t === 'yachtclub' ? 'waterfront' : (OBJECT_DEFS[t].ground ?? 'any'))
/** Superyachts need a yacht club, so that comes first. Those that are hardest to site follow, and the largest of each. */
const ORDER = ['marina', 'sand', 'shore', 'waterfront', 'woods', 'flat', 'any']
const area = (t: ObjectType) => OBJECT_DEFS[t].size[0] * OBJECT_DEFS[t].size[1]
const LIST = [...TYPES].sort((a, b) => Number(b === 'yachtclub') - Number(a === 'yachtclub') || ORDER.indexOf(ruleOf(a)) - ORDER.indexOf(ruleOf(b)) || area(b) - area(a))

/** Build whole sets of everything in the game on natural land, by the game's own rules, until something has no room. */
function fill(kind: TerrainKind, seed: number, sets: number, holes: number) {
  const terrain = new TerrainManager({ kind, seed })
  const course = new CourseManager(terrain)
  let s = seed + 1
  course.plantStarterTrees(() => (s = (s * 48271) % 2147483647) / 2147483647)
  const taken = new Uint8Array(GRID * GRID)
  const free = (r: TileRect) => {
    if (r.x < 2 || r.z < 2 || r.x + r.w > GRID - 2 || r.z + r.d > GRID - 2) return false
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) if (taken[z * GRID + x]) return false
    return true
  }
  const take = (r: TileRect, gap = GAP) => {
    for (const t of tilesIn({ x: r.x - gap, z: r.z - gap, w: r.w + gap * 2, d: r.d + gap * 2 })) if (terrain.inBounds(t.x, t.z)) taken[t.z * GRID + t.x] = 1
  }
  /** Dry, and no steeper than a player would build on without earthworks. */
  const gentle = (r: TileRect, most: number) => {
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) {
      const c = terrain.corners(x, z)
      if (Math.min(...c) <= 0.03 || Math.max(...c) - Math.min(...c) > most) return false
    }
    return true
  }
  const middle = terrain.clearing()
  const byDistance = Array.from({ length: GRID * GRID }, (_, i) => i).sort((a, b) => Math.hypot((a % GRID) - middle.x, Math.floor(a / GRID) - middle.z) - Math.hypot((b % GRID) - middle.x, Math.floor(b / GRID) - middle.z))
  const built: TileRect[] = []
  // Most of the land is nowhere near water, which saves looking there for a waterfront.
  const coastal = new Uint8Array(GRID * GRID)
  for (let i = 0; i < coastal.length; i++) {
    const [x, z] = [i % GRID, Math.floor(i / GRID)]
    if (terrain.depthOf(x, z) <= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => !terrain.inBounds(x + dx, z + dz) || terrain.depthOf(x + dx, z + dz) > 0)) continue
    for (const t of tilesIn({ x: x - 12, z: z - 12, w: 25, d: 25 })) if (terrain.inBounds(t.x, t.z)) coastal[t.z * GRID + t.x] = 1
  }

  // Piers run straight out from the shore until the water is deep.
  const piers: TileRect[] = []
  let looked = 0
  const layPier = () => {
    for (; looked < byDistance.length; looked++) {
      const i = byDistance[looked]
      const [x, z] = [i % GRID, Math.floor(i / GRID)]
      if (taken[i] || terrain.depthOf(x, z) > 0 || terrain.tileHeight(x, z) > 0.5) continue
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const line: Tile[] = Array.from({ length: 26 }, (_, k) => ({ x: x + dx * k, z: z + dz * k }))
        if (line.some((t) => !terrain.inBounds(t.x, t.z)) || line.slice(1).some((t) => terrain.depthOf(t.x, t.z) <= 0)) continue
        if (line.slice(14).some((t) => [-6, 0, 6].some((o) => terrain.depthOf(t.x + dz * o, t.z + dx * o) < 1.8))) continue
        const r = { x: Math.min(x, line[25].x), z: Math.min(z, line[25].z), w: dx ? 26 : 1, d: dz ? 26 : 1 }
        const wide = { x: r.x - (dx ? 0 : 7), z: r.z - (dz ? 0 : 7), w: dx ? 26 : 15, d: dz ? 26 : 15 }
        if (!free(wide)) continue
        for (const t of connectedPiers(line, terrain, course)) terrain.setPier({ x: t.x, z: t.z }, true)
        take(wide, 1)
        piers.push(wide)
        return true
      }
    }
    return false
  }
  const room = new Map<ObjectType, number>()
  const moor = (type: ObjectType): boolean => {
    for (let n = room.get(type) ?? 0; n <= piers.length; n++) {
      if (n === piers.length && !layPier()) return false
      for (const t of tilesIn(piers[n])) for (const turn of [0, 1, 2, 3] as const) if (course.place(type, t, turn).ok) return true
      room.set(type, n + 1)
    }
    return false
  }

  // A spot that is no good once never gets better, so each kind of building looks on from where the last one stopped.
  const reached = new Map<string, number>()
  const settle = (type: ObjectType): boolean => {
    const rule = ruleOf(type)
    if (rule === 'marina') return moor(type)
    const key = `${type === 'yachtclub' ? type : rule}/${OBJECT_DEFS[type].size.join('x')}`
    for (let n = reached.get(key) ?? 0; n < byDistance.length; n++) {
      if (taken[byDistance[n]] || (['sand', 'shore', 'waterfront'].includes(rule) && !coastal[byDistance[n]])) continue
      const center = { x: byDistance[n] % GRID, z: Math.floor(byDistance[n] / GRID) }
      const r = course.footprint(type, center)
      if (!free(r) || !gentle(r, 0.35)) continue
      if (['shore', 'waterfront'].includes(rule) && !course.waterWithin(r, type === 'yachtclub' ? 3 : rule === 'shore' ? 2 : WATERFRONT)) continue
      if (rule === 'sand' && [...tilesIn(r)].some((t) => terrain.tileSurface(t.x, t.z) !== Surface.Beach)) continue
      if (rule === 'flat') terrain.sculpt('flatten', r, terrain.tileHeight(center.x, center.z))
      course.clear(r)
      if (rule === 'woods') for (const [dx, dz] of [[-2, -2], [-2, 3], [3, -2], [3, 3]]) course.place('pine', { x: center.x + dx, z: center.z + dz })
      if (!course.place(type, center).ok) continue
      take(r)
      built.push(r)
      reached.set(key, n + 1)
      return true
    }
    reached.set(key, byDistance.length)
    return false
  }

  let short: ObjectType[] = []
  let done = 0
  let fairways = 0
  for (let set = 0; set < sets && !short.length; set++) {
    // One airport and one ferry dock serve a whole resort.
    short = LIST.filter((t) => !(set && isPort(t)) && !settle(t))
    if (!short.length) done++
    if (set) continue
    // Two full golf courses, each hole with a fairway 8 wide.
    for (let h = 0; h < holes; h++) {
      const long = [18, 40, 40, 52, 36, 40][h % 6]
      for (const i of byDistance) {
        const r = { x: i % GRID, z: Math.floor(i / GRID), w: h % 2 ? 8 : long, d: h % 2 ? long : 8 }
        if (!free(r) || !gentle(r, 0.5)) continue
        take(r)
        fairways++
        break
      }
    }
  }

  // Everyone can walk between the buildings: how many touch the largest stretch of open, dry ground.
  const walk = new Int32Array(GRID * GRID)
  let label = 0
  const sizes = [0]
  const open = (i: number) => {
    const [x, z] = [i % GRID, Math.floor(i / GRID)]
    const o = course.objectAt({ x, z })
    return (terrain.tileHeight(x, z) > 0.02 || terrain.tileSurface(x, z) === Surface.Pier) && (!o || isTree(o.type))
  }
  for (let i = 0; i < walk.length; i++) {
    if (walk[i] || !open(i)) continue
    const queue = [i]
    walk[i] = ++label
    sizes[label] = 0
    while (queue.length) {
      const n = queue.pop()!
      sizes[label]++
      for (const m of [n % GRID ? n - 1 : -1, n % GRID < GRID - 1 ? n + 1 : -1, n - GRID, n + GRID]) {
        if (m < 0 || m >= walk.length || walk[m] || !open(m)) continue
        walk[m] = label
        queue.push(m)
      }
    }
  }
  const main = sizes.indexOf(Math.max(...sizes))
  const joined = built.filter((r) => [...tilesIn({ x: r.x - 1, z: r.z - 1, w: r.w + 2, d: r.d + 2 })].some((t) => walk[t.z * GRID + t.x] === main)).length
  return { done, short, fairways, joined: joined / built.length, buildings: course.built.length }
}

describe('room to build', () => {
  // One set is every building in the game: about 260 of them.
  it.each(TERRAIN_KINDS)('%s holds four of everything, with gaps for paths, and 36 golf holes', (kind) => {
    const r = fill(kind, 7, 4, 36)
    expect(r.short).toEqual([])
    expect(r.fairways).toBe(36)
    // Small islands off the coast count as cut off.
    expect(r.joined).toBeGreaterThan(0.8)
  }, 30_000)
})

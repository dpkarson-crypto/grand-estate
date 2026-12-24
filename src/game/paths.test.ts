import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import { CourseManager, tilesIn } from './CourseManager'
import { EconomyManager, newEconomy } from './EconomyManager'
import { layPaths, proposePaths, stopAt, viewsOver } from './PathPlanner'
import { canScatter, scatterOver } from './Scatter'
import type { Density } from './Scatter'
import { TerrainManager } from './TerrainManager'
import { parseWorld, serializeWorld } from './WorldState'
import { GRID, OBJECT_DEFS, Surface, isPaved, isTree } from './types'
import type { ObjectType, PlacedObject, Tile, Turn } from './types'

function setup() {
  const terrain = new TerrainManager()
  terrain.heights.fill(1)
  terrain.surfaces.fill(Surface.Grass)
  const course = new CourseManager(terrain)
  const put = (type: ObjectType, x: number, z: number, turn: Turn = 0): PlacedObject => {
    const r = course.place(type, { x, z }, turn)
    if (!r.ok) throw new Error(`${type}: ${r.reason}`)
    return course.objectAt({ x, z })!
  }
  return { terrain, course, put }
}

/** Paved tiles that can be walked to from one spot beside a building without leaving the paving. */
function network(terrain: TerrainManager, course: CourseManager, from: PlacedObject): Set<number> {
  const r = course.rectOf(from)
  const around = [...tilesIn({ x: r.x - 1, z: r.z - 1, w: r.w + 2, d: r.d + 2 })]
  const queue = around.filter((t) => isPaved(terrain.tileSurface(t.x, t.z))).slice(0, 1)
  const seen = new Set(queue.map((t) => t.z * GRID + t.x))
  for (const t of queue) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n: Tile = { x: t.x + dx, z: t.z + dz }
    if (seen.has(n.z * GRID + n.x) || !isPaved(terrain.tileSurface(n.x, n.z))) continue
    seen.add(n.z * GRID + n.x)
    queue.push(n)
  }
  return seen
}
const touches = (course: CourseManager, net: Set<number>, o: PlacedObject) => {
  const r = course.rectOf(o)
  return [...tilesIn({ x: r.x - 1, z: r.z, w: r.w + 2, d: r.d }), ...tilesIn({ x: r.x, z: r.z - 1, w: r.w, d: r.d + 2 })].some((t) => net.has(t.z * GRID + t.x))
}

describe('auto-connect', () => {
  it('joins every place to the Clubhouse, then has nothing left to do', () => {
    const { terrain, course, put } = setup()
    const club = put('clubhouse', 80, 80)
    const places = [put('restaurant', 60, 75), put('hotel', 100, 90, 1), put('spa', 82, 110, 2), put('cottage', 64, 60, 3)]
    const plan = proposePaths(terrain, course, Surface.Path)
    expect(plan.joined).toBe(4)
    expect(plan.cost).toBe(plan.tiles.length * 25)
    expect(layPaths(terrain, course, Surface.Path, plan.tiles)).toBe(plan.cost)
    const net = network(terrain, course, club)
    for (const o of places) expect(touches(course, net, o), o.type).toBe(true)
    expect(proposePaths(terrain, course, Surface.Path)).toMatchObject({ tiles: [], joined: 0, cutOff: 0 })
  })

  it('makes one network when places lie on every side of the Clubhouse', () => {
    for (const paving of [Surface.Path, Surface.Road] as const) {
      for (const turn of [0, 1, 2, 3] as Turn[]) {
        const { terrain, course, put } = setup()
        const club = put('clubhouse', 80, 74, turn)
        const places = [put('restaurant', 72, 78), put('hotel', 89, 82), put('cottage', 80, 60), put('cottage', 95, 70)]
        layPaths(terrain, course, paving, proposePaths(terrain, course, paving).tiles)
        const net = network(terrain, course, club)
        expect(net.size).toBe(terrain.surfaces.filter((s) => s === paving).length)
        for (const o of places) expect(touches(course, net, o), `${o.type} ${turn}`).toBe(true)
      }
    }
  })

  it('takes the scenic way past water and round trees, without wandering far', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 60)
    put('cottage', 80, 110)
    for (let z = 74; z < 96; z++) for (let x = 90; x < 110; x++) terrain.heights[z * (GRID + 1) + x] = -1
    for (let x = 74; x < 86; x += 2) for (let z = 80; z < 92; z += 2) course.place('oak', { x, z })
    const scenic = proposePaths(terrain, course, Surface.Path, undefined, undefined, 'scenic')
    const direct = proposePaths(terrain, course, Surface.Path, undefined, undefined, 'direct')
    const views = viewsOver(terrain, course)
    const seen = (tiles: Tile[]) => tiles.reduce((sum, t) => sum + views[t.z * GRID + t.x], 0) / tiles.length
    expect(scenic.cleared).toBe(0)
    expect(seen(scenic.tiles)).toBeGreaterThan(seen(direct.tiles))
    expect(scenic.tiles.length).toBeLessThan(direct.tiles.length * 1.6)
  })

  it('shares branches instead of running a path to each place from the Clubhouse', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 40)
    const far = [put('cottage', 78, 100), put('cottage', 84, 100), put('cottage', 90, 100)]
    const alone = far.reduce((sum, o) => sum + proposePaths(terrain, course, Surface.Path, stopAt(course, o)).tiles.length, 0)
    expect(proposePaths(terrain, course, Surface.Path).tiles.length).toBeLessThan(alone * 0.55)
  })

  it('starts at the front door', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 80)
    const o = put('cottage', 80, 100, 0)
    const { tiles } = proposePaths(terrain, course, Surface.Path)
    const r = course.rectOf(o)
    expect(tiles.some((t) => t.z === r.z + r.d && t.x >= r.x && t.x < r.x + r.w)).toBe(true)
  })

  it('goes round water, greens and buildings, and reuses what is already paved', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 80)
    put('cottage', 80, 110)
    for (const t of tilesIn({ x: 70, z: 90, w: 20, d: 4 })) terrain.surfaces[t.z * GRID + t.x] = Surface.Green
    for (const t of tilesIn({ x: 60, z: 96, w: 25, d: 3 })) terrain.heights[t.z * (GRID + 1) + t.x] = -2
    const plan = proposePaths(terrain, course, Surface.Path)
    expect(plan.joined).toBe(1)
    for (const t of plan.tiles) {
      expect(terrain.tileSurface(t.x, t.z)).toBe(Surface.Grass)
      expect(terrain.depthOf(t.x, t.z)).toBeLessThan(0)
      expect(course.objectAt(t)).toBeNull()
    }
    // Most of a way round is already there, so that is the way it goes.
    for (let z = 82; z < 112; z++) terrain.surfaces[z * GRID + 96] = Surface.CartPath
    const again = proposePaths(terrain, course, Surface.Path)
    expect(again.tiles.length).toBeLessThan(plan.tiles.length)
  })

  it('says what it cannot reach, and needs somewhere to start', () => {
    const { terrain, course, put } = setup()
    expect(proposePaths(terrain, course, Surface.Path).hub).toBe(false)
    put('clubhouse', 40, 80)
    put('cottage', 120, 80)
    for (let z = 0; z <= GRID; z++) for (let x = 78; x < 84; x++) terrain.heights[z * (GRID + 1) + x] = -2
    expect(proposePaths(terrain, course, Surface.Path)).toMatchObject({ joined: 0, cutOff: 1, tiles: [] })
  })

  it('joins one place or spot alone, and plans for a building that is not there yet', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 80)
    put('cottage', 40, 40)
    const spot = proposePaths(terrain, course, Surface.Path, { rect: { x: 100, z: 80, w: 1, d: 1 } })
    expect(spot.joined).toBe(1)
    expect(spot.tiles.some((t) => t.x === 100 && t.z === 80)).toBe(true)
    const rect = course.footprint('hotel', { x: 80, z: 100 }, 0)
    const site = proposePaths(terrain, course, Surface.Path, { rect, turn: 0 }, rect)
    expect(site.joined).toBe(1)
    const inside = (t: Tile) => t.x >= rect.x && t.x < rect.x + rect.w && t.z >= rect.z && t.z < rect.z + rect.d
    expect(site.tiles.some(inside)).toBe(false)
  })

  it('makes roads two tiles wide and clears the plants in the way', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 80, 80)
    put('cottage', 80, 110)
    const narrow = proposePaths(terrain, course, Surface.Path)
    const road = proposePaths(terrain, course, Surface.Road)
    expect(road.tiles.length).toBeGreaterThan(narrow.tiles.length * 1.7)
    for (let x = 0; x < GRID; x++) for (const z of [95, 96]) course.place('shrub', { x, z })
    const plan = proposePaths(terrain, course, Surface.Path)
    expect(plan.cleared).toBeGreaterThan(0)
    layPaths(terrain, course, Surface.Path, plan.tiles)
    for (const t of plan.tiles) expect(course.objectAt(t)).toBeNull()
  })

  it('is quick on a busy estate', () => {
    const { terrain, course, put } = setup()
    put('clubhouse', 75, 72)
    for (let i = 0; i < 100; i++) put('cottage', 12 + (i % 10) * 14, 9 + Math.floor(i / 10) * 14, (i % 4) as Turn)
    const start = performance.now()
    const plan = proposePaths(terrain, course, Surface.Path)
    expect(plan.joined).toBe(100)
    expect(performance.now() - start).toBeLessThan(1500)
  })

  it('lets guests ride faster on a bike lane than they walk, and gives no speed on a road', () => {
    const { terrain, course } = setup()
    const { finder } = new AgentManager(terrain, course, new EconomyManager()) as unknown as { finder: { speedAt(x: number, z: number, riding?: boolean): number } }
    terrain.surfaces[0] = Surface.BikeLane
    terrain.surfaces[1] = Surface.Path
    terrain.surfaces[2] = Surface.Road
    expect(finder.speedAt(0, 0, true)).toBeGreaterThan(finder.speedAt(1, 0) * 1.8)
    expect(finder.speedAt(2, 0)).toBe(finder.speedAt(1, 0))
  })
})

describe('scatter', () => {
  const area = { x: 60, z: 60, w: 40, d: 40 }

  it('plants more at each density, and each holds the one before', () => {
    const { terrain, course } = setup()
    const at = (d: Density) => new Set(scatterOver(terrain, course, area, 'woods', d).map((p) => p.tile.z * GRID + p.tile.x))
    const [sparse, normal, dense] = [at('sparse'), at('normal'), at('dense')]
    const share = (s: Set<number>) => s.size / 1600
    expect(share(sparse)).toBeGreaterThan(0.02)
    expect(share(sparse)).toBeLessThan(0.07)
    expect(share(normal)).toBeGreaterThan(share(sparse) * 2)
    expect(share(dense)).toBeGreaterThan(share(normal) * 2)
    expect(share(dense)).toBeLessThan(0.6)
    for (const t of sparse) expect(normal.has(t)).toBe(true)
    for (const t of normal) expect(dense.has(t)).toBe(true)
  })

  it('adds nothing when it goes over the same ground again', () => {
    const { terrain, course } = setup()
    for (const p of scatterOver(terrain, course, area, 'woods', 'normal')) expect(course.place(p.type, p.tile, p.turn).ok).toBe(true)
    expect(scatterOver(terrain, course, area, 'woods', 'normal')).toHaveLength(0)
    expect(scatterOver(terrain, course, area, 'woods', 'dense').length).toBeGreaterThan(0)
  })

  it('keeps off paths, golf turf, water and buildings', () => {
    const { terrain, course, put } = setup()
    put('hotel', 80, 80)
    const kinds = [Surface.Path, Surface.Road, Surface.CartPath, Surface.Fairway, Surface.Green, Surface.Bunker]
    kinds.forEach((s, i) => {
      for (const t of tilesIn({ x: 60, z: 60 + i, w: 40, d: 1 })) terrain.surfaces[t.z * GRID + t.x] = s
    })
    for (let z = 90; z < 100; z++) for (let x = 60; x < 100; x++) terrain.heights[z * (GRID + 1) + x] = -1
    for (const { tile } of scatterOver(terrain, course, area, 'shrubs', 'dense')) {
      expect(kinds as Surface[]).not.toContain(terrain.tileSurface(tile.x, tile.z))
      expect(tile.z).toBeLessThan(90)
      expect(course.objectAt(tile)).toBeNull()
    }
  })

  it('plants what suits the land, and turns benches to the path', () => {
    const { terrain, course } = setup()
    const types = (what: Parameters<typeof scatterOver>[3]) => scatterOver(terrain, course, area, what, 'dense')
    expect(types('woods').some((p) => isTree(p.type))).toBe(true)
    expect(new Set(types({ object: 'pine' }).map((p) => p.type))).toEqual(new Set(['pine']))
    terrain.surfaces.fill(Surface.Beach)
    expect(types('woods').filter((p) => isTree(p.type)).every((p) => p.type === 'palm')).toBe(true)
    terrain.surfaces.fill(Surface.Grass)
    for (let x = 0; x < GRID; x++) terrain.surfaces[80 * GRID + x] = Surface.Path
    const benches = types('garden').filter((p) => p.type === 'bench')
    expect(benches.length).toBeGreaterThan(3)
    for (const b of benches) expect([b.tile.z, b.turn]).toEqual(b.tile.z === 79 ? [79, 0] : [81, 2])
  })

  it('survives a save, roads and all', () => {
    const { terrain, course } = setup()
    for (const p of scatterOver(terrain, course, area, 'garden', 'dense')) course.place(p.type, p.tile, p.turn)
    for (const p of scatterOver(terrain, course, { x: 10, z: 10, w: 30, d: 30 }, 'rocks', 'dense')) course.place(p.type, p.tile, p.turn)
    terrain.surfaces[5] = Surface.Road
    const { objects, holes } = course.capture()
    const loaded = parseWorld(serializeWorld({ land: terrain.land, heights: terrain.heights, surfaces: terrain.surfaces, objects, holes, owned: [], economy: newEconomy() }, 'Garden'))
    expect(loaded.objects).toEqual(objects)
    expect(loaded.surfaces[5]).toBe(Surface.Road)
  })

  it('only scatters small plants and decor', () => {
    expect(canScatter('oak') && canScatter('shrub') && canScatter('bench')).toBe(true)
    expect(canScatter('hotel') || canScatter('fountain') || canScatter('tee')).toBe(false)
    for (const t of ['shrub', 'grasses', 'boulder'] as const) expect(OBJECT_DEFS[t].cost).toBeLessThan(100)
  })
})

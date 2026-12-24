import { describe, expect, it } from 'vitest'
import { CourseManager } from './CourseManager'
import { newEconomy } from './EconomyManager'
import { TERRAINS, TERRAIN_KINDS, landform } from './Landforms'
import { SHADES, readSketch, sketchLand } from './mapSketch'
import { MAX_FILES, MAX_NAME, ResortFiles, adoptOldSaves } from './ResortFiles'
import type { FileFacts } from './ResortFiles'
import { MAX_HEIGHT, MAX_STEP, MIN_HEIGHT, TerrainManager } from './TerrainManager'
import { GRID, Surface, VERTS } from './types'
import { weatherAt } from './Weather'
import { parseWorld, serializeWorld } from './WorldState'

const dice = (seed: number) => {
  let s = seed
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

/** Size of the largest stretch of tiles that pass, joined edge to edge. */
function largest(pass: (x: number, z: number) => boolean): { size: number; tiles: Set<number> } {
  const seen = new Uint8Array(GRID * GRID)
  let best = new Set<number>()
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || !pass(i % GRID, Math.floor(i / GRID))) continue
    const found = new Set<number>([i])
    const queue = [i]
    seen[i] = 1
    while (queue.length) {
      const n = queue.pop()!
      const [x, z] = [n % GRID, Math.floor(n / GRID)]
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [a, b] = [x + dx, z + dz]
        const m = b * GRID + a
        if (a < 0 || b < 0 || a >= GRID || b >= GRID || seen[m] || !pass(a, b)) continue
        seen[m] = 1
        found.add(m)
        queue.push(m)
      }
    }
    if (found.size > best.size) best = found
  }
  return { size: best.size, tiles: best }
}

describe.each(TERRAIN_KINDS)('%s land', (kind) => {
  it('is sound, roomy and open to boats from any seed', () => {
    for (let seed = 7; seed < 1e6; seed += 142_857) {
      const t = new TerrainManager({ kind, seed })
      let [low, high, steep] = [0, 0, 0]
      for (let z = 0; z < VERTS; z++) {
        for (let x = 0; x < VERTS; x++) {
          const h = t.vertexHeight(x, z)
          low = Math.min(low, h)
          high = Math.max(high, h)
          steep = Math.max(steep, Math.abs(h - t.vertexHeight(x + 1, z)), Math.abs(h - t.vertexHeight(x, z + 1)))
        }
      }
      expect(low).toBeGreaterThanOrEqual(MIN_HEIGHT)
      expect(high).toBeLessThanOrEqual(MAX_HEIGHT)
      expect(high).toBeGreaterThan(4)
      expect(steep).toBeLessThanOrEqual(MAX_STEP + 1e-4)

      // More level building land than the whole of the old island, which had about 1,700 tiles.
      const flat = (x: number, z: number) => Math.min(...t.corners(x, z)) > 0.3 && Math.max(...t.corners(x, z)) - Math.min(...t.corners(x, z)) < 0.35
      let level = 0
      for (let i = 0; i < GRID * GRID; i++) if (flat(i % GRID, Math.floor(i / GRID))) level++
      expect(level).toBeGreaterThan(3600)

      // Water deep enough for the largest yacht runs to the edge of the map.
      const sea = largest((x, z) => t.depthOf(x, z) >= 1.8)
      expect([...sea.tiles].some((i) => i % GRID === 0 || i % GRID === GRID - 1 || i < GRID || i >= GRID * (GRID - 1))).toBe(true)
      expect(sea.size).toBeGreaterThan(300)

      const { x, z } = t.clearing()
      let open = 0
      for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) if (flat(x + dx, z + dz)) open++
      expect(open).toBeGreaterThan(110)
    }
  })

  it('comes out the same every time, and carries on past the edge without a step', () => {
    const [a, b] = [new TerrainManager({ kind, seed: 99 }), new TerrainManager({ kind, seed: 99 })]
    expect(a.heights).toEqual(b.heights)
    expect(new TerrainManager({ kind, seed: 100 }).heights).not.toEqual(a.heights)
    a.sculpt('flatten', { x: 0, z: 70, w: 5, d: 5 }, 2)
    for (let i = 0; i <= GRID; i += 5) {
      expect(a.beyond(-0.001, i)).toBeCloseTo(a.heightAt(0, i), 1)
      expect(a.beyond(i, GRID + 0.001)).toBeCloseTo(a.heightAt(i, GRID), 1)
    }
  })

  it('grows its own trees and draws its own map', () => {
    const c = new CourseManager(new TerrainManager({ kind, seed: 5 }))
    c.plantStarterTrees(dice(5))
    const types = new Set([...c.objects.values()].map((o) => o.type))
    expect(c.objects.size).toBeGreaterThan(200)
    expect(types.has('cactus')).toBe(kind === 'desert')
    if (kind === 'lakes') expect(types.has('oak')).toBe(true)
    const map = readSketch(sketchLand({ kind, seed: 5 }, 40))
    expect(map).toHaveLength(1600)
    expect(map.every((m) => m.mark >= 0 && m.mark <= 9 && m.shade < SHADES)).toBe(true)
    expect(new Set(map.map((m) => m.mark)).size).toBeGreaterThan(3)
  })
})

describe('climates', () => {
  it('keeps the desert dry and the mountains wetter', () => {
    const rain = (kind: keyof typeof TERRAINS) => Array.from({ length: 2000 }, (_, i) => weatherAt(2 + i / 4, TERRAINS[kind].sky).rain).reduce((a, b) => a + b, 0)
    expect(rain('desert')).toBeLessThan(rain('islands') * 0.35)
    expect(rain('mountain')).toBeGreaterThan(rain('islands'))
  })

  it('gives the desert bare ground with a green oasis', () => {
    const land = { kind: 'desert', seed: 7 } as const
    const t = new TerrainManager(land)
    const count = (s: Surface) => t.surfaces.reduce((n, v) => n + Number(v === s), 0)
    expect(count(Surface.Dirt)).toBeGreaterThan(10_000)
    expect(count(Surface.Grass)).toBeGreaterThan(100)
    expect(landform({ kind: 'lakes', seed: 7 }).lush(80, 80)).toBe(0)
  })
})

// ---- Files ----

function memory(limit = Infinity): Storage {
  const kept = new Map<string, string>()
  return {
    get length() { return kept.size },
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => {
      const others = [...kept].reduce((n, [key, value]) => n + (key === k ? 0 : value.length), 0)
      if (others + v.length > limit) throw new Error('full')
      kept.set(k, v)
    },
    removeItem: (k) => void kept.delete(k),
    key: (i) => [...kept.keys()][i] ?? null,
    clear: () => kept.clear(),
  }
}
const facts: FileFacts = { land: { kind: 'beach', seed: 3 }, day: 2, cash: 500, stars: 1, holes: 0, map: '' }

describe('ResortFiles', () => {
  it('keeps each resort apart through creating, saving, renaming and deleting', () => {
    const files = new ResortFiles(memory())
    const a = files.create('North', 'a1', facts, 1)
    // A copy hands over everything known about the first, which must not include its identity.
    const b = files.create('North', 'b1', files.list()[0], 2)
    expect(files.list().map((f) => f.name)).toEqual(['North 2', 'North'])
    files.current = a
    files.write(a, 'a2', { ...facts, day: 9 }, 3)
    expect([files.read(a), files.read(b)]).toEqual(['a2', 'b1'])
    expect(files.list()[0]).toMatchObject({ id: a, day: 9, name: 'North' })
    files.rename(b, '  South   Bay  ')
    files.rename(a, 'South Bay')
    files.rename(a, '   ')
    expect(files.list().map((f) => f.name)).toEqual(['South Bay 2', 'South Bay'])
    files.remove(a)
    expect(files.current).toBeNull()
    expect(files.list().map((f) => f.id)).toEqual([b])
    expect(files.read(b)).toBe('b1')
  })

  it('stops at the limit and shortens long names', () => {
    const files = new ResortFiles(memory())
    for (let i = 0; i < MAX_FILES; i++) files.create('x'.repeat(80), 'w', facts, i)
    expect(files.list().every((f) => f.name.length <= MAX_NAME)).toBe(true)
    expect(new Set(files.list().map((f) => f.name)).size).toBe(MAX_FILES)
    expect(() => files.create('one more', 'w', facts)).toThrow('room for')
  })

  it('finds its files when the index is lost, and keeps the last save when storage is full', () => {
    const store = memory(700)
    const files = new ResortFiles(store)
    const id = files.create('Bay', 'good', facts, 1)
    expect(() => files.write(id, 'x'.repeat(900), facts)).toThrow()
    expect(files.read(id)).toBe('good')
    expect(() => files.create('Big', 'x'.repeat(900), facts)).toThrow()
    expect(files.list()).toHaveLength(1)
    store.setItem('grand-estate:resorts', '{broken')
    expect(files.list()).toMatchObject([{ id, name: 'Recovered resort' }])
  })

  it('adopts saves from the older version and leaves damaged ones alone', () => {
    const store = memory()
    const files = new ResortFiles(store)
    store.setItem('grand-estate:autosave', 'one')
    store.setItem('grand-estate:slot:1', 'bad')
    store.setItem('grand-estate:slot:3', 'three')
    const convert = (text: string) => {
      if (text === 'bad') throw new Error()
      return { text: `new ${text}`, facts }
    }
    adoptOldSaves(files, store, convert)
    adoptOldSaves(files, store, convert)
    expect(files.list().map((f) => [f.name, files.read(f.id)])).toEqual([['My Estate', 'new one'], ['Saved Estate 3', 'new three']])
    expect(files.current).toBe(files.list()[0].id)
    expect(store.getItem('grand-estate:autosave')).toBeNull()
    expect(store.getItem('grand-estate:slot:1')).toBe('bad')
  })
})

describe('save format 4', () => {
  it('remembers the land and stays small with thousands of trees', () => {
    const land = { kind: 'mountain', seed: 12 } as const
    const terrain = new TerrainManager(land)
    const course = new CourseManager(terrain)
    course.plantStarterTrees(dice(12))
    const text = serializeWorld({ land, heights: terrain.heights, surfaces: terrain.surfaces, ...course.capture(), owned: [], economy: newEconomy() }, 'Alpine')
    expect(course.objects.size).toBeGreaterThan(3000)
    expect(text.length).toBeLessThan(180_000)
    const back = parseWorld(text)
    expect(back.land).toEqual(land)
    expect(back.objects).toEqual([...course.objects.values()].map(({ id, type, x, z, turn }) => ({ id, type, x, z, turn })))
    expect(Math.max(...back.heights.map((h, i) => Math.abs(h - terrain.heights[i])))).toBeLessThan(0.001)
  })

  it('moves a 96-wide estate to the middle, with its regatta buoys and new islands around it', () => {
    const economy = { ...newEconomy(), cash: 777, regatta: { course: '25.5,71.5 19.5,68.5', best: 40, prizeDay: 1 } }
    const old = { format: 'grand-estate', version: 3, heights: Array(97 * 97).fill(1000), surfaces: Array(96 * 96).fill(1), objects: [{ id: 1, type: 'hotel', x: 10, z: 20, turn: 1 }], holes: [], owned: [], economy }
    const back = parseWorld(JSON.stringify(old))
    expect(back.objects[0]).toMatchObject({ x: 42, z: 52, turn: 1 })
    expect(back.economy).toMatchObject({ cash: 777, regatta: { course: '57.5,103.5 51.5,100.5' } })
    const height = (x: number, z: number) => back.heights[z * VERTS + x]
    expect(height(80, 80)).toBe(1)
    expect([height(17, 18), height(142, 20), height(19, 141), height(141, 142)].every((h) => h > 0.5)).toBe(true)
    for (let i = 0; i <= GRID; i++) expect(Math.max(height(0, i), height(i, 0), height(GRID, i), height(i, GRID))).toBeLessThan(0)
    // Boats can still leave from the middle of each side.
    for (const [x, z] of [[80, 4], [80, 156], [4, 80], [156, 80]]) expect(height(x, z)).toBeLessThan(-2)
  })
})

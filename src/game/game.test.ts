import { describe, expect, it } from 'vitest'
import { CourseManager, parForYards } from './CourseManager'
import { GolfRound } from './GolfRound'
import { GolfSimulator } from './GolfSimulator'
import type { Ground, Obstacle } from './GolfSimulator'
import { MAX_STEP, TerrainManager } from './TerrainManager'
import { CLUBS, GRID, Surface, VERTS } from './types'
import type { SculptOp } from './types'

function steepest(t: TerrainManager): number {
  let max = 0
  for (let z = 0; z < VERTS; z++) {
    for (let x = 0; x < VERTS; x++) {
      const h = t.vertexHeight(x, z)
      if (x < GRID) max = Math.max(max, Math.abs(h - t.vertexHeight(x + 1, z)))
      if (z < GRID) max = Math.max(max, Math.abs(h - t.vertexHeight(x, z + 1)))
    }
  }
  return max
}

function flatTerrain(height = 1): TerrainManager {
  const t = new TerrainManager()
  t.heights.fill(height)
  t.surfaces.fill(Surface.Fairway)
  return t
}

const flat = (surface: Surface, slopeX = 0): Ground => ({
  groundAt: (x) => 1 + x * slopeX,
  gradientAt: () => [slopeX, 0],
  surfaceAt: () => surface,
})

function run(sim: GolfSimulator): number {
  let peak = 0
  for (let i = 0; i < 120 * 40 && sim.moving; i++) {
    sim.step(1 / 120)
    peak = Math.max(peak, sim.ball.y)
  }
  expect(sim.moving).toBe(false)
  return peak
}

const farCup = { x: 999, z: 999 }

describe('TerrainManager', () => {
  it('generates sea in the south and west and hills in the north-east', () => {
    const t = new TerrainManager()
    for (let i = 0; i < GRID; i++) {
      expect(t.vertexHeight(0, i)).toBeLessThan(0)
      expect(t.vertexHeight(i, GRID)).toBeLessThan(0)
    }
    expect(t.vertexHeight(60, 4)).toBeGreaterThan(3)
    expect(Math.max(...t.heights)).toBeLessThanOrEqual(6)
    expect(steepest(t)).toBeLessThanOrEqual(MAX_STEP + 1e-4)
  })

  it('keeps the slope limit through any mix of sculpting', () => {
    const t = new TerrainManager()
    const ops: SculptOp[] = ['raise', 'lower', 'flatten', 'smooth']
    let seed = 1
    const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let i = 0; i < 600; i++) {
      const center = { x: Math.floor(rand() * GRID), z: Math.floor(rand() * GRID) }
      t.sculpt(ops[Math.floor(rand() * 4)], t.brush(center, [1, 3, 5][Math.floor(rand() * 3)]), rand() * 12 - 3)
    }
    expect(steepest(t)).toBeLessThanOrEqual(MAX_STEP + 1e-3)
  })

  it('flattens to the target height', () => {
    const t = new TerrainManager()
    t.sculpt('flatten', t.brush({ x: 30, z: 30 }, 5), 4)
    expect(t.corners(30, 30)).toEqual([4, 4, 4, 4])
    expect(t.heightAt(31.3, 29.8)).toBeCloseTo(4)
  })

  it('paints only piers on open water', () => {
    const t = new TerrainManager()
    expect(t.paint(t.brush({ x: 2, z: 30 }, 1), Surface.Fairway)).toBe(0)
    expect(t.paint(t.brush({ x: 2, z: 30 }, 1), Surface.Pier)).toBe(1)
    expect(t.groundAt(2.5, 30.5)).toBeGreaterThan(0)
  })
})

describe('CourseManager', () => {
  it('links a tee and pin into a hole with yardage and par', () => {
    const c = new CourseManager(flatTerrain())
    expect(c.linkHole().ok).toBe(false)
    c.place('tee', { x: 10, z: 10 })
    c.place('pin', { x: 40, z: 10 })
    expect(c.linkHole().ok).toBe(true)
    expect(c.holes[0]).toMatchObject({ yards: 300, par: 4 })
    c.clear({ x: 40, z: 10, w: 1, d: 1 })
    expect(c.holes).toHaveLength(0)
  })

  it('sets par by distance', () => {
    expect([150, 251, 471].map(parForYards)).toEqual([3, 4, 5])
  })

  it('refuses terrain edits that tilt a building and restores the land', () => {
    const t = flatTerrain()
    const c = new CourseManager(t)
    expect(c.place('clubhouse', { x: 20, z: 20 }).ok).toBe(true)
    expect(c.place('pine', { x: 21, z: 20 }).ok).toBe(false)
    const result = c.editTerrain(() => t.sculpt('raise', t.brush({ x: 20, z: 20 }, 1)))
    expect(result.ok).toBe(false)
    expect(t.vertexHeight(20, 20)).toBe(1)
  })

  it('clears trees that are flooded', () => {
    const t = flatTerrain(0.2)
    const c = new CourseManager(t)
    c.place('pine', { x: 20, z: 20 })
    c.editTerrain(() => t.sculpt('lower', t.brush({ x: 20, z: 20 }, 3)))
    expect(c.objects.size).toBe(0)
  })
})

describe('GolfSimulator', () => {
  const shoot = (surface: Surface, club: keyof typeof CLUBS, power = 1, slope = 0) => {
    const sim = new GolfSimulator(flat(surface, slope), farCup)
    sim.placeBall(0, 0)
    sim.strike({ club, power, error: 0, aim: 0 })
    const peak = run(sim)
    return { x: sim.ball.x, peak }
  }

  it('carries the driver its rated range, then runs out', () => {
    const { x, peak } = shoot(Surface.Fairway, 'driver')
    expect(x).toBeGreaterThan(CLUBS.driver.range)
    expect(x).toBeLessThan(CLUBS.driver.range * 1.35)
    expect(peak).toBeGreaterThan(3)
  })

  it('rolls a putt in proportion to power', () => {
    expect(shoot(Surface.Green, 'putter', 0.5).x).toBeCloseTo(3, 1)
  })

  it('reacts to slope and to sand', () => {
    expect(shoot(Surface.Green, 'putter', 0.5, 0.05).x).toBeLessThan(shoot(Surface.Green, 'putter', 0.5, -0.05).x)
    expect(shoot(Surface.Bunker, 'putter').x).toBeLessThan(shoot(Surface.Green, 'putter').x * 0.1)
  })

  it('drops a paced putt and rolls over the cup when hit too hard', () => {
    const putt = (power: number) => {
      const sim = new GolfSimulator(flat(Surface.Green), { x: 2, z: 0 })
      sim.placeBall(0, 0)
      sim.strike({ club: 'putter', power, error: 0, aim: 0 })
      run(sim)
      return sim.state
    }
    expect(putt(0.4)).toBe('cup')
    expect(putt(1)).toBe('rest')
  })

  it('can always escape a tree it has stopped against', () => {
    const tree: Obstacle = { kind: 'tree', id: 1, x: 0.3, z: 0, base: 1, top: 3 }
    const sim = new GolfSimulator(flat(Surface.Grass), farCup, [tree])
    sim.placeBall(0, 0)
    sim.strike({ club: 'iron', power: 1, error: 0, aim: 0 })
    run(sim)
    expect(sim.ball.x).toBeGreaterThan(10)
  })

  it('stops for trees and never comes to rest on a roof', () => {
    const tree: Obstacle = { kind: 'tree', id: 1, x: 3, z: 0, base: 1, top: 6 }
    const sim = new GolfSimulator(flat(Surface.Fairway), farCup, [tree])
    sim.placeBall(0, 0)
    sim.strike({ club: 'driver', power: 1, error: 0, aim: 0 })
    run(sim)
    expect(sim.ball.x).toBeLessThan(3)

    for (let power = 0.4; power <= 1; power += 0.05) {
      const box: Obstacle = { kind: 'box', id: 2, x: 4, z: -1.5, w: 5, d: 3, top: 2.7 }
      const s = new GolfSimulator(flat(Surface.Fairway), farCup, [box])
      s.placeBall(0, 0)
      s.strike({ club: 'wedge', power, error: 0, aim: 0 })
      run(s)
      const { x, z } = s.ball
      expect(x > 4 && x < 9 && z > -1.5 && z < 1.5).toBe(false)
    }
  })
})

describe('GolfRound', () => {
  function setUp(edit?: (t: TerrainManager) => void) {
    const t = flatTerrain()
    const c = new CourseManager(t)
    c.place('tee', { x: 10, z: 30 })
    c.place('pin', { x: 30, z: 30 })
    t.paint(t.brush({ x: 30, z: 30 }, 5), Surface.Green)
    c.linkHole()
    edit?.(t)
    return new GolfRound(c.holes[0], 1, t, { x: 10.5, z: 30.5 }, { x: 30.5, z: 30.5 }, [])
  }

  /** Advance until the needle reaches a value, then press. */
  function pressAt(r: GolfRound, value: number) {
    for (let i = 0; i < 4000 && Math.abs(r.meter - value) > 0.006; i++) r.update(1 / 240)
    r.press()
  }

  function advance(r: GolfRound, until: () => boolean) {
    for (let i = 0; i < 60 * 60 && !until(); i++) r.update(1 / 60)
    expect(until()).toBe(true)
  }

  it('can be played from tee to cup', () => {
    const r = setUp()
    expect(r.club).toBe('driver')
    while (r.phase !== 'holed' && r.strokes < 12) {
      const target = (r.pinPower ?? 1) * (r.club === 'putter' ? 1.08 : 0.92)
      pressAt(r, Math.min(0.98, target))
      pressAt(r, 0)
      advance(r, () => r.phase === 'power' || r.phase === 'holed')
    }
    expect(r.phase).toBe('holed')
    expect(r.strokes).toBeLessThan(7)
  })

  it('adds a penalty and replays the shot after a splash', () => {
    const r = setUp((t) => {
      for (let i = 0; i < 12; i++) t.sculpt('lower', { x: 14, z: 26, w: 12, d: 9 })
    })
    pressAt(r, 0.4)
    pressAt(r, 0)
    advance(r, () => r.phase === 'power')
    expect(r.strokes).toBe(2)
    expect(r.sim.ball.x).toBe(10.5)
  })
})

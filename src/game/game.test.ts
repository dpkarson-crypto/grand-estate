import { calendar, creditLimit, enterpriseValue, memberTarget } from './Club'
import { describe, expect, it } from 'vitest'
import { CourseManager, parForYards } from './CourseManager'
import { AgentManager, newPerson, walkTo } from './AgentManager'
import { EconomyManager, newEconomy, profitOf, upkeepPerDay } from './EconomyManager'
import { EventManager } from './EventManager'
import { DAY_SECONDS, EVENT_TIERS, LOAN_STEP, START_CASH, WAGES } from './GameBalanceConfig'
import { StaffManager } from './StaffManager'
import { MarinaManager, connectedPiers, tDockTiles } from './MarinaManager'
import { SailingSimulator, Wind, bestBoom } from './SailingSimulator'
import type { Sea } from './SailingSimulator'
import { GolfRound } from './GolfRound'
import { GolfSimulator } from './GolfSimulator'
import type { Ground, Obstacle } from './GolfSimulator'
import { MAX_STEP, TerrainManager } from './TerrainManager'
import { CLUBS, GRID, OBJECT_DEFS, Surface, VERTS } from './types'
import type { ObjectType, SculptOp } from './types'
import { History, captureWorld, parseWorld, restoreWorld, sameWorld, serializeWorld } from './WorldState'
import type { World } from './WorldState'

function worldOf(terrain: TerrainManager): World {
  const course = new CourseManager(terrain)
  const economy = new EconomyManager()
  return { terrain, course, economy, marina: new MarinaManager(terrain, course, economy, seeded()) }
}

function seeded(seed = 9): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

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
  it.each([0, 1, 2])('generates a sound island from any seed, part %i', (part) => {
    for (let seed = 7 + part * 66667; seed < 1e6; seed += 3 * 66667) {
      const t = new TerrainManager({ kind: 'islands', seed })
      let edge = -9
      for (let i = 0; i <= GRID; i++) edge = Math.max(edge, t.vertexHeight(0, i), t.vertexHeight(GRID, i), t.vertexHeight(i, 0), t.vertexHeight(i, GRID))
      expect(edge).toBeLessThan(-1.8)
      const land = t.heights.filter((h) => h > 0.3).length / t.heights.length
      expect(land).toBeGreaterThan(0.18)
      expect(land).toBeLessThan(0.55)
      expect(t.heights.reduce((a, b) => Math.max(a, b))).toBeGreaterThan(3)
      expect(steepest(t)).toBeLessThanOrEqual(MAX_STEP + 1e-4)
    }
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

  it('leaves open water unpainted', () => {
    const t = new TerrainManager()
    expect(t.paint(t.brush({ x: 2, z: 30 }, 1), Surface.Fairway)).toBe(0)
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

describe('Ground rules', () => {
  it('wants level ground for courts, sand for cabanas and trees for stands', () => {
    const t = flatTerrain()
    const c = new CourseManager(t)
    t.sculpt('raise', { x: 40, z: 40, w: 2, d: 2 })
    expect(c.canPlace('tennis', { x: 40, z: 40 })).toMatchObject({ ok: false, reason: expect.stringContaining('Flatten') })
    expect(c.canPlace('tennis', { x: 60, z: 60 }).ok).toBe(true)
    expect(c.canPlace('cabana', { x: 60, z: 60 }).ok).toBe(false)
    expect(c.canPlace('treestand', { x: 60, z: 60 }).ok).toBe(false)
    for (let i = 0; i < 4; i++) c.place('pine', { x: 58 + i, z: 62 })
    expect(c.canPlace('treestand', { x: 60, z: 60 }).ok).toBe(true)
    const shore = flatTerrain(0.2)
    shore.surfaces.fill(Surface.Beach)
    expect(new CourseManager(shore).canPlace('cabana', { x: 60, z: 60 }).ok).toBe(true)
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

describe('WorldState', () => {
  function builtWorld() {
    const terrain = new TerrainManager()
    terrain.heights.fill(1)
    const world = worldOf(terrain)
    const { course } = world
    course.place('tee', { x: 10, z: 10 })
    course.place('pin', { x: 40, z: 10 })
    course.place('clubhouse', { x: 20, z: 30 }, 1)
    course.linkHole()
    return { ...world, world, capture: () => captureWorld(world) }
  }

  it('round-trips through a save file', () => {
    const w = builtWorld()
    w.course.recordScore(w.course.holes[0].id, 4)
    w.economy.earn('golf', 123)
    w.economy.state.shuttles = false
    const other = worldOf(new TerrainManager())
    const saved = parseWorld(serializeWorld(w.capture()))
    restoreWorld(saved, other)
    expect(sameWorld(captureWorld(other), w.capture())).toBe(true)
    expect(saved.economy).toEqual(w.economy.state)
    expect(other.course.holes).toEqual(w.course.holes)
    // New objects must not reuse a saved id.
    other.course.place('pine', { x: 50, z: 50 })
    expect(new Set([...other.course.objects.keys(), other.course.holes[0].id]).size).toBe(5)
  })

  it('carries a version 1 course onto the larger map', () => {
    const old = {
      format: 'grand-estate',
      version: 1,
      heights: Array(65 * 65).fill(1000),
      surfaces: Array(64 * 64).fill(Surface.Fairway),
      objects: [{ id: 1, type: 'tee', x: 5, z: 5 }, { id: 2, type: 'pin', x: 30, z: 5 }],
      holes: [{ id: 3, teeId: 1, pinId: 2, best: 4 }],
    }
    const world = worldOf(new TerrainManager())
    const parsed = parseWorld(JSON.stringify(old))
    restoreWorld(parsed, world)
    expect(parsed.economy).toBeNull()
    expect(world.course.holes[0]).toMatchObject({ yards: 250, best: 4 })
    const tee = world.course.objects.get(1)!
    expect(world.terrain.tileHeight(tee.x, tee.z)).toBe(1)
    expect(world.terrain.vertexHeight(0, 0)).toBeLessThan(-2)
    expect(steepest(world.terrain)).toBeLessThanOrEqual(MAX_STEP + 1e-4)
  })

  it('opens a version 2 estate with staff, trophies and events starting fresh', () => {
    const state = builtWorld().capture()
    const now = { ...JSON.parse(serializeWorld(state)), heights: Array(97 * 97).fill(1000), surfaces: Array(96 * 96).fill(0), objects: state.objects }
    const { staff: _s, condition: _c, tiers: _t, trophies: _r, shelf: _h, records: _e, prizeDays: _p, engraved: _g, events: _v, ...economy } = now.economy
    for (const c of ['racket', 'beach', 'hunting']) {
      delete economy.prices[c]
      delete economy.today.income[c]
    }
    delete economy.today.wages
    const parsed = parseWorld(JSON.stringify({ ...now, version: 2, economy }))
    expect(parsed.economy!.prices.racket).toBe(1)
    expect(parsed.economy!.staff.groundskeeper).toBe(0)
    expect(parsed.economy!.shelf).toHaveLength(16)
    expect(parsed.economy!.events.booked).toEqual([])
  })

  it('undoes and redoes edits, and drops redo after a new edit', () => {
    const w = builtWorld()
    const history = new History()
    const edit = (fn: () => void) => {
      const before = w.capture()
      fn()
      return history.record(before, w.capture())
    }
    const start = w.capture()
    expect(edit(() => w.terrain.sculpt('raise', { x: 50, z: 50, w: 3, d: 3 }))).toBe(true)
    expect(edit(() => w.course.clear({ x: 10, z: 10, w: 1, d: 1 }))).toBe(true)
    expect(edit(() => {})).toBe(false)
    const end = w.capture()
    expect(w.course.holes).toHaveLength(0)

    const go = (d: 'undo' | 'redo') => restoreWorld(history[d](w.capture())!, w.world)
    go('undo')
    expect(w.course.holes).toHaveLength(1)
    go('undo')
    expect(sameWorld(w.capture(), start)).toBe(true)
    expect(history.canUndo).toBe(false)
    go('redo')
    go('redo')
    expect(sameWorld(w.capture(), end)).toBe(true)
    go('undo')
    edit(() => w.course.place('pine', { x: 5, z: 5 }))
    expect(history.canRedo).toBe(false)
  })

  it('keeps a best score when an earlier edit is undone', () => {
    const w = builtWorld()
    const before = w.capture()
    w.course.place('pine', { x: 5, z: 5 })
    w.course.recordScore(w.course.holes[0].id, 3)
    restoreWorld(before, w.world)
    expect(w.course.holes[0].best).toBe(3)
  })

  it('does not carry scores between courses that share ids', () => {
    const w = builtWorld()
    const before = w.capture()
    const moved = before.objects.map((o) => (o.type === 'pin' ? { ...o, z: 20 } : o))
    expect(sameWorld(before, { ...before, objects: moved })).toBe(false)
    w.course.restore(moved, before.holes, false)
    w.course.recordScore(w.course.holes[0].id, 2)
    restoreWorld(before, w.world)
    expect(w.course.holes[0].best).toBeNull()
  })

  it('limits history length', () => {
    const w = builtWorld()
    const history = new History(3)
    for (let i = 0; i < 5; i++) {
      const before = w.capture()
      w.course.place('pine', { x: 50 + i, z: 50 })
      history.record(before, w.capture())
    }
    let steps = 0
    while (history.undo(w.capture())) steps++
    expect(steps).toBe(3)
  })

  it('rejects damaged or foreign files', () => {
    const good = JSON.parse(serializeWorld(builtWorld().capture()))
    const broken: unknown[] = [
      null,
      [],
      { hello: 1 },
      { ...good, version: 99 },
      { ...good, heights: good.heights.slice(4) },
      { ...good, heights: '!!' },
      { ...good, surfaces: good.surfaces.with(0, 40) },
      { ...good, surfaces: good.surfaces.with(1, 60_000) },
      { ...good, objects: { 'toString/0': [1, 1, 1] } },
      { ...good, objects: { ...good.objects, 'pine/0': [1, 60, 60] } },
      { ...good, holes: [{ ...good.holes[0], pinId: good.holes[0].teeId }] },
    ]
    for (const b of broken) expect(() => parseWorld(JSON.stringify(b))).toThrow()
    expect(() => parseWorld('not json')).toThrow('not a Grand Estate save')
  })
})

describe('EconomyManager', () => {
  it('charges upkeep and interest, and closes the books daily', () => {
    const e = new EconomyManager()
    e.borrow()
    expect(e.state.cash).toBe(START_CASH + LOAN_STEP)
    let ended = 0
    for (let i = 0; i < DAY_SECONDS * 10 + 1; i++) if (e.advance(0.1, { upkeep: 1000, wages: 200 })) ended++
    expect(ended).toBe(1)
    expect(profitOf(e.state.past[0])).toBeCloseTo(-1200 - LOAN_STEP * 0.003, 0)
  })

  it('refunds an undone build but keeps money earned since', () => {
    const e = new EconomyManager()
    const before = e.capture()
    e.build(5000)
    e.earn('golf', 100)
    e.rewind(before)
    expect(e.state.cash).toBe(START_CASH + 100)
    const other = { ...newEconomy(), courseId: -1, cash: 7 }
    e.rewind(other)
    expect(e.state.cash).toBe(7)
  })
})

/** Every system that runs the estate, stepped together as the engine does. */
function estate(terrain: TerrainManager, build: (w: World) => void = () => {}) {
  const world = worldOf(terrain)
  const { course, economy, marina } = world
  build(world)
  const agents = new AgentManager(terrain, course, economy, seeded())
  const staff = new StaffManager(course, economy, agents, marina)
  const events = new EventManager(course, economy, agents, staff, seeded(5))
  marina.onBerth = (slip, party) => agents.disembark(slip, party)
  const step = () => {
    const { buildings, grounds } = upkeepPerDay(course.objects.values(), new Uint8Array())
    economy.standing = [...course.objects.values()].reduce((sum, o) => sum + (OBJECT_DEFS[o.type].standing ?? 0), 0)
    agents.beginFrame()
    agents.step(0.1)
    staff.step(0.1)
    marina.step(0.1)
    events.step()
    if (economy.advance(0.1, { upkeep: buildings + grounds, wages: economy.wagesPerDay })) agents.endDay()
  }
  const run = (days: number, watch: () => void = () => {}) => {
    for (let i = 0; i < days * DAY_SECONDS * 10; i++) {
      step()
      watch()
    }
  }
  return { ...world, world, agents, staff, events, step, run }
}

const put = (w: World, type: ObjectType, x: number, z: number, turn: 0 | 1 | 2 | 3 = 0) => expect(w.course.place(type, { x, z }, turn)).toEqual({ ok: true })

function addHole(w: World, x: number, z: number, length = 18) {
  put(w, 'tee', x, z)
  put(w, 'pin', x + length, z)
  w.terrain.paint(w.terrain.brush({ x: x + length, z }, 5), Surface.Green)
  expect(w.course.linkHole().ok).toBe(true)
}

function smallResort(w: World) {
  put(w, 'clubhouse', 20, 20)
  put(w, 'restaurant', 20, 27)
  put(w, 'hotel', 20, 34, 1)
  put(w, 'shed', 14, 20)
  for (const z of [16, 24]) addHole(w, 28, z)
}

describe('Club', () => {
  it('signs up members toward a target, takes dues at midnight and charges to join only once', () => {
    const e = new EconomyManager()
    const day = () => {
      for (let i = 0; i < DAY_SECONDS; i++) e.advance(1, { upkeep: 0, wages: 0, perks: 10 })
    }
    for (let i = 0; i < 20; i++) day()
    const { club } = e.state
    expect(club.members).toBeGreaterThan(5)
    expect(club.members).toBeCloseTo(memberTarget(club, 10, e.stars, e.state.rating), 0)
    expect(e.state.past.at(-1)!.dues).toBeGreaterThan(club.members * 23)
    // Driving members out and winning them back earns no second joining fee.
    const { peak } = club
    club.dues = 2
    for (let i = 0; i < 10; i++) day()
    expect(club.members).toBeLessThan(peak * 0.5)
    club.dues = 1
    day()
    const back = e.state.past.at(-1)!
    expect(back.dues).toBeLessThan(peak * 25)
    expect(club.peak).toBe(peak)
  })

  it('charges for advertising, and awareness builds then fades', () => {
    const e = new EconomyManager()
    const { club } = e.state
    club.budget.holiday = 2
    const day = () => {
      for (let i = 0; i < DAY_SECONDS; i++) e.advance(1, { upkeep: 0, wages: 0 })
    }
    for (let i = 0; i < 5; i++) day()
    expect(e.state.cash).toBeCloseTo(START_CASH - 5 * 400, 0)
    expect(profitOf(e.state.past[0])).toBe(-400)
    const known = club.awareness.holiday
    expect(known).toBeGreaterThan(0.8)
    club.budget.holiday = 0
    day()
    expect(club.awareness.holiday).toBeLessThan(known)
  })

  it('averages the week to 1 and lends more against a richer estate', () => {
    expect(Array.from({ length: 7 }, (_, d) => calendar(d).week).reduce((a, b) => a + b) / 7).toBeCloseTo(1, 2)
    expect(creditLimit(0)).toBe(200_000)
    expect(creditLimit(enterpriseValue(500_000, 20_000))).toBe(425_000)
  })

  it('opens saves from before memberships', () => {
    const w = worldOf(new TerrainManager())
    const data = JSON.parse(serializeWorld(captureWorld(w)))
    delete data.economy.club
    delete data.economy.today.dues
    expect(parseWorld(JSON.stringify(data)).economy!.club).toEqual(newEconomy().club)
    data.economy.club = { members: -5, dues: 99, budget: { golf: 7 }, awareness: 'x' }
    expect(parseWorld(JSON.stringify(data)).economy!.club).toMatchObject({ members: 0, dues: 2, budget: { golf: 2, holiday: 0 } })
  })
})

describe('AgentManager', () => {
  const profitWith = (prices: number) => {
    const e = estate(flatTerrain(), smallResort)
    for (const c of Object.keys(e.economy.state.prices)) e.economy.state.prices[c as 'golf'] = prices
    for (const role of ['groundskeeper', 'housekeeper'] as const) e.staff.hire(role)
    e.run(8)
    return { ...e, profit: e.economy.state.past.slice(-4).reduce((sum, d) => sum + profitOf(d), 0) / 4 }
  }

  it('runs a small resort at a profit, with every guest finding a route', () => {
    const { agents, economy, profit } = profitWith(1)
    expect(profit).toBeGreaterThan(1500)
    expect(economy.state.totalGuests).toBeGreaterThan(50)
    expect([...agents.wants.keys()].filter((w) => w.startsWith('a way to reach'))).toEqual([])
    for (const s of agents.stats.values()) expect(s.inUse).toBeGreaterThanOrEqual(0)
    expect(profitWith(2).profit).toBeLessThan(profit)
  })

  it('frees every seat, room and tee once the guests have gone', () => {
    const e = estate(flatTerrain(), smallResort)
    e.run(3)
    for (const [id, s] of e.agents.stats) {
      const held = e.agents.guests.filter((g) => g.targetId === id || g.roomId === id).length
      expect(s.inUse).toBe(held)
    }
  })

  it('goes round water and cliffs, over piers, and faster on paths', () => {
    const terrain = flatTerrain()
    // A channel right across the map, with one pier over it.
    terrain.sculpt('flatten', { x: 0, z: 40, w: GRID, d: 4 }, -1.5)
    const { agents } = estate(terrain)
    const goal = { x: 30, z: 60, w: 1, d: 1 }
    expect(agents.finder.find({ x: 30, z: 20 }, goal)).toEqual([])
    for (let z = 34; z < 50; z++) if (terrain.tileHeight(50, z) < 0.3) terrain.setPier({ x: 50, z }, true)
    agents.beginFrame()
    const route = agents.finder.find({ x: 30, z: 20 }, goal)!
    expect(route.length).toBeGreaterThan(40)
    for (const t of route) expect(terrain.tileHeight(t.x, t.z) > 0 || terrain.tileSurface(t.x, t.z) === Surface.Pier).toBe(true)

    const time = (surface: Surface) => {
      const t = flatTerrain()
      t.surfaces.fill(surface)
      const { finder } = estate(t).agents
      const p = newPerson(1, 10.5, 10.5, '', '')
      let s = 0
      while (walkTo(p, { x: 40, z: 10, w: 1, d: 1 }, finder, 0.05) !== 'arrived' && s < 200) s += 0.05
      return s
    }
    expect(time(Surface.Grass) / time(Surface.Path)).toBeCloseTo(1.5, 1)
    expect(time(Surface.CartPath)).toBeLessThan(time(Surface.Path))
  })

  it('books courts in pairs and plays rallies', () => {
    const e = estate(flatTerrain(), (w) => {
      put(w, 'clubhouse', 20, 20)
      put(w, 'tennis', 28, 20)
      put(w, 'padel', 28, 26)
    })
    let most = 0
    e.run(3, () => {
      for (const r of e.agents.rallies.values()) most = Math.max(most, r.players.length)
    })
    expect(most).toBeGreaterThanOrEqual(2)
    expect(e.economy.state.past.reduce((sum, d) => sum + d.income.racket, 0)).toBeGreaterThan(200)
  })

  it('gives the player a court to themselves', () => {
    const e = estate(flatTerrain(), (w) => {
      put(w, 'clubhouse', 20, 20)
      put(w, 'tennis', 28, 20)
    })
    e.run(2)
    const court = [...e.course.objects.values()].find((o) => o.type === 'tennis')!
    e.agents.reserve(court.id)
    e.run(1, () => expect(e.agents.guests.some((g) => g.targetId === court.id && g.activity === 'rally')).toBe(false))
    e.agents.closed.delete(court.id)
  })
})

describe('StaffManager', () => {
  it('needs a shed, pays wages at midnight and keeps the course in shape', () => {
    const bare = estate(flatTerrain(), (w) => put(w, 'clubhouse', 20, 20))
    expect(bare.staff.hire('groundskeeper').ok).toBe(false)

    const left = estate(flatTerrain(), smallResort)
    left.run(6)
    const kept = estate(flatTerrain(), smallResort)
    kept.staff.hire('groundskeeper')
    kept.staff.hire('housekeeper')
    kept.run(6)
    const [hole] = kept.course.holes
    expect(kept.economy.conditionOf(hole.id)).toBeGreaterThan(75)
    expect(left.economy.conditionOf(hole.id)).toBeLessThan(50)
    expect(kept.economy.state.past[0].wages).toBe(WAGES.groundskeeper + WAGES.housekeeper)
    expect(kept.staff.hire('pro').ok).toBe(false)
  })
})

describe('EventManager', () => {
  const club = () => {
    const e = estate(flatTerrain(), (w) => {
      put(w, 'clubhouse', 20, 20)
      put(w, 'restaurant', 20, 27)
      put(w, 'tennis', 30, 20)
      put(w, 'tennisclay', 30, 26)
    })
    e.step()
    return e
  }

  it('checks what a tournament needs before taking the fee', () => {
    const e = club()
    expect(e.events.book('golf', 'mixer', '', 1).ok).toBe(false)
    expect(e.economy.state.cash).toBe(START_CASH)
    expect(e.events.book('racket', 'mixer', 'The Karson Cup', 1)).toEqual({ ok: true })
    expect(e.economy.state.cash).toBe(START_CASH - EVENT_TIERS.mixer.fee)
    expect(e.events.book('racket', 'mixer', '', 1).ok).toBe(false)
  })

  it('opens at 8, draws a crowd, surges prices and closes at 6 with a summary', () => {
    const e = club()
    e.events.book('racket', 'mixer', 'The Karson Cup', 1)
    let crowd = 0
    let surge = 1
    const hours: number[] = []
    e.run(1.7, () => {
      if (e.events.live) hours.push(e.economy.hour)
      crowd = Math.max(crowd, e.agents.guests.filter((g) => g.kind === 'spectator').length)
      surge = Math.max(surge, e.economy.surge)
    })
    expect(Math.min(...hours)).toBeCloseTo(8, 0)
    expect(Math.max(...hours)).toBeCloseTo(18, 0)
    expect(crowd).toBeGreaterThan(8)
    expect(surge).toBe(1.5)
    expect(e.economy.surge).toBe(1)
    const { summary } = e.economy.state.events
    expect(summary).toMatchObject({ name: 'The Karson Cup', kind: 'racket' })
    expect(summary!.tickets).toBeGreaterThan(500)
    expect(summary!.concessions).toBeGreaterThan(0)
    expect(summary!.board).toHaveLength(6)
  })

  it('pays the purse and engraves a trophy for a win, and survives a save', () => {
    const e = club()
    e.events.book('racket', 'mixer', 'The Karson Cup', 1)
    while (!e.events.live) e.step()
    const { cash } = e.economy.state
    const event = e.events.finish({ value: 99, label: '7-0' }, false, String, () => 1)!
    expect(event.prize).toBe(EVENT_TIERS.mixer.purse)
    expect(e.economy.state.cash).toBe(cash + event.prize)
    expect(e.events.finish({ value: 99, label: '7-0' }, false, String, () => 1)).toBeNull()
    const saved = parseWorld(serializeWorld(captureWorld(e.world)))
    expect(saved.economy).toEqual(e.economy.state)
    expect(Object.values(saved.economy!.engraved)[0]).toContain('The Karson Cup')
  })
})

describe('MarinaManager', () => {
  /** Land to the north of z = 40, sea of one depth to the south. */
  function harbour(depth: number) {
    const terrain = flatTerrain()
    for (let z = 41; z < VERTS; z++) for (let x = 0; x < VERTS; x++) terrain.heights[z * VERTS + x] = -depth
    terrain.settle()
    const world = worldOf(terrain)
    const lay = (tiles: { x: number; z: number }[]) => {
      const ok = connectedPiers(tiles, terrain, world.course)
      for (const t of ok) terrain.setPier(t, true)
      return ok.length
    }
    return { ...world, lay }
  }
  const column = (x: number, z: number, n: number) => Array.from({ length: n }, (_, i) => ({ x, z: z + i }))

  it('lays piers only where they connect to shore', () => {
    const h = harbour(2)
    expect(h.lay(column(50, 60, 4))).toBe(0)
    expect(h.lay(column(50, 41, 6))).toBe(6)
    expect(h.lay(tDockTiles({ x: 50, z: 48 }, 2))).toBe(8)
  })

  it('checks depth and the Yacht Club before allowing slips', () => {
    const shoal = harbour(0.6)
    shoal.lay(column(50, 41, 8))
    expect(shoal.course.canPlace('slipsmall', { x: 51, z: 45 }).ok).toBe(true)
    expect(shoal.course.canPlace('slipmedium', { x: 52, z: 45 }).ok).toBe(false)
    expect(shoal.course.canPlace('slipsmall', { x: 60, z: 45 }).ok).toBe(false)

    const deep = harbour(2)
    deep.lay(column(50, 41, 14))
    expect(deep.course.canPlace('slipsuper', { x: 52, z: 50 }).ok).toBe(false)
    expect(deep.course.canPlace('yachtclub', { x: 50, z: 20 }).ok).toBe(false)
    expect(deep.course.place('yachtclub', { x: 50, z: 38 }).ok).toBe(true)
    expect(deep.course.place('slipsuper', { x: 52, z: 50 }).ok).toBe(true)
    expect(deep.course.editTerrain(() => deep.terrain.sculpt('raise', deep.terrain.brush({ x: 52, z: 50 }, 3))).ok).toBe(false)
  })

  it('brings boats in through deep water, earns rent and sends them home', () => {
    const h = harbour(2)
    h.lay(column(50, 41, 8))
    h.course.place('slipmedium', { x: 52, z: 46 })
    h.course.place('fueldock', { x: 49, z: 46 })
    const states = new Set<string>()
    for (let i = 0; i < 3000; i++) {
      h.marina.step(0.1)
      for (const b of h.marina.boats) {
        states.add(b.state)
        expect(h.terrain.heightAt(b.x, b.z)).toBeLessThan(-0.75)
      }
    }
    expect([...states].sort()).toEqual(['arriving', 'docked', 'leaving'])
    expect(h.economy.state.boatVisits).toBeGreaterThan(1)
    expect(h.economy.state.today.income.marina).toBeGreaterThan(400)
  })

  it('lands passengers on the pier, whatever the size of the boat', () => {
    const terrain = flatTerrain()
    for (let z = 41; z < VERTS; z++) for (let x = 0; x < VERTS; x++) terrain.heights[z * VERTS + x] = -2
    terrain.settle()
    for (const t of column(50, 41, 14)) terrain.setPier(t, true)
    const e = estate(terrain, (w) => {
      put(w, 'clubhouse', 50, 30)
      put(w, 'yachtclub', 56, 38)
      put(w, 'slipsuper', 52, 50)
      put(w, 'slipmedium', 52, 45)
    })
    for (const slip of [...e.course.objects.values()].filter((o) => o.type.startsWith('slip'))) {
      e.agents.beginFrame()
      e.agents.disembark(slip, 2)
      const g = e.agents.guests.at(-1)!
      expect(e.agents.finder.find({ x: Math.floor(g.x), z: Math.floor(g.z) }, { x: 50, z: 30, w: 3, d: 3 })!.length).toBeGreaterThan(5)
    }
  })

  it('sends no boats to a slip without a channel', () => {
    const h = harbour(2)
    h.lay(column(50, 41, 8))
    h.course.place('slipmedium', { x: 52, z: 46 })
    // A bar right around the bay.
    h.terrain.sculpt('flatten', { x: 0, z: 56, w: GRID, d: 2 }, -0.3)
    for (const x of [35, 65]) h.terrain.sculpt('flatten', { x, z: 42, w: 2, d: 16 }, -0.3)
    for (let i = 0; i < 1500; i++) h.marina.step(0.1)
    expect(h.economy.state.boatVisits).toBe(0)
    expect(h.marina.status([...h.course.objects.values()][0].id)).toBe('cut off')
  })

  it('dredges down to harbour depth', () => {
    const h = harbour(0.5)
    for (let i = 0; i < 12; i++) h.terrain.sculpt('dredge', { x: 50, z: 60, w: 3, d: 3 })
    expect(h.terrain.depthOf(51, 61)).toBeCloseTo(2.4)
  })
})

describe('SailingSimulator', () => {
  const open: Sea = { depthAt: () => 3, blockedAt: () => false }
  const steady = () => {
    const wind = new Wind(() => 0)
    wind.toward = 0
    wind.knots = 12
    return wind
  }
  /** Settled speed at an angle off the wind, with the sail trimmed by the given error. */
  const speedAt = (deg: number, trimError = 0) => {
    const boat = new SailingSimulator('sailboat', { x: 48, z: 48, heading: Math.PI + (deg * Math.PI) / 180 }, open, steady())
    boat.boom = bestBoom(deg) + trimError
    for (let i = 0; i < 600; i++) {
      boat.step(1 / 60, { rudder: 0, trim: 0 })
      boat.x = boat.z = 48
    }
    return boat.speed
  }

  it('is fastest on a beam reach and stalls into the wind', () => {
    expect(speedAt(90)).toBeGreaterThan(speedAt(50))
    expect(speedAt(90)).toBeGreaterThan(speedAt(170))
    expect(speedAt(10)).toBeLessThan(0.1)
  })

  it('rewards good trim', () => {
    expect(speedAt(90, 0)).toBeGreaterThan(speedAt(90, 25) * 1.3)
  })

  it('runs aground in shallows and can get off again', () => {
    const shelf: Sea = { depthAt: (x) => (x > 50 ? 0.4 : 3), blockedAt: () => false }
    const boat = new SailingSimulator('sailboat', { x: 47, z: 48, heading: 0 }, shelf, steady())
    let events = 0
    for (let i = 0; i < 60 * 20; i++) if (boat.step(1 / 60, { rudder: 0, trim: 0 }) === 'aground') events++
    expect(events).toBeGreaterThan(0)
    expect(boat.x).toBeLessThan(50)
    for (let i = 0; i < 60 * 12; i++) {
      boat.boom = bestBoom(boat.windAngle)
      boat.step(1 / 60, { rudder: boat.heading < 1.6 ? 1 : 0, trim: 0 })
    }
    expect(boat.aground).toBe(false)
    expect(boat.speed).toBeGreaterThan(1)
  })

  it('times a regatta through the buoys in order', () => {
    const buoys = [{ x: 30, z: 40 }, { x: 30, z: 52 }, { x: 30, z: 64 }]
    const boat = new SailingSimulator('sailboat', { x: 30, z: 36, heading: Math.PI / 2 }, open, steady(), buoys)
    const events: string[] = []
    for (let i = 0; i < 60 * 60 && !boat.race!.finished; i++) {
      const e = boat.step(1 / 60, { rudder: 0, trim: 0 })
      if (e) events.push(e)
    }
    expect(events).toEqual(['start', 'gate', 'finish'])
    expect(boat.race!.medal).not.toBeNull()
  })
})

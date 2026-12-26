import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import { ferryRoute, layArrivals } from './Arrivals'
import { CourseManager, tilesIn } from './CourseManager'
import { EconomyManager } from './EconomyManager'
import { TERRAIN_KINDS } from './Landforms'
import type { Land, TerrainKind } from './Landforms'
import { MarinaManager } from './MarinaManager'
import { TerrainManager } from './TerrainManager'
import { Traffic } from './Traffic'
import { Transport } from './Transport'
import { captureWorld, parseWorld, serializeWorld } from './WorldState'
import { GRID, Surface } from './types'
import type { ObjectType, Turn } from './types'

function seeded(s = 5) {
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

function settle(land: Land) {
  const terrain = new TerrainManager(land)
  const course = new CourseManager(terrain)
  const economy = new EconomyManager()
  const marina = new MarinaManager(terrain, course, economy, seeded(3))
  course.plantStarterTrees(seeded(land.seed + 1))
  const given = layArrivals(terrain, course, marina)
  economy.state.given = given
  const find = (type: ObjectType) => course.built.find((o) => o.type === type)
  return { terrain, course, economy, marina, given, find }
}

/** Every paved or decked tile that can be reached from one of them without leaving them. */
function network(terrain: TerrainManager, from: number): Set<number> {
  const on = (i: number) => [Surface.Road, Surface.Path, Surface.Pier].includes(terrain.surfaces[i] as 10)
  const seen = new Set([from])
  for (const i of seen) for (const n of [i - 1, i + 1, i - GRID, i + GRID]) if (n >= 0 && n < GRID * GRID && on(n)) seen.add(n)
  return seen
}

const CASES = TERRAIN_KINDS.flatMap((kind) => [7, 23, 511, 90210].map((seed): [TerrainKind, number] => [kind, seed]))

describe('the way to a new resort', () => {
  it.each(CASES)('%s %i comes with an airport and a ferry dock that work, and a main road unless it is an island', (kind, seed) => {
    const { terrain, course, marina, given, find } = settle({ kind, seed })
    const [airport, dock] = [find('airport')!, find('ferryport')!]
    expect(given.ids.toSorted()).toEqual([airport?.id, dock?.id].toSorted())
    expect(ferryRoute(dock, marina)!.length).toBeGreaterThan(20)

    // The middle stays free for the first buildings.
    const middle = terrain.clearing()
    for (const o of [airport, dock]) {
      const c = course.centerOf(o)
      expect(Math.hypot(c.x - middle.x, c.z - middle.z)).toBeGreaterThan(20)
    }
    const roads = [...terrain.surfaces.keys()].filter((i) => terrain.surfaces[i] === Surface.Road)
    const start = kind === 'islands' ? [...terrain.surfaces.keys()].find((i) => terrain.surfaces[i] === Surface.Path)! : roads[0]
    const joined = network(terrain, start)
    const beside = (type: 'airport' | 'ferryport') => {
      const r = course.rectOf(find(type)!)
      return [...joined].some((i) => i % GRID >= r.x - 1 && i % GRID <= r.x + r.w && Math.floor(i / GRID) >= r.z - 1 && Math.floor(i / GRID) <= r.z + r.d)
    }
    expect(beside('airport')).toBe(true)
    expect(beside('ferryport')).toBe(true)
    if (kind === 'islands') {
      expect(roads).toHaveLength(0)
      expect(given.road).toHaveLength(0)
      return
    }
    // From the edge of the map to the middle in one piece, dry and never steep.
    const edge = (i: number) => i % GRID === 0 || i % GRID === GRID - 1 || i < GRID || i >= GRID * (GRID - 1)
    expect([...joined].filter(edge).length).toBeGreaterThanOrEqual(3)
    expect(Math.min(...[...joined].map((i) => Math.hypot((i % GRID) - middle.x, Math.floor(i / GRID) - middle.z)))).toBeLessThan(18)
    for (const i of roads) {
      const c = terrain.corners(i % GRID, Math.floor(i / GRID))
      expect(Math.min(...c)).toBeGreaterThan(0)
      expect(Math.max(...c) - Math.min(...c)).toBeLessThan(0.76)
    }
  }, 20_000)

  it('lays the same land out the same way every time, and keeps it in a save', () => {
    const [a, b] = [settle({ kind: 'lakes', seed: 7 }), settle({ kind: 'lakes', seed: 7 })]
    expect(a.given).toEqual(b.given)
    expect(a.terrain.surfaces).toEqual(b.terrain.surfaces)
    const back = parseWorld(serializeWorld(captureWorld(a)))
    expect(back.economy!.given).toEqual(a.given)
    expect(back.objects.filter((o) => a.given.ids.includes(o.id)).map((o) => o.type).toSorted()).toEqual(['airport', 'ferryport'])
    // Saves from before this have nothing given.
    const old = JSON.parse(serializeWorld(captureWorld(a)))
    delete old.economy.given
    expect(parseWorld(JSON.stringify(old)).economy!.given).toEqual({ ids: [], road: [], tiles: 0, upkeep: 0 })
  }, 20_000)
})

describe('planes and ferries', () => {
  function open(kind: TerrainKind) {
    const s = settle({ kind, seed: 7 })
    const agents = new AgentManager(s.terrain, s.course, s.economy, seeded(9))
    const traffic = new Traffic(s.terrain, s.course, s.economy, agents, seeded(11))
    const transport = new Transport(s.terrain, s.course, s.economy, agents, s.marina, seeded(13))
    const c = s.terrain.clearing()
    const [x, z] = s.given.road.length ? s.given.road.slice(-2).map(Math.floor) : [c.x, c.z]
    let built = false
    for (let r = 2; r < 12 && !built; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) for (const turn of [0, 1, 2, 3] as Turn[]) {
      const at = { x: x + dx, z: z + dz }
      const onRoad = [...tilesIn(s.course.footprint('clubhouse', at, turn))].some((t) => s.terrain.tileSurface(t.x, t.z) === Surface.Road)
      built ||= !onRoad && s.course.place('clubhouse', at, turn).ok
    }
    expect(built).toBe(true)
    const run = (seconds: number, each?: () => void) => {
      for (let t = 0; t < seconds; t += 0.1) {
        agents.beginFrame()
        ;(agents as unknown as { arrivals: number }).arrivals = -1
        agents.step(0.1)
        traffic.step(0.1)
        transport.step(0.1)
        each?.()
      }
    }
    const arrive = (n: number) => {
      for (let i = 0; i < n; i++) (agents as unknown as { arrive(kind: string): void }).arrive('vacationer')
    }
    return { ...s, agents, traffic, transport, run, arrive }
  }

  it('bring guests to islands, who pay a fare and go home the same way', () => {
    const { agents, transport, economy, find, run, arrive } = open('islands')
    const cash = economy.state.cash
    arrive(16)
    expect(agents.enRoute).toBe(16)
    const phases = new Set<string>()
    const ways = new Set<number>()
    run(75, () => {
      for (const c of transport.crafts) phases.add(`${c.type} ${c.phase}`)
      for (const g of agents.guests) ways.add(g.slipId)
    })
    for (const type of ['airport', 'ferryport']) for (const phase of ['in', 'docked', 'out']) expect(phases).toContain(`${type} ${phase}`)
    expect(agents.enRoute).toBe(0)
    expect(transport.brought).toBe(16)
    expect([...ways].toSorted()).toEqual([find('airport')!.id, find('ferryport')!.id].toSorted())
    expect(economy.state.cash).toBeGreaterThan(cash)
    for (const g of agents.guests) Object.assign(g, { activity: 'leave', visible: true })
    run(75)
    expect(agents.guests).toHaveLength(0)
  }, 20_000)

  it('share the arrivals with cars where there is a road', () => {
    const { traffic, transport, agents, run, arrive } = open('beach')
    let cars = 0
    for (let k = 0; k < 8; k++) {
      arrive(2)
      run(6, () => (cars = Math.max(cars, traffic.vehicles.filter((v) => v.kind !== 'shuttle').length)))
    }
    run(50)
    expect(cars).toBeGreaterThan(0)
    expect(transport.brought).toBeGreaterThan(0)
    expect(agents.enRoute).toBe(traffic.vehicles.reduce((n, v) => n + v.party.length, 0) + transport.crafts.reduce((n, c) => n + c.party.length, 0))
  }, 20_000)

  it('stop when the airport and the dock are pulled down, and nobody is left waiting for them', () => {
    const { course, transport, agents, find, run, arrive } = open('islands')
    arrive(8)
    for (const type of ['airport', 'ferryport'] as const) course.clear(course.rectOf(find(type)!))
    run(1)
    expect(transport.crafts).toHaveLength(0)
    expect(agents.enRoute).toBe(0)
    arrive(1)
    expect(agents.guests).toHaveLength(1)
  }, 20_000)

  it('keep out of a harbour that has been closed off', () => {
    const { terrain, transport, find, run, arrive } = open('islands')
    const dock = find('ferryport')!
    for (let z = dock.z - 12; z < dock.z + 20; z++) for (let x = dock.x - 12; x < dock.x + 17; x++) {
      const inside = x >= dock.x - 8 && x < dock.x + 13 && z >= dock.z - 8 && z < dock.z + 16
      if (!inside && terrain.depthOf(x, z) > 0) terrain.setPier({ x, z }, true)
    }
    arrive(12)
    run(30)
    expect(transport.reachable(dock)).toBe(false)
    expect(transport.crafts.find((c) => c.type === 'ferryport')!.phase).toBe('away')
  }, 20_000)
})

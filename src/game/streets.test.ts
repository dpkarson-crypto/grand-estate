import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import { CourseManager } from './CourseManager'
import { EconomyManager } from './EconomyManager'
import { layPaths, proposePaths } from './PathPlanner'
import { rideOn, streetsOf } from './Streets'
import { TerrainManager } from './TerrainManager'
import { Traffic } from './Traffic'
import { GRID, Surface } from './types'
import type { ObjectType, PlacedObject, Turn } from './types'

function seeded(seed = 7) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

/** A road along z 80 and 81 from a gate, with sidewalks on both sides unless told otherwise. */
function setup({ walks = true, lanes = false } = {}) {
  const terrain = new TerrainManager()
  terrain.heights.fill(1)
  terrain.surfaces.fill(Surface.Grass)
  const course = new CourseManager(terrain)
  const economy = new EconomyManager()
  const agents = new AgentManager(terrain, course, economy, seeded())
  const traffic = new Traffic(terrain, course, economy, agents, seeded(11))
  const put = (type: ObjectType, x: number, z: number, turn: Turn = 0): PlacedObject => {
    const r = course.place(type, { x, z }, turn)
    if (!r.ok) throw new Error(`${type}: ${r.reason}`)
    return course.objectAt({ x, z })!
  }
  const strip = (z: number, s: Surface) => {
    for (let x = 30; x < 130; x++) terrain.surfaces[z * GRID + x] = s
  }
  strip(80, Surface.Road)
  strip(81, Surface.Road)
  if (lanes) for (const z of [79, 82]) strip(z, Surface.BikeLane)
  if (walks) for (const z of lanes ? [78, 83] : [79, 82]) strip(z, Surface.Sidewalk)
  terrain.surfaceVersion++
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += 0.1) {
      agents.beginFrame()
      // Only the guests a test sends.
      ;(agents as unknown as { arrivals: number }).arrivals = -1
      agents.step(0.1)
      traffic.step(0.1)
      each?.()
    }
  }
  const arrive = (kind = 'member') => (agents as unknown as { arrive(kind: string): void }).arrive(kind)
  return { terrain, course, economy, agents, traffic, put, run, arrive }
}

describe('sidewalks and crossings', () => {
  it('puts crossings along a road with sidewalks, spaced out, and none without', () => {
    const { terrain } = setup()
    const { crossing, axes } = streetsOf(terrain)
    const at = [...Array(GRID).keys()].filter((x) => crossing[80 * GRID + x])
    expect(at.length).toBeGreaterThan(6)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(4)
    for (const x of at) expect(axes[crossing[80 * GRID + x]]).toBe(1)
    expect(streetsOf(setup({ walks: false }).terrain).axes).toHaveLength(1)
  })

  it('sends people along the sidewalk and over the crossing, not down the road', () => {
    const { terrain, agents } = setup()
    const { crossing } = streetsOf(terrain)
    agents.beginFrame()
    const route = agents.finder.find({ x: 45, z: 79 }, { x: 95, z: 82, w: 1, d: 1 })!
    const onRoad = route.filter((t) => terrain.tileSurface(t.x, t.z) === Surface.Road)
    expect(onRoad.length).toBeGreaterThan(0)
    expect(onRoad.every((t) => crossing[t.z * GRID + t.x])).toBe(true)
  })

  it('stops cars for people crossing, without holding them for ever', () => {
    const { terrain, agents, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 100, 76)
    const { crossing } = streetsOf(terrain)
    const x = [...Array(GRID).keys()].find((k) => k > 50 && crossing[80 * GRID + k])!
    arrive()
    // Someone who never leaves the crossing.
    const g = agents.admitAt('member', x + 0.5, 81.5)!
    Object.assign(g, { activity: 'pause', timer: Infinity })
    let stopped = false
    run(60, () => {
      for (const v of traffic.vehicles) if (v.kind !== 'shuttle' && v.stage === 'drop' && Math.abs(v.x - x) < 3 && v.speed < 0.1) stopped = true
    })
    expect(stopped).toBe(true)
    expect(agents.enRoute).toBe(0)
  })
})

describe('bike lanes', () => {
  it('are worth a bike only for a real stretch, across short gaps', () => {
    const { terrain } = setup({ lanes: true })
    const line = (a: number, b: number, z: number) => Array.from({ length: b - a }, (_, i) => ({ x: a + i, z }))
    expect(rideOn(terrain, line(40, 44, 79))).toBeNull()
    expect(rideOn(terrain, line(40, 60, 79))!.every(Boolean)).toBe(true)
    terrain.surfaces[79 * GRID + 50] = Surface.Road
    terrain.surfaces[79 * GRID + 51] = Surface.Road
    expect(rideOn(terrain, line(40, 60, 79))!.every(Boolean)).toBe(true)
  })

  it('get guests there faster than walking, on a bike', () => {
    const time = (lanes: boolean) => {
      const { agents, run } = setup({ lanes })
      const g = agents.admitAt('vacationer', 40.5, 78.5)!
      const target = { x: 110, z: lanes ? 78 : 79, w: 1, d: 1 }
      Object.assign(g, { activity: 'stroll', waypoints: [target], hunger: 90, energy: 90, fun: 90 })
      let [took, rode] = [0, false]
      run(80, () => {
        if (g.activity === 'stroll') took += 0.1
        rode ||= g.pose === 'bike'
      })
      return { took, rode }
    }
    const [walk, ride] = [time(false), time(true)]
    expect(walk.rode).toBe(false)
    expect(ride.rode).toBe(true)
    expect(ride.took).toBeLessThan(walk.took * 0.7)
  })
})

describe('parking', () => {
  it.each(['parkbays', 'parklot', 'parkgarage'] as const)('%s takes cars, charges them, and lets them go when their guests leave', (type) => {
    const { economy, agents, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 90, 76)
    const lot = put(type, 70, type === 'parkbays' ? 77 : 76)
    expect(traffic.parkedAt(lot.id).bays).toBeGreaterThan(4)
    const cash = economy.state.cash
    arrive()
    arrive()
    run(45)
    expect(traffic.parkedAt(lot.id).cars).toBe(1)
    expect(economy.state.cash).toBeGreaterThan(cash)
    const car = traffic.vehicles.find((v) => v.stage === 'parked')!
    expect(car.owners).toHaveLength(2)
    for (const g of agents.guests) expect(g.lotId).toBe(lot.id)
    for (const g of agents.guests) Object.assign(g, { plans: 0, roomId: -1, activity: 'leave' })
    run(100)
    expect(agents.guests.filter((g) => car.owners.includes(g.id))).toHaveLength(0)
    expect(traffic.vehicles).not.toContain(car)
  })

  it('stands every car inside its own bay', () => {
    const { course, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 90, 76)
    const lot = put('parklot', 70, 76)
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 4; k++) arrive()
      run(8)
    }
    run(40)
    const parked = traffic.vehicles.filter((v) => v.stage === 'parked')
    expect(parked.length).toBeGreaterThan(7)
    const r = course.rectOf(lot)
    for (const v of parked) {
      expect(v.x > r.x && v.x < r.x + r.w && v.z > r.z && v.z < r.z + r.d).toBe(true)
      for (const o of parked) if (o !== v) expect(Math.hypot(o.x - v.x, o.z - v.z)).toBeGreaterThan(0.55)
    }
  })

  it('works whichever way the car park faces', () => {
    for (const [turn, x, z] of [[0, 70, 76], [2, 70, 85]] as [Turn, number, number][]) {
      const { traffic, put, run, arrive } = setup()
      put('gate', 31, 78)
      put('clubhouse', 90, 76)
      const lot = put('parklot', x, z, turn)
      arrive()
      run(45)
      expect(traffic.parkedAt(lot.id).cars, `turn ${turn}`).toBe(1)
    }
  })

  it('has the valet let guests out at the door and park the car', () => {
    const { agents, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 110, 76)
    const lot = put('parklot', 80, 76)
    const stand = put('valetstand', 104, 77)
    arrive()
    let out = 0
    run(45, () => {
      if (!out && agents.guests.length) out = agents.guests[0].x
    })
    expect(out).toBeGreaterThan(100)
    expect(traffic.parkedAt(lot.id).cars).toBe(1)
    expect(agents.statsOf(stand.id).income).toBeGreaterThan(0)
  })

  it('has the valet bring the car back to the door', () => {
    const { agents, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 110, 76)
    const lot = put('parklot', 80, 76)
    const stand = put('valetstand', 104, 77)
    for (let i = 0; i < 3; i++) arrive()
    run(45)
    expect(traffic.parkedAt(lot.id).cars).toBe(1)
    const party = [...agents.guests]
    expect(party).toHaveLength(3)
    // One goes early and does not take the car.
    Object.assign(party[0], { activity: 'leave', visible: true })
    for (let i = 0; i < 400 && agents.guests.includes(party[0]); i++) run(0.1)
    expect(agents.guests).toHaveLength(2)
    expect(traffic.parkedAt(lot.id).cars).toBe(1)
    for (const g of party.slice(1)) Object.assign(g, { activity: 'leave', visible: true })
    const stages = new Set<string>()
    let last = Infinity
    run(60, () => {
      const car = traffic.vehicles.find((v) => v.kind !== 'shuttle')
      if (!car) return
      stages.add(car.stage)
      if (car.stage === 'door') for (const g of agents.guests) last = Math.hypot(g.x - car.x, g.z - car.z)
    })
    expect([...stages]).toEqual(expect.arrayContaining(['fetch', 'door', 'out']))
    expect(last).toBeLessThan(0.8)
    expect(agents.guests).toHaveLength(0)
    expect(traffic.vehicles.filter((v) => v.kind !== 'shuttle')).toHaveLength(0)
    expect(stand.id).toBeGreaterThan(0)
  })

  it('lets guests leave when the valet stand has gone', () => {
    const { course, agents, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 110, 76)
    put('parklot', 80, 76)
    const stand = put('valetstand', 104, 77)
    arrive()
    run(70)
    course.clear(course.rectOf(stand))
    Object.assign(agents.guests[0], { activity: 'leave', visible: true })
    run(60)
    expect(agents.guests).toHaveLength(0)
    expect(traffic.vehicles.filter((v) => v.kind !== 'shuttle')).toHaveLength(0)
  })

  it('costs goodwill when it is dear', () => {
    const mood = (tier: 'low' | 'luxury') => {
      const { economy, agents, put, run, arrive } = setup()
      put('gate', 31, 78)
      put('clubhouse', 90, 76)
      economy.setTier(put('parklot', 70, 76).id, tier)
      arrive()
      for (let i = 0; i < 400 && !agents.guests.length; i++) run(0.1)
      return agents.guests[0].mood
    }
    expect(mood('low')).toBeGreaterThan(mood('luxury') + 5)
  })

  it('needs a road at the entrance, and survives being pulled down', () => {
    const { course, traffic, put, run, arrive } = setup()
    put('gate', 31, 78)
    put('clubhouse', 90, 76)
    const away = put('parklot', 60, 60)
    expect(traffic.parkedAt(away.id).bays).toBe(0)
    const lot = put('parklot', 70, 76)
    arrive()
    run(45)
    expect(traffic.parkedAt(lot.id).cars).toBe(1)
    course.clear(course.rectOf(lot))
    run(1)
    expect(traffic.vehicles.filter((v) => v.stage === 'parked')).toHaveLength(0)
  })
})

describe('whole streets', () => {
  it.each(['street', 'boulevard', Surface.Road] as const)('leave every bay in reach of cars (%s)', (paving) => {
    for (const style of ['scenic', 'direct'] as const) {
      const { terrain, course, traffic, put } = setup({ walks: false })
      put('gate', 31, 78)
      put('clubhouse', 90, 72)
      const lots = [put('parklot', 62, 70), put('parkbays', 50, 90, 2), put('parkgarage', 75, 92, 2), put('parklot', 115, 95, 3)]
      const plan = proposePaths(terrain, course, paving, undefined, undefined, style)
      layPaths(terrain, course, paving, plan.tiles, plan.sides)
      expect(lots.map((o) => traffic.parkedAt(o.id).bays)).toEqual([14, 6, 40, 14])
    }
  })

  it('lay sidewalks and bike lanes along new roads, and along old ones', () => {
    const { terrain, course, economy, put } = setup({ walks: false })
    void economy
    put('clubhouse', 60, 76)
    put('hotel', 100, 95, 0)
    const count = (s: Surface) => terrain.surfaces.reduce((n, t) => n + (t === s ? 1 : 0), 0)
    const street = proposePaths(terrain, course, 'street')
    expect(street.sides.length).toBeGreaterThan(150)
    expect(layPaths(terrain, course, 'street', street.tiles, street.sides)).toBe(street.cost)
    expect(count(Surface.BikeLane)).toBe(0)
    const again = proposePaths(terrain, course, 'street')
    expect([again.tiles.length, again.sides.length, again.cost]).toEqual([0, 0, 0])
    const grand = proposePaths(terrain, course, 'boulevard')
    expect(grand.tiles).toHaveLength(0)
    layPaths(terrain, course, 'boulevard', grand.tiles, grand.sides)
    expect(count(Surface.BikeLane)).toBeGreaterThan(150)
    expect(count(Surface.Sidewalk)).toBeGreaterThan(150)
  })
})

describe('bikes', () => {
  it('keep a gap, waiting and riding, and all get there', () => {
    const { agents, traffic, run } = setup({ lanes: true })
    const crowd = Array.from({ length: 16 }, (_, i) => agents.admitAt('member', i % 2 ? 50.5 : 99.5, i % 2 ? 79.5 : 82.5)!)
    for (const g of crowd) Object.assign(g, { activity: 'leave', slipId: -1, cycles: true })
    // Half go each way, over the road.
    const walk = (agents as unknown as { walk(g: unknown, r: unknown, dt: number): string }).walk.bind(agents)
    const there = new Set<number>()
    ;(agents as unknown as { leave(g: { id: number }, dt: number): void }).leave = (g, dt) => {
      if (!there.has(g.id) && walk(g, { x: g.id % 2 === crowd[0].id % 2 ? 50 : 99, z: g.id % 2 === crowd[0].id % 2 ? 78 : 83, w: 1, d: 1 }, dt) === 'arrived') there.add(g.id)
      if (there.has(g.id)) Object.assign(g, { riding: false, pose: 'stand' })
    }
    let close = 0
    let seen = 0
    let t = 0
    run(70, () => {
      if ((t += 0.1) < 6) return
      const on = crowd.filter((g) => g.riding && g.pose === 'bike')
      for (const [i, a] of on.entries()) for (const b of on.slice(i + 1)) {
        seen++
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.3) close++
      }
    })
    expect(there.size).toBe(16)
    expect(seen).toBeGreaterThan(500)
    expect(close / seen).toBeLessThan(0.002)
    expect(traffic.vehicles).toHaveLength(0)
  })
})

describe('traffic', () => {
  /** A resort with a short street to the clubhouse, a car park and somewhere to stop on the way. */
  function busy() {
    const world = setup({ walks: false })
    const { terrain, economy, put } = world
    put('gate', 31, 78)
    put('restaurant', 50, 77)
    put('clubhouse', 90, 71)
    put('hotel', 112, 76)
    put('parklot', 68, 76)
    for (let z = 74; z < 80; z++) for (const x of [90, 91]) terrain.surfaces[z * GRID + x] = Surface.Road
    terrain.surfaceVersion++
    economy.state.works = {}
    return world
  }

  it('keeps vehicles apart, and never in a queue, when it is busy', () => {
    const { traffic, run, arrive } = busy()
    let [t, near, seen, longest] = [0, 0, 0, 0]
    const still = new Map<number, number>()
    run(150, () => {
      if (Math.round((t += 0.1) * 10) % 15 === 0) arrive()
      const out = traffic.vehicles.filter((v) => v.shown > 0.5 && v.stage !== 'parked')
      for (const [i, a] of out.entries()) {
        still.set(a.id, a.speed < 0.05 && a.timer <= 0 ? (still.get(a.id) ?? 0) + 0.1 : 0)
        longest = Math.max(longest, still.get(a.id)!)
        for (const b of out.slice(i + 1)) {
          seen++
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.45) near++
        }
      }
    })
    expect(traffic.vehicles.filter((v) => v.stage === 'parked').length).toBeGreaterThan(5)
    expect(seen).toBeGreaterThan(5000)
    expect(near / seen).toBeLessThan(0.004)
    expect(longest).toBeLessThan(6)
  })

  it('runs shuttles only while they are switched on', () => {
    const { economy, traffic, run } = busy()
    run(1)
    expect(traffic.shuttles).toBeGreaterThan(0)
    economy.state.shuttles = false
    traffic.sync()
    expect(traffic.shuttles).toBe(0)
    economy.state.shuttles = true
    run(1)
    expect(traffic.shuttles).toBeGreaterThan(0)
  })
})

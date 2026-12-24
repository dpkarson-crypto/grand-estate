import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import { CourseManager } from './CourseManager'
import { EconomyManager } from './EconomyManager'
import { TerrainManager } from './TerrainManager'
import { Traffic } from './Traffic'
import { GRID, Surface, isPaved } from './types'
import type { ObjectType, PlacedObject, Turn } from './types'

function seeded(seed = 7) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

/** A road two tiles wide along z 80 and 81, with buildings beside it. */
function setup({ gate = true, toEdge = false } = {}) {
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
  for (let x = toEdge ? 0 : 30; x < 130; x++) for (const z of [80, 81]) terrain.surfaces[z * GRID + x] = Surface.Road
  terrain.surfaceVersion++
  if (gate) put('gate', 31, 79)
  put('clubhouse', 70, 78)
  put('hotel', 100, 77)
  put('restaurant', 124, 78)
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += 0.1) {
      agents.beginFrame()
      agents.step(0.1)
      traffic.step(0.1)
      each?.()
    }
  }
  return { terrain, course, economy, agents, traffic, run }
}

describe('traffic', () => {
  it('drives guests in from the gate and lets them out by a building', () => {
    const { agents, traffic, run } = setup()
    const arrive = (agents as unknown as { arrive(kind: string): void }).arrive.bind(agents)
    arrive('member')
    arrive('vacationer')
    expect(agents.guests).toHaveLength(0)
    expect(agents.enRoute).toBe(2)
    let seen = false
    run(40, () => (seen ||= traffic.vehicles.some((v) => v.kind !== 'shuttle' && v.speed > 2)))
    expect(seen).toBe(true)
    expect(agents.enRoute).toBe(traffic.vehicles.reduce((n, v) => n + v.party.length, 0))
    expect(agents.guests.length).toBeGreaterThanOrEqual(2)
  })

  it('comes from the edge of the map when the road runs there, and goes back again', () => {
    const { economy, agents, traffic, run } = setup({ toEdge: true })
    economy.state.time = 0.95
    ;(agents as unknown as { arrive(kind: string): void }).arrive('member')
    const car = traffic.vehicles.find((v) => v.kind !== 'shuttle')!
    expect(car.x).toBeLessThan(1)
    run(90)
    expect(traffic.vehicles).not.toContain(car)
  })

  it('does not jam when guests pour in', () => {
    const { agents, traffic, run } = setup()
    const arrive = (agents as unknown as { arrive(kind: string): void }).arrive.bind(agents)
    const since = new Map<number, number>()
    let now = 0
    let oldest = 0
    run(420, () => {
      now += 0.1
      if (Math.round(now * 10) % 40 === 0) arrive('member')
      for (const v of traffic.vehicles) {
        if (v.kind === 'shuttle') continue
        since.set(v.id, since.get(v.id) ?? now)
        oldest = Math.max(oldest, now - since.get(v.id)!)
      }
    })
    expect(since.size).toBeGreaterThan(15)
    expect(oldest).toBeLessThan(120)
  })

  it('leaves guests to walk in without a road or a way in', () => {
    const { agents, traffic } = setup({ gate: false })
    ;(agents as unknown as { arrive(kind: string): void }).arrive('member')
    expect(agents.guests).toHaveLength(1)
    expect(agents.enRoute).toBe(0)
    expect(traffic.vehicles.some((v) => v.kind !== 'shuttle')).toBe(false)
  })

  it('keeps to the road and to the right of it', () => {
    const { terrain, traffic, run } = setup()
    let east = 0
    let west = 0
    let wrong = 0
    run(120, () => {
      for (const v of traffic.vehicles) {
        const s = terrain.tileSurface(Math.floor(v.x), Math.floor(v.z))
        expect(isPaved(s)).toBe(true)
        if (v.speed < 2) continue
        const along = Math.cos(v.heading)
        if (Math.abs(along) < 0.95) continue
        if (along > 0 !== v.z > 81) wrong++
        else if (along > 0) east++
        else west++
      }
    })
    expect(east).toBeGreaterThan(100)
    expect(west).toBeGreaterThan(100)
    expect(wrong).toBeLessThan((east + west) * 0.05)
  })

  it('gives lifts to guests with a long walk, and never loses one', () => {
    const { agents, traffic, run } = setup()
    for (let i = 0; i < 20; i++) agents.admitAt('member', 70 + (i % 5), 82.5)
    run(300, () => {
      const riding = new Set(traffic.vehicles.flatMap((v) => v.riders.map((r) => r.guest)))
      for (const g of agents.guests) expect(!!g.aboard).toBe(riding.has(g))
    })
    expect(traffic.rides).toBeGreaterThan(0)
  })

  it('lets everyone out when the road is dug up', () => {
    const { terrain, agents, traffic, run } = setup()
    for (let i = 0; i < 20; i++) agents.admitAt('member', 70 + (i % 5), 82.5)
    let riding = false
    for (let i = 0; i < 300 && !riding; i++) run(1, () => (riding ||= traffic.vehicles.some((v) => v.riders.length > 0)))
    expect(riding).toBe(true)
    for (let i = 0; i < terrain.surfaces.length; i++) if (terrain.surfaces[i] === Surface.Road) terrain.surfaces[i] = Surface.Grass
    terrain.surfaceVersion++
    run(0.1)
    expect(traffic.vehicles).toHaveLength(0)
    expect(agents.enRoute).toBe(0)
    expect(agents.guests.some((g) => g.aboard)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { CourseManager } from './CourseManager'
import { EconomyManager } from './EconomyManager'
import { CLAYS, ClayThrower, HuntingSimulator } from './HuntingSimulator'
import type { Target } from './HuntingSimulator'
import { PreserveManager } from './PreserveManager'
import { TerrainManager } from './TerrainManager'

function seeded(seed = 9): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

function preserve(trees: number, feeders = 0) {
  const terrain = new TerrainManager()
  terrain.heights.fill(3)
  terrain.sculpt('flatten', { x: 0, z: 0, w: 96, d: 14 }, -0.8)
  const course = new CourseManager(terrain)
  const random = seeded()
  for (let i = 0; i < trees; i++) course.place('pine', { x: 20 + Math.floor(random() * 40), z: 22 + Math.floor(random() * 40) })
  for (let i = 0; i < feeders; i++) for (let x = 25; x < 40 && !course.place('feeder', { x, z: 30 + i * 5 }).ok; x++);
  const economy = new EconomyManager()
  return { terrain, course, economy, p: new PreserveManager(terrain, course, economy, random) }
}

describe('PreserveManager', () => {
  it('rates woods, water and stocked feeders', () => {
    const bare = preserve(0).p.habitat.rating
    const woods = preserve(160).p.habitat.rating
    const fed = preserve(160, 3)
    expect(bare).toBeLessThan(5)
    expect(woods).toBeGreaterThan(35)
    expect(fed.p.habitat.rating).toBeGreaterThan(woods + 10)
    for (const o of fed.course.objects.values()) if (o.type === 'feeder') fed.economy.state.condition[o.id] = 20
    expect(fed.p.habitat.rating).toBeLessThanOrEqual(woods + 1)
  })

  it('fills with animals that stay on their own ground, and grazes them', () => {
    const { p, terrain } = preserve(200, 2)
    const states = new Set<string>()
    for (let i = 0; i < 3000; i++) {
      p.step(0.1, [])
      for (const a of p.animals) {
        states.add(a.state)
        if (a.state === 'fly') continue
        const wet = terrain.tileHeight(Math.floor(a.x), Math.floor(a.z)) < 0.02
        expect(wet).toBe(a.kind === 'duck')
      }
    }
    expect(new Set(p.animals.map((a) => a.kind))).toEqual(new Set(['deer', 'turkey', 'pheasant', 'duck']))
    expect(p.animals.length).toBeLessThan(40)
    expect(states).toContain('graze')
  })

  it('scatters at a shot and at people', () => {
    const { p } = preserve(200)
    const deer = p.spawn('deer', 40, 40)
    p.alarm(38, 40, 10)
    expect(deer.state).toBe('flee')
    for (let i = 0; i < 20; i++) p.step(0.1, [])
    expect(Math.hypot(deer.x - 38, deer.z - 40)).toBeGreaterThan(4)
    const shy = p.spawn('turkey', 40, 45)
    for (let i = 0; i < 10; i++) p.step(0.1, [{ x: 40.5, z: 45, visible: true, pose: 'stand' }])
    expect(shy.state).toBe('flee')
  })
})

describe('HuntingSimulator', () => {
  const eye = { x: 0, y: 1, z: 0 }
  const calm = { toward: 0, knots: 0 }
  const mark = (x: number, z = 0, radius = 0.25, vital = false): Target => ({ id: 1, x, y: 1, z, radius, vital, vx: 0, vy: 0, vz: 0 })
  const steady = (s: HuntingSimulator) => s.step(1 / 60, { yaw: 0, pitch: 0, steady: true })
  const clear = () => false

  it('hits what it points at, tells a clean shot from a body shot, and stops at trees', () => {
    const s = new HuntingSimulator('rifle', 0, calm)
    steady(s)
    expect(s.fire(eye, [mark(12), { ...mark(12, 0, 0.12), vital: true }], clear)!.hits).toMatchObject([{ id: 1, vital: true }])
    expect(s.fire(eye, [mark(12)], clear)).toBeNull()
    const wide = new HuntingSimulator('rifle', 0, calm)
    steady(wide)
    expect(wide.fire(eye, [mark(12, 0.2), { ...mark(12, 0.2, 0.08), vital: true }], clear)!.hits).toMatchObject([{ vital: false }])
    const tree = new HuntingSimulator('rifle', 0, calm)
    steady(tree)
    expect(tree.fire(eye, [mark(12)], () => true)!.hits).toEqual([])
  })

  it('drifts with the wind on long shots only', () => {
    const s = new HuntingSimulator('rifle', 0, { toward: Math.PI / 2, knots: 15 })
    expect(s.drift(5).z).toBeLessThan(0.03)
    expect(s.drift(16).z).toBeGreaterThan(0.1)
    steady(s)
    expect(s.fire(eye, [mark(18, 0, 0.12)], clear)!.hits).toEqual([])
  })

  it('kicks and settles, and steadies until the breath runs out', () => {
    const s = new HuntingSimulator('rifle', 0, calm)
    s.fire(eye, [], clear)
    const up = s.aim.pitch
    for (let i = 0; i < 90; i++) s.step(1 / 60, { yaw: 0, pitch: 0, steady: false })
    expect(up).toBeGreaterThan(0.05)
    expect(Math.abs(s.aim.pitch)).toBeLessThan(0.01)
    for (let i = 0; i < 60 * 5; i++) s.step(1 / 60, { yaw: 0, pitch: 0, steady: true })
    expect(s.steady).toBe(false)
  })

  it('throws ten clays that can be broken with a little lead', () => {
    const shoot = (lead: number) => {
      const s = new HuntingSimulator('shotgun', 0, calm)
      const t = new ClayThrower({ x: 1, y: 0.5, z: 0.5 }, 0, seeded(4))
      let age = 0
      for (let i = 0; i < 60 * 120 && !t.finished; i++) {
        s.step(1 / 60, { yaw: 0, pitch: 0, steady: true })
        if (t.step(1 / 60, () => 0) === 'thrown') age = 0
        age += 1 / 60
        const c = t.clay
        if (!c || age < 0.9 || s.reload > 0) continue
        const far = Math.hypot(c.x, c.y - 1, c.z) / 55
        const [x, y, z] = [c.x + c.vx * far * lead, c.y + c.vy * far * lead - 1, c.z + c.vz * far * lead]
        s.kick = 0
        s.yaw = Math.atan2(z, x)
        s.pitch = Math.atan2(y, Math.hypot(x, z))
        if (s.fire(eye, [{ ...c, radius: 0.1, vital: false }], clear)!.hits.length) t.break()
      }
      expect(t.card).toHaveLength(CLAYS)
      return t.broken
    }
    expect(shoot(1)).toBe(CLAYS)
    expect(shoot(-4)).toBeLessThan(5)
  })
})

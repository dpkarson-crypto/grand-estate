import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import type { Guest } from './AgentManager'
import { CATALOG, CATALOG_TYPES, DEPTS, PARTS, catalogEntry } from './catalog'
import { CourseManager } from './CourseManager'
import { EconomyManager, demolitionRefund, upkeepPerDay } from './EconomyManager'
import { CROWD, DAY_SECONDS, TEAM } from './GameBalanceConfig'
import { MarinaManager } from './MarinaManager'
import { Operations, hoursToBuild, starsFor } from './Operations'
import { COMPLETE, boostOf, effectText } from './Services'
import { StaffManager } from './StaffManager'
import { TerrainManager } from './TerrainManager'
import { captureWorld, parseWorld, restoreWorld, sameWorld, serializeWorld } from './WorldState'
import { bigPartsFirst } from './instances'
import { levelStars, paidFor, placeOf, standingAt, termsAt, topLevel, upgradeCost } from './levels'
import { GRID, OBJECT_DEFS, Surface, VERTS } from './types'
import type { ObjectType, PlacedObject, Tile } from './types'

function setup(height = 1) {
  const terrain = new TerrainManager()
  terrain.heights.fill(height)
  terrain.surfaces.fill(0)
  const course = new CourseManager(terrain)
  const economy = new EconomyManager()
  const marina = new MarinaManager(terrain, course, economy)
  const agents = new AgentManager(terrain, course, economy)
  const operations = new Operations(course, economy, agents, marina, () => 0.99)
  const put = (type: ObjectType, at: Tile): PlacedObject => {
    const r = course.place(type, at)
    if (!r.ok) throw new Error(`${type}: ${r.reason}`)
    return course.objectAt(at)!
  }
  return { terrain, course, economy, marina, agents, operations, put }
}

describe('catalogue', () => {
  it('adds well over a hundred building types, with every side in every department', () => {
    expect(CATALOG_TYPES.length).toBeGreaterThanOrEqual(150)
    for (const dept of DEPTS) for (const part of PARTS) {
      const own = CATALOG_TYPES.filter((t) => CATALOG[t].dept === dept && CATALOG[t].part === part)
      expect(own.length, `${dept} ${part}`).toBeGreaterThan(0)
    }
    expect(new Set(Object.values(OBJECT_DEFS).map((d) => d.name)).size).toBe(Object.keys(OBJECT_DEFS).length)
  })
  it('gives golf, racket, farm, marina and beach at least the depth of hunting on every side', () => {
    const count = (dept: string, part: string) => CATALOG_TYPES.filter((t) => CATALOG[t].dept === dept && CATALOG[t].part === part).length
    for (const dept of ['golf', 'racket', 'farm', 'marina', 'beach']) for (const part of PARTS) expect(count(dept, part), `${dept} ${part}`).toBeGreaterThanOrEqual(count('hunting', part))
  })
  it('gives every building a job: it takes guests, makes goods or helps the estate', () => {
    for (const t of CATALOG_TYPES) {
      const e = catalogEntry(t)!
      expect(e.def.building !== undefined || e.effects.length > 0 || e.makes !== undefined, t).toBe(true)
      for (const effect of e.effects) expect(effectText(effect), t).toMatch(/\d/)
    }
  })
  it('lets one department reach its top level in each of its flagships', () => {
    for (const dept of DEPTS) expect(CATALOG_TYPES.some((t) => CATALOG[t].dept === dept && topLevel(t) === 5), dept).toBe(true)
  })
  it('stands everything on the right ground', () => {
    const kindOf = (t: ObjectType) => (OBJECT_DEFS[t].marina ? 'pier' : (OBJECT_DEFS[t].ground ?? 'any'))
    for (const kind of new Set(CATALOG_TYPES.map(kindOf))) {
      const { terrain, course, put } = setup(kind === 'sand' || kind === 'shore' ? 0.3 : 1)
      if (kind === 'sand') terrain.surfaces.fill(Surface.Beach)
      if (['shore', 'waterfront', 'pier'].includes(kind)) for (let z = 84; z < 120; z++) for (let x = 40; x < 120; x++) terrain.heights[z * VERTS + x] = -1.5
      if (kind === 'woods') for (const [x, z] of [[77, 77], [77, 83], [83, 77], [83, 83], [80, 77]]) put('pine', { x, z })
      if (kind === 'pier') for (let z = 83; z < 92; z++) terrain.setPier({ x: 77, z }, true)
      for (const t of CATALOG_TYPES.filter((c) => kindOf(c) === kind)) {
        const [w, d] = OBJECT_DEFS[t].size
        // Its back against the pier, or its front just short of the water.
        const at = kind === 'pier' ? { x: 78 + (w >> 1), z: 88 } : { x: 80, z: kind === 'shore' || kind === 'waterfront' ? 83 - Math.ceil(d / 2) : 80 }
        expect(course.canPlace(t, at), t).toEqual({ ok: true })
      }
    }
  })
})

describe('building up', () => {
  it('costs more, trades better and stands higher at every level', () => {
    for (const t of Object.keys(OBJECT_DEFS) as ObjectType[]) for (let l = 2; l <= topLevel(t); l++) {
      expect(upgradeCost(t, l)).toBeGreaterThan(l === 2 ? 0 : upgradeCost(t, l - 1))
      expect(levelStars(l)).toBeGreaterThanOrEqual(levelStars(l - 1))
      expect(standingAt(t, l)).toBeGreaterThan(standingAt(t, l - 1))
      if (OBJECT_DEFS[t].building) expect(termsAt(t, l)!.price).toBeGreaterThan(termsAt(t, l - 1)!.price)
    }
  })
  it('stays open at its old level until the builders finish', () => {
    const { course, economy, operations, put } = setup()
    const o = put('huntcabin', { x: 80, z: 80 })
    expect(operations.canUpgrade(o).ok).toBe(true)
    operations.startUpgrade(o)
    const now = () => course.objects.get(o.id)!
    expect(now().level).toBe(2)
    expect(course.levelOf(now())).toBe(1)
    expect(operations.open).toContain('huntcabin')
    expect(operations.canUpgrade(now()).ok).toBe(false)
    economy.state.time += (hoursToBuild('huntcabin') + 1) / 24
    operations.step(0.1)
    expect(course.levelOf(now())).toBe(2)
    expect(course.termsOf(now())!.price).toBe(termsAt('huntcabin', 2)!.price)
    // The third level needs a better club.
    expect(operations.canUpgrade(now()).ok).toBe(false)
    economy.state.bestStars = 5
    expect(operations.canUpgrade(now()).ok).toBe(true)
    course.setLevel(o.id, 3)
    expect(operations.canUpgrade(now()).ok).toBe(false)
  })
  it('counts the level in upkeep, prestige and what demolition pays back', () => {
    const { terrain, course, economy, operations, put } = setup()
    const o = put('sportingestate', { x: 80, z: 80 })
    void operations.open
    const before = { up: upkeepPerDay([o], terrain.surfaces).buildings, standing: economy.standing }
    course.setLevel(o.id, 5)
    void operations.open
    const best = course.objects.get(o.id)!
    expect(upkeepPerDay([best], terrain.surfaces).buildings).toBeGreaterThan(before.up * 3)
    expect(economy.standing).toBeGreaterThan(before.standing * 5)
    expect(demolitionRefund(best)).toBe(paidFor('sportingestate', 5) / 2)
  })
  it('keeps levels and work under way in saves, and reads saves from before levels', () => {
    const a = setup()
    const o = a.put('palacehotel', { x: 80, z: 80 })
    a.put('gunsmith', { x: 60, z: 60 })
    a.course.setLevel(o.id, 3)
    a.operations.startUpgrade(a.course.objects.get(o.id)!)
    const world = { terrain: a.terrain, course: a.course, economy: a.economy, marina: a.marina }
    const text = serializeWorld(captureWorld(world))
    const back = parseWorld(text)
    expect(back.objects.find((x) => x.type === 'palacehotel')!.level).toBe(4)
    expect(back.objects.find((x) => x.type === 'gunsmith')).not.toHaveProperty('level')
    expect(back.economy!.works[o.id].from).toBe(3)
    expect(() => parseWorld(text.replace('palacehotel/0/4', 'palacehotel/0/9'))).toThrow()
    expect(() => parseWorld(text.replace('gunsmith/0', 'gunsmith/0/2'))).not.toThrow()
  })
  it('can be undone', () => {
    const { terrain, course, economy, marina, operations, put } = setup()
    const o = put('steakhouse', { x: 80, z: 80 })
    const world = { terrain, course, economy, marina }
    const before = captureWorld(world)
    operations.startUpgrade(o)
    expect(sameWorld(before, captureWorld(world))).toBe(false)
    restoreWorld(before, world)
    operations.syncLevels()
    const now = course.objects.get(o.id)!
    expect(course.levelOf(now)).toBe(1)
    expect(operations.workOn(now)).toBeUndefined()
    expect(operations.canUpgrade(now).ok).toBe(true)
    economy.state.time += 3
    operations.step(0.1)
    expect(course.levelOf(course.objects.get(o.id)!)).toBe(1)
  })
})

describe('services', () => {
  it('help more at higher levels, and a second one helps half as much', () => {
    const one = boostOf([{ type: 'gunsmith', level: 1 }]).fee.hunting
    expect(one).toBeCloseTo(0.1)
    expect(boostOf([{ type: 'gunsmith', level: 3 }]).fee.hunting).toBeCloseTo(0.2)
    expect(boostOf([{ type: 'gunsmith', level: 1 }, { type: 'gunsmith', level: 1 }]).fee.hunting).toBeCloseTo(0.15)
  })
  it('pay a bonus when a department has all five sides', () => {
    const four = [{ type: 'sportingestate', level: 1 }, { type: 'skeet', level: 1 }, { type: 'campgrill', level: 1 }, { type: 'outfitter', level: 1 }] as const
    const without = boostOf(four)
    const complete = boostOf([...four, { type: 'kennels', level: 1 }])
    expect(without.parts.hunting).toHaveLength(4)
    expect(complete.draw.hunting - without.draw.hunting).toBeCloseTo(COMPLETE.draw)
    expect(complete.fee.hunting).toBeCloseTo(COMPLETE.fee)
  })
  it('change prices, wages, wear and storage', () => {
    const { agents, economy, operations, put } = setup()
    const court = put('tennis', { x: 80, z: 80 })
    void operations.open
    const before = agents.feeOf(court)
    economy.state.staff.groundskeeper = 4
    const wages = economy.wagesPerDay
    put('racketacademy', { x: 90, z: 80 })
    put('courtcrew', { x: 95, z: 80 })
    put('staffhouse', { x: 90, z: 90 })
    put('coldstore', { x: 80, z: 90 })
    void operations.open
    expect(agents.feeOf(court)).toBeGreaterThan(before)
    expect(agents.careFor('tennis')).toBeCloseTo(0.25)
    expect(economy.wagesPerDay).toBeLessThan(wages)
    expect(economy.boost.store).toBe(300)
  })
  it('bring hunters only when there is somewhere for them to stay', () => {
    const { agents, operations, put } = setup()
    put('clubhouse', { x: 60, z: 60 })
    put('skeet', { x: 80, z: 80 })
    void operations.open
    expect(agents.demand.outdoorsman).toBe(0)
    put('bunkhouse', { x: 90, z: 80 })
    void operations.open
    expect(agents.demand.outdoorsman).toBeGreaterThan(0)
  })
})

describe('guests', () => {
  it('use the new places and pay for them', () => {
    const { agents, course, economy, operations, put } = setup()
    const types: ObjectType[] = ['palacehotel', 'casino', 'steakhouse', 'minigolf', 'pickleball', 'fitness', 'giftshop', 'bunkhouse', 'skeet', 'archery', 'thermalbaths', 'patisserie', 'racketstore', 'clubhouse']
    types.forEach((t, i) => put(t, { x: 45 + (i % 5) * 12, z: 60 + Math.floor(i / 5) * 12 }))
    economy.state.works = {}
    for (let i = 0; i < 10 * DAY_SECONDS * 3; i++) {
      agents.beginFrame()
      agents.step(0.1)
      operations.step(0.1)
      if (economy.advance(0.1, { upkeep: 0, wages: 0, perks: 0 })) {
        agents.endDay()
        operations.endDay()
      }
    }
    const used = [...course.objects.values()].filter((o) => (agents.stats.get(o.id)?.visits ?? 0) + (agents.stats.get(o.id)?.lastVisits ?? 0) > 0)
    expect(used.length).toBeGreaterThanOrEqual(types.length - 2)
  })
  it('go somewhere else when a place is full, and tell the player what to build', () => {
    const { agents, course, economy, operations, put } = setup()
    put('clubhouse', { x: 60, z: 60 })
    put('hotel', { x: 75, z: 60 })
    put('spa', { x: 60, z: 75 })
    put('tennis', { x: 75, z: 75 })
    economy.state.works = {}
    economy.state.rating = 90
    const news: string[] = []
    operations.onNews = (n) => news.push(n.text)
    const longest = new Map<number, number>()
    let line = 0
    for (let i = 0; i < 10 * DAY_SECONDS * 2; i++) {
      if (i % 20 === 0) agents['arrive']('vacationer')
      agents.beginFrame()
      agents.step(0.1)
      operations.step(0.1)
      for (const g of agents.guests) {
        longest.set(g.id, g.activity === 'wait' ? (longest.get(g.id) ?? 0) + 0.1 : 0)
        line = Math.max(line, longest.get(g.id)!)
      }
      for (const o of course.objects.values()) expect(agents.stats.get(o.id)?.inUse ?? 0).toBeLessThanOrEqual(course.termsOf(o)?.capacity ?? Infinity)
      if (economy.advance(0.1, { upkeep: 0, wages: 0, perks: 0 })) agents.endDay()
    }
    expect(line).toBeLessThan(16)
    const needs = agents.needs()
    const rooms = needs.find((n) => n.key === 'stay')!
    expect(rooms).toMatchObject({ title: 'More rooms', part: 'stay', dept: 'resort' })
    const spa = needs.find((n) => n.key === 'play/resort')!
    expect(spa.detail).toMatch(/found the Day Spa full/)
    expect(news.filter((n) => n.startsWith('Guests need')).length).toBeGreaterThan(1)
    expect(new Set(news).size).toBe(news.length)
    // More on the way takes it off the list at once.
    put('cottage', { x: 90, z: 60 })
    expect(agents.needs().some((n) => n.key === 'stay')).toBe(false)
    expect(agents.needs().some((n) => n.key === 'play/resort')).toBe(true)
  })
  it('keep the building list in step with stars', () => {
    for (const t of CATALOG_TYPES) expect(starsFor(t)).toBeLessThanOrEqual(2.7)
    expect(placeOf('forestpatrol')).toEqual({ dept: 'hunting', part: 'service' })
  })

  it('takes more guests and staff as the resort grows, up to a limit', () => {
    const { terrain, course, economy, marina, agents } = setup()
    const staff = new StaffManager(course, economy, agents, marina)
    expect([agents.limit, staff.limit]).toEqual([CROWD.least, TEAM.base])
    // Four hundred hotels stand in for a vast resort.
    let built = 0
    for (let z = 5; z < GRID - 5 && built < 400; z += 6) for (let x = 5; x < GRID - 5 && built < 400; x += 7) if (course.place('hotel', { x, z }).ok) built++
    expect(terrain.inBounds(5, 5)).toBe(true)
    expect([agents.limit, staff.limit]).toEqual([CROWD.most, Math.min(TEAM.most, TEAM.base + 25)])
    // Building sites do not count until they open.
    for (const o of course.built.slice(20)) economy.state.works[o.id] = { start: 0, done: 9 }
    const some = agents.limit
    expect(some).toBeLessThan(CROWD.most)
    economy.state.works = {}
    expect(agents.limit).toBe(CROWD.most)
    course.place('shed', { x: GRID - 4, z: GRID - 4 })
    for (let k = 0; k < 20; k++) staff.hire('groundskeeper', 5)
    expect(staff.count('groundskeeper')).toBe(staff.limit)
    // A large team survives saving.
    expect(parseWorld(serializeWorld(captureWorld({ terrain, course, marina, economy }))).economy!.staff.groundskeeper).toBe(staff.limit)
  })

  it('keeps the last places of a busy resort for people who will use its empty beds', () => {
    const { course, economy, agents } = setup()
    course.place('clubhouse', { x: 100, z: 100 })
    for (let k = 0; k < 4; k++) course.place('hotel', { x: 120 + k * 7, z: 100 })
    economy.state.works = {}
    const { total } = agents.rooms
    expect(total).toBe(96)
    const day = (n: number) => { for (let k = 0; k < n; k++) agents.guests.push({ roomId: -1 } as Guest) }
    day(agents.limit - total - 1)
    expect(agents.dayFull).toBe(false)
    day(40)
    expect(agents.dayFull).toBe(true)
    // With every bed taken there is nothing to keep places for.
    for (const o of course.built) if (o.type === 'hotel') agents.statsOf(o.id).inUse = 24
    expect(agents.dayFull).toBe(false)
  })

  it('charges more to run a grander place, in line with what it can take', () => {
    for (let l = 2; l <= 5; l++) {
      const [now, grand] = [termsAt('hotel', 1)!, termsAt('hotel', l)!]
      const share = (grand.upkeep / now.upkeep) / ((grand.price * grand.capacity) / (now.price * now.capacity))
      expect(share).toBeGreaterThan(0.8)
      expect(share).toBeLessThan(1)
    }
  })

  it('moves small parts of a model to the end without losing any', () => {
    const g = mergeGeometries([new THREE.BoxGeometry(0.05, 0.05, 0.05).toNonIndexed(), new THREE.BoxGeometry(2, 2, 2).toNonIndexed(), new THREE.IcosahedronGeometry(0.05, 1)])
    const before = g.getAttribute('position').count
    expect(bigPartsFirst(g, 0.3)).toBe(36)
    expect(g.getIndex()!.count).toBe(before)
    expect(new Set(g.getIndex()!.array).size).toBe(before)
  })
})

import { describe, expect, it } from 'vitest'
import { AgentManager } from './AgentManager'
import { CourseManager } from './CourseManager'
import { DELIVERY_HOUR, GOODS, PARTIES, STARTING_STOCK, STORAGE, STOREHOUSE_ROOM } from './GameBalanceConfig'
import { EconomyManager } from './EconomyManager'
import { MarinaManager } from './MarinaManager'
import { Operations, hoursToBuild, rankOf, starsFor } from './Operations'
import { GOOD_LIST, closeDay, deliver, marketPrice, newSupplies, produce, serve, storageOf, troubleOf } from './Supplies'
import { TerrainManager } from './TerrainManager'
import { captureWorld, parseWorld, serializeWorld } from './WorldState'
import { forecast, indoors, outdoors, turnout, weatherAt } from './Weather'

describe('weather', () => {
  it('is the same every time it is asked, and fine for opening', () => {
    for (let t = 0; t < 40; t += 0.37) expect(weatherAt(t)).toEqual(weatherAt(t))
    for (let t = 0; t < 1.4; t += 0.05) expect(['clear', 'fair']).toContain(weatherAt(t).sky)
  })
  it('brings every kind of sky in a year, without sudden jumps', () => {
    const seen = new Set<string>()
    let last = weatherAt(0)
    for (let t = 0; t < 40; t += 0.005) {
      const now = weatherAt(t)
      seen.add(now.sky)
      expect(Math.abs(now.cloud - last.cloud)).toBeLessThan(0.2)
      last = now
    }
    expect(seen.size).toBe(6)
    expect(seen).toContain(forecast(12))
  })
  it('keeps people away from the open air and sends them inside', () => {
    const storm = { sky: 'storm' as const, cloud: 1, rain: 1, wind: 1, mist: 0, storm: 1 }
    const clear = { sky: 'clear' as const, cloud: 0, rain: 0, wind: 0.2, mist: 0, storm: 0 }
    expect(outdoors(storm)).toBeLessThan(outdoors(clear))
    expect(indoors(storm)).toBeGreaterThan(indoors(clear))
    expect(turnout(storm)).toBeLessThan(turnout(clear))
  })
})

describe('supplies', () => {
  it('orders up to the cover asked for, within room and cash', () => {
    const s = newSupplies()
    s.lines.food.stock = 0
    s.lines.food.pace = 100
    s.lines.food.cover = 1
    const { cost } = deliver(s, ['restaurant'], 3, 1e6)
    expect(s.lines.food.stock).toBeCloseTo(115, 0)
    expect(cost).toBeGreaterThanOrEqual(115 * marketPrice('food', 3))
    s.lines.food.cover = 3
    deliver(s, ['restaurant'], 4, 1e6)
    expect(s.lines.food.stock).toBeLessThanOrEqual(STORAGE)
    const poor = newSupplies()
    poor.lines.food.pace = 100
    expect(deliver(poor, ['restaurant'], 3, 50).cost).toBeLessThanOrEqual(50)
  })
  it('charges more for a rushed order', () => {
    const a = deliver(newSupplies(), ['restaurant', 'hotel'], 2, 1e6)
    const b = deliver(newSupplies(), ['restaurant', 'hotel'], 2, 1e6, {}, 1.25)
    expect(b.cost).toBeCloseTo(a.cost * 1.25)
  })
  it('turns people away when something has run out, and only looks when asked to look', () => {
    const s = newSupplies()
    expect(serve(s, 'restaurant', false).missing).toBeNull()
    expect(s.lines.food.stock).toBe(STARTING_STOCK.food)
    serve(s, 'restaurant')
    expect(s.lines.food.stock).toBeLessThan(STARTING_STOCK.food)
    s.lines.wine.stock = 0
    expect(serve(s, 'restaurant').missing).toBe('wine')
    expect(s.lines.wine.short).toBe(1)
  })
  it('makes wine only while there are grapes, and says why not', () => {
    const s = newSupplies()
    const winery = { type: 'winery' as const, health: 1 }
    const wine = s.lines.wine.stock
    produce(s, [winery], ['winery'], 1, 0.5, 0)
    expect(s.lines.wine.stock).toBeCloseTo(wine)
    expect(troubleOf(s, winery, ['winery'], 1)).toMatch(/grapes/)
    s.lines.grapes.stock = 100
    produce(s, [winery], ['winery'], 1, 0.5, 0)
    expect(s.lines.wine.stock).toBeGreaterThan(wine + 10)
    expect(s.lines.grapes.stock).toBeLessThan(100)
    expect(s.lines.wine.quality).toBeGreaterThan(1)
  })
  it('loses less food overnight with a Storehouse, which also holds more', () => {
    const lost = (types: ('storehouse' | 'restaurant')[]) => {
      const s = newSupplies()
      s.lines.food.stock = 100
      closeDay(s, types, 1)
      return 100 - s.lines.food.stock
    }
    expect(lost(['restaurant'])).toBeGreaterThan(lost(['storehouse']) * 2)
    expect(storageOf(['storehouse'])).toBe(STORAGE + STOREHOUSE_ROOM)
  })
  it('keeps market prices near the usual price', () => {
    for (const good of GOOD_LIST) for (let d = 0; d < 80; d++) {
      const swing = marketPrice(good, d) / GOODS[good].price
      expect(swing).toBeGreaterThan(0.4)
      expect(swing).toBeLessThan(2.2)
    }
  })
})

function setup() {
  const terrain = new TerrainManager()
  terrain.heights.fill(1)
  terrain.surfaces.fill(0)
  const course = new CourseManager(terrain)
  const economy = new EconomyManager()
  const marina = new MarinaManager(terrain, course, economy)
  const agents = new AgentManager(terrain, course, economy)
  const operations = new Operations(course, economy, agents, marina, () => 0.99)
  const place = (type: Parameters<CourseManager['place']>[0], x: number, z: number) => {
    const r = course.place(type, { x, z }, 0)
    if (!r.ok) throw new Error(r.reason)
    return [...course.objects.values()].at(-1)!
  }
  return { terrain, marina, course, economy, agents, operations, place }
}

describe('building sites', () => {
  it('stay closed until they are finished, then open with supplies', () => {
    const { economy, operations, place } = setup()
    const o = place('restaurant', 20, 20)
    operations.startWork(o)
    const opened: number[] = []
    operations.onOpen = (b) => opened.push(b.id)
    operations.step(0.1)
    expect(operations.open).not.toContain('restaurant')
    expect(operations.rushCost(o)).toBeGreaterThan(0)
    const food = economy.state.supplies.lines.food.stock
    economy.state.time += hoursToBuild('restaurant') / 24 + 0.001
    economy.state.supplies.delivered = 99
    operations.step(0)
    expect(operations.open).toContain('restaurant')
    expect(opened).toEqual([o.id])
    expect(economy.state.supplies.lines.food.stock).toBeGreaterThan(food)
    expect(operations.rushCost(o)).toBe(0)
  })
  it('can be finished at once', () => {
    const { operations, place } = setup()
    const o = place('hotel', 20, 20)
    operations.startWork(o)
    operations.finishNow(o)
    expect(operations.open).toContain('hotel')
  })
  it('take longer for bigger places, and none for small things', () => {
    expect(hoursToBuild('hotel')).toBeGreaterThan(hoursToBuild('cottage'))
    expect(hoursToBuild('tee')).toBe(0)
    expect(starsFor('villa')).toBeGreaterThan(starsFor('hotel'))
    expect(starsFor('restaurant')).toBe(0)
    expect(rankOf(5)).toBe(3)
  })
})

describe('deliveries and parties', () => {
  it('takes one delivery a day after the truck comes', () => {
    const { economy, operations, place } = setup()
    place('restaurant', 20, 20)
    economy.state.time = 1 + (DELIVERY_HOUR - 1) / 24
    operations.step(0.1)
    expect(economy.state.today.supplies).toBe(0)
    economy.state.time = 1 + (DELIVERY_HOUR + 0.1) / 24
    economy.state.supplies.lines.food.stock = 0
    operations.step(0.1)
    const spent = economy.state.today.supplies
    expect(spent).toBeGreaterThan(0)
    economy.state.supplies.lines.food.stock = 0
    operations.step(0.1)
    expect(economy.state.today.supplies).toBe(spent)
    expect(operations.express()).toBeGreaterThan(0)
  })
  const party = (stocked: boolean) => {
    const { economy, operations, place } = setup()
    for (const [i, type] of PARTIES.dinner.needs.entries()) place(type, 10 + i * 8, 20)
    economy.state.time = 5.8
    economy.state.supplies.delivered = 5
    economy.state.party = { id: 1, kind: 'dinner', day: 5, fee: 2000, accepted: false }
    operations.answerParty(true)
    for (const [good, n] of Object.entries(PARTIES.dinner.goods)) economy.state.supplies.lines[good as 'food'].stock = stocked ? n + 1 : 0
    operations.step(0)
    return economy
  }
  it('pays for a party that has what it needs', () => {
    const economy = party(true)
    expect(economy.state.today.trade).toBeGreaterThan(1500)
    expect(economy.state.party).toBeNull()
    expect(economy.state.records.parties).toBe(1)
  })
  it('costs money to let one down', () => {
    const economy = party(false)
    expect(economy.state.today.trade).toBeLessThan(0)
    expect(economy.state.news[0].tone).toBe('bad')
  })
})


describe('saves', () => {
  it('keep supplies, building sites, news and parties', () => {
    const w = setup()
    w.operations.startWork(w.place('hotel', 20, 20))
    const { state } = w.economy
    Object.assign(state.supplies.lines.food, { stock: 77, cover: 3, grade: 2 })
    state.party = { id: 4, kind: 'wedding', day: 9, fee: 8000, accepted: true }
    w.operations.report('Something happened', 'info')
    const back = parseWorld(serializeWorld(captureWorld(w))).economy!
    expect(back.supplies.lines.food).toMatchObject({ stock: 77, cover: 3, grade: 2 })
    expect(back.works).toEqual(state.works)
    expect(back.party).toEqual(state.party)
    expect(back.news[0].text).toBe('Something happened')
  })
  it('from before supplies start with full defaults, and damaged ones are repaired', () => {
    const save = JSON.parse(serializeWorld(captureWorld(setup())))
    for (const key of ['supplies', 'works', 'news', 'party', 'bestStars']) delete save.economy[key]
    const old = parseWorld(JSON.stringify(save)).economy!
    expect(old.supplies.lines.food.stock).toBe(STARTING_STOCK.food)
    expect(old.works).toEqual({})
    expect(old.party).toBeNull()
    save.economy.supplies = { lines: { food: { stock: 'lots', cover: 40, grade: -2 } } }
    save.economy.works = { 5: { start: 'now' } }
    const bad = parseWorld(JSON.stringify(save)).economy!
    expect(Number.isFinite(bad.supplies.lines.food.stock)).toBe(true)
    expect([0, 1, 2, 3]).toContain(bad.supplies.lines.food.cover)
    expect([0, 1, 2]).toContain(bad.supplies.lines.food.grade)
    // A site without dates simply opens, and never stays shut for good.
    expect(Number.isFinite(bad.works[5].done)).toBe(true)
    expect(bad.works[5].done).toBeLessThanOrEqual(bad.time)
  })
})

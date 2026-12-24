import type { AgentManager } from './AgentManager'
import { catalogEntry } from './catalog'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import { DAY_SECONDS, DELIVERY_HOUR, GOODS, MAKES, PARTIES, PARTY_PENALTY, RANKS, RUSH, EXPRESS, OPENING_VISITS, USES, SHABBY, WORKS } from './GameBalanceConfig'
import type { Good, PartyKind } from './GameBalanceConfig'
import { LEVEL_NAMES, effectAt, levelStars, standingAt, topLevel, upgradeCost } from './levels'
import type { MarinaManager } from './MarinaManager'
import { boostOf } from './Services'
import { closeDay, deliver, produce, serve, stockUp, troubleOf } from './Supplies'
import type { Maker } from './Supplies'
import { OBJECT_DEFS, isSlip } from './types'
import type { ObjectType, PlacedObject, Result } from './types'
import { weatherAt } from './Weather'
import type { Climate, Weather } from './Weather'

/** Building work under way. Times are in days since opening. */
export interface Work {
  start: number
  done: number
  /** Set when a building is going up a level: the level it still has. */
  from?: number
}

export interface News {
  time: number
  text: string
  tone: 'good' | 'bad' | 'info'
}

/** A private party that would like to come, or has been told yes. */
export interface Party {
  id: number
  kind: PartyKind
  /** The day it takes place, counted from 0. */
  day: number
  fee: number
  accepted: boolean
}

const NEWS_KEPT = 40
/** Parties settle up in the evening. */
const PARTY_HOUR = 18
const OFFER_CHANCE = 0.4
const INCIDENT_CHANCE = 0.22
/** Quiet days for a new estate. */
const SETTLING_IN = 2
/** Chance in each hour of a storm that something is damaged. */
const DAMAGE_CHANCE = 0.22

/** Hours on site, or 0 for things that are ready at once. */
export function hoursToBuild(type: ObjectType, cost = OBJECT_DEFS[type].cost): number {
  const { levels, building } = OBJECT_DEFS[type]
  if ((!levels && !building) || isSlip(type) || type === 'tee' || cost < WORKS.cheapest) return 0
  return Math.min(WORKS.longest, Math.round(WORKS.start + cost / WORKS.dollarsPerHour))
}

export const rankOf = (stars: number) => RANKS.findLastIndex((r) => stars >= r.stars)
/** Stars needed before a type can be built, or 0. */
export const starsFor = (type: ObjectType) => catalogEntry(type)?.stars ?? RANKS.find((r) => r.opens.includes(type))?.stars ?? 0

/** The back of the house: weather, supplies, building sites, private parties and the unexpected. */
export class Operations {
  weather: Weather = weatherAt(0)
  /** Chances of each kind of weather on this land. */
  climate: Climate = {}
  onNews: (news: News, loud: boolean) => void = () => {}
  /** A building has just been finished. */
  onOpen: (o: PlacedObject) => void = () => {}
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly random: () => number
  private readonly agents: AgentManager
  private seen = ''
  private types: ObjectType[] = []
  private makers: PlacedObject[] = []

  constructor(course: CourseManager, economy: EconomyManager, agents: AgentManager, marina: MarinaManager, random: () => number = Math.random) {
    this.course = course
    this.economy = economy
    this.random = random
    this.agents = agents
    agents.serve = (type, take) => serve(economy.state.supplies, type, take)
    agents.sky = () => this.weather
    marina.refuel = () => serve(economy.state.supplies, 'fueldock').missing === null
  }

  report(text: string, tone: News['tone'], loud = true): void {
    const { state } = this.economy
    const news = { time: state.time, text, tone }
    state.news.unshift(news)
    if (state.news.length > NEWS_KEPT) state.news.length = NEWS_KEPT
    this.onNews(news, loud)
  }

  /** Everything finished and working, by type. */
  get open(): readonly ObjectType[] {
    this.refresh()
    return this.types
  }

  private refresh(): void {
    const { works } = this.economy.state
    const key = `${this.course.version}/${Object.keys(works).length}`
    if (key === this.seen) return
    this.seen = key
    const ready = [...this.course.objects.values()].filter((o) => !this.economy.unfinished(o.id))
    this.types = ready.map((o) => o.type)
    this.makers = ready.filter((o) => MAKES[o.type])
    this.economy.boost = boostOf(ready.map((o) => ({ type: o.type, level: this.course.levelOf(o) })))
    this.economy.standing = ready.reduce((sum, o) => sum + standingAt(o.type, this.course.levelOf(o)), 0)
  }

  makerOf = (o: PlacedObject): Maker => ({ type: o.type, health: this.economy.conditionOf(o.id) / 100, scale: effectAt(this.course.levelOf(o)) })

  /** Why a maker is not at full output, or null. */
  trouble(o: PlacedObject): string | null {
    return troubleOf(this.economy.state.supplies, this.makerOf(o), this.open, this.economy.today, this.economy.boost.store)
  }

  step(dt: number): void {
    const { state } = this.economy
    this.weather = weatherAt(state.time, this.climate)
    this.refresh()
    const { today, hour } = this.economy
    produce(state.supplies, this.makers.map(this.makerOf), this.types, today, dt / DAY_SECONDS, this.weather.rain, this.economy.boost.store)
    if (hour >= DELIVERY_HOUR && state.supplies.delivered < today) this.receiveTruck()
    this.finishWorks()
    // Storms do their damage by the hour.
    if (this.weather.storm > 0.6 && this.random() < (DAMAGE_CHANCE * (1 - this.economy.boost.calm) * dt * 24) / DAY_SECONDS) this.damage()
    const need = this.agents.missed.due(state.time) ? this.agents.missed.tell(this.agents.needs(), state.time) : null
    if (need) this.report(`Guests need ${need.title[0].toLowerCase()}${need.title.slice(1)}. ${need.detail}`, 'info')
    const { party } = state
    if (party && today >= party.day && hour >= PARTY_HOUR) this.settleParty(party)
    state.bestStars = Math.max(state.bestStars, this.economy.stars)
  }

  /** Call just after midnight. */
  endDay(): void {
    const { state, today } = this.economy
    const sold = closeDay(state.supplies, this.open, today)
    if (sold > 0) this.economy.trade(sold)
    const { party } = state
    // An offer nobody answered goes elsewhere.
    if (party && !party.accepted && today >= party.day) state.party = null
    if (today < SETTLING_IN) return
    if (!state.party && this.random() < OFFER_CHANCE) this.offerParty()
    if (this.random() < INCIDENT_CHANCE * (1 - this.economy.boost.calm / 2)) this.incident()
  }

  // ---- Deliveries ----

  private receiveTruck(): void {
    const { state, today } = this.economy
    if (this.weather.storm > 0.6) {
      state.supplies.delivered = today
      this.report('The storm closed the road. There is no delivery today', 'bad')
      return
    }
    const { cost } = deliver(state.supplies, this.open, today, state.cash, this.partyNeeds(), 1 - this.economy.boost.supply, this.economy.boost.store)
    if (cost) this.economy.spend('supplies', cost)
  }

  /** A special delivery, at a higher price. Returns what it cost. */
  express(): number {
    const { state, today } = this.economy
    const morning = state.supplies.delivered
    const { cost } = deliver(state.supplies, this.open, today, state.cash, this.partyNeeds(true), EXPRESS * (1 - this.economy.boost.supply), this.economy.boost.store)
    state.supplies.delivered = morning
    if (cost) this.economy.spend('supplies', cost)
    return cost
  }

  /** Extra stock for a party in the next day or so. */
  private partyNeeds(early = false): Partial<Record<Good, number>> {
    const { party } = this.economy.state
    return party?.accepted && (early || party.day - this.economy.today <= 1) ? PARTIES[party.kind].goods : {}
  }

  // ---- Building sites ----

  startWork(o: PlacedObject): void {
    const hours = hoursToBuild(o.type) * (1 - this.economy.boost.works)
    if (hours) this.economy.state.works[o.id] = { start: this.economy.state.time, done: this.economy.state.time + hours / 24 }
  }

  /** Work under way on a building. An upgrade that was undone does not count. */
  workOn(o: PlacedObject): Work | undefined {
    const work = this.economy.state.works[o.id]
    return work?.from !== undefined && (o.level ?? 1) <= work.from ? undefined : work
  }

  /** Whether a building can go up a level now. */
  canUpgrade(o: PlacedObject): Result {
    const next = (o.level ?? 1) + 1
    const { name } = OBJECT_DEFS[o.type]
    if (next > topLevel(o.type)) return { ok: false, reason: `The ${name} is as grand as it gets` }
    if (this.workOn(o)) return { ok: false, reason: 'The builders are still at work here' }
    const stars = levelStars(next)
    if (this.economy.state.bestStars < stars) return { ok: false, reason: `${LEVEL_NAMES[next]} level needs ${stars} stars of Club Prestige` }
    return { ok: true }
  }

  /** Send the builders in. The place stays open at its old level until they finish. */
  startUpgrade(o: PlacedObject): void {
    const from = o.level ?? 1
    const { state } = this.economy
    const hours = hoursToBuild(o.type, upgradeCost(o.type, from + 1)) * (1 - this.economy.boost.works)
    this.course.setLevel(o.id, from + 1)
    if (hours) state.works[o.id] = { start: state.time, done: state.time + hours / 24, from }
    this.syncLevels()
  }

  /** Tell the map which places still have their old level. Call after the works or the map are replaced. */
  syncLevels(): void {
    this.course.setRenovating(new Map(Object.entries(this.economy.state.works).flatMap(([id, w]) => (w.from === undefined ? [] : [[Number(id), w.from]]))))
  }

  /** What it costs to have a crew finish now. */
  rushCost(o: PlacedObject): number {
    const work = this.workOn(o)
    if (!work) return 0
    const left = Math.max(0, work.done - this.economy.state.time) / (work.done - work.start)
    return Math.round(((work.from ? upgradeCost(o.type, work.from + 1) : OBJECT_DEFS[o.type].cost) * RUSH * left) / 50) * 50
  }

  /** Done at once, for a price paid elsewhere. */
  finishNow(o: PlacedObject): void {
    const work = this.economy.state.works[o.id]
    if (work) work.done = this.economy.state.time
    this.finishWorks()
  }

  private finishWorks(): void {
    const { works, time } = this.economy.state
    const before = Object.keys(works).length
    for (const [id, work] of Object.entries(works)) {
      if (work.done > time) continue
      delete works[Number(id)]
      const o = this.course.objects.get(Number(id))
      if (!o) continue
      if (work.from !== undefined) {
        // An upgrade that was undone has nothing to finish.
        if ((o.level ?? 1) <= work.from) continue
        this.report(`The ${OBJECT_DEFS[o.type].name} is now ${LEVEL_NAMES[o.level!]}, level ${o.level}`, 'good')
        this.onOpen(o)
        continue
      }
      // It opens with its cupboards filled, so the first guests are not turned away.
      for (const [good, amount] of Object.entries(USES[o.type] ?? {}) as [Good, number][]) stockUp(this.economy.state.supplies, good, amount * OPENING_VISITS)
      this.report(`The ${OBJECT_DEFS[o.type].name} is finished`, 'good')
      this.onOpen(o)
    }
    if (Object.keys(works).length !== before) this.syncLevels()
  }

  // ---- Private parties ----

  private offerParty(): void {
    const { state, today, stars } = this.economy
    const open = new Set(this.open)
    const kinds = (Object.keys(PARTIES) as PartyKind[]).filter((k) => stars >= PARTIES[k].stars && PARTIES[k].needs.every((t) => open.has(t)))
    if (!kinds.length) return
    const kind = kinds[Math.floor(this.random() * kinds.length)]
    const day = today + 2 + Math.floor(this.random() * 3)
    const fee = Math.round((PARTIES[kind].fee * (0.7 + stars * 0.15) * (0.9 + this.random() * 0.25)) / 50) * 50
    state.party = { id: today * 10 + 1, kind, day, fee, accepted: false }
    this.report(`${PARTIES[kind].name}: $${fee.toLocaleString('en-US')} offered for day ${day + 1}. Answer in Staff & Finances, News`, 'info')
  }

  answerParty(yes: boolean): void {
    const { state } = this.economy
    if (!state.party || state.party.accepted) return
    if (yes) state.party.accepted = true
    else state.party = null
  }

  private settleParty(party: Party): void {
    const { state } = this.economy
    state.party = null
    if (!party.accepted) return
    const { name, goods, needs, prestige } = PARTIES[party.kind]
    const wanted = Object.entries(goods) as [Good, number][]
    const short = wanted.find(([g, n]) => state.supplies.lines[g].stock < n)
    const gone = needs.find((t) => !this.open.includes(t))
    if (short || gone) {
      this.economy.trade(-party.fee * PARTY_PENALTY)
      state.prestige = Math.max(0, state.prestige - prestige)
      this.report(`${name} let down: ${gone ? `no ${OBJECT_DEFS[gone].name}` : `not enough ${GOODS[short![0]].name.toLowerCase()}`}. You paid back part of the fee`, 'bad')
      return
    }
    let quality = 0
    for (const [g, n] of wanted) {
      const line = state.supplies.lines[g]
      line.stock -= n
      line.today.used += n
      quality += line.quality / wanted.length
    }
    const paid = Math.round(party.fee * (0.85 + quality * 0.15))
    this.economy.trade(paid)
    state.records.parties = (state.records.parties ?? 0) + 1
    state.prestige += prestige * (0.5 + quality / 2)
    this.report(`${name} went ${quality > 1.4 ? 'beautifully' : 'well'} and paid $${paid.toLocaleString('en-US')}`, 'good')
  }

  // ---- The unexpected ----

  private pick(test: (o: PlacedObject) => boolean): PlacedObject | undefined {
    const all = [...this.course.objects.values()].filter((o) => !this.economy.unfinished(o.id) && test(o))
    return all[Math.floor(this.random() * all.length)]
  }

  private damage(): void {
    const o = this.pick((p) => OBJECT_DEFS[p.type].care !== undefined)
    if (!o) return
    this.economy.changeCondition(o.id, -35)
    this.report(`Storm damage at the ${OBJECT_DEFS[o.type].name}. It needs repair`, 'bad')
  }

  private incident(): void {
    const { state } = this.economy
    const roll = this.random()
    const kitchen = this.pick((o) => o.type === 'restaurant')
    if (roll < 0.4 && kitchen) {
      const { food, wine } = state.supplies.lines
      const quality = (food.quality + wine.quality) / 2
      const clean = this.economy.conditionOf(kitchen.id) >= SHABBY + 10
      const pleased = quality >= 1.3 && clean
      state.prestige = Math.max(0, state.prestige + (pleased ? 5 : quality >= 0.8 && clean ? 1 : -3))
      this.report(pleased ? 'A food critic raved about the Bar & Grill' : quality >= 0.8 && clean ? 'A food critic called the Bar & Grill pleasant but plain. Finer food and wine would impress' : `A food critic panned the Bar & Grill: ${clean ? 'cheap ingredients' : 'a grubby room'}`, pleased ? 'good' : quality >= 0.8 && clean ? 'info' : 'bad')
    } else if (roll < 0.6 && !this.open.includes('storehouse') && state.supplies.lines.food.stock > 15) {
      state.supplies.lines.food.today.lost += state.supplies.lines.food.stock / 2
      state.supplies.lines.food.stock /= 2
      this.report('A fridge failed overnight and half the food was lost. A Storehouse has proper cold rooms', 'bad')
    } else if (roll < 0.8 && this.economy.stars > 2.6) {
      state.club.awareness.holiday = Math.min(1, state.club.awareness.holiday + 0.25)
      state.club.awareness.golf = Math.min(1, state.club.awareness.golf + 0.25)
      this.report('A travel magazine featured the estate. Expect more guests this week', 'good')
    } else {
      const o = this.pick((p) => OBJECT_DEFS[p.type].care === 'housekeeper')
      if (!o) return
      this.economy.changeCondition(o.id, -40)
      this.report(`A burst pipe at the ${OBJECT_DEFS[o.type].name} has made a mess`, 'bad')
    }
  }
}

import type { AgentManager } from './AgentManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import {
  EVENT_CONDITION, EVENT_HOURS, EVENT_TIERS, EVENT_WEAR, PLACE_PRESTIGE, PURSE_SHARE, SHABBY_EVENT_PENALTY, SURGE,
} from './GameBalanceConfig'
import type { EventTier } from './GameBalanceConfig'
import type { StaffManager } from './StaffManager'
import { isCourt, isSlip } from './types'
import type { Category, PlacedObject, Result, TileRect } from './types'

export type EventKind = 'golf' | 'regatta' | 'racket' | 'watersports' | 'preserve'
export const EVENT_KINDS: EventKind[] = ['golf', 'regatta', 'racket', 'watersports', 'preserve']

export const EVENT_INFO: Record<EventKind, { name: string; suggestion: string; category: Category; trophy: string }> = {
  golf: { name: 'Golf Invitational', suggestion: 'The Grand Estate Classic', category: 'golf', trophy: 'Championship Claret Jug' },
  regatta: { name: 'Yacht Regatta', suggestion: 'The Grand Estate Regatta', category: 'marina', trophy: 'Championship Yacht Cup' },
  racket: { name: 'Racket Club Championship', suggestion: 'The Grand Estate Slam', category: 'racket', trophy: 'Championship Racket Plate' },
  watersports: { name: 'Water Sports Grand Prix', suggestion: 'The Coastal Grand Prix', category: 'beach', trophy: 'Championship Wave Trophy' },
  preserve: { name: 'Sporting Clays and Preserve Classic', suggestion: 'The Heritage Classic', category: 'hunting', trophy: 'Championship Antler Shield' },
}

export interface Standing {
  name: string
  /** Shown as given, for example "-1" or "0:42.3". */
  score: string
  you: boolean
}

export interface ClubEvent {
  id: number
  kind: EventKind
  tier: EventTier
  name: string
  /** Counted from zero, like the estate clock. */
  day: number
  live: boolean
  tickets: number
  concessions: number
  conditionSum: number
  conditionCount: number
  prestige: number
  prize: number
  /** Final standings once the player has competed or simulated. */
  board: Standing[] | null
}

export interface Summary {
  name: string
  kind: EventKind
  tier: EventTier
  tickets: number
  concessions: number
  condition: number
  prestige: number
  prize: number
  board: Standing[]
}

export interface EventState {
  nextId: number
  booked: ClubEvent[]
  summary: Summary | null
  held: number
}

export const newEvents = (): EventState => ({ nextId: 1, booked: [], summary: null, held: 0 })

export interface Check {
  text: string
  met: boolean
}

/** A result from a mini-game, ready to rank. Lower or higher is better depending on the sport. */
export interface FinalResult {
  value: number
  label: string
}

const RIVALS = ['A. Whitlock', 'M. Okafor', 'J. Lindqvist', 'S. Moreau', 'T. Nakamura', 'R. Castellan', 'P. Achterberg', 'L. Quintero', 'D. Fairbairn', 'K. Oyelaran']
const PLACES = ['first', 'second', 'third']
const MAX_DAYS_AHEAD = 3

/** Books tournaments, checks the estate is ready, runs the day and keeps the score. */
export class EventManager {
  /** Announcements for the player: the opening, the close and any cancellation. */
  onNews: (kind: 'open' | 'close' | 'cancelled', event: ClubEvent) => void = () => {}
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly agents: AgentManager
  private readonly staff: StaffManager
  private readonly random: () => number
  private sampled = 0
  private seen = -1

  constructor(course: CourseManager, economy: EconomyManager, agents: AgentManager, staff: StaffManager, random: () => number = Math.random) {
    this.course = course
    this.economy = economy
    this.agents = agents
    this.staff = staff
    this.random = random
    agents.onTicket = (price) => {
      const event = this.live
      if (event) event.tickets += price
    }
  }

  private get state(): EventState {
    return this.economy.state.events
  }

  get live(): ClubEvent | null {
    return this.state.booked.find((e) => e.live) ?? null
  }

  // ---- Booking ----

  private objects(test: (o: PlacedObject) => boolean): PlacedObject[] {
    return [...this.course.objects.values()].filter((o) => !this.economy.unfinished(o.id) && test(o))
  }

  private average(ids: number[]): number {
    return ids.length ? ids.reduce((sum, id) => sum + this.economy.conditionOf(id), 0) / ids.length : 0
  }

  /** Real requirements, each met or not. */
  checks(kind: EventKind, tier: EventTier): Check[] {
    const { stars } = EVENT_TIERS[tier]
    const out: Check[] = []
    const count = (test: (o: PlacedObject) => boolean) => this.objects(test).length
    const have = (n: number, need: number, what: string) => out.push({ text: `${need} ${what} (have ${n})`, met: n >= need })
    if (kind === 'golf') {
      have(this.course.holes.length, tier === 'mixer' ? 6 : 9, 'linked golf holes')
      const condition = Math.round(this.average(this.course.holes.map((h) => h.id)))
      out.push({ text: `Fairways and greens at ${EVENT_CONDITION}% condition (now ${condition}%)`, met: condition >= EVENT_CONDITION })
    } else if (kind === 'regatta') {
      out.push({ text: 'A Yacht Club', met: count((o) => o.type === 'yachtclub') > 0 })
      have(count((o) => isSlip(o.type)), 3, 'boat slips')
      have(count((o) => o.type === 'buoy'), 4, 'regatta buoys')
    } else if (kind === 'racket') {
      const courts = this.objects((o) => isCourt(o.type))
      have(courts.filter((o) => this.economy.conditionOf(o.id) >= EVENT_CONDITION).length, 2, `courts at ${EVENT_CONDITION}% condition`)
    } else if (kind === 'watersports') {
      out.push({ text: 'A Water Sports Shack', met: count((o) => o.type === 'watershack') > 0 })
      have(count((o) => o.type === 'slalom' || o.type === 'ramp'), 5, 'slalom gates or ramps')
      have(count((o) => o.type === 'slalom'), 2, 'slalom gates to time a run')
    } else {
      out.push({ text: 'A hunting lodge', met: count((o) => o.type === 'lodge' || o.type === 'sportingestate') > 0 })
      have(count((o) => o.type === 'clays' || o.type === 'duckblind' || o.type === 'treestand'), 2, 'clays stations, stands or blinds')
      have(count((o) => o.type === 'clays'), 1, 'clays station for the final')
    }
    if (stars > 1) out.push({ text: `Club Prestige of ${stars} stars (now ${this.economy.stars.toFixed(1)})`, met: this.economy.stars >= stars })
    return out
  }

  /** Days that can still be booked, counted from today. */
  openDays(): number[] {
    return Array.from({ length: MAX_DAYS_AHEAD }, (_, i) => i + 1).filter((ahead) => !this.state.booked.some((e) => e.day === this.economy.today + ahead))
  }

  book(kind: EventKind, tier: EventTier, name: string, daysAhead: number): Result {
    const terms = EVENT_TIERS[tier]
    const missing = this.checks(kind, tier).find((c) => !c.met)
    if (missing) return { ok: false, reason: `Still needed: ${missing.text}` }
    if (!this.openDays().includes(daysAhead)) return { ok: false, reason: 'Another event has that day' }
    if (this.economy.state.cash < terms.fee) return { ok: false, reason: `You are $${Math.ceil(terms.fee - this.economy.state.cash).toLocaleString('en-US')} short` }
    this.economy.reward(-terms.fee)
    this.state.booked.push({
      id: this.state.nextId++,
      kind,
      tier,
      name: name.trim().slice(0, 40) || EVENT_INFO[kind].suggestion,
      day: this.economy.today + daysAhead,
      live: false,
      tickets: 0,
      concessions: 0,
      conditionSum: 0,
      conditionCount: 0,
      prestige: 0,
      prize: 0,
      board: null,
    })
    return { ok: true }
  }

  /** Call off an event before it opens, for half the fee back. */
  cancel(id: number): void {
    const event = this.state.booked.find((e) => e.id === id && !e.live)
    if (!event) return
    this.state.booked = this.state.booked.filter((e) => e !== event)
    this.economy.reward(EVENT_TIERS[event.tier].fee / 2)
  }

  // ---- The day ----

  /** Holes and buildings the event is played on. */
  venueIds(kind: EventKind): number[] {
    if (kind === 'golf') return this.course.holes.map((h) => h.id)
    const types = { regatta: ['slipsmall', 'slipmedium', 'slipsuper'], racket: ['tennis', 'tennisgrass', 'tennisclay', 'padel'], watersports: ['watershack'], preserve: ['clays', 'lodge'] }[kind]
    return this.objects((o) => types.includes(o.type)).map((o) => o.id)
  }

  venues(kind: EventKind): TileRect[] {
    return this.venueIds(kind).flatMap((id) => {
      const hole = this.course.holes.find((h) => h.id === id)
      const o = this.course.objects.get(hole ? hole.pinId : id)
      return o ? [this.course.rectOf(o)] : []
    })
  }

  step(): void {
    const { today, hour } = this.economy
    const open = hour >= EVENT_HOURS.start && hour < EVENT_HOURS.end
    const live = this.live
    if (live && (live.day !== today || !open)) this.close(live)
    for (const e of [...this.state.booked]) {
      if (e.live || e.day > today) continue
      if (e.day < today || hour >= EVENT_HOURS.end) this.callOff(e)
      else if (open) this.open(e)
    }
    this.dress()
    const event = this.live
    if (!event) return
    event.concessions += this.economy.surgeTakings
    this.economy.surgeTakings = 0
    // Sample condition a few times an hour.
    const tick = Math.floor(hour * 4)
    if (tick === this.sampled) return
    this.sampled = tick
    event.conditionSum += this.average(this.venueIds(event.kind))
    event.conditionCount++
  }

  private open(event: ClubEvent): void {
    if (!this.venueIds(event.kind).length) return this.callOff(event)
    event.live = true
    event.prestige = 0
    this.economy.surgeTakings = 0
    this.onNews('open', event)
  }

  private callOff(event: ClubEvent): void {
    this.state.booked = this.state.booked.filter((e) => e !== event)
    this.economy.reward(EVENT_TIERS[event.tier].fee / 2)
    this.onNews('cancelled', event)
  }

  /** Point the crowd, the staff and prices at the live event, or stand them all down. */
  private dress(): void {
    const event = this.live
    const key = event ? event.id * 1e6 + this.course.version : -1
    if (key === this.seen) return
    this.seen = key
    const terms = event && EVENT_TIERS[event.tier]
    // Event arrivals are spread over the event itself rather than the whole day.
    const pace = 14 / (EVENT_HOURS.end - EVENT_HOURS.start)
    this.agents.gathering = event && terms ? { venues: this.venues(event.kind), spectators: terms.spectators * pace, athletes: terms.athletes * pace, ticket: terms.ticket, category: EVENT_INFO[event.kind].category } : null
    this.agents.wear = event ? EVENT_WEAR : 1
    this.economy.surge = event ? SURGE : 1
    this.staff.priority = new Set(event ? this.venueIds(event.kind) : [])
  }

  // ---- The final ----

  /** Rank the player against the field and pay out. */
  finish(result: FinalResult, lowerWins: boolean, format: (value: number) => string, spread: (skill: number) => number): ClubEvent | null {
    const event = this.live
    if (!event || event.board) return null
    const { skill } = EVENT_TIERS[event.tier]
    const field = this.shuffled(RIVALS).slice(0, 5).map((name) => ({ name, value: spread(Math.min(1, skill * (0.7 + this.random() * 0.5))), you: false }))
    const all = [{ name: 'You', value: result.value, you: true }, ...field]
    // The player is listed first, so a tie goes their way.
    all.sort((a, b) => (lowerWins ? a.value - b.value : b.value - a.value))
    event.board = all.map(({ name, value, you }) => ({ name, you, score: you ? result.label : format(value) }))
    this.reward(event)
    return event
  }

  /** Let the club's own player represent you. A better club does better, but never as well as you might. */
  simulate(): ClubEvent | null {
    const event = this.live
    if (!event || event.board) return null
    const chance = this.economy.stars / 5 - EVENT_TIERS[event.tier].skill * 0.6
    const place = Math.min(5, Math.max(0, Math.round((0.75 - chance) * 5 + (this.random() - 0.5) * 3)))
    const names = this.shuffled(RIVALS).slice(0, 5)
    names.splice(place, 0, 'Club professional')
    event.board = names.map((name, i) => ({ name, you: i === place, score: `${96 - i * 4 - Math.floor(this.random() * 3)} pts` }))
    this.reward(event)
    return event
  }

  private reward(event: ClubEvent): void {
    const terms = EVENT_TIERS[event.tier]
    const place = event.board!.findIndex((s) => s.you)
    if (place > 2) return
    event.prize = Math.round(terms.purse * PURSE_SHARE[place])
    this.economy.reward(event.prize)
    this.gain(event, terms.prestige * PLACE_PRESTIGE[place])
    if (place > 0) return
    const trophy = `event:${event.kind}:${event.id}`
    this.economy.award(trophy)
    this.economy.state.engraved[trophy] = `${event.name}, day ${event.day + 1}`
  }

  private gain(event: ClubEvent, points: number): void {
    event.prestige += points
    this.economy.state.prestige = Math.max(0, this.economy.state.prestige + points)
  }

  private close(event: ClubEvent): void {
    if (!event.board) this.simulate()
    const condition = event.conditionCount ? event.conditionSum / event.conditionCount : 100
    this.gain(event, condition >= EVENT_CONDITION ? EVENT_TIERS[event.tier].prestige * 0.5 : -SHABBY_EVENT_PENALTY)
    event.live = false
    this.state.booked = this.state.booked.filter((e) => e !== event)
    this.state.held++
    const { name, kind, tier, tickets, concessions, prestige, prize, board } = event
    this.state.summary = { name, kind, tier, tickets, concessions, condition: Math.round(condition), prestige, prize, board: board ?? [] }
    this.onNews('close', event)
  }

  dismissSummary(): void {
    this.state.summary = null
  }

  private shuffled<T>(list: T[]): T[] {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
}

export const placeName = (board: Standing[]) => {
  const place = board.findIndex((s) => s.you)
  return PLACES[place] ?? `number ${place + 1}`
}

/** Read events from a save. Anything malformed is dropped, because an event is not worth losing an estate over. */
export function parseEvents(v: unknown): EventState {
  const fresh = newEvents()
  if (typeof v !== 'object' || v === null) return fresh
  const raw = v as Partial<EventState>
  const number = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)
  const board = (b: unknown): Standing[] | null =>
    Array.isArray(b) ? b.slice(0, 10).map((s: Partial<Standing>) => ({ name: String(s?.name).slice(0, 40), score: String(s?.score).slice(0, 20), you: s?.you === true })) : null
  const booked = (Array.isArray(raw.booked) ? raw.booked : []).filter((e) => e && EVENT_KINDS.includes(e.kind) && Object.hasOwn(EVENT_TIERS, e.tier)).slice(0, 10).map((e): ClubEvent => ({
    id: number(e.id),
    kind: e.kind,
    tier: e.tier,
    name: String(e.name).slice(0, 40),
    day: number(e.day),
    live: e.live === true,
    tickets: number(e.tickets),
    concessions: number(e.concessions),
    conditionSum: number(e.conditionSum),
    conditionCount: number(e.conditionCount),
    prestige: number(e.prestige),
    prize: number(e.prize),
    board: board(e.board),
  }))
  const s = raw.summary
  const summary = s && EVENT_KINDS.includes(s.kind) && Object.hasOwn(EVENT_TIERS, s.tier)
    ? { name: String(s.name).slice(0, 40), kind: s.kind, tier: s.tier, tickets: number(s.tickets), concessions: number(s.concessions), condition: number(s.condition), prestige: number(s.prestige), prize: number(s.prize), board: board(s.board) ?? [] }
    : null
  return { nextId: Math.max(1, number(raw.nextId), ...booked.map((e) => e.id + 1)), booked, summary, held: number(raw.held) }
}

import { newPerson, walkTo } from './AgentManager'
import type { AgentManager, Guest, Person } from './AgentManager'
import { toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import { DAILY_WEAR, DAY_SECONDS, GOOD_ENOUGH, PERFECT, TEAM, teamLimit } from './GameBalanceConfig'
import type { MarinaManager } from './MarinaManager'
import { OBJECT_DEFS, ROLES, isCourt } from './types'
import type { ObjectType, PlacedObject, Result, Role, TileRect } from './types'

export const ROLE_INFO: Record<Role, { name: string; duty: string; needs: ObjectType[] | null }> = {
  groundskeeper: { name: 'Groundskeeper', duty: 'Mows golf holes, sweeps clay and tends courts', needs: null },
  housekeeper: { name: 'Housekeeper', duty: 'Cleans rooms after check-out, then the other buildings', needs: null },
  dockhand: { name: 'Dockhand', duty: 'Turns boats around faster and lifts marina prestige', needs: null },
  grower: { name: 'Estate Hand', duty: 'Tends the Kitchen Garden and the Vineyard', needs: null },
  pro: { name: 'Tennis and Padel Pro', duty: 'Runs paid clinics on your courts', needs: ['racketclub', 'racketacademy'] },
  guide: { name: 'Hunting Guide', duty: 'Leads guests on hunts, fills feeders and mends blinds', needs: ['lodge', 'sportingestate', 'forestpatrol'] },
}

const UNIFORM: Record<Role, { shirt: string; hat: string }> = {
  groundskeeper: { shirt: '#4c9a3c', hat: '#c89f45' },
  housekeeper: { shirt: '#7fa8c9', hat: '#ffffff' },
  dockhand: { shirt: '#f4ecd8', hat: '#d8463c' },
  grower: { shirt: '#6b7f4a', hat: '#d9b36a' },
  pro: { shirt: '#ffffff', hat: '#ffe14d' },
  guide: { shirt: '#5a4a2a', hat: '#ff6b1f' },
}

interface Job {
  kind: 'mow' | 'tend' | 'clean' | 'dock' | 'coach' | 'escort'
  /** Object, hole or guest id. */
  id: number
  /** Places to go, in order. */
  stops: TileRect[]
}

export interface StaffMember extends Person {
  role: Role
  job: Job | null
  working: boolean
  timer: number
  /** Jobs that could not be reached, and when to try them again. */
  skip: Map<number, number>
}

const IDS = 1_000_000
const WORK_SECONDS = 5
const RETRY_SECONDS = 20
const COACH_SECONDS = 24

/** The payroll: who works here, what needs doing most, and the wear that makes the work. */
export class StaffManager {
  members: StaffMember[] = []
  /** Holes and objects a running tournament depends on. These jobs come first. */
  priority: ReadonlySet<number> = new Set()
  /** Where a mower has just cut, for clippings. */
  onMow: (x: number, z: number) => void = () => {}
  private readonly course: CourseManager
  private readonly economy: EconomyManager
  private readonly agents: AgentManager
  private readonly marina: MarinaManager
  private nextId = IDS
  private clock = 0
  private wearClock = 0

  constructor(course: CourseManager, economy: EconomyManager, agents: AgentManager, marina: MarinaManager) {
    this.course = course
    this.economy = economy
    this.agents = agents
    this.marina = marina
    agents.callGuide = (guest) => this.escort(guest)
    agents.hasPro = (id) => this.members.some((m) => m.job?.kind === 'coach' && m.job.id === id && m.working)
  }

  reset(): void {
    this.members = []
  }

  count(role: Role): number {
    return this.economy.state.staff[role]
  }

  /** The most in any one team, which grows with what there is to look after. */
  get limit(): number {
    return teamLimit(this.course.built.reduce((sum, o) => sum + (OBJECT_DEFS[o.type].care ? 1 : 0), this.course.holes.length))
  }

  canHire(role: Role): Result {
    const { needs, name } = ROLE_INFO[role]
    if (!this.find('shed')) return { ok: false, reason: 'Build a Staff Maintenance Shed first' }
    if (needs && !needs.some((t) => this.find(t))) return { ok: false, reason: `A ${name} needs a ${OBJECT_DEFS[needs[0]].name}` }
    if (this.count(role) >= this.limit) return { ok: false, reason: this.limit < TEAM.most ? 'That team is full. A larger resort can have more' : 'That team is full' }
    return { ok: true }
  }

  hire(role: Role, count = 1): Result {
    const check = this.canHire(role)
    if (check.ok) this.economy.state.staff[role] = Math.min(this.limit, this.count(role) + count)
    return check
  }

  fire(role: Role): void {
    this.economy.state.staff[role] = Math.max(0, this.count(role) - 1)
  }

  step(dt: number): void {
    this.clock += dt
    this.wearClock += dt
    if (this.wearClock >= 1) {
      this.wearDown(this.wearClock)
      this.wearClock = 0
    }
    this.marina.hands = this.count('dockhand')
    for (const role of ROLES) {
      const team = this.members.filter((m) => m.role === role)
      for (let i = team.length; i < this.count(role); i++) this.report(role)
      if (team.length > this.count(role)) this.members.splice(this.members.indexOf(team[team.length - 1]), 1)
    }
    for (const m of this.members) this.update(m, dt)
  }

  private find(type: ObjectType): PlacedObject | undefined {
    for (const o of this.course.built) if (o.type === type && !this.economy.unfinished(o.id)) return o
    return undefined
  }

  private home(): PlacedObject | undefined {
    return this.find('shed') ?? this.find('clubhouse')
  }

  /** A new hire steps out of the shed. */
  private report(role: Role): void {
    const home = this.home()
    if (!home) return
    const at = toWorld(home, 0, 0.8)
    const { shirt, hat } = UNIFORM[role]
    this.members.push({ ...newPerson(this.nextId++, at.x, at.z, shirt, hat), role, job: null, working: false, timer: 1, skip: new Map() })
  }

  private wearDown(seconds: number): void {
    const { condition } = this.economy.state
    for (const id of Object.keys(condition)) {
      if (!this.course.objects.has(Number(id)) && !this.course.holes.some((h) => h.id === Number(id))) delete condition[Number(id)]
    }
    const share = (seconds / DAY_SECONDS) * this.agents.wear
    for (const o of this.course.built) {
      const { care } = OBJECT_DEFS[o.type]
      if (care && !this.economy.unfinished(o.id)) this.economy.changeCondition(o.id, -DAILY_WEAR[care] * share * (1 - this.agents.careFor(o.type)))
    }
    for (const h of this.course.holes) this.economy.changeCondition(h.id, -DAILY_WEAR.groundskeeper * share * (1 - this.economy.boost.care.golf))
  }

  // ---- Work ----

  private update(m: StaffMember, dt: number): void {
    m.timer -= dt
    m.moving = false
    if (!m.job) {
      m.pose = 'stand'
      m.prop = null
      if (m.timer > 0) return
      m.job = this.nextJob(m)
      m.timer = 1.5
      if (!m.job) this.goIdle(m, dt)
      return
    }
    const { job } = m
    if (job.kind === 'escort') return this.accompany(m, job, dt)
    if (!this.course.objects.has(job.id) && !this.course.holes.some((h) => h.id === job.id)) return this.done(m)
    if (m.working) return this.work(m, job, dt)

    const stop = job.stops[0]
    const progress = walkTo(m, stop, this.agents.finder, dt)
    const cutting = job.kind === 'mow' && job.stops.length < 4
    m.pose = cutting ? 'work' : 'walk'
    m.prop = job.kind === 'mow' ? 'mower' : job.kind === 'coach' ? 'racket' : job.kind === 'dock' || job.kind === 'tend' ? null : 'broom'
    if (cutting && Math.floor(this.clock * 6) !== Math.floor((this.clock - dt) * 6)) this.onMow(m.x, m.z)
    if (progress === 'walking') return
    if (progress === 'stuck') {
      m.skip.set(job.id, this.clock + RETRY_SECONDS)
      return this.done(m)
    }
    if (job.kind === 'mow') {
      job.stops.shift()
      this.economy.changeCondition(job.id, 27)
      if (!job.stops.length) {
        this.economy.changeCondition(job.id, PERFECT)
        this.done(m)
      }
      return
    }
    m.working = true
    m.timer = job.kind === 'coach' ? COACH_SECONDS : WORK_SECONDS
    const o = this.course.objects.get(job.id)
    if (job.kind === 'clean' && o) m.visible = OBJECT_DEFS[o.type].building?.openAir === true
  }

  private work(m: StaffMember, job: Job, dt: number): void {
    const o = this.course.objects.get(job.id)
    if (!o) return this.done(m)
    m.pose = 'work'
    if (job.kind === 'coach') {
      const p = toWorld(o, 0, 1)
      m.shownX += (p.x - m.shownX) * Math.min(1, dt * 4)
      m.shownZ += (p.z - m.shownZ) * Math.min(1, dt * 4)
      m.pose = this.agents.rallies.has(o.id) ? 'cheer' : 'stand'
      m.prop = 'racket'
      if (m.timer <= 0) this.done(m)
      return
    }
    if (OBJECT_DEFS[o.type].care === 'groundskeeper') {
      // Sweep up and down the court.
      const t = 1 - m.timer / WORK_SECONDS
      const p = toWorld(o, Math.sin(t * Math.PI * 4) * 1.1, (t - 0.5) * 1.4)
      m.heading = Math.atan2(p.z - m.shownZ, p.x - m.shownX)
      m.shownX = p.x
      m.shownZ = p.z
      m.prop = o.type === 'tennisgrass' ? 'mower' : 'broom'
      if (o.type === 'tennisgrass' && Math.floor(this.clock * 6) !== Math.floor((this.clock - dt) * 6)) this.onMow(p.x, p.z)
    } else if (o.type === 'feeder') m.prop = 'sack'
    this.economy.changeCondition(job.id, (dt / WORK_SECONDS) * 85)
    if (m.timer > 0) return
    this.economy.changeCondition(job.id, PERFECT)
    this.done(m)
  }

  private done(m: StaffMember): void {
    Object.assign(m, { job: null, working: false, visible: true, shownX: m.x, shownZ: m.z, timer: 0.6 })
  }

  private goIdle(m: StaffMember, dt: number): void {
    const home = this.home()
    if (!home) return
    const c = this.course.centerOf(home)
    if (Math.hypot(c.x - m.x, c.z - m.z) < 2.5) return
    m.timer = 0
    if (walkTo(m, this.course.rectOf(home), this.agents.finder, dt) === 'walking') m.pose = 'walk'
  }

  /** The most pressing job nobody else has. */
  private nextJob(m: StaffMember): Job | null {
    for (const [id, until] of m.skip) if (until < this.clock) m.skip.delete(id)
    const taken = new Set(this.members.flatMap((o) => (o.job ? [o.job.id] : [])))
    const free = (id: number) => !taken.has(id) && !m.skip.has(id) && !this.agents.closed.has(id) && !this.economy.unfinished(id)
    if (m.role === 'pro') return this.coaching(free)
    let best: Job | null = null
    let most = 0
    const offer = (score: number, job: () => Job) => {
      if (score <= most) return
      most = score
      best = job()
    }
    const need = (id: number) => PERFECT - this.economy.conditionOf(id)
    const urgent = (id: number) => (this.priority.has(id) ? 60 : 0)

    if (m.role === 'groundskeeper') {
      // Golf in play comes first, then courts, then the beach.
      for (const h of this.course.holes) {
        if (!free(h.id) || this.economy.conditionOf(h.id) > GOOD_ENOUGH) continue
        const tee = this.course.objects.get(h.teeId)
        const pin = this.course.objects.get(h.pinId)
        if (!tee || !pin) continue
        const at = (f: number): TileRect => ({ x: Math.round(tee.x + (pin.x - tee.x) * f), z: Math.round(tee.z + (pin.z - tee.z) * f), w: 1, d: 1 })
        const stops = [0, 0.35, 0.7, 1].map(at).filter((r) => this.agents.finder.isOpen(r.x, r.z))
        offer(need(h.id) * 1.3 + this.agents.statsOf(h.id).inUse * 3 + urgent(h.id), () => ({ kind: 'mow', id: h.id, stops }))
      }
    }
    if (m.role === 'dockhand') {
      for (const boat of this.marina.boats) {
        const slip = this.course.objects.get(boat.slipId)
        if (boat.state === 'docked' && slip && free(slip.id)) offer(30 + need(slip.id), () => ({ kind: 'dock', id: slip.id, stops: [this.course.rectOf(slip)] }))
      }
    }
    for (const o of this.course.built) {
      const def = OBJECT_DEFS[o.type]
      if (def.care !== m.role || !free(o.id) || this.economy.conditionOf(o.id) > GOOD_ENOUGH) continue
      const rooms = def.building?.lodging ? 1.6 : 1
      const court = isCourt(o.type) ? 1.1 : 1
      // Leave a court alone mid-match unless it is in a bad way.
      if (this.agents.rallies.has(o.id) && this.economy.conditionOf(o.id) > 45) continue
      offer(need(o.id) * rooms * court + urgent(o.id), () => ({ kind: m.role === 'housekeeper' ? 'clean' : m.role === 'dockhand' ? 'dock' : 'tend', id: o.id, stops: [this.course.rectOf(o)] }))
    }
    return best
  }

  /** Go where people are playing or waiting. */
  private coaching(free: (id: number) => boolean): Job | null {
    const courts = this.course.built.filter((o) => isCourt(o.type) && free(o.id))
    if (!courts.length) return null
    const busy = (o: PlacedObject) => this.agents.statsOf(o.id).inUse
    const court = courts.reduce((a, b) => (busy(b) > busy(a) ? b : a))
    return { kind: 'coach', id: court.id, stops: [this.course.rectOf(court)] }
  }

  private escort(guest: Guest): boolean {
    const guide = this.members.find((m) => m.role === 'guide' && !m.job) ?? this.members.find((m) => m.role === 'guide' && m.job?.kind !== 'escort')
    if (!guide) return false
    this.done(guide)
    guide.job = { kind: 'escort', id: guest.id, stops: [] }
    return true
  }

  private accompany(m: StaffMember, job: Job, dt: number): void {
    const guest = this.agents.guests.find((g) => g.id === job.id)
    const place = guest?.guided ? this.course.objects.get(guest.targetId) : undefined
    if (!guest || !place) return this.done(m)
    m.prop = 'gun'
    const progress = walkTo(m, this.course.rectOf(place), this.agents.finder, dt)
    m.pose = progress === 'walking' ? 'walk' : 'stand'
    if (progress === 'stuck') this.done(m)
  }
}

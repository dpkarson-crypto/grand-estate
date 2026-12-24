import { newPerson } from './AgentManager'
import type { Person } from './AgentManager'
import { toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { EconomyManager } from './EconomyManager'
import type { FinalResult } from './EventManager'
import { MEDAL_SHARE, PRIZES } from './GameBalanceConfig'
import { courtHalf } from './levels'
import { RacketSimulator, SHOT_KINDS } from './RacketSimulator'
import type { MatchPhase, ShotKind, Side } from './RacketSimulator'
import type { Medal } from './SailingSimulator'
import type { TerrainManager } from './TerrainManager'
import { TROPHIES } from './Trophies'
import { GRID, OBJECT_DEFS, Surface } from './types'
import type { CourtType, PlacedObject } from './types'
import { MIN_GATES, WaterSportsSimulator } from './WaterSportsSimulator'
import type { Gate } from './WaterSportsSimulator'
import type { Shot } from './WorldRenderer'

/** Everything a close-up mini-game needs from the estate. */
export interface MiniWorld {
  terrain: TerrainManager
  course: CourseManager
  economy: EconomyManager
  /** Throw up a few chips of a colour. */
  burst: (x: number, y: number, z: number, color: string, count: number) => void
}

export interface Ray {
  origin: { x: number; y: number; z: number }
  direction: { x: number; y: number; z: number }
  /** Position on screen from -1 to 1, with up positive. */
  at: { x: number; y: number }
}

/** What a close-up mini-game asks the renderer to draw besides the estate itself. */
export interface MiniScene {
  shot: Shot
  actors: Person[]
  actorScale: number
  balls: { x: number; y: number; z: number; radius: number }[]
  /** A ring on the ground, with an arrow toward it from a second point if that is far away. */
  guide: { x: number; y: number; z: number; size: number; from?: { x: number; z: number } } | null
  clay?: { x: number; y: number; z: number } | null
  /** The gun in the player's hands. */
  weapon?: { kind: 'rifle' | 'shotgun'; kick: number } | null
}

export interface MiniResult {
  title: string
  won: boolean
  prize: number
  /** Set the first time a trophy is won. */
  trophy: string | null
  note: string
}

export interface MatchView {
  kind: 'match'
  name: string
  score: { you: number; rival: number }
  phase: MatchPhase
  server: Side
  shot: ShotKind
  message: string
  result: MiniResult | null
  final: string | null
}

export interface SkiView {
  kind: 'ski'
  name: string
  speed: number
  energy: number
  time: number | null
  gate: number
  gates: number
  jumps: number
  par: { gold: number; silver: number; bronze: number }
  best: number | null
  message: string
  result: MiniResult | null
  final: string | null
}

export interface HuntView {
  kind: 'hunt'
  name: string
  weapon: 'rifle' | 'shotgun'
  /** One entry per clay so far, or null on a hunt. */
  clays: boolean[] | null
  left: number
  bag: { name: string; clean: boolean }[]
  score: number
  scoped: boolean
  message: string
  result: MiniResult | null
  final: string | null
}

export type MiniView = MatchView | SkiView | HuntView

/** One named moment, for sound and messages. */
export type MiniEvent = 'hit' | 'bounce' | 'glass' | 'net' | 'won' | 'lost' | 'over' | 'start' | 'gate' | 'finish' | 'jump' | 'land' | 'bump'
  | 'rifle' | 'shotgun' | 'strike' | 'break' | 'throw'

export interface MiniGame {
  readonly kind: MiniView['kind']
  /** The court, shack or stand being used. */
  readonly placeId: number
  /** The tournament this decides, if any. */
  readonly final: string | null
  update(dt: number, held: ReadonlySet<string>, pointer: Ray | null): MiniEvent[]
  press(): void
  release(): void
  /** Turn the view by a drag, as a share of the screen height. */
  look?(dx: number, dy: number): void
  /** The second action: the scope. */
  toggle?(): void
  /** Called on the way out. */
  leave?(): void
  /** Number keys. */
  choose(index: number): void
  scene(): MiniScene
  view(): MiniView
  /** Score for a tournament, once finished. */
  outcome(): FinalResult | null
}

export const axis = (held: ReadonlySet<string>, less: string[], more: string[]) => (more.some((k) => held.has(k)) ? 1 : 0) - (less.some((k) => held.has(k)) ? 1 : 0)
const LEFT = ['a', 'arrowleft']
const RIGHT = ['d', 'arrowright']
const UP = ['w', 'arrowup']
const DOWN = ['s', 'arrowdown']

const bump = (economy: EconomyManager, record: string) => (economy.state.records[record] = (economy.state.records[record] ?? 0) + 1)
export const awardTrophy = (economy: EconomyManager, id: string) => (economy.award(id) ? TROPHIES[id].name : null)

// ---- Tennis and padel ----

export class MatchGame implements MiniGame {
  readonly kind = 'match'
  readonly placeId: number
  readonly final: string | null
  readonly sim: RacketSimulator
  private readonly court: PlacedObject & { type: CourtType }
  private readonly world: MiniWorld
  private readonly ground: number
  private readonly scale: [number, number]
  private readonly bearing: number
  private readonly people: [Person, Person]
  private aim: { u: number; v: number } | null = null
  private message = ''
  private result: MiniResult | null = null

  constructor(world: MiniWorld, court: PlacedObject & { type: CourtType }, skill: number, final: string | null) {
    this.world = world
    this.court = court
    this.placeId = court.id
    this.final = final
    this.sim = new RacketSimulator(court.type, skill)
    const c = world.course.centerOf(court)
    this.ground = world.terrain.heightAt(c.x, c.z) + 0.08
    const half = courtHalf(court.type)!
    this.scale = [half[0] / this.sim.court.half[0], half[1] / this.sim.court.half[1]]
    const ahead = toWorld(court, 1, 0)
    this.bearing = Math.atan2(ahead.z - c.z, ahead.x - c.x)
    this.people = [
      { ...newPerson(2, c.x, c.z, '#ffffff', '#1f6b4a'), pose: 'racket', prop: 'racket', heading: this.bearing },
      { ...newPerson(5, c.x, c.z, '#d8463c', '#26292d'), pose: 'racket', prop: 'racket', heading: this.bearing + Math.PI },
    ]
    this.message = 'Hold your swing, then let go to serve'
  }

  private at(u: number, v: number): { x: number; z: number } {
    return toWorld(this.court, u * this.scale[0], v * this.scale[1])
  }

  /** Where the pointer meets the court, in court metres. */
  private courtPoint(ray: Ray): { u: number; v: number } | null {
    const { origin: o, direction: d } = ray
    if (d.y > -0.01) return null
    const t = (this.ground - o.y) / d.y
    const c = this.world.course.centerOf(this.court)
    let x = o.x + d.x * t - c.x
    let z = o.z + d.z * t - c.z
    for (let i = 0; i < this.court.turn; i++) [x, z] = [z, -x]
    return { u: x / this.scale[0], v: z / this.scale[1] }
  }

  press(): void {
    this.sim.press()
  }

  release(): void {
    this.sim.release()
  }

  choose(index: number): void {
    if (SHOT_KINDS[index]) this.sim.kind = SHOT_KINDS[index]
  }

  update(dt: number, held: ReadonlySet<string>, pointer: Ray | null): MiniEvent[] {
    const { sim } = this
    const input = { right: axis(held, LEFT, RIGHT), forward: axis(held, DOWN, UP) }
    const spot = pointer && this.courtPoint(pointer)
    this.aim = spot && spot.u > 0.5 ? spot : null
    const phase = sim.phase
    const events = sim.step(dt, { ...input, aim: this.aim })
    if (events.includes('won') || events.includes('lost')) this.message = `${sim.reason}${events.includes('won') ? ' Your point' : ' Their point'}`.replace(/([a-z]) (Your|Their)/, '$1. $2')
    else if (events.includes('over')) this.finish()
    else if (phase !== sim.phase && sim.phase === 'serve') this.message = sim.server === 'you' ? 'Your serve. Hold, then let go' : 'Get ready to return'
    else if (sim.phase === 'rally' && events.includes('hit') && sim.shots > 1) this.message = ''
    return events
  }

  private finish(): void {
    const { economy } = this.world
    const won = this.sim.winner === 'you'
    const { you, rival } = this.sim.score
    this.message = ''
    const base = { title: `${won ? 'You win' : 'You lose'} ${you} to ${rival}`, won }
    if (won) bump(economy, 'matches')
    if (this.final || !won) {
      this.result = { ...base, prize: 0, trophy: null, note: won ? '' : 'Let the ball bounce, then swing as it reaches you' }
      return
    }
    const prize = economy.prize('match', PRIZES.match.cash, PRIZES.match.prestige)
    this.result = { ...base, prize, trophy: awardTrophy(economy, this.court.type), note: prize ? '' : 'Prize money is paid once a day' }
  }

  outcome(): FinalResult | null {
    if (this.sim.phase !== 'over') return null
    const { you, rival } = this.sim.score
    return { value: you - rival, label: `${you}-${rival}` }
  }

  scene(): MiniScene {
    const { sim } = this
    const [me, them] = this.people
    for (const [p, body] of [[sim.you, me], [sim.rival, them]] as const) {
      const at = this.at(p.u, p.v)
      Object.assign(body, { x: at.x, z: at.z, shownX: at.x, shownZ: at.z, moving: p.moving, swing: p.swung })
    }
    const b = sim.ball
    const ball = this.at(b.u, b.v)
    const look = this.at(sim.court.half[0] * -0.18, sim.you.v * 0.4)
    let guide: MiniScene['guide'] = null
    if (sim.power !== null) {
      const t = sim.target({ right: 0, forward: 0, aim: this.aim }, 0.72)
      guide = { ...this.at(t.u, t.v), y: this.ground + 0.02, size: 0.09 }
    }
    return {
      shot: { ...look, y: this.ground, azimuth: this.bearing + Math.PI, elevation: 0.52, distance: sim.court.walls ? 4.1 : 4.7, fov: 42 },
      actors: this.people,
      actorScale: 0.5,
      balls: [{ ...ball, y: this.ground + b.y * 0.13, radius: 0.026 }],
      guide,
    }
  }

  view(): MatchView {
    const { sim } = this
    return { kind: 'match', name: OBJECT_DEFS[this.court.type].name, score: { ...sim.score }, phase: sim.phase, server: sim.server, shot: sim.kind, message: this.message, result: this.result, final: this.final }
  }
}

// ---- Jet ski slalom ----

export function slalomGates(course: CourseManager): Gate[] {
  return [...course.objects.values()].filter((o) => o.type === 'slalom').map((o) => {
    const c = toWorld(o, 0, 0)
    const right = toWorld(o, 1, 0)
    return { ...c, ax: right.x - c.x, az: right.z - c.z }
  })
}

const FLOATING = ['slalom', 'ramp', 'buoy']

/** The nearest water to the shack that is deep enough to ride in, clear of the shore. */
export function skiLaunch({ terrain, course }: Pick<MiniWorld, 'terrain' | 'course'>, shack: PlacedObject): { x: number; z: number } | null {
  const c = course.centerOf(shack)
  let best: { x: number; z: number; far: number } | null = null
  for (let dz = -12; dz <= 12; dz++) {
    for (let dx = -12; dx <= 12; dx++) {
      const x = Math.floor(c.x) + dx
      const z = Math.floor(c.z) + dz
      if (!terrain.inBounds(x, z)) continue
      const clear = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => terrain.inBounds(x + a, z + b) && terrain.tileHeight(x + a, z + b) < -0.2 && terrain.tileSurface(x + a, z + b) !== Surface.Pier && !course.objectAt({ x: x + a, z: z + b }))
      const far = Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z)
      if (clear && (!best || far < best.far)) best = { x: x + 0.5, z: z + 0.5, far }
    }
  }
  return best
}

export class SkiGame implements MiniGame {
  readonly kind = 'ski'
  readonly placeId: number
  readonly final: string | null
  readonly sim: WaterSportsSimulator
  private readonly world: MiniWorld
  private readonly rider: Person
  private readonly record: string
  private message: string
  private messageTime = 4
  private result: MiniResult | null = null

  constructor(world: MiniWorld, shack: PlacedObject, start: { x: number; z: number }, final: string | null) {
    this.world = world
    this.placeId = shack.id
    this.final = final
    const { terrain, course } = world
    const gates = slalomGates(course)
    const ramps = [...course.objects.values()].filter((o) => o.type === 'ramp').map((o) => {
      const c = toWorld(o, 0, 0)
      const top = toWorld(o, 0, -1)
      return { ...c, ux: top.x - c.x, uz: top.z - c.z }
    })
    const shackAt = course.centerOf(shack)
    const heading = gates.length >= MIN_GATES ? Math.atan2(gates[0].z - start.z, gates[0].x - start.x) : Math.atan2(start.z - shackAt.z, start.x - shackAt.x)
    const openAt = (x: number, z: number) => {
      const tile = { x: Math.floor(x), z: Math.floor(z) }
      // Open sea carries on past the edge of the map, but not far.
      if (!terrain.inBounds(tile.x, tile.z)) return x > -6 && z > -6 && x < GRID + 6 && z < GRID + 6 && terrain.beyond(x, z) < -0.2
      const o = course.objectAt(tile)
      return terrain.heightAt(x, z) < -0.08 && terrain.tileSurface(tile.x, tile.z) !== Surface.Pier && (!o || FLOATING.includes(o.type))
    }
    this.sim = new WaterSportsSimulator({ ...start, heading }, { openAt }, gates, ramps)
    this.record = `ski:${gates.map((g) => `${g.x},${g.z}`).join(' ')}`
    this.rider = { ...newPerson(3, start.x, start.z, '#f2b632', '#ffffff'), pose: 'jetski' }
    this.message = this.sim.gates.length ? 'Ride to gate 1 to start the clock' : `Free ride. Set out ${MIN_GATES} or more slalom gates for a timed run`
  }

  press(): void {}
  release(): void {}
  choose(): void {}

  update(dt: number, held: ReadonlySet<string>): MiniEvent[] {
    const { sim } = this
    // On phones the throttle is always on, so there is one less button to hold.
    const brake = axis(held, [], DOWN)
    const events = sim.step(dt, { steer: axis(held, LEFT, RIGHT), throttle: brake ? -1 : held.has('throttle') || UP.some((k) => held.has(k)) || held.has(' ') ? 1 : 0, boost: held.has(' ') })
    this.messageTime -= dt
    const say = (text: string) => {
      this.message = text
      this.messageTime = 2
    }
    for (const e of events) {
      if (e === 'start') say('Go!')
      if (e === 'gate') say(`Gate ${sim.next} of ${sim.gates.length}`)
      if (e === 'jump') say(sim.time !== null && !sim.finished ? 'Big air! 1 second off' : 'Big air!')
      if (e === 'finish') this.finish()
    }
    if (this.messageTime < 0) this.message = ''
    return events
  }

  private finish(): void {
    const { economy } = this.world
    const { medal, time } = this.sim
    const { records } = economy.state
    bump(economy, 'slaloms')
    records[this.record] = Math.min(records[this.record] ?? Infinity, time!)
    const title = medal ? `${medal[0].toUpperCase()}${medal.slice(1)} medal` : 'Finished, outside the medal times'
    if (this.final || !medal) {
      this.result = { title, won: medal !== null, prize: 0, trophy: null, note: '' }
      return
    }
    const share = MEDAL_SHARE[medal as Exclude<Medal, null>]
    const prize = economy.prize('slalom', PRIZES.slalom.cash * share, PRIZES.slalom.prestige * share)
    this.result = { title, won: true, prize, trophy: medal === 'gold' ? awardTrophy(economy, 'jetski') : null, note: prize ? '' : 'Prize money is paid once a day' }
  }

  outcome(): FinalResult | null {
    return this.sim.finished ? { value: this.sim.time!, label: `${this.sim.time!.toFixed(1)}s` } : null
  }

  scene(): MiniScene {
    const { sim } = this
    Object.assign(this.rider, { x: sim.x, z: sim.z, shownX: sim.x, shownZ: sim.z, heading: sim.heading, moving: Math.abs(sim.speed) > 1 && !sim.airborne, y: sim.airborne ? sim.y : undefined, tilt: sim.lean * 0.45 })
    const gate = sim.gates[sim.next]
    return {
      shot: { x: sim.x + Math.cos(sim.heading) * 2, y: 0.3 + sim.y * 0.6, z: sim.z + Math.sin(sim.heading) * 2, azimuth: sim.heading + Math.PI, elevation: 0.34, distance: 6 + sim.speed * 0.12, fov: 52 + (sim.boosting ? 8 : 0) },
      actors: [this.rider],
      actorScale: 1.1,
      balls: [],
      guide: gate ? { x: gate.x, y: 0.06, z: gate.z, size: 1, from: sim } : null,
    }
  }

  view(): SkiView {
    const { sim } = this
    const knots = (tilesPerSecond: number) => Math.round(Math.abs(tilesPerSecond) * 5)
    return {
      kind: 'ski', name: 'Jet Ski Slalom', speed: knots(sim.speed), energy: sim.energy, time: sim.time, gate: sim.next, gates: sim.gates.length, jumps: sim.jumps,
      par: sim.par, best: this.world.economy.state.records[this.record] ?? null, message: this.message, result: this.result, final: this.final,
    }
  }
}

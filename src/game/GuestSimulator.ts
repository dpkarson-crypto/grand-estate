import type { CourseManager } from './CourseManager'
import { DAY_SECONDS } from './Economy'
import type { Economy } from './Economy'
import { greenFee, rateHole } from './HoleRating'
import type { HoleRating } from './HoleRating'
import { Navigation } from './Navigation'
import type { TerrainManager } from './TerrainManager'
import { GRID, OBJECT_DEFS } from './types'
import type { Category, PlacedObject, TileRect } from './types'

export const MAX_GUESTS = 180
const GOLFERS_PER_HOLE = 8
const WALK_SPEED = 1.5
const PAVED_SPEED = 2.4
const SCENERY_RADIUS = 3
const TRIP_TIMEOUT = 90

/** Things a guest can choose to do. */
type Outing = 'golf' | 'food' | 'shop' | 'leisure'
type Activity = 'enter' | 'idle' | 'walk' | 'use' | 'tee' | 'fairway' | 'putt' | 'leave'

export interface Guest {
  id: number
  x: number
  z: number
  /** Where the guest is drawn, which differs from x and z at open-air places. */
  shownX: number
  shownZ: number
  heading: number
  visible: boolean
  moving: boolean
  activity: Activity
  satisfaction: number
  wallet: number
  timer: number
  tripTime: number
  outingsLeft: number
  interest: Record<Outing, number>
  visited: Set<number>
  targetId: number
  roomId: number
  sceneryJoy: number
}

export interface PlaceStats {
  inUse: number
  visits: number
  income: number
  lastVisits: number
  lastIncome: number
}

export type Sale = { x: number; z: number; amount: number }

/** Guests who arrive, choose what to do, walk there, pay and leave a rating. */
export class GuestSimulator {
  guests: Guest[] = []
  readonly stats = new Map<number, PlaceStats>()
  /** What guests complained about recently, with a count that fades. */
  readonly wants = new Map<string, number>()
  onSale: (sale: Sale) => void = () => {}
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly economy: Economy
  private readonly nav: Navigation
  private readonly random: () => number
  private nextId = 1
  private arrivals = 0
  private now = 0
  private ratings = new Map<number, HoleRating>()
  private scenery = new Uint8Array(GRID * GRID)
  private seen = ''

  constructor(terrain: TerrainManager, course: CourseManager, economy: Economy, random: () => number = Math.random) {
    this.terrain = terrain
    this.course = course
    this.economy = economy
    this.nav = new Navigation(terrain, course)
    this.random = random
  }

  reset(): void {
    this.guests = []
    this.stats.clear()
    this.wants.clear()
    this.arrivals = 0
  }

  ratingOf(holeId: number): HoleRating {
    this.refresh()
    return this.ratings.get(holeId) ?? { quality: 0, tip: '' }
  }

  statsOf(id: number): PlaceStats {
    let s = this.stats.get(id)
    if (!s) this.stats.set(id, (s = { inUse: 0, visits: 0, income: 0, lastVisits: 0, lastIncome: 0 }))
    return s
  }

  get rooms(): { total: number; taken: number } {
    let total = 0
    let taken = 0
    for (const o of this.places('rooms')) {
      total += OBJECT_DEFS[o.type].building!.capacity
      taken += this.statsOf(o.id).inUse
    }
    return { total, taken }
  }

  /** Expected arrivals per day. */
  get demand(): number {
    if (!this.clubhouse()) return 0
    this.refresh()
    let draw = 0
    for (const o of this.course.objects.values()) draw += OBJECT_DEFS[o.type].building?.draw ?? 0
    for (const h of this.course.holes) draw += 3 + (this.ratingOf(h.id).quality / 100) * 9
    draw += Math.min(12, this.economy.state.prestige / 10)
    return draw * (0.35 + (this.economy.state.rating / 100) * 1.3)
  }

  endDay(): void {
    // Overnight guests settle up each day.
    for (const g of this.guests) {
      const room = this.course.objects.get(g.roomId)
      if (!room) continue
      const price = this.economy.priceOf('rooms', OBJECT_DEFS[room.type].building!.price)
      this.economy.earn('rooms', price)
      const s = this.statsOf(room.id)
      s.visits++
      s.income += price
    }
    for (const s of this.stats.values()) {
      s.lastVisits = s.visits
      s.lastIncome = s.income
      s.visits = s.income = 0
    }
    for (const [want, n] of this.wants) {
      if (n < 1) this.wants.delete(want)
      else this.wants.set(want, n * 0.6)
    }
  }

  /** Call once per rendered frame, before any steps. The time in ms paces route updates. */
  beginFrame(now: number): void {
    this.now = now
    this.nav.beginFrame()
    this.refresh()
  }

  step(dt: number): void {
    this.arrivals += (this.demand * dt) / DAY_SECONDS
    while (this.arrivals >= 1) {
      this.arrivals--
      if (this.guests.length < MAX_GUESTS) this.arrive()
    }
    for (const g of this.guests) this.update(g, dt)
    this.guests = this.guests.filter((g) => g.activity !== 'leave' || g.timer >= 0)
  }

  // ---- World lookups ----

  private refresh(): void {
    const version = `${this.terrain.heightVersion}/${this.terrain.surfaceVersion}/${this.course.version}`
    if (version === this.seen) return
    this.seen = version
    this.ratings = new Map(this.course.holes.map((h) => [h.id, rateHole(h, this.terrain, this.course)]))
    this.scenery.fill(0)
    for (const o of this.course.objects.values()) {
      const joy = OBJECT_DEFS[o.type].scenery
      if (!joy) continue
      const c = this.course.centerOf(o)
      for (let z = Math.max(0, Math.floor(c.z - SCENERY_RADIUS)); z <= Math.min(GRID - 1, c.z + SCENERY_RADIUS); z++) {
        for (let x = Math.max(0, Math.floor(c.x - SCENERY_RADIUS)); x <= Math.min(GRID - 1, c.x + SCENERY_RADIUS); x++) {
          this.scenery[z * GRID + x] = Math.min(20, this.scenery[z * GRID + x] + joy)
        }
      }
    }
    for (const id of this.stats.keys()) {
      if (!this.course.objects.has(id) && !this.ratings.has(id)) this.stats.delete(id)
    }
  }

  private clubhouse(): PlacedObject | undefined {
    for (const o of this.course.objects.values()) if (o.type === 'clubhouse') return o
    return undefined
  }

  private places(category: Category): PlacedObject[] {
    return [...this.course.objects.values()].filter((o) => OBJECT_DEFS[o.type].building?.category === category)
  }

  private complain(want: string): void {
    this.wants.set(want, (this.wants.get(want) ?? 0) + 1)
  }

  // ---- A guest's visit ----

  private arrive(): void {
    const club = this.clubhouse()
    if (!club) return
    const r = this.random
    const door = this.course.rectOf(club)
    const x = door.x + door.w / 2
    const z = door.z + door.d - 0.3
    const guest: Guest = {
      id: this.nextId++,
      x,
      z,
      shownX: x,
      shownZ: z,
      heading: Math.PI / 2,
      visible: true,
      moving: false,
      activity: 'idle',
      satisfaction: 55,
      wallet: 250 + r() * 650,
      timer: r(),
      tripTime: 0,
      outingsLeft: 3 + Math.floor(r() * 3),
      interest: { golf: r() < 0.7 ? 3 : 0.4, food: 1.2, shop: 0.5, leisure: 0.5 + r() * 1.2 },
      visited: new Set(),
      targetId: -1,
      roomId: -1,
      sceneryJoy: 0,
    }
    if (r() < 0.5) this.bookRoom(guest)
    this.guests.push(guest)
  }

  private bookRoom(g: Guest): void {
    const hotels = this.places('rooms')
    if (!hotels.length) {
      g.satisfaction -= 2
      return this.complain('somewhere to stay the night')
    }
    const free = hotels.filter((o) => this.statsOf(o.id).inUse < OBJECT_DEFS[o.type].building!.capacity)
    if (!free.length) return this.complain('more hotel rooms')
    const room = free[Math.floor(this.random() * free.length)]
    if (!this.pay(g, room, 'rooms', OBJECT_DEFS[room.type].building!.price)) return
    this.statsOf(room.id).inUse++
    g.roomId = room.id
    g.outingsLeft += 4
    g.wallet += 350
    g.satisfaction += 6
  }

  /** Charge a guest unless the price puts them off. */
  private pay(g: Guest, place: { id: number } & Partial<PlacedObject>, category: Category, base: number): boolean {
    const level = this.economy.state.prices[category]
    const price = this.economy.priceOf(category, base)
    if (this.random() > 1.95 - level * 0.95) {
      g.satisfaction -= 4
      this.complain(category === 'golf' ? 'cheaper green fees' : category === 'rooms' ? 'cheaper rooms' : category === 'food' ? 'cheaper food' : 'lower prices for extras')
      return false
    }
    if (g.wallet < price) return false
    g.wallet -= price
    g.satisfaction += (1 - level) * 7
    this.economy.earn(category, price)
    const s = this.statsOf(place.id)
    s.visits++
    s.income += price
    this.onSale({ x: g.shownX, z: g.shownZ, amount: price })
    return true
  }

  private update(g: Guest, dt: number): void {
    g.timer -= dt
    g.moving = false
    switch (g.activity) {
      case 'idle':
        if (g.timer <= 0) this.choose(g)
        return
      case 'walk':
        return this.walkToPlace(g, dt)
      case 'use':
        if (g.timer <= 0) this.finishVisit(g)
        return
      case 'tee':
        if (g.timer <= 0) g.activity = 'fairway'
        return
      case 'fairway':
        return this.walkToPin(g, dt)
      case 'putt':
        if (g.timer <= 0) this.finishHole(g)
        return
      case 'leave': {
        const club = this.clubhouse()
        if (!club || this.walk(g, this.course.rectOf(club), dt) !== 'walking') this.depart(g)
      }
    }
  }

  private choose(g: Guest): void {
    g.timer = 0.6 + this.random()
    if (g.outingsLeft <= 0) return this.goHome(g)
    const total = g.interest.golf + g.interest.food + g.interest.shop + g.interest.leisure
    if (total < 0.3) return this.goHome(g)
    let roll = this.random() * total
    let category: Outing = 'food'
    for (const c of ['golf', 'food', 'shop', 'leisure'] as const) {
      roll -= g.interest[c]
      if (roll <= 0) {
        category = c
        break
      }
    }
    if (category === 'golf') this.chooseHole(g)
    else this.choosePlace(g, category)
  }

  private chooseHole(g: Guest): void {
    const { holes } = this.course
    const fresh = holes.filter((h) => !g.visited.has(h.id))
    if (!fresh.length) {
      if (!holes.length || (g.interest.golf > 1 && holes.length < 9)) {
        this.complain(holes.length ? 'more golf holes' : 'a golf hole to play')
        g.satisfaction -= holes.length ? 1 : 6
      }
      g.interest.golf = 0
      return
    }
    const hole = fresh.find((h) => this.statsOf(h.id).inUse < GOLFERS_PER_HOLE)
    if (!hole) {
      g.satisfaction -= 0.7
      g.interest.golf *= 0.6
      return this.complain('shorter waits to tee off')
    }
    this.setOff(g, hole.id)
  }

  private choosePlace(g: Guest, category: Exclude<Outing, 'golf'>): void {
    const all = this.places(category)
    // Drinks at the clubhouse do for a while, but guests want a proper place to eat.
    if (category === 'food' && all.every((o) => o.type === 'clubhouse') && this.random() < 0.4) {
      this.complain('a restaurant or bar')
      g.satisfaction -= 1.5
    }
    const fresh = all.filter((o) => category === 'food' || !g.visited.has(o.id))
    if (!fresh.length) {
      if (!all.length) {
        this.complain(category === 'shop' ? 'a pro shop' : 'a pool, tennis or a spa')
        g.satisfaction -= 2.5
      }
      g.interest[category] = 0
      return
    }
    const open = fresh.filter((o) => this.statsOf(o.id).inUse < OBJECT_DEFS[o.type].building!.capacity)
    if (!open.length) {
      g.satisfaction -= 0.7
      g.interest[category] *= 0.6
      return this.complain(`more room at the ${OBJECT_DEFS[fresh[0].type].name}`)
    }
    const appeal = (o: PlacedObject) => {
      const c = this.course.centerOf(o)
      const novelty = g.visited.has(o.id) ? 0.3 : 1
      return ((novelty * (30 + OBJECT_DEFS[o.type].building!.price)) / (12 + Math.hypot(c.x - g.x, c.z - g.z))) * (0.6 + this.random())
    }
    this.setOff(g, open.reduce((a, b) => (appeal(b) > appeal(a) ? b : a)).id)
  }

  private setOff(g: Guest, id: number): void {
    // The spot is held from the moment a guest sets off, so nobody walks to a full place.
    this.statsOf(id).inUse++
    g.targetId = id
    g.activity = 'walk'
    g.tripTime = 0
  }

  private walkToPlace(g: Guest, dt: number): void {
    const hole = this.course.holes.find((h) => h.id === g.targetId)
    const place = this.course.objects.get(hole ? hole.teeId : g.targetId)
    if (!place) return this.abandon(g)
    const progress = this.walk(g, this.course.rectOf(place), dt)
    if (progress === 'walking') return
    if (progress === 'stuck') {
      this.complain(`a way to reach ${hole ? 'the golf holes' : `the ${OBJECT_DEFS[place.type].name}`}`)
      g.satisfaction -= 5
      g.outingsLeft--
      g.visited.add(g.targetId)
      return this.abandon(g)
    }

    g.outingsLeft--
    g.visited.add(g.targetId)
    if (hole) {
      if (!this.pay(g, hole, 'golf', greenFee(this.ratingOf(hole.id).quality))) {
        g.interest.golf = 0
        return this.abandon(g)
      }
      const c = this.course.centerOf(place)
      const pin = this.course.objects.get(hole.pinId)
      if (pin) g.heading = Math.atan2(pin.z - place.z, pin.x - place.x)
      g.shownX = c.x
      g.shownZ = c.z
      g.activity = 'tee'
      g.timer = 2.5
      return
    }
    const def = OBJECT_DEFS[place.type].building!
    if (!this.pay(g, place, def.category, def.price)) {
      if (def.category in g.interest) g.interest[def.category as Outing] *= 0.3
      return this.abandon(g)
    }
    g.activity = 'use'
    g.timer = def.stay * (0.8 + this.random() * 0.4)
    if (def.openAir) {
      const rect = this.course.rectOf(place)
      g.shownX = rect.x + 0.4 + this.random() * (rect.w - 0.8)
      g.shownZ = rect.z + 0.4 + this.random() * (rect.d - 0.8)
    } else {
      g.visible = false
    }
  }

  private finishVisit(g: Guest): void {
    const place = this.course.objects.get(g.targetId)
    if (place) {
      const def = OBJECT_DEFS[place.type].building!
      g.satisfaction += 3 + Math.min(5, def.price / 18)
      if (def.category in g.interest) g.interest[def.category as Outing] *= 0.5
    }
    this.abandon(g)
  }

  private walkToPin(g: Guest, dt: number): void {
    const hole = this.course.holes.find((h) => h.id === g.targetId)
    const pin = hole && this.course.objects.get(hole.pinId)
    if (!pin) return this.abandon(g)
    const progress = this.walk(g, this.course.rectOf(pin), dt)
    if (progress === 'walking') return
    if (progress === 'stuck') return this.finishHole(g)
    g.activity = 'putt'
    g.timer = 2.5
  }

  private finishHole(g: Guest): void {
    g.satisfaction += (this.ratingOf(g.targetId).quality - 35) / 7
    this.abandon(g)
  }

  /** Free the held spot and go back to choosing. */
  private abandon(g: Guest): void {
    const s = this.stats.get(g.targetId)
    if (s) s.inUse = Math.max(0, s.inUse - 1)
    g.targetId = -1
    g.visible = true
    g.shownX = g.x
    g.shownZ = g.z
    g.activity = 'idle'
    g.timer = 0.4 + this.random()
  }

  private goHome(g: Guest): void {
    g.activity = 'leave'
    g.timer = Infinity
    g.tripTime = 0
  }

  private depart(g: Guest): void {
    const s = this.stats.get(g.roomId)
    if (s) s.inUse = Math.max(0, s.inUse - 1)
    this.economy.review(Math.max(0, Math.min(100, g.satisfaction)))
    g.activity = 'leave'
    g.timer = -1
  }

  private walk(g: Guest, rect: TileRect, dt: number): 'walking' | 'arrived' | 'stuck' {
    g.tripTime += dt
    const distance = this.nav.to(rect, this.now)
    if (!distance) return 'walking'
    const tile = { x: Math.floor(g.x), z: Math.floor(g.z) }
    const left = distance[tile.z * GRID + tile.x]
    if (left === 0) return 'arrived'
    const next = left < Infinity && g.tripTime < TRIP_TIMEOUT ? this.nav.next(distance, tile) : null
    if (!next) return 'stuck'

    // A fixed offset per guest keeps crowds from walking in single file.
    const dx = next.x + 0.3 + ((g.id * 0.618) % 1) * 0.4 - g.x
    const dz = next.z + 0.3 + ((g.id * 0.383) % 1) * 0.4 - g.z
    const length = Math.hypot(dx, dz) || 1
    const paved = this.nav.isPaved(tile)
    const step = Math.min(length, (paved ? PAVED_SPEED : WALK_SPEED) * dt)
    g.x += (dx / length) * step
    g.z += (dz / length) * step
    g.shownX = g.x
    g.shownZ = g.z
    g.heading = Math.atan2(dz, dx)
    g.moving = true
    g.satisfaction -= step * (paved ? 0.02 : 0.07)
    if (g.sceneryJoy < 14) {
      const joy = this.scenery[tile.z * GRID + tile.x] * step * 0.05
      g.sceneryJoy += joy
      g.satisfaction += joy
    }
    return 'walking'
  }
}

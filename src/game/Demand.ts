import type { Dept, Part } from './catalog'

/** What guests came up short of: a side of the estate, or golf holes. Activities are counted by department. */
export type NeedKey = 'stay' | 'dine' | 'shop' | 'holes' | `play/${Dept}` | `service/${Dept}`

/** Guests turned away before a shortage is worth showing. */
const WORTH_SHOWING = 3
/** Guests turned away, or left with nothing, before the player is told. */
const WORTH_TELLING = 6
const LEFT_OUT = 3
/** Days before saying the same thing again, and between any two messages. */
const REPEAT_AFTER = 3
const SPACING = 0.25

/** Whether a guest found somewhere else instead. */
type Outcome = 'elsewhere' | 'nothing'

interface Tally {
  /** Room there was for guests when they were turned away. */
  room: number
  guests: Map<number, Outcome>
  /** How often each full place was somebody's first choice. */
  places: Map<number, number>
}

export interface Shortage {
  key: NeedKey
  /** Today and yesterday together. */
  guests: number
  leftOut: number
  /** The full place asked for most, or null where there was none. */
  placeId: number | null
  /** More than one place was full. */
  several: boolean
  title: string
  detail: string
  /** Where in the build tools to find an answer. */
  dept: Dept
  part: Part | null
}

/** Counts guests who could not get what they came for, so the player knows what to build. */
export class Demand {
  private today = new Map<NeedKey, Tally>()
  private yesterday = new Map<NeedKey, Tally>()
  private told = new Map<NeedKey, number>()
  private lastTold = -Infinity
  private looked = -1

  reset(): void {
    this.today.clear()
    this.yesterday.clear()
    this.told.clear()
    this.lastTold = -Infinity
  }

  endDay(): void {
    this.yesterday = this.today
    this.today = new Map()
  }

  /** Count a guest once a day for each need. Returns whether this is news. */
  note(key: NeedKey, guestId: number, outcome: Outcome, room: number, placeId?: number): boolean {
    let tally = this.today.get(key)
    // More has opened since, so start counting afresh.
    if ((tally ?? this.yesterday.get(key) ?? { room }).room < room) {
      this.yesterday.delete(key)
      this.told.delete(key)
      tally = undefined
    }
    if (!tally) this.today.set(key, (tally = { room, guests: new Map(), places: new Map() }))
    const before = tally.guests.get(guestId)
    if (before === outcome || before === 'nothing') return false
    tally.guests.set(guestId, outcome)
    if (placeId !== undefined && !before) tally.places.set(placeId, (tally.places.get(placeId) ?? 0) + 1)
    return true
  }

  /** The worst shortages first. Those with more room built or on the way are left out. */
  list(roomPlanned: (key: NeedKey) => number): { key: NeedKey; guests: number; leftOut: number; places: number[] }[] {
    const needs = [...new Set([...this.today.keys(), ...this.yesterday.keys()])].flatMap((key) => {
      const tallies = [this.today.get(key), this.yesterday.get(key)].filter((t) => t !== undefined)
      if (tallies.some((t) => roomPlanned(key) > t.room)) return []
      const outcomes = tallies.flatMap((t) => [...t.guests.values()])
      if (outcomes.length < WORTH_SHOWING) return []
      const places = new Map<number, number>()
      for (const t of tallies) for (const [id, n] of t.places) places.set(id, (places.get(id) ?? 0) + n)
      return [{ key, guests: outcomes.length, leftOut: outcomes.filter((o) => o === 'nothing').length, places: [...places].sort((a, b) => b[1] - a[1]).map(([id]) => id) }]
    })
    return needs.sort((a, b) => b.guests + b.leftOut * 2 - (a.guests + a.leftOut * 2))
  }

  /** Whether it is time to look again: once an hour, and not soon after the last message. */
  due(time: number): boolean {
    const hour = Math.floor(time * 24)
    if (hour === this.looked || time - this.lastTold < SPACING) return false
    this.looked = hour
    return true
  }

  /** The next shortage to tell the player about, or null. Asking counts as telling. */
  tell(needs: Shortage[], time: number): Shortage | null {
    const need = needs.find((n) => (n.guests >= WORTH_TELLING || n.leftOut >= LEFT_OUT) && time - (this.told.get(n.key) ?? -Infinity) >= REPEAT_AFTER)
    if (!need) return null
    this.told.set(need.key, time)
    this.lastTold = time
    return need
  }
}

const PLAY: Record<Dept, [more: string, first: string]> = {
  golf: ['More golf activities', 'Golf activities'],
  resort: ['More pools and spas', 'A pool or a spa'],
  marina: ['More to do on the water', 'Something to do on the water'],
  racket: ['More courts', 'A court to play on'],
  beach: ['More to do on the beach', 'Something to do on the beach'],
  hunting: ['More hunting', 'A hunting stand or blind'],
  farm: ['More to do on the farm', 'Something to do on the farm'],
}

export function titleOf(key: NeedKey, any: boolean): string {
  switch (key) {
    case 'stay': return any ? 'More rooms' : 'Somewhere to stay'
    case 'dine': return any ? 'More food and drink' : 'Somewhere to eat'
    case 'shop': return any ? 'More shops' : 'A shop'
    case 'holes': return any ? 'More golf holes' : 'A golf hole'
  }
  const [part, dept] = key.split('/') as [Part, Dept]
  return part === 'service' ? 'More services' : PLAY[dept][any ? 0 : 1]
}

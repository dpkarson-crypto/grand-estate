import { DEPTS, DEPT_NAMES, PARTS, catalogEntry } from './catalog'
import type { Dept, Effect, Part } from './catalog'
import { effectAt, placeOf } from './levels'
import type { ObjectType } from './types'

/** What the service buildings add up to, and how complete each department is. */

type Plain = Exclude<Effect['kind'], 'draw' | 'fee' | 'care'>

export interface Boost extends Record<Plain, number> {
  /** Extra arrivals, takings and care by department, as shares. */
  draw: Record<Dept, number>
  fee: Record<Dept, number>
  care: Record<Dept, number>
  /** The sides each department has open. */
  parts: Record<Dept, Part[]>
}

const each = <T>(make: () => T): Record<Dept, T> => Object.fromEntries(DEPTS.map((d) => [d, make()])) as Record<Dept, T>
export const noBoost = (): Boost => ({ draw: each(() => 0), fee: each(() => 0), care: each(() => 0), parts: each(() => []), habitat: 0, luck: 0, boats: 0, wages: 0, upkeep: 0, works: 0, calm: 0, store: 0, welcome: 0, supply: 0, crowd: 0 })

/** No amount of building goes past these. */
const LIMITS: Record<Effect['kind'], number> = { draw: 0.8, fee: 0.6, care: 0.6, habitat: 35, luck: 0.35, boats: 0.8, wages: 0.3, upkeep: 0.25, works: 0.6, calm: 0.8, store: 5000, welcome: 14, supply: 0.25, crowd: 0.9 }
/** A department with housing, activities, food, shops and services draws more people and charges more. */
export const COMPLETE = { draw: 0.12, fee: 0.06 }

export function boostOf(places: Iterable<{ type: ObjectType; level: number }>): Boost {
  const out = noBoost()
  const seen = new Map<string, number>()
  const open = each(() => new Set<Part>())
  const list = [...places].sort((a, b) => b.level - a.level)
  for (const { type, level } of list) {
    const place = placeOf(type)
    if (place) open[place.dept].add(place.part)
    const effects = catalogEntry(type)?.effects
    if (!effects?.length) continue
    // A second one of the same kind helps half as much, and so on.
    const nth = seen.get(type) ?? 0
    seen.set(type, nth + 1)
    for (const e of effects) {
      const by = e.by * effectAt(level) * 0.5 ** nth
      if ('dept' in e) out[e.kind][e.dept] = Math.min(LIMITS[e.kind], out[e.kind][e.dept] + by)
      else out[e.kind] = Math.min(LIMITS[e.kind], out[e.kind] + by)
    }
  }
  for (const d of DEPTS) {
    out.parts[d] = PARTS.filter((p) => open[d].has(p))
    if (out.parts[d].length < PARTS.length) continue
    out.draw[d] += COMPLETE.draw
    out.fee[d] += COMPLETE.fee
  }
  return out
}

const percent = (n: number) => `${Math.round(n * 100)}%`

/** An effect in a few plain words, such as "Hunting takings +10%". */
export function effectText(e: Effect, level = 1): string {
  const by = e.by * effectAt(level)
  switch (e.kind) {
    case 'draw': return `${DEPT_NAMES[e.dept]} guests +${percent(by)}`
    case 'fee': return `${DEPT_NAMES[e.dept]} prices +${percent(by)}`
    case 'care': return `${DEPT_NAMES[e.dept]} wear −${percent(by)}`
    case 'habitat': return `Habitat +${Math.round(by)}`
    case 'luck': return `Hunting success +${percent(by)}`
    case 'boats': return `Visiting boats +${percent(by)}`
    case 'wages': return `Wages −${percent(by)}`
    case 'upkeep': return `Running costs −${percent(by)}`
    case 'works': return `Building time −${percent(by)}`
    case 'calm': return `Storm and accident risk −${percent(by)}`
    case 'store': return `Storage +${Math.round(by)}`
    case 'welcome': return `Mood on arrival +${Math.round(by)}`
    case 'supply': return `Supply prices −${percent(by)}`
    case 'crowd': return `Tournament crowds +${percent(by)}`
  }
}

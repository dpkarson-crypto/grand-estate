import { SEASON_DAYS } from './GameBalanceConfig'

/**
 * The weather, worked out from the clock alone. The same day always brings the same weather,
 * so nothing is saved and the forecast can be trusted.
 */

export type Sky = 'clear' | 'fair' | 'cloudy' | 'showers' | 'storm' | 'mist'
export const SKY_NAMES: Record<Sky, string> = { clear: 'Clear', fair: 'Fair', cloudy: 'Overcast', showers: 'Showers', storm: 'Storm', mist: 'Mist' }

export interface Weather {
  sky: Sky
  /** Share of the sky covered, 0 to 1. */
  cloud: number
  rain: number
  /** 0 to 1. */
  wind: number
  mist: number
  storm: number
}

const LOOKS: Record<Sky, Omit<Weather, 'sky'>> = {
  clear: { cloud: 0.12, rain: 0, wind: 0.2, mist: 0, storm: 0 },
  fair: { cloud: 0.42, rain: 0, wind: 0.35, mist: 0, storm: 0 },
  cloudy: { cloud: 0.85, rain: 0, wind: 0.45, mist: 0.08, storm: 0 },
  showers: { cloud: 0.9, rain: 0.55, wind: 0.55, mist: 0.15, storm: 0 },
  storm: { cloud: 1, rain: 1, wind: 1, mist: 0.25, storm: 1 },
  mist: { cloud: 0.6, rain: 0, wind: 0.08, mist: 0.9, storm: 0 },
}

/** Chances out of 100 in spring, summer, autumn and winter. */
const CHANCES: Record<Sky, [number, number, number, number]> = {
  clear: [26, 46, 24, 20], fair: [34, 34, 30, 28], cloudy: [16, 8, 19, 25], showers: [15, 6, 15, 15], storm: [3, 3, 7, 6], mist: [6, 3, 5, 6],
}
const SKIES = Object.keys(LOOKS) as Sky[]
/** Changes of weather in a day. */
const SPELLS = 4
/** Share of a spell spent turning into the next one. */
const TURNING = 0.22

/** A steady number from 0 to 1 for a whole number. */
export function chance(n: number, salt = 0): number {
  let h = Math.imul(Math.floor(n) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

export type Climate = Partial<Record<Sky, number>>

function skyOf(spell: number, climate: Climate): Sky {
  // Opening day is kind to new estates.
  if (spell < SPELLS * 1.5) return spell % 2 ? 'fair' : 'clear'
  const season = Math.floor(spell / SPELLS / SEASON_DAYS) % 4
  // Weather comes in runs, so half the time a spell carries on from the one before.
  let from = spell
  while (from > SPELLS * 1.5 && chance(from, 3) < 0.45) from--
  const odds = SKIES.map((sky) => CHANCES[sky][season] * (climate[sky] ?? 1))
  let roll = chance(from, 1) * odds.reduce((a, b) => a + b, 0)
  for (let i = 0; i < SKIES.length; i++) if ((roll -= odds[i]) < 0) return SKIES[i]
  return 'fair'
}

/** Time is in days since opening, with the hour as the fraction. */
export function weatherAt(time: number, climate: Climate = {}): Weather {
  const at = Math.max(0, time * SPELLS)
  const spell = Math.floor(at)
  const sky = skyOf(spell, climate)
  const t = Math.max(0, (at - spell - (1 - TURNING)) / TURNING)
  const [a, b] = [LOOKS[sky], LOOKS[skyOf(spell + 1, climate)]]
  const mix = (k: keyof typeof a) => a[k] + (b[k] - a[k]) * t * t * (3 - 2 * t)
  return { sky, cloud: mix('cloud'), rain: mix('rain'), wind: mix('wind'), mist: mix('mist'), storm: mix('storm') }
}

/** The worst of a day's opening hours, which is what people plan around. */
export function forecast(day: number, climate: Climate = {}): Sky {
  const rank: Sky[] = ['clear', 'fair', 'cloudy', 'mist', 'showers', 'storm']
  const hours = [1, 2].map((i) => skyOf(day * SPELLS + i, climate))
  return rank[Math.max(...hours.map((s) => rank.indexOf(s)))]
}

/** How inviting it is to be outdoors, about 1 on a fair day. */
export const outdoors = (w: Weather) => (1.08 - w.cloud * 0.16) * (1 - w.rain * 0.68) * (1 - w.mist * 0.25) * (1 - w.storm * 0.6)
/** Rain sends people indoors. */
export const indoors = (w: Weather) => 1 + w.rain * 0.35
/** How many still make the trip. */
export const turnout = (w: Weather) => 1 - w.rain * 0.22 - w.storm * 0.33 - w.mist * 0.08

import {
  AWARENESS_LIFT, CAMPAIGNS, CREDIT_SHARE, DUES, JOINING_FEE, LOAN_STEP, MAX_LOAN, MEMBERS_PER_PERK, PERKS, PROFIT_DAYS, SEASON_DAYS, SEASONS, WEEK,
} from './GameBalanceConfig'
import type { Audience } from './GameBalanceConfig'
import type { ObjectType } from './types'

/** The business side of the club: the calendar, members, advertising and credit. Plain functions over plain state. */

export const AUDIENCES = Object.keys(CAMPAIGNS) as Audience[]
export type Budget = 0 | 1 | 2

export interface ClubState {
  /** Paying members. Fractional, because people join and leave a little at a time. */
  members: number
  /** The most members ever. Joining fees are only paid above it. */
  peak: number
  /** Dues level. 1 is standard. */
  dues: number
  budget: Record<Audience, Budget>
  /** How well known the club is to each audience, 0 to 1. It builds and fades over days. */
  awareness: Record<Audience, number>
}

export const newClub = (): ClubState => ({
  members: 0, peak: 0, dues: 1, budget: { golf: 0, holiday: 0, sport: 0 }, awareness: { golf: 0, holiday: 0, sport: 0 },
})

/** What the grounds offer a member. */
export function perksOf(types: Iterable<ObjectType>, holes: number): number {
  let sum = holes
  for (const t of types) sum += PERKS[t] ?? 0
  return sum
}

/** How many members the club would settle at. Quality is the guest rating, 0 to 100. */
export function memberTarget(club: ClubState, perks: number, stars: number, rating: number): number {
  const value = 0.3 + ((stars - 1) / 4) * 1.4
  const price = Math.max(0, 1.9 - club.dues * 0.9)
  return perks * MEMBERS_PER_PERK * value * (0.4 + rating / 90) * price * (1 + club.awareness.golf * 0.25)
}

/** Move one day on. Returns the day's joining fees. */
export function clubDay(club: ClubState, perks: number, stars: number, rating: number): number {
  for (const a of AUDIENCES) club.awareness[a] += (club.budget[a] / 2 - club.awareness[a]) * 0.3
  club.members = Math.max(0, club.members + (memberTarget(club, perks, stars, rating) - club.members) * 0.2)
  const joined = Math.max(0, club.members - club.peak)
  club.peak += joined
  return joined * JOINING_FEE
}

export const duesPerDay = (club: ClubState) => club.members * DUES * club.dues
export const marketingPerDay = (club: ClubState) => AUDIENCES.reduce((sum, a) => sum + CAMPAIGNS[a].cost[club.budget[a]], 0)
export const lift = (club: ClubState, a: Audience) => 1 + club.awareness[a] * AWARENESS_LIFT

export function calendar(day: number): { weekday: string; season: string; week: number; pull: Record<Audience, number>; daysLeft: number } {
  const { name: weekday, pull: week } = WEEK[day % 7]
  const { name: season, pull } = SEASONS[Math.floor(day / SEASON_DAYS) % SEASONS.length]
  return { weekday, season, week, pull, daysLeft: SEASON_DAYS - (day % SEASON_DAYS) }
}

/** Buildings at resale value plus some days of average profit, before debt. */
export const enterpriseValue = (buildings: number, averageProfit: number) => buildings + Math.max(0, averageProfit) * PROFIT_DAYS

/** The bank lends more against a more valuable estate. */
export const creditLimit = (value: number) => Math.min(MAX_LOAN, Math.max(200_000, Math.floor((value * CREDIT_SHARE) / LOAN_STEP) * LOAN_STEP))

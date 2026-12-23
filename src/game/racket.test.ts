import { describe, expect, it } from 'vitest'
import { COURT_PLAY, RacketSimulator, WIN_AT } from './RacketSimulator'
import type { MatchEvent } from './RacketSimulator'
import { GATE_HALF, WaterSportsSimulator } from './WaterSportsSimulator'
import type { Gate } from './WaterSportsSimulator'
import type { CourtType } from './types'

function seeded(seed = 9): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647
}

/** Someone who holds the swing and lets go as the ball arrives, aiming away from the rival. */
function playMatch(type: CourtType, skill: number, seed: number, ability = 1) {
  const random = seeded(seed)
  const m = new RacketSimulator(type, skill, random)
  const seen: Record<string, number> = {}
  const rallies: number[] = []
  let t = 0
  while (m.phase !== 'over' && t < 1200) {
    const { ball: b, you } = m
    const aim = { u: m.court.half[0] * 0.75, v: (m.rival.v > 0 ? -1 : 1) * m.court.half[1] * 0.6 * ability }
    let right = 0
    let forward = 0
    if (m.phase === 'serve' && m.server === 'you') {
      m.press()
      if ((m.power ?? 0) > 0.7) m.release()
    } else if (m.phase === 'rally' && b.du < 0) {
      // Stand behind where the ball is heading.
      right = Math.abs(b.v - you.v) > 0.5 ? Math.sign(b.v - you.v) : 0
      if (b.bounces && b.u < you.u - 0.5) forward = -1
      else if (b.bounces && b.u > you.u + 1.5) forward = 1
      m.press()
      if (b.bounces && Math.hypot(b.u - you.u, b.v - you.v) < 1.9 && random() < 0.4 * ability) m.release()
    }
    for (const e of m.step(1 / 60, { right, forward, aim })) {
      seen[e] = (seen[e] ?? 0) + 1
      if (e === 'won' || e === 'lost') rallies.push(m.shots)
    }
    t += 1 / 60
  }
  return { m, seen, t, rally: rallies.reduce((a, b) => a + b, 0) / rallies.length }
}

describe('RacketSimulator', () => {
  const types = Object.keys(COURT_PLAY) as CourtType[]

  it('plays a full tiebreak to seven on every court', () => {
    for (const type of types) {
      const { m, t, rally } = playMatch(type, 0.5, 11)
      expect(m.phase).toBe('over')
      expect(Math.max(m.score.you, m.score.rival)).toBe(WIN_AT)
      expect(Math.min(m.score.you, m.score.rival)).toBeLessThan(WIN_AT)
      expect(t).toBeLessThan(600)
      expect(rally).toBeGreaterThan(2)
    }
  })

  it('is winnable against a club pro, and harder against a champion', () => {
    const wins = (skill: number) => Array.from({ length: 24 }, (_, i) => playMatch(types[i % 4], skill, 100 + i * 7).m.winner === 'you').filter(Boolean).length
    const [easy, hard] = [wins(0.3), wins(0.9)]
    expect(easy).toBeGreaterThan(15)
    expect(hard).toBeLessThan(easy)
    expect(hard).toBeGreaterThan(1)
  })

  it('bounces low and fast on grass, high and slow on clay', () => {
    const after = (type: CourtType) => {
      const m = new RacketSimulator(type, 0.5, seeded())
      m.press()
      for (let i = 0; i < 40; i++) m.step(1 / 60, { right: 0, forward: 0, aim: null })
      m.release()
      let bounced = false
      let peak = 0
      let pace = 0
      for (let i = 0; i < 400 && m.phase !== 'point'; i++) {
        const events: MatchEvent[] = m.step(1 / 60, { right: 0, forward: 0, aim: null })
        if (events.includes('bounce') && !bounced) {
          bounced = true
          pace = m.ball.du
        }
        if (bounced && m.ball.bounces === 1 && m.ball.du > 0) peak = Math.max(peak, m.ball.y)
      }
      return { peak, pace }
    }
    expect(after('tennisgrass').pace).toBeGreaterThan(after('tennis').pace)
    expect(after('tennis').pace).toBeGreaterThan(after('tennisclay').pace)
    expect(COURT_PLAY.tennisclay.bounce).toBeGreaterThan(COURT_PLAY.tennisgrass.bounce)
  })

  it('keeps padel balls live off the glass after a bounce', () => {
    const { seen } = playMatch('padel', 0.7, 5)
    expect(seen.glass).toBeGreaterThan(3)
    expect(playMatch('tennis', 0.7, 5).seen.glass).toBeUndefined()
  })
})

describe('WaterSportsSimulator', () => {
  const sea = { openAt: () => true }
  const gate = (x: number, z: number): Gate => ({ x, z, ax: 0, az: 1 })
  const ride = (ski: WaterSportsSimulator, seconds: number) => {
    const events: string[] = []
    for (let t = 0; t < seconds && !ski.finished; t += 1 / 60) {
      const g = ski.gates[ski.next]
      const want = g ? Math.atan2(g.z - ski.z, g.x - ski.x) : 0
      const off = Math.atan2(Math.sin(want - ski.heading), Math.cos(want - ski.heading))
      events.push(...ski.step(1 / 60, { steer: Math.max(-1, Math.min(1, off * 3)), throttle: 1, boost: true }))
    }
    return events
  }

  it('times a run through the gates in order and awards a medal', () => {
    const ski = new WaterSportsSimulator({ x: 0, z: 10, heading: 0 }, sea, [gate(8, 10), gate(18, 13), gate(28, 8), gate(38, 11)], [])
    expect(ride(ski, 40)).toEqual(['start', 'gate', 'gate', 'finish'])
    expect(ski.medal).toBe('gold')
  })

  it('does not count a gate ridden round the outside', () => {
    const ski = new WaterSportsSimulator({ x: 0, z: 10 + GATE_HALF + 0.5, heading: 0 }, sea, [gate(8, 10), gate(18, 10)], [])
    for (let i = 0; i < 60 * 4; i++) ski.step(1 / 60, { steer: 0, throttle: 1, boost: false })
    expect(ski.next).toBe(0)
  })

  it('flies off the low end of a ramp and stops against the back', () => {
    const ramp = { x: 10, z: 10, ux: 1, uz: 0 }
    const up = new WaterSportsSimulator({ x: 0, z: 10, heading: 0 }, sea, [], [ramp])
    const events: string[] = []
    let peak = 0
    for (let i = 0; i < 60 * 4; i++) {
      events.push(...up.step(1 / 60, { steer: 0, throttle: 1, boost: false }))
      peak = Math.max(peak, up.y)
    }
    expect(events).toEqual(['jump', 'land'])
    expect(peak).toBeGreaterThan(0.8)
    const back = new WaterSportsSimulator({ x: 20, z: 10, heading: Math.PI }, sea, [], [ramp])
    for (let i = 0; i < 60 * 4; i++) back.step(1 / 60, { steer: 0, throttle: 1, boost: false })
    expect(back.jumps).toBe(0)
    expect(back.x).toBeGreaterThan(10.5)
  })

  it('cannot be ridden ashore, and can back off again', () => {
    const ski = new WaterSportsSimulator({ x: 0, z: 0, heading: 0 }, { openAt: (x) => x < 5 }, [], [])
    for (let i = 0; i < 60 * 4; i++) ski.step(1 / 60, { steer: 0, throttle: 1, boost: false })
    expect(ski.x).toBeLessThan(5)
    for (let i = 0; i < 60 * 3; i++) ski.step(1 / 60, { steer: 0, throttle: -1, boost: false })
    expect(ski.x).toBeLessThan(4.5)
  })
})

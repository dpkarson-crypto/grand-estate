import { clamp, fbm, hash, noise, smoothstep } from './noise'
import type { Audience } from './GameBalanceConfig'
import { SMALL_GRID, oldLandform, shore, toSegment } from './OldLandforms'
import { GRID, Surface } from './types'
import type { TreeType } from './types'
import type { Sky } from './Weather'

/** The kinds of land a resort can start on. Everything here follows from a kind and a seed. */

export type TerrainKind = 'islands' | 'beach' | 'desert' | 'mountain' | 'lakes'

export interface Land {
  kind: TerrainKind
  seed: number
  /** Begun when maps were smaller, so its land keeps the shape it had then. */
  small?: true
}

export const sameLand = (a: Land, b: Land) => a.kind === b.kind && a.seed === b.seed && !a.small === !b.small

export interface TerrainDef {
  name: string
  /** What the land holds, for the picker. */
  about: string
  /** How playing there differs. */
  edge: string
  /** Untouched ground. */
  wild: Surface
  /** Height where snow begins. */
  snow: number
  /** How strongly cliffs show layers of rock. */
  strata: number
  cliff: string
  /** Colours that differ from the usual ones, by surface. */
  colors: Partial<Record<Surface, string>>
  /** Multiplies the colour of the water. */
  water: [number, number, number]
  /** Chance of each kind of weather, compared with the coast. */
  sky: Partial<Record<Sky, number>>
  /** Interest from each audience. */
  pull: Record<Audience, number>
  /** Cost of keeping turf, compared with the coast. */
  turf: number
}

export const TERRAINS: Record<TerrainKind, TerrainDef> = {
  islands: {
    name: 'Island Chain', about: 'Five islands and a ring of small cays, joined by sand bars, with a volcano and sheltered channels', edge: 'Deep water on every side, for marinas of any size',
    wild: Surface.Grass, snow: 99, strata: 0, cliff: '#5c4f3e', colors: {}, water: [1, 1, 1], sky: {}, pull: { golf: 1, holiday: 1, sport: 1 }, turf: 1,
  },
  beach: {
    name: 'Beach Coast', about: 'A long mainland beach with dunes, a river lagoon, a headland, inland hills and barrier islands', edge: 'Holiday guests +12%',
    wild: Surface.Grass, snow: 99, strata: 0.25, cliff: '#8f7a5a', colors: { [Surface.Grass]: '#6d7f45', [Surface.Beach]: '#e2d0ae' }, water: [1.1, 1.15, 1.08], sky: { clear: 1.2, storm: 0.8 }, pull: { golf: 1, holiday: 1.12, sport: 1 }, turf: 1.1,
  },
  desert: {
    name: 'Desert Flats', about: 'Wide level flats with a palm oasis and a warm gulf coast, and red table mountains in the top corners', edge: 'Rain is rare and golfers +12%, but turf costs 60% more to keep',
    wild: Surface.Dirt, snow: 99, strata: 1, cliff: '#8f5a3c', colors: { [Surface.Grass]: '#70823f', [Surface.Dirt]: '#b98f66', [Surface.Beach]: '#dbbf92', [Surface.Rough]: '#7a7440' }, water: [1.05, 1.2, 1.1],
    sky: { clear: 2.4, fair: 1.2, cloudy: 0.35, showers: 0.12, storm: 0.2, mist: 0.1 }, pull: { golf: 1.12, holiday: 1.04, sport: 0.9 }, turf: 1.6,
  },
  mountain: {
    name: 'Mountain Valley', about: 'A wide, level valley with pine woods and a deep fjord, and snow peaks in the top corners', edge: 'Hunting and sport guests +15%, but more cloud and rain',
    wild: Surface.Grass, snow: 9.9, strata: 0.3, cliff: '#6b6a68', colors: { [Surface.Grass]: '#5d7040', [Surface.Beach]: '#a39c8d', [Surface.Rough]: '#4a5c36', [Surface.Dirt]: '#7d7264' }, water: [0.75, 0.95, 1.05],
    sky: { clear: 0.7, cloudy: 1.4, showers: 1.75, storm: 1.3, mist: 1.8 }, pull: { golf: 0.98, holiday: 0.98, sport: 1.15 }, turf: 0.85,
  },
  lakes: {
    name: 'Lakes and Woods', about: 'Rolling parkland with five lakes, a wide river, oak groves and a ridge of hills', edge: 'The most open building land, and turf costs 20% less to keep',
    wild: Surface.Grass, snow: 99, strata: 0.1, cliff: '#5e5140', colors: { [Surface.Grass]: '#5f7a3c', [Surface.Beach]: '#b7a683' }, water: [0.8, 0.95, 0.75], sky: { showers: 1.15, mist: 1.3, storm: 0.8 }, pull: { golf: 1.05, holiday: 0.96, sport: 1.05 }, turf: 0.8,
  },
}
export const TERRAIN_KINDS = Object.keys(TERRAINS) as TerrainKind[]
export const DEFAULT_LAND: Land = { kind: 'islands', seed: 7 }

export interface Landform {
  /** Height of the untouched land at any point, on the map or beyond it. */
  height(x: number, z: number): number
  /** How green naturally dry land is here, 0 to 1. */
  lush(x: number, z: number): number
}

const MID = GRID / 2

export function landform(land: Land): Landform {
  if (land.small) {
    const old = oldLandform(land)
    const by = (GRID - SMALL_GRID) / 2
    const lush = (x: number, z: number) => old.lush(x - by, z - by)
    if (land.kind !== 'mountain' && land.kind !== 'desert') return { height: (x, z) => old.height(x - by, z - by), lush }
    // Round the old map its heights ease down into today's gentler country. Low ground and water carry on as they were.
    const today = landform({ kind: land.kind, seed: land.seed })
    return {
      lush,
      height(x, z) {
        const was = old.height(x - by, z - by)
        const out = Math.max(by - x, by - z, x - by - SMALL_GRID, z - by - SMALL_GRID)
        const share = smoothstep(1, 34, out) * smoothstep(0.1, 1.4, was)
        return share ? was + (today.height(x, z) - was) * share : was
      },
    }
  }
  const { kind, seed } = land
  /** Noise over patches about this many tiles across. */
  const n = (x: number, z: number, size: number, k: number) => fbm(x / size + 40, z / size + 40, seed + k * 101)
  const r = (k: number) => hash(k, 5, seed)
  const jitter = (k: number, by: number) => (r(k) - 0.5) * 2 * by
  const dry = () => 0
  /** Gentle ground with level stretches wide enough to build on. */
  const rolling = (x: number, z: number, most: number) => most * n(x, z, 22, 1) * (0.12 + 0.88 * smoothstep(0.46, 0.66, n(x, z, 60, 2)))
  /**
   * How far a point is inside the high country, in tiles. It fills the two top corners and carries on past them,
   * and closes in behind the open country between them, off the map.
   */
  const corners = (x: number, z: number, size: number) => {
    const down = Math.max(0, z) * 1.05
    const far = Math.min(Math.hypot(Math.max(0, x), down), Math.hypot(Math.max(0, GRID - x), down))
    return Math.max(size - far, -z - 28) + (n(x, z, 44, 3) - 0.5) * 46
  }

  if (kind === 'islands') {
    const isles = [
      { x: 126 + jitter(1, 9), z: 150 + jitter(2, 10), w: 98, d: 84, hill: 5, cone: 0 },
      { x: 282 + jitter(3, 8), z: 104 + jitter(4, 10), w: 58, d: 64, hill: 2, cone: 11 },
      { x: 256 + jitter(5, 9), z: 262 + jitter(6, 8), w: 78, d: 58, hill: 1, cone: 0 },
      { x: 90 + jitter(7, 8), z: 294 + jitter(8, 6), w: 54, d: 40, hill: 3, cone: 0 },
      { x: 196 + jitter(9, 8), z: 38 + jitter(10, 5), w: 30, d: 22, hill: 2, cone: 0 },
    ]
    const cays = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: MID + Math.cos(i * 0.785 + r(20 + i) * 0.7) * 146, z: MID + Math.sin(i * 0.785 + r(20 + i) * 0.7) * 146, size: 3 + r(30 + i) * 6 }))
    const [a, b, c, e] = isles
    return {
      lush: dry,
      height(x, z) {
        const wx = x + (n(x, z, 44, 3) - 0.5) * 52
        const wz = z + (n(x, z, 44, 4) - 0.5) * 52
        const rough = (n(x, z, 13, 5) - 0.5) * 15
        const out = Math.max(Math.abs(x - MID), Math.abs(z - MID))
        let best = -99
        let hill = 0
        for (const i of isles) {
          const d = (1 - Math.hypot((wx - i.x) / i.w, (wz - i.z) / i.d)) * Math.min(i.w, i.d) + rough
          if (d <= best) continue
          best = d
          const peak = Math.hypot(wx - i.x, wz - i.z)
          hill = i.hill * smoothstep(8, 40, d) * smoothstep(0.42, 0.78, n(x, z, 46, 6)) * 1.5
          // A volcano with a hollow at the top.
          if (i.cone) hill += i.cone * Math.max(0, 1 - peak / 36) ** 1.3 - 4 * Math.max(0, 1 - peak / 7)
        }
        for (const i of cays) best = Math.max(best, i.size - Math.hypot(x - i.x, z - i.z) + rough * 0.4)
        best -= smoothstep(MID - 14, MID - 2, out) * 90
        if (out > MID + 50) best = Math.max(best, (n(x, z, 70, 7) - 0.66) * 240 - 90 * smoothstep(MID + 110, MID + 50, out))
        const beach = 1 + 3.6 * noise(x / 11, z / 11, seed + 7)
        let h = shore(best, beach) + (best > 0 ? smoothstep(beach, beach + 9, best) * (0.25 + rolling(x, z, 1.8)) + hill : 0)
        // Sand bars, dry enough to walk along.
        const bend = (n(x, z, 28, 8) - 0.5) * 20
        const bar = Math.min(toSegment(x + bend, z + bend, a.x, a.z, b.x, b.z), toSegment(x + bend, z + bend, a.x, a.z, e.x, e.z), toSegment(x + bend, z + bend, b.x, b.z, c.x, c.z))
        if (bar < 7) h = Math.max(h, 0.42 - 3 * smoothstep(2.2, 7, bar))
        return h
      },
    }
  }

  if (kind === 'beach') {
    const phase = r(1) * 6.28
    const river = 106 + jitter(2, 20)
    const cape = 284 + jitter(3, 14)
    return {
      lush: dry,
      height(x, z) {
        const coast = 232 + 16 * Math.sin(x / 56 + phase) + (n(x, 0, 46, 3) - 0.5) * 36 + 44 * Math.exp(-(((x - cape) / 32) ** 2))
        let d = coast - z + (n(x, z, 12, 4) - 0.5) * 5
        const inland = d
        // The river runs from a lagoon down to the sea.
        const path = river + 13 * Math.sin(z / 29 + phase)
        const lagoon = 25 - Math.hypot((x - path) / 1.2, z - 146) + (n(x, z, 15, 5) - 0.5) * 16
        const wet = Math.max(lagoon, z > 146 ? 7.5 - Math.abs(x - path) + (n(x, z, 9, 6) - 0.5) * 3 : -99)
        d = Math.min(d, -wet)
        const spit = 8 - Math.abs(z - 316 - 7 * Math.sin(x / 40 + phase)) + (n(x + z * 0.4, z, 36, 7) - 0.56) * 70 + (n(x, z, 11, 8) - 0.5) * 7
        d = Math.max(d, Math.min(10, spit))
        const beach = 3.4 + 5 * noise(x / 20, z / 20, seed + 9)
        if (d < 0) return shore(d, beach)
        const dunes = 0.8 * smoothstep(4, 8, d) * smoothstep(20, 12, inland) * n(x, z, 8, 10)
        const plain = smoothstep(beach, beach + 10, d) * (0.3 + rolling(x, z, 1.5))
        const back = smoothstep(130, 235, inland) * smoothstep(0, 14, d) * (1 + 8 * n(x, z, 46, 11)) * 0.9
        const head = 6.5 * Math.exp(-(((x - cape) / 25) ** 2)) * smoothstep(6, 34, d) * smoothstep(82, 34, inland) * (0.6 + 0.5 * n(x, z, 20, 12))
        return shore(d, beach) + dunes + plain + back + head
      },
    }
  }

  if (kind === 'desert') {
    const oasis = { x: 238 + jitter(1, 12), z: 150 + jitter(2, 12) }
    const creek = 84 + jitter(3, 8)
    const phase = r(4) * 6.28
    const ring = (x: number, z: number) => Math.hypot((x - oasis.x) / 1.25, z - oasis.z) + (n(x, z, 11, 3) - 0.5) * 9
    return {
      lush: (x, z) => smoothstep(24, 17, ring(x, z)),
      height(x, z) {
        const coast = 300 + 13 * Math.sin(x / 50 + phase) + (n(x, 0, 42, 4) - 0.5) * 32
        // A creek winds in from the gulf to a lagoon, for a second waterfront well inland.
        const bend = creek + 14 * Math.sin(z / 24 + phase)
        const lagoon = 21 - Math.hypot((x - bend) / 1.3, z - 206) + (n(x, z, 15, 12) - 0.5) * 14
        const wet = Math.max(lagoon, z > 206 ? 9 - Math.abs(x - bend) + (n(x, z, 10, 13) - 0.5) * 4 : -99)
        const d = Math.min(coast - z + (n(x, z, 12, 5) - 0.5) * 5, -wet)
        const pond = 12 - ring(x, z)
        const beach = 2.6 + 4 * noise(x / 16, z / 16, seed + 6)
        if (d < 0) return shore(d, beach)
        if (pond > 0) return -1.05 * smoothstep(0, 5, pond)
        let h = shore(d, beach) + smoothstep(beach, beach + 12, d) * (0.35 + rolling(x, z, 0.7)) * smoothstep(0, 9, -pond)
        // Low dunes along both sides, with the middle left level.
        const side = smoothstep(112, 160, Math.abs(x - MID)) * smoothstep(12, 40, d)
        const wave = (x * 0.85 + z * 0.4 + (n(x, z, 30, 8) - 0.5) * 44) / 21
        const crest = wave - Math.floor(wave)
        h += side * 1.5 * (crest < 0.7 ? smoothstep(0, 0.7, crest) : smoothstep(1, 0.7, crest)) * (0.3 + n(x, z, 26, 9))
        // Table mountains in the top corners: broad flat tops with one or two tall walls below them.
        const up = corners(x, z, 146)
        if (up <= 0) return h
        const rise = up / 62 + (n(x, z, 50, 10) - 0.5) * 1.9
        const walls = 5.6 * smoothstep(0.55, 0.7, rise) + 5 * smoothstep(1.3, 1.45, rise)
        // Off the map the land is drawn more coarsely, so it rises in one long slope.
        const past = smoothstep(4, 40, Math.max(-x, -z, x - GRID))
        const high = walls + (10.6 * smoothstep(0.4, 1.8, rise) - walls) * past
        return h + smoothstep(0, 40, up) * 0.6 + high * smoothstep(4, 16, up) + smoothstep(190, 330, up) * 12 * n(x, z, 60, 11)
      },
    }
  }

  if (kind === 'mountain') {
    const phase = r(1) * 6.28
    const head = 196 + jitter(3, 12)
    const arm = 298 + jitter(4, 8)
    return {
      lush: dry,
      height(x, z) {
        // A fjord comes in from the south and ends short of the middle.
        const axis = 262 + 15 * Math.sin(z / 52 + phase) + jitter(2, 10)
        const across = Math.abs(x - axis) + (n(x, z, 16, 3) - 0.5) * 9
        const main = Math.min(13 + 9 * Math.exp(-(((z - head - 24) / 17) ** 2)) + smoothstep(330, 520, z) * 30 - across, (z - head) * 0.9 + (n(x, z, 12, 4) - 0.5) * 9)
        // A second arm turns west across the south of the valley and opens into a lake.
        const line = arm + 12 * Math.sin(x / 33 + phase)
        const west = 11 - Math.abs(z - line) + (n(x, z, 16, 13) - 0.5) * 8
        const lake = 25 - Math.hypot((x - 76) / 1.25, z - arm - 12 * Math.sin(76 / 33 + phase)) + (n(x, z, 17, 14) - 0.5) * 16
        const wet = Math.max(main, lake, x > 76 && x < axis ? west : -99)
        if (wet > 0) return shore(-wet, 1)
        // Broad sand at the head of the fjord and in coves along it, with room for a beach club.
        const beach = 1.4 + 6 * Math.exp(-(((z - head - 14) / 34) ** 2)) + 6 * smoothstep(0.5, 0.62, n(x, z, 34, 12))
        const floor = shore(-wet, beach) + smoothstep(beach, beach + 10, -wet) * (0.35 + rolling(x, z, 0.8))
        const up = corners(x, z, 162)
        if (up <= 0) return floor
        // Meadows first, then ridges that build towards the corner, with spurs running down from them.
        const crest = (size: number, k: number) => 1 - Math.abs(2 * n(x, z, size, k) - 1)
        const ridge = clamp(crest(52, 7) * 1.9 - 0.95, 0, 1)
        const spur = clamp(crest(19, 9) * 1.6 - 0.7, 0, 1)
        return floor + 2.2 * smoothstep(0, 48, up) + smoothstep(26, 96, up) * (1.2 + 7.4 * ridge + 2.6 * spur * (0.35 + 0.65 * ridge)) + smoothstep(190, 350, up) * (6 + 18 * n(x, z, 70, 8))
      },
    }
  }

  const phase = r(1) * 6.28
  const lakes = [
    { x: 236 + jitter(2, 12), z: 214 + jitter(3, 12), size: 36 },
    { x: 104 + jitter(4, 12), z: 98 + jitter(5, 12), size: 22 },
    { x: 284 + jitter(6, 12), z: 84 + jitter(7, 12), size: 20 },
    { x: 118 + jitter(8, 12), z: 304 + jitter(9, 8), size: 17 },
    { x: 322 + jitter(10, 8), z: 308 + jitter(11, 8), size: 14 },
  ]
  return {
    lush: dry,
    height(x, z) {
      const wander = (n(x, z, 18, 3) - 0.5) * 22
      let wet = -99
      for (const l of lakes) wet = Math.max(wet, l.size - Math.hypot((x - l.x) / 1.2, z - l.z) + wander)
      const [main] = lakes
      if (x < main.x) wet = Math.max(wet, 9.5 - Math.abs(z - main.z - 17 * Math.sin((x - main.x) / 42 + phase) + 17 * Math.sin(phase)) + wander * 0.2)
      const out = Math.max(Math.abs(x - MID), Math.abs(z - MID))
      if (out > MID + 20) wet = Math.max(wet, (n(x, z, 60, 4) - 0.68) * 150 - 60 * smoothstep(MID + 75, MID + 20, out))
      if (wet > 0) return shore(-wet, 1)
      const hills = smoothstep(0.46, 0.82, n(x, z, 66, 5) + 0.3 * smoothstep(120, 20, z) * smoothstep(130, 220, x)) * 6.5 * smoothstep(5, 38, -wet)
      // A bathing beach round one side of the largest lake, and sandy coves on the others.
      const beach = 0.9 + 6.5 * Math.exp(-((Math.hypot(x - main.x - 30, z - main.z - 22) / 34) ** 2)) + 5 * smoothstep(0.52, 0.64, n(x, z, 34, 12))
      return shore(-wet, beach) + smoothstep(beach, beach + 9, -wet) * (0.4 + rolling(x, z, 1.5)) + hills
    },
  }
}

/** The tree that grows at a spot, if any. The same rule fills the map and the country beyond it. */
export function treeAt(kind: TerrainKind, x: number, z: number, h: number, lush: number, grove: number, random: () => number): TreeType | null {
  // Woods grow in patches, thicker on high ground, with clearings between them.
  const wood = fbm(x / 9, z / 9, grove) + clamp((h - 1.5) * 0.06, 0, 0.14)
  const roll = random()
  const thick = (dense: number, edge: number, lone: number) => roll < (wood > 0.62 ? dense : wood > 0.56 ? edge : lone)
  const fringe = () => h > 0.12 && h < 0.6 && roll < (fbm(x / 6, z / 6, grove + 9) > 0.52 ? 0.2 : 0.02)
  if (kind === 'islands') return h > 0.6 ? (thick(0.5, 0.12, 0.006) ? (h < 1.5 && fbm(x / 12, z / 12, grove + 3) > 0.5 ? 'palm' : 'pine') : null) : fringe() ? 'palm' : null
  if (kind === 'beach') return h > 0.75 ? (thick(0.4, 0.1, 0.008) ? (h > 3 ? 'pine' : h < 1.1 ? 'palm' : 'oak') : null) : fringe() ? 'palm' : null
  if (kind === 'desert') {
    if (lush > 0.15 && h > 0.05) return roll < lush * 0.34 ? 'palm' : null
    if (h < 0.5) return h > 0.15 && roll < 0.012 ? 'palm' : null
    return h < 4.5 && roll < (wood > 0.6 ? 0.055 : 0.007) ? 'cactus' : null
  }
  // The valley floor is mostly meadow, with the thick woods on the slopes above it.
  if (kind === 'mountain' && h < 1.5) return h > 0.4 && thick(0.42, 0.07, 0.004) ? 'pine' : null
  if (kind === 'mountain') return h > 0.4 && h < 7.8 && roll < (wood > 0.55 ? 0.52 : wood > 0.49 ? 0.14 : 0.008) ? 'pine' : null
  return h > 0.4 && thick(0.46, 0.13, 0.012) ? (h > 3.4 || fbm(x / 14, z / 14, grove + 5) > 0.6 ? 'pine' : 'oak') : null
}

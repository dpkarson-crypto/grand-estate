import { clamp, fbm, hash, noise, smoothstep } from './noise'
import type { Audience } from './GameBalanceConfig'
import { GRID, Surface } from './types'
import type { TreeType } from './types'
import type { Sky } from './Weather'

/** The kinds of land a resort can start on. Everything here follows from a kind and a seed. */

export type TerrainKind = 'islands' | 'beach' | 'desert' | 'mountain' | 'lakes'

export interface Land {
  kind: TerrainKind
  seed: number
}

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
    name: 'Island Chain', about: 'Four large islands and small cays, joined by sand bars, with a volcano and sheltered channels', edge: 'Deep water on every side, for marinas of any size',
    wild: Surface.Grass, snow: 99, strata: 0, cliff: '#5c4f3e', colors: {}, water: [1, 1, 1], sky: {}, pull: { golf: 1, holiday: 1, sport: 1 }, turf: 1,
  },
  beach: {
    name: 'Beach Coast', about: 'A long mainland beach with dunes, a river lagoon, a headland, inland hills and barrier islands', edge: 'Holiday guests +12%',
    wild: Surface.Grass, snow: 99, strata: 0.25, cliff: '#8f7a5a', colors: { [Surface.Grass]: '#6d7f45', [Surface.Beach]: '#e2d0ae' }, water: [1.1, 1.15, 1.08], sky: { clear: 1.2, storm: 0.8 }, pull: { golf: 1, holiday: 1.12, sport: 1 }, turf: 1.1,
  },
  desert: {
    name: 'Desert Canyon', about: 'Red mesas, a dune sea, a dry riverbed, a palm oasis and a warm gulf coast', edge: 'Rain is rare and golfers +12%, but turf costs 60% more to keep',
    wild: Surface.Dirt, snow: 99, strata: 1, cliff: '#8f5a3c', colors: { [Surface.Grass]: '#70823f', [Surface.Dirt]: '#b98f66', [Surface.Beach]: '#dbbf92', [Surface.Rough]: '#7a7440' }, water: [1.05, 1.2, 1.1],
    sky: { clear: 2.4, fair: 1.2, cloudy: 0.35, showers: 0.12, storm: 0.2, mist: 0.1 }, pull: { golf: 1.12, holiday: 1.04, sport: 0.9 }, turf: 1.6,
  },
  mountain: {
    name: 'Mountain Valley', about: 'Snow peaks around a valley, a deep fjord, high meadows and pine forest', edge: 'Hunting and sport guests +15%, but more cloud and rain',
    wild: Surface.Grass, snow: 9.4, strata: 0.3, cliff: '#6b6a68', colors: { [Surface.Grass]: '#5d7040', [Surface.Beach]: '#a39c8d', [Surface.Rough]: '#4a5c36', [Surface.Dirt]: '#7d7264' }, water: [0.75, 0.95, 1.05],
    sky: { clear: 0.7, cloudy: 1.4, showers: 1.75, storm: 1.3, mist: 1.8 }, pull: { golf: 0.98, holiday: 0.98, sport: 1.15 }, turf: 0.85,
  },
  lakes: {
    name: 'Lakes and Woods', about: 'Rolling parkland with four lakes, a wide river, oak groves and a ridge of hills', edge: 'The most open building land, and turf costs 20% less to keep',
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

/** Sea bed or beach by distance from the shore in tiles, positive inland. */
const shore = (d: number, beach: number) => (d < 0 ? -0.55 * smoothstep(0, 2.2, -d) - 2.05 * smoothstep(1.7, 8, -d) : 0.3 * Math.min(1, d / beach))

/** How far a point is from a line between two others. */
function toSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1)
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)
}

export function landform({ kind, seed }: Land): Landform {
  /** Noise over patches about this many tiles across. */
  const n = (x: number, z: number, size: number, k: number) => fbm(x / size + 40, z / size + 40, seed + k * 101)
  const r = (k: number) => hash(k, 5, seed)
  const jitter = (k: number, by: number) => (r(k) - 0.5) * 2 * by
  const dry = () => 0
  /** Gentle ground with level stretches wide enough to build on. */
  const rolling = (x: number, z: number, most: number) => most * n(x, z, 13, 1) * (0.18 + 0.82 * smoothstep(0.44, 0.62, n(x, z, 34, 2)))

  if (kind === 'islands') {
    const isles = [
      { x: 56 + jitter(1, 4), z: 66 + jitter(2, 5), w: 45, d: 40, hill: 5, cone: 0 },
      { x: 124 + jitter(3, 4), z: 46 + jitter(4, 5), w: 27, d: 31, hill: 1.5, cone: 10 },
      { x: 114 + jitter(5, 4), z: 116 + jitter(6, 4), w: 35, d: 27, hill: 0.5, cone: 0 },
      { x: 42 + jitter(7, 4), z: 131 + jitter(8, 3), w: 25, d: 19, hill: 3, cone: 0 },
    ]
    const cays = [0, 1, 2, 3].map((i) => ({ x: 80 + Math.cos(i * 1.57 + r(20 + i)) * 62, z: 80 + Math.sin(i * 1.57 + r(20 + i)) * 62, size: 2 + r(30 + i) * 4 }))
    const [a, b, c, e] = isles
    return {
      lush: dry,
      height(x, z) {
        const wx = x + (n(x, z, 22, 3) - 0.5) * 26
        const wz = z + (n(x, z, 22, 4) - 0.5) * 26
        const rough = (n(x, z, 9, 5) - 0.5) * 11
        const out = Math.max(Math.abs(x - MID), Math.abs(z - MID))
        let best = -99
        let hill = 0
        for (const i of isles) {
          const far = Math.hypot((wx - i.x) / i.w, (wz - i.z) / i.d)
          const d = (1 - far) * Math.min(i.w, i.d) + rough
          if (d <= best) continue
          best = d
          const peak = Math.hypot(wx - i.x, wz - i.z)
          hill = i.hill * smoothstep(5, 20, d) * smoothstep(0.35, 0.75, n(x, z, 24, 6)) * 1.5
          // A volcano with a hollow at the top.
          if (i.cone) hill += i.cone * Math.max(0, 1 - peak / 20) ** 1.3 - 4 * Math.max(0, 1 - peak / 5)
        }
        for (const i of cays) best = Math.max(best, i.size - Math.hypot(x - i.x, z - i.z) + rough * 0.4)
        best -= smoothstep(71, 79, out) * 45
        if (out > 115) best = Math.max(best, (n(x, z, 45, 7) - 0.66) * 170 - 60 * smoothstep(150, 115, out))
        const beach = 0.8 + 3.2 * noise(x / 8, z / 8, seed + 7)
        let h = shore(best, beach) + (best > 0 ? smoothstep(beach, beach + 8, best) * (0.25 + rolling(x, z, 2)) + hill : 0)
        // Sand bars, dry enough to walk along.
        const bend = (n(x, z, 16, 8) - 0.5) * 9
        const bar = Math.min(toSegment(x + bend, z + bend, a.x, a.z, b.x, b.z), toSegment(x + bend, z + bend, a.x, a.z, e.x, e.z), toSegment(x + bend, z + bend, b.x, b.z, c.x, c.z))
        if (bar < 6) h = Math.max(h, 0.42 - 3 * smoothstep(1.6, 6, bar))
        return h
      },
    }
  }

  if (kind === 'beach') {
    const phase = r(1) * 6.28
    const river = 48 + jitter(2, 10)
    const cape = 126 + jitter(3, 8)
    return {
      lush: dry,
      height(x, z) {
        const coast = 100 + 9 * Math.sin(x / 27 + phase) + (n(x, 0, 24, 3) - 0.5) * 20 + 24 * Math.exp(-(((x - cape) / 17) ** 2))
        let d = coast - z + (n(x, z, 10, 4) - 0.5) * 4
        const inland = d
        // The river runs from a lagoon down to the sea.
        const path = river + 7 * Math.sin(z / 15 + phase)
        const lagoon = 13 - Math.hypot((x - path) / 1.15, z - 62) + (n(x, z, 9, 5) - 0.5) * 9
        const wet = Math.max(lagoon, z > 62 ? 5.5 - Math.abs(x - path) + (n(x, z, 7, 6) - 0.5) * 2 : -99)
        d = Math.min(d, -wet)
        const spit = 5.5 - Math.abs(z - 139 - 4 * Math.sin(x / 19 + phase)) + (n(x + z * 0.4, z, 19, 7) - 0.56) * 44 + (n(x, z, 8, 8) - 0.5) * 5
        d = Math.max(d, Math.min(8, spit))
        const beach = 2.6 + 4 * noise(x / 14, z / 14, seed + 9)
        if (d < 0) return shore(d, beach)
        const dunes = 0.9 * smoothstep(3, 6, d) * smoothstep(15, 9, inland) * n(x, z, 6, 10)
        const plain = smoothstep(beach, beach + 9, d) * (0.3 + rolling(x, z, 1.7))
        const back = smoothstep(42, 100, inland) * smoothstep(0, 12, d) * (1 + 8 * n(x, z, 26, 11)) * 0.85
        const head = 6.5 * Math.exp(-(((x - cape) / 14) ** 2)) * smoothstep(4, 20, d) * smoothstep(46, 18, inland) * (0.6 + 0.5 * n(x, z, 12, 12))
        return shore(d, beach) + dunes + plain + back + head
      },
    }
  }

  if (kind === 'desert') {
    const oasis = { x: 82 + jitter(1, 8), z: 74 + jitter(2, 8) }
    const wadi = 58 + jitter(3, 8)
    const phase = r(4) * 6.28
    const ring = (x: number, z: number) => Math.hypot((x - oasis.x) / 1.25, z - oasis.z) + (n(x, z, 8, 3) - 0.5) * 7
    return {
      lush: (x, z) => smoothstep(17, 11, ring(x, z)),
      height(x, z) {
        const coast = 128 + 8 * Math.sin(x / 24 + phase) + (n(x, 0, 21, 4) - 0.5) * 18
        const d = coast - z + (n(x, z, 9, 5) - 0.5) * 4
        const pond = 8 - ring(x, z)
        const beach = 2 + 3 * noise(x / 11, z / 11, seed + 6)
        if (d < 0) return shore(d, beach)
        if (pond > 0) return -1.05 * smoothstep(0, 4, pond)
        // Keep the flats level around the water, the gulf and the middle of the map.
        const open = smoothstep(10, 30, d) * smoothstep(12, 26, ring(x, z))
        let h = shore(d, beach) + smoothstep(beach, beach + 10, d) * (0.35 + rolling(x, z, 1.1)) * smoothstep(0, 8, -pond)
        const bend = (n(x, z, 20, 7) - 0.5) * 30
        const east = smoothstep(104, 126, x + bend)
        const wave = (x * 0.85 + z * 0.4 + (n(x, z, 17, 8) - 0.5) * 26) / 13
        const crest = wave - Math.floor(wave)
        // Dunes climb slowly and drop steeply downwind.
        h += east * open * 2.6 * (crest < 0.72 ? smoothstep(0, 0.72, crest) : smoothstep(1, 0.72, crest)) * (0.35 + n(x, z, 15, 9))
        const rock = n(x, z, 27, 10) + 0.17 * smoothstep(74, 28, z) + 0.1 * smoothstep(58, 24, x) - 0.35 * east
        const mesa = open * (4.6 * smoothstep(0.6, 0.64, rock) + 3.4 * smoothstep(0.69, 0.72, rock) + 2.4 * smoothstep(0.77, 0.8, rock))
        const bed = Math.abs(x - wadi - 11 * Math.sin(z / 17 + phase))
        h += mesa * smoothstep(3.5, 9, bed)
        return h + (0.36 - h) * smoothstep(4.5, 2, bed) * smoothstep(14, 24, d) * 0.85
      },
    }
  }

  if (kind === 'mountain') {
    const phase = r(1) * 6.28
    return {
      lush: dry,
      height(x, z) {
        const axis = 84 + 11 * Math.sin(z / 29 + phase) + jitter(2, 6)
        const side = x - axis
        const across = Math.abs(side) + (n(x, z, 12, 3) - 0.5) * 6
        // The fjord narrows to a lake at its head.
        const head = 78 + jitter(3, 6)
        const wet = Math.min(8.5 + 5 * Math.exp(-(((z - head - 13) / 9) ** 2)) + smoothstep(150, 260, z) * 25 - across, (z - head) * 0.9 + (n(x, z, 9, 4) - 0.5) * 6)
        if (wet > 0) return shore(-wet, 1)
        const d = -wet
        const floor = shore(d, 1.2) + smoothstep(1, 9, d) * (0.35 + rolling(x, z, 1.4))
        // The west side is broader, with a high meadow.
        const reach = (side < 0 ? 38 : 27) + (n(x, z, 24, 5) - 0.5) * 22
        const up = Math.max(across - reach, 34 - z + (n(x, z, 19, 6) - 0.5) * 22)
        const meadow = 3.4 * smoothstep(-2, 8, up)
        const ridge = 1 - Math.abs(2 * n(x, z, 27, 7) - 1) * 1.6
        const peaks = smoothstep(side < 0 && z > 34 ? 21 : 12, 46, up) * (3 + 10 * clamp(ridge, 0, 1))
        const beyond = smoothstep(55, 170, up) * (8 + 24 * n(x, z, 48, 8))
        return floor + meadow + peaks + beyond
      },
    }
  }

  const phase = r(1) * 6.28
  const lakes = [
    { x: 102 + jitter(2, 6), z: 94 + jitter(3, 6), size: 19 },
    { x: 50 + jitter(4, 6), z: 46 + jitter(5, 6), size: 12 },
    { x: 124 + jitter(6, 6), z: 40 + jitter(7, 6), size: 11 },
    { x: 58 + jitter(8, 6), z: 136 + jitter(9, 4), size: 9 },
  ]
  return {
    lush: dry,
    height(x, z) {
      const wander = (n(x, z, 11, 3) - 0.5) * 13
      let wet = -99
      for (const l of lakes) wet = Math.max(wet, l.size - Math.hypot((x - l.x) / 1.2, z - l.z) + wander)
      const [main] = lakes
      if (x < main.x) wet = Math.max(wet, 7.5 - Math.abs(z - main.z - 9 * Math.sin((x - main.x) / 21 + phase) + 9 * Math.sin(phase)) + wander * 0.25)
      const out = Math.max(Math.abs(x - MID), Math.abs(z - MID))
      if (out > 95) wet = Math.max(wet, (n(x, z, 40, 4) - 0.68) * 110 - 40 * smoothstep(130, 95, out))
      if (wet > 0) return shore(-wet, 1)
      const hills = smoothstep(0.42, 0.8, n(x, z, 38, 5) + 0.3 * smoothstep(60, 10, z) * smoothstep(60, 100, x)) * 6.5 * smoothstep(4, 22, -wet)
      return shore(-wet, 0.8) + smoothstep(0.6, 9, -wet) * (0.4 + rolling(x, z, 1.8)) + hills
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
  if (kind === 'mountain') return h > 0.4 && h < 7.8 && roll < (wood > 0.55 ? 0.52 : wood > 0.49 ? 0.14 : 0.008) ? 'pine' : null
  return h > 0.4 && thick(0.46, 0.13, 0.012) ? (h > 3.4 || fbm(x / 14, z / 14, grove + 5) > 0.6 ? 'pine' : 'oak') : null
}

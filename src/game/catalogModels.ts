import * as THREE from 'three'
import {
  DECK, GOLD, LAWN, LOG, PALE_LOG, PAVING, SAND, STONE, STOREY, STYLES, awning, barrels, bench, block, blooms, boat, bulbs, bush, chimney, clock, crate, cupola, dome, dormers, drum, fence, flag, fountain, glass, hedge,
  lamp, loungers, palm, patch, plot, pond, porch, portico, ring, roof, seatsAt, sign, spike, stand, statue, target, tent, topiary, tower, tree, vehicle, water, wheels, wing,
} from './buildKit'
import type { RoofKind, Style, Wing } from './buildKit'
import { GLASS, LAMP, STEEL, WHITE, WOOD, box, cylinder, part, umbrella } from './modelParts'
import type { Parts } from './modelParts'
import { net as strung } from './sportMeshes'
import type { CatalogType } from './catalog'
import type { ObjectType } from './types'

/** A model for every catalogue entry at every level, centred on its footprint with the front facing south. */

const { golf, resort, marina, racket, beach, hunting, farm } = STYLES
type Build = (p: Parts, level: number) => void

interface House extends Omit<Wing, 'w' | 'd' | 'x' | 'z'> {
  /** Where the front wall stands. */
  front?: number
  /** Gap at the sides. */
  inset?: number
  ground?: string
  sign?: string
  awning?: string
  /** Do not add a storey for each level. */
  low?: boolean
}

/** Asphalt with a pale kerb round it. */
function tarmac(p: Parts, w: number, d: number): void {
  plot(p, w, d, '#54565a')
}
/** White lines between cars standing side by side. */
function bayLines(p: Parts, n: number, from: number, z: number): void {
  for (let i = 0; i <= n; i++) block(p, 0.03, 0.02, 1.22, '#eceae2', from + (i - 0.5) * 0.62, 0.047, z)
}
function hedgerow(p: Parts, x: number, z: number, length: number, turned = false): void {
  const n = Math.max(2, Math.round(length / 0.3))
  for (let i = 0; i < n; i++) {
    const along = ((i + 0.5) / n - 0.5) * length
    bush(p, x + (turned ? 0 : along), z + (turned ? along : 0), 0.13)
  }
}
function parkingSign(p: Parts, x: number, z: number): void {
  drum(p, 0.016, 0.7, STEEL, x, 0.38, z, 0.016, 6)
  block(p, 0.24, 0.24, 0.02, '#1f4f8a', x, 0.72, z)
  // The letter P.
  block(p, 0.03, 0.17, 0.026, WHITE, x - 0.045, 0.72, z)
  for (const y of [0.79, 0.725]) block(p, 0.09, 0.026, 0.026, WHITE, x, y, z)
  block(p, 0.026, 0.09, 0.026, WHITE, x + 0.045, 0.757, z)
}
/** A car standing on an upper deck, nose out. */
function parked(p: Parts, [x, y, z]: [number, number, number], color: string): void {
  block(p, 0.42, 0.13, 1.02, color, x, y + 0.12, z)
  block(p, 0.36, 0.12, 0.52, GLASS, x, y + 0.23, z - 0.06)
  block(p, 0.35, 0.02, 0.46, color, x, y + 0.3, z - 0.06)
}

/** A building that fills the back of its plot. Each level adds a storey and finer dressing. Returns the roof's peak. */
function house(p: Parts, st: Style, w: number, d: number, level: number, o: House = {}): number {
  const { front = d / 2 - 0.35, inset = 0.16, ground, sign: board, awning: cloth, low, n = 1, ...rest } = o
  const back = -d / 2 + 0.16
  const depth = front - back
  const z = (front + back) / 2
  const width = w - inset * 2
  const storeys = n + (low ? 0 : level - 1)
  plot(p, w, d, ground ?? st.paving)
  const kind: RoofKind = rest.roof === undefined || rest.roof === 'none' ? (level >= 3 && st.kind === 'hip' ? 'mansard' : st.kind) : rest.roof
  const top = wing(p, st, { ...rest, w: width, d: depth, z, n: storeys, roof: kind, balcony: level > 1 })
  const eaves = 0.17 + storeys * STOREY
  if (cloth) awning(p, 0, 0.62, front, width * 0.86, cloth)
  if (board) sign(p, 0, cloth ? 0.74 : 0.66, front + 0.03, Math.min(0.9, width * 0.6), board)
  const room = d / 2 - front > 0.3
  if (level >= 2) {
    for (const s of [-1, 1]) {
      if (room) topiary(p, s * (w / 2 - 0.16), front + 0.16, 0.42)
      lamp(p, s * 0.36, front + 0.17)
    }
    chimney(p, width * 0.3, z - depth * 0.2, eaves + (top - eaves) * 0.75 + 0.12, st.logs ? '#8d8478' : '#b9a58c')
  }
  if (level >= 3) {
    // Tall columns, a lantern on the roof and gilded rails.
    for (const x of [-0.42, 0.42]) drum(p, 0.05, eaves - 0.1, st.logs ? PALE_LOG : st.trim, x, eaves / 2, front + 0.09, 0.042, 12)
    block(p, 1.1, 0.1, 0.24, st.trim, 0, eaves - 0.02, front + 0.08)
    block(p, 1.1, 0.03, 0.03, GOLD, 0, eaves + 0.05, front + 0.2)
    cupola(p, st, 0, top - 0.04, z, 0.16)
    for (const s of [-1, 1]) flag(p, s * (width / 2 - 0.1), front - 0.1, 0.55, st.accent, top - 0.1)
  }
  return top
}

interface Palace {
  /** Where the front of the main block stands. */
  front?: number
  /** Leave the forecourt free of fountains and statues. */
  clear?: boolean
  dome?: string
  /** What rises from the middle at the top level. */
  crown?: 'dome' | 'clock' | 'twin' | 'lantern' | 'tiers' | 'turrets'
}

/** A house that grows into a palace: a long low house, then wings, a portico, towers, and at last a dome and formal gardens. */
function palace(p: Parts, st: Style, w: number, d: number, level: number, o: Palace = {}): void {
  const { front = -d / 2 + 0.16 + Math.min(2.1, d * 0.42), clear = false, crown = 'dome' } = o
  const cap = crown === 'dome' ? 'dome' : crown === 'lantern' ? 'flat' : 'cone'
  const back = -d / 2 + 0.16
  const depth = front - back
  const z = (front + back) / 2
  const garden = d / 2 - front
  const n = [0, 1, 2, 3, 3, 4][level]
  const wings = [0, 0, 1, 2, 3, 3][level]
  const mid = w * [0, 0.6, 0.44, 0.38, 0.36, 0.34][level]
  const side = (w - 0.36 - mid) / 2
  plot(p, w, d, garden > 1.2 ? LAWN : st.paving)
  if (garden > 1.2) {
    patch(p, 0, front + garden / 2, 1.1, garden - 0.1, st.paving)
    if (level > 1) patch(p, 0, front + 0.35, w - 0.3, 0.6, st.paving)
    for (const s of [-1, 1]) hedge(p, s * (w / 4 + 0.2), d / 2 - 0.17, w / 2 - 0.9, 0.14)
  }
  const top = wing(p, st, { w: mid, d: depth, z, n, balcony: level > 1, every: level > 3 ? 2.6 : 2.1 })
  const eaves = 0.17 + n * STOREY
  if (wings) {
    const reach = level >= 3 ? Math.min(0.35, garden * 0.3) : 0
    for (const s of [-1, 1]) {
      const x = s * (mid / 2 + side / 2 - 0.03)
      const t = wing(p, st, { x, z: z + reach / 2 - 0.05, w: side + 0.06, d: depth + reach - 0.1, n: wings, door: false, balcony: level > 2, sides: s < 0 ? 'nsw' : 'nse', every: level > 3 ? 2.6 : 2.1 })
      chimney(p, x + s * side * 0.25, z - depth * 0.2, t + 0.12, st.logs ? '#8d8478' : '#b9a58c')
      if (level >= 3 && st.kind !== 'thatch' && st.kind !== 'mansard') dormers(p, st, [x - side * 0.22, x + side * 0.22], 0.2 + wings * STOREY + 0.06, front + reach - 0.22)
      if (level >= 4) {
        const r = Math.min(0.36, w * 0.055)
        tower(p, st, s * (w / 2 - r - 0.06), front + reach - 0.12, r, wings + (level > 4 ? 1 : 0), level > 4 ? cap : 'cone')
        if (level > 4) tower(p, st, s * (w / 2 - r - 0.06), back + r * 0.6, r, wings + 1, cap)
        if (level > 4 && cap === 'flat') flag(p, s * (w / 2 - r - 0.06), front + reach - 0.12, 0.7, st.accent, 0.3 + (wings + 1) * STOREY)
      }
    }
  }
  if (level === 1) {
    porch(p, st, 0, front, mid * 0.8, Math.min(0.5, garden - 0.1))
    chimney(p, mid * 0.34, z - 0.2, top + 0.14, st.logs ? '#8d8478' : '#a8604a')
  } else {
    const tall = [0, 0, 0.62, 1.15, 1.6, 2.2][level]
    portico(p, st, 0, front, Math.min(mid * 0.8, 0.9 + level * 0.18), tall, level > 3 ? 6 : 4, Math.min(0.42, garden - 0.25))
  }
  if (level === 2 || level === 3) cupola(p, st, 0, top - 0.05, z, 0.2)
  if (level === 4) {
    const t = tower(p, st, 0, z, 0.4, n + 1, 'cone')
    clock(p, 0, t - 1.35, z + (st.logs ? 0.36 : 0.42), 0.14)
  }
  if (level === 5) {
    const r = Math.min(mid * 0.36, depth * 0.44)
    const c = o.dome ?? st.roof
    if (st.logs) {
      const t = tower(p, st, 0, z, r * 0.9, n + 2, 'cone')
      clock(p, 0, eaves + 0.75, z + r * 0.77 + 0.03, 0.17)
      spike(p, 0.05, 0.4, GOLD, 0, t - 0.1, z)
    } else if (crown === 'turrets') {
      // A round keep with a tall slate cone, and four slim turrets around it.
      block(p, r * 2, 0.3, r * 2, st.trim, 0, eaves + 0.15, z)
      const t = wing(p, st, { w: r * 1.75, d: r * 1.75, z, n: 2, y: eaves + 0.1, door: false, roof: 'none', every: 1.8 })
      block(p, r * 1.9, 0.08, r * 1.9, st.trim, 0, t, z)
      roof(p, 'hip', 0, t + 0.05, z, r * 1.7, r * 1.7, st.roof, r * 2)
      dormers(p, st, [0], t + 0.16, z + r * 0.72)
      spike(p, 0.05, 0.55, GOLD, 0, t + r * 2, z)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const [x1, z1] = [sx * r * 0.92, z + sz * r * 0.92]
        drum(p, 0.19, t - eaves + 0.35, st.wall, x1, (t + eaves) / 2 + 0.2, z1, 0.19, 14)
        drum(p, 0.22, 0.05, st.trim, x1, t + 0.36, z1, 0.22, 14)
        spike(p, 0.26, 0.85, st.roof, x1, t + 0.38, z1, 16)
        spike(p, 0.02, 0.22, GOLD, x1, t + 1.2, z1, 8)
        glass(p, x1, t - 0.1, z1 + 0.196, 0.12, 0.3)
      }
      clock(p, 0, t - 0.42, z + r * 0.875 + 0.03, 0.15)
    } else if (crown === 'clock') {
      // A square clock tower with a steep slate spire.
      const s = r * 1.35
      block(p, s + 0.16, 0.14, s + 0.16, st.trim, 0, eaves + 0.2, z)
      const t = wing(p, st, { w: s, d: s, z, n: 2, y: eaves + 0.1, door: false, roof: 'none', every: 1.6 })
      block(p, s + 0.14, 0.09, s + 0.14, st.trim, 0, t, z)
      block(p, s * 0.86, 0.6, s * 0.86, st.trim, 0, t + 0.32, z)
      for (let i = 0; i < 4; i++) {
        const face: Parts = []
        clock(face, 0, t + 0.32, s * 0.43 + 0.02, 0.21)
        p.push(...face.map((g) => g.rotateY((i * Math.PI) / 2).translate(0, 0, z)))
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) spike(p, 0.07, 0.34, GOLD, sx * s * 0.46, t + 0.05, z + sz * s * 0.46)
      roof(p, 'hip', 0, t + 0.62, z, s * 0.86, s * 0.86, st.roof, s * 1.7)
      spike(p, 0.05, 0.55, GOLD, 0, t + 0.58 + s * 1.7, z)
    } else if (crown === 'twin') {
      // Twin towers either side of a glass-roofed hall.
      p.push(part(new THREE.CylinderGeometry(depth * 0.42, depth * 0.42, mid * 0.62, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), GLASS, { at: [0, eaves + 0.12, z] }))
      rows(6, -mid * 0.3, mid * 0.3, (x) => p.push(part(new THREE.TorusGeometry(depth * 0.425, 0.018, 4, 18, Math.PI).rotateY(Math.PI / 2), st.trim, { at: [x, eaves + 0.12, z] })))
      block(p, mid * 0.64, 0.03, 0.03, GOLD, 0, eaves + 0.14 + depth * 0.42, z)
      for (const s of [-1, 1]) {
        const x = s * mid * 0.44
        const t = wing(p, st, { x, z: front - 0.42, w: 0.72, d: 0.84, n: n + 2, door: false, roof: 'none', every: 1.6 })
        block(p, 0.84, 0.08, 0.96, st.trim, x, t, front - 0.42)
        clock(p, x, t - 0.24, front + 0.03, 0.15)
        roof(p, 'hip', x, t + 0.05, front - 0.42, 0.72, 0.84, st.roof, 1.3)
        spike(p, 0.045, 0.45, GOLD, x, t + 1.3, front - 0.42)
      }
    } else if (crown === 'lantern') {
      // White galleries that step up to a lamp room, like a harbour light.
      let y = eaves + 0.1
      for (const [k, h] of [[1.05, 0.55], [0.82, 0.62], [0.6, 0.7]]) {
        drum(p, r * k, h, st.wall, 0, y + h / 2, z, r * k * 0.96, 24)
        for (let i = 0; i < 10; i++) p.push(part(new THREE.PlaneGeometry(0.15, h * 0.6).translate(0, 0, r * k + 0.008).rotateY((i / 10) * Math.PI * 2), GLASS, { at: [0, y + h * 0.5, z] }))
        y += h
        drum(p, r * k + 0.1, 0.05, st.trim, 0, y, z, r * k + 0.1, 24)
        ring(p, r * k + 0.08, 0.012, GOLD, 0, y + 0.13, z)
      }
      drum(p, r * 0.36, 0.42, GLASS, 0, y + 0.22, z, r * 0.36, 14)
      drum(p, r * 0.2, 0.34, LAMP, 0, y + 0.22, z, r * 0.2, 12)
      dome(p, r * 0.46, GOLD, 0, y + 0.43, z, 0.9)
      spike(p, 0.04, 0.5, GOLD, 0, y + 0.42 + r * 0.4, z)
    } else if (crown === 'tiers') {
      // Thatched roofs stacked like a temple.
      let y = eaves + 0.35
      for (const k of [1.9, 1.35, 0.85]) {
        block(p, r * k, 0.5, r * k, st.wall, 0, y + 0.2, z)
        for (let i = 0; i < 4; i++) for (const f of [-0.28, 0, 0.28]) {
          const a = (i * Math.PI) / 2
          p.push(part(new THREE.PlaneGeometry(0.16, 0.24).translate(f * r * k, 0, (r * k) / 2 + 0.01).rotateY(a), GLASS, { at: [0, y + 0.24, z] }))
        }
        roof(p, 'hip', 0, y + 0.45, z, r * k * 1.15, r * k * 1.15, st.roof, r * k * 0.42)
        y += 0.42 + r * k * 0.24
      }
      dome(p, 0.17, o.dome ?? GOLD, 0, y + 0.14, z, 1.3)
      spike(p, 0.05, 0.6, GOLD, 0, y + 0.3, z)
    } else {
      block(p, r * 2.1, 0.5, r * 2.1, st.trim, 0, eaves + 0.25, z)
      drum(p, r, 0.7, st.wall, 0, eaves + 0.75, z, r, 24)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        drum(p, 0.03, 0.62, st.trim, Math.sin(a) * (r + 0.04), eaves + 0.75, z + Math.cos(a) * (r + 0.04), 0.03, 8)
        p.push(part(new THREE.PlaneGeometry(0.17, 0.42).translate(0, 0, r + 0.01).rotateY(a + Math.PI / 12), GLASS, { at: [0, eaves + 0.78, z] }))
      }
      drum(p, r + 0.09, 0.07, st.trim, 0, eaves + 1.12, z, r + 0.09, 24)
      drum(p, r + 0.05, 0.035, GOLD, 0, eaves + 1.17, z, r + 0.05, 24)
      dome(p, r + 0.02, c, 0, eaves + 1.17, z, 1.15)
      for (let i = 0; i < 8; i++) p.push(part(new THREE.TorusGeometry(r + 0.025, 0.014, 4, 8, Math.PI / 2).scale(1, 1.15, 1).rotateY((i / 8) * Math.PI * 2), GOLD, { at: [0, eaves + 1.17, z] }))
      drum(p, 0.13, 0.26, st.trim, 0, eaves + 1.2 + r * 1.15, z, 0.11, 12)
      dome(p, 0.14, GOLD, 0, eaves + 1.33 + r * 1.15, z)
      spike(p, 0.03, 0.4, GOLD, 0, eaves + 1.45 + r * 1.15, z)
      clock(p, 0, eaves + 0.26, z + r * 1.05 + 0.02, 0.15)
    }
    for (const s of [-1, 1]) flag(p, s * mid * 0.42, front - 0.15, 0.7, st.accent, eaves + 0.1)
  }
  // The grounds.
  const gz = front + garden * 0.6
  if (garden > 1.2) {
    for (const s of [-1, 1]) {
      bush(p, s * 0.7, front + garden * 0.32, 0.13)
      if (level < 3) blooms(p, s * w * 0.27, gz, w * 0.22, 0.4)
      if (level >= 2) lamp(p, s * 0.62, d / 2 - 0.3)
      if (level >= 3) for (const i of [0, 1, 2]) topiary(p, s * (0.75 + i * (w / 2 - 1) * 0.42), front + 0.78, 0.4)
      if (level >= 4) statue(p, s * 0.72, d / 2 - 0.42, 0.55)
    }
    if (!clear) {
      if (level === 3) fountain(p, 0, gz, Math.min(0.42, garden * 0.2))
      if (level >= 4) {
        fountain(p, 0, gz, Math.min(0.5, garden * 0.22))
        for (const s of [-1, 1]) {
          if (level === 4) blooms(p, s * w * 0.29, gz + 0.1, w * 0.26, 0.42, 14)
          else {
            water(p, s * w * 0.29, gz + 0.1, w * 0.27, 0.42)
            for (const f of [-0.3, 0, 0.3]) spike(p, 0.02, 0.3, '#eefaff', s * w * 0.29 + f * w * 0.27, 0.1, gz + 0.1, 8)
          }
        }
      }
    }
  } else if (level >= 2) {
    for (const s of [-1, 1]) topiary(p, s * (w / 2 - 0.2), d / 2 - 0.2, 0.3 + level * 0.06)
    if (level >= 4) for (const s of [-1, 1]) statue(p, s * (w / 2 - 0.55), d / 2 - 0.2, 0.45)
  }
}

/** Something growing or kept in rows. */
const rows = (n: number, from: number, to: number, f: (t: number, i: number) => void): void => {
  for (let i = 0; i < n; i++) f(n < 2 ? from : from + (i / (n - 1)) * (to - from), i)
}

/** A court with lines and a net, with its length along x. */
function court(p: Parts, w: number, d: number, half: [number, number], play: string, around: string, net = 0.15): void {
  plot(p, w, d, around)
  const [a, b] = half
  patch(p, 0, 0, a * 2, b * 2, play)
  const line = (x: number, z: number, lw: number, ld: number) => block(p, lw, 0.006, ld, WHITE, x, 0.067, z)
  for (const s of [-1, 1]) {
    line(0, s * b, a * 2, 0.022)
    line(s * a, 0, 0.022, b * 2)
    line(s * a * 0.45, 0, 0.018, b * 2)
  }
  line(0, 0, a * 0.9, 0.018)
  strung(p, b + 0.08, net)
}

/** A shop with things to see outside. */
const shop = (st: Style, w: number, d: number, cloth: string, extra: (p: Parts, level: number, front: number) => void = () => {}): Build => (p, level) => {
  const front = d / 2 - 0.5
  house(p, st, w, d, level, { front, shopfront: true, awning: cloth, sign: st.accent })
  extra(p, level, front)
}

/** A restaurant with its tables out in front, where guests sit. */
const eatery = (st: Style, w: number, d: number, front: number, tables: [number, number][], shade: string, extra: (p: Parts, level: number) => void = () => {}): Build => (p, level) => {
  house(p, st, w, d, level, { front, shopfront: true, awning: shade, sign: st.accent })
  seatsAt(p, tables, shade)
  extra(p, level)
}

const THREE_TABLES: [number, number][] = [[-0.95, 0.95], [0, 1.05], [0.95, 0.95]]
const TWO_TABLES: [number, number][] = [[-0.5, 0.65], [0.5, 0.65]]

const bag = (p: Parts, x: number, z: number, color: string): void => {
  drum(p, 0.07, 0.34, color, x, 0.22, z, 0.08, 10)
  for (const f of [-0.03, 0.02, 0.04]) block(p, 0.012, 0.2, 0.012, STEEL, x + f, 0.46, z + f)
}
const greenPatch = (p: Parts, x: number, z: number, r: number, holes = 1): void => {
  p.push(part(cylinder(r, r, 0.02, 28).scale(1.15, 1, 0.85), '#5fa845', { at: [x, 0.07, z] }))
  for (let i = 0; i < holes; i++) {
    const a = i * 2.4
    flag(p, x + Math.cos(a) * r * 0.55 * Math.min(1, holes - 1), z + Math.sin(a) * r * 0.45 * Math.min(1, holes - 1), 0.42, ['#d8463c', '#ffd23f', '#2f6fd0'][i % 3])
  }
}
const bunker = (p: Parts, x: number, z: number, r: number): void => void p.push(part(cylinder(r, r, 0.02, 20).scale(1.3, 1, 0.75), SAND, { at: [x, 0.062, z] }))
const cart = (p: Parts, x: number, z: number, color = WHITE): void => {
  block(p, 0.26, 0.12, 0.44, color, x, 0.17, z)
  block(p, 0.24, 0.1, 0.08, '#5a4a3a', x, 0.28, z - 0.05)
  block(p, 0.28, 0.02, 0.4, color, x, 0.55, z - 0.02)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.012, 0.32, 0.012, STEEL, x + sx * 0.12, 0.39, z + sz * 0.17 - 0.02)
  wheels(p, x, z, 0.24, 0.3, 0.05)
}
const horse = (p: Parts, x: number, z: number, color: string, turn = 0): void => {
  const g: Parts = []
  block(g, 0.4, 0.16, 0.15, color, 0, 0.34, 0)
  block(g, 0.09, 0.24, 0.09, color, 0.22, 0.47, 0, [0, 0, -0.5])
  block(g, 0.18, 0.08, 0.08, color, 0.33, 0.56, 0, [0, 0, -0.35])
  block(g, 0.03, 0.2, 0.03, '#2c211a', -0.22, 0.32, 0)
  for (const sx of [-0.15, 0.15]) for (const sz of [-0.05, 0.05]) block(g, 0.045, 0.26, 0.045, color, sx, 0.17, sz)
  p.push(...g.map((k) => k.rotateY(turn).translate(x, 0, z)))
}
const dish = (p: Parts, x: number, y: number, z: number, r: number): void => {
  p.push(part(new THREE.SphereGeometry(r, 14, 5, 0, Math.PI * 2, 0, 0.9), WHITE, { turn: [2.3, 0, 0] }).translate(x, y + r * 0.6, z))
  block(p, 0.03, 0.2, 0.03, STEEL, x, y, z)
}
const anchor = (p: Parts, x: number, z: number, y = 0.3): void => {
  block(p, 0.035, 0.4, 0.035, STEEL, x, y, z)
  block(p, 0.2, 0.03, 0.03, STEEL, x, y + 0.12, z)
  p.push(part(new THREE.TorusGeometry(0.14, 0.02, 6, 12, Math.PI), STEEL, { turn: [0, 0, Math.PI] }).translate(x, y - 0.06, z))
}
const board = (p: Parts, x: number, z: number, color: string, h = 0.7): void => void p.push(part(cylinder(0.09, 0.09, 0.025, 14).scale(1, 1, h / 0.18), color, { turn: [Math.PI / 2 - 0.12, 0, 0] }).translate(x, 0.08 + h / 2, z))
const kayak = (p: Parts, x: number, z: number, color: string, y = 0.12): void => void p.push(part(new THREE.SphereGeometry(0.09, 10, 6).scale(1, 0.6, 4.6), color, { at: [x, y, z] }))
const shelter = (p: Parts, st: Style, x: number, z: number, w: number, d: number, h: number, kind: RoofKind, color = st.roof): void => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.07, h, 0.07, st.kind === 'thatch' || st.logs ? PALE_LOG : st.trim, x + sx * (w / 2 - 0.05), 0.05 + h / 2, z + sz * (d / 2 - 0.05))
  roof(p, kind, x, h + 0.05, z, w, d, color)
}
const slide = (p: Parts, x: number, z: number, h: number, color: string, turns: number, r = 0.42): void => {
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: turns * 6 + 1 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2
    return new THREE.Vector3(x + Math.cos(a) * r, h - (i / (turns * 6)) * (h - 0.14), z + Math.sin(a) * r)
  }))
  p.push(part(new THREE.TubeGeometry(curve, turns * 14, 0.09, 7), color))
}
const kennelRuns = (p: Parts, x: number, z: number, count: number, w: number, d: number): void => {
  for (let i = 0; i < count; i++) fence(p, x + (i - (count - 1) / 2) * w, z, w, d, 0.32, '#8f979b')
}
const still = (p: Parts, x: number, z: number, h: number): void => {
  drum(p, 0.17, h * 0.5, '#b8693a', x, 0.05 + h * 0.25, z, 0.17, 16)
  dome(p, 0.17, '#b8693a', x, 0.05 + h * 0.5, z, 1.1)
  spike(p, 0.05, h * 0.45, '#b8693a', x, 0.05 + h * 0.6, z)
}
const range = (p: Parts, w: number, d: number, ground = LAWN): void => {
  plot(p, w, d, ground)
  // An earth bank behind the targets.
  p.push(part(new THREE.CylinderGeometry(0.36, 0.5, w - 0.2, 5, 1), '#6f7f3f', { turn: [0, 0, Math.PI / 2] }).translate(0, 0.02, -d / 2 + 0.44))
}

const sheep = (p: Parts, x: number, z: number, color: string): void => {
  p.push(part(new THREE.IcosahedronGeometry(0.1, 1).scale(1.3, 0.9, 0.9), color, { at: [x, 0.2, z] }))
  block(p, 0.08, 0.07, 0.06, '#4a3a2c', x + 0.13, 0.25, z)
  for (const sx of [-0.06, 0.06]) for (const sz of [-0.04, 0.04]) block(p, 0.02, 0.1, 0.02, '#4a3a2c', x + sx, 0.1, z + sz)
}
const bale = (p: Parts, x: number, z: number, y = 0.05): void => void p.push(part(cylinder(0.14, 0.14, 0.24, 14), '#d9b85c', { turn: [Math.PI / 2, 0, 0] }).translate(x, y + 0.13, z))
/** A tractor facing south. */
const tractor = (p: Parts, x: number, z: number, color: string): void => {
  block(p, 0.2, 0.17, 0.42, color, x, 0.29, z + 0.12)
  block(p, 0.3, 0.26, 0.26, color, x, 0.32, z - 0.16)
  block(p, 0.27, 0.2, 0.23, GLASS, x, 0.55, z - 0.16)
  block(p, 0.32, 0.03, 0.3, color, x, 0.67, z - 0.16)
  drum(p, 0.014, 0.24, STEEL, x + 0.06, 0.48, z + 0.24, 0.014, 6)
  for (const s of [-1, 1]) for (const [r, dz] of [[0.18, -0.18], [0.1, 0.24]]) p.push(part(cylinder(r, r, 0.08, 14), '#26292d', { turn: [0, 0, Math.PI / 2] }).translate(x + s * 0.2, 0.05 + r, z + dz), part(cylinder(r * 0.5, r * 0.5, 0.09, 10), '#f2c33f', { turn: [0, 0, Math.PI / 2] }).translate(x + s * 0.2, 0.05 + r, z + dz))
}
/** A row of vines on posts, along x. */
const vines = (p: Parts, x: number, z: number, w: number): void => {
  hedge(p, x, z, w, 0.12, 0.26)
  for (const s of [-1, 0, 1]) block(p, 0.03, 0.4, 0.03, WOOD, x + (s * w) / 2, 0.25, z)
  rows(Math.max(2, Math.round(w * 3)), x - w / 2 + 0.1, x + w / 2 - 0.1, (t, i) => block(p, 0.05, 0.08, 0.15, i % 3 ? '#6b2f5b' : '#8fb04a', t, 0.17, z))
}
/** A market stall under striped cloth. */
const stall = (p: Parts, x: number, z: number, cloth: string, goods: string[]): void => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.03, 0.62, 0.03, WOOD, x + sx * 0.34, 0.36, z + sz * 0.17)
  block(p, 0.72, 0.18, 0.3, '#a07a4c', x, 0.14, z)
  goods.forEach((c, i) => {
    for (const f of [-0.05, 0.05]) p.push(part(new THREE.IcosahedronGeometry(0.05, 1), c, { at: [x - 0.24 + i * 0.24 + f, 0.26, z + f * 0.6] }))
  })
  for (let i = 0; i < 6; i++) block(p, 0.135, 0.022, 0.5, i % 2 ? WHITE : cloth, x - 0.34 + i * 0.136, 0.7, z + 0.03, [0.2, 0, 0])
}
/** A hot air balloon with its basket, tied down at (x, z). */
const balloon = (p: Parts, x: number, z: number, r: number, y: number, colors: string[]): void => {
  const n = 12
  for (let i = 0; i < n; i++) p.push(part(new THREE.SphereGeometry(r, 3, 12, (i / n) * Math.PI * 2, (Math.PI * 2) / n, 0, 2.35).scale(1, 1.12, 1), colors[i % colors.length], { at: [x, y, z] }))
  drum(p, r * 0.72, r * 0.5, colors[0], x, y - r * 1.02, z, r * 0.36, 16)
  p.push(part(cylinder(r * 0.71, r * 0.36, r * 0.42, 16), colors[1], { at: [x, y - r * 0.98, z] }))
  const low = y - r * 1.75
  block(p, 0.26, 0.2, 0.26, '#8a5c33', x, low, z)
  block(p, 0.29, 0.03, 0.29, '#5a4030', x, low + 0.1, z)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.01, r * 0.6, 0.01, STEEL, x + sx * 0.12, low + 0.1 + r * 0.26, z + sz * 0.12)
  spike(p, 0.04, 0.12, LAMP, x, low + 0.2, z, 8)
}
/** A great wheel with hanging cabins, seen from the front. */
const bigWheel = (p: Parts, x: number, z: number, r: number, cabins: number): void => {
  const y = r + 0.32
  for (const s of [-0.14, 0.14]) {
    ring(p, r, 0.022, WHITE, x, y, z + s, [0, 0, 0])
    ring(p, r * 0.6, 0.014, WHITE, x, y, z + s, [0, 0, 0])
    for (let i = 0; i < cabins; i++) p.push(part(box(0.016, r, 0.016), WHITE, { at: [0, r / 2, 0] }).rotateZ((i / cabins) * Math.PI * 2).translate(x, y, z + s))
    for (const f of [-1, 1]) p.push(part(box(0.06, y + 0.12, 0.05), '#d8463c', { at: [0, -(y + 0.12) / 2, 0] }).rotateZ(f * 0.32).translate(x, y, z + s * 1.7))
  }
  p.push(part(cylinder(0.09, 0.09, 0.56, 14), GOLD, { turn: [Math.PI / 2, 0, 0] }).translate(x, y, z))
  for (let i = 0; i < cabins; i++) {
    const a = ((i + 0.5) / cabins) * Math.PI * 2
    const [cx, cy] = [x + Math.cos(a) * r, y + Math.sin(a) * r]
    const c = ['#d8463c', '#f2c33f', '#2f6fd0', '#3f9a62'][i % 4]
    block(p, 0.19, 0.1, 0.2, c, cx, cy - 0.17, z)
    block(p, 0.21, 0.025, 0.22, c, cx, cy + 0.01, z)
    for (const f of [-0.08, 0.08]) block(p, 0.012, 0.16, 0.012, STEEL, cx + f, cy - 0.06, z)
    block(p, 0.03, 0.03, 0.03, LAMP, cx, cy, z + 0.17)
  }
}
const cone16 = (r: number, h: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, 16, 1)
const carousel = (p: Parts, x: number, z: number, r: number): void => {
  drum(p, r, 0.1, '#d8463c', x, 0.1, z, r, 24)
  drum(p, r * 0.24, 0.85, '#f4ecd8', x, 0.5, z, r * 0.24, 14)
  for (let i = 0; i < 16; i++) p.push(part(new THREE.ConeGeometry(r + 0.08, 0.4, 1, 1, true, (i / 16) * Math.PI * 2, Math.PI / 8), i % 2 ? WHITE : '#d8463c', { at: [x, 1.15, z] }))
  drum(p, r + 0.06, 0.1, GOLD, x, 0.92, z, r + 0.06, 24)
  spike(p, 0.03, 0.2, GOLD, x, 1.33, z, 8)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const [hx, hz] = [x + Math.cos(a) * r * 0.72, z + Math.sin(a) * r * 0.72]
    drum(p, 0.012, 0.75, GOLD, hx, 0.52, hz, 0.012, 6)
    const g: Parts = []
    const c = ['#ffffff', '#8a6a45', '#e8d3b0', '#4a4f57'][i % 4]
    block(g, 0.2, 0.09, 0.08, c, 0, 0.4 + (i % 2) * 0.08, 0)
    block(g, 0.06, 0.15, 0.05, c, 0.11, 0.48 + (i % 2) * 0.08, 0)
    block(g, 0.09, 0.03, 0.09, ['#d8463c', '#2f6fd0'][i % 2], 0, 0.455 + (i % 2) * 0.08, 0)
    p.push(...g.map((k) => k.rotateY(-a - Math.PI / 2).translate(hx, 0, hz)))
    block(p, 0.035, 0.035, 0.035, LAMP, x + Math.cos(a) * (r + 0.07), 0.92, z + Math.sin(a) * (r + 0.07))
  }
}

export const CATALOG_MODELS: Record<CatalogType, Build> = {
  // ---- Golf ----
  golfmanor: (p, l) => {
    palace(p, golf, 7, 5, l, { clear: true, crown: 'clock' })
    for (const s of [-1, 1]) greenPatch(p, s * 2.1, 1.55, 0.5 + l * 0.04, 1)
    if (l >= 3) fountain(p, 0, 1.2, 0.34)
    cart(p, 0.95, 0.5)
  },
  golfvillas: (p, l) => {
    plot(p, 3, 3, LAWN)
    for (const [x, z] of [[-0.72, -0.75], [0.72, -0.75], [-0.72, 0.6], [0.72, 0.6]]) {
      const top = wing(p, golf, { x, z, w: 1.05, d: 0.85, n: l > 2 ? 2 : 1, every: 2 })
      if (l > 1) chimney(p, x + 0.3, z - 0.1, top + 0.12)
      if (l > 1) dormers(p, golf, [x], 0.2 + (l > 2 ? 2 : 1) * STOREY + 0.03, z + 0.3)
      bush(p, x - 0.42, z + 0.52, 0.09)
      bush(p, x + 0.42, z + 0.52, 0.09)
    }
    patch(p, 0, 0, 0.24, 2.8, PAVING)
    if (l > 2) fountain(p, 0, 1.2, 0.2)
  },
  dormyhouse: (p, l) => {
    house(p, golf, 4, 3, l, { front: 0.4, n: 1, sign: golf.accent })
    dormers(p, golf, [-1.1, -0.4, 0.4, 1.1], 0.2 + l * STOREY + 0.04, 0.22)
    porch(p, golf, 0, 0.4, 2.6, 0.5)
    for (const x of [-1.5, 1.5]) blooms(p, x, 1.15, 0.7, 0.3)
    bag(p, 0.7, 1.1, '#103a2c')
    bag(p, 0.95, 1.1, '#d8463c')
  },
  linkscottages: (p, l) => {
    const st: Style = { ...golf, wall: '#fbfaf4', roof: '#6d7277', accent: '#2f6fd0', kind: 'gable' }
    plot(p, 4, 2, LAWN)
    for (const [i, x] of [-1.27, 0, 1.27].entries()) {
      const top = wing(p, { ...st, accent: ['#2f6fd0', '#d8463c', '#2f7d3b'][i] }, { x, z: -0.32, w: 1.18, d: 1.05, n: l > 1 ? 2 : 1, balcony: l > 2 })
      chimney(p, x + 0.42, -0.32, top + 0.14)
      if (l > 1) dormers(p, st, [x - 0.2, x + 0.2], 0.2 + 2 * STOREY + 0.04, 0.02)
      patch(p, x, 0.58, 0.26, 0.72, PAVING)
      for (const s of [-1, 1]) blooms(p, x + s * 0.36, 0.42, 0.34, 0.2, 5)
      if (l > 2) lamp(p, x + 0.2, 0.8)
    }
    hedge(p, 0, 0.9, 3.7, 0.08, 0.12)
    bag(p, 0.3, 0.42, '#103a2c')
  },
  captainshouse: (p, l) => {
    house(p, { ...golf, wall: '#e9dcc0', roof: '#54606a' }, 3, 3, l, { front: 0.05, n: 1, ground: LAWN, inset: 0.35 })
    if (l < 3) portico(p, golf, 0, 0.05, 0.9, 0.55 + (l - 1) * 0.5, 4, 0.3)
    greenPatch(p, 0.85, 0.95, 0.42)
    bunker(p, 0.2, 1.15, 0.14)
    patch(p, -0.55, 0.75, 0.3, 1.1, PAVING)
    hedge(p, -0.95, 1.3, 0.8, 0.12)
    for (const x of [-1.2, -0.95]) topiary(p, x, 0.55, 0.36)
    cart(p, -0.55, 0.85)
  },
  drivingrange: (p) => {
    plot(p, 5, 4, LAWN)
    block(p, 4.6, 0.06, 0.8, PAVING, 0, 0.055, 1.2)
    rows(7, -2.3, 2.3, (x) => {
      block(p, 0.05, 0.85, 0.7, golf.trim, x, 0.48, 1.25)
    })
    roof(p, 'gable', 0, 0.9, 1.25, 4.7, 0.85, golf.roof, 0.34)
    rows(6, -2, 2, (x) => {
      block(p, 0.4, 0.012, 0.34, '#4c9a3c', x, 0.092, 1.06)
      block(p, 0.12, 0.05, 0.08, WHITE, x + 0.24, 0.11, 0.95)
    })
    for (const [i, [x, z]] of ([[-1.6, 0], [-0.4, -0.6], [0.9, -0.2], [1.8, -1], [-1.1, -1.4], [0.4, -1.5]] as const).entries()) {
      p.push(part(cylinder(0.24, 0.24, 0.02, 18), i % 2 ? '#5fa845' : SAND, { at: [x, 0.066, z] }))
      flag(p, x, z, 0.4, ['#d8463c', '#ffd23f', '#2f6fd0'][i % 3])
    }
    // Netting on three sides.
    for (const s of [-1, 1]) rows(4, -1.8, 0.7, (z) => drum(p, 0.02, 1.5, STEEL, s * 2.4, 0.8, z, 0.014, 6))
    rows(5, -2.4, 2.4, (x) => drum(p, 0.02, 1.5, STEEL, x, 0.8, -1.88, 0.014, 6))
    for (const y of [0.5, 1, 1.5]) block(p, 4.8, 0.01, 0.01, '#8f979b', 0, y, -1.88)
  },
  puttinggreen: (p) => {
    plot(p, 3, 3, LAWN)
    greenPatch(p, 0, 0, 1.15, 5)
    hedge(p, 0, -1.33, 2.4, 0.16)
    for (const s of [-1, 1]) bush(p, s * 1.25, 1.2, 0.13)
    bench(p, 1.1, -1.05)
    lamp(p, -1.25, 1)
  },
  shortgame: (p) => {
    plot(p, 4, 3, LAWN)
    greenPatch(p, -0.9, -0.55, 0.66, 2)
    greenPatch(p, 1.05, -0.5, 0.55, 1)
    for (const [x, z, r] of [[-1.7, 0.1, 0.2], [0.1, -0.15, 0.26], [1.6, 0.25, 0.2], [0.15, -1.05, 0.2]]) bunker(p, x, z, r)
    block(p, 3.4, 0.02, 0.4, '#4c9a3c', 0, 0.062, 1)
    bench(p, 0, 1.33)
    for (const s of [-1, 1]) bush(p, s * 1.8, -1.25, 0.16)
  },
  golfstudio: (p, l) => {
    house(p, golf, 2, 2, l, { front: 0.55, roof: 'flat', shopfront: true, wall: '#e7e3da', sign: golf.accent })
    block(p, 0.9, 0.42, 0.04, '#17324a', 0, 1.05, 0.58)
    block(p, 0.7, 0.13, 0.05, '#4fae4a', 0, 0.95, 0.585)
    bag(p, 0.75, 0.75, '#2f6fd0')
    topiary(p, -0.75, 0.75)
  },
  minigolf: (p) => {
    plot(p, 4, 3, '#c9b58c')
    for (const [x, z, w, d, t] of [[-1.35, 0.9, 1, 0.3, 0], [0, 0.95, 1.3, 0.3, 0], [1.4, 0.8, 0.3, 0.9, 0], [-1.3, -0.3, 1.1, 0.3, 0], [0.2, -0.3, 1.1, 0.3, 0], [1.3, -0.6, 0.9, 0.3, 0], [-0.2, -1.1, 2.4, 0.3, 0]] as const) {
      block(p, w + 0.08, 0.07, d + 0.08, '#a4543a', x, 0.055, z, [0, t, 0])
      block(p, w, 0.075, d, '#4c9a3c', x, 0.06, z, [0, t, 0])
    }
    // The windmill.
    drum(p, 0.24, 0.9, WHITE, 0.2, 0.5, -0.6, 0.15, 12)
    spike(p, 0.2, 0.24, '#a4543a', 0.2, 0.95, -0.6)
    for (let i = 0; i < 4; i++) p.push(part(box(0.09, 0.44, 0.015), '#d8463c', { at: [0, 0.27, 0] }).rotateZ((i * Math.PI) / 2 + 0.4).translate(0.2, 0.86, -0.37))
    // The castle.
    for (const [x, z] of [[-1.55, -1.1], [-1.05, -1.1]]) {
      drum(p, 0.12, 0.6, STONE, x, 0.35, z, 0.12, 12)
      spike(p, 0.15, 0.24, '#2f6fd0', x, 0.65, z)
    }
    block(p, 0.5, 0.36, 0.16, STONE, -1.3, 0.23, -1.1)
    pond(p, 1.5, -1.1, 0.26)
    palm(p, 1.75, 1.2, 0.8)
    palm(p, -1.8, 0.3, 0.9)
    fence(p, 0, 0, 3.8, 2.8, 0.2, WHITE, 0.6)
  },
  toprange: (p, l) => {
    plot(p, 5, 5, LAWN)
    const decks = l + 1
    block(p, 4.7, 0.05, 1.3, PAVING, 0, 0.06, 1.6)
    for (let f = 0; f <= decks; f++) {
      const y = 0.08 + f * 0.72
      block(p, 4.7, 0.07, 1.15, f === decks ? '#26323c' : '#d8dcdb', 0, y, 1.55)
      if (f === decks) continue
      rows(7, -2.25, 2.25, (x) => block(p, 0.05, 0.68, 0.95, f % 2 ? '#cfd6d8' : golf.trim, x, y + 0.37, 1.6))
      rows(6, -1.88, 1.88, (x) => {
        block(p, 0.42, 0.012, 0.32, '#4c9a3c', x, y + 0.042, 1.3)
        block(p, 0.5, 0.03, 0.03, LAMP, x, y + 0.62, 1.5)
        block(p, 0.3, 0.1, 0.12, ['#1d6b8f', '#7a3f8f', '#2f7d3b'][f % 3], x, y + 0.1, 1.95)
      })
      block(p, 4.7, 0.03, 0.03, '#36c2d6', 0, y, 0.965)
    }
    const top = 0.08 + decks * 0.72
    wing(p, { ...golf, wall: '#33424d', trim: '#e3e8e8' }, { w: 1.3, d: 0.6, z: 2.05, n: 1, shopfront: true, roof: 'none' })
    sign(p, 0, top + 0.22, 2.1, 1.7, '#1d6b8f')
    // Glowing targets out on the field.
    for (const [i, [x, z, r]] of ([[-1.4, 0.1, 0.42], [0.2, -0.5, 0.5], [1.6, -0.1, 0.36], [-0.8, -1.5, 0.4], [1.2, -1.6, 0.44]] as const).entries()) {
      const c = ['#36c2d6', '#e2566a', '#f2c33f', '#9b6be0', '#4fae4a'][i]
      for (const [k, h] of [[1, 0.02], [0.68, 0.03], [0.34, 0.04]]) p.push(part(cylinder(r * k, r * k, h, 22), k === 0.68 ? WHITE : c, { at: [x, 0.055 + h / 2, z] }))
      flag(p, x, z, 0.5, c)
    }
    rows(6, -2.4, 2.4, (x) => drum(p, 0.025, 2.1, STEEL, x, 1.05, -2.38, 0.016, 6))
    for (const s of [-1, 1]) rows(4, -1.6, 0.6, (z) => drum(p, 0.025, 2.1, STEEL, s * 2.4, 1.05, z, 0.016, 6))
    for (const y of [0.7, 1.4, 2.1]) block(p, 4.8, 0.012, 0.012, '#8f979b', 0, y, -2.38)
  },
  islandgreen: (p) => {
    plot(p, 4, 4, LAWN)
    p.push(part(cylinder(1.62, 1.62, 0.03, 30).scale(1.1, 1, 0.82), '#b9b19f', { at: [0, 0.055, -0.45] }))
    pond(p, 0, -0.45, 1.4, 0.075, '#b9b19f')
    p.push(part(cylinder(0.74, 0.82, 0.12, 26), '#8d8478', { at: [0.1, 0.1, -0.6] }))
    p.push(part(cylinder(0.73, 0.73, 0.03, 26), '#5fa845', { at: [0.1, 0.17, -0.6] }))
    p.push(part(cylinder(0.17, 0.17, 0.012, 16).scale(1.4, 1, 0.8), SAND, { at: [0.45, 0.187, -0.3] }))
    flag(p, 0, -0.75, 0.6, '#d8463c', 0.17)
    // A footbridge to the green.
    block(p, 0.72, 0.035, 0.2, WOOD, -1.05, 0.19, -0.6)
    for (const s of [-1, 1]) block(p, 0.72, 0.02, 0.02, WHITE, -1.05, 0.36, -0.6 + s * 0.1)
    for (const x of [-1.38, -1.05, -0.72]) for (const s of [-1, 1]) block(p, 0.02, 0.18, 0.02, WHITE, x, 0.28, -0.6 + s * 0.1)
    block(p, 3, 0.03, 0.42, '#4c9a3c', 0, 0.065, 1.55)
    rows(4, -1.2, 1.2, (x) => block(p, 0.04, 0.03, 0.04, WHITE, x + 0.25, 0.09, 1.5))
    for (const [x, z] of [[-1.7, 1.1], [1.7, 1], [1.65, -1.6], [-1.6, -1.65]]) bush(p, x, z, 0.17)
    tree(p, 1.75, 0.35, 1.2)
    sign(p, -1.55, 0.5, 1.75, 0.5, golf.accent)
    block(p, 0.03, 0.42, 0.03, WOOD, -1.55, 0.25, 1.74)
  },
  longdrive: (p) => {
    plot(p, 3, 6, '#5d9143')
    patch(p, 0, -0.4, 1.7, 4.9, '#6fae4c')
    for (let i = 0; i < 5; i++) {
      block(p, 1.7, 0.008, 0.035, WHITE, 0, 0.069, 1.3 - i * 0.85)
      block(p, 0.3, 0.2, 0.04, ['#2f6fd0', '#3f9a62', '#f2b632', '#ee8a45', '#d8463c'][i], -1.05, 0.2, 1.3 - i * 0.85)
    }
    for (const s of [-1, 1]) block(p, 0.03, 0.008, 4.9, WHITE, s * 0.85, 0.069, -0.4)
    block(p, 2.2, 0.05, 0.5, '#26323c', 0, 0.075, 2.2)
    rows(3, -0.8, 0.8, (x) => block(p, 0.4, 0.012, 0.36, '#4c9a3c', x, 0.106, 2.15))
    for (const s of [-1, 1]) block(p, 0.08, 1.15, 0.08, golf.accent, s * 1.2, 0.62, 2.55)
    block(p, 2.5, 0.3, 0.1, golf.accent, 0, 1.2, 2.55)
    block(p, 1.8, 0.07, 0.11, GOLD, 0, 1.2, 2.556)
    stand(p, 1.14, 0.4, 2, 2, 3, '#d8463c')
    flag(p, 0, -2.6, 0.7, '#d8463c')
  },
  discgolf: (p) => {
    plot(p, 4, 4, LAWN)
    for (const [x, z] of [[-1.3, -1.2], [0.2, -0.75], [1.4, -1.3], [1.3, 0.55]]) {
      p.push(part(cylinder(0.32, 0.32, 0.015, 20), '#6fae4c', { at: [x, 0.06, z] }))
      drum(p, 0.022, 0.75, STEEL, x, 0.42, z, 0.022, 8)
      drum(p, 0.17, 0.05, '#f2b632', x, 0.78, z, 0.17, 16)
      drum(p, 0.17, 0.09, '#8f979b', x, 0.33, z, 0.19, 16)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        p.push(part(box(0.008, 0.4, 0.008), '#c9ced1', { at: [Math.cos(a) * 0.1, 0.57, Math.sin(a) * 0.1], turn: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] }).translate(x, 0, z))
      }
    }
    for (const [x, z, h] of [[-0.6, -1.5, 1.3], [0.8, -1.6, 1.1], [-1.6, 0.1, 1.4], [0.35, 0.45, 1], [1.7, -0.35, 1.2], [-0.7, 0.55, 0.9]]) tree(p, x, z, h)
    rows(3, -1.3, 1.3, (x, i) => {
      block(p, 0.42, 0.03, 0.42, '#b9b19f', x, 0.065, 1.4)
      drum(p, 0.075, 0.015, ['#d8463c', '#2f6fd0', '#f2c33f'][i], x + 0.15, 0.09, 1.55, 0.075, 14)
    })
    bench(p, 0.65, 1.75)
  },
  golfmuseum: (p, l) => {
    house(p, { ...golf, wall: '#ece3cf' }, 3, 3, l, { front: 0.35, roof: 'flat', n: 1 })
    portico(p, golf, 0, 0.35, 1.7, 0.6 + (l - 1) * 0.5, 6, 0.4)
    for (const s of [-1, 1]) statue(p, s * 1.15, 1.05, 0.6)
    if (l > 1) dome(p, 0.5, '#7fa08c', 0, 0.3 + l * STOREY, -0.55, 0.9)
    if (l > 2) spike(p, 0.04, 0.4, GOLD, 0, 0.7 + l * STOREY, -0.55)
  },
  halfway: (p, l) => {
    house(p, golf, 2, 2, l, { front: 0.15, awning: '#d8463c', sign: golf.accent })
    seatsAt(p, [[-0.5, 0.62], [0.5, 0.62]], '#d8463c')
    cart(p, 0, 0.75)
  },
  nineteenth: (p, l) => {
    house(p, { ...golf, wall: '#f1e4c6', trim: '#3f2d20', roof: '#6b4a38' }, 3, 2, l, { front: 0.45, n: 1, roof: 'gable', sign: '#103a2c' })
    chimney(p, -1.1, -0.3, 1.5)
    barrels(p, 0.75, 0.75)
    blooms(p, -0.85, 0.75, 0.9, 0.2)
    block(p, 0.03, 0.8, 0.03, '#3f2d20', 0.35, 0.45, 0.85)
    block(p, 0.26, 0.24, 0.02, '#103a2c', 0.35, 0.75, 0.86)
  },
  fairwaygrill: eatery({ ...golf, wall: '#dfe3d2' }, 3, 3, 0.35, THREE_TABLES, '#103a2c', (p, l) => {
    for (const s of [-1, 1]) topiary(p, s * 1.33, 0.55, 0.45)
    if (l > 1) hedge(p, 0, 1.4, 2.7, 0.08, 0.12)
    flag(p, 1.35, 1.3, 0.8, '#103a2c')
  }),
  clubfitter: shop(golf, 2, 2, '#103a2c', (p) => [[-0.75, '#2f6fd0'], [0.72, '#d8463c']].forEach(([x, c]) => bag(p, x as number, 0.75, c as string))),
  golfoutlet: shop(golf, 3, 2, '#f2b632', (p) => {
    for (const [x, c] of [[-1.2, '#d8463c'], [-0.95, '#2f6fd0'], [0.95, '#f4ecd8'], [1.2, '#103a2c']] as const) bag(p, x, 0.75, c)
    drum(p, 0.16, 0.02, WHITE, 0, 1.1, 0.53, 0.16, 16)
  }),
  golftailor: shop({ ...golf, wall: '#5c4a3c', trim: '#efe3c8', accent: '#7d2f36', roof: '#3f4348' }, 2, 2, '#7d2f36', (p) => {
    // Dressed figures by the window.
    for (const [x, c] of [[-0.72, '#7d5a3a'], [0.72, '#26415e']] as const) {
      drum(p, 0.012, 0.2, STEEL, x, 0.15, 0.72, 0.012, 6)
      drum(p, 0.07, 0.28, c, x, 0.38, 0.72, 0.1, 10)
      drum(p, 0.03, 0.06, '#efe3c8', x, 0.55, 0.72, 0.025, 8)
    }
  }),
  golfacademy: (p, l) => {
    house(p, golf, 3, 3, l, { front: 0.1, n: 1, sign: golf.accent })
    patch(p, 0, 0.95, 2.6, 0.8, '#4c9a3c')
    rows(4, -1, 1, (x) => block(p, 0.05, 0.02, 0.05, WHITE, x + 0.25, 0.08, 0.95))
    block(p, 0.5, 0.36, 0.03, WHITE, -1.2, 0.5, 0.45)
    for (const f of [-0.2, 0.2]) block(p, 0.02, 0.5, 0.02, STEEL, -1.2 + f, 0.3, 0.44)
    bag(p, 1.3, 0.45, '#2f6fd0')
  },
  caddiehouse: (p, l) => {
    house(p, golf, 2, 2, l, { front: 0.4, n: 1 })
    porch(p, golf, 0, 0.4, 1.5, 0.45)
    for (const [i, x] of [-0.65, -0.45, 0.5, 0.7].entries()) bag(p, x, 0.72, ['#d8463c', '#103a2c', '#2f6fd0', '#f2b632'][i])
  },
  cartbarn: (p) => {
    plot(p, 3, 2, '#8d8f8c')
    block(p, 2.7, 0.75, 0.08, golf.wall, 0, 0.42, -0.8)
    for (const x of [-1.31, 0, 1.31]) block(p, 0.08, 0.75, 1.05, golf.wall, x, 0.42, -0.3)
    roof(p, 'hip', 0, 0.82, -0.3, 2.7, 1.1, golf.roof)
    rows(5, -1.08, 1.08, (x, i) => cart(p, x, -0.25, i % 2 ? '#e9e4d6' : WHITE))
    cart(p, 0.7, 0.65)
    lamp(p, -1.3, 0.8)
  },
  starter: (p) => {
    plot(p, 1, 1, PAVING)
    wing(p, golf, { w: 0.6, d: 0.5, z: -0.12, every: 1.7 })
    clock(p, 0, 0.92, 0.2, 0.1)
    block(p, 0.24, 0.18, 0.02, golf.accent, 0.33, 0.35, 0.33)
    bush(p, -0.35, 0.33, 0.09)
  },
  greenkeeper: (p) => {
    house(p, { ...golf, wall: '#5f7a63' }, 3, 3, 1, { front: -0.2, roof: 'gable', sides: 'nw', door: false, ground: '#9a958a' })
    for (const x of [-0.75, 0.3]) block(p, 0.85, 0.6, 0.03, '#e6e0cf', x, 0.36, -0.18)
    for (const [i, x] of [-1.05, -0.35, 0.35].entries()) {
      block(p, 0.55, 0.3, 0.05, STONE, x, 0.2, 1.28)
      p.push(part(new THREE.ConeGeometry(0.24, 0.22, 10), [SAND, '#5a4030', '#8f979b'][i], { at: [x, 0.16, 1] }))
    }
    vehicle(p, 0.95, 0.5, '#2f7d3b', { w: 0.3, length: 0.55, h: 0.2, cab: 0.2 })
    drum(p, 0.13, 0.4, '#8f979b', -0.6, 0.18, 0.4, 0.13, 14)
  },
  pumphouse: (p) => {
    house(p, { ...golf, wall: '#a4705a' }, 2, 2, 1, { front: 0.1, sides: 'ew' })
    pond(p, 0.45, 0.6, 0.27)
    for (const x of [-0.6, -0.35]) {
      drum(p, 0.05, 0.4, '#2f6fd0', x, 0.25, 0.4, 0.05, 10)
      ring(p, 0.08, 0.014, '#d8463c', x, 0.48, 0.4)
    }
    block(p, 0.6, 0.06, 0.06, '#2f6fd0', -0.1, 0.12, 0.42)
  },
  grandstand: (p) => {
    plot(p, 4, 2, LAWN)
    stand(p, 0, 0.4, 3.6, 6, 0, '#103a2c')
    for (const x of [-1.7, 0, 1.7]) block(p, 0.05, 1.5, 0.05, WHITE, x, 0.8, -0.75)
    block(p, 3.8, 0.04, 1.4, WHITE, 0, 1.52, -0.2, [0.12, 0, 0])
    rows(4, -1.6, 1.6, (x, i) => flag(p, x, -0.78, 0.5, i % 2 ? '#d8463c' : '#103a2c', 1.5))
  },
  scoreboard: (p) => {
    plot(p, 2, 1, LAWN)
    for (const s of [-1, 1]) block(p, 0.07, 1.3, 0.07, WHITE, s * 0.75, 0.7, -0.1)
    block(p, 1.7, 0.85, 0.08, '#103a2c', 0, 0.95, -0.1)
    block(p, 1.76, 0.05, 0.1, GOLD, 0, 1.4, -0.1)
    for (let r = 0; r < 5; r++) {
      block(p, 0.5, 0.05, 0.02, WHITE, -0.5, 1.25 - r * 0.14, -0.05)
      for (let c = 0; c < 6; c++) block(p, 0.07, 0.07, 0.02, (r + c) % 4 ? WHITE : '#d8463c', -0.08 + c * 0.14, 1.25 - r * 0.14, -0.05)
    }
    for (const s of [-1, 1]) blooms(p, s * 0.5, 0.25, 0.7, 0.2, 6)
  },

  // ---- Resort ----
  palacehotel: (p, l) => {
    palace(p, resort, 8, 6, l)
    for (const s of [-1, 1]) for (const z of [0.9, 2.2]) tree(p, s * 3.6, z, 0.8)
    if (l > 4) for (const s of [-1, 1]) for (const x of [1.3, 2.3, 3.2]) statue(p, s * x, 2.55, 0.5)
  },
  boutiquehotel: (p, l) => {
    house(p, { ...resort, wall: '#e9d9c2', roof: '#4a4f57' }, 4, 3, l, { front: 0.55, n: 2, shopfront: true, sign: resort.accent, awning: '#7c2f3a' })
    for (const x of [-1.5, -0.75, 0.75, 1.5]) topiary(p, x, 0.95, 0.4)
    block(p, 0.7, 0.02, 0.9, '#7c2f3a', 0, 0.07, 1)
  },
  familysuites: (p, l) => {
    plot(p, 5, 3, LAWN)
    for (const [i, x] of [-1.6, 0, 1.6].entries()) wing(p, { ...resort, kind: 'hip', wall: ['#f4d9a8', '#cfe0e2', '#f0c9b4'][i], roof: '#8d4a38' }, { x, z: -0.55 + (i % 2) * 0.12, w: 1.45, d: 1.5, n: l + (i === 1 ? 1 : 0), balcony: true })
    for (const [x, c] of [[-1.4, '#d8463c'], [1.4, '#2f6fd0']] as const) {
      block(p, 0.05, 0.4, 0.05, WOOD, x, 0.25, 0.9)
      block(p, 0.16, 0.02, 0.5, c, x, 0.28, 1.12, [0.7, 0, 0])
    }
    water(p, 0, 1, 1.2 + l * 0.2, 0.5)
    if (l > 1) loungers(p, [-0.9, 0.9], 1, '#ffffff')
    if (l > 2) for (const x of [-2.2, 2.2]) tree(p, x, 1.1, 1)
  },
  skytower: (p, l) => {
    const st: Style = { ...resort, wall: '#f1ece1', kind: 'flat' }
    plot(p, 4, 4, LAWN)
    patch(p, 0, 1.3, 1.2, 1.3, PAVING)
    // Every level adds floors, and the glass crown moves up.
    const floors = [0, 4, 6, 9, 12, 16][l]
    wing(p, st, { w: 3.4, d: 2.4, z: -0.5, n: 1, roof: 'flat', shopfront: true })
    const h = floors * 0.5
    block(p, 1.9, h, 1.5, '#e8e2d4', 0, 0.8 + h / 2, -0.5)
    for (let f = 0; f < floors; f++) {
      const y = 1.05 + f * 0.5
      glass(p, 0, y, 0.262, 1.8, 0.36)
      glass(p, 0, y, -1.262, 1.8, 0.36, 2)
      glass(p, 0.962, y, -0.5, 1.4, 0.36, 1)
      glass(p, -0.962, y, -0.5, 1.4, 0.36, 3)
      block(p, 2.12, 0.035, 1.74, WHITE, 0, y - 0.24, -0.5)
    }
    const top = 0.8 + h
    if (l >= 3) for (const s of [-1, 1]) block(p, 0.16, h + 0.5, 1.62, st.wall, s * 1.02, 0.8 + (h + 0.5) / 2, -0.5)
    if (l < 3) roof(p, 'flat', 0, top, -0.5, 1.9, 1.5, WHITE)
    else {
      block(p, 1.7, 0.5, 1.3, GLASS, 0, top + 0.25, -0.5)
      roof(p, 'flat', 0, top + 0.5, -0.5, 1.7, 1.3, WHITE)
      water(p, 0, -0.1, 0.9, 0.3, top + 0.03)
    }
    if (l >= 4) {
      spike(p, 0.09, 1.3, GOLD, 0, top + 0.6, -0.5)
      for (const s of [-1, 1]) palm(p, s * 1.35, 0.35, 1.4)
    }
    if (l >= 5) {
      p.push(part(new THREE.CylinderGeometry(0.2, 1.2, 0.8, 4, 1).rotateY(Math.PI / 4).scale(1.05, 1, 0.8), GOLD, { at: [0, top + 1.03, -0.5] }))
      for (const s of [-1, 1]) block(p, 0.04, h, 0.04, GOLD, s * 0.72, 0.8 + h / 2, 0.285)
    }
    portico(p, st, 0, 0.7, 1.1, 0.6, 4, 0.4)
    if (l >= 2) for (const s of [-1, 1]) fountain(p, s * 1.35, 1.4, 0.3)
    else for (const s of [-1, 1]) blooms(p, s * 1.3, 1.4, 0.9, 0.5)
  },
  chalet: (p, l) => {
    house(p, { ...hunting, roof: '#6b4a38' }, 2, 2, l, { front: 0.35, inset: 0.3, ground: LAWN, low: l < 3 })
    pond(p, 0.55, 0.68, 0.18, 0.12, WOOD)
    if (l > 1) porch(p, hunting, -0.25, 0.35, 0.9, 0.4)
    blooms(p, -0.55, 0.85, 0.7, 0.14, 6)
  },
  finedining: (p, l) => {
    house(p, resort, 3, 3, l, { front: 0.55, n: 1, shopfront: true, sign: '#26292d' })
    block(p, 0.6, 0.02, 0.8, '#7c2f3a', 0, 0.07, 1)
    for (const s of [-1, 1]) {
      topiary(p, s * 0.5, 0.95, 0.5)
      pond(p, s * 1.05, 1, 0.22)
    }
  },
  steakhouse: eatery({ ...resort, wall: '#7e3f30', kind: 'gable', roof: '#3f3a36' }, 3, 3, 0.35, THREE_TABLES, '#26292d', (p) => chimney(p, 1.1, -0.8, 1.7, '#5a5148', 0.3)),
  trattoria: eatery({ ...resort, wall: '#e3a878', kind: 'hip', roof: '#a8543c' }, 3, 3, 0.3, [[-0.95, 0.85], [0, 0.95], [0.95, 0.85]], '#4c9a3c', (p) => {
    dome(p, 0.24, '#c9775a', -1.15, 0.05, 0.42)
    // Vines over the terrace.
    for (const x of [-1.4, 1.4]) block(p, 0.05, 1.05, 0.05, WOOD, x, 0.55, 1.35)
    hedge(p, 0, 1.36, 2.7, 0.06, 0.14)
  }),
  sushibar: (p, l) => {
    house(p, { ...resort, wall: '#e8dcc4', trim: '#3b2a20', roof: '#33383d', kind: 'hip' }, 2, 2, l, { front: 0.45, shopfront: true, sign: '#b5342c' })
    for (const x of [-0.55, 0, 0.55]) p.push(part(new THREE.SphereGeometry(0.07, 10, 8), '#d8463c', { at: [x, 0.62, 0.6] }))
    drum(p, 0.13, 0.12, STONE, 0.7, 0.1, 0.75, 0.1, 10)
    tree(p, -0.72, 0.75, 0.5)
  },
  patisserie: eatery({ ...resort, wall: '#f3cdd2', roof: '#7d6a70' }, 2, 2, 0.2, TWO_TABLES, '#e58fa0', (p) => {
    drum(p, 0.13, 0.1, '#d9a760', 0, 0.85, 0.3, 0.13, 12)
    p.push(part(new THREE.SphereGeometry(0.1, 10, 8), '#d8463c', { at: [0, 0.96, 0.3] }))
  }),
  cocktailbar: (p, l) => {
    house(p, { ...resort, wall: '#2f3b45', trim: GOLD, roof: '#26292d' }, 2, 2, l, { front: 0.45, shopfront: true })
    // A glass in lights.
    p.push(part(cylinder(0.17, 0.01, 0.17, 14), LAMP, { at: [0, 0.95, 0.52] }))
    block(p, 0.02, 0.16, 0.02, LAMP, 0, 0.8, 0.52)
    block(p, 0.14, 0.02, 0.05, LAMP, 0, 0.72, 0.52)
    bulbs(p, -0.8, 0.8, 0.8, 0.8, 0.7)
    for (const s of [-1, 1]) block(p, 0.03, 0.7, 0.03, STEEL, s * 0.82, 0.4, 0.8)
  },
  casino: (p, l) => {
    const st: Style = { ...resort, wall: '#f0e2c4', roof: '#7c2f3a', accent: '#7c2f3a' }
    palace(p, st, 5, 4, l, { front: 0.4, dome: GOLD })
    // Lights along the front.
    for (const y of [0.72, 0.78]) rows(24, -1.2, 1.2, (x) => block(p, 0.035, 0.035, 0.035, LAMP, x, y + (l > 2 ? 0.5 : 0), 0.95))
    sign(p, 0, 0.75 + (l > 2 ? 0.5 : 0), 0.92, 1.8, '#7c2f3a')
    block(p, 0.7, 0.02, 1, '#b5342c', 0, 0.08, 1.45)
    for (const s of [-1, 1]) {
      palm(p, s * 2.2, 1.5, 1.2)
      if (l > 1) lamp(p, s * 0.6, 1.8)
      if (l > 3) fountain(p, s * 1.4, 1.45, 0.34)
    }
  },
  theatre: (p, l) => {
    house(p, { ...resort, wall: '#e6d3b0', roof: '#4a4f57' }, 4, 4, l, { front: 1, n: 2, inset: 0.3, shopfront: true })
    block(p, 1.8, 0.3, 0.6, '#7c2f3a', 0, 0.85, 1.25)
    rows(16, -0.85, 0.85, (x) => {
      block(p, 0.04, 0.04, 0.04, LAMP, x, 1.02, 1.56)
      block(p, 0.04, 0.04, 0.04, LAMP, x, 0.7, 1.56)
    })
    block(p, 1.5, 0.14, 0.02, '#fff3cf', 0, 0.86, 1.56)
    block(p, 2, 1, 1, resort.wall, 0, 1.6 + (l - 1) * STOREY, -1.2)
    for (const s of [-1, 1]) {
      drum(p, 0.09, 1.2, WHITE, s * 1.2, 0.65, 1.12, 0.08, 14)
      lamp(p, s * 1.6, 1.7)
    }
  },
  cinema: (p) => {
    house(p, { ...resort, wall: '#d9c7b0' }, 3, 2, 1, { front: 0.45, n: 1, roof: 'flat', shopfront: true })
    block(p, 0.4, 1.7, 0.2, '#b5342c', 0, 0.95, 0.5)
    for (let i = 0; i < 6; i++) block(p, 0.12, 0.12, 0.03, LAMP, 0, 0.75 + i * 0.17, 0.61)
    block(p, 1.7, 0.16, 0.5, '#b5342c', 0, 0.66, 0.68)
    for (const s of [-1, 1]) block(p, 0.3, 0.42, 0.03, '#2f6fd0', s * 1.15, 0.42, 0.49)
  },
  nightclub: (p, l) => {
    house(p, { ...resort, wall: '#3a3350', trim: '#8a5fd0', roof: '#26292d' }, 3, 3, l, { front: 0.8, roof: 'flat', every: 1.2 })
    ring(p, 0.34, 0.03, LAMP, 0, 0.5 + l * STOREY * 0.8, 0.84, [0, 0, 0])
    ring(p, 0.22, 0.03, '#ff5da2', 0, 0.5 + l * STOREY * 0.8, 0.84, [0, 0, 0])
    p.push(part(new THREE.IcosahedronGeometry(0.2, 1), '#dfe7ef', { at: [0, 0.6 + l * STOREY, -0.2] }))
    for (const s of [-1, 1]) {
      block(p, 0.12, 0.7, 0.12, '#8a5fd0', s * 0.5, 0.4, 1)
      block(p, 0.14, 0.05, 0.14, LAMP, s * 0.5, 0.78, 1)
    }
    block(p, 0.7, 0.02, 0.6, '#7c2f3a', 0, 0.07, 1.1)
  },
  gallery: (p) => {
    house(p, { ...resort, wall: '#f4f2ec' }, 3, 2, 1, { front: 0.45, roof: 'flat', shopfront: true })
    rows(4, -1, 1, (x) => p.push(part(new THREE.CylinderGeometry(0.01, 0.3, 0.3, 4, 1).rotateY(Math.PI / 4), GLASS, { at: [x, 0.95, -0.2] })))
    ring(p, 0.2, 0.06, '#d8463c', -0.95, 0.32, 0.75, [0, 0.5, 0])
    p.push(part(new THREE.IcosahedronGeometry(0.16, 0), GOLD, { at: [0.95, 0.24, 0.75] }))
  },
  kidsclub: (p) => {
    plot(p, 3, 3, LAWN)
    wing(p, { ...resort, wall: '#ffd98a', roof: '#d8463c', accent: '#2f6fd0', kind: 'hip' }, { w: 2.4, d: 0.95, z: -0.85 })
    patch(p, 0.3, 0.55, 2.1, 1.3, '#d9a05a')
    for (const [x, c] of [[0.1, '#2f6fd0'], [0.75, '#d8463c']] as const) {
      block(p, 0.26, 0.75, 0.26, c, x, 0.42, 0.45)
      spike(p, 0.24, 0.26, '#ffd23f', x, 0.8, 0.45)
    }
    block(p, 0.42, 0.04, 0.12, WOOD, 0.42, 0.55, 0.45)
    block(p, 0.2, 0.025, 0.7, '#ffd23f', 0.1, 0.32, 0.9, [0.65, 0, 0])
    for (const s of [-1, 1]) block(p, 0.03, 0.7, 0.03, STEEL, -0.85 + s * 0.35, 0.4, 0.6)
    block(p, 0.76, 0.03, 0.03, STEEL, -0.85, 0.75, 0.6)
    for (const s of [-1, 1]) {
      block(p, 0.12, 0.02, 0.08, '#d8463c', -0.85 + s * 0.16, 0.24, 0.6)
      for (const f of [-0.05, 0.05]) block(p, 0.007, 0.5, 0.007, STEEL, -0.85 + s * 0.16 + f, 0.49, 0.6)
    }
    drum(p, 0.3, 0.08, '#2f6fd0', 1, 0.09, 1.05, 0.3, 16)
    fence(p, 0, 0, 2.8, 2.8, 0.2, '#ffd23f', 0.6)
  },
  fitness: (p, l) => {
    house(p, { ...resort, wall: '#dfe3e2' }, 3, 2, l, { front: 0.5, roof: 'flat', shopfront: true, every: 2.6, sign: '#1f6b4a' })
    for (const x of [-0.95, 0.95]) {
      block(p, 0.4, 0.03, 0.03, STEEL, x, 0.95, 0.54)
      for (const s of [-1, 1]) block(p, 0.05, 0.16, 0.05, '#26292d', x + s * 0.18, 0.95, 0.54)
    }
    bench(p, 1, 0.8)
  },
  thermalbaths: (p, l) => {
    const st: Style = { ...resort, wall: '#efe3cc', roof: '#9a6a50', kind: 'hip' }
    plot(p, 5, 4, '#e2d6bd')
    wing(p, st, { w: 4.5, d: 1.1, z: -1.35, n: l > 2 ? 2 : 1, roof: l > 3 ? 'flat' : 'hip' })
    water(p, 0, 0.55, 2.4, 1.3)
    const columns = [0, 0, 5, 7, 9, 9][l]
    // A colonnade grows around the pool.
    if (columns) {
      const h = l > 3 ? 1 : 0.7
      for (const s of [-1, 1]) {
        rows(columns >> 1 || 1, -0.55, 1.65, (z) => drum(p, 0.055, h, WHITE, s * 1.6, 0.05 + h / 2, z, 0.045, 12))
        block(p, 0.16, 0.1, 2.5, st.trim, s * 1.6, h + 0.1, 0.55)
        if (l > 2) {
          block(p, 0.7, 0.06, 2.6, st.roof, s * 1.95, h + 0.2, 0.55, [0, 0, s * -0.16])
          water(p, s * 2.08, 0.55, 0.5, 1.8)
        }
      }
      if (l > 2) {
        rows(columns, -1.6, 1.6, (x) => drum(p, 0.05, h, WHITE, x, 0.05 + h / 2, 1.72, 0.042, 12))
        block(p, 3.4, 0.12, 0.18, st.trim, 0, h + 0.12, 1.72)
      }
    }
    if (l > 3) {
      const r = l > 4 ? 0.85 : 0.6
      drum(p, r, 0.5, st.wall, 0, 1.65, -1.2, r, 24)
      drum(p, r + 0.06, 0.06, GOLD, 0, 1.92, -1.2, r + 0.06, 24)
      dome(p, r, l > 4 ? GOLD : '#7fa08c', 0, 1.94, -1.2, 0.85)
      spike(p, 0.04, 0.35, GOLD, 0, 1.94 + r * 0.85, -1.2)
    }
    if (l > 4) {
      for (const s of [-1, 1]) {
        tower(p, { ...st, roof: GOLD }, s * 2.1, -1.35, 0.32, 3, 'dome')
        statue(p, s * 1.2, 1.4, 0.6)
      }
      fountain(p, 0, 0.55, 0.3)
    }
    if (l < 3) loungers(p, [-2, -1.6, 1.6, 2].filter((x) => l < 2 || Math.abs(x) > 1.8), 0.6, '#ffffff')
    for (const s of [-1, 1]) topiary(p, s * 0.6, -0.62, 0.4)
  },
  observatory: (p) => {
    plot(p, 2, 2, LAWN)
    drum(p, 0.72, 0.9, '#f1ece1', 0, 0.5, -0.1, 0.72, 24)
    drum(p, 0.77, 0.07, WHITE, 0, 0.95, -0.1, 0.77, 24)
    dome(p, 0.7, '#8fa3ab', 0, 0.98, -0.1)
    block(p, 0.2, 0.72, 0.6, '#26292d', 0, 1.34, 0.22, [-0.5, 0, 0])
    p.push(part(cylinder(0.09, 0.11, 0.8, 14), '#e9e4d6', { turn: [0.8, 0, 0] }).translate(0, 1.5, 0.45))
    block(p, 0.28, 0.46, 0.06, resort.accent, 0, 0.28, 0.62)
    for (let i = 1; i < 6; i++) p.push(part(new THREE.PlaneGeometry(0.2, 0.32).translate(0, 0, 0.73).rotateY(i * 1.05), GLASS, { at: [0, 0.5, -0.1] }))
    for (const s of [-1, 1]) bush(p, s * 0.78, 0.75, 0.13)
  },
  ballroom: (p, l) => {
    const st: Style = { ...resort, wall: '#f6ead2', kind: 'mansard' }
    house(p, st, 4, 4, l, { front: 0.75, n: 1, inset: 0.3, every: 1.5 })
    for (const x of [-1.3, -0.75, 0.75, 1.3]) glass(p, x, 0.5, 0.78, 0.34, 0.6)
    portico(p, st, 0, 0.75, 1.3, 0.7 + (l - 1) * 0.3, 4, 0.45)
    fountain(p, 0, 1.6, 0.24)
    for (const s of [-1, 1]) {
      topiary(p, s * 0.9, 1.35, 0.5)
      blooms(p, s * 1.45, 1.55, 0.7, 0.4)
    }
  },
  chapel: (p) => {
    plot(p, 2, 3, LAWN)
    const st: Style = { ...resort, wall: WHITE, roof: '#5d6b73', kind: 'gable' }
    wing(p, st, { w: 1.05, d: 1.7, z: -0.45, door: false, sides: 'ew', every: 1.8, n: 1 })
    block(p, 0.52, 1.5, 0.5, WHITE, 0, 0.8, 0.5)
    spike(p, 0.36, 1, '#5d6b73', 0, 1.55, 0.5, 4)
    block(p, 0.025, 0.24, 0.025, GOLD, 0, 2.62, 0.5)
    block(p, 0.13, 0.025, 0.025, GOLD, 0, 2.65, 0.5)
    block(p, 0.26, 0.46, 0.04, WOOD, 0, 0.28, 0.76)
    ring(p, 0.11, 0.015, GOLD, 0, 1.05, 0.76, [0, 0, 0])
    patch(p, 0, 1.12, 0.4, 0.7, PAVING)
    for (const s of [-1, 1]) {
      blooms(p, s * 0.55, 1.1, 0.4, 0.6)
      rows(3, -1, 0.2, (z) => bush(p, s * 0.78, z, 0.12))
    }
  },
  conference: (p, l) => {
    house(p, { ...resort, wall: '#e5e1d6', roof: '#8f979b' }, 5, 3, l, { front: 0.6, n: 1, roof: 'flat', shopfront: true, every: 2.8 })
    drum(p, 0.62, 0.62 + l * 0.45, '#cfd9dc', 0, 0.4 + l * 0.2, 0.5, 0.62, 24)
    for (let i = -2; i <= 2; i++) p.push(part(new THREE.PlaneGeometry(0.28, 0.4 + l * 0.4).translate(0, 0, 0.63).rotateY(i * 0.48), GLASS, { at: [0, 0.4 + l * 0.2, 0.5] }))
    rows(5, -2, 2, (x, i) => i !== 2 && flag(p, x, 1.2, 1, ['#d8463c', '#2f6fd0', '#fff', '#2f7d3b', '#f2b632'][i]))
  },
  boutique: shop({ ...resort, wall: '#f0e7df' }, 2, 2, '#26292d', (p) => {
    for (const s of [-1, 1]) {
      drum(p, 0.05, 0.3, s < 0 ? '#d8463c' : '#2a9fae', s * 0.5, 0.35, 0.53, 0.02, 8)
      topiary(p, s * 0.8, 0.75, 0.36)
    }
  }),
  jeweller: (p, l) => {
    house(p, { ...resort, wall: '#2c4a5a', trim: GOLD, accent: '#17324a' }, 2, 2, l, { front: 0.5, shopfront: true, awning: '#17324a' })
    p.push(part(new THREE.OctahedronGeometry(0.17, 0), '#cfeefa', { at: [0, 1, 0.56] }))
    for (const s of [-1, 1]) topiary(p, s * 0.78, 0.75, 0.4, GOLD)
  },
  giftshop: shop({ ...resort, wall: '#cfe0d6', kind: 'gable', roof: '#7a5a48' }, 2, 2, '#e0793a', (p) => {
    block(p, 0.3, 0.42, 0.06, '#e9e4d6', 0.72, 0.28, 0.72, [0, -0.4, 0])
    for (let i = 0; i < 6; i++) block(p, 0.07, 0.09, 0.02, ['#d8463c', '#2f6fd0', '#4fae4a'][i % 3], 0.65 + (i % 3) * 0.08, 0.22 + (i > 2 ? 0.14 : 0), 0.77, [0, -0.4, 0])
    crate(p, -0.72, 0.72)
  }),
  concierge: (p) => {
    plot(p, 2, 2, PAVING)
    drum(p, 0.55, 0.72, resort.wall, 0, 0.4, -0.1, 0.55, 8)
    for (let i = 0; i < 8; i++) p.push(part(new THREE.PlaneGeometry(0.24, 0.42).translate(0, 0, 0.545).rotateY((i * Math.PI) / 4 + Math.PI / 8), GLASS, { at: [0, 0.42, -0.1] }))
    spike(p, 0.8, 0.5, resort.roof, 0, 0.74, -0.1, 16)
    dome(p, 0.09, GOLD, 0, 1.2, -0.1)
    block(p, 0.24, 0.3, 0.14, WOOD, 0.62, 0.2, 0.6)
    dome(p, 0.05, GOLD, 0.62, 0.35, 0.6)
    for (const [i, x] of [-0.72, -0.5].entries()) block(p, 0.16, 0.22 + i * 0.05, 0.12, ['#7a4a2b', '#2f6fd0'][i], x, 0.16, 0.7)
    for (const s of [-1, 1]) flag(p, s * 0.8, -0.75, 1, resort.accent)
  },
  medical: (p) => {
    house(p, { ...resort, wall: WHITE, roof: '#8f979b' }, 3, 2, 1, { front: 0.4, roof: 'flat', shopfront: true, n: 1 })
    block(p, 0.4, 0.12, 0.05, '#d8463c', 0, 0.93, 0.44)
    block(p, 0.12, 0.4, 0.05, '#d8463c', 0, 0.93, 0.44)
    vehicle(p, 0.95, 0.62, WHITE, { w: 0.3, length: 0.62, h: 0.3 })
    block(p, 0.31, 0.05, 0.3, '#d8463c', 0.95, 0.32, 0.5)
    block(p, 0.16, 0.04, 0.05, '#2f6fd0', 0.95, 0.46, 0.7)
    bush(p, -1.2, 0.75, 0.13)
  },
  airport: (p) => {
    // The runway lies along the north side, the apron in the middle and the terminal to the south. Transport.ts holds the way planes take.
    plot(p, 30, 10, LAWN)
    const tar = (x: number, z: number, w: number, d: number, y = 0.06) => block(p, w, 0.012, d, '#4b4e53', x, y, z)
    const paint = (x: number, z: number, w: number, d: number, color = '#eceae2') => block(p, w, 0.008, d, color, x, 0.071, z)
    tar(0, -3.2, 29.8, 3)
    tar(0, 0.2, 27.2, 3.9)
    tar(0, 3.95, 9.4, 1.9)
    for (const s of [-1, 1]) {
      paint(0, -3.2 + s * 1.36, 29.4, 0.05)
      for (let i = 0; i < 8; i++) paint(s * 13.9, -4.35 + i * 0.33, 1.3, 0.16)
      paint(s * 10.6, -3.2, 1.2, 0.5)
      // Where planes hold before the runway.
      paint(s * 12.4, -1.55, 1.7, 0.04, '#e3b52c')
      paint(s * 12.8, -1.1, 0.05, 1.3, '#e3b52c')
    }
    for (let x = -8.6; x <= 8.7; x += 1.72) paint(x, -3.2, 0.95, 0.07)
    paint(0, 0, 25.6, 0.05, '#e3b52c')
    paint(1.5, 0.3, 0.05, 0.6, '#e3b52c')
    // Lights along the runway.
    for (let x = -14.4; x <= 14.5; x += 1.8) for (const z of [-4.82, -1.6]) drum(p, 0.03, 0.07, LAMP, x, 0.09, z, 0.03, 6)

    // The terminal: a glass hall under a wide roof, with the control tower beside it.
    const st: Style = { ...resort, wall: '#eef0ec', roof: '#5f6b70', accent: '#1f6b4a' }
    wing(p, st, { w: 6.2, d: 1.5, z: 3.25, roof: 'none', shopfront: true, every: 1.2 })
    for (let i = 0; i < 9; i++) glass(p, -2.7 + i * 0.675, 0.42, 2.48, 0.56, 0.46, 2)
    block(p, 7, 0.09, 2.15, '#5f6b70', 0, 0.83, 3.3)
    block(p, 7.06, 0.05, 2.2, WHITE, 0, 0.77, 3.3)
    block(p, 2.6, 0.24, 1.3, '#eef0ec', 0, 0.98, 3.2)
    for (let i = 0; i < 4; i++) for (const [z, turn] of [[3.86, 0], [2.54, 2]] as const) glass(p, -0.95 + i * 0.63, 0.98, z, 0.52, 0.15, turn)
    block(p, 2.8, 0.06, 1.5, '#5f6b70', 0, 1.13, 3.2)
    for (const x of [-3.2, -1.6, 1.6, 3.2]) drum(p, 0.035, 0.72, WHITE, x, 0.41, 4.26, 0.035, 8)
    sign(p, 0, 0.93, 4.36, 1.5, '#1f6b4a')
    drum(p, 0.34, 1.5, '#eef0ec', 4.3, 0.8, 3.2, 0.28, 16)
    drum(p, 0.42, 0.06, '#5f6b70', 4.3, 1.55, 3.2, 0.5, 16)
    drum(p, 0.45, 0.32, GLASS, 4.3, 1.74, 3.2, 0.52, 10)
    drum(p, 0.56, 0.06, '#1f6b4a', 4.3, 1.93, 3.2, 0.5, 16)
    drum(p, 0.012, 0.6, STEEL, 4.3, 2.25, 3.2, 0.012, 6)
    drum(p, 0.03, 0.05, '#d32a20', 4.3, 2.56, 3.2, 0.03, 8)

    // Hangars, with their doors open to the apron.
    for (const [x, w] of [[-10.9, 4.2], [-6.5, 3]] as const) {
      tar(x, 2.4, w, 1)
      const shell = new THREE.CylinderGeometry(w / 2, w / 2, 2.1, 28, 1, false, -Math.PI / 2, Math.PI)
      p.push(part(shell.rotateX(-Math.PI / 2).scale(1, 0.62, 1), '#c3cacc', { at: [x, 0.06, 3.7] }))
      block(p, w * 0.7, w * 0.21, 0.04, '#23282c', x, 0.06 + w * 0.105, 2.64)
      for (const s of [-1, 1]) block(p, w * 0.17, w * 0.2, 0.05, '#1f6b4a', x + s * w * 0.36, 0.06 + w * 0.1, 2.62)
    }
    // Fuel, a baggage train and the windsock.
    for (const x of [8.3, 9.4]) {
      drum(p, 0.42, 0.62, WHITE, x, 0.37, 3.6, 0.42, 20)
      drum(p, 0.42, 0.07, '#c9301f', x, 0.5, 3.6, 0.425, 20)
      drum(p, 0.42, 0.08, '#dfe3e3', x, 0.72, 3.6, 0.2, 20)
    }
    fence(p, 8.85, 3.6, 2.5, 1.4, 0.24, STEEL)
    vehicle(p, 6.7, 3.1, '#d9a92c', { length: 1, h: 0.34 })
    for (let i = 0; i < 3; i++) {
      block(p, 0.36, 0.05, 0.26, '#3b5f8a', -2.4 - i * 0.44, 0.15, 1.7)
      block(p, 0.24, 0.13, 0.18, ['#7a3b2a', '#33443a', '#26292d'][i], -2.4 - i * 0.44, 0.24, 1.7)
    }
    block(p, 0.4, 0.2, 0.24, '#d9a92c', -1.9, 0.2, 1.7)
    drum(p, 0.025, 1.1, WHITE, 13.4, 0.6, 3.6, 0.02, 8)
    for (let i = 0; i < 4; i++) p.push(part(new THREE.CylinderGeometry(0.1 - i * 0.015, 0.115 - i * 0.015, 0.17, 12), i % 2 ? WHITE : '#e8652a', { at: [13.4 + 0.1 + i * 0.165, 1.1 - i * 0.03, 3.6], turn: [0, 0, -Math.PI / 2 - 0.18] }))
    for (const x of [-4.2, 5.4]) hedgerow(p, x, 4.72, 1.2)
    for (const x of [11.2, 12.2, -13.6]) tree(p, x, 3.7, 0.8)
    for (const x of [-4.4, 4.7]) lamp(p, x, 4.5, 0.7)
  },
  ferryport: (p) => {
    // Deck on the left, with the pier to the south of it. The ferry lies in the open water on the right. The water is at y = 0.
    const y = 0.35
    for (const x of [-2.32, -1.5, -0.68]) for (let z = -3.7; z <= 3.8; z += 1.5) drum(p, 0.06, 2, '#6b4a2e', x, -0.7, z, 0.06, 8)
    block(p, 2, 0.1, 8, DECK, -1.5, y - 0.05, 0)
    for (let z = -3.9; z < 4; z += 0.2) block(p, 1.98, 0.006, 0.012, '#7d5a38', -1.5, y + 0.001, z)
    block(p, 0.07, 0.16, 8, '#5a3d25', -0.52, y - 0.08, 0)
    // The waiting room.
    const st: Style = { ...marina, wall: '#f4f2ea', roof: '#2a5f7f', accent: '#1f6b4a', kind: 'hip' }
    wing(p, st, { w: 1.2, d: 2.6, x: -1.75, z: -0.2, y, every: 1.7, roof: 'hip', door: false })
    block(p, 0.05, 0.46, 0.34, '#1f6b4a', -1.13, y + 0.28, 0.5)
    awning(p, -1.02, y + 0.62, -0.2, 0.2, '#1f6b4a')
    sign(p, -1.75, y + 0.62, 1.14, 0.9, '#1c3a5c')
    clock(p, -1.75, y + 1.02, 1.14, 0.1)
    // Two gangways out to where the ferry lies.
    for (const z of [-1.6, 1.4]) {
      block(p, 0.62, 0.035, 0.46, STEEL, -0.32, y + 0.03, z)
      for (const s of [-1, 1]) {
        block(p, 0.62, 0.02, 0.02, WHITE, -0.32, y + 0.26, z + s * 0.22)
        for (const x of [-0.6, -0.04]) block(p, 0.02, 0.24, 0.02, WHITE, x, y + 0.14, z + s * 0.22)
      }
    }
    // Rails, bollards, fenders, lamps and benches.
    for (let z = -3.8; z <= 3.9; z += 0.7) block(p, 0.03, 0.26, 0.03, WHITE, -2.44, y + 0.13, z)
    block(p, 0.03, 0.03, 7.8, WHITE, -2.44, y + 0.26, 0)
    for (const z of [-3.4, -0.1, 3]) {
      drum(p, 0.06, 0.16, '#26292d', -0.7, y + 0.08, z, 0.075, 10)
      p.push(part(cylinder(0.09, 0.09, 0.32, 12), '#1b1d20', { at: [-0.44, 0.12, z + 0.4] }))
    }
    for (const z of [-3.6, 1.9, 3.6]) {
      drum(p, 0.02, 0.7, STEEL, -2.2, y + 0.35, z, 0.016, 8)
      drum(p, 0.06, 0.1, LAMP, -2.2, y + 0.75, z, 0.06, 10)
    }
    for (const z of [2.2, 2.9]) bench(p, -1.4, z, 0.6, y)
    ring(p, 0.11, 0.028, '#d8463c', -1.12, y + 0.34, -1, [0, Math.PI / 2, 0])
    // Dolphins mark the way in.
    for (const z of [-3.8, 3.8]) {
      for (const [dx, dz] of [[0, 0], [0.16, 0.05], [0.06, 0.16]]) drum(p, 0.06, 2, '#6b4a2e', 2.25 + dx * 0.6, -0.35, z + dz * 0.6, 0.06, 8)
      drum(p, 0.13, 0.08, WHITE, 2.29, 0.68, z + 0.03, 0.13, 12)
    }
  },
  firestation: (p) => {
    house(p, { ...resort, wall: '#a5402f', roof: '#4a4f57' }, 3, 2, 1, { front: 0.25, n: 1, roof: 'flat', door: false, sides: 'nw' })
    for (const x of [-0.75, 0.25]) {
      block(p, 0.8, 0.62, 0.04, '#e9e4d6', x, 0.36, 0.26)
      for (const y of [0.22, 0.36, 0.5]) block(p, 0.76, 0.012, 0.05, '#8f979b', x, y, 0.262)
      vehicle(p, x, 0.6, '#c9301f', { w: 0.34, length: 0.7, h: 0.28 })
      block(p, 0.1, 0.02, 0.6, '#cfd3d6', x, 0.45, 0.5)
    }
    block(p, 0.5, 1.7, 0.5, '#a5402f', 1.1, 0.9, -0.4)
    roof(p, 'hip', 1.1, 1.75, -0.4, 0.5, 0.5, '#4a4f57', 0.3)
    glass(p, 1.1, 1.45, -0.14, 0.24, 0.3)
    sign(p, -0.25, 0.8, 0.28, 0.9, '#7a2418')
  },
  security: (p) => {
    house(p, { ...resort, wall: '#cfc9bb', roof: '#33383d' }, 2, 2, 1, { front: 0.3, roof: 'flat', shopfront: true })
    vehicle(p, 0.55, 0.62, '#26292d', { w: 0.28, length: 0.55, h: 0.2, cab: 0.22 })
    block(p, 0.2, 0.03, 0.05, '#2f6fd0', 0.55, 0.36, 0.55)
    block(p, 0.03, 1.1, 0.03, STEEL, -0.8, 0.6, 0.6)
    for (const s of [-1, 1]) block(p, 0.14, 0.06, 0.06, WHITE, -0.8 + s * 0.08, 1.1, 0.6)
    dish(p, -0.4, 0.95, -0.4, 0.17)
  },
  staffhouse: (p, l) => {
    house(p, { ...resort, wall: '#d9c39c', kind: 'hip', roof: '#7d6a55' }, 4, 2, l, { front: 0.55, n: 2, every: 2.4 })
    for (const [i, x] of [-1.5, -1.3, 1.3].entries()) {
      ring(p, 0.09, 0.012, STEEL, x - 0.12, 0.15, 0.8, [0, 0, 0])
      ring(p, 0.09, 0.012, STEEL, x + 0.12, 0.15, 0.8, [0, 0, 0])
      block(p, 0.24, 0.02, 0.02, ['#d8463c', '#2f6fd0', '#2f7d3b'][i], x, 0.27, 0.8)
    }
    bench(p, 0.75, 0.8)
  },
  hotelschool: (p, l) => {
    house(p, { ...resort, wall: '#b06a4c', kind: 'hip', roof: '#4a4f57' }, 3, 3, l, { front: 0.6, n: 1 })
    cupola(p, resort, 0, 1.25 + (l - 1) * STOREY, -0.4)
    portico(p, resort, 0, 0.6, 0.9, 0.62, 4, 0.35)
    for (const s of [-1, 1]) blooms(p, s * 1, 1.1, 0.7, 0.3)
  },

  // ---- Marina ----
  harbourhotel: (p, l) => {
    palace(p, marina, 7, 5, l, { clear: l < 3, crown: 'lantern' })
    for (const s of [-1, 1]) {
      flag(p, s * 3.1, 2.1, 1.7, '#1d3f66')
      anchor(p, s * 1.2, 2.1)
      if (l > 1) palm(p, s * 2.7, 0.7, 1.4)
    }
  },
  overwater: (p, l) => {
    // Stands on posts. The water is at y = 0.
    for (const x of [-0.8, 0.8]) for (const z of [-1.2, 0, 1.2]) drum(p, 0.06, 1.7, WOOD, x, -0.55, z, 0.05, 8)
    block(p, 1.94, 0.09, 2.94, DECK, 0, 0.28, 0)
    const st: Style = { ...beach, wall: '#c79a66', trim: '#7a5a38' }
    const top = wing(p, st, { w: 1.5, d: 1.5, z: -0.5, y: 0.32, n: l > 2 ? 2 : 1 })
    if (l > 1) {
      block(p, 0.7, 0.05, 0.9, WHITE, 0.45, 0.33, 0.85)
      water(p, 0.45, 0.85, 0.55, 0.75, 0.36)
    }
    p.push(...loungerAt(-0.5, 0.75, 0.27, '#ffffff'))
    for (const x of [-0.9, 0.9]) rows(5, 0.35, 1.4, (z) => block(p, 0.03, 0.24, 0.03, WHITE, x, 0.44, z))
    for (let i = 0; i < 4; i++) block(p, 0.4, 0.03, 0.1, DECK, 0, 0.22 - i * 0.1, 1.5 + i * 0.02)
    if (l > 2) spike(p, 0.04, 0.3, GOLD, 0, top - 0.02, -0.5)
  },
  crewhouse: (p, l) => {
    house(p, { ...marina, wall: '#b9cbd3' }, 3, 2, l, { front: 0.4, n: 2 })
    porch(p, marina, 0, 0.4, 2.2, 0.42)
    ring(p, 0.12, 0.035, '#d8463c', 0.9, 0.6, 0.44, [0, 0, 0])
    anchor(p, -1.25, 0.82)
  },
  boatel: (p, l) => {
    house(p, { ...marina, wall: '#dfe8ea', roof: '#2a7f96' }, 4, 3, l, { front: 0.05, sign: marina.accent, ground: PAVING })
    // Boats racked two high on either side of the path.
    for (const s of [-1, 1]) {
      for (const x of [0.62, 1.78]) for (const z of [0.55, 1.2]) block(p, 0.05, 1.15, 0.05, '#2f6fd0', s * x, 0.62, z)
      for (const y of [0.24, 0.76]) for (const z of [0.55, 1.2]) block(p, 1.2, 0.04, 0.05, '#2f6fd0', s * 1.2, y, z)
      for (const [i, x] of [0.92, 1.48].entries()) for (const y of [0, 1]) {
        const hull: Parts = []
        boat(hull, s * x, 0.87, 0.92, [WHITE, '#d8463c', '#1d3f66', '#f2b632'][(i + y * 2 + (s > 0 ? 1 : 0)) % 4])
        p.push(...hull.map((g) => g.translate(0, 0.1 + y * 0.52, 0)))
      }
    }
  },
  keepershouse: (p, l) => {
    plot(p, 3, 3, LAWN)
    const st: Style = { ...marina, wall: WHITE, kind: 'gable', roof: '#c9301f' }
    const top = wing(p, st, { w: 1.7, d: 1.2, x: -0.45, z: -0.5, n: l > 1 ? 2 : 1, balcony: l > 1 })
    chimney(p, -1, -0.5, top + 0.12)
    porch(p, st, -0.45, 0.1, 1.5, 0.4)
    // Its own light, taller at each level.
    const n = 3 + l
    for (let i = 0; i < n; i++) drum(p, 0.34 - i * 0.022, 0.34, i % 2 ? '#c9301f' : WHITE, 0.92, 0.22 + i * 0.34, -0.55, 0.34 - (i + 1) * 0.022, 18)
    const y = 0.05 + n * 0.34
    drum(p, 0.3, 0.05, STEEL, 0.92, y + 0.02, -0.55, 0.3, 16)
    ring(p, 0.29, 0.01, WHITE, 0.92, y + 0.15, -0.55)
    drum(p, 0.14, 0.26, GLASS, 0.92, y + 0.17, -0.55, 0.14, 12)
    drum(p, 0.07, 0.2, LAMP, 0.92, y + 0.17, -0.55, 0.07, 10)
    dome(p, 0.18, l > 2 ? GOLD : '#c9301f', 0.92, y + 0.3, -0.55)
    fence(p, 0, 0.35, 2.8, 2.1, 0.22, WHITE, 0.6)
    blooms(p, -0.9, 0.95, 0.8, 0.4)
    bench(p, 0.8, 0.9, 0.5)
    if (l > 1) pond(p, 0.75, 0.45, 0.26)
    if (l > 2) for (const s of [-1, 1]) topiary(p, s * 0.45, 1.25, 0.45)
  },
  sailingschool: (p) => {
    house(p, marina, 3, 2, 1, { front: -0.05, sign: marina.accent, ground: DECK })
    for (const [x, c] of [[-0.95, '#d8463c'], [-0.3, '#2f6fd0'], [0.5, '#f2b632']] as const) {
      boat(p, x, 0.52, 0.72, c, 0.95)
      block(p, 0.01, 0.75, 0.34, WHITE, x, 0.9, 0.38, [0.0, 0, 0])
    }
    flag(p, 1.3, 0.75, 1.1, '#1d3f66')
  },
  divecentre: (p) => {
    house(p, { ...marina, wall: '#2a7f96', roof: '#e9e4d6' }, 3, 2, 1, { front: 0.1, sign: '#d8463c' })
    for (let i = 0; i < 6; i++) {
      drum(p, 0.055, 0.32, i % 2 ? '#f2b632' : '#cfd3d6', -1.2 + i * 0.14, 0.21, 0.4, 0.055, 10)
      drum(p, 0.02, 0.06, STEEL, -1.2 + i * 0.14, 0.4, 0.4, 0.02, 6)
    }
    block(p, 0.8, 0.02, 0.02, WOOD, 0.75, 0.7, 0.5)
    for (const x of [0.4, 1.1]) block(p, 0.03, 0.66, 0.03, WOOD, x, 0.37, 0.5)
    for (const x of [0.55, 0.75, 0.95]) block(p, 0.13, 0.4, 0.05, '#26292d', x, 0.49, 0.5)
    flag(p, -1.3, 0.8, 1, '#d8463c')
  },
  fishing: (p) => {
    house(p, { ...marina, wall: '#e0c9a0', kind: 'gable' }, 2, 2, 1, { front: 0.05, sign: marina.accent, ground: DECK })
    // The catch of the day hangs on a frame.
    for (const x of [-0.8, 0.1]) block(p, 0.04, 0.8, 0.04, WOOD, x, 0.45, 0.55)
    block(p, 1, 0.04, 0.04, WOOD, -0.35, 0.84, 0.55)
    for (const [x, h] of [[-0.6, 0.5], [-0.35, 0.36], [-0.1, 0.42]]) p.push(part(new THREE.SphereGeometry(0.07, 10, 6).scale(0.7, h / 0.14, 0.5), '#7f97a8', { at: [x, 0.8 - h / 2, 0.55] }))
    rows(4, 0.4, 0.75, (x) => block(p, 0.012, 1, 0.012, '#26292d', x, 0.5, 0.35, [-0.15, 0, 0]))
    crate(p, 0.65, 0.65)
  },
  submarine: (p, l) => {
    plot(p, 3, 3, DECK)
    water(p, 0, 0.5, 2.7, 1.6)
    const sub = (x: number, z: number, s: number, color: string) => {
      p.push(part(new THREE.SphereGeometry(0.27 * s, 18, 12).scale(2.7, 1, 1), color, { at: [x, 0.25, z] }))
      drum(p, 0.14 * s, 0.3 * s, color, x + 0.05, 0.25 + 0.33 * s, z, 0.12 * s, 14)
      block(p, 0.5 * s, 0.03, 0.26 * s, WHITE, x, 0.26 + 0.25 * s, z)
      block(p, 0.02, 0.24 * s, 0.02, STEEL, x + 0.05, 0.25 + 0.58 * s, z)
      block(p, 0.09, 0.035, 0.035, STEEL, x + 0.085, 0.25 + 0.7 * s, z)
      for (const side of [-1, 1]) for (const d of [-0.36, -0.12, 0.12, 0.36]) {
        p.push(part(cylinder(0.055 * s, 0.055 * s, 0.03, 12), GLASS, { turn: [Math.PI / 2, 0, 0] }).translate(x + d * s, 0.29, z + side * 0.262 * s * Math.sqrt(1 - (d / 0.75) ** 2)))
      }
      ring(p, 0.1 * s, 0.022, '#d8463c', x - 0.74 * s, 0.25, z, [0, Math.PI / 2, 0])
    }
    sub(0.1, 0.72, 1, '#f2b632')
    if (l > 1) sub(-0.15, 0.08, 0.72, '#e0632a')
    const top = wing(p, { ...marina, wall: '#2a7f96' }, { w: 2.4, d: 0.72, z: -0.95, n: l > 2 ? 2 : 1, roof: 'flat', shopfront: true })
    sign(p, 0, 0.68, -0.56, 0.9, '#f2b632')
    if (l > 2) dome(p, 0.4, GLASS, 0, top, -0.95)
    for (const s of [-1, 1]) flag(p, s * 1.36, 1.36, 0.85, s < 0 ? '#f2b632' : '#1d3f66')
    ring(p, 0.12, 0.035, '#d8463c', 1.3, 0.2, -0.45, [0.3, 0, 0])
  },
  paddlesteamer: (p, l) => {
    // Bow to the north, wheel at the stern. The water is at y = 0.
    const hull = new THREE.CylinderGeometry(0.8, 0.62, 0.5, 26, 1)
    p.push(part(hull.clone().scale(1, 1, 1.3), '#1d3f66', { at: [0, 0.1, -1.75] }))
    block(p, 1.6, 0.34, 3.9, '#1d3f66', 0, 0.18, 0.2)
    block(p, 1.36, 0.2, 3.9, '#8e2f22', 0, -0.06, 0.2)
    p.push(part(new THREE.CylinderGeometry(0.82, 0.82, 0.05, 26, 1).scale(1, 1, 1.3), DECK, { at: [0, 0.37, -1.75] }))
    block(p, 1.68, 0.05, 4, DECK, 0, 0.37, 0.2)
    const st: Style = { ...marina, wall: '#fbf8f0', accent: '#8e2f22' }
    const decks = l > 1 ? 2 : 1
    const roofY = wing(p, st, { w: 1.15, d: 3, z: 0.15, y: 0.4, n: decks, roof: 'flat', every: 2.6 })
    // A white gallery runs round each deck.
    for (let f = 0; f <= decks; f++) {
      const y = 0.4 + f * STOREY
      if (f) block(p, 1.62, 0.035, 3.5, WHITE, 0, y + 0.06, 0.15)
      for (const s of [-1, 1]) {
        block(p, 0.02, 0.02, 3.5, WHITE, s * 0.79, y + 0.24, 0.15)
        rows(12, -1.58, 1.88, (z) => block(p, 0.018, f < decks ? STOREY : 0.18, 0.018, WHITE, s * 0.79, y + (f < decks ? STOREY / 2 : 0.15), z))
      }
    }
    wing(p, st, { w: 0.7, d: 0.55, z: -0.75, y: roofY, roof: 'flat', every: 3 })
    for (const s of [-1, 1]) {
      drum(p, 0.085, 1.05, '#26292d', s * 0.32, roofY + 0.5, -0.2, 0.075, 14)
      drum(p, 0.115, 0.08, l > 2 ? GOLD : '#8e2f22', s * 0.32, roofY + 1.05, -0.2, 0.125, 14)
    }
    // The wheel.
    for (const x of [-0.55, 0, 0.55]) ring(p, 0.52, 0.028, '#b5342c', x, 0.42, 2.42, [0, Math.PI / 2, 0])
    for (let i = 0; i < 10; i++) p.push(part(box(1.24, 0.17, 0.03), '#d8463c', { at: [0, 0.45, 0] }).rotateX((i / 10) * Math.PI * 2).translate(0, 0.42, 2.42))
    for (const s of [-1, 1]) block(p, 0.06, 0.09, 0.7, WOOD, s * 0.68, 0.42, 2.25)
    bulbs(p, 0, -2.6, 0, -1, roofY + 0.7, 14)
    drum(p, 0.018, 1.2, WHITE, 0, 0.95, -2.45, 0.014, 8)
    if (l > 2) {
      bulbs(p, -0.78, -1.55, -0.78, 1.85, roofY + 0.3, 18)
      bulbs(p, 0.78, -1.55, 0.78, 1.85, roofY + 0.3, 18)
      flag(p, 0, 1.7, 0.7, '#f2b632', roofY)
    }
  },
  sealions: (p, l) => {
    plot(p, 4, 4, PAVING)
    pond(p, 0, 0.55, 1.12)
    const rock = (x: number, y: number, z: number, r: number) => p.push(part(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.8, 1), '#8d8478', { at: [x, y, z] }))
    for (const [x, z, r] of [[-0.55, -0.35, 0.3], [-0.15, -0.5, 0.36], [0.35, -0.42, 0.28], [0.65, -0.2, 0.2]]) rock(x, 0.14, z, r)
    // Sea lions: a leaning body, a small head and two flippers.
    const lion = (x: number, y: number, z: number, turn: number, color: string) => {
      const g: Parts = [
        part(new THREE.SphereGeometry(0.1, 12, 8).scale(0.85, 2.1, 0.85), color, { turn: [0, 0, -0.55], at: [0, 0.17, 0] }),
        part(new THREE.SphereGeometry(0.066, 10, 8), color, { at: [0.12, 0.37, 0] }),
        part(cylinder(0.02, 0.035, 0.07, 8), '#3a3230', { turn: [0, 0, -1.57], at: [0.19, 0.36, 0] }),
        part(box(0.2, 0.025, 0.14), color, { at: [-0.18, 0.03, 0] }),
        ...[-1, 1].map((s) => part(box(0.07, 0.025, 0.16), color, { turn: [s * 0.5, 0, 0], at: [0.05, 0.08, s * 0.11] })),
      ]
      p.push(...g.map((b) => b.rotateY(turn).translate(x, y, z)))
    }
    lion(-0.15, 0.4, -0.5, -1.2, '#6b5648')
    lion(0.36, 0.34, -0.42, -1.9, '#574437')
    lion(-0.9, 0.06, 1.35, 0.8, '#6b5648')
    p.push(part(new THREE.SphereGeometry(0.075, 12, 8), '#d8463c', { at: [-0.1, 0.92, -0.38] }))
    stand(p, 0, -1.15, 3.2, l + 2, 0, '#2a9fae')
    for (const s of [-1, 1]) stand(p, s * 1.45, 0.45, 1.7, l, -s, '#2a9fae')
    if (l > 1) {
      block(p, 3.4, 0.05, 1.15, '#f4f8f8', 0, 1.35 + l * 0.1, -1.4, [0.08, 0, 0])
      for (const x of [-1.6, 0, 1.6]) block(p, 0.06, 1.35 + l * 0.1, 0.06, WHITE, x, 0.7 + l * 0.05, -1.88)
    }
    if (l > 2) for (const s of [-1, 1]) {
      flag(p, s * 1.65, -1.85, 0.7, '#f2b632', 1.6)
      fountain(p, s * 1.45, 1.6, 0.24)
    }
    flag(p, 1.75, 1.75, 1, '#2f6fd0')
    crate(p, -1.6, 1.6, 0.18)
  },
  regattaclub: (p) => {
    plot(p, 5, 2, DECK)
    // The seats look out over the finish line.
    stand(p, -0.55, 0.1, 3.4, 5, 0, '#1d3f66')
    for (let i = 0; i < 12; i++) block(p, 0.29, 0.03, 1.25, i % 2 ? WHITE : '#2f6fd0', -2.15 + i * 0.29, 1.42, -0.32, [0.1, 0, 0])
    for (const x of [-2.2, -0.55, 1.1]) block(p, 0.05, 1.4, 0.05, WHITE, x, 0.75, -0.9)
    for (const x of [-2.2, 1.1]) block(p, 0.05, 1.3, 0.05, WHITE, x, 0.7, 0.28)
    const top = wing(p, marina, { x: 1.85, z: -0.25, w: 0.9, d: 0.95, n: 2, roof: 'flat', every: 2.6 })
    clock(p, 1.85, 1.02, 0.25)
    flag(p, 1.85, -0.25, 0.7, '#d8463c', top)
    for (const [i, x] of [-2.3, -1.5, -0.7, 0.1, 0.9].entries()) flag(p, x, 0.85, 0.75, ['#d8463c', '#f2b632', '#2f6fd0', '#3f9a62', WHITE][i])
    // The starting cannon.
    p.push(part(cylinder(0.05, 0.075, 0.42, 12), '#26292d', { turn: [Math.PI / 2 - 0.2, 0, 0] }).translate(1.85, 0.24, 0.65))
    wheels(p, 1.85, 0.6, 0.2, 0.01, 0.08)
  },
  modelboats: (p) => {
    plot(p, 3, 3, LAWN)
    for (const z of [-1.3, 1.3]) patch(p, 0, z, 2.8, 0.36, PAVING)
    pond(p, 0, 0, 1.08)
    for (const [i, [x, z, t]] of ([[-0.5, 0.3, 0.4], [0.35, 0.45, -0.7], [0.5, -0.35, 1.9], [-0.25, -0.5, 2.6], [0, 0, 1.1]] as const).entries()) {
      const color = ['#d8463c', '#1d3f66', '#3f9a62', '#f2b632', '#2a9fae'][i]
      const ship: Parts = [
        part(new THREE.SphereGeometry(0.05, 10, 6).scale(2.3, 0.7, 0.9), color, { at: [0, 0.11, 0] }),
        part(box(0.01, 0.34, 0.01), WOOD, { at: [0.01, 0.29, 0] }),
        part(new THREE.ConeGeometry(0.1, 0.3, 3, 1).scale(1, 1, 0.12), WHITE, { at: [-0.03, 0.31, 0] }),
      ]
      p.push(...ship.map((g) => g.rotateY(t).translate(x, 0, z)))
    }
    for (const s of [-1, 1]) {
      bench(p, s * 1.25, 0.75, 0.4)
      topiary(p, s * 1.32, -0.7, 0.45)
    }
    lamp(p, 1.3, 0.1)
    lamp(p, -1.3, 0.1)
  },
  crabbing: (p) => {
    plot(p, 2, 2, DECK)
    for (const s of [-1, 1]) for (const z of [-0.9, 0, 0.9]) drum(p, 0.05, 0.42, WOOD, s * 0.93, 0.22, z, 0.045, 8)
    shelter(p, { ...marina, roof: '#c9301f' }, -0.3, -0.55, 1.1, 0.7, 0.72, 'gable')
    block(p, 0.8, 0.26, 0.24, '#a07a4c', -0.3, 0.18, -0.4)
    // Pots stacked beside the hut, and buckets along the edge.
    for (const [x, y, z] of [[0.55, 0.16, -0.7], [0.55, 0.38, -0.7], [0.78, 0.16, -0.4]]) {
      block(p, 0.26, 0.2, 0.2, '#c9b27a', x, y, z)
      block(p, 0.27, 0.02, 0.21, WOOD, x, y + 0.1, z)
    }
    for (const [i, x] of [-0.7, -0.23, 0.23, 0.7].entries()) {
      drum(p, 0.055, 0.13, ['#d8463c', '#2f6fd0', '#f2b632', '#3f9a62'][i], x + 0.16, 0.12, 0.72, 0.07, 12)
      block(p, 0.012, 0.55, 0.012, WOOD, x, 0.35, 0.86, [0.7, 0, 0])
    }
    ring(p, 0.1, 0.03, '#d8463c', 0.93, 0.34, 0.45, [0, Math.PI / 2, 0])
  },
  aquarium: (p, l) => {
    const st: Style = { ...marina, wall: '#dbe9ec', roof: '#2a7f96' }
    house(p, st, 5, 4, 1, { front: 0.6, n: l > 1 ? 2 : 1, roof: 'flat', inset: 0.3, shopfront: true, low: true })
    // Tanks under glass domes.
    const domes: [number, number, number][] = [[0, -0.6, 0.85], [-1.6, -0.4, 0.5], [1.6, -0.4, 0.5]]
    for (const [x, z, r] of domes.slice(0, l)) {
      dome(p, r, GLASS, x, 0.3 + (l > 1 ? 2 : 1) * STOREY, z, 0.9)
      ring(p, r, 0.04, WHITE, x, 0.32 + (l > 1 ? 2 : 1) * STOREY, z)
    }
    pond(p, -1.5, 1.35, 0.42)
    pond(p, 1.5, 1.35, 0.42)
    // A leaping dolphin.
    p.push(part(new THREE.TorusGeometry(0.26, 0.07, 8, 14, Math.PI), '#6f8fa3', { at: [0, 0.2, 1.4] }))
    spike(p, 0.05, 0.12, '#6f8fa3', 0, 0.5, 1.4)
    if (l > 2) for (const s of [-1, 1]) fountain(p, s * 0.8, 1.55, 0.2)
  },
  maritime: (p) => {
    house(p, marina, 4, 3, 1, { front: 0.3, n: 2, sign: marina.accent })
    boat(p, -1.2, 0.95, 0.9, '#7a3b2a', 1.8)
    for (const [y, w] of [[0.95, 0.7], [1.4, 0.5]]) block(p, w, 0.34, 0.015, '#f1e8d2', -1.2, y, 1.02)
    anchor(p, 1.3, 1)
    for (const x of [0.4, 0.75]) p.push(part(cylinder(0.05, 0.07, 0.42, 10), '#26292d', { turn: [Math.PI / 2, 0, 0] }).translate(x, 0.2, 1.1))
  },
  seafood: eatery({ ...marina, wall: '#cfdfe4' }, 3, 3, 0.35, THREE_TABLES, '#2f6fd0', (p) => {
    // A swordfish over the door.
    p.push(part(new THREE.SphereGeometry(0.1, 12, 6).scale(3.2, 0.8, 0.5), '#4f7488', { at: [0, 0.98, 0.4] }))
    spike(p, 0.02, 0.01, '#4f7488', 0, 0.98, 0.4)
    block(p, 0.34, 0.02, 0.02, '#4f7488', 0.46, 0.99, 0.4)
    block(p, 0.05, 0.2, 0.02, '#4f7488', -0.34, 0.98, 0.4)
  }),
  oysterbar: eatery({ ...marina, wall: '#8fa9b3', kind: 'gable' }, 2, 2, 0.15, TWO_TABLES, '#f4ecd8', (p) => barrels(p, -0.95, 0.35, 1)),
  floating: (p, l) => {
    for (const x of [-1.4, 0, 1.4]) p.push(part(cylinder(0.22, 0.22, 3.6, 14), '#8f979b', { turn: [Math.PI / 2, 0, 0] }).translate(x, 0.02, 0))
    block(p, 3.9, 0.1, 3.9, DECK, 0, 0.28, 0)
    const st: Style = { ...marina, roof: '#2a7f96' }
    const top = wing(p, st, { w: 2.9, d: 2, z: -0.65, y: 0.33, n: l, shopfront: true, balcony: true, roof: l > 2 ? 'mansard' : 'hip' })
    if (l > 1) cupola(p, st, 0, top - 0.03, -0.65)
    const tables: Parts = []
    seatsAt(tables, [[-1.3, 1.1], [-0.45, 1.3], [0.45, 1.3], [1.3, 1.1]], WHITE)
    p.push(...tables.map((g) => g.translate(0, 0.28, 0)))
    for (const s of [-1, 1]) {
      rows(9, -1.85, 1.85, (t) => block(p, 0.03, 0.24, 0.03, WHITE, s * 1.9, 0.45, t))
      block(p, 0.03, 0.03, 3.8, WHITE, s * 1.9, 0.57, 0)
    }
    bulbs(p, -1.9, 1.85, 1.9, 1.85, 1.2, 14)
    for (const s of [-1, 1]) block(p, 0.04, 1, 0.04, WHITE, s * 1.9, 0.8, 1.85)
  },
  captainstable: eatery({ ...marina, wall: '#294a68', trim: '#f1e4c4' }, 3, 3, 0.35, THREE_TABLES, '#f4ecd8', (p, l) => {
    // A ship's wheel over the door and a rigged mast beside it.
    ring(p, 0.17, 0.022, GOLD, 0, 1 + (l > 1 ? 0.22 : 0), 0.42, [0, 0, 0])
    for (let i = 0; i < 4; i++) p.push(part(box(0.46, 0.022, 0.022), WOOD, {}).rotateZ((i * Math.PI) / 4).translate(0, 1 + (l > 1 ? 0.22 : 0), 0.43))
    drum(p, 0.03, 2, WOOD, 1.32, 1.05, 1.25, 0.02, 8)
    for (const [y, w] of [[1.35, 0.5], [1.75, 0.34]]) block(p, 0.02, 0.02, w, WOOD, 1.32, y, 1.2)
    flag(p, 1.32, 1.25, 0.3, '#d8463c', 2)
    barrels(p, -1.3, 0.5, 1)
  }),
  chandlery: shop({ ...marina, wall: '#d7a24f', kind: 'gable' }, 2, 2, '#1d3f66', (p) => {
    for (const y of [0.09, 0.14, 0.19]) ring(p, 0.12, 0.028, '#c9b58c', -0.75, y, 0.72)
    ring(p, 0.12, 0.035, '#d8463c', 0.75, 0.2, 0.72, [0.3, 0, 0])
    anchor(p, 0.45, 0.78, 0.27)
  }),
  yachtsales: (p, l) => {
    house(p, { ...marina, wall: '#eef3f4' }, 4, 3, l, { front: 0.3, roof: 'flat', shopfront: true, every: 2.6, sign: marina.accent })
    for (const [x, c, s] of [[-1.15, WHITE, 1.05], [0, '#1d3f66', 1.15], [1.15, WHITE, 1.05]] as const) {
      boat(p, x, 0.9, s, c)
      block(p, s * 0.2, 0.14, s * 0.34, WHITE, x, 0.5, 0.84)
      block(p, s * 0.21, 0.06, s * 0.35, GLASS, x, 0.53, 0.84)
    }
  },
  fishmarket: (p) => {
    plot(p, 3, 2, STONE)
    wing(p, marina, { w: 2.6, d: 0.7, z: -0.55, door: false, sides: 'new' })
    shelter(p, marina, 0, 0.25, 2.7, 0.95, 0.72, 'gable', '#2f6fd0')
    rows(3, -0.85, 0.85, (x) => {
      block(p, 0.65, 0.2, 0.36, '#e9eef0', x, 0.16, 0.3)
      for (let i = 0; i < 6; i++) p.push(part(new THREE.SphereGeometry(0.05, 6, 4).scale(2, 0.6, 0.8), i % 2 ? '#8fa9b8' : '#e08a70', { at: [x - 0.22 + (i % 3) * 0.2, 0.28, 0.22 + (i > 2 ? 0.16 : 0)] }))
    })
    crate(p, 1.2, 0.75)
    crate(p, -1.2, 0.78, 0.17)
  },
  harbourmaster: (p) => {
    plot(p, 2, 2, DECK)
    const top = wing(p, marina, { w: 1.3, d: 1.2, z: -0.15, n: 2, roof: 'flat' })
    drum(p, 0.5, 0.42, GLASS, 0, top + 0.15, -0.15, 0.42, 8)
    drum(p, 0.62, 0.05, marina.roof, 0, top + 0.38, -0.15, 0.62, 8)
    drum(p, 0.012, 0.8, STEEL, 0.2, top + 0.8, -0.15, 0.012, 6)
    dish(p, -0.3, top + 0.45, -0.15, 0.13)
    for (const [i, x] of [-0.8, 0.8].entries()) flag(p, x, 0.75, 1.3, i ? '#d8463c' : '#1d3f66')
  },
  drydock: (p) => {
    plot(p, 4, 3, '#9a9d9c')
    block(p, 3.6, 1.3, 0.06, '#5f7c8c', 0, 0.7, -1.3)
    for (const x of [-1.8, 0.1]) block(p, 0.06, 1.3, 1.6, '#5f7c8c', x, 0.7, -0.5)
    roof(p, 'gable', -0.85, 1.35, -0.5, 2, 1.7, '#4a5a66')
    boat(p, -0.85, -0.3, 1.5, '#b5342c')
    // A travel lift with a hull in its slings.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.08, 1.3, 0.08, '#2f6fd0', 1.15 + sx * 0.5, 0.72, 0.3 + sz * 0.6)
    for (const s of [-1, 1]) {
      block(p, 0.08, 0.1, 1.3, '#2f6fd0', 1.15 + s * 0.5, 1.38, 0.3)
      block(p, 1.08, 0.1, 0.08, '#2f6fd0', 1.15, 1.38, 0.3 + s * 0.6)
      block(p, 0.02, 0.95, 0.05, '#f2b632', 1.15 + s * 0.24, 0.92, 0.3)
    }
    const hull: Parts = []
    boat(hull, 1.15, 0.3, 1.2, WHITE)
    p.push(...hull.map((g) => g.translate(0, 0.25, 0)))
    crate(p, -0.5, 1.1)
    drum(p, 0.09, 0.24, '#2f6fd0', -0.1, 0.17, 1.15, 0.09, 12)
  },
  lighthouse: (p) => {
    plot(p, 2, 2, STONE)
    drum(p, 0.62, 0.14, STONE, 0, 0.12, 0, 0.58, 20)
    for (let i = 0; i < 6; i++) drum(p, 0.42 - i * 0.032, 0.42, i % 2 ? '#c9301f' : WHITE, 0, 0.38 + i * 0.42, 0, 0.42 - (i + 1) * 0.032, 20)
    drum(p, 0.36, 0.05, STEEL, 0, 2.72, 0, 0.36, 18)
    for (let i = 0; i < 10; i++) block(p, 0.015, 0.16, 0.015, WHITE, Math.cos(i * 0.628) * 0.33, 2.82, Math.sin(i * 0.628) * 0.33)
    ring(p, 0.33, 0.01, WHITE, 0, 2.9, 0)
    drum(p, 0.17, 0.32, GLASS, 0, 2.9, 0, 0.17, 12)
    drum(p, 0.09, 0.26, LAMP, 0, 2.9, 0, 0.09, 10)
    dome(p, 0.21, '#c9301f', 0, 3.06, 0)
    spike(p, 0.02, 0.2, GOLD, 0, 3.24, 0)
    block(p, 0.24, 0.42, 0.06, marina.accent, 0, 0.4, 0.42)
    wing(p, marina, { x: 0.62, z: -0.55, w: 0.6, d: 0.6 })
  },
  rescue: (p) => {
    plot(p, 3, 2, DECK)
    wing(p, { ...marina, roof: '#c9301f' }, { w: 1.7, d: 1.3, x: -0.5, z: -0.2, door: false, n: 1, sides: 'nw' })
    block(p, 1.1, 0.62, 0.04, '#33383d', -0.5, 0.38, 0.46)
    const hull: Parts = []
    boat(hull, -0.5, 0.6, 0.95, '#e0632a')
    p.push(...hull)
    block(p, 0.2, 0.16, 0.2, WHITE, -0.5, 0.5, 0.55)
    tower(p, { ...marina, roof: '#c9301f' }, 0.95, -0.3, 0.32, 2, 'cone')
    ring(p, 0.12, 0.035, '#d8463c', 0.95, 0.5, 0.05, [0, 0, 0])
  },
  parkbays: (p) => {
    tarmac(p, 4, 2)
    bayLines(p, 6, -1.55, 0.24)
    hedgerow(p, 0, -0.82, 3.7)
    for (let i = 0; i < 6; i++) block(p, 0.3, 0.05, 0.05, '#d8d5cb', -1.55 + i * 0.62, 0.08, -0.46)
    parkingSign(p, -1.9, 0.85)
    lamp(p, 1.88, -0.62, 0.8)
  },
  parklot: (p) => {
    tarmac(p, 5, 4)
    bayLines(p, 8, -2.17, -1.28)
    bayLines(p, 3, -2.17, 1.28)
    bayLines(p, 3, 0.93, 1.28)
    hedgerow(p, 0, -1.93, 4.9)
    for (const s of [-1, 1]) {
      hedgerow(p, s * 1.56, 1.93, 1.76)
      hedgerow(p, s * 2.45, 0, 1.1, true)
      lamp(p, s * 2.42, -0.68, 0.9)
      lamp(p, s * 0.66, 1.93, 0.9)
      block(p, 0.05, 0.02, 0.26, '#eceae2', s * 0.27, 0.052, 0.3)
      block(p, 0.13, 0.02, 0.05, '#eceae2', s * 0.27, 0.052, 0.3 - s * 0.13)
    }
    parkingSign(p, 0.86, 1.9)
  },
  parkgarage: (p) => {
    tarmac(p, 5, 4)
    const wall = '#d9d3c5'
    for (const y of [0.62, 1.12, 1.62]) {
      block(p, 4.7, 0.07, 3.6, '#bdb8ab', 0, y, -0.1)
      for (const s of [-1, 1]) {
        block(p, 4.7, 0.2, 0.05, wall, 0, y + 0.13, -0.1 + s * 1.78)
        block(p, 0.05, 0.2, 3.6, wall, s * 2.33, y + 0.13, -0.1)
      }
    }
    for (const x of [-2.25, -0.75, 0.75, 2.25]) for (const z of [-1.8, -0.1, 1.6]) block(p, 0.14, 1.6, 0.14, wall, x, 0.82, z)
    // Dark inside, with the lights of the decks showing between.
    block(p, 4.4, 0.46, 0.05, '#22262a', 0, 0.35, -1.6)
    for (const y of [0.36, 0.88, 1.38]) for (const x of [-1.5, 0, 1.5]) block(p, 0.7, 0.02, 0.05, LAMP, x, y + 0.2, 1.35)
    for (const s of [-1, 1]) {
      block(p, 1.45, 0.3, 0.06, wall, s * 1.5, 0.2, 1.66)
      parked(p, [s * 1.7, 0.66, 1], s < 0 ? '#8f3a34' : '#e6e4dc')
      parked(p, [s * 0.6, 1.16, 1], s < 0 ? '#34506e' : '#8b9199')
      parked(p, [s * 1.2, 1.66, 0.4], s < 0 ? '#e6e4dc' : '#3a3f45')
    }
    wing(p, { ...resort, wall }, { w: 0.8, d: 0.8, x: -1.9, z: -1.4, n: 3, roof: 'flat' })
    block(p, 1.5, 0.22, 0.06, '#1f4f8a', 0, 0.75, 1.74)
    block(p, 0.12, 0.14, 0.07, WHITE, -0.55, 0.75, 1.75)
    block(p, 0.7, 0.05, 0.07, WHITE, 0.1, 0.75, 1.75)
    // Barriers up on the way in and out.
    for (const s of [-1, 1]) {
      block(p, 0.1, 0.26, 0.1, '#e0b23a', s * 0.66, 0.18, 1.86)
      block(p, 0.03, 0.5, 0.03, WHITE, s * 0.6, 0.5, 1.86, [0, 0, s * 0.25])
    }
    parkingSign(p, 2.3, 1.88)
  },
  valetstand: (p) => {
    plot(p, 2, 1, PAVING)
    block(p, 1.1, 0.02, 0.62, '#8f2f2a', -0.2, 0.06, 0.08)
    block(p, 0.42, 0.36, 0.24, '#4a3324', -0.35, 0.24, 0)
    block(p, 0.48, 0.03, 0.3, GOLD, -0.35, 0.43, 0)
    block(p, 0.3, 0.2, 0.02, '#1f4f8a', -0.35, 0.25, 0.13)
    for (const x of [-0.72, 0.02]) block(p, 0.025, 0.86, 0.025, GOLD, x, 0.47, -0.2)
    awning(p, -0.35, 0.9, -0.24, 0.9, '#8f2f2a')
    block(p, 0.42, 0.5, 0.08, '#4a3324', 0.55, 0.32, -0.2)
    for (let i = 0; i < 9; i++) block(p, 0.035, 0.06, 0.02, GOLD, 0.42 + (i % 3) * 0.13, 0.2 + Math.floor(i / 3) * 0.13, -0.15)
    topiary(p, 0.86, 0.2)
    topiary(p, -0.88, 0.2)
  },
  bikehire: (p) => {
    plot(p, 2, 2, PAVING)
    house(p, { ...resort, wall: '#dfe8df', kind: 'gable' }, 2, 2, 1, { front: -0.1, awning: '#2f7a5c', sign: '#2f7a5c' })
    block(p, 1.5, 0.025, 0.025, STEEL, 0, 0.2, 0.48)
    for (let i = 0; i < 5; i++) {
      const x = -0.64 + i * 0.32
      const color = ['#b5402f', '#2f6f8a', '#e0b23a', '#2f7a5c', '#5a5f66'][i]
      for (const z of [0.38, 0.72]) ring(p, 0.1, 0.012, '#1d1f21', x, 0.17, z, [0, Math.PI / 2, 0])
      block(p, 0.016, 0.016, 0.22, color, x, 0.29, 0.54)
      block(p, 0.016, 0.2, 0.016, color, x, 0.22, 0.5, [-0.4, 0, 0])
      block(p, 0.016, 0.2, 0.016, color, x, 0.22, 0.6, [0.5, 0, 0])
      block(p, 0.17, 0.014, 0.014, '#2b2e32', x, 0.36, 0.68)
      block(p, 0.05, 0.018, 0.09, '#3a2a20', x, 0.33, 0.44)
    }
  },
  provisions: (p) => {
    house(p, { ...marina, wall: '#b8574a', kind: 'gable' }, 3, 2, 1, { front: 0.05, awning: WHITE, sign: '#1d3f66' })
    vehicle(p, -0.95, 0.52, WHITE, { w: 0.32, length: 0.72, h: 0.3, cab: 0.24 })
    block(p, 0.33, 0.06, 0.4, '#1d3f66', -0.95, 0.3, 0.42)
    crate(p, 0.6, 0.45, 0.22)
    crate(p, 0.84, 0.5, 0.2)
    crate(p, 0.7, 0.46, 0.18, 0.27)
    barrels(p, 1.2, 0.5, 2)
    blooms(p, 0.75, 0.8, 0.5, 0.14, 5)
  },
  weatherstation: (p) => {
    plot(p, 2, 2, STONE)
    const top = wing(p, { ...marina, wall: '#f4f6f6' }, { w: 1.2, d: 1.1, x: -0.25, z: -0.3, n: 1, roof: 'flat' })
    // The radar dome, a wind mast and a slatted instrument box.
    drum(p, 0.3, 0.16, STEEL, -0.35, top + 0.08, -0.35, 0.26, 16)
    p.push(part(new THREE.SphereGeometry(0.38, 18, 12), WHITE, { at: [-0.35, top + 0.46, -0.35] }))
    drum(p, 0.025, 1.7, STEEL, 0.72, 0.9, -0.7, 0.018, 8)
    for (let i = 0; i < 3; i++) p.push(part(new THREE.SphereGeometry(0.05, 8, 6), '#26292d', { at: [0.13, 0, 0] }).rotateY(i * 2.1).translate(0.72, 1.76, -0.7))
    block(p, 0.3, 0.02, 0.02, '#d8463c', 0.72, 1.6, -0.7, [0, 0.6, 0])
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.025, 0.34, 0.025, WHITE, 0.6 + sx * 0.11, 0.2, 0.55 + sz * 0.11)
    for (let i = 0; i < 5; i++) block(p, 0.28, 0.035, 0.28, WHITE, 0.6, 0.4 + i * 0.05, 0.55)
    roof(p, 'hip', 0.6, 0.64, 0.55, 0.32, 0.32, WHITE, 0.08)
    dish(p, -0.75, 0.25, 0.62, 0.15)
  },
  sailloft: (p) => {
    house(p, { ...marina, wall: '#d8c39a', kind: 'gable' }, 3, 2, 1, { front: 0.35, n: 2, every: 1.6, sign: marina.accent })
    for (const [x, c] of [[-1, WHITE], [1, '#e08a45']] as const) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0, 0, 0.3, 0, 0, -0.3, 0.95, 0, 0.3, 0, -0.005, -0.3, 0, -0.005, -0.3, 0.95, -0.005], 3))
      p.push(part(g, c, { at: [x, 0.12, 0.72] }))
      block(p, 0.02, 1.05, 0.02, WOOD, x - 0.32, 0.55, 0.72)
    }
  },
  customs: (p) => {
    house(p, { ...marina, wall: '#e3d6bd', roof: '#6d7f78' }, 3, 2, 1, { front: 0.4, n: 2, roof: 'flat' })
    portico(p, marina, 0, 0.4, 1, 1.1, 4, 0.3)
    dome(p, 0.34, '#7fa08c', 0, 1.42, -0.2)
    spike(p, 0.03, 0.3, GOLD, 0, 1.74, -0.2)
    for (const s of [-1, 1]) flag(p, s * 1.25, 0.8, 1.2, s < 0 ? '#1d3f66' : '#d8463c')
  },

  // ---- Racket ----
  racketmanor: (p, l) => {
    palace(p, { ...racket, wall: '#c98a6a' }, 7, 5, l, { clear: true, crown: 'twin' })
    for (const s of [-1, 1]) {
      patch(p, s * 2.1, 1.55, 1.7, 0.95, '#57a548')
      for (const e of [-1, 1]) {
        block(p, 1.5, 0.006, 0.02, WHITE, s * 2.1, 0.07, 1.55 + e * 0.38)
        block(p, 0.02, 0.006, 0.76, WHITE, s * 2.1 + e * 0.75, 0.07, 1.55)
      }
      block(p, 0.015, 0.13, 0.9, '#e9ecec', s * 2.1, 0.13, 1.55)
    }
    if (l > 3) roof(p, 'glass', 0, 0.62, 1.0, 1.1, 0.3, GLASS, 0.16)
    if (l > 2) fountain(p, 0, 1.75, 0.3)
  },
  playerslodge: (p, l) => {
    house(p, { ...racket, wall: '#d9b391' }, 4, 3, l, { front: 0.4, n: 1, sign: racket.accent })
    porch(p, racket, 0, 0.4, 3, 0.5)
    pond(p, 1.4, 1.2, 0.22)
    bench(p, -1.2, 1.15)
    crossed(p, 0, 1.02 + (l - 1) * STOREY, 0.43)
  },
  courtvillas: (p, l) => {
    plot(p, 3, 3, LAWN)
    for (const s of [-1, 1]) {
      const top = wing(p, { ...racket, wall: s < 0 ? '#fdf8ee' : '#e6d3b0' }, { x: s * 0.75, z: -0.72, w: 1.2, d: 1.2, n: l, balcony: true })
      if (l > 2) cupola(p, racket, s * 0.75, top - 0.05, -0.72, 0.13)
      porch(p, racket, s * 0.75, -0.12, 0.9, 0.35)
    }
    patch(p, 0, 0.95, 2.4, 0.85, '#3d7fc4')
    block(p, 0.015, 0.12, 0.85, '#e9ecec', 0, 0.12, 0.95)
    for (const e of [-1, 1]) block(p, 2.2, 0.006, 0.02, WHITE, 0, 0.07, 0.95 + e * 0.36)
    hedge(p, 0, 0.42, 2.6, 0.08, 0.13)
  },
  tourresidence: (p, l) => {
    house(p, { ...racket, wall: '#e6e3da' }, 3, 3, l, { front: 0.45, n: 2, roof: 'flat', shopfront: true, sign: racket.accent })
    const y = 0.17 + (l + 1) * STOREY + 0.2
    crossed(p, 0, y + 0.05, 0.5)
    patch(p, -0.8, 1.02, 1, 0.55, '#3d7fc4')
    block(p, 0.012, 0.1, 0.55, '#e9ecec', -0.8, 0.12, 1.02)
    pond(p, 0.95, 1, 0.24)
    for (const x of [0.4, 1.38]) topiary(p, x, 1.25, 0.36)
  },
  juniorhostel: (p, l) => {
    house(p, { ...racket, wall: '#f2d58a', roof: '#3f6f8f', accent: '#d8463c' }, 4, 2, l, { front: 0.4, n: 1, roof: 'gable' })
    porch(p, racket, 0, 0.4, 2.6, 0.4)
    for (const [i, x] of [-1.7, -1.52, 1.5, 1.68].entries()) p.push(part(new THREE.IcosahedronGeometry(0.06, 1), i % 2 ? '#d8f03b' : '#ee8a45', { at: [x, 0.11, 0.7] }))
    // A basketball hoop at the side.
    drum(p, 0.02, 0.8, STEEL, -1.75, 0.45, 0.55, 0.02, 8)
    block(p, 0.3, 0.2, 0.02, WHITE, -1.75, 0.85, 0.57)
    ring(p, 0.06, 0.008, '#ee8a45', -1.75, 0.78, 0.65)
    bench(p, 1.6, 0.85, 0.4)
  },
  centrecourt: (p, l) => {
    court(p, 7, 6, [1.5, 0.75], '#57b548', '#2f7d3b')
    const steps = [0, 3, 5, 7, 8, 9][l]
    const reach = steps * 0.2
    // Stands rise on all four sides and leave the corners open.
    const colour = '#1f6b4a'
    const sideZ = Math.min(1.25, 2.9 - reach)
    const sideX = Math.min(2.05, 3.4 - Math.min(steps, 7) * 0.2)
    stand(p, 0, sideZ * -1, 4, steps, 0, colour)
    stand(p, 0, sideZ, 4, steps, 2, colour)
    stand(p, -sideX, 0, 2.3, Math.min(steps, 7), 1, colour)
    stand(p, sideX, 0, 2.3, Math.min(steps, 7), 3, colour)
    const high = 0.2 + steps * 0.13
    if (l >= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [x, z] = [sx * 2.95, sz * 2.45]
      if (l < 4) {
        drum(p, 0.03, 2.4, STEEL, x, 1.25, z, 0.022, 8)
        block(p, 0.3, 0.16, 0.06, LAMP, x, 2.45, z, [0, sx * sz * -0.8, 0])
      } else tower(p, racket, x, z, 0.4, l > 4 ? 4 : 3, l > 4 ? 'dome' : 'cone')
    }
    if (l >= 3) for (const s of [-1, 1]) {
      // A roof over the upper seats.
      block(p, 4.4, 0.05, 1, WHITE, 0, high + 0.75, s * (sideZ + reach - 0.55), [s * -0.1, 0, 0])
      rows(5, -2.1, 2.1, (x) => block(p, 0.05, high + 0.7, 0.05, WHITE, x, (high + 0.7) / 2, s * (sideZ + reach - 0.12)))
    }
    if (l >= 4) {
      block(p, 1.2, 0.4, 0.5, WHITE, 0, high + 0.35, -(sideZ + reach - 0.35))
      glass(p, 0, high + 0.38, -(sideZ + reach - 0.35) + 0.256, 1.1, 0.24)
      sign(p, 0, high + 0.66, -(sideZ + reach - 0.6), 0.9, racket.accent)
    }
    if (l >= 5) {
      // A gilded crown ring and flags of all nations.
      for (const s of [-1, 1]) {
        block(p, 4.5, 0.05, 0.05, GOLD, 0, high + 0.8, s * (sideZ + reach - 1.05))
        rows(9, -2, 2, (x, i) => flag(p, x, s * (sideZ + reach - 0.15), 0.6, ['#d8463c', '#2f6fd0', '#fff', '#f2b632', '#2f7d3b'][i % 5], high + 0.75))
      }
      for (const s of [-1, 1]) statue(p, s * 3.25, 0, 0.7)
    }
    // The umpire's chair, on tall legs.
    for (const s of [-1, 1]) for (const z of [-1.08, -0.94]) block(p, 0.022, 0.4, 0.022, WHITE, s * 0.08, 0.26, z)
    block(p, 0.2, 0.025, 0.18, '#1f6b4a', 0, 0.46, -1.01)
    block(p, 0.2, 0.16, 0.02, '#1f6b4a', 0, 0.55, -1.09)
  },
  clayarena: (p, l) => {
    court(p, 6, 5, [1.5, 0.75], '#c8623a', '#a94f2e')
    const steps = [0, 3, 5, 7][l]
    const st: Style = { ...racket, wall: '#e8d2ad', roof: '#a8543c', accent: '#8f3f26' }
    for (const s of [-1, 1]) stand(p, 0, s * 1.2, 3.8, Math.min(6, steps), s < 0 ? 0 : 2, '#8f3f26')
    if (l > 1) for (const s of [-1, 1]) stand(p, s * 2.05, 0, 2, Math.min(4, steps - 1), s < 0 ? 1 : 3, '#8f3f26')
    // Brick corner lodges with tiled roofs.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (l > 2) tower(p, st, sx * 2.55, sz * 2.05, 0.34, 3)
      else if (l > 1 || sz < 0) wing(p, st, { x: sx * 2.5, z: sz * 2.02, w: 0.7, d: 0.7, n: l, door: false })
    }
    if (l > 2) {
      block(p, 4, 0.05, 0.9, '#a8543c', 0, 1.7, -2.02, [0.1, 0, 0])
      rows(5, -1.9, 1.9, (x) => {
        block(p, 0.05, 1.65, 0.05, WHITE, x, 0.86, -2.36)
        flag(p, x, -2.38, 0.5, ['#d8463c', '#2f6fd0', '#f2b632'][Math.abs(Math.round(x)) % 3], 1.7)
      })
    } else rows(4, -1.6, 1.6, (x, i) => flag(p, x, -2.4, 1.1, i % 2 ? '#d8463c' : '#f2b632'))
    for (const s of [-1, 1]) for (const z of [-1.02, -0.92]) block(p, 0.02, 0.36, 0.02, WHITE, s * 0.07, 0.24, z)
    block(p, 0.18, 0.025, 0.14, '#8f3f26', 0, 0.43, -0.97)
  },
  padelarena: (p, l) => {
    plot(p, 4, 4, '#26415e')
    patch(p, 0, 0, 2.5, 1.44, '#2f6fd0')
    for (const s of [-1, 1]) {
      block(p, 2.5, 0.006, 0.02, WHITE, 0, 0.067, s * 0.72)
      block(p, 0.02, 0.006, 1.44, WHITE, s * 0.87, 0.067, 0)
      // Frames only: solid panes would hide the player at the near end.
      for (const e of [-0.75, -0.37, 0.37, 0.75]) block(p, 0.026, 0.5, 0.026, STEEL, s * 1.28, 0.31, e)
      for (const y of [0.42, 0.56]) block(p, 0.02, 0.018, 1.5, STEEL, s * 1.28, y, 0)
      for (let i = 1; i < 20; i++) block(p, 0.006, 0.14, 0.006, STEEL, s * 1.28, 0.49, -0.75 + i * 0.075)
      for (const e of [-1, 1]) {
        for (const x of [0.68, 0.98]) block(p, 0.026, 0.5, 0.026, STEEL, s * x, 0.31, e * 0.76)
        for (const y of [0.42, 0.56]) block(p, 0.6, 0.018, 0.02, STEEL, s * 0.98, y, e * 0.76)
      }
      stand(p, 0, s * 1.02, 2.8, Math.min(4, l + 1), s < 0 ? 0 : 2, '#f2b632')
      if (l > 1) stand(p, s * 1.52, 0, 1.4, 2, s < 0 ? 1 : 3, '#f2b632')
    }
    block(p, 1.74, 0.006, 0.02, WHITE, 0, 0.067, 0)
    strung(p, 0.72, 0.13)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      drum(p, 0.03, 1.7, STEEL, sx * 1.82, 0.9, sz * 1.82, 0.02, 8)
      block(p, 0.26, 0.12, 0.06, LAMP, sx * 1.82, 1.76, sz * 1.82, [0, sx * sz * -0.8, 0])
    }
    if (l > 2) for (const s of [-1, 1]) {
      block(p, 3.6, 0.04, 0.12, WHITE, 0, 1.62, s * 1.82)
      rows(6, -1.5, 1.5, (x, i) => flag(p, x, s * 1.82, 0.4, i % 2 ? '#f2b632' : WHITE, 1.62))
    }
  },
  pickleball: (p) => {
    court(p, 3, 2, [0.95, 0.5], '#2f7fb8', '#3f9a62', 0.15)
    for (const s of [-1, 1]) patch(p, s * 0.2, 0, 0.4, 1, '#e08a45', 0.0595)
    fence(p, 0, 0, 2.8, 1.8, 0.4, '#5a6a64', 0.5)
    bench(p, -0.7, 0.78, 0.4)
  },
  badminton: (p) => {
    const st: Style = { ...racket, wall: '#cfe0d6' }
    plot(p, 4, 3, PAVING)
    wing(p, st, { w: 3.5, d: 2.2, z: -0.2, n: 1, roof: 'none', shopfront: true })
    p.push(part(new THREE.CylinderGeometry(1.2, 1.2, 3.6, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), '#5f8f86', { at: [0, 0.7, -0.2] }))
    sign(p, 0, 0.72, 0.95, 1.2, racket.accent)
    // A shuttlecock by the door.
    p.push(part(new THREE.SphereGeometry(0.08, 10, 8), WHITE, { at: [1.3, 0.16, 1.15] }))
    drum(p, 0.06, 0.24, '#e9ecec', 1.3, 0.32, 1.15, 0.15, 10)
    for (const s of [-1, 1]) bush(p, s * 1.75, 1.25, 0.14)
  },
  squash: (p) => {
    house(p, { ...racket, wall: '#e3ded2' }, 3, 2, 1, { front: 0.45, n: 1, roof: 'flat', door: false, sides: 'n' })
    for (const s of [-1, 1]) {
      block(p, 1.1, 0.62, 0.03, GLASS, s * 0.65, 0.4, 0.46)
      block(p, 1.1, 0.02, 0.04, '#d8463c', s * 0.65, 0.24, 0.462)
    }
    block(p, 0.06, 0.72, 0.08, racket.accent, 0, 0.4, 0.46)
    crossed(p, 0, 0.98, 0.5)
    bench(p, -0.6, 0.76)
  },
  tabletennis: (p) => {
    plot(p, 2, 2, PAVING)
    shelter(p, racket, 0, 0, 1.8, 1.8, 0.95, 'hip')
    for (const z of [-0.4, 0.45]) {
      block(p, 0.92, 0.025, 0.46, '#2f6f9f', 0, 0.31, z)
      block(p, 0.93, 0.006, 0.02, WHITE, 0, 0.326, z)
      block(p, 0.01, 0.06, 0.5, WHITE, 0, 0.35, z)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.025, 0.25, 0.025, STEEL, sx * 0.38, 0.18, z + sz * 0.17)
    }
  },
  tennisdome: (p, l) => {
    plot(p, 5, 4, LAWN)
    const g = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.2, 1.15 + l * 0.18, 1.55)
    p.push(part(g, '#eef1ee', { at: [0, 0.05, -0.15] }))
    for (let i = 0; i < 5; i++) p.push(part(new THREE.TorusGeometry(1, 0.012, 4, 24, Math.PI).rotateY(Math.PI / 2).scale(1, 1, 1).scale(1, (1.16 + l * 0.18) * Math.sqrt(1 - (i - 2) ** 2 * 0.17), 1.56 * Math.sqrt(1 - (i - 2) ** 2 * 0.17)), racket.accent, { at: [(i - 2) * 0.9, 0.05, -0.15] }))
    wing(p, racket, { w: 1.3 + l * 0.5, d: 0.7, z: 1.35, n: l > 2 ? 2 : 1, shopfront: true, roof: l > 1 ? 'mansard' : 'flat' })
    if (l > 1) for (const s of [-1, 1]) topiary(p, s * 1.9, 1.6, 0.5)
    if (l > 2) for (const s of [-1, 1]) flag(p, s * 2.3, 1.7, 1.6, racket.accent)
  },
  realtennis: (p, l) => {
    const st: Style = { ...racket, wall: '#a5603f', trim: '#efe3c8', roof: '#4a5560', accent: '#26415e', kind: 'gable' }
    plot(p, 4, 3, LAWN)
    const h = l > 1 ? 3 : 2
    const top = wing(p, st, { w: 3.1, d: 1.5, z: -0.55, n: h, every: 1.4, door: false, sides: 'n' })
    // Tall arched windows between buttresses.
    rows(5, -1.24, 1.24, (x) => {
      glass(p, x, 0.95 + (h - 2) * 0.3, 0.212, 0.34, 0.9 + (h - 2) * 0.5)
      p.push(part(new THREE.CircleGeometry(0.17, 12, 0, Math.PI), GLASS, { at: [x, 1.4 + (h - 2) * 0.55, 0.212] }))
    })
    rows(6, -1.55, 1.55, (x) => block(p, 0.1, h * STOREY - 0.1, 0.16, st.trim, x, (h * STOREY) / 2, 0.26))
    // The sloping penthouse along the front.
    block(p, 3.1, 0.42, 0.42, st.wall, 0, 0.26, 0.45)
    block(p, 3.3, 0.05, 0.62, st.roof, 0, 0.58, 0.47, [0.32, 0, 0])
    block(p, 0.4, 0.52, 0.06, st.trim, 0, 0.31, 0.67)
    block(p, 0.3, 0.44, 0.07, st.accent, 0, 0.27, 0.675)
    if (l > 1) for (const s of [-1, 1]) wing(p, st, { x: s * 1.6, z: 0.3, w: 0.55, d: 0.9, n: 2, door: false })
    if (l > 2) {
      cupola(p, st, 0, top - 0.08, -0.55, 0.2)
      for (const s of [-1, 1]) statue(p, s * 0.6, 1.15, 0.5)
    }
    patch(p, 0, 1.08, 0.4, 0.7, PAVING)
    for (const s of [-1, 1]) {
      hedge(p, s * 1.1, 1.3, 1.3, 0.1)
      topiary(p, s * 1.65, 1.05, 0.45)
    }
  },
  ballwall: (p) => {
    plot(p, 2, 2, '#3d7fc4')
    block(p, 1.7, 0.85, 0.12, '#1f6b4a', 0, 0.48, -0.8)
    block(p, 1.7, 0.03, 0.02, WHITE, 0, 0.27, -0.73)
    ring(p, 0.13, 0.012, WHITE, 0.35, 0.55, -0.73, [0, 0, 0])
    for (const s of [-1, 1]) block(p, 0.02, 0.006, 1.6, WHITE, s * 0.8, 0.054, 0)
    drum(p, 0.09, 0.16, STEEL, 0.75, 0.13, 0.75, 0.1, 10)
  },
  courtcafe: (p, l) => {
    house(p, racket, 3, 2, l, { front: 0.05, shopfront: true, awning: '#1f6b4a', sign: racket.accent })
    seatsAt(p, [[-0.95, 0.62], [0, 0.62], [0.95, 0.62]], '#1f6b4a')
  },
  juicebar: (p, l) => {
    house(p, { ...racket, wall: '#ffd08a', roof: '#4c9a3c' }, 2, 2, l, { front: 0.15, awning: '#e08a2a', shopfront: true })
    p.push(part(new THREE.SphereGeometry(0.2, 14, 10), '#f08a24', { at: [0, 1.2, 0.05] }))
    block(p, 0.03, 0.12, 0.03, '#2f7d3b', 0, 1.42, 0.05)
    seatsAt(p, TWO_TABLES, '#f08a24')
  },
  championsgrill: eatery({ ...racket, wall: '#f0e2c4', roof: '#2f4a3e' }, 3, 3, 0.35, THREE_TABLES, '#1f6b4a', (p, l) => {
    // The cup over the door.
    const y = 0.95
    drum(p, 0.05, 0.05, GOLD, 0, y, 0.42, 0.04, 12)
    drum(p, 0.05, 0.16, GOLD, 0, y + 0.11, 0.42, 0.1, 14)
    for (const s of [-1, 1]) ring(p, 0.05, 0.01, GOLD, s * 0.1, y + 0.13, 0.42, [0, 0, 0])
    for (const s of [-1, 1]) flag(p, s * 1.36, 1.32, 0.7, l > 1 ? '#f2b632' : '#1f6b4a')
  }),
  stringer: shop({ ...racket, wall: '#dfe6da' }, 2, 2, '#1f6b4a', (p) => {
    crossed(p, 0, 0.95, 0.55)
    for (const x of [-0.75, -0.6, 0.7]) racketModel(p, x, 0.3, 0.72, 0.2)
  }),
  racketstore: shop(racket, 3, 2, '#c8d62f', (p) => {
    crossed(p, 0, 1, 0.55)
    for (const s of [-1, 1]) {
      drum(p, 0.14, 0.2, STEEL, s * 1.2, 0.15, 0.75, 0.14, 12)
      for (let i = 0; i < 5; i++) p.push(part(new THREE.IcosahedronGeometry(0.045, 1), '#c8d62f', { at: [s * 1.2 + Math.cos(i * 1.3) * 0.07, 0.27, 0.75 + Math.sin(i * 1.3) * 0.07] }))
    }
  }),
  shoelab: shop({ ...racket, wall: '#e3e8ea', kind: 'flat', accent: '#e2566a' }, 2, 2, '#e2566a', (p) => {
    // One giant shoe outside.
    block(p, 0.42, 0.05, 0.17, WHITE, 0.6, 0.2, 0.75)
    block(p, 0.2, 0.16, 0.15, '#e2566a', 0.51, 0.3, 0.75)
    block(p, 0.2, 0.08, 0.15, '#e2566a', 0.7, 0.26, 0.75)
    for (const f of [0, 0.05, 0.1]) block(p, 0.02, 0.015, 0.16, WHITE, 0.62 + f, 0.31 - f * 0.1, 0.75)
    block(p, 0.4, 0.12, 0.26, '#8f979b', 0.6, 0.11, 0.75)
    bench(p, -0.55, 0.75, 0.4)
  }),
  racketacademy: (p, l) => {
    house(p, racket, 3, 3, l, { front: 0.1, n: 1, sign: racket.accent })
    patch(p, 0, 0.9, 2.7, 0.95, '#c8623a')
    block(p, 0.015, 0.13, 0.95, '#e9ecec', 0, 0.13, 0.9)
    for (const s of [-1, 1]) block(p, 2.4, 0.006, 0.02, WHITE, 0, 0.07, 0.9 + s * 0.38)
    for (const x of [-0.9, -0.6, 0.7, 1]) p.push(part(new THREE.ConeGeometry(0.05, 0.12, 10), '#f08a24', { at: [x, 0.12, 0.75] }))
  },
  physio: (p) => {
    house(p, { ...racket, wall: '#e2ece9' }, 2, 2, 1, { front: 0.4, shopfront: true, roof: 'flat' })
    block(p, 0.24, 0.07, 0.04, '#2a9fae', 0, 0.92, 0.45)
    block(p, 0.07, 0.24, 0.04, '#2a9fae', 0, 0.92, 0.45)
    pond(p, 0.6, 0.72, 0.17, 0.2, '#8f979b')
    drum(p, 0.22, 0.2, '#8f979b', 0.6, 0.13, 0.72, 0.22, 18)
    bench(p, -0.5, 0.72)
  },
  courtcrew: (p) => {
    house(p, { ...racket, wall: '#7b8f7f' }, 2, 2, 1, { front: 0, roof: 'gable', sides: 'e', door: false })
    block(p, 0.9, 0.58, 0.03, '#e6e0cf', 0, 0.35, 0.02)
    p.push(part(cylinder(0.13, 0.13, 0.6, 16), '#8f979b', { turn: [0, 0, Math.PI / 2] }).translate(-0.4, 0.18, 0.55))
    block(p, 0.03, 0.03, 0.4, STEEL, -0.4, 0.3, 0.72, [0.6, 0, 0])
    block(p, 0.5, 0.2, 0.3, '#c8623a', 0.55, 0.14, 0.55)
  },
  pressbox: (p) => {
    house(p, { ...racket, wall: '#c9d2d2' }, 3, 2, 1, { front: 0.35, n: 2, roof: 'flat', shopfront: true, every: 2.6 })
    dish(p, -0.7, 1.5, -0.4, 0.26)
    dish(p, 0.1, 1.5, -0.4, 0.2)
    drum(p, 0.02, 1.3, STEEL, 0.9, 2, -0.4, 0.012, 6)
    for (const y of [1.8, 2.2]) block(p, 0.3, 0.015, 0.015, STEEL, 0.9, y, -0.4)
    vehicle(p, 1, 0.65, WHITE, { w: 0.3, length: 0.6, h: 0.32 })
    sign(p, -0.4, 0.72, 0.4, 0.9, racket.accent)
  },

  umpires: (p) => {
    house(p, { ...racket, wall: '#dfe6da' }, 2, 2, 1, { front: 0.3, sign: racket.accent })
    for (const s of [-1, 1]) for (const z of [0.62, 0.76]) block(p, 0.02, 0.46, 0.02, WHITE, 0.6 + s * 0.08, 0.28, z)
    block(p, 0.2, 0.025, 0.18, '#1f6b4a', 0.6, 0.52, 0.69)
    block(p, 0.2, 0.17, 0.02, '#1f6b4a', 0.6, 0.61, 0.61)
    drum(p, 0.13, 0.22, '#1f6b4a', -0.6, 0.16, 0.7, 0.15, 14)
    for (const [x, z] of [[-0.65, 0.66], [-0.55, 0.73], [-0.62, 0.76]]) p.push(part(new THREE.IcosahedronGeometry(0.05, 1), '#d8f03b', { at: [x, 0.29, z] }))
  },
  performancelab: (p, l) => {
    house(p, { ...racket, wall: '#dfe5e8', accent: '#2a6fae' }, 3, 2, l, { front: 0.35, roof: 'flat', shopfront: true, sign: '#2a6fae' })
    patch(p, 0.7, 0.68, 1.2, 0.5, '#3d7fc4')
    block(p, 0.42, 0.24, 0.04, '#17324a', 1.2, 0.72, 0.55)
    block(p, 0.24, 0.1, 0.045, '#f2c33f', 1.2, 0.72, 0.552)
    block(p, 0.03, 0.6, 0.03, STEEL, 1.2, 0.33, 0.54)
    for (const x of [-1.2, -0.5]) {
      for (const f of [-1, 0, 1]) block(p, 0.012, 0.42, 0.012, STEEL, x + f * 0.05, 0.25, 0.72, [f ? 0.12 : -0.2, 0, f * -0.18])
      block(p, 0.12, 0.08, 0.16, '#26292d', x, 0.49, 0.72)
    }
  },
  floodlights: (p) => {
    plot(p, 2, 2, PAVING)
    wing(p, { ...racket, wall: '#b9c4bd' }, { x: 0.35, z: -0.45, w: 0.95, d: 0.75, roof: 'flat', sides: 'e' })
    for (const x of [-0.65, 0.65]) {
      const z = x < 0 ? -0.55 : 0.6
      drum(p, 0.05, 2.3, STEEL, x, 1.2, z, 0.03, 10)
      block(p, 0.62, 0.42, 0.05, '#4a4f57', x, 2.35, z, [0.25, 0, 0])
      for (let i = 0; i < 6; i++) block(p, 0.15, 0.15, 0.04, LAMP, x - 0.2 + (i % 3) * 0.2, 2.26 + Math.floor(i / 3) * 0.19, z + 0.04 + Math.floor(i / 3) * 0.045, [0.25, 0, 0])
    }
    block(p, 0.36, 0.42, 0.28, '#5f7f6d', -0.45, 0.26, 0.35)
    block(p, 0.12, 0.12, 0.02, '#f2c33f', -0.45, 0.34, 0.5)
    fence(p, 0, 0, 1.8, 1.8, 0.34, '#8f979b', 0.4)
  },

  // ---- Beach and water ----
  beachpalace: (p, l) => {
    const st = { ...beach, wall: '#f7ecd6' }
    palace(p, st, 7, 5, l, { clear: true, crown: 'tiers', dome: '#2a9fae' })
    // The garden is a lagoon.
    for (const s of [-1, 1]) {
      pond(p, s * 1.7, 1.45, 0.62 + l * 0.05)
      pond(p, s * 2.6, 1.7, 0.4 + l * 0.04)
      palm(p, s * 3.2, 0.75, 1.3)
      palm(p, s * 1.05, 2.15, 1 + l * 0.08)
      if (l > 1) loungers(p, [s * 0.85], 1.4, '#ffffff')
    }
    if (l > 2) fountain(p, 0, 1.6, 0.26)
  },
  beachhut: (p, l) => {
    plot(p, 2, 2, SAND)
    const st: Style = { ...beach, wall: '#d9b37c', trim: '#8a6a45' }
    wing(p, st, { w: 1.3, d: 1, z: -0.3, n: l > 2 ? 2 : 1 })
    porch(p, st, 0, 0.2, 1.3, 0.42)
    palm(p, 0.8, 0.6, 1.2)
    palm(p, -0.85, -0.8, 1.4)
    // A hammock.
    block(p, 0.5, 0.015, 0.16, '#d8463c', -0.4, 0.26, 0.82)
    for (const s of [-1, 1]) block(p, 0.03, 0.4, 0.03, WOOD, -0.4 + s * 0.32, 0.24, 0.82)
    if (l > 1) pond(p, 0.45, 0.75, 0.2)
  },
  surflodge: (p, l) => {
    house(p, { ...beach, wall: '#7fb2b8', kind: 'gable', roof: '#7d8a8c' }, 3, 3, l, { front: 0.3, n: 1, ground: SAND, sign: '#d8463c' })
    porch(p, beach, 0, 0.3, 2.2, 0.5)
    for (const [i, x] of [-1.25, -1, 1.05, 1.3].entries()) board(p, x, 1, ['#d8463c', '#f2b632', '#2a9fae', '#ffffff'][i])
    p.push(part(cylinder(0.2, 0.2, 0.04, 14), STONE, { at: [0, 0.08, 1.2] }))
  },
  oceanvillas: (p, l) => {
    plot(p, 4, 3, '#efe7d6')
    const st: Style = { ...beach, wall: '#fbf8f0', trim: '#c9a777' }
    for (const s of [-1, 1]) {
      const top = wing(p, st, { x: s * 1.02, z: -0.65, w: 1.6, d: 1.35, n: l, roof: l > 2 ? 'thatch' : 'flat', shopfront: true, balcony: true })
      if (l < 3) roof(p, 'thatch', s * 1.02, top, -0.65, 0.9, 0.75, beach.roof)
      water(p, s * 1.02, 0.72, 1.15, 0.62)
      loungers(p, [s * 0.62, s * 1.42], 1.24, '#ffffff')
      palm(p, s * 1.82, 0.3, 1.3)
      if (l > 1) for (const e of [-1, 1]) topiary(p, s * 1.02 + e * 0.7, 0.2, 0.34)
    }
    hedge(p, 0, 0.55, 0.12, 1.7, 0.3)
    if (l > 2) fountain(p, 0, 1.25, 0.18)
  },
  paintedhuts: (p, l) => {
    plot(p, 4, 2, SAND)
    for (const [i, x] of [-1.47, -0.49, 0.49, 1.47].entries()) {
      const st: Style = { ...beach, wall: ['#e2566a', '#3f9fc0', '#f2b632', '#4fae7a'][i], trim: WHITE, accent: WHITE, kind: 'gable', roof: '#f4f1ea' }
      const top = wing(p, st, { x, z: -0.3, w: 0.78, d: 1.15, n: l > 2 ? 2 : 1, every: 1.3 })
      block(p, 0.8, 0.05, 0.42, DECK, x, 0.09, 0.5)
      for (const s of [-1, 1]) {
        block(p, 0.035, 0.6, 0.035, WHITE, x + s * 0.36, 0.38, 0.68)
        block(p, 0.24, 0.02, 0.02, WHITE, x + s * 0.25, 0.32, 0.68)
      }
      block(p, 0.82, 0.035, 0.46, st.wall, x, 0.7, 0.49, [0.12, 0, 0])
      if (l > 1) block(p, 0.2, 0.06, 0.03, LAMP, x, 0.62, 0.7)
      if (l > 2) spike(p, 0.03, 0.18, GOLD, x, top - 0.03, -0.3)
    }
    if (l > 1) for (const x of [-0.98, 0, 0.98]) bush(p, x, 0.8, 0.09)
  },
  beachcamp: (p, l) => {
    plot(p, 3, 3, SAND)
    const w = 0.72 + l * 0.05
    for (const [x, z] of [[-0.92, -0.7], [0, -0.85], [0.92, -0.7]]) tent(p, x, z, w - 0.08, 0.95, 0.75 + l * 0.12, ['#f4ecd8', '#fbf6ea', '#ffffff'][l - 1])
    p.push(part(cylinder(0.24, 0.24, 0.05, 14), STONE, { at: [0, 0.08, 0.55] }))
    spike(p, 0.08, 0.26, LAMP, 0, 0.1, 0.55, 8)
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.5
      drum(p, 0.09, 0.12, ['#d8463c', '#2a9fae', '#f2b632'][i % 3], Math.cos(a) * 0.5, 0.11, 0.55 + Math.sin(a) * 0.5, 0.1, 10)
    }
    palm(p, -1.3, 0.4, 1.3)
    palm(p, 1.3, 1.2, 1.15)
    bulbs(p, -1.3, 0.4, 1.3, 1.2, 1, 14)
    if (l > 1) {
      shelter(p, beach, 1.05, 0.5, 0.65, 0.65, 0.65, 'thatch')
      loungers(p, [-1.1, -0.72], 1.05, '#ffffff')
    }
    if (l > 2) pond(p, 1.02, 0.5, 0.26)
  },
  waterpark: (p, l) => {
    plot(p, 6, 5, '#e2d3b0')
    water(p, -1.4, 1.2, 2.6, 1.8)
    water(p, 1.6, 1.4, 2, 1.4)
    const tall = [0, 1.7, 2.3, 3][l]
    // The slide tower.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.09, tall, 0.09, WOOD, 0.3 + sx * 0.4, tall / 2, -1.3 + sz * 0.4)
    for (let y = 0.6; y <= tall; y += 0.6) block(p, 0.95, 0.05, 0.95, DECK, 0.3, y, -1.3)
    roof(p, 'thatch', 0.3, tall + 0.55, -1.3, 0.95, 0.95, beach.roof)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.05, 0.55, 0.05, PALE_LOG, 0.3 + sx * 0.42, tall + 0.28, -1.3 + sz * 0.42)
    for (let i = 0; i < 7; i++) block(p, 0.4, 0.03, 0.14, DECK, 0.3, (i + 0.5) * (tall / 7), -2.35 + i * 0.09)
    slide(p, -0.9, -0.95, tall, '#d8463c', 2, 0.62)
    slide(p, 1.6, -0.9, tall * 0.85, '#2f6fd0', 2, 0.6)
    if (l > 1) slide(p, 1.6, -0.9, tall, '#f2b632', 3, 0.92)
    if (l > 2) slide(p, -1.35, -0.9, tall * 0.9, '#2f9a62', 3, 1.05)
    // The splash bucket and mushrooms.
    for (const [x, z, c] of [[-1.9, 1.3, '#f2b632'], [-0.9, 1.5, '#d8463c'], [1.7, 1.5, '#2a9fae']] as const) {
      drum(p, 0.04, 0.6, WHITE, x, 0.35, z, 0.04, 8)
      dome(p, 0.3, c, x, 0.62, z, 0.45)
    }
    for (const x of [-2.7, 2.75]) palm(p, x, 0.2, 1.3)
    for (const x of [-2.6, 2.7]) palm(p, x, -2.1, 1.5)
    wing(p, { ...beach, kind: 'gable', roof: '#2a9fae' }, { x: -2.1, z: -2, w: 1.4, d: 0.7 })
  },
  lagoon: (p, l) => {
    plot(p, 6, 5, '#e6d8b8')
    // A winding pool from overlapping rounds.
    for (const [x, z, r] of [[-1.7, -0.5, 1.05], [-0.4, 0.2, 0.9], [0.9, -0.3, 1.05], [1.9, 0.5, 0.75], [-2, 0.5, 0.6]]) pond(p, x, z, r, 0.07)
    for (const [x, z, r] of [[-1.7, -0.5, 1.05], [-0.4, 0.2, 0.9], [0.9, -0.3, 1.05], [1.9, 0.5, 0.75], [-2, 0.5, 0.6]]) p.push(part(poolDisc(r), '#2fb9dd', { at: [x, 0.1, z] }))
    // Rocks and a waterfall.
    for (const [x, y, z, r] of [[0.6, 0.25, -1.6, 0.42], [1.1, 0.35, -1.75, 0.5], [1.6, 0.22, -1.55, 0.38], [1.1, 0.75, -1.85, 0.32]]) p.push(part(new THREE.IcosahedronGeometry(r, 1), '#8d8478', { at: [x, y, z] }))
    block(p, 0.4, 0.75, 0.04, '#dff4fb', 1.1, 0.45, -1.25, [-0.15, 0, 0])
    // A bridge.
    for (let i = 0; i < 9; i++) block(p, 0.12, 0.03, 0.5, DECK, -0.98 + i * 0.12 - 0.05, 0.18 + Math.sin((i / 8) * Math.PI) * 0.16, -0.32, [0, 0, 0])
    for (const x of [-2.7, -1.2, 0.2, 2.6]) palm(p, x, -2.05, 1.2 + (x % 1) * 0.2)
    rows(8, -2.5, 2.5, (x) => loungers(p, [x], 2.05, '#ffffff'))
    rows(4, -2.15, 2.15, (x) => umbrella(p, x, 1.9, '#2a9fae'))
    if (l > 1) {
      shelter(p, beach, 0.9, -0.3, 0.8, 0.8, 0.75, 'thatch')
      drum(p, 0.45, 0.06, DECK, 0.9, 0.12, -0.3, 0.45, 16)
    }
    if (l > 2) {
      p.push(part(poolDisc(0.4), '#2fb9dd', { at: [1.1, 1.02, -1.95] }))
      for (const s of [-1, 1]) shelter(p, beach, s * 2.45, -1.2, 0.7, 0.7, 0.8, 'thatch')
      fountain(p, -1.7, -0.5, 0.3)
    }
  },
  infinitypool: (p) => {
    plot(p, 4, 3, '#efe7d6')
    block(p, 3.7, 0.16, 1.5, '#dfe5e4', 0, 0.09, 0.62)
    water(p, 0, 0.66, 3.5, 1.4, 0.17)
    block(p, 3.5, 0.24, 0.03, '#bfe6f0', 0, 0.06, 1.42)
    rows(6, -1.5, 1.5, (x) => loungers(p, [x], -1, '#ffffff'))
    rows(3, -1.2, 1.2, (x) => umbrella(p, x, -1.15, '#f4ecd8'))
    for (const s of [-1, 1]) {
      drum(p, 0.13, 0.24, '#e9e2d2', s * 1.8, 0.16, -0.35, 0.1, 12)
      bush(p, s * 1.8, -0.35, 0.13, 0.26)
    }
  },
  surfschool: (p) => {
    plot(p, 2, 2, SAND)
    wing(p, { ...beach, wall: '#2a9fae', trim: WHITE }, { w: 1.3, d: 0.8, z: -0.45 })
    rows(5, -0.75, 0.75, (x, i) => board(p, x, 0.35, ['#d8463c', '#ffffff', '#f2b632', '#2f9a62', '#ff8c9f'][i], 0.75))
    block(p, 1.7, 0.03, 0.03, WOOD, 0, 0.5, 0.26)
    for (const s of [-1, 1]) block(p, 0.03, 0.5, 0.03, WOOD, s * 0.85, 0.28, 0.26)
    flag(p, -0.85, 0.8, 0.9, '#d8463c')
  },
  kayaks: (p) => {
    plot(p, 2, 1, SAND)
    for (const x of [-0.8, 0, 0.8]) for (const z of [-0.25, 0.25]) block(p, 0.03, 0.75, 0.03, WOOD, x, 0.42, z)
    for (const y of [0.3, 0.6]) for (const z of [-0.25, 0.25]) block(p, 1.7, 0.03, 0.03, WOOD, 0, y - 0.06, z)
    for (const [i, [x, y]] of ([[-0.6, 0.32], [-0.2, 0.32], [0.2, 0.32], [0.6, 0.32], [-0.4, 0.62], [0, 0.62], [0.4, 0.62]] as const).entries()) kayak(p, x, 0, ['#d8463c', '#f2b632', '#2a9fae', '#2f9a62'][i % 4], y)
  },
  parasail: (p) => {
    plot(p, 2, 2, DECK)
    wing(p, { ...beach, wall: '#f2b632' }, { w: 0.9, d: 0.7, x: -0.4, z: -0.5 })
    boat(p, 0.6, 0.25, 0.95, WHITE)
    // The canopy, half open.
    for (let i = 0; i < 6; i++) p.push(part(new THREE.SphereGeometry(0.55, 4, 6, (i * Math.PI) / 3, Math.PI / 3, 0, 1.1), ['#d8463c', '#ffffff', '#2f6fd0'][i % 3], { turn: [0.5, 0, 0] }).translate(-0.3, 1.3, 0.35))
    drum(p, 0.012, 1.3, STEEL, -0.3, 0.7, 0.4, 0.012, 6)
  },
  sandcastles: (p) => {
    plot(p, 3, 3, SAND)
    const wet = '#d2ac6b'
    const keep = (x: number, z: number, s: number) => {
      block(p, 0.8 * s, 0.3 * s, 0.8 * s, wet, x, 0.05 + 0.15 * s, z)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        drum(p, 0.15 * s, 0.5 * s, wet, x + sx * 0.4 * s, 0.05 + 0.25 * s, z + sz * 0.4 * s, 0.13 * s, 14)
        spike(p, 0.16 * s, 0.22 * s, '#e3c48a', x + sx * 0.4 * s, 0.05 + 0.5 * s, z + sz * 0.4 * s, 14)
      }
      drum(p, 0.25 * s, 0.85 * s, wet, x, 0.05 + 0.42 * s, z, 0.2 * s, 16)
      for (let i = 0; i < 8; i++) block(p, 0.05 * s, 0.07 * s, 0.05 * s, wet, x + Math.cos(i * 0.785) * 0.2 * s, 0.05 + 0.88 * s, z + Math.sin(i * 0.785) * 0.2 * s)
      flag(p, x, z, 0.35 * s, '#d8463c', 0.05 + 0.85 * s)
      block(p, 0.16 * s, 0.2 * s, 0.03, '#8a6a3c', x, 0.05 + 0.1 * s, z + 0.41 * s)
    }
    keep(-0.35, -0.55, 1.25)
    keep(0.95, -0.2, 0.62)
    // A turtle in sand.
    p.push(part(new THREE.SphereGeometry(0.27, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.7, 1), wet, { at: [-0.75, 0.05, 0.72] }))
    for (const [x, z] of [[-0.45, 0.95], [-0.45, 0.5], [-1.05, 0.95], [-1.05, 0.5], [-0.38, 0.72]]) p.push(part(new THREE.SphereGeometry(0.08, 8, 6), '#e3c48a', { at: [x, 0.08, z] }))
    for (const [i, x] of [0.35, 0.6, 0.85].entries()) drum(p, 0.06, 0.13, ['#d8463c', '#2f6fd0', '#f2b632'][i], x, 0.12, 0.7, 0.08, 12)
    for (const z of [0.95, -1.4]) for (const x of [-1.4, -0.7, 0, 0.7, 1.4]) {
      if (z < 0 || Math.abs(x) > 1) drum(p, 0.02, 0.3, WHITE, x, 0.2, z, 0.02, 6)
    }
    block(p, 2.8, 0.015, 0.015, '#d8463c', 0, 0.32, -1.4)
  },
  pleasurepier: (p, l) => {
    plot(p, 5, 3, DECK)
    const st: Style = { ...beach, wall: '#f7ead0', trim: WHITE, roof: '#2a9fae', accent: '#d8463c', kind: 'hip' }
    const top = wing(p, st, { x: -0.85, z: -0.45, w: 2.9, d: 1.6, n: l > 1 ? 2 : 1, roof: 'flat', shopfront: true, balcony: l > 1 })
    dome(p, 0.55 + l * 0.06, '#2a9fae', -0.85, top - 0.02, -0.45)
    spike(p, 0.05, 0.35, GOLD, -0.85, top + 0.5 + l * 0.06, -0.45)
    for (const s of [-1, 1]) {
      const t = tower(p, st, -0.85 + s * 1.3, 0.25, 0.24, l > 1 ? 2 : 1, 'dome')
      if (l > 2) flag(p, -0.85 + s * 1.3, 0.25, 0.35, '#f2b632', t - 0.05)
    }
    sign(p, -0.85, 0.72, 0.4, 1.2, '#d8463c')
    bulbs(p, -2.2, 0.42, 0.5, 0.42, 0.9, 20)
    const r = [0, 0.68, 0.72, 0.76][l]
    bigWheel(p, 1.65, -0.45, r, 8)
    stall(p, 1.05, 1.05, '#d8463c', ['#ff9fc0', '#ffffff', '#9fd8ff'])
    stall(p, 1.95, 1.05, '#2a9fae', ['#f2b632', '#d8463c', '#3f9a62'])
    if (l > 1) carousel(p, -1.75, 0.98, 0.42)
    for (const x of l > 1 ? [-0.9, 0.1] : [-2.1, -0.9, 0.1]) lamp(p, x, 1.25)
    if (l > 2) fountain(p, -0.4, 0.95, 0.24)
  },
  beachtennis: (p) => {
    plot(p, 3, 2, SAND)
    for (const s of [-1, 1]) {
      block(p, 2.2, 0.008, 0.03, '#2f6fd0', 0, 0.055, s * 0.65)
      block(p, 0.03, 0.008, 1.3, '#2f6fd0', s * 1.1, 0.055, 0)
      block(p, 0.035, 0.46, 0.035, WOOD, 0, 0.27, s * 0.78)
    }
    block(p, 0.012, 0.16, 1.5, '#e9ecec', 0, 0.37, 0)
    block(p, 0.02, 0.03, 1.5, '#f2b632', 0, 0.46, 0)
    umbrella(p, -1.25, 0.75, '#d8463c')
    bench(p, 1.15, 0.8, 0.4)
  },
  firepit: (p) => {
    plot(p, 2, 2, SAND)
    for (let i = 0; i < 10; i++) p.push(part(new THREE.IcosahedronGeometry(0.075, 0), '#8d8478', { at: [Math.cos(i * 0.628) * 0.26, 0.08, Math.sin(i * 0.628) * 0.26] }))
    for (let i = 0; i < 3; i++) block(p, 0.34, 0.05, 0.05, '#4a3426', 0, 0.1, 0, [0, i * 1.05, 0.15])
    spike(p, 0.09, 0.3, LAMP, 0, 0.1, 0, 8)
    spike(p, 0.05, 0.22, '#ff9a3c', 0.06, 0.1, 0.03, 8)
    // Log seats in a ring, at the height people sit.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      p.push(part(cylinder(0.07, 0.07, 0.34, 10), PALE_LOG, { turn: [Math.PI / 2, 0, 0] }).rotateY(-a).translate(Math.cos(a) * 0.64, 0.13, Math.sin(a) * 0.64))
    }
    for (const [x, z] of [[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]]) {
      drum(p, 0.015, 0.7, WOOD, x, 0.4, z, 0.015, 6)
      spike(p, 0.03, 0.1, LAMP, x, 0.75, z, 8)
    }
  },
  yogadeck: (p) => {
    plot(p, 2, 2, DECK)
    for (const x of [-0.6, 0, 0.6]) for (const [i, z] of [0.3, -0.35].entries()) block(p, 0.2, 0.012, 0.48, ['#8a5fd0', '#2a9fae', '#d8463c'][(Math.round(x * 2) + 3 + i) % 3], x, 0.058, z)
    for (const s of [-1, 1]) {
      block(p, 0.05, 1, 0.05, PALE_LOG, s * 0.9, 0.55, -0.88)
      bush(p, s * 0.82, 0.82, 0.1)
    }
    block(p, 1.9, 0.04, 0.05, PALE_LOG, 0, 1.05, -0.88)
    bulbs(p, -0.9, -0.88, 0.9, -0.88, 0.98, 9)
  },
  daybeds: (p) => {
    plot(p, 4, 2, SAND)
    for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const z of [0.55, -0.4]) {
      loungers(p, [x], z, '#ffffff')
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.03, 0.68, 0.03, WHITE, x + sx * 0.32, 0.39, z + sz * 0.36)
      block(p, 0.72, 0.03, 0.8, '#fbf6ea', x, 0.74, z)
      block(p, 0.72, 0.09, 0.02, '#2a9fae', x, 0.7, z + 0.4)
      block(p, 0.02, 0.6, 0.16, '#fbf6ea', x + 0.33, 0.42, z - 0.28)
    }
  },
  turtles: (p) => {
    house(p, { ...beach, wall: '#cfe0c4' }, 3, 2, 1, { front: 0, sign: '#2f7d3b', ground: SAND })
    for (const [x, r] of [[-0.95, 0.3], [0, 0.34], [0.95, 0.3]]) {
      drum(p, r + 0.03, 0.2, '#5f8f9f', x, 0.13, 0.5, r + 0.03, 20)
      p.push(part(poolDisc(r), '#2fb9dd', { at: [x, 0.23, 0.5] }))
      p.push(part(new THREE.SphereGeometry(0.1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.6, 1), '#5a6f3a', { at: [x, 0.25, 0.5] }))
    }
  },
  beachclub: (p, l) => {
    const st: Style = { ...beach, wall: '#f4ecd8' }
    house(p, st, 4, 3, l, { front: 0.35, shopfront: true, awning: '#f4ecd8', sign: beach.accent })
    seatsAt(p, [[-1.45, 1.05], [-0.5, 1.05], [0.5, 1.05], [1.45, 1.05]], '#f4ecd8')
    bulbs(p, -1.9, 1.35, 1.9, 1.35, 1.1, 16)
    for (const s of [-1, 1]) {
      block(p, 0.04, 1, 0.04, PALE_LOG, s * 1.9, 0.55, 1.35)
      palm(p, s * 1.8, 0.55, 1.2 + l * 0.2)
    }
  },
  tikibar: (p) => {
    plot(p, 2, 2, SAND)
    shelter(p, beach, 0, -0.35, 1.5, 0.9, 0.85, 'thatch')
    block(p, 1.2, 0.36, 0.12, WOOD, 0, 0.23, 0)
    block(p, 1.3, 0.035, 0.22, '#d9ab6e', 0, 0.42, 0.02)
    for (const [i, x] of [-0.4, -0.1, 0.2, 0.45].entries()) drum(p, 0.025, 0.12, ['#4fae4a', '#d8463c', '#f2b632', '#e9ecec'][i], x, 0.5, -0.6, 0.02, 8)
    block(p, 1.1, 0.03, 0.12, WOOD, 0, 0.43, -0.6)
    // Carved faces.
    for (const s of [-1, 1]) {
      drum(p, 0.09, 0.62, '#7a4f2c', s * 0.85, 0.36, 0.28, 0.1, 10)
      for (const e of [-1, 1]) block(p, 0.04, 0.05, 0.03, WHITE, s * 0.85 + e * 0.035, 0.52, 0.37)
      block(p, 0.09, 0.04, 0.03, '#d8463c', s * 0.85, 0.38, 0.37)
    }
    seatsAt(p, [[-0.5, 0.68], [0.5, 0.68]], '#c89f45')
  },
  icecream: (p) => {
    plot(p, 1, 1, PAVING)
    block(p, 0.6, 0.5, 0.45, '#f7c6cf', 0, 0.3, -0.1)
    block(p, 0.5, 0.2, 0.02, GLASS, 0, 0.42, 0.135)
    awning(p, 0, 0.6, 0.12, 0.66, '#e58fa0')
    drum(p, 0.02, 0.24, '#d9a760', 0, 0.74, -0.1, 0.12, 12)
    for (const [x, y, c] of [[-0.06, 0.92, '#fff3cf'], [0.06, 0.92, '#e58fa0'], [0, 1.02, '#7a4a2b']] as const) p.push(part(new THREE.SphereGeometry(0.09, 12, 8), c, { at: [x, y, -0.1] }))
    bush(p, 0.38, 0.36, 0.08)
  },
  beachstore: shop({ ...beach, wall: '#f0d9c4' }, 2, 2, '#e2566a', (p) => {
    for (const [x, c] of [[-0.8, '#2a9fae'], [0.78, '#f2b632']] as const) {
      block(p, 0.24, 0.3, 0.02, c, x, 0.42, 0.72)
      block(p, 0.3, 0.02, 0.02, WOOD, x, 0.58, 0.72)
      for (const s of [-1, 1]) block(p, 0.02, 0.54, 0.02, WOOD, x + s * 0.14, 0.32, 0.72)
    }
  }),
  surfstore: shop({ ...beach, wall: '#e0793a', kind: 'gable', roof: '#7d8a8c' }, 2, 2, '#2a9fae', (p) => {
    for (const [i, x] of [-0.82, -0.62, 0.62, 0.82].entries()) board(p, x, 0.72, ['#ffffff', '#2a9fae', '#f2b632', '#d8463c'][i], 0.62)
  }),
  shellmarket: (p) => {
    plot(p, 3, 2, SAND)
    for (const [x, z, c, goods] of [[-0.95, -0.45, '#2a9fae', ['#f7d9cf', '#ffffff', '#e8b48c']], [0, -0.45, '#f2b632', ['#d9b85c', '#e2d3a0', '#c98a4a']], [0.95, -0.45, '#e2566a', ['#9fd8d0', '#f7d9cf', '#ffffff']]] as const) stall(p, x, z, c, [...goods])
    // A giant scallop marks the way in.
    for (let i = 0; i < 9; i++) p.push(part(box(0.07, 0.42, 0.05), i % 2 ? '#fbe3d8' : '#f0b7a4', { at: [0, 0.24, 0] }).rotateZ((i - 4) * 0.27).translate(0.95, 0.14, 0.55))
    block(p, 0.26, 0.12, 0.09, '#f0b7a4', 0.95, 0.12, 0.55)
    // Straw hats on pegs.
    block(p, 0.9, 0.03, 0.03, WOOD, -0.7, 0.56, 0.5)
    for (const x of [-1.13, -0.27]) block(p, 0.03, 0.56, 0.03, WOOD, x, 0.33, 0.5)
    for (const x of [-0.98, -0.7, -0.42]) {
      p.push(part(cylinder(0.12, 0.12, 0.015, 16), '#e2c989', { turn: [Math.PI / 2, 0, 0] }).translate(x, 0.44, 0.53))
      p.push(part(cylinder(0.06, 0.07, 0.08, 14), '#e2c989', { turn: [Math.PI / 2, 0, 0] }).translate(x, 0.44, 0.56))
    }
    palm(p, 1.3, 0.1, 1.05)
    bulbs(p, -1.35, -0.15, 1.35, -0.15, 0.92, 14)
    for (const s of [-1, 1]) block(p, 0.03, 0.9, 0.03, WOOD, s * 1.36, 0.5, -0.15)
  },
  lifeguard: (p) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.05, 0.9, 0.05, WHITE, sx * 0.28, 0.42, sz * 0.28, [sz * -0.12, 0, sx * 0.12])
    block(p, 0.72, 0.04, 0.72, DECK, 0, 0.82, 0)
    block(p, 0.46, 0.42, 0.4, '#c9301f', 0, 1.04, -0.12)
    glass(p, 0, 1.08, 0.085, 0.36, 0.24)
    roof(p, 'hip', 0, 1.26, -0.05, 0.56, 0.56, WHITE, 0.16)
    for (let i = 0; i < 5; i++) block(p, 0.22, 0.02, 0.05, WHITE, 0, 0.12 + i * 0.15, 0.55 - i * 0.045)
    ring(p, 0.08, 0.022, '#e0632a', 0.24, 1.02, 0.11, [0, 0, 0])
    flag(p, -0.3, -0.3, 0.8, '#f2b632', 1.2)
  },
  beachcrew: (p) => {
    house(p, { ...beach, wall: '#c7d8d2' }, 2, 2, 1, { front: 0, ground: SAND })
    vehicle(p, 0.5, 0.5, '#f2b632', { w: 0.3, length: 0.55, h: 0.18, cab: 0.2 })
    block(p, 0.5, 0.06, 0.1, STEEL, 0.5, 0.1, 0.18)
    for (let i = 0; i < 5; i++) block(p, 0.24, 0.05, 0.3, i % 2 ? WHITE : '#2a9fae', -0.5, 0.09 + i * 0.05, 0.5)
  },
  firstaid: (p) => {
    plot(p, 2, 1, SAND)
    wing(p, { ...beach, wall: WHITE, trim: '#dfe6e8', roof: '#c9301f', kind: 'gable' }, { x: -0.35, z: -0.1, w: 1.05, d: 0.62, door: false, sides: 'new' })
    block(p, 0.12, 0.34, 0.02, '#c9301f', -0.35, 0.44, 0.225)
    block(p, 0.34, 0.12, 0.02, '#c9301f', -0.35, 0.44, 0.226)
    block(p, 0.5, 0.05, 0.24, '#e0632a', 0.55, 0.26, 0.1)
    for (const s of [-1, 1]) block(p, 0.03, 0.2, 0.2, STEEL, 0.55 + s * 0.18, 0.14, 0.1)
    umbrella(p, 0.72, -0.2, '#c9301f')
  },
  showers: (p) => {
    house(p, { ...beach, wall: '#e8f0ee', roof: '#2a9fae', kind: 'hip' }, 3, 2, 1, { front: 0.1, door: false, sides: 'new', ground: '#e2d3b0' })
    for (const [i, x] of [-1, -0.5, 0, 0.5, 1].entries()) block(p, 0.34, 0.5, 0.04, i % 2 ? '#2a9fae' : '#f2b632', x, 0.36, 0.12)
    for (const x of [-0.8, 0, 0.8]) {
      block(p, 0.36, 0.02, 0.36, DECK, x, 0.065, 0.62)
      block(p, 0.035, 0.72, 0.035, STEEL, x, 0.41, 0.8)
      block(p, 0.03, 0.03, 0.17, STEEL, x, 0.76, 0.73)
      drum(p, 0.06, 0.025, STEEL, x, 0.735, 0.65, 0.03, 12)
    }
    drum(p, 0.2, 0.34, '#5f8f9f', 1.1, 1.02, -0.35, 0.2, 14)
  },
  skiworkshop: (p) => {
    plot(p, 3, 2, '#c9c2b2')
    wing(p, { ...beach, wall: '#3f7f92', roof: '#8f979b', kind: 'gable' }, { w: 2.6, d: 1, z: -0.4, door: false, sides: 'new', every: 1.4 })
    block(p, 1.3, 0.5, 0.03, '#26343b', -0.45, 0.33, 0.115)
    sign(p, 0.75, 0.5, 0.12, 0.6, '#f2b632')
    const ski = (x: number, z: number, y: number, color: string) => {
      p.push(part(new THREE.SphereGeometry(0.11, 12, 8).scale(1, 0.75, 2.5), color, { at: [x, y, z] }))
      block(p, 0.1, 0.07, 0.24, '#26292d', x, y + 0.09, z - 0.06)
      block(p, 0.2, 0.025, 0.03, '#26292d', x, y + 0.17, z + 0.1)
    }
    for (const [i, x] of [-1.05, -0.6].entries()) {
      for (const s of [-1, 1]) block(p, 0.28, 0.04, 0.04, WOOD, x, 0.09, 0.52 + s * 0.14)
      ski(x, 0.52, 0.2, i ? '#f2b632' : '#d8463c')
    }
    // One up on the lift.
    for (const s of [-1, 1]) block(p, 0.05, 0.6, 0.05, '#d8463c', 0.4 + s * 0.22, 0.35, 0.5)
    block(p, 0.5, 0.04, 0.3, STEEL, 0.4, 0.46, 0.5)
    ski(0.4, 0.5, 0.57, WHITE)
    drum(p, 0.1, 0.27, '#2f6fd0', 1.05, 0.18, 0.4, 0.1, 12)
    drum(p, 0.1, 0.27, '#d8463c', 1.28, 0.18, 0.5, 0.1, 12)
    for (const y of [0.09, 0.17]) ring(p, 0.09, 0.035, '#26292d', 1.1, y, 0.78)
  },
  surfstation: (p) => {
    plot(p, 2, 2, SAND)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.07, 0.95, 0.07, PALE_LOG, -0.15 + sx * 0.48, 0.5, -0.25 + sz * 0.42)
    block(p, 1.35, 0.06, 1.25, DECK, -0.15, 0.96, -0.2)
    wing(p, { ...beach, wall: '#2a9fae', trim: WHITE }, { x: -0.15, z: -0.35, w: 0.95, d: 0.7, y: 0.98, shopfront: true })
    for (const s of [-1, 1]) block(p, 0.02, 0.24, 1.2, WHITE, -0.15 + s * 0.65, 1.12, -0.2)
    block(p, 1.32, 0.03, 0.02, WHITE, -0.15, 1.24, 0.41)
    for (let i = 0; i < 7; i++) block(p, 0.34, 0.03, 0.12, DECK, 0.7, 0.14 + i * 0.13, 0.75 - i * 0.12)
    for (const [i, c] of ['#3f9a62', '#f2b632', '#d8463c'].entries()) flag(p, -0.85 + i * 0.24, 0.8, 0.95, c)
    for (const [i, x] of [-0.35, -0.1, 0.15].entries()) board(p, x, 0.32, ['#ffffff', '#f2b632', '#e2566a'][i], 0.7)
  },
  watersafety: (p) => {
    house(p, { ...beach, wall: '#e6eef0', kind: 'hip', roof: '#c9301f' }, 2, 2, 1, { front: 0.1, ground: DECK, sign: '#c9301f' })
    for (const x of [-0.7, -0.4]) ring(p, 0.11, 0.03, '#e0632a', x, 0.2, 0.5, [0.3, 0, 0])
    p.push(part(cylinder(0.1, 0.1, 0.65, 12), '#8f979b', { turn: [Math.PI / 2, 0, 0] }).translate(0.35, 0.16, 0.55), part(cylinder(0.1, 0.1, 0.65, 12), '#8f979b', { turn: [Math.PI / 2, 0, 0] }).translate(0.68, 0.16, 0.55))
    block(p, 0.26, 0.05, 0.62, '#c9301f', 0.515, 0.16, 0.55)
  },

  // ---- Hunting ----
  sportingestate: (p, l) => {
    palace(p, hunting, 7, 5, l, { clear: l < 3 })
    // Antlers over the door, firewood and trees.
    antlers(p, 0, 0.85 + (l > 2 ? 0.35 : 0), 0.38)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) p.push(part(cylinder(0.05, 0.05, 0.3, 8), i % 2 ? LOG : PALE_LOG, { turn: [Math.PI / 2, 0, 0] }).translate(s * 2.9 + ((i % 3) - 1) * 0.11, 0.11 + Math.floor(i / 3) * 0.1, 0.65))
      pineTree(p, s * 3.15, 2, 1.5)
      if (l > 1) pineTree(p, s * 2.5, 2.2, 1.1)
    }
    if (l > 4) for (const s of [-1, 1]) stag(p, s * 1.15, 2.05)
  },
  huntcabin: (p, l) => {
    house(p, hunting, 2, 2, l, { front: 0.35, inset: 0.28, ground: '#7d7a52' })
    porch(p, hunting, 0, 0.35, 1.3, 0.42)
    chimney(p, 0.65, -0.3, 1.25 + (l - 1) * STOREY, '#8d8478')
    antlers(p, 0, 0.92 + (l - 1) * 0.3, 0.4)
    pineTree(p, -0.82, -0.78, 1.2)
  },
  safaritents: (p, l) => {
    plot(p, 3, 3, '#a89a68')
    const color = '#e4d6b4'
    tent(p, -0.75, -0.75, 1, 0.95, 0.85 + l * 0.08, color)
    tent(p, 0.75, -0.75, 1, 0.95, 0.85 + l * 0.08, color)
    if (l > 1) tent(p, 0, 0.55, 1.35, 1, 1.05, '#efe4c8')
    if (l > 2) for (const s of [-1, 1]) {
      water(p, s * 1.1, 0.75, 0.45, 0.6)
      spike(p, 0.05, 0.2, GOLD, s * 0.75, 0.98, -0.3)
    }
    if (l < 2) {
      for (let i = 0; i < 7; i++) p.push(part(new THREE.IcosahedronGeometry(0.06, 0), '#8d8478', { at: [Math.cos(i * 0.9) * 0.2, 0.07, 0.75 + Math.sin(i * 0.9) * 0.2] }))
      spike(p, 0.07, 0.22, LAMP, 0, 0.08, 0.75, 8)
    }
    for (const s of [-1, 1]) lamp(p, s * 0.3, 1.25)
    tree(p, 1.3, 0.1, 1)
    tree(p, -1.32, 0.15, 1.2)
  },
  treehouse: (p, l) => {
    drum(p, 0.24, 2.4, '#5f4a34', 0, 1.2, 0, 0.17, 12)
    for (const [x, z] of [[-0.7, -0.6], [0.7, -0.6], [-0.7, 0.6], [0.7, 0.6]]) drum(p, 0.05, 1.2, PALE_LOG, x, 0.6, z, 0.045, 8)
    block(p, 1.8, 0.07, 1.7, DECK, 0, 1.2, 0)
    wing(p, { ...hunting, roof: '#5a6b45' }, { w: 1.25, d: 1, z: -0.2, y: 1.23, n: l > 2 ? 2 : 1 })
    for (const s of [-1, 1]) {
      rows(5, -0.8, 0.8, (z) => block(p, 0.03, 0.24, 0.03, PALE_LOG, s * 0.87, 1.36, z))
      block(p, 0.03, 0.03, 1.7, PALE_LOG, s * 0.87, 1.49, 0)
    }
    if (l > 1) {
      block(p, 0.9, 0.06, 0.8, DECK, 0.3, 0.75, 0.5)
      bulbs(p, -0.85, 0.82, 0.85, 0.82, 1.6, 10)
    }
    for (let i = 0; i < 9; i++) block(p, 0.34, 0.03, 0.12, DECK, -0.55 + i * 0.02, 0.1 + i * 0.13, 0.95 - i * 0.03)
    for (const [x, y, z, r] of [[-0.55, 2.7, -0.4, 0.55], [0.6, 2.8, -0.3, 0.5], [0, 3.1, 0.1, 0.6], [0.1, 2.6, -0.85, 0.45]]) p.push(part(leaf(r), '#4fae4a', { at: [x, y + (l > 2 ? STOREY : 0), z] }))
  },
  bunkhouse: (p, l) => {
    house(p, hunting, 4, 2, l, { front: 0.35, n: 1, ground: '#7d7a52', every: 1.8 })
    porch(p, hunting, 0, 0.35, 3.2, 0.42)
    for (const x of [-1, 1]) bench(p, x, 0.55, 0.6)
    chimney(p, -1.5, -0.3, 1.35 + (l - 1) * STOREY, '#8d8478')
  },
  skeet: (p) => {
    plot(p, 4, 3, LAWN)
    for (const [x, h] of [[-1.6, 1.15], [1.6, 0.6]]) {
      block(p, 0.5, h, 0.5, '#7b5a38', x, 0.05 + h / 2, -0.3)
      roof(p, 'hip', x, h + 0.05, -0.3, 0.5, 0.5, hunting.roof, 0.2)
      block(p, 0.2, 0.16, 0.02, '#26292d', x, h - 0.12, -0.04)
    }
    // Eight stations on a half circle.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (i / 6)
      block(p, 0.24, 0.02, 0.24, STONE, Math.cos(a) * 1.45, 0.062, -0.05 + Math.sin(a) * 0.95)
    }
    block(p, 0.24, 0.02, 0.24, STONE, 0, 0.062, -0.3)
    rows(5, -1.4, 1.4, (x) => block(p, 0.3, 0.02, 0.3, '#b98a58', x, 0.064, 0.7))
    bench(p, 0, 1.25, 0.7)
    flag(p, 1.8, 1.3, 1, '#e0632a')
  },
  traprange: (p) => {
    plot(p, 3, 3, LAWN)
    block(p, 0.8, 0.24, 0.5, '#8d8f8c', 0, 0.12, -0.9)
    block(p, 0.9, 0.04, 0.6, hunting.roof, 0, 0.26, -0.9)
    for (const [i, x] of [-1.1, -0.55, 0, 0.55, 1.1].entries()) {
      block(p, 0.22, 0.02, 0.9, STONE, x, 0.062, 0.85)
      block(p, 0.1, 0.12, 0.02, ['#d8463c', '#f2b632', WHITE, '#2f6fd0', '#4fae4a'][i], x, 0.13, 0.35)
    }
    bench(p, 0, 1.32, 0.8)
    crate(p, 1.25, 1.28, 0.18)
  },
  riflerange: (p) => {
    range(p, 4, 6)
    shelter(p, hunting, 0, 2.05, 3.8, 1.3, 0.92, 'gable')
    block(p, 3.7, 0.02, 1.3, '#a79a82', 0, 0.062, 2.05)
    rows(6, -1.5, 1.5, (x, i) => {
      block(p, 0.34, 0.03, 0.2, WOOD, x, 0.36, 1.5)
      for (const s of [-1, 1]) block(p, 0.03, 0.3, 0.16, WOOD, x + s * 0.13, 0.2, 1.5)
      target(p, x, -2.1 + (i % 3) * 0.75, 0.17)
    })
    for (const x of [-0.6, 0, 0.6]) block(p, 0.12, 0.16, 0.02, STEEL, x, 0.35, -2.35)
    for (const s of [-1, 1]) rows(6, -2.4, 1.1, (z) => pineTree(p, s * 1.82, z, 0.55))
    flag(p, 1.85, 2.8, 1.2, '#d8463c')
  },
  archery: (p) => {
    range(p, 3, 4)
    rows(4, -1, 1, (x, i) => {
      target(p, x, -1.25 + (i % 2) * 0.55, 0.22)
      block(p, 0.36, 0.012, 0.02, WHITE, x, 0.06, 1.15)
      drum(p, 0.05, 0.24, '#7a4a2b', x + 0.24, 0.17, 1.35, 0.05, 8)
      for (const f of [-0.02, 0.02]) block(p, 0.008, 0.16, 0.008, '#d8463c', x + 0.24 + f, 0.34, 1.35)
    })
    fence(p, 0, 0, 2.8, 3.8, 0.22, WOOD, 0.7)
  },
  boxblind: (p) => {
    // The floor stands where a tree stand's does, so the view is the same.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.06, 1.5, 0.06, PALE_LOG, sx * 0.36, 0.72, sz * 0.36, [sz * -0.05, 0, sx * 0.05])
    block(p, 0.84, 0.05, 0.84, WOOD, 0, 1.48, 0)
    for (const s of [-1, 1]) {
      block(p, 0.84, 0.2, 0.03, '#5d6b45', 0, 1.6, s * 0.41)
      block(p, 0.03, 0.2, 0.84, '#5d6b45', s * 0.41, 1.6, 0)
      for (const e of [-1, 1]) block(p, 0.04, 0.72, 0.04, PALE_LOG, s * 0.4, 1.86, e * 0.4)
    }
    block(p, 0.98, 0.05, 0.98, '#4b5a3c', 0, 2.25, 0, [0.06, 0, 0])
    drum(p, 0.03, 0.24, STEEL, 0.3, 2.36, -0.3, 0.03, 8)
    for (let i = 0; i < 9; i++) block(p, 0.26, 0.025, 0.03, PALE_LOG, 0, 0.12 + i * 0.155, 0.52 - i * 0.012)
  },
  falconry: (p) => {
    house(p, hunting, 3, 2, 1, { front: 0, ground: LAWN })
    for (const [i, x] of [-1.1, -0.45, 0.45, 1.1].entries()) {
      drum(p, 0.025, 0.34, WOOD, x, 0.22, 0.35, 0.02, 8)
      ring(p, 0.09, 0.012, WOOD, x, 0.44, 0.35, [0, 0, 0])
      p.push(part(new THREE.SphereGeometry(0.055, 8, 6).scale(0.8, 1.5, 0.9), ['#6b4a30', '#cfc6b4', '#4a3a2c', '#8a6a45'][i], { at: [x, 0.44, 0.35] }), part(new THREE.SphereGeometry(0.035, 8, 6), '#3a2c20', { at: [x, 0.54, 0.37] }))
    }
    fence(p, 0, 0, 2.8, 1.85, 0.2, WOOD, 0.6)
  },
  flyfishing: (p) => {
    house(p, hunting, 2, 2, 1, { front: 0.1, ground: DECK })
    rows(5, 0.35, 0.85, (x) => block(p, 0.01, 1.05, 0.01, '#3a2c20', x, 0.55, 0.32, [-0.12, 0, 0]))
    for (const x of [-0.8, -0.62]) block(p, 0.08, 0.3, 0.1, '#5d6b45', x, 0.2, 0.4)
    boat(p, -0.1, 0.55, 0.72, '#5d7a55')
    crate(p, 0.7, 0.75, 0.15)
  },
  trailhead: (p) => {
    plot(p, 2, 2, '#8a7a55')
    for (const s of [-1, 1]) block(p, 0.1, 1.15, 0.1, PALE_LOG, s * 0.6, 0.62, 0.55)
    block(p, 1.5, 0.12, 0.12, LOG, 0, 1.2, 0.55)
    block(p, 0.8, 0.2, 0.05, '#2f5a3a', 0, 1.02, 0.55)
    block(p, 0.7, 0.42, 0.04, '#d9c79a', -0.5, 0.5, -0.4)
    for (const s of [-1, 1]) block(p, 0.05, 0.7, 0.05, PALE_LOG, -0.5 + s * 0.35, 0.38, -0.42)
    roof(p, 'gable', -0.5, 0.74, -0.42, 0.7, 0.16, hunting.roof, 0.12)
    bench(p, 0.55, -0.4)
    pineTree(p, 0.8, -0.8, 1.2)
    pineTree(p, -0.85, -0.85, 1)
    bush(p, 0.8, 0.8, 0.12)
  },
  stables: (p, l) => {
    const st: Style = { ...hunting, logs: false, wall: '#8a4632', trim: '#f4ecd8', roof: '#4b4a42' }
    plot(p, 4, 3, '#b09a72')
    const top = wing(p, st, { w: 3.6, d: 1.1, z: -0.8, door: false, sides: 'new', n: l > 2 ? 2 : 1 })
    rows(5, -1.4, 1.4, (x, i) => {
      block(p, 0.44, 0.5, 0.03, '#3a2c20', x, 0.32, -0.24)
      block(p, 0.44, 0.24, 0.04, '#f4ecd8', x, 0.19, -0.235)
      if (i % 2 === 0) block(p, 0.09, 0.2, 0.14, ['#6b4a30', '#cfc6b4', '#2c211a'][i / 2], x, 0.42, -0.18)
    })
    if (l > 1) {
      cupola(p, st, 0, top - 0.05, -0.8, 0.18)
      for (const s of [-1, 1]) wing(p, st, { x: s * 1.55, z: 0.1, w: 0.7, d: 0.9, door: false, sides: 'esw' })
    }
    if (l > 2) {
      for (const s of [-1, 1]) lamp(p, s * 0.4, 1.3)
      clock(p, 0, top - 0.2, -0.18, 0.12)
    }
    fence(p, 0, 0.75, 2.2, 1.2, 0.3, WHITE, 0.5)
    horse(p, -0.45, 0.65, '#6b4a30', 0.4)
    horse(p, 0.5, 0.85, '#d9d2c4', 2.6)
  },
  buggies: (p) => {
    house(p, { ...hunting, logs: false, wall: '#6b7360', trim: '#cfc6b4' }, 3, 2, 1, { front: -0.1, door: false, sides: 'nw', roof: 'flat', ground: '#8a7a55' })
    for (const x of [-0.7, 0.5]) block(p, 0.95, 0.55, 0.03, '#33383d', x, 0.34, -0.08)
    for (const [i, x] of [-0.95, -0.2, 0.6].entries()) {
      const c = ['#d8463c', '#f2b632', '#2f7d3b'][i]
      block(p, 0.28, 0.1, 0.5, c, x, 0.2, 0.42)
      block(p, 0.22, 0.1, 0.1, '#26292d', x, 0.3, 0.36)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.02, 0.28, 0.02, STEEL, x + sx * 0.12, 0.38, 0.38 + sz * 0.13)
      block(p, 0.28, 0.02, 0.3, STEEL, x, 0.52, 0.38)
      wheels(p, x, 0.42, 0.36, 0.36, 0.09)
    }
    for (const y of [0.12, 0.24, 0.36]) ring(p, 0.1, 0.045, '#26292d', 1.2, y, 0.6)
  },
  campgrill: (p) => {
    plot(p, 3, 2, '#8a7a55')
    shelter(p, hunting, 0, -0.45, 2.4, 0.85, 0.85, 'gable')
    block(p, 1.1, 0.3, 0.35, '#8d8478', 0, 0.2, -0.5)
    block(p, 1, 0.03, 0.3, '#26292d', 0, 0.37, -0.5)
    for (const x of [-0.3, 0, 0.3]) block(p, 0.16, 0.03, 0.1, '#a4543a', x, 0.4, -0.5)
    spike(p, 0.06, 0.14, LAMP, 0, 0.3, -0.32, 8)
    chimney(p, 0.95, -0.7, 1.5, '#8d8478', 0.24)
    seatsAt(p, [[-0.95, 0.55], [0, 0.65], [0.95, 0.55]], '#5d6b45')
  },
  gamehouse: (p, l) => {
    house(p, hunting, 3, 3, l, { front: 0.6, n: 1, sign: '#7a2418' })
    porch(p, hunting, 0, 0.6, 2.2, 0.5)
    antlers(p, 0, 0.98 + (l - 1) * 0.35, 0.66)
    chimney(p, -1.1, -0.6, 1.55 + (l - 1) * STOREY, '#8d8478', 0.28)
    barrels(p, 0.95, 1.2)
  },
  outfitter: shop(hunting, 3, 2, '#5d6b45', (p) => {
    crate(p, -1.2, 0.75)
    block(p, 0.24, 0.3, 0.14, '#5d6b45', 1.15, 0.22, 0.75)
    for (const x of [0.85, 0.95]) block(p, 0.07, 0.16, 0.13, '#5a3a22', x, 0.13, 0.78)
    antlers(p, 0, 0.98, 0.54)
  }),
  gunsmith: (p, l) => {
    house(p, { ...hunting, logs: false, wall: '#9a6a4a', trim: '#3f2d20', roof: '#3f3a36' }, 2, 2, l, { front: 0.45, shopfront: true, sign: '#26292d' })
    // Crossed shotguns over the door.
    for (const s of [-1, 1]) {
      block(p, 0.62, 0.025, 0.025, '#26292d', 0, 0.98, 0.5, [0, 0, s * 0.5])
      block(p, 0.17, 0.06, 0.03, WOOD, -s * 0.24, 0.98 - 0.13, 0.5, [0, 0, s * 0.5])
    }
    block(p, 0.24, 0.16, 0.12, STEEL, 0.7, 0.32, 0.72)
    drum(p, 0.1, 0.2, PALE_LOG, 0.7, 0.15, 0.72, 0.1, 10)
    crate(p, -0.72, 0.75, 0.18)
  },
  taxidermist: (p) => {
    house(p, { ...hunting, logs: false, wall: '#5f6f5a', trim: '#d9c79a' }, 2, 2, 1, { front: 0.4, shopfront: true })
    antlers(p, 0, 1, 0.45)
    stag(p, 0.6, 0.68)
  },
  forestpatrol: (p, l) => {
    house(p, { ...hunting, roof: '#2f5a3a' }, 3, 2, l, { front: 0.2, sign: '#2f5a3a', ground: '#8a7a55', low: l < 3 })
    vehicle(p, 0.95, 0.55, '#3f6b45', { w: 0.32, length: 0.68, h: 0.24 })
    block(p, 0.2, 0.03, 0.05, '#e0632a', 0.95, 0.4, 0.62)
    flag(p, -1.3, 0.75, 1.3, '#2f5a3a')
    if (l > 1) tower(p, { ...hunting, roof: '#2f5a3a' }, -1.05, -0.45, 0.3, 2, 'cone')
    drum(p, 0.015, 1.1, STEEL, 0.9, 1.4, -0.5, 0.01, 6)
  },
  trainingcamp: (p, l) => {
    range(p, 5, 4, '#8f8a5a')
    wing(p, hunting, { w: 1.9, d: 0.8, x: -1.3, z: 1.45, y: 0.05, n: 1, sides: 'nesw' })
    if (l > 1) wing(p, hunting, { w: 1.4, d: 0.8, x: 1.5, z: 1.45, n: l > 2 ? 2 : 1 })
    else tent(p, 1.5, 1.4, 1, 0.8, 0.8, '#7a7f55')
    rows(5, -1.8, 1.8, (x, i) => {
      target(p, x, -1.25, 0.18)
      if (i % 2) for (let k = 0; k < 5; k++) block(p, 0.16, 0.07, 0.1, '#b8a878', x - 0.3 + k * 0.15, 0.09 + (k % 2) * 0.06, 0.75)
    })
    // The climbing wall and beams.
    block(p, 0.9, 0.75, 0.07, WOOD, 0.2, 0.42, 0.1)
    for (const x of [-1.6, -1.2, -0.8]) {
      block(p, 0.05, 0.4, 0.05, PALE_LOG, x, 0.25, 0.05)
      block(p, 0.05, 0.4, 0.05, PALE_LOG, x, 0.25, 0.4)
      block(p, 0.05, 0.05, 0.42, PALE_LOG, x, 0.46, 0.22)
    }
    if (l > 2) tower(p, hunting, 2.05, 0.2, 0.34, 3, 'cone')
    flag(p, 0, 1.75, 1.5, '#5d6b45')
  },
  kennels: (p) => {
    house(p, { ...hunting, logs: false, wall: '#b9a27a' }, 3, 2, 1, { front: -0.1, door: false, sides: 'new', ground: LAWN })
    rows(4, -1.05, 1.05, (x) => {
      block(p, 0.22, 0.26, 0.03, '#26292d', x, 0.19, -0.08)
    })
    kennelRuns(p, 0, 0.38, 4, 0.7, 0.85)
    for (const [i, x] of [-1.05, 0.35, 1].entries()) {
      const c = ['#e9e2d2', '#4a3426', '#c9a060'][i]
      block(p, 0.17, 0.08, 0.08, c, x, 0.17, 0.4)
      block(p, 0.08, 0.08, 0.07, c, x + 0.11, 0.24, 0.4)
      for (const sx of [-0.06, 0.06]) for (const sz of [-0.025, 0.025]) block(p, 0.02, 0.1, 0.02, c, x + sx, 0.1, 0.4 + sz)
    }
  },
  rangertower: (p) => {
    plot(p, 2, 2, '#7d7a52')
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.08, 2.1, 0.08, PALE_LOG, sx * 0.45, 1.08, sz * 0.45, [sz * -0.08, 0, sx * 0.08])
    for (const y of [0.6, 1.3]) for (const s of [-1, 1]) {
      block(p, 1, 0.04, 0.04, PALE_LOG, 0, y, s * 0.45, [0, 0, s * 0.5])
      block(p, 0.04, 0.04, 1, PALE_LOG, s * 0.45, y, 0, [s * 0.5, 0, 0])
    }
    block(p, 1.25, 0.06, 1.25, DECK, 0, 2.1, 0)
    block(p, 0.85, 0.24, 0.85, LOG, 0, 2.24, 0)
    block(p, 0.8, 0.26, 0.8, GLASS, 0, 2.48, 0)
    roof(p, 'hip', 0, 2.62, 0, 0.9, 0.9, '#2f5a3a', 0.32)
    for (const s of [-1, 1]) {
      block(p, 1.25, 0.02, 0.02, PALE_LOG, 0, 2.32, s * 0.6)
      block(p, 0.02, 0.02, 1.25, PALE_LOG, s * 0.6, 2.32, 0)
    }
    for (let i = 0; i < 12; i++) block(p, 0.24, 0.02, 0.03, PALE_LOG, 0.2, 0.15 + i * 0.165, 0.68 - i * 0.012)
    pineTree(p, -0.8, 0.75, 1)
  },
  wildlife: (p) => {
    house(p, { ...hunting, logs: false, wall: '#d6d0b8', trim: PALE_LOG, roof: '#2f5a3a' }, 3, 2, 1, { front: 0, sign: '#2f5a3a', ground: LAWN })
    fence(p, -0.7, 0.5, 1.3, 0.75, 0.3, WOOD)
    fence(p, 0.75, 0.5, 1.2, 0.75, 0.3, WOOD)
    const fawn = (x: number, z: number) => {
      block(p, 0.18, 0.08, 0.07, '#b98a58', x, 0.2, z)
      block(p, 0.04, 0.12, 0.04, '#b98a58', x + 0.09, 0.27, z)
      block(p, 0.08, 0.05, 0.05, '#b98a58', x + 0.12, 0.33, z)
      for (const sx of [-0.06, 0.06]) for (const sz of [-0.02, 0.02]) block(p, 0.015, 0.13, 0.015, '#8a6a45', x + sx, 0.11, z + sz)
    }
    fawn(-0.9, 0.5)
    fawn(-0.5, 0.6)
    fawn(0.7, 0.5)
  },
  smokehouse: (p) => {
    house(p, hunting, 2, 2, 1, { front: 0.25, inset: 0.35, sides: 'e', ground: '#8a7a55' })
    chimney(p, 0.4, -0.4, 1.65, '#8d8478', 0.26)
    for (const x of [-0.75, -0.05]) block(p, 0.04, 0.6, 0.04, PALE_LOG, x, 0.35, 0.65)
    block(p, 0.8, 0.04, 0.04, PALE_LOG, -0.4, 0.65, 0.65)
    for (const x of [-0.6, -0.4, -0.2]) drum(p, 0.05, 0.24, '#8a3f2c', x, 0.5, 0.65, 0.03, 8)
    for (let i = 0; i < 6; i++) p.push(part(cylinder(0.05, 0.05, 0.34, 8), i % 2 ? LOG : PALE_LOG, { turn: [Math.PI / 2, 0, 0] }).translate(0.55 + (i % 3) * 0.11, 0.11 + (i > 2 ? 0.1 : 0), 0.62))
  },
  gamekeeper: (p) => {
    house(p, { ...hunting, logs: false, wall: '#b9ac94', trim: '#e9e2d2', kind: 'thatch', roof: '#a88a4a' }, 2, 2, 1, { front: 0.25, inset: 0.3, ground: LAWN })
    chimney(p, 0.5, -0.4, 1.35, '#8d8478')
    fence(p, 0, 0.6, 1.8, 0.62, 0.18, WHITE, 0.4)
    blooms(p, -0.55, 0.45, 0.5, 0.2, 6)
    // Pheasant coops.
    for (const x of [0.45, 0.75]) p.push(part(new THREE.CylinderGeometry(0.12, 0.12, 0.24, 3), WOOD, { turn: [Math.PI / 2, 0, 0] }).translate(x, 0.12, 0.62))
  },

  // ---- Farm and stores ----
  farmstay: (p, l) => {
    const st: Style = { ...farm, wall: '#f4ecd8', trim: WHITE, accent: '#93402f', roof: '#7a5a48' }
    house(p, st, 3, 3, l, { front: 0.4, n: 1, ground: LAWN })
    porch(p, st, 0, 0.4, 2.3, 0.5)
    fence(p, 0, 1.15, 2.7, 0.5, 0.2, WHITE, 0.6)
    tree(p, -1.25, 0.8, 1.1)
  },
  chateau: (p, l) => {
    const st: Style = { ...farm, wall: '#eadfc4', trim: '#fbf6ea', roof: '#4d5a68', accent: '#6b2f45', kind: l > 1 ? 'mansard' : 'hip' }
    palace(p, st, 7, 5, l, { crown: 'turrets' })
    // Vines run right up to the house.
    for (const s of [-1, 1]) for (const z of l > 3 ? [2.1] : [1.9, 2.12]) if (l < 3 || z > 2) vines(p, s * 2.1, z, 2.1)
    barrels(p, l > 2 ? 2.9 : 2.2, 0.55)
  },
  barnlodge: (p, l) => {
    const st: Style = { ...farm, roof: '#6b6258' }
    const top = house(p, st, 4, 3, l, { front: 0.4, n: 1, ground: LAWN, roof: 'gable' })
    // The old cart doors, now glass, under a hay loft.
    for (const s of [-1, 1]) {
      block(p, 0.5, 0.62, 0.04, '#6f2c22', s * 0.72, 0.38, 0.43)
      block(p, 0.52, 0.04, 0.05, WHITE, s * 0.72, 0.38, 0.434, [0, 0, s * 0.88])
    }
    glass(p, 0, 0.38, 0.46, 0.8, 0.56)
    dormers(p, st, [-1.1, 1.1], 0.2 + l * STOREY + 0.05, 0.1)
    if (l < 3) cupola(p, st, 0, top - 0.06, -0.47, 0.16)
    patch(p, 0, 0.95, 0.9, 0.95, '#b9a27e')
    bale(p, -1.5, 1)
    bale(p, -1.2, 1.05)
    bench(p, 1.35, 1)
    fence(p, 0, 1.38, 3.6, 0.02, 0.24, WHITE, 1)
  },
  shepherdhuts: (p, l) => {
    plot(p, 3, 3, LAWN)
    for (const [i, [x, z]] of ([[-0.75, -0.75], [0.78, -0.62], [-0.55, 0.7]] as const).entries()) {
      const c = ['#7f9a86', '#c98a4a', '#8fa9b3'][i]
      const w = l > 1 ? 1.15 : 1
      for (const s of [-1, 1]) for (const f of [-1, 1]) p.push(part(cylinder(0.11, 0.11, 0.05, 12), '#33383d', { turn: [Math.PI / 2, 0, 0] }).translate(x + s * w * 0.34, 0.16, z + f * 0.28))
      block(p, w, 0.05, 0.62, WOOD, x, 0.25, z)
      block(p, w - 0.06, 0.46, 0.56, c, x, 0.5, z)
      p.push(part(new THREE.CylinderGeometry(0.34, 0.34, w + 0.04, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.5, 1), '#5b6468', { at: [x, 0.72, z] }))
      block(p, 0.2, 0.36, 0.02, WHITE, x, 0.46, z + 0.285)
      for (const s of [-1, 1]) glass(p, x + s * 0.3, 0.54, z + 0.292, 0.18, 0.18)
      drum(p, 0.03, 0.34, STEEL, x + 0.32, 1, z - 0.1, 0.03, 8)
      for (const k of [0, 1]) block(p, 0.26, 0.04, 0.12, WOOD, x, 0.17 - k * 0.07, z + 0.36 + k * 0.1)
      if (l > 1) {
        block(p, 0.9, 0.04, 0.34, DECK, x, 0.08, z + 0.52)
        lamp(p, x + 0.5, z + 0.5, 0.45)
      }
      if (l > 2) drum(p, 0.16, 0.2, '#8a5c33', x - 0.35, 0.16, z + 0.52, 0.16, 16)
      if (l > 2) p.push(part(cylinder(0.14, 0.14, 0.02, 16), '#5cc0cf', { at: [x - 0.35, 0.27, z + 0.52] }))
    }
    for (let i = 0; i < 6; i++) block(p, 0.06, 0.06, 0.06, STONE, 0.85 + Math.cos(i) * 0.17, 0.08, 0.75 + Math.sin(i) * 0.17)
    spike(p, 0.07, 0.17, LAMP, 0.85, 0.06, 0.75, 8)
    for (const [x, z] of [[1.25, 0.2], [-1.3, 0.1]]) tree(p, x, z, 1)
    sheep(p, 1.1, 1.2, '#f1ece1')
  },
  vinecottages: (p, l) => {
    const st: Style = { ...farm, wall: '#d6c6a4', trim: '#f4ecd8', roof: '#9a5a40', accent: '#5f7f6d', kind: 'gable' }
    plot(p, 4, 2, '#8d9a55')
    for (const x of [-1.25, 0, 1.25]) {
      const top = wing(p, st, { x, z: -0.38, w: 1.1, d: 1, n: l > 1 ? 2 : 1, balcony: l > 2 })
      chimney(p, x - 0.36, -0.38, top + 0.12, '#b9a58c')
      // A pergola heavy with grapes.
      for (const s of [-1, 1]) block(p, 0.04, 0.55, 0.04, WOOD, x + s * 0.42, 0.32, 0.45)
      block(p, 0.98, 0.05, 0.42, '#5f8f3a', x, 0.62, 0.32)
      rows(5, x - 0.36, x + 0.36, (t, i) => block(p, 0.05, 0.11, 0.05, i % 2 ? '#6b2f5b' : '#7d3f6b', t, 0.54, 0.3 + (i % 2) * 0.12))
      if (l > 2) lamp(p, x + 0.5, 0.62, 0.45)
    }
    for (const s of [-1, 1]) vines(p, s * 1.05, 0.85, 1.6)
  },
  pettingfarm: (p) => {
    plot(p, 3, 3, LAWN)
    wing(p, farm, { w: 1.4, d: 0.8, x: -0.6, z: -0.95, door: false })
    fence(p, 0, 0.35, 2.7, 1.9, 0.3, WHITE, 0.6)
    horse(p, 0.7, -0.1, '#8f8a80', 2.4)
    for (const [x, z, c] of [[-0.7, 0.2, '#f1ece1'], [-0.3, 0.6, '#f1ece1'], [0.4, 0.8, '#8a6a45'], [0.9, 0.55, '#f1ece1']] as const) sheep(p, x, z, c)
    for (let i = 0; i < 3; i++) p.push(part(cylinder(0.14, 0.14, 0.24, 14), '#d9b85c', { turn: [Math.PI / 2, 0, 0] }).translate(0.6 + (i % 2) * 0.3, 0.18 + (i > 1 ? 0.2 : 0), -1.15))
  },
  cookery: (p) => {
    house(p, { ...farm, wall: '#e3d3b4', trim: WHITE, accent: '#93402f' }, 3, 2, 1, { front: 0.35, shopfront: true, sign: '#93402f' })
    chimney(p, 1, -0.5, 1.5)
    for (const x of [-1, -0.5, 0.55, 1.05]) blooms(p, x, 0.72, 0.4, 0.24, 5)
    drum(p, 0.12, 0.13, WHITE, 0, 1.0, 0.42, 0.14, 12)
    dome(p, 0.16, WHITE, 0, 1.06, 0.42, 0.7)
  },
  tastingcellar: (p, l) => {
    const st: Style = { ...farm, wall: '#b9ab90', trim: '#efe3c8', roof: '#8f4f3a', accent: '#6b2f45' }
    house(p, st, 3, 2, l, { front: 0.25, n: 1, sign: '#6b2f45', roof: 'gable' })
    // The end of one giant cask on each side of the door.
    for (const s of [-1, 1]) {
      p.push(part(cylinder(0.3, 0.3, 0.16, 20), WOOD, { turn: [Math.PI / 2, 0, 0] }).translate(s * 0.95, 0.38, 0.32))
      for (const k of [0.31, 0.2]) ring(p, k, 0.014, STEEL, s * 0.95, 0.38, 0.41, [0, 0, 0])
      drum(p, 0.09, 0.3, WOOD, s * 0.5, 0.2, 0.72, 0.09, 12)
      drum(p, 0.16, 0.025, '#8d6a48', s * 0.5, 0.36, 0.72, 0.16, 14)
      for (const f of [-0.05, 0.06]) drum(p, 0.016, 0.07, '#6b2f5b', s * 0.5 + f, 0.41, 0.72, 0.026, 8)
    }
    vines(p, -1, 0.88, 0.6)
    vines(p, 1, 0.88, 0.6)
  },
  berrypatch: (p) => {
    plot(p, 4, 3, '#7a5a3c')
    for (const z of [-1.2, -0.85, -0.1, 0.7]) {
      hedge(p, 0, z, 3.5, 0.2, 0.13)
      rows(16, -1.65, 1.65, (x, i) => p.push(part(new THREE.IcosahedronGeometry(0.035, 0), i % 5 ? '#d8303c' : '#f4ecd8', { at: [x, 0.17 + (i % 3) * 0.02, z + (i % 2 ? 0.08 : -0.06)] })))
    }
    stall(p, -1.3, 1.18, '#d8463c', ['#d8303c', '#d8303c', '#6b2f5b'])
    for (const x of [0, 0.35, 0.7]) {
      crate(p, x, 1.18, 0.2)
      p.push(part(new THREE.IcosahedronGeometry(0.08, 1).scale(1, 0.5, 1), '#d8303c', { at: [x, 0.22, 1.18] }))
    }
    block(p, 0.03, 0.5, 0.03, WOOD, 1.5, 0.3, 1.2)
    block(p, 0.5, 0.2, 0.03, WHITE, 1.5, 0.52, 1.215)
    block(p, 0.12, 0.1, 0.035, '#d8303c', 1.5, 0.52, 1.217)
  },
  maize: (p) => {
    plot(p, 5, 5, '#a98d58')
    // Walls of tall corn on a grid of nine, with gaps to walk through.
    const plan = ['#########', '#...#...#', '#.#.#.#.#', '#.#...#.#', '#.###.#.#', '#...#.#.#', '###.#.#.#', '#.......#', '####.####']
    plan.forEach((line, r) => [...line].forEach((cell, c) => {
      if (cell !== '#') return
      const [x, z] = [-2.08 + c * 0.52, -2.2 + r * 0.52]
      hedge(p, x, z, 0.5, 0.5, 0.62)
      for (let i = 0; i < 4; i++) block(p, 0.035, 0.12, 0.035, (r + c + i) % 3 ? '#e8c65a' : '#c9a23f', x - 0.16 + (i % 2) * 0.32, 0.7, z - 0.15 + (i >> 1) * 0.3)
    }))
    // The lookout in the middle.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.05, 1.25, 0.05, WOOD, 0.26 + sx * 0.24, 0.66, -0.64 + sz * 0.2)
    block(p, 0.62, 0.05, 0.54, DECK, 0.26, 1.1, -0.64)
    fence(p, 0.26, -0.64, 0.56, 0.48, 0.22, WHITE)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.035, 0.5, 0.035, WOOD, 0.26 + sx * 0.24, 1.35, -0.64 + sz * 0.2)
    roof(p, 'hip', 0.26, 1.62, -0.64, 0.6, 0.52, '#93402f')
    flag(p, 0.26, -0.64, 0.4, '#f2b632', 1.75)
    for (const s of [-1, 1]) block(p, 0.05, 0.95, 0.05, WOOD, s * 0.27, 0.52, 2.38)
    sign(p, 0, 0.92, 2.4, 0.75, '#93402f')
    for (const [x, r] of [[-1.2, 0.1], [-1, 0.07], [1.1, 0.09]]) p.push(part(new THREE.IcosahedronGeometry(r, 1).scale(1.15, 0.8, 1.15), '#ee7a24', { at: [x, 0.05 + r * 0.7, 2.36] }))
  },
  ponypaddock: (p) => {
    plot(p, 3, 3, LAWN)
    p.push(part(cylinder(1.12, 1.12, 0.02, 28), SAND, { at: [0, 0.062, 0.25] }))
    wing(p, farm, { x: -0.55, z: -1.08, w: 1.5, d: 0.6, door: false })
    for (const x of [-0.95, -0.2]) block(p, 0.42, 0.42, 0.03, '#4a3a2c', x, 0.28, -0.77)
    fence(p, 0, 0.32, 2.7, 1.95, 0.3, WHITE, 0.5)
    for (const [x, z, c, a] of [[-0.7, 0.1, '#e8d3b0', 0.4], [0.7, 0.2, '#8a5a3c', 2], [0.1, 0.85, '#4a4038', 3.4]] as const) {
      horse(p, x, z, c, a)
      block(p, 0.13, 0.03, 0.17, '#d8463c', x, 0.435, z, [0, a, 0])
    }
    bale(p, 0.75, -1.1)
    bale(p, 1.05, -1.1)
  },
  hayrides: (p) => {
    plot(p, 3, 2, '#a98d62')
    tractor(p, 0.75, 0.25, '#c93b2f')
    // The trailer behind, with bales for seats.
    block(p, 0.5, 0.05, 1.05, WOOD, 0.75, 0.27, -0.65)
    for (const s of [-1, 1]) {
      block(p, 0.12, 0.13, 0.9, '#d9b85c', 0.75 + s * 0.17, 0.36, -0.65)
      block(p, 0.02, 0.15, 1.05, '#c93b2f', 0.75 + s * 0.26, 0.36, -0.65)
    }
    wheels(p, 0.75, -0.65, 0.54, 0.6, 0.09)
    block(p, 0.03, 0.03, 0.2, STEEL, 0.75, 0.2, -0.08)
    shelter(p, { ...farm, trim: WOOD }, -0.65, -0.3, 1.3, 1, 0.75, 'gable', '#93402f')
    bench(p, -0.65, -0.45, 0.9)
    for (const [x, z, y] of [[-1.2, 0.65, 0.05], [-0.92, 0.65, 0.05], [-1.06, 0.65, 0.29]]) bale(p, x, z, y)
    sign(p, -0.65, 0.68, 0.24, 0.8, '#93402f')
    lamp(p, 0, 0.8)
  },
  showring: (p, l) => {
    plot(p, 5, 4, LAWN)
    p.push(part(cylinder(1.12, 1.12, 0.02, 32).scale(1.65, 1, 0.95), '#c7a86e', { at: [0, 0.06, -0.05] }))
    fence(p, 0, -0.05, 4, 2.3, 0.3, WHITE, 0.6)
    stand(p, 0, -1.4, 3.6, l + 1, 0, '#93402f')
    if (l > 1) {
      rows(5, -1.75, 1.75, (x) => block(p, 0.05, 1.2, 0.05, WHITE, x, 0.65, -1.88))
      block(p, 3.9, 0.04, 0.85, '#93402f', 0, 1.26, -1.55, [0.12, 0, 0])
    }
    if (l > 2) for (const s of [-1, 1]) {
      const t = tower(p, { ...farm, wall: '#f4ecd8', trim: WHITE, roof: '#93402f' }, s * 2.15, -1.6, 0.28, 2)
      flag(p, s * 2.15, -1.6, 0.4, '#f2b632', t - 0.2)
    }
    // Prize cattle on the ring.
    for (const [x, z, c, a] of [[-1.1, -0.1, '#8a4a30', 0.5], [0.2, 0.3, '#2f2a28', 2.8], [1.2, -0.3, '#efe8dc', 1.6]] as const) {
      const g: Parts = []
      block(g, 0.42, 0.22, 0.2, c, 0, 0.33, 0)
      block(g, 0.14, 0.14, 0.14, c, 0.27, 0.42, 0)
      block(g, 0.05, 0.08, 0.12, '#e8c9b0', 0.35, 0.39, 0)
      for (const s of [-1, 1]) block(g, 0.03, 0.03, 0.1, '#efe3c8', 0.27, 0.51, s * 0.09)
      for (const sx of [-0.15, 0.15]) for (const sz of [-0.07, 0.07]) block(g, 0.05, 0.2, 0.05, c, sx, 0.14, sz)
      p.push(...g.map((k) => k.rotateY(a).translate(x, 0, z)))
    }
    for (const s of [-1, 1]) {
      tent(p, s * 2, 1.45, 0.6, 0.55, 0.7, WHITE)
      flag(p, s * 0.45, 1.3, 0.75, s < 0 ? '#d8463c' : '#2f6fd0')
    }
    bulbs(p, -0.45, 1.3, 0.45, 1.3, 0.75, 8)
  },
  fairground: (p, l) => {
    plot(p, 6, 5, '#b39a6c')
    bigWheel(p, -1.35, -1.35, 0.95 + l * 0.27, 8 + l * 2)
    carousel(p, 1.6, 0.35, 0.72 + l * 0.05)
    for (const [i, x] of [-2.3, -1.4, -0.5].entries()) stall(p, x, 1.5, ['#d8463c', '#2f6fd0', '#f2b632'][i], [['#d8303c', '#f2c33f', '#5f8f35'], ['#e58fa0', '#ffffff', '#8fd0e0'], ['#ee7a24', '#f2c33f', '#d8463c']][i])
    // The big striped tent.
    const r = 0.62 + l * 0.05
    drum(p, r, 0.55, '#f4ecd8', 1.7, 0.32, -1.5, r, 16)
    for (let i = 0; i < 8; i++) p.push(part(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.55, 2, 1, true, (i / 8) * Math.PI * 2, Math.PI / 8), '#d8463c', { at: [1.7, 0.32, -1.5] }))
    p.push(part(cone16(r + 0.12, 0.75), '#d8463c', { at: [1.7, 0.96, -1.5] }))
    flag(p, 1.7, -1.5, 0.4, '#f2b632', 1.3)
    if (l > 1) slide(p, 0.25, -0.35, 1.5, '#2f9f8f', 2, 0.32)
    if (l > 1) drum(p, 0.05, 1.6, WHITE, 0.25, 0.85, -0.35, 0.05, 10)
    if (l > 2) {
      fountain(p, 0.4, 1.4, 0.3)
      for (const s of [-1, 1]) tower(p, { ...farm, wall: '#f4ecd8', trim: '#f2b632', roof: '#d8463c' }, s * 0.55 + 2, 2.12, 0.17, 2)
    }
    // The entrance arch.
    for (const s of [-1, 1]) block(p, 0.09, 1, 0.09, '#d8463c', s * 0.62, 0.55, 2.3)
    block(p, 1.4, 0.22, 0.09, '#d8463c', 0, 1.08, 2.3)
    block(p, 0.9, 0.06, 0.1, GOLD, 0, 1.08, 2.305)
    bulbs(p, -2.8, 2.1, -0.6, 2.3, 0.95, 14)
    bulbs(p, 0.6, 2.3, 2.8, 2.1, 0.95, 14)
    for (const s of [-1, 1]) block(p, 0.05, 0.95, 0.05, WOOD, s * 2.8, 0.52, 2.1)
  },
  balloons: (p) => {
    plot(p, 4, 4, '#7fa04a')
    for (const [x, z] of [[-0.95, -0.85], [0.95, -0.3]]) p.push(part(cylinder(0.5, 0.5, 0.015, 24), '#c9b98a', { at: [x, 0.058, z] }))
    balloon(p, -0.95, -0.85, 0.78, 1.95, ['#d8463c', '#f4ecd8', '#f2b632'])
    balloon(p, 0.95, -0.3, 0.7, 1.6, ['#2f6fd0', '#f4ecd8', '#36b0a8'])
    // Ropes to pegs.
    for (const [x, z] of [[-0.95, -0.85], [0.95, -0.3]]) for (const s of [-1, 1]) block(p, 0.46, 0.012, 0.012, '#d8c79a', x + s * 0.3, 0.2, z, [0, 0, s * -0.65])
    // A third laid out for filling.
    p.push(part(new THREE.SphereGeometry(0.42, 16, 8).scale(1.5, 0.3, 0.9), '#9b6be0', { at: [-1, 0.15, 1.15] }))
    wing(p, { ...farm, wall: '#f4ecd8', trim: WHITE }, { x: 1.15, z: 1.2, w: 1, d: 0.6, shopfront: true })
    vehicle(p, 0.1, 1.35, '#f2b632', { w: 0.3, length: 0.65 })
    drum(p, 0.014, 0.9, WHITE, 0.25, 0.5, 0.6, 0.012, 6)
    p.push(part(cylinder(0.07, 0.03, 0.3, 10), '#ee7a24', { turn: [0, 0, Math.PI / 2] }).translate(0.42, 0.92, 0.6))
  },
  farmtable: eatery(farm, 3, 3, 0.35, THREE_TABLES, '#f4ecd8', (p) => {
    bulbs(p, -1.4, 1.38, 1.4, 1.38, 1, 12)
    for (const s of [-1, 1]) block(p, 0.05, 0.95, 0.05, WOOD, s * 1.4, 0.52, 1.38)
    crate(p, -1.25, 0.5, 0.2)
  }),
  brewery: (p, l) => {
    house(p, { ...farm, wall: '#a5603f' }, 3, 2, l, { front: 0.4, n: 1, shopfront: true, sign: '#26292d' })
    for (const x of [-1.2, -0.85]) {
      drum(p, 0.15, 0.7, '#cfd3d6', x, 0.42, 0.68, 0.15, 16)
      dome(p, 0.15, '#cfd3d6', x, 0.77, 0.68, 0.6)
    }
    chimney(p, 1.1, -0.4, 1.7 + (l - 1) * STOREY, '#8a4632', 0.24)
    barrels(p, 0.85, 0.72)
  },
  distillery: (p, l) => {
    house(p, { ...farm, wall: '#8d8478', trim: '#e9e2d2', accent: '#3f2d20' }, 3, 3, l, { front: 0.35, n: 1 })
    for (const [x, h] of [[-1, 0.9], [-0.55, 1.05]]) still(p, x, 0.85, h)
    p.push(part(new THREE.CylinderGeometry(0.02, 0.32, 0.5, 4).rotateY(Math.PI / 4), '#4a4f57', { at: [0.8, 1.45 + (l - 1) * STOREY, -0.6] }))
    barrels(p, 0.6, 0.9)
    barrels(p, 1.05, 0.9, 2)
  },
  farmshop: shop({ ...farm, wall: '#d9c39c', trim: WHITE, accent: '#2f7d3b' }, 2, 2, '#2f7d3b', (p) => {
    for (const [i, x] of [-0.78, -0.55, 0.55, 0.78].entries()) {
      crate(p, x, 0.72, 0.18)
      for (const f of [-0.04, 0.04]) p.push(part(new THREE.IcosahedronGeometry(0.045, 1), ['#d8463c', '#f08a24', '#5f8f35', '#f2c33f'][i], { at: [x + f, 0.22, 0.72] }))
    }
  }),
  florist: (p) => {
    plot(p, 2, 1, PAVING)
    wing(p, { ...farm, wall: '#cfe0c4', trim: WHITE, accent: '#e2566a', kind: 'hip' }, { w: 1.5, d: 0.5, z: -0.18, shopfront: true })
    awning(p, 0, 0.6, 0.07, 1.4, '#e2566a')
    for (const x of [-0.75, -0.42, 0.42, 0.75]) blooms(p, x, 0.34, 0.26, 0.16, 5)
  },
  winemerchant: shop({ ...farm, wall: '#6b2f45', trim: '#efe3c8', accent: '#3f1f2c', roof: '#4a4f57' }, 2, 2, '#6b2f45', (p) => {
    barrels(p, 0.52, 0.75)
    // Bottles in a rack.
    block(p, 0.5, 0.3, 0.14, WOOD, -0.62, 0.2, 0.75)
    for (let i = 0; i < 8; i++) p.push(part(cylinder(0.022, 0.022, 0.06, 8), i % 3 ? '#2f4a3a' : '#c9a23f', { turn: [Math.PI / 2, 0, 0] }).translate(-0.8 + (i % 4) * 0.12, 0.14 + (i >> 2) * 0.12, 0.84))
  }),
  farmmarket: (p, l) => {
    plot(p, 4, 3, PAVING)
    const cloths = ['#d8463c', '#2f7d3b', '#f2b632', '#2f6fd0']
    const goods = [['#d8463c', '#f2c33f', '#5f8f35'], ['#ee7a24', '#8fb04a', '#6b2f5b'], ['#e8d3a0', '#c98a4a', '#e8d3a0'], ['#f4ecd8', '#f2c33f', '#d8303c']]
    for (let i = 0; i < 8; i++) stall(p, -1.42 + (i % 4) * 0.95, i < 4 ? -0.95 : 0.75, cloths[(i + (i >> 2)) % 4], goods[i % 4])
    if (l > 1) {
      // An iron and glass market hall over the stalls.
      for (const s of [-1, 1]) rows(5, -1.85, 1.85, (x) => drum(p, 0.035, 1.05, '#2f4a3e', x, 0.57, s * 1.32, 0.03, 8))
      const top = roof(p, 'glass', 0, 1.12, 0, 3.6, 2.5, l > 2 ? GLASS : '#7d8a8c', 0.6)
      if (l > 2) {
        cupola(p, { ...farm, trim: '#2f4a3e', roof: '#2f4a3e' }, 0, top - 0.06, 0, 0.24)
        clock(p, 0, 1.3, 1.42, 0.17)
        for (const s of [-1, 1]) flag(p, s * 1.8, 1.3, 0.5, '#f2b632', 1.1)
      }
    } else bulbs(p, -1.8, -0.1, 1.8, -0.1, 0.85, 14)
    for (const x of [-0.95, 0, 0.95]) crate(p, x, 1.25, 0.18)
    bench(p, 0, -0.1)
  },
  greenhouse: (p) => {
    plot(p, 4, 2, STONE)
    block(p, 3.6, 0.14, 1.5, WHITE, 0, 0.12, 0)
    block(p, 3.5, 0.5, 1.4, GLASS, 0, 0.43, 0)
    roof(p, 'glass', 0, 0.7, 0, 3.4, 1.3, GLASS, 0.45)
    for (const s of [-1, 1]) rows(9, -1.76, 1.76, (x) => block(p, 0.03, 0.55, 0.03, WHITE, x, 0.43, s * 0.71))
    block(p, 1.1, 0.7, 1.56, GLASS, 0, 0.53, 0)
    dome(p, 0.62, GLASS, 0, 0.92, 0, 0.8)
    ring(p, 0.62, 0.03, WHITE, 0, 0.92, 0)
    block(p, 0.3, 0.46, 0.04, WHITE, 0, 0.3, 0.79)
    spike(p, 0.03, 0.2, GOLD, 0, 1.4, 0)
    for (const s of [-1, 1]) for (const x of [0.7, 1.4]) blooms(p, s * x, 0.87, 0.5, 0.12, 5)
  },
  orchard: (p) => {
    plot(p, 4, 4, '#7d8f45')
    for (let i = 0; i < 16; i++) {
      const [x, z] = [-1.45 + (i % 4) * 0.97, -1.45 + Math.floor(i / 4) * 0.97]
      drum(p, 0.035, 0.4, '#6b5138', x, 0.25, z, 0.025, 7)
      p.push(part(leaf(0.27), '#4fae4a', { at: [x, 0.62, z] }))
      for (let k = 0; k < 5; k++) p.push(part(new THREE.OctahedronGeometry(0.036, 1), i % 3 ? '#d8463c' : '#f2c33f', { at: [x + Math.cos(k * 1.26 + i) * 0.26, 0.58 + (k % 3) * 0.08, z + Math.sin(k * 1.26 + i) * 0.26] }))
    }
    for (const [x, z] of [[-0.95, 0.5], [0.9, -0.5]]) crate(p, x, z, 0.2)
    block(p, 0.04, 0.6, 0.04, WOOD, 0.45, 0.35, 1.2, [0.3, 0, 0])
  },
  dairy: (p) => {
    house(p, farm, 3, 2, 1, { front: 0.2, sign: '#26292d' })
    drum(p, 0.3, 1.5, '#cfd3d6', 1.05, 0.8, 0.45, 0.3, 18)
    dome(p, 0.3, '#93402f', 1.05, 1.55, 0.45, 0.8)
    for (const x of [-1.15, -0.95, -0.75]) {
      drum(p, 0.06, 0.18, '#cfd3d6', x, 0.14, 0.6, 0.06, 10)
      drum(p, 0.035, 0.07, '#cfd3d6', x, 0.26, 0.6, 0.035, 10)
    }
    // A cow in the yard.
    block(p, 0.34, 0.18, 0.16, WHITE, 0.1, 0.3, 0.62)
    block(p, 0.12, 0.185, 0.165, '#26292d', 0.14, 0.3, 0.62)
    block(p, 0.13, 0.12, 0.1, '#26292d', 0.32, 0.38, 0.62)
    for (const sx of [-0.13, 0.13]) for (const sz of [-0.05, 0.05]) block(p, 0.035, 0.17, 0.035, WHITE, 0.1 + sx, 0.13, 0.62 + sz)
  },
  farmvet: (p) => {
    house(p, { ...farm, wall: '#e9efe6', trim: WHITE, accent: '#2f7d3b', roof: '#6d7277' }, 2, 2, 1, { front: 0.2, ground: LAWN, sign: '#2f7d3b' })
    block(p, 0.2, 0.06, 0.04, '#2f7d3b', 0.55, 0.92, 0.24)
    block(p, 0.06, 0.2, 0.04, '#2f7d3b', 0.55, 0.92, 0.24)
    fence(p, -0.45, 0.62, 0.9, 0.5, 0.26, WHITE)
    sheep(p, -0.6, 0.65, '#f1ece1')
    vehicle(p, 0.6, 0.6, '#3f6f4f', { w: 0.3, length: 0.6, h: 0.26 })
  },
  apiary: (p) => {
    plot(p, 2, 2, LAWN)
    for (const [x, z] of [[-0.6, -0.5], [0, -0.55], [0.6, -0.5], [-0.35, 0.15], [0.35, 0.15]]) {
      for (const s of [-1, 1]) block(p, 0.04, 0.1, 0.24, WOOD, x + s * 0.1, 0.1, z)
      for (const [i, c] of [WHITE, '#f2c33f', WHITE].entries()) block(p, 0.27, 0.11, 0.24, c, x, 0.2 + i * 0.115, z)
      block(p, 0.31, 0.04, 0.28, '#8f979b', x, 0.53, z)
      block(p, 0.12, 0.02, 0.02, '#26292d', x, 0.17, z + 0.125)
    }
    for (const x of [-0.6, 0, 0.6]) blooms(p, x, 0.75, 0.5, 0.26, 8)
    hedge(p, 0, -0.88, 1.8, 0.12, 0.3)
  },
  bakery: (p, l) => {
    house(p, { ...farm, wall: '#ecd3a8', trim: WHITE, accent: '#93402f' }, 2, 2, l, { front: 0.45, shopfront: true, awning: '#c98a3a' })
    chimney(p, 0.6, -0.4, 1.55)
    p.push(part(new THREE.TorusGeometry(0.13, 0.035, 8, 16), '#b0703a', { at: [0, 0.95, 0.55] }))
    for (const s of [-1, 1]) {
      crate(p, s * 0.72, 0.74, 0.2)
      for (const f of [-0.05, 0, 0.05]) block(p, 0.035, 0.2, 0.035, '#c98a3a', s * 0.72 + f, 0.28, 0.74, [0.2, 0, f * 3])
    }
  },
  workshop: (p) => {
    house(p, { ...farm, wall: '#6b7f8a' }, 3, 2, 1, { front: 0.2, door: false, sides: 'nw' })
    block(p, 1.1, 0.6, 0.03, '#3a2c20', 0, 0.36, 0.22)
    block(p, 0.8, 0.04, 0.3, WOOD, -0.75, 0.34, 0.6)
    for (const s of [-1, 1]) block(p, 0.05, 0.28, 0.26, WOOD, -0.75 + s * 0.3, 0.2, 0.6)
    for (let i = 0; i < 5; i++) block(p, 0.9, 0.03, 0.07, i % 2 ? '#c49a62' : '#b98a58', 0.75, 0.08 + i * 0.032, 0.6 + (i % 2) * 0.07)
    p.push(part(cylinder(0.16, 0.16, 0.02, 16), '#cfd3d6', { turn: [0, 0, Math.PI / 2] }).translate(-0.6, 0.42, 0.6))
  },
  flowerfarm: (p) => {
    plot(p, 3, 3, '#6b4a35')
    rows(6, -1.2, 1.2, (z, r) => {
      block(p, 2.7, 0.08, 0.26, '#4f6f35', 0, 0.09, z)
      rows(16, -1.28, 1.28, (x, i) => block(p, 0.09, 0.09, 0.09, ['#e2566a', '#f2c33f', '#ffffff', '#b56bdc', '#ee8a45', '#d8463c'][r], x, 0.17 + (i % 3) * 0.015, z + ((i % 2) - 0.5) * 0.1, [0, i, 0]))
    })
  },
  coldstore: (p) => {
    house(p, { ...farm, wall: '#dfe5e7', trim: WHITE }, 3, 2, 1, { front: 0.25, roof: 'flat', door: false, sides: '', n: 1 })
    for (const x of [-0.8, 0.2]) {
      block(p, 0.7, 0.55, 0.05, '#8f979b', x, 0.34, 0.27)
      block(p, 0.04, 0.2, 0.05, STEEL, x + 0.26, 0.34, 0.31)
    }
    for (const x of [-0.8, 0, 0.8]) {
      block(p, 0.42, 0.24, 0.42, '#b9c2c6', x, 1.05, -0.35)
      drum(p, 0.14, 0.02, STEEL, x, 1.18, -0.35, 0.14, 14)
    }
    vehicle(p, 1.1, 0.55, WHITE, { w: 0.34, length: 0.75, h: 0.36 })
    for (let i = 0; i < 3; i++) block(p, 0.05, 0.4, 0.03, '#5fb3d9', -0.3, 0.92, 0.29, [0, 0, (i * Math.PI) / 3])
  },
  buyingoffice: (p, l) => {
    house(p, { ...farm, wall: '#cdb48c', trim: WHITE, kind: 'hip', accent: '#2f5a3a' }, 2, 2, l, { front: 0.35, n: 1, sign: '#2f5a3a' })
    vehicle(p, 0.6, 0.66, '#2f5a3a', { w: 0.28, length: 0.55, h: 0.28 })
    for (const [i, x] of [-0.75, -0.52].entries()) crate(p, x, 0.65, 0.2 + i * 0.03)
    crate(p, -0.65, 0.65, 0.16, 0.22)
  },
  energycentre: (p, l) => {
    house(p, { ...farm, wall: '#c5cdc9', trim: WHITE }, 3, 2, 1, { front: 0.3, roof: 'flat', every: 2.6 })
    for (let i = 0; i < l; i++) {
      drum(p, 0.12, 1.6, '#e9ecec', -1 + i * 0.4, 1.1, -0.45, 0.1, 14)
      drum(p, 0.125, 0.1, '#2f7d3b', -1 + i * 0.4, 1.8, -0.45, 0.12, 14)
    }
    rows(4, -0.1, 1.15, (x) => block(p, 0.34, 0.02, 0.5, '#1f3a5f', x, 0.98, -0.3, [0.35, 0, 0]))
    drum(p, 0.3, 0.5, '#e9ecec', 1.05, 0.3, 0.55, 0.3, 18)
    dome(p, 0.3, '#2f7d3b', 1.05, 0.55, 0.55, 0.4)
    block(p, 0.5, 0.36, 0.3, '#8f979b', -0.9, 0.23, 0.6)
  },
  solarfield: (p) => {
    plot(p, 4, 3, LAWN)
    for (const z of [-0.95, 0, 0.95]) {
      rows(5, -1.5, 1.5, (x) => {
        block(p, 0.68, 0.025, 0.6, '#1f3a5f', x, 0.32, z, [0.5, 0, 0])
        block(p, 0.7, 0.012, 0.03, '#cfd3d6', x, 0.338, z, [0.5, 0, 0])
        block(p, 0.04, 0.3, 0.04, '#8f979b', x, 0.18, z)
      })
    }
    block(p, 0.24, 0.4, 0.2, '#e9ecec', 1.8, 0.25, 1.3)
  },
  buildersyard: (p) => {
    plot(p, 3, 3, '#a8977a')
    wing(p, { ...farm, wall: '#e0a63a', trim: '#26292d', kind: 'flat' }, { w: 1.1, d: 0.6, x: -0.75, z: -1 })
    // A crane.
    block(p, 0.12, 2.3, 0.12, '#f2b632', 0.8, 1.2, -0.75)
    block(p, 1.9, 0.09, 0.09, '#f2b632', 0.45, 2.35, -0.75)
    block(p, 0.24, 0.22, 0.2, STEEL, 1.25, 2.25, -0.75)
    block(p, 0.012, 1.1, 0.012, STEEL, -0.35, 1.8, -0.75)
    block(p, 0.24, 0.14, 0.2, '#a4543a', -0.35, 1.2, -0.75)
    vehicle(p, -0.85, 0.5, '#f2b632', { w: 0.36, length: 0.8, h: 0.24 })
    block(p, 0.34, 0.2, 0.44, '#8a7a55', -0.85, 0.42, 0.36)
    for (let i = 0; i < 6; i++) block(p, 1, 0.03, 0.09, '#c49a62', 0.6, 0.07 + (i % 3) * 0.032, 0.35 + Math.floor(i / 3) * 0.1)
    block(p, 0.5, 0.26, 0.3, '#a4543a', 0.35, 0.18, 1)
    p.push(part(new THREE.ConeGeometry(0.28, 0.26, 12), SAND, { at: [1.05, 0.17, 1.05] }))
    fence(p, 0, 0, 2.85, 2.85, 0.3, '#8f979b', 0.9)
  },
}

function poolDisc(r: number): THREE.BufferGeometry {
  const g = cylinder(r, r, 0.012, 26)
  g.userData.kind = 3
  return g
}
function leaf(r: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 2)
  g.userData.kind = 2
  return g
}
function pineTree(p: Parts, x: number, z: number, h: number): void {
  drum(p, 0.03, h * 0.3, '#5f4a34', x, h * 0.15, z, 0.025, 7)
  for (let i = 0; i < 3; i++) {
    const g = new THREE.ConeGeometry(h * (0.24 - i * 0.055), h * 0.38, 9, 2)
    g.userData.kind = 2
    p.push(part(g, '#2f6b3a', { at: [x, h * (0.38 + i * 0.22), z] }))
  }
}
function racketModel(p: Parts, x: number, y: number, z: number, lean: number): void {
  p.push(part(new THREE.TorusGeometry(0.09, 0.012, 5, 14).scale(0.85, 1.1, 1), '#d8463c', { at: [0, 0.16, 0] }).rotateZ(lean).translate(x, y, z), part(box(0.02, 0.18, 0.02), STEEL, { at: [0, -0.03, 0] }).rotateZ(lean).translate(x, y, z))
}
const crossed = (p: Parts, x: number, y: number, z: number): void => [-0.7, 0.7].forEach((t) => racketModel(p, x, y, z, t))
function antlers(p: Parts, x: number, y: number, z: number): void {
  block(p, 0.12, 0.14, 0.04, WOOD, x, y, z)
  for (const s of [-1, 1]) {
    p.push(part(box(0.025, 0.28, 0.025), '#e6dcc2', { at: [0, 0.14, 0] }).rotateZ(-s * 0.8).translate(x + s * 0.03, y + 0.03, z + 0.03))
    for (const f of [0.12, 0.2]) p.push(part(box(0.02, 0.13, 0.02), '#e6dcc2', { at: [0, 0.06, 0] }).rotateZ(s * 0.1).translate(x + s * (0.03 + f * 0.72), y + 0.03 + f * 0.7, z + 0.03))
  }
}
/** A bronze stag on a plinth. */
function stag(p: Parts, x: number, z: number): void {
  const bronze = '#7a5a34'
  block(p, 0.42, 0.14, 0.2, STONE, x, 0.12, z)
  block(p, 0.28, 0.12, 0.1, bronze, x, 0.42, z)
  block(p, 0.06, 0.18, 0.06, bronze, x + 0.14, 0.53, z, [0, 0, -0.3])
  block(p, 0.12, 0.06, 0.06, bronze, x + 0.2, 0.62, z)
  for (const sx of [-0.1, 0.1]) for (const sz of [-0.03, 0.03]) block(p, 0.03, 0.2, 0.03, bronze, x + sx, 0.28, z + sz)
  for (const s of [-1, 1]) block(p, 0.02, 0.2, 0.02, bronze, x + 0.16, 0.74, z + s * 0.06, [s * 0.5, 0, 0])
}
function loungerAt(x: number, z: number, y: number, color: string): Parts {
  const g: Parts = []
  loungers(g, [x], z, color)
  return g.map((k) => k.translate(0, y, 0))
}

/** Later levels of the first buildings. The first level keeps its own model. */
export const RAISED: Partial<Record<ObjectType, Build>> = {
  clubhouse: (p, l) => {
    palace(p, { ...golf, roof: '#8f4a38' }, 5, 3, l, { front: 0.75, crown: 'clock' })
  },
  hotel: (p, l) => {
    palace(p, resort, 5, 4, l, { front: 0.05 })
    for (const s of [-1, 1]) palm(p, s * 2.2, 1.5, 1.1)
  },
  lodge: (p, l) => {
    palace(p, hunting, 4, 3, l, { front: 0.65 })
    antlers(p, 0, 0.95, 1.1)
  },
  villa: (p, l) => {
    palace(p, { ...marina, wall: '#fbf6ea', roof: '#a8604a' }, 3, 3, l, { front: 0.15, crown: 'tiers' })
    water(p, 0.9, 1.05, 0.8, 0.5)
    loungers(p, [-1, -0.7], 1, '#ffffff')
  },
  yachtclub: (p, l) => {
    palace(p, marina, 4, 3, l, { front: 0.25, clear: true, crown: 'lantern' })
    seatsAt(p, [[-1.2, 0.95], [-0.4, 0.95], [0.4, 0.95]], '#1d3f66')
    flag(p, 1.5, 1.05, 1.8, '#1d3f66')
  },
  racketclub: (p, l) => {
    palace(p, racket, 3, 2, l, { front: 0.05, clear: true, crown: 'twin' })
    seatsAt(p, [[-0.6, 0.65], [0.6, 0.65]], '#1f6b4a')
  },
  spa: (p, l) => {
    palace(p, { ...resort, wall: '#e9efe6', roof: '#5f7f78', kind: 'hip' }, 3, 3, l, { front: 0.4, dome: '#7fb0a6' })
    for (const s of [-1, 1]) pond(p, s * 0.95, 1.05, 0.26)
  },
  restaurant: (p, l) => {
    house(p, { ...golf, wall: '#f6d9b0', roof: '#8d4a38' }, 3, 3, l, { front: -0.05, shopfront: true, awning: '#d8463c', ground: '#d8b98d' })
    seatsAt(p, [[-0.95, 0.6], [0, 0.75], [0.95, 0.6], [-0.5, 1.15], [0.5, 1.15]], '#d8463c')
  },
  cottage: (p, l) => {
    house(p, { ...resort, kind: 'hip', roof: '#8d4a38' }, 2, 2, l, { front: 0.4, inset: 0.28, ground: LAWN })
    for (const s of [-1, 1]) blooms(p, s * 0.6, 0.8, 0.5, 0.2, 6)
  },
  proshop: (p, l) => {
    house(p, golf, 2, 2, l, { front: 0.5, shopfront: true, awning: '#f2b632', sign: golf.accent })
    bag(p, -0.78, 0.72, '#d8463c')
    bag(p, 0.78, 0.72, '#2f6fd0')
  },
  winery: (p, l) => {
    house(p, { ...farm, wall: '#d9c39c', trim: '#7b5a38', accent: '#5a2434', kind: 'hip', roof: '#8d4a38' }, 3, 3, l, { front: 0.4, n: 1, sign: '#5a2434' })
    barrels(p, -1.15, 0.95)
    barrels(p, 0.85, 0.95)
    hedge(p, 0, 1.32, 2.6, 0.12, 0.2)
  },
}

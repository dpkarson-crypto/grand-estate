import * as THREE from 'three'
import { GLASS, Kind, LAMP, STEEL, WHITE, WOOD, box, cone, cylinder, hipRoof, lounger, part, pool, umbrella } from './modelParts'
import type { Parts } from './modelParts'

/**
 * Larger pieces for the catalogue's buildings: wings with windows, roofs, porches, towers and gardens.
 * Everything is in tiles, stands on y = 0 and faces south, which is +z.
 */

export const GOLD = '#e0ab2e'
export const LAWN = '#6d8a3f'
export const LEAF = '#4fae4a'
export const STONE = '#b8aa92'
export const PAVING = '#d9cdb6'
export const DECK = '#b98a58'
export const LOG = '#7a4f2c'
export const PALE_LOG = '#96683d'
export const WATER = '#2fb9dd'
export const SAND = '#ead9a8'
/** Floor to floor. */
export const STOREY = 0.6

export type RoofKind = 'hip' | 'gable' | 'mansard' | 'flat' | 'thatch' | 'glass'

/** How a department builds. */
export interface Style {
  wall: string
  trim: string
  roof: string
  accent: string
  paving: string
  kind: RoofKind
  /** Log courses instead of plain walls. */
  logs?: boolean
}

export const STYLES = {
  golf: { wall: '#fbf1dc', trim: WHITE, roof: '#4d5f55', accent: '#103a2c', paving: PAVING, kind: 'hip' },
  resort: { wall: '#fdf3e0', trim: WHITE, roof: '#5d6b73', accent: '#7c2f3a', paving: PAVING, kind: 'mansard' },
  marina: { wall: '#f7fbfb', trim: WHITE, roof: '#3b4a5c', accent: '#1d3f66', paving: DECK, kind: 'hip' },
  racket: { wall: '#fdf8ee', trim: WHITE, roof: '#44594d', accent: '#1f6b4a', paving: PAVING, kind: 'hip' },
  beach: { wall: '#fbf6ea', trim: '#f4ecd8', roof: '#c89f45', accent: '#2a9fae', paving: DECK, kind: 'thatch' },
  hunting: { wall: LOG, trim: PALE_LOG, roof: '#4b4a42', accent: '#5a371d', paving: '#8d8478', kind: 'gable', logs: true },
  farm: { wall: '#93402f', trim: '#f4ecd8', roof: '#565b5e', accent: '#f4ecd8', paving: STONE, kind: 'gable' },
} satisfies Record<string, Style>

const pane = new THREE.PlaneGeometry(1, 1)
/** One flat pane. `turn` is the way it faces, in quarter turns from south. */
export function glass(p: Parts, x: number, y: number, z: number, w: number, h: number, turn = 0): void {
  p.push(part(pane.clone().scale(w, h, 1), GLASS, { at: [x, y, z], turn: [0, (turn * Math.PI) / 2, 0] }))
}

export const block = (p: Parts, w: number, h: number, d: number, color: string, x: number, y: number, z: number, turn?: [number, number, number]): void => {
  const g = box(w, h, d)
  if (turn) p.push(part(g, color, { turn }).translate(x, y, z))
  else p.push(part(g, color, { at: [x, y, z] }))
}
export const drum = (p: Parts, r: number, h: number, color: string, x: number, y: number, z: number, top = r, sides = 14): void => void p.push(part(cylinder(top, r, h, sides), color, { at: [x, y, z] }))
export const spike = (p: Parts, r: number, h: number, color: string, x: number, y: number, z: number, sides = 12): void => {
  const g = cone(r, h, sides)
  if (h > 0.35) g.userData.kind = Kind.Roof
  p.push(part(g, color, { at: [x, y + h / 2, z] }))
}
/** A dome sitting at height y. */
export function dome(p: Parts, r: number, color: string, x: number, y: number, z: number, tall = 1): void {
  p.push(part(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, tall, 1), color, { at: [x, y, z] }))
}
export const ring = (p: Parts, r: number, tube: number, color: string, x: number, y: number, z: number, turn: [number, number, number] = [Math.PI / 2, 0, 0]): void => void p.push(part(new THREE.TorusGeometry(r, tube, 6, 18), color, { turn }).translate(x, y, z))

/** The plot a building stands on. */
export function plot(p: Parts, w: number, d: number, color: string): void {
  block(p, w - 0.06, 0.5, d - 0.06, color, 0, -0.2, 0)
}
/** A thin layer on top of the plot, such as lawn, sand or paving. */
export const patch = (p: Parts, x: number, z: number, w: number, d: number, color = LAWN, y = 0.057): void => block(p, w, 0.016, d, color, x, y, z)
export const water = (p: Parts, x: number, z: number, w: number, d: number, y = 0.075): void => {
  block(p, w + 0.12, 0.05, d + 0.12, WHITE, x, y - 0.012, z)
  p.push(part(pool(box(w, 0.05, d)), WATER, { at: [x, y, z] }))
}
export const pond = (p: Parts, x: number, z: number, r: number, y = 0.075, rim = WHITE): void => {
  drum(p, r + 0.07, 0.05, rim, x, y - 0.012, z, r + 0.07, 24)
  p.push(part(pool(cylinder(r, r, 0.05, 24)), WATER, { at: [x, y, z] }))
}

// ---- Planting ----

const leafy = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  g.userData.kind = Kind.Hedge
  return g
}
export const bush = (p: Parts, x: number, z: number, r = 0.15, y = 0.05): void => void p.push(part(leafy(new THREE.IcosahedronGeometry(r, 2)), LEAF, { at: [x, y + r * 0.8, z] }))
export const hedge = (p: Parts, x: number, z: number, w: number, d: number, h = 0.16): void => void p.push(part(leafy(box(w, h, d)), LEAF, { at: [x, 0.05 + h / 2, z] }))
/** A clipped cone in a tub. */
export function topiary(p: Parts, x: number, z: number, h = 0.5, tub = '#8a5c33'): void {
  drum(p, 0.075, 0.12, tub, x, 0.11, z, 0.09, 10)
  p.push(part(leafy(new THREE.ConeGeometry(0.11, h, 10, 3)), LEAF, { at: [x, 0.17 + h / 2, z] }))
}
export function tree(p: Parts, x: number, z: number, h = 0.9): void {
  drum(p, 0.03, h * 0.6, '#6b5138', x, h * 0.3, z, 0.02, 7)
  p.push(part(leafy(new THREE.IcosahedronGeometry(h * 0.3, 2)), LEAF, { at: [x, h * 0.78, z] }))
}
export function palm(p: Parts, x: number, z: number, h = 1.2): void {
  drum(p, 0.035, h, '#8a6a45', x, h / 2, z, 0.022, 7)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + x
    p.push(part(box(0.42, 0.012, 0.09), '#5f8f35', { turn: [0, 0, -0.42] }).translate(0.2, -0.04, 0).rotateY(a).translate(x, h, z))
  }
}
const BLOOMS = ['#e2566a', '#f2c33f', '#ffffff', '#b56bdc', '#ee8a45']
export function blooms(p: Parts, x: number, z: number, w: number, d: number, count = 8): void {
  block(p, w, 0.07, d, '#5a4030', x, 0.075, z)
  for (let i = 0; i < count; i++) {
    const [fx, fz] = [((i * 0.618) % 1) - 0.5, ((i * 0.383 + 0.2) % 1) - 0.5]
    block(p, 0.07, 0.08, 0.07, i % 2 ? BLOOMS[i % 5] : '#5f8f3a', x + fx * (w - 0.08), 0.13 + (i % 3) * 0.012, z + fz * (d - 0.08), [0, i, 0])
  }
}

// ---- Buildings ----

export function roof(p: Parts, kind: RoofKind, x: number, y: number, z: number, w: number, d: number, color: string, h?: number): number {
  const over = 0.12
  const [rw, rd] = [w + over * 2, d + over * 2]
  // The ridge follows the longer side.
  const turned = rd > rw
  const [a, b] = turned ? [rd, rw] : [rw, rd]
  const put = (g: THREE.BufferGeometry, c = color) => p.push(part(turned ? g.rotateY(Math.PI / 2) : g, c, { at: [x, y, z] }))
  const rise = h ?? (kind === 'gable' ? b * 0.42 : kind === 'thatch' ? b * 0.46 : kind === 'mansard' ? 0.42 : b * 0.32)
  if (kind === 'flat') {
    block(p, w + 0.06, 0.05, d + 0.06, '#cfc6b4', x, y + 0.02, z)
    for (const s of [-1, 1]) {
      block(p, w + 0.1, 0.13, 0.05, WHITE, x, y + 0.07, z + s * (d / 2 + 0.025))
      block(p, 0.05, 0.13, d + 0.1, WHITE, x + s * (w / 2 + 0.025), y + 0.07, z)
    }
    return y + 0.13
  }
  block(p, rw - 0.04, 0.05, rd - 0.04, kind === 'thatch' || kind === 'gable' ? '#7b5a38' : WHITE, x, y - 0.005, z)
  if (kind === 'mansard') {
    // Steep below, flat on top, with a gilded edge.
    const g = new THREE.CylinderGeometry(0.5, 0.62, rise, 4, 1).rotateY(Math.PI / 4)
    const k = Math.SQRT2
    g.scale((rw / 1.24) * k, 1, (rd / 1.24) * k)
    g.userData.kind = Kind.Roof
    p.push(part(g, color, { at: [x, y + rise / 2, z] }))
    block(p, rw * 0.81, 0.035, rd * 0.81, '#c9c2b2', x, y + rise + 0.01, z)
    return y + rise + 0.03
  }
  put(hipRoof(a, b, rise, kind === 'gable' ? a : kind === 'thatch' ? a * 0.45 : Math.max(0.04, a - b * 0.9)))
  return y + rise
}

export interface Wing {
  x?: number
  z?: number
  w: number
  d: number
  /** Storeys. */
  n?: number
  roof?: RoofKind | 'none'
  /** Windows per tile of wall. */
  every?: number
  /** Which walls have windows: north, east, south, west. */
  sides?: string
  /** Balconies on the front from the second floor up. */
  balcony?: boolean
  /** Large panes on the ground floor front. */
  shopfront?: boolean
  door?: boolean
  /** Height of the floor it starts on. */
  y?: number
  wall?: string
}

/** A block of rooms. Returns the height of its roof's peak. */
export function wing(p: Parts, st: Style, o: Wing): number {
  const { x = 0, z = 0, w, d, n = 1, y = 0.05, every = 2.1, sides = 'nesw', wall = st.wall } = o
  const h = n * STOREY + 0.12
  const top = y + h
  if (st.logs && wall === st.wall) {
    block(p, w - 0.04, 0.16, d - 0.04, '#8d8478', x, y + 0.08, z)
    const courses = Math.round((h - 0.12) / 0.15)
    for (let i = 0; i < courses; i++) {
      const cy = y + 0.2 + i * 0.15
      block(p, w, 0.145, d, i % 2 ? PALE_LOG : LOG, x, cy, z)
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.12, h, 0.12, PALE_LOG, x + sx * (w / 2 - 0.02), y + h / 2, z + sz * (d / 2 - 0.02))
  } else {
    block(p, w, h, d, wall, x, y + h / 2, z)
    // Plinth, floor bands and corner stones.
    block(p, w + 0.05, 0.1, d + 0.05, STONE, x, y + 0.05, z)
    for (let i = 1; i < n; i++) block(p, w + 0.035, 0.035, d + 0.035, st.trim, x, y + i * STOREY + 0.03, z)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(p, 0.09, h, 0.09, st.trim, x + (sx * w) / 2 - sx * 0.02, y + h / 2, z + (sz * d) / 2 - sz * 0.02)
  }
  const [gw, gh] = [Math.min(0.26, 0.62 / every), 0.34]
  const wall1 = (length: number, put: (t: number, y: number, floor: number) => void) => {
    const count = Math.max(1, Math.floor(length * every))
    for (let f = 0; f < n; f++) for (let i = 0; i < count; i++) put(((i + 0.5) / count - 0.5) * (length - 0.1), y + f * STOREY + 0.36, f)
  }
  const E = 0.012
  if (sides.includes('s')) {
    if (o.shopfront) {
      const span = (w - 0.55) / 2
      for (const s of [-1, 1]) glass(p, x + s * (span / 2 + 0.2), y + 0.33, z + d / 2 + E, span, 0.4)
    }
    wall1(w, (t, wy, f) => {
      if (f === 0 && (o.shopfront || (o.door !== false && Math.abs(t) < 0.26))) return
      glass(p, x + t, wy, z + d / 2 + E, gw, gh)
      block(p, gw + 0.07, 0.025, 0.05, st.trim, x + t, wy - gh / 2 - 0.015, z + d / 2 + 0.02)
      if (o.balcony && f > 0) {
        block(p, gw + 0.16, 0.025, 0.15, st.trim, x + t, wy - 0.24, z + d / 2 + 0.07)
        block(p, gw + 0.16, 0.085, 0.02, st.logs ? PALE_LOG : st.trim, x + t, wy - 0.185, z + d / 2 + 0.135)
      }
    })
    if (o.door !== false) {
      block(p, 0.36, 0.5, 0.05, st.trim, x, y + 0.29, z + d / 2 + 0.005)
      block(p, 0.28, 0.44, 0.06, st.accent, x, y + 0.26, z + d / 2 + 0.01)
      block(p, 0.05, 0.07, 0.05, LAMP, x + 0.25, y + 0.44, z + d / 2 + 0.03)
    }
  }
  if (sides.includes('n')) wall1(w, (t, wy) => glass(p, x + t, wy, z - d / 2 - E, gw, gh, 2))
  if (sides.includes('e')) wall1(d, (t, wy) => glass(p, x + w / 2 + E, wy, z + t, gw, gh, 1))
  if (sides.includes('w')) wall1(d, (t, wy) => glass(p, x - w / 2 - E, wy, z + t, gw, gh, 3))
  if (o.roof === 'none') return top
  return roof(p, o.roof ?? st.kind, x, top, z, w, d, st.roof)
}

/** A covered terrace across a front. z is the wall it stands against. */
export function porch(p: Parts, st: Style, x: number, z: number, w: number, depth = 0.5, h = 0.62, posts = Math.max(2, Math.round(w / 0.55) + 1)): void {
  const thatch = st.kind === 'thatch'
  block(p, w, 0.05, depth, st.kind === 'hip' || st.kind === 'mansard' ? PAVING : DECK, x, 0.075, z + depth / 2)
  block(p, w + 0.1, 0.05, depth + 0.1, thatch ? st.roof : st.trim, x, h + 0.08, z + depth / 2, [0.12, 0, 0])
  for (let i = 0; i < posts; i++) {
    const px = x - w / 2 + 0.06 + (i / (posts - 1)) * (w - 0.12)
    if (st.logs || thatch) block(p, 0.06, h, 0.06, PALE_LOG, px, 0.05 + h / 2, z + depth - 0.06)
    else drum(p, 0.035, h, st.trim, px, 0.05 + h / 2, z + depth - 0.06, 0.03, 10)
  }
}

/** Tall columns under a pediment. */
export function portico(p: Parts, st: Style, x: number, z: number, w: number, h: number, most = 4, depth = 0.4): void {
  const count = Math.max(2, Math.min(most, Math.floor((w - 0.16) / 0.27) + 1))
  for (let i = 0; i < 3; i++) block(p, w + 0.3 - i * 0.1, 0.05, depth + 0.3 - i * 0.1, STONE, x, 0.06 + i * 0.045, z + depth / 2)
  for (let i = 0; i < count; i++) {
    const px = x - w / 2 + 0.08 + (i / (count - 1)) * (w - 0.16)
    if (st.logs) block(p, 0.11, h, 0.11, PALE_LOG, px, 0.1 + h / 2, z + depth)
    else {
      drum(p, 0.055, h, st.trim, px, 0.1 + h / 2, z + depth, 0.045, 12)
      block(p, 0.15, 0.04, 0.15, st.trim, px, 0.1 + h, z + depth)
    }
  }
  block(p, w + 0.14, 0.1, depth + 0.16, st.trim, x, 0.16 + h, z + depth / 2)
  // The ridge runs front to back, so its gable faces the visitor.
  p.push(part(hipRoof(depth + 0.24, w + 0.22, w * 0.2, depth + 0.24).rotateY(Math.PI / 2), st.roof, { at: [x, 0.2 + h, z + depth / 2] }))
  drum(p, 0.07, 0.03, GOLD, x, 0.24 + h + w * 0.06, z + depth + 0.14, 0.07, 12)
}

export function tower(p: Parts, st: Style, x: number, z: number, r: number, n: number, cap: 'cone' | 'dome' | 'flat' = 'cone'): number {
  const h = n * STOREY + 0.2
  if (st.logs) {
    block(p, r * 1.8, 0.3, r * 1.8, '#8d8478', x, 0.2, z)
    for (let i = 0; i < Math.round((h - 0.2) / 0.15); i++) block(p, r * 1.7, 0.145, r * 1.7, i % 2 ? PALE_LOG : LOG, x, 0.4 + i * 0.15, z)
  } else {
    drum(p, r, h, st.wall, x, 0.05 + h / 2, z, r, 18)
    for (let i = 1; i <= n; i++) drum(p, r + 0.025, 0.04, st.trim, x, 0.05 + i * STOREY, z, r + 0.025, 18)
  }
  const reach = st.logs ? r * 0.85 + 0.012 : r + 0.006
  for (let f = 0; f < n; f++) for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    glass(p, x + Math.sin(a) * reach, 0.42 + f * STOREY, z + Math.cos(a) * reach, 0.2, 0.32, i)
  }
  const top = 0.05 + h
  if (cap === 'dome') {
    dome(p, r + 0.05, st.roof, x, top, z, 1.1)
    spike(p, 0.03, 0.26, GOLD, x, top + r * 1.1, z)
    return top + r * 1.1 + 0.26
  }
  if (cap === 'flat') {
    drum(p, r + 0.07, 0.12, st.trim, x, top + 0.04, z, r + 0.07, 18)
    return top + 0.1
  }
  if (st.logs) roof(p, 'hip', x, top + 0.02, z, r * 1.8, r * 1.8, st.roof, r * 2)
  else spike(p, r + 0.1, r * 2.2, st.roof, x, top, z, 18)
  spike(p, 0.025, 0.2, GOLD, x, top + r * 2.1, z)
  return top + r * 2.2 + 0.2
}

/** Windows standing up from a roof. */
export function dormers(p: Parts, st: Style, xs: number[], y: number, z: number): void {
  for (const x of xs) {
    block(p, 0.24, 0.24, 0.22, st.logs ? PALE_LOG : st.trim, x, y + 0.12, z - 0.06)
    glass(p, x, y + 0.13, z + 0.056, 0.16, 0.18)
    p.push(part(hipRoof(0.3, 0.32, 0.12, 0.3).rotateY(Math.PI / 2), st.roof, { at: [x, y + 0.24, z - 0.05] }))
  }
}
export function chimney(p: Parts, x: number, z: number, top: number, color = '#9a5a44', w = 0.2): void {
  block(p, w, top, w, color, x, top / 2, z)
  block(p, w + 0.06, 0.05, w + 0.06, STONE, x, top, z)
}
/** A small lantern tower on a ridge. */
export function cupola(p: Parts, st: Style, x: number, y: number, z: number, r = 0.18): void {
  block(p, r * 1.9, 0.26, r * 1.9, st.logs ? PALE_LOG : st.trim, x, y + 0.08, z)
  for (let i = 0; i < 4; i++) glass(p, x + Math.sin((i * Math.PI) / 2) * (r * 0.95 + 0.006), y + 0.1, z + Math.cos((i * Math.PI) / 2) * (r * 0.95 + 0.006), r, 0.16, i)
  dome(p, r * 1.05, st.roof, x, y + 0.2, z, 1)
  spike(p, 0.02, 0.2, GOLD, x, y + 0.2 + r, z)
}
export function clock(p: Parts, x: number, y: number, z: number, r = 0.13): void {
  p.push(part(cylinder(r + 0.025, r + 0.025, 0.02, 20), GOLD, { at: [x, y, z], turn: [Math.PI / 2, 0, 0] }), part(cylinder(r, r, 0.03, 20), WHITE, { at: [x, y, z], turn: [Math.PI / 2, 0, 0] }))
  block(p, 0.014, r * 0.75, 0.01, STEEL, x, y + r * 0.3, z + 0.02)
  block(p, r * 0.55, 0.014, 0.01, STEEL, x + r * 0.22, y, z + 0.02)
}

// ---- Dressing ----

/** A board over a door with a gilded edge. */
export function sign(p: Parts, x: number, y: number, z: number, w: number, color: string): void {
  block(p, w, 0.16, 0.03, GOLD, x, y, z)
  block(p, w - 0.04, 0.12, 0.04, color, x, y, z + 0.002)
  block(p, w * 0.6, 0.025, 0.045, '#fff3cf', x, y, z + 0.004)
}
export function awning(p: Parts, x: number, y: number, z: number, w: number, color: string): void {
  const n = Math.max(3, Math.round(w / 0.16))
  for (let i = 0; i < n; i++) block(p, w / n, 0.025, 0.36, i % 2 ? WHITE : color, x - w / 2 + ((i + 0.5) * w) / n, y, z + 0.16, [0.36, 0, 0])
}
export function lamp(p: Parts, x: number, z: number, h = 0.62): void {
  drum(p, 0.016, h, STEEL, x, h / 2 + 0.05, z, 0.014, 6)
  block(p, 0.07, 0.09, 0.07, LAMP, x, h + 0.08, z)
  block(p, 0.1, 0.02, 0.1, STEEL, x, h + 0.135, z)
}
export function flag(p: Parts, x: number, z: number, h: number, color: string, y = 0.05): void {
  drum(p, 0.014, h, '#e9e4d6', x, y + h / 2, z, 0.012, 6)
  block(p, 0.3, 0.17, 0.012, color, x + 0.16, y + h - 0.1, z)
  spike(p, 0.02, 0.05, GOLD, x, y + h, z, 6)
}
export function statue(p: Parts, x: number, z: number, h = 0.5): void {
  block(p, 0.17, 0.2, 0.17, STONE, x, 0.15, z)
  drum(p, 0.05, h * 0.62, '#e9e2d2', x, 0.25 + h * 0.31, z, 0.035, 8)
  p.push(part(new THREE.IcosahedronGeometry(0.045, 1), '#e9e2d2', { at: [x, 0.28 + h * 0.66, z] }))
}
export function fountain(p: Parts, x: number, z: number, r = 0.42): void {
  pond(p, x, z, r, 0.16, '#e9e2d2')
  drum(p, r + 0.08, 0.13, '#e9e2d2', x, 0.09, z, r + 0.05, 22)
  drum(p, 0.05, 0.34, '#e9e2d2', x, 0.32, z, 0.035, 10)
  drum(p, 0.05, 0.06, '#e9e2d2', x, 0.48, z, r * 0.42, 16)
  spike(p, 0.03, 0.26, '#eefaff', x, 0.5, z, 8)
  for (let i = 0; i < 6; i++) block(p, 0.012, 0.3, 0.02, '#eefaff', x + Math.cos((i / 6) * 6.283) * r * 0.45, 0.33, z + Math.sin((i / 6) * 6.283) * r * 0.45)
}
export function fence(p: Parts, x: number, z: number, w: number, d: number, h = 0.3, color = WHITE, open = 0): void {
  const run = (along: boolean, length: number, at: number, gap: number) => {
    const n = Math.max(1, Math.round(length / 0.45))
    for (let i = 0; i <= n; i++) {
      const t = -length / 2 + (i / n) * length
      if (Math.abs(t) < gap / 2 - 0.01) continue
      block(p, 0.035, h, 0.035, color, along ? x + t : x + at, 0.05 + h / 2, along ? z + at : z + t)
    }
    for (const f of [0.45, 0.88]) {
      for (const s of gap ? [-1, 1] : [0]) {
        const long = gap ? (length - gap) / 2 : length
        const mid = gap ? s * (gap / 2 + long / 2) : 0
        block(p, along ? long : 0.02, 0.028, along ? 0.02 : long, color, along ? x + mid : x + at, 0.05 + h * f, along ? z + at : z + mid)
      }
    }
  }
  run(true, w, d / 2, open)
  run(true, w, -d / 2, 0)
  run(false, d, w / 2, 0)
  run(false, d, -w / 2, 0)
}
/** A light table with two chairs, matching the places where guests sit. */
export function seatsAt(p: Parts, spots: [number, number][], color: string, shade = true): void {
  for (const [x, z] of spots) {
    drum(p, 0.15, 0.02, '#8d6a48', x, 0.325, z, 0.15, 14)
    drum(p, 0.06, 0.27, STEEL, x, 0.19, z, 0.014, 6)
    for (const s of [-1, 1]) {
      block(p, 0.15, 0.02, 0.15, '#8d6a48', x + s * 0.27, 0.215, z)
      block(p, 0.015, 0.2, 0.15, '#8d6a48', x + s * 0.345, 0.31, z)
      for (const f of [-0.06, 0.06]) block(p, 0.12, 0.16, 0.014, STEEL, x + s * 0.27, 0.13, z + f)
    }
    if (shade) umbrella(p, x, z, color)
  }
}
export const loungers = (p: Parts, xs: number[], z: number, color: string): void => xs.forEach((x) => lounger(p, x, z, color))
export function bench(p: Parts, x: number, z: number, w = 0.5, y = 0): void {
  block(p, w, 0.025, 0.15, WOOD, x, y + 0.21, z)
  for (const s of [-1, 1]) block(p, 0.03, 0.17, 0.13, STEEL, x + s * (w / 2 - 0.05), y + 0.12, z)
}
export function barrels(p: Parts, x: number, z: number, count = 3): void {
  for (let i = 0; i < count; i++) {
    const [bx, by] = i < 2 ? [x + i * 0.22, 0.17] : [x + 0.11, 0.36]
    p.push(part(cylinder(0.1, 0.1, 0.26, 12), WOOD, { at: [bx, by, z], turn: [Math.PI / 2, 0, 0] }))
    p.push(part(cylinder(0.105, 0.105, 0.03, 12), STEEL, { at: [bx, by, z + 0.07], turn: [Math.PI / 2, 0, 0] }))
  }
}
export function crate(p: Parts, x: number, z: number, s = 0.2, y = 0.05): void {
  block(p, s, s * 0.8, s, '#a07a4c', x, y + s * 0.4, z, [0, x * 3, 0])
}
/** A small boat on a cradle, bow to the south. */
export function boat(p: Parts, x: number, z: number, length: number, color: string, mast = 0): void {
  const w = length * 0.34
  const shell = new THREE.CylinderGeometry(w / 2, w * 0.28, 0.2, 14, 1).scale(1, 1, (length * 1.05) / w)
  p.push(part(shell, color, { at: [x, 0.3, z] }))
  block(p, w * 0.5, 0.05, length * 0.6, '#d9ab6e', x, 0.4, z)
  for (const s of [-0.28, 0.28]) block(p, w * 0.9, 0.18, 0.05, WOOD, x, 0.14, z + s * length)
  if (mast) drum(p, 0.014, mast, '#e9e4d6', x, 0.4 + mast / 2, z + length * 0.08, 0.01, 6)
}
export function wheels(p: Parts, x: number, z: number, w: number, d: number, r = 0.08): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(part(cylinder(r, r, 0.06, 12), '#26292d', { turn: [0, 0, Math.PI / 2] }).translate(x + (sx * w) / 2, 0.05 + r, z + (sz * d) / 2))
}
/** A van, truck or engine facing south. */
export function vehicle(p: Parts, x: number, z: number, color: string, { w = 0.38, length = 0.85, h = 0.34, cab = 0.3 } = {}): void {
  block(p, w, h, length - cab, color, x, 0.14 + h / 2, z - cab / 2)
  block(p, w * 0.95, h * 0.8, cab, color, x, 0.14 + h * 0.4, z + (length - cab) / 2)
  block(p, w * 0.8, h * 0.32, 0.02, GLASS, x, 0.14 + h * 0.58, z + length / 2 + 0.005)
  wheels(p, x, z, w, length * 0.6)
}
/** An archery or rifle target standing at the far end. */
export function target(p: Parts, x: number, z: number, r = 0.2, y = 0.36): void {
  const face = (radius: number, color: string, off: number) => p.push(part(cylinder(radius, radius, 0.05, 16), color, { turn: [Math.PI / 2, 0, 0] }).translate(x, y, z + off))
  face(r, '#e6d3a0', 0)
  face(r * 0.8, WHITE, 0.012)
  face(r * 0.6, '#2f6fd0', 0.022)
  face(r * 0.4, '#d8463c', 0.032)
  face(r * 0.18, '#ffd23f', 0.042)
  for (const s of [-1, 1]) block(p, 0.03, y + 0.1, 0.03, WOOD, x + s * r * 0.75, (y + 0.1) / 2, z - 0.05, [0.12, 0, 0])
}
/** A canvas tent with a ridge that runs front to back. */
export function tent(p: Parts, x: number, z: number, w: number, d: number, h: number, color = '#e4d6b4'): void {
  block(p, w + 0.2, 0.05, d + 0.35, DECK, x, 0.08, z + 0.08)
  block(p, w * 0.86, h * 0.42, d * 0.94, color, x, 0.1 + h * 0.21, z)
  p.push(part(hipRoof(d + 0.24, w + 0.16, h * 0.62, d + 0.24).rotateY(Math.PI / 2), color, { at: [x, 0.08 + h * 0.4, z] }))
  block(p, w * 0.34, h * 0.4, 0.02, '#5a4632', x, 0.1 + h * 0.2, z + d * 0.47)
  for (const s of [-1, 1]) block(p, 0.03, h, 0.03, PALE_LOG, x, 0.08 + h / 2, z + s * (d / 2 + 0.1))
  block(p, 0.05, 0.07, 0.05, LAMP, x + w * 0.24, 0.1 + h * 0.36, z + d * 0.5)
}
/** Strings of bulbs between two points. */
export function bulbs(p: Parts, x1: number, z1: number, x2: number, z2: number, y: number, count = 7): void {
  for (let i = 0; i <= count; i++) {
    const t = i / count
    block(p, 0.028, 0.028, 0.028, LAMP, x1 + (x2 - x1) * t, y - Math.sin(t * Math.PI) * 0.12, z1 + (z2 - z1) * t)
  }
}
/** Curved seats in rising rows, facing +z when turn is 0. */
export function stand(p: Parts, x: number, z: number, w: number, rows: number, turn: number, color: string): void {
  for (let i = 0; i < rows; i++) {
    const h = 0.12 + i * 0.13
    const g = box(w, h, 0.2)
    const s = box(w - 0.06, 0.05, 0.09)
    const back = -i * 0.2
    for (const [geo, c, y, dz] of [[g, '#d6d0c2', h / 2, back], [s, color, h + 0.03, back - 0.02]] as const) p.push(part(geo, c, { at: [0, y, dz] }).rotateY((turn * Math.PI) / 2).translate(x, 0.05, z))
  }
}

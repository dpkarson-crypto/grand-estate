import { landform, treeAt } from './Landforms'
import type { Land } from './Landforms'
import { TERRAINS } from './Landforms'
import { GRID, Surface } from './types'

/** A small map kept as text, one letter for each dot, for the resort list and the land picker. */

export const Mark = { Deep: 0, Shallow: 1, Sand: 2, Grass: 3, Dirt: 4, Rock: 5, Snow: 6, Trees: 7, Lawn: 8, Built: 9 } as const
export const SHADES = 6
const FIRST = 48

export interface Spot {
  height: number
  surface: Surface
  tree: boolean
  built: boolean
}

export function sketch(size: number, snow: number, look: (x: number, z: number) => Spot): string {
  const step = GRID / size
  const spots = Array.from({ length: size * size }, (_, i) => look(Math.floor(((i % size) + 0.5) * step), Math.floor((Math.floor(i / size) + 0.5) * step)))
  let out = ''
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const { height: h, surface: s, tree, built } = spots[z * size + x]
      const west = spots[z * size + Math.max(0, x - 1)].height
      const north = spots[Math.max(0, z - 1) * size + x].height
      const mark = s === Surface.Pier || built || s === Surface.Path || s === Surface.CartPath ? Mark.Built
        : h < -1 ? Mark.Deep : h < 0 ? Mark.Shallow : tree ? Mark.Trees
        : s === Surface.Fairway || s === Surface.Green ? Mark.Lawn : s === Surface.Beach || s === Surface.Bunker ? Mark.Sand
        : h > snow ? Mark.Snow : h > snow - 2.4 ? Mark.Rock : s === Surface.Dirt ? Mark.Dirt : Mark.Grass
      // Lit from the north-west.
      const light = mark <= Mark.Shallow ? 0 : ((h - west + (h - north)) / step) * 0.9
      const shade = Math.max(0, Math.min(SHADES - 1, Math.round(2.5 + light * 3 + Math.min(1, h * 0.06))))
      out += String.fromCharCode(FIRST + mark * SHADES + shade)
    }
  }
  return out
}

export function readSketch(text: string): { mark: number; shade: number }[] {
  return Array.from(text, (c) => {
    const n = c.charCodeAt(0) - FIRST
    return { mark: Math.floor(n / SHADES), shade: n % SHADES }
  })
}

/** Land nobody has built on yet. */
export function sketchLand(land: Land, size: number): string {
  const form = landform(land)
  const { wild, snow } = TERRAINS[land.kind]
  let s = land.seed
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647
  return sketch(size, snow, (x, z) => {
    const height = form.height(x, z)
    const lush = form.lush(x, z)
    return { height, built: false, surface: height < 0.3 ? Surface.Beach : lush > 0.5 ? Surface.Grass : wild, tree: treeAt(land.kind, x, z, height, lush, Math.floor(land.seed * 0.7), random) !== null }
  })
}

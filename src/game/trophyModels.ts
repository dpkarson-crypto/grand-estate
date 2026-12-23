import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { blob, rod, slab, tube } from './organic'
import type { TrophyShape } from './Trophies'
import { MODELS } from './WildlifeRenderer'

/** Trophies in metres. Each stands on y = 0 with its back near z = -0.1, and faces +z. */
export interface TrophyParts {
  metal: THREE.BufferGeometry | null
  other: THREE.BufferGeometry | null
}

const WALNUT = '#4b2c1a'

const lathe = (points: [number, number][]) => {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48)
  g.deleteAttribute('uv')
  const n = g.toNonIndexed()
  n.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n.getAttribute('position').count * 3).fill(1), 3))
  return n
}

const plinth = (r: number, h = 0.09) => [rod(r, r * 1.06, h, [0, h / 2, 0], '#17120f', [0, 0, 0], 40), slab([r * 0.95, h * 0.45, 0.004], [0, h / 2, r * 1.03], '#d9b45a', 0.002)]

const handle = (s: number, x: number, y: number, h: number, out: number) =>
  tube([[s * x, y, 0], [s * (x + out), y + h * 0.15, 0], [s * (x + out * 1.15), y + h * 0.6, 0], [s * x * 1.05, y + h, 0]], [[0.009, 0.009], [0.008, 0.008], [0.008, 0.008], [0.009, 0.009]], '#ffffff', 10, 6)

/** A shield-shaped board, flat against the wall. */
function shieldBoard(w: number, h: number, color: string): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, h * 0.92)
  s.quadraticCurveTo(-w * 0.2, h * 0.9, 0, h)
  s.quadraticCurveTo(w * 0.2, h * 0.9, w / 2, h * 0.92)
  s.bezierCurveTo(w * 0.56, h * 0.45, w * 0.36, h * 0.14, 0, 0)
  s.bezierCurveTo(-w * 0.36, h * 0.14, -w * 0.56, h * 0.45, -w / 2, h * 0.92)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.012, bevelSegments: 4, curveSegments: 20 }).translate(0, 0.014, -0.1)
  g.deleteAttribute('uv')
  const flat = g.index ? g.toNonIndexed() : g
  const c = new THREE.Color(color)
  const n = flat.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3)
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return flat
}

const animal = (name: keyof typeof MODELS, scale: number, turn: number, x: number, y: number, z: number) => {
  const g = MODELS[name]().scale(scale, scale, scale).rotateY(turn).translate(x, y, z)
  return g.index ? g.toNonIndexed() : g
}

const SHAPES: Record<TrophyShape, () => { metal: THREE.BufferGeometry[]; other: THREE.BufferGeometry[] }> = {
  cup: () => ({
    metal: [lathe([[0, 0.09], [0.085, 0.09], [0.088, 0.1], [0.05, 0.12], [0.018, 0.15], [0.026, 0.175], [0.017, 0.2], [0.03, 0.225], [0.08, 0.26], [0.115, 0.32], [0.13, 0.4], [0.136, 0.47], [0.143, 0.478], [0.136, 0.482], [0.126, 0.47], [0.115, 0.36], [0.06, 0.27], [0, 0.255]]), handle(1, 0.118, 0.32, 0.12, 0.07), handle(-1, 0.118, 0.32, 0.12, 0.07)],
    other: plinth(0.1),
  }),
  jug: () => ({
    metal: [lathe([[0, 0.09], [0.075, 0.09], [0.078, 0.102], [0.045, 0.118], [0.035, 0.135], [0.07, 0.17], [0.092, 0.23], [0.088, 0.3], [0.055, 0.37], [0.042, 0.42], [0.044, 0.47], [0.052, 0.49], [0.048, 0.492], [0.038, 0.47], [0.036, 0.42], [0, 0.4]]), handle(1, 0.055, 0.26, 0.2, 0.075), tube([[-0.036, 0.462, 0], [-0.07, 0.49, 0], [-0.088, 0.502, 0]], [[0.02, 0.024], [0.014, 0.013], [0.006, 0.005]], '#ffffff', 12), blob([0.012, 0.018, 0.012], [0, 0.512, 0], '#ffffff'), rod(0.042, 0.045, 0.012, [0, 0.494, 0], '#ffffff', [0, 0, 0], 32)],
    other: plinth(0.092),
  }),
  plate: () => {
    const dish = lathe([[0, 0.004], [0.1, 0.004], [0.118, 0.014], [0.17, 0.022], [0.176, 0.028], [0.17, 0.03], [0.116, 0.022], [0.1, 0.012], [0, 0.012]])
    const rim = new THREE.TorusGeometry(0.143, 0.004, 8, 60).rotateX(Math.PI / 2).translate(0, 0.027, 0)
    rim.deleteAttribute('uv')
    const ring = rim.toNonIndexed()
    ring.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ring.getAttribute('position').count * 3).fill(1), 3))
    return { metal: [dish, ring].map((g) => g.rotateX(Math.PI / 2 - 0.2).translate(0, 0.27, -0.02)), other: [...plinth(0.1, 0.06), ...[-0.05, 0.05].map((x) => tube([[x, 0.05, 0.04], [x, 0.085, 0.035], [x, 0.1, 0.01], [x, 0.2, -0.05]], [[0.006, 0.006], [0.006, 0.006], [0.006, 0.006], [0.005, 0.005]], WALNUT, 8))] }
  },
  wave: () => ({
    metal: [0, 1, 2].map((i) => tube([[-0.14 + i * 0.03, 0.1, 0.03 - i * 0.03], [-0.07 + i * 0.03, 0.17 + i * 0.03, 0.02 - i * 0.03], [0, 0.32 + i * 0.05, 0.01 - i * 0.03], [0.09 - i * 0.01, 0.41 + i * 0.04, -i * 0.02], [0.155 - i * 0.015, 0.36 + i * 0.05, 0], [0.13 - i * 0.015, 0.31 + i * 0.05, 0]], [[0.03, 0.012], [0.034, 0.03], [0.03, 0.034], [0.024, 0.024], [0.014, 0.014], [0.004, 0.004]], '#ffffff', 14, 8)),
    other: plinth(0.125),
  }),
  shield: () => ({
    metal: [shieldBoard(0.26, 0.32, '#ffffff').translate(0, 0.055, 0.022), blob([0.055, 0.055, 0.016], [0, 0.26, -0.04], '#ffffff'), rod(0.075, 0.075, 0.01, [0, 0.26, -0.05], '#ffffff', [Math.PI / 2, 0, 0], 40)],
    other: [shieldBoard(0.36, 0.44, WALNUT), animal('antlers', 1.15, -Math.PI / 2, 0, 0.18, -0.19)],
  }),
  buck: () => ({ metal: [slab([0.1, 0.03, 0.006], [0, 0.07, -0.062], '#ffffff', 0.002)], other: [shieldBoard(0.32, 0.42, WALNUT), animal('deerHead', 1.15, -Math.PI / 2, 0, 0.2, -0.05), animal('antlers', 1.15, -Math.PI / 2, 0, 0.19, -0.065)] }),
  turkey: () => ({ metal: [slab([0.1, 0.03, 0.006], [0, 0.07, -0.062], '#ffffff', 0.002)], other: [shieldBoard(0.34, 0.36, WALNUT), animal('turkey', 0.95, -Math.PI / 2 + 0.35, 0, 0.13, 0.02)] }),
  bird: () => ({
    metal: [slab([0.1, 0.03, 0.006], [0, 0.07, -0.062], '#ffffff', 0.002)],
    other: [shieldBoard(0.34, 0.36, WALNUT), animal('duck', 1.15, -0.5, 0, 0.19, -0.01), ...[1, -1].map((s) => {
      const wing = MODELS.wing()
      wing.scale(1.1, 1.1, s * 1.1).rotateX(-s * 0.55).rotateY(-0.5).translate(0, 0.27, -0.01)
      if (s < 0) for (const name of ['position', 'normal', 'color']) flip(wing.getAttribute(name) as THREE.BufferAttribute)
      return wing
    })],
  }),
}

/** Reverse each triangle, after mirroring a shape. */
function flip(a: THREE.BufferAttribute): void {
  const v = a.array
  for (let i = 0; i < v.length; i += 9) for (let k = 0; k < 3; k++) [v[i + k], v[i + 6 + k]] = [v[i + 6 + k], v[i + k]]
}

const made = new Map<TrophyShape, TrophyParts>()

export function trophyParts(shape: TrophyShape): TrophyParts {
  const known = made.get(shape)
  if (known) return known
  const { metal, other } = SHAPES[shape]()
  const parts = { metal: metal.length ? mergeGeometries(metal) : null, other: other.length ? mergeGeometries(other) : null }
  made.set(shape, parts)
  return parts
}

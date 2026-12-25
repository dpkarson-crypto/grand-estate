import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { air, weathered } from './air'
import { PHOTO_PARS, clock, layer, leafTexture, photoMeans, photos } from './photos'

/**
 * Trees and grass built from cards of leaves. `aBark` marks solid wood, and `aSway` how far a point moves in the wind.
 * Leaf atlas: pine spray, broad leaves, palm frond and grass tuft, a quarter each.
 */
type Quarter = 'pine' | 'leaves' | 'palm' | 'tuft'
const CORNER: Record<Quarter, [number, number]> = { pine: [0, 0], leaves: [0.5, 0], palm: [0, 0.5], tuft: [0.5, 0.5] }
/** A solid spot in the atlas, so wood still casts a shadow. */
const SOLID: [number, number] = [0.75, 0.985]

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** A strip of leaf bent along its length. `side` is the direction across it. */
function card(quarter: Quarter, points: THREE.Vector3[], side: THREE.Vector3, width: number, tint: THREE.Color, center: THREE.Vector3, sway: number, across = false): THREE.BufferGeometry {
  const n = points.length
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const swing: number[] = []
  const [cu, cv] = CORNER[quarter]
  points.forEach((p, i) => {
    const t = i / (n - 1)
    for (const s of [-1, 1]) {
      const at = p.clone().addScaledVector(side, (s * width) / 2)
      position.push(at.x, at.y, at.z)
      // Light the crown as one soft shape, not as hundreds of flat cards.
      const out = at.clone().sub(center).normalize()
      normal.push(out.x, out.y * 0.8 + 0.35, out.z)
      const [a, b] = across ? [(s + 1) / 2, 1 - t] : [t, (s + 1) / 2]
      uv.push(cu + 0.004 + a * 0.492, cv + 0.004 + b * 0.492)
      color.push(tint.r, tint.g, tint.b)
      swing.push(sway * t)
    }
  })
  const index: number[] = []
  for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setAttribute('aBark', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3), 1))
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(swing, 1))
  g.setIndex(index)
  return g
}

function trunk(points: THREE.Vector3[], radii: number[], color: string, sides = 7): THREE.BufferGeometry {
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  points.forEach((p, i) => {
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2
      position.push(p.x + Math.cos(a) * radii[i], p.y, p.z + Math.sin(a) * radii[i])
      normal.push(Math.cos(a), 0.1, Math.sin(a))
      if (i < points.length - 1) {
        const [q, r] = [i * sides + k, i * sides + ((k + 1) % sides)]
        index.push(q, q + sides, r, r, q + sides, r + sides)
      }
    }
  })
  const count = position.length / 3
  const c = new THREE.Color(color)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => SOLID).flat(), 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [c.r, c.g, c.b]).flat(), 3))
  g.setAttribute('aBark', new THREE.Float32BufferAttribute(new Float32Array(count).fill(1), 1))
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(new Float32Array(count), 1))
  g.setIndex(index)
  return g
}

/** Steady pseudo-random numbers, so a tree looks the same every time. */
function dice(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** Each tree comes in full, and in a light version for the distance. */
/** `tiny` is for the widest views, where a tree is a few pixels tall: fewer, broader boughs and no trunk. */
export function pineGeometry(light = false, tiny = false): THREE.BufferGeometry {
  const roll = dice(11)
  const parts = [trunk([v(0, -0.1, 0), v(0.01, 0.5, 0), v(0, 1.2, 0.01), v(0, 1.95, 0)], [0.075, 0.055, 0.034, 0.006], '#5e4734')]
  if (tiny) parts.pop()
  const whorls = tiny ? 5 : light ? 8 : 19
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1)
    const y = 0.32 + t * 1.55
    const reach = 0.6 * (1 - t) ** 0.8 + 0.1
    const count = tiny ? 4 : light ? 5 : Math.round(8 - t * 3.5)
    for (let k = 0; k < count; k++) {
      const a = ((k + roll() * 0.6) / count) * Math.PI * 2 + i * 1.1
      const r = reach * (0.78 + roll() * 0.4)
      const dir = v(Math.cos(a), 0, Math.sin(a))
      const lift = 0.1 + t * 0.35
      const points = (light ? [0, 1] : [0, 0.5, 1]).map((s) => dir.clone().multiplyScalar(r * s).setY(y + r * (lift * s - (0.55 - t * 0.35) * s * s)))
      const side = v(-dir.z, (roll() - 0.5) * 0.7, dir.x).normalize()
      const shade = (0.62 + t * 0.4) * (0.88 + roll() * 0.24)
      parts.push(card('pine', points, side, r * (tiny ? 1.9 : light ? 1.35 : 0.95) + 0.06, new THREE.Color(shade * 1.3, shade * 1.12, shade * 0.85), v(0, y - 0.25, 0), 0.35))
    }
  }
  return mergeGeometries(parts)
}

export function palmGeometry(light = false): THREE.BufferGeometry {
  const roll = dice(29)
  const spine = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => v(0.24 * t * t, -0.08 + 1.55 * t, 0.03 * Math.sin(t * 3)))
  const top = spine.at(-1)!
  const parts = [trunk(spine, [0.085, 0.056, 0.05, 0.047, 0.045, 0.05], '#8a7a66', 8)]
  const fronds = light ? 9 : 19
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.39996 + roll() * 0.3
    const age = i / (fronds - 1)
    const r = 0.66 + roll() * 0.16
    const dir = v(Math.cos(a), 0, Math.sin(a))
    // Young fronds stand up in the middle, and old ones hang.
    const rise = 0.95 - age * 0.95
    const points = (light ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((s) => top.clone().addScaledVector(dir, r * s * (0.75 + age * 0.25 - s * 0.1)).add(v(0, r * (rise * s - (0.75 + age * 0.3) * s * s), 0)))
    const side = v(-dir.z, (roll() - 0.5) * 0.3, dir.x).normalize()
    const shade = 1.08 - age * 0.34 + (roll() - 0.5) * 0.12
    parts.push(card('palm', points, side, light ? 0.5 : 0.34, new THREE.Color(shade, shade, shade * 0.9), top.clone().add(v(0, -0.35, 0)), 1))
  }
  return mergeGeometries(parts)
}

/** A broad oak with a rounded crown. */
export function oakGeometry(light = false): THREE.BufferGeometry {
  const roll = dice(83)
  const parts = [trunk([v(0, -0.1, 0), v(0.02, 0.3, 0.01), v(0, 0.75, 0), v(0.02, 1.15, 0)], [0.12, 0.08, 0.06, 0.02], '#5a4a3a')]
  const middle = v(0, 0.95, 0)
  if (!light) for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + roll()
    parts.push(trunk([v(0, 0.45 + i * 0.05, 0), v(Math.cos(a) * 0.2, 0.75, Math.sin(a) * 0.2), v(Math.cos(a) * 0.42, 1.0, Math.sin(a) * 0.42)], [0.045, 0.03, 0.01], '#5a4a3a', 5))
  }
  const sprays = light ? 20 : 84
  for (let i = 0; i < sprays; i++) {
    const up = 1 - (1.65 * (i + 0.5)) / sprays
    const a = i * 2.39996
    const flat = Math.sqrt(Math.max(0, 1 - up * up))
    // Uneven boughs keep the outline from looking like a ball.
    const lump = 0.84 + 0.2 * Math.sin(a * 2 + up * 5) + roll() * 0.12
    const dir = v(Math.cos(a) * flat, up * 0.78, Math.sin(a) * flat)
    const root = middle.clone().addScaledVector(dir, 0.3 * lump)
    const tip = middle.clone().addScaledVector(dir, 0.68 * lump).add(v(0, -0.05, 0))
    const shade = (0.6 + (up + 1) * 0.2) * (0.86 + roll() * 0.28)
    parts.push(card('leaves', [root, tip], v(-dir.z, (roll() - 0.5) * 1.1, dir.x + 0.01).normalize(), light ? 0.62 : 0.4, new THREE.Color(shade * 0.92, shade, shade * 0.7), middle, 0.35))
  }
  return mergeGeometries(parts)
}

/** A saguaro with a few raised arms. */
export function cactusGeometry(light = false): THREE.BufferGeometry {
  const sides = light ? 6 : 10
  const stem = (points: THREE.Vector3[], r: number) => trunk(points, points.map((_, i) => (i === points.length - 1 ? 0.012 : i === points.length - 2 ? r * 0.8 : r)), '#7d9a5c', sides)
  const parts = [stem([v(0, -0.1, 0), v(0, 0.5, 0), v(0.01, 1.0, 0), v(0.01, 1.2, 0), v(0.01, 1.27, 0)], 0.085)]
  for (const [a, from, reach, top] of [[0.4, 0.5, 0.24, 0.95], [3.3, 0.38, 0.22, 0.78], [2.0, 0.68, 0.18, 0.98]]) {
    const [c, s] = [Math.cos(a), Math.sin(a)]
    parts.push(stem([v(c * 0.05, from, s * 0.05), v(c * reach * 0.8, from + 0.03, s * reach * 0.8), v(c * reach, from + 0.12, s * reach), v(c * reach, top - 0.06, s * reach), v(c * reach, top, s * reach)], 0.05))
  }
  return mergeGeometries(parts)
}

/** Two crossed cards of long grass. */
export function tuftGeometry(): THREE.BufferGeometry {
  const parts = [0, 1.05, 2.1].map((a) => card('tuft', [v(0, -0.02, 0), v(0, 1, 0)], v(Math.cos(a), 0, Math.sin(a)), 1.15, new THREE.Color(1, 1, 1), v(0, -3, 0), 1, true))
  return mergeGeometries(parts)
}

/** A low, loose bush of broad leaves. */
export function bushGeometry(): THREE.BufferGeometry {
  const roll = dice(53)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996
    const out = 0.25 + 0.75 * Math.sqrt(i / 16)
    const dir = v(Math.cos(a), 0, Math.sin(a))
    const rise = 1.15 - out * 0.75
    const points = [0, 0.5, 1].map((s) => dir.clone().multiplyScalar(0.42 * out * s).setY(0.02 + rise * 0.42 * (1.5 * s - 0.6 * s * s)))
    const shade = 0.72 + roll() * 0.4
    parts.push(card('leaves', points, v(-dir.z, (roll() - 0.5) * 0.9, dir.x).normalize(), 0.36, new THREE.Color(shade, shade, shade * 0.9), v(0, -0.1, 0), 0.5))
  }
  return mergeGeometries(parts)
}

const SWAY = /* glsl */ `
vec3 swayed(vec3 p, vec3 root) {
  float gust = sin(uTime * 1.3 + root.x * 0.35 + root.z * 0.5) * 0.6 + sin(uTime * 2.9 + root.x * 1.7 + p.y * 3.0) * 0.4;
  return p + vec3(gust, -abs(gust) * 0.3, gust * 0.6) * aSway * (0.02 + uGust * 0.045);
}`

function bend(shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string }): void {
  shader.uniforms.uTime = clock
  shader.uniforms.uGust = air.uGust
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float aBark;\nattribute float aSway;\nuniform float uTime;\nuniform float uGust;\nvarying float vBark;\nvarying vec3 vWood;${SWAY}`)
    .replace('#include <begin_vertex>', 'vec3 transformed = swayed(position, instanceMatrix[3].xyz);\nvBark = aBark;\nvWood = position;')
}

export function foliageMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    bend(shader)
    Object.assign(shader.uniforms, { uPhotos: photos, uMeans: photoMeans })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vBark;\nvarying vec3 vWood;\n${PHOTO_PARS}`)
      .replace('#include <map_fragment>', `vec4 leaf = texture2D(map, vMapUv);
if (vBark > 0.5) diffuseColor.rgb *= photo(${layer('wood')}, vec2(vWood.y * 1.5, atan(vWood.z, vWood.x) * 0.6));
else diffuseColor *= leaf;`)
      // The far side of a leaf is lit like the near side.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    weathered(shader, 0.4)
  }
  return material
}

export function foliageShadow(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide })
  material.onBeforeCompile = bend
  return material
}

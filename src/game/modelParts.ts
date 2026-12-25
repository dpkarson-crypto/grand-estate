import * as THREE from 'three'
import { weathered } from './air'
import { PHOTO_PARS, clock, layer, photoMeans, photos } from './photos'

/** Building blocks for low-poly models. Each part is a geometry with one baked vertex colour. */


type Transform = { at?: [number, number, number]; turn?: [number, number, number] }

/** What a part is made of, when its colour does not say. */
export const Kind = { Plain: 0, Roof: 1, Hedge: 2, Pool: 3 } as const

export function part(source: THREE.BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0] }: Transform = {}): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source
  g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at)
  const c = new THREE.Color(color)
  const count = g.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.3), 2))
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(count).fill(source.userData.kind ?? Kind.Plain), 1))
  return g
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
export const cylinder = (top: number, bottom: number, h: number, sides: number) => new THREE.CylinderGeometry(top, bottom, h, Math.max(12, sides))
export const cone = (r: number, h: number, sides: number) => new THREE.ConeGeometry(r, h, Math.max(12, sides))

/** Four-sided roof on a w x d base. The ridge runs along x. */
export const hipRoof = (w: number, d: number, h: number, ridge: number) => {
  const x = w / 2
  const z = d / 2
  const r = ridge / 2
  const a = [-x, 0, z]
  const b = [x, 0, z]
  const c = [x, 0, -z]
  const e = [-x, 0, -z]
  const p = [-r, h, 0]
  const q = [r, h, 0]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, q, a, q, p, b, c, q, c, e, p, c, p, q, e, a, p].flat(), 3))
  g.computeVertexNormals()
  g.userData.kind = Kind.Roof
  return g
}

/** Windows. The model shader lights this exact colour after dark. */
export const GLASS = '#7cc3d8'
/** Bulbs and lanterns. These glow after dark too. */
export const LAMP = '#ffeaa6'
export const CREAM = '#fbf1dc'
export const WHITE = '#ffffff'
export const WOOD = '#a9743f'
export const STEEL = '#3a3f45'

export type Parts = THREE.BufferGeometry[]

export const base = (w: number, d: number, color = '#cbbfa8') => part(box(w - 0.1, 0.5, d - 0.1), color, { at: [0, -0.19, 0] })
export const ball = (r: number) => new THREE.IcosahedronGeometry(r, 0)
/** A clipped evergreen ball. */
/** Clipped greenery. Small plants that come by the hundred need far less detail. */
export const shrub = (r: number, detail = 4) => {
  const g = new THREE.IcosahedronGeometry(r, detail)
  const p = g.getAttribute('position')
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 40 / 1
    const bump = Math.sin(v.x * k + 1) * Math.sin(v.y * k * 1.1) * Math.sin(v.z * k * 0.9 + 2)
    v.multiplyScalar(1 + bump * 0.09)
    p.setXYZ(i, v.x, v.y * 0.95, v.z)
  }
  g.userData.kind = Kind.Hedge
  return g
}
/** The surface of a pool. */
export const pool = <T extends THREE.BufferGeometry>(g: T): T => {
  g.userData.kind = Kind.Pool
  return g
}
export const post = (x: number, z: number, h: number, color = WHITE) => part(box(0.07, h, 0.07), color, { at: [x, h / 2, z] })

/** Rows of windows on the front and back walls of a block. */
export function windows(parts: Parts, xs: number[], ys: number[], front: number, back: number, w = 0.3, h = 0.32): void {
  for (const x of xs) for (const y of ys) for (const z of [front, back]) parts.push(part(box(w, h, 0.05), GLASS, { at: [x, y, z] }))
}

/** Tall enough for people to sit and stand under. */
export function umbrella(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(cylinder(0.014, 0.014, 0.92, 8), '#8a6a45', { at: [x, 0.46, z] }), part(cone(0.42, 0.17, 12), color, { at: [x, 0.93, z] }), part(cylinder(0.42, 0.42, 0.045, 12), color, { at: [x, 0.83, z] }), part(cylinder(0.012, 0.02, 0.05, 8), '#8a6a45', { at: [x, 1.03, z] }))
}

/** A dining table with a chair on either side. */
export function table(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(cylinder(0.16, 0.16, 0.018, 24), '#8d6a48', { at: [x, 0.325, z] }), part(cylinder(0.014, 0.014, 0.26, 8), STEEL, { at: [x, 0.19, z] }), part(cylinder(0.08, 0.09, 0.015, 16), STEEL, { at: [x, 0.07, z] }))
  for (const s of [-1, 1]) {
    const c = x + s * 0.27
    parts.push(part(box(0.15, 0.018, 0.15), '#8d6a48', { at: [c, 0.215, z] }))
    for (const y of [0.3, 0.345, 0.39]) parts.push(part(box(0.012, 0.024, 0.15), '#8d6a48', { at: [c + s * 0.078, y, z] }))
    for (const [dx, dz] of [[-0.065, -0.065], [-0.065, 0.065], [0.065, -0.065], [0.065, 0.065]]) {
      const back = dx * s > 0
      parts.push(part(box(0.014, back ? 0.36 : 0.16, 0.014), STEEL, { at: [c + dx, back ? 0.23 : 0.135, z + dz] }))
    }
    // Plates and glasses.
    parts.push(part(cylinder(0.034, 0.028, 0.008, 16), WHITE, { at: [x + s * 0.085, 0.338, z] }), part(cylinder(0.012, 0.009, 0.036, 8), '#cfe3e6', { at: [x + s * 0.07, 0.352, z + 0.065] }))
  }
  umbrella(parts, x, z, color)
}

export function lounger(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(box(0.2, 0.012, 0.6), '#a98a63', { at: [x, 0.135, z + 0.1] }), part(box(0.19, 0.03, 0.44), color, { at: [x, 0.156, z + 0.17] }), part(box(0.19, 0.03, 0.3), color, { at: [x, 0.235, z - 0.15], turn: [0.62, 0, 0] }), part(box(0.15, 0.03, 0.07), WHITE, { at: [x, 0.33, z - 0.235], turn: [0.62, 0, 0] }))
  for (const [dx, dz] of [[-0.085, -0.17], [0.085, -0.17], [-0.085, 0.37], [0.085, 0.37]]) parts.push(part(box(0.016, 0.1, 0.016), '#a98a63', { at: [x + dx, 0.085, z + dz] }))
}


/** 0 by day and 1 at night. Shared by every material that glows. */
export const night = { value: 0 }

/**
 * Material for baked models. The baked colour says what a surface is made of, and photos supply the detail:
 * shingles on sloping roofs, boards on pale walls, grain on wood, and stone or plaster elsewhere.
 * Windows reflect the sky by day. Windows and lamps light up as night falls.
 */
export function modelMaterial(building = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0 })
  const rgb = (hex: string) => new THREE.Color(hex).toArray().map((n) => n.toFixed(4)).join(', ')
  material.customProgramCacheKey = () => `model${building}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNight: night, uPhotos: photos, uMeans: photoMeans, uTime: clock })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; attribute float aKind; varying float vKind; varying vec2 vPane; attribute float aCut; varying float vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position; vKind = aKind; vPane = uv; vCut = aCut;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uNight;\nvarying vec3 vLocal; varying float vKind; varying vec2 vPane; varying float vCut; uniform float uTime;\nfloat pane; float pond; float bulb;\n${PHOTO_PARS}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// A building site has only risen this far. Zero means finished.
if (vCut > 0.0 && vLocal.y > vCut + sin(vLocal.x * 7.0) * sin(vLocal.z * 6.0) * 0.05) discard;
pane = 1.0 - smoothstep(0.01, 0.03, distance(vColor.rgb, vec3(${rgb(GLASS)})));
bulb = 1.0 - smoothstep(0.01, 0.03, distance(vColor.rgb, vec3(${rgb(LAMP)})));
{
  vec3 n = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal))));
  vec3 c = vColor.rgb;
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  float vivid = (max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) / max(0.02, max(c.r, max(c.g, c.b)));
  // Paint in daylight is duller than paint on a screen.
  c = mix(vec3(lum), c, 0.8) * 0.88;
  vec2 wall = n.x > n.z ? vLocal.zy : vLocal.xy;
  bool wood = vColor.r > vColor.g * 1.25 && vColor.r < vColor.g * 3.4 && vColor.g > vColor.b * 1.2 && lum < 0.42 && vivid > 0.45;
  bool green = vColor.g > vColor.r * 1.25 && vColor.g > vColor.b * 1.25;
  vec3 detail = vec3(1.0);
  int kind = int(vKind + 0.5);
  pond = kind == 3 ? 1.0 : 0.0;
  if (kind == 3) {
    // Light rippling over pale tiles.
    vec2 q = vLocal.xz * 5.0;
    float a = sin(q.x + sin(q.y * 1.3 + uTime * 0.9) * 1.4 + uTime * 0.6), b = sin(q.y * 1.1 + sin(q.x * 1.2 - uTime * 0.7) * 1.4 - uTime * 0.5);
    float net = pow(1.0 - abs(a * b), 6.0);
    vec2 tile = abs(fract(vLocal.xz * 7.0) - 0.5);
    c = mix(vec3(0.05, 0.36, 0.42), vec3(0.16, 0.58, 0.60), net * 0.5) * mix(1.0, 0.93, step(0.46, max(tile.x, tile.y)) * (1.0 - smoothstep(0.02, 0.05, fwidth(vLocal.x))));
  } else if (kind == 2) {
    c = vec3(0.095, 0.145, 0.045);
    detail = photo(${layer('hedge')}, wall * 2.4) * mix(0.6, 1.15, smoothstep(0.0, 0.35, vLocal.y));
  } else if (kind == 1) {
    detail = photo(${layer('shingle')}, vec2(n.x > n.z ? vLocal.z : vLocal.x, vLocal.y / max(0.3, sqrt(1.0 - n.y * n.y))) * 0.8);
  } else if (green) {
    detail = mix(vec3(1.0), photo(${layer('grass')}, (n.y > 0.6 ? vLocal.xz : wall) * 1.4), 0.8);
  } else if (wood) {
    detail = photo(${layer('wood')}, (n.y > 0.6 ? vLocal.xz : wall) * vec2(0.9, 1.6));
  } else if (n.y > 0.97) {
    detail = vivid > 0.45 ? mix(vec3(1.0), photo(${layer('asphalt')}, vLocal.xz * 0.9), 0.35) : ${building} && vLocal.y < 0.3 ? mix(vec3(1.0), photo(${layer('paving')}, vLocal.xz * 0.55), 0.55) : mix(vec3(1.0), photo(${layer('stone')}, vLocal.xz * 0.5), 0.5);
  } else {
    detail = photo(${layer('plaster')}, wall * 0.7);
    if (${building} && lum > 0.45 && lum < 0.96 && n.y < 0.2) {
      // Lapped boards. They melt into plain wall before they are too small to see.
      float board = fract(vLocal.y / 0.062);
      float seen = 1.0 - smoothstep(0.25, 0.7, fwidth(vLocal.y / 0.062));
      detail *= mix(1.0, 0.95 + 0.07 * board - 0.36 * smoothstep(0.16, 0.0, board), seen);
    }
  }
  c *= clamp(detail, 0.3, 1.8);
  // Dirt and shade gather where a wall meets the ground.
  if (${building} && n.y < 0.5) c *= mix(0.68, 1.0, smoothstep(0.02, 0.3, vLocal.y));
  // Painted frame and glazing bars.
  vec2 rim = min(vPane, 1.0 - vPane);
  float bar = max(step(min(rim.x, rim.y), 0.075), step(abs(vPane.x - 0.5), 0.022));
  float glazed = pane * (1.0 - bar);
  c = mix(c, vec3(0.78, 0.77, 0.73), pane * bar);
  pane = glazed;
  diffuseColor.rgb = mix(c, vec3(0.03, 0.045, 0.05), pane);
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.08, max(pane, pond));')
      .replace(
        '#include <emissivemap_fragment>',
        `{
  // Sky in the glass, brighter at a glancing angle.
  vec3 toEye = normalize(vViewPosition);
  float glance = pow(1.0 - abs(dot(normal, toEye)), 3.0);
  totalEmissiveRadiance += pond * (1.0 - uNight) * vec3(0.32, 0.45, 0.56) * glance * 0.7 + pond * uNight * vec3(0.05, 0.32, 0.38);
  float sky = 0.5 + 0.5 * sin(vLocal.x * 5.0 + vLocal.y * 9.0 + vLocal.z * 5.0);
  totalEmissiveRadiance += pane * (1.0 - uNight) * vec3(0.32, 0.45, 0.56) * (0.22 + 0.25 * sky + glance * 0.8);
}
totalEmissiveRadiance += uNight * (pane * vec3(1.0, 0.62, 0.22) * 1.6 + bulb * vec3(2.0, 1.5, 0.8));`,
      )
    weathered(shader, 0.6)
  }
  return material
}

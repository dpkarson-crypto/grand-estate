import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BoatKind } from './MarinaManager'
import type { ObjectType } from './types'

/** Low-poly model builders. Each static model is one geometry with baked vertex colours. */

export const modelMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })

type Transform = { at?: [number, number, number]; turn?: [number, number, number] }

function part(source: THREE.BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0] }: Transform = {}): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source
  g.deleteAttribute('uv')
  g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at)
  const c = new THREE.Color(color)
  const count = g.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cylinder = (top: number, bottom: number, h: number, sides: number) => new THREE.CylinderGeometry(top, bottom, h, sides)
const cone = (r: number, h: number, sides: number) => new THREE.ConeGeometry(r, h, sides)

/** Four-sided roof on a w x d base. The ridge runs along x. */
const hipRoof = (w: number, d: number, h: number, ridge: number) => {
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
  return g
}

function pineGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    part(cylinder(0.06, 0.09, 0.4, 6), '#7a4f2c', { at: [0, 0.2, 0] }),
    part(cone(0.42, 0.75, 8), '#2c7a3f', { at: [0, 0.7, 0] }),
    part(cone(0.33, 0.62, 8), '#358c49', { at: [0, 1.08, 0], turn: [0, 0.4, 0] }),
    part(cone(0.22, 0.52, 8), '#43a157', { at: [0, 1.45, 0] }),
  ])
}

function palmGeometry(): THREE.BufferGeometry {
  const parts = [
    part(cylinder(0.055, 0.08, 0.55, 6), '#b08a5a', { at: [0, 0.27, 0] }),
    part(cylinder(0.05, 0.055, 0.5, 6), '#b8935f', { at: [0.05, 0.77, 0], turn: [0, 0, -0.18] }),
    part(cylinder(0.045, 0.05, 0.45, 6), '#c09c68', { at: [0.15, 1.2, 0], turn: [0, 0, -0.28] }),
    part(new THREE.SphereGeometry(0.05, 6, 4), '#6b4423', { at: [0.17, 1.36, 0.07] }),
    part(new THREE.SphereGeometry(0.05, 6, 4), '#6b4423', { at: [0.25, 1.36, -0.05] }),
  ]
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    const leaf = new THREE.BufferGeometry()
    const drop = i % 2 ? -0.3 : -0.16
    // A folded frond: a raised spine with two drooping sides, drawn from both faces.
    const tri = [
      [0, 0, 0, 0.32, 0.1, 0.12, 0.62, drop, 0],
      [0, 0, 0, 0.62, drop, 0, 0.32, 0.1, -0.12],
    ]
    const both = tri.flatMap((t) => [...t, ...t.slice(0, 3), ...t.slice(6, 9), ...t.slice(3, 6)])
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(both, 3))
    leaf.computeVertexNormals()
    leaf.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(24), 2))
    parts.push(part(leaf, i % 2 ? '#3fa34d' : '#5cbf55', { at: [0.21, 1.42, 0], turn: [0, angle, 0] }))
  }
  return mergeGeometries(parts)
}

export function pierGeometry(): THREE.BufferGeometry {
  const parts = [-0.375, -0.125, 0.125, 0.375].map((z, i) => part(box(1, 0.08, 0.235), i % 2 ? '#a9743f' : '#b9834b', { at: [0, -0.04, z] }))
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.42, 0.42]) parts.push(part(cylinder(0.05, 0.05, 3.2, 6), '#7b5230', { at: [x, -1.65, z] }))
  }
  return mergeGeometries(parts)
}

function teeGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    part(box(0.94, 0.4, 0.94), '#8a6239', { at: [0, -0.18, 0] }),
    part(box(0.88, 0.02, 0.88), '#58cf62', { at: [0, 0.025, 0] }),
    part(new THREE.SphereGeometry(0.07, 8, 6), '#ffffff', { at: [-0.32, 0.09, -0.32] }),
    part(new THREE.SphereGeometry(0.07, 8, 6), '#ffffff', { at: [0.32, 0.09, 0.32] }),
    part(box(0.05, 0.34, 0.05), '#f4ecd8', { at: [0.38, 0.17, -0.38] }),
    part(box(0.26, 0.18, 0.05), '#d8463c', { at: [0.38, 0.4, -0.38] }),
  ])
}

export function pinModel(): { root: THREE.Group; flag: THREE.Object3D; geometries: THREE.BufferGeometry[]; materials: THREE.Material[] } {
  const material = modelMaterial()
  const pole = mergeGeometries([
    part(cylinder(0.025, 0.025, 1.7, 6), '#fdfdf5', { at: [0, 0.85, 0] }),
    part(new THREE.SphereGeometry(0.045, 6, 5), '#f2c14e', { at: [0, 1.72, 0] }),
  ])
  const pennant = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.62, -0.19), new THREE.Vector2(0, -0.38)])
  const cloth = part(new THREE.ExtrudeGeometry(pennant, { depth: 0.025, bevelEnabled: false }), '#e63946')
  const cupGeometry = new THREE.CircleGeometry(0.15, 20).rotateX(-Math.PI / 2)
  // Pull the cup toward the camera in depth so sloping greens do not cover it.
  const cupMaterial = new THREE.MeshBasicMaterial({ color: '#12301d', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 })

  const root = new THREE.Group()
  const flag = new THREE.Mesh(cloth, material)
  flag.position.y = 1.68
  const poleMesh = new THREE.Mesh(pole, material)
  poleMesh.castShadow = flag.castShadow = true
  const cup = new THREE.Mesh(cupGeometry, cupMaterial)
  cup.position.y = 0.03
  root.add(poleMesh, flag, cup)
  return { root, flag, geometries: [pole, cloth, cupGeometry], materials: [material, cupMaterial] }
}

/** Footprint is 5 x 3 tiles, centred on the origin. The entrance faces south. */
function clubhouseGeometry(): THREE.BufferGeometry {
  const cream = '#fbf1dc'
  const trim = '#ffffff'
  const roof = '#c8553d'
  const glass = '#6fb7cf'

  const parts = [
    part(box(4.9, 0.5, 2.9), '#b9ab94', { at: [0, -0.19, 0] }),
    part(box(3.9, 0.85, 1.7), cream, { at: [0, 0.48, -0.35] }),
    part(box(1.25, 1.25, 1.9), cream, { at: [0, 0.68, -0.2] }),
    part(hipRoof(4.3, 2.1, 0.6, 2.9), roof, { at: [0, 0.9, -0.35] }),
    part(hipRoof(1.6, 2.25, 0.55, 0.3), '#d5634a', { at: [0, 1.3, -0.2] }),
    part(box(4.3, 0.06, 0.75), trim, { at: [0, 0.76, 0.85] }),
    part(box(0.42, 0.62, 0.05), '#7a4a2b', { at: [0, 0.36, 0.76] }),
    part(box(0.62, 0.3, 0.05), glass, { at: [0, 1.06, 0.76] }),
    part(box(0.3, 0.9, 0.3), '#a8543c', { at: [1.35, 1.25, -0.7] }),
  ]
  for (const x of [-2.05, -1.25, -0.5, 0.5, 1.25, 2.05]) parts.push(part(box(0.08, 0.72, 0.08), trim, { at: [x, 0.4, 1.15] }))
  for (const x of [-1.6, -1, 1, 1.6]) {
    parts.push(part(box(0.36, 0.42, 0.05), glass, { at: [x, 0.46, 0.51] }))
    parts.push(part(box(0.36, 0.42, 0.05), glass, { at: [x, 0.46, -1.21] }))
  }
  for (const x of [-1.96, 1.96]) parts.push(part(box(0.05, 0.42, 0.6), glass, { at: [x, 0.46, -0.35] }))
  for (const x of [-2.1, 2.1]) parts.push(part(new THREE.IcosahedronGeometry(0.2, 0), '#4fae4a', { at: [x, 0.18, 1.2] }))
  return mergeGeometries(parts)
}

/**
 * Right-handed golfer. Local +x is the target line and the ball sits at the
 * origin. Turning `swing` around z moves the club back (negative) or through.
 */
export function golferModel(): { root: THREE.Group; swing: THREE.Object3D; geometries: THREE.BufferGeometry[]; material: THREE.Material } {
  const material = modelMaterial()
  const body = mergeGeometries([
    part(box(0.11, 0.38, 0.12), '#f3ead7', { at: [-0.09, 0.21, -0.5] }),
    part(box(0.11, 0.38, 0.12), '#f3ead7', { at: [0.09, 0.21, -0.5] }),
    part(box(0.12, 0.06, 0.2), '#5b3a24', { at: [-0.09, 0.03, -0.47] }),
    part(box(0.12, 0.06, 0.2), '#5b3a24', { at: [0.09, 0.03, -0.47] }),
    part(box(0.32, 0.4, 0.2), '#2f6fd0', { at: [0, 0.58, -0.47] }),
    part(new THREE.SphereGeometry(0.13, 10, 8), '#e9b48c', { at: [0, 0.9, -0.43] }),
    part(cylinder(0.13, 0.14, 0.08, 10), '#ffffff', { at: [0, 0.98, -0.43] }),
    part(box(0.16, 0.03, 0.14), '#ffffff', { at: [0, 0.95, -0.28] }),
  ])
  const arms = mergeGeometries([
    part(box(0.07, 0.34, 0.07), '#e9b48c', { at: [-0.08, -0.13, 0.09], turn: [-0.6, 0, 0.25] }),
    part(box(0.07, 0.34, 0.07), '#e9b48c', { at: [0.08, -0.13, 0.09], turn: [-0.6, 0, -0.25] }),
    part(cylinder(0.015, 0.015, 0.52, 5), '#565d66', { at: [0, -0.47, 0.31], turn: [-0.5, 0, 0] }),
    part(box(0.07, 0.06, 0.13), '#30343a', { at: [-0.02, -0.68, 0.42] }),
  ])
  const root = new THREE.Group()
  const bodyMesh = new THREE.Mesh(body, material)
  const swing = new THREE.Mesh(arms, material)
  swing.position.set(0, 0.72, -0.42)
  bodyMesh.castShadow = swing.castShadow = true
  root.add(bodyMesh, swing)
  return { root, swing, geometries: [body, arms], material }
}

// ---- Resort buildings. Each is centred on its footprint with the front facing south. ----

const GLASS = '#7cc3d8'
const CREAM = '#fbf1dc'
const WHITE = '#ffffff'
const WOOD = '#a9743f'

type Parts = THREE.BufferGeometry[]

const base = (w: number, d: number, color = '#cbbfa8') => part(box(w - 0.1, 0.5, d - 0.1), color, { at: [0, -0.19, 0] })
const ball = (r: number) => new THREE.IcosahedronGeometry(r, 0)
const post = (x: number, z: number, h: number, color = WHITE) => part(box(0.07, h, 0.07), color, { at: [x, h / 2, z] })

/** Rows of windows on the front and back walls of a block. */
function windows(parts: Parts, xs: number[], ys: number[], front: number, back: number, w = 0.3, h = 0.32): void {
  for (const x of xs) for (const y of ys) for (const z of [front, back]) parts.push(part(box(w, h, 0.05), GLASS, { at: [x, y, z] }))
}

function umbrella(parts: Parts, x: number, z: number, color: string): void {
  parts.push(post(x, z, 0.55, '#f4ecd8'), part(cone(0.36, 0.18, 8), color, { at: [x, 0.6, z] }))
}

function table(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(cylinder(0.17, 0.17, 0.04, 8), WHITE, { at: [x, 0.27, z] }))
  for (const s of [-0.27, 0.27]) parts.push(part(box(0.12, 0.16, 0.14), WOOD, { at: [x + s, 0.14, z] }))
  umbrella(parts, x, z, color)
}

function lounger(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(box(0.2, 0.06, 0.42), color, { at: [x, 0.14, z] }), part(box(0.2, 0.05, 0.18), WHITE, { at: [x, 0.2, z - 0.22], turn: [0.7, 0, 0] }))
}

function flowersGeometry(): THREE.BufferGeometry {
  const parts = [part(cylinder(0.44, 0.47, 0.12, 10), '#7a5533', { at: [0, 0.03, 0] }), part(cylinder(0.4, 0.4, 0.1, 10), '#4c9a3c', { at: [0, 0.09, 0] })]
  const colors = ['#ff5d73', '#ffd23f', '#ffffff', '#c86bff', '#ff8c42']
  for (let i = 0; i < 17; i++) {
    const r = 0.34 * Math.sqrt(i / 17)
    parts.push(part(ball(0.075), colors[i % 5], { at: [Math.cos(i * 2.4) * r, 0.19, Math.sin(i * 2.4) * r] }))
  }
  return mergeGeometries(parts)
}

function fountainGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#d9cdb6'),
    part(cylinder(0.82, 0.86, 0.28, 16), '#efe6d2', { at: [0, 0.18, 0] }),
    part(cylinder(0.72, 0.72, 0.03, 16), '#58c4e0', { at: [0, 0.32, 0] }),
    part(cylinder(0.09, 0.14, 0.55, 8), '#efe6d2', { at: [0, 0.55, 0] }),
    part(cylinder(0.36, 0.14, 0.14, 12), '#efe6d2', { at: [0, 0.8, 0] }),
    part(cylinder(0.3, 0.3, 0.03, 12), '#8ee0f2', { at: [0, 0.88, 0] }),
    part(cone(0.09, 0.5, 6), '#dff8ff', { at: [0, 1.1, 0] }),
  ]
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    parts.push(part(box(0.03, 0.42, 0.05), '#dff8ff', { at: [Math.cos(a) * 0.42, 0.6, Math.sin(a) * 0.42] }))
  }
  return mergeGeometries(parts)
}

function proshopGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2),
    part(box(1.6, 0.8, 1.3), CREAM, { at: [0, 0.46, -0.15] }),
    part(hipRoof(1.9, 1.6, 0.45, 0.7), '#2f7d5b', { at: [0, 0.86, -0.15] }),
    part(box(0.34, 0.55, 0.05), '#7a4a2b', { at: [0, 0.34, 0.51] }),
    part(box(1.7, 0.05, 0.4), '#f2b632', { at: [0, 0.76, 0.66], turn: [0.3, 0, 0] }),
  ]
  for (const x of [-0.52, 0.52]) parts.push(part(box(0.42, 0.42, 0.05), GLASS, { at: [x, 0.45, 0.51] }))
  // Golf bags by the door.
  for (const [x, color] of [[-0.8, '#d8463c'], [0.8, '#2f6fd0']] as const) {
    parts.push(part(cylinder(0.08, 0.07, 0.36, 8), color, { at: [x, 0.24, 0.72] }), part(cylinder(0.015, 0.015, 0.3, 4), '#565d66', { at: [x + 0.03, 0.5, 0.72] }))
  }
  return mergeGeometries(parts)
}

function restaurantGeometry(): THREE.BufferGeometry {
  const parts = [
    base(3, 3, '#d8b98d'),
    part(box(2.7, 0.9, 1.3), '#f6d9b0', { at: [0, 0.5, -0.7] }),
    part(hipRoof(3, 1.65, 0.55, 1.6), '#b5472f', { at: [0, 0.94, -0.7] }),
    part(box(0.36, 0.6, 0.05), '#7a4a2b', { at: [0, 0.36, -0.03] }),
    part(box(0.24, 0.7, 0.24), '#9a4a34', { at: [0.95, 1.3, -0.95] }),
  ]
  for (let i = 0; i < 9; i++) parts.push(part(box(0.3, 0.05, 0.42), i % 2 ? WHITE : '#d8463c', { at: [-1.2 + i * 0.3, 0.84, 0.13], turn: [0.32, 0, 0] }))
  windows(parts, [-0.95, -0.5, 0.5, 0.95], [0.48], -0.03, -1.36, 0.34, 0.4)
  for (const [x, z] of [[-0.95, 0.6], [0, 0.75], [0.95, 0.6], [-0.5, 1.15], [0.5, 1.15]]) table(parts, x, z, x === 0 ? '#ffffff' : '#d8463c')
  return mergeGeometries(parts)
}

function beachbarGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#c49a62'),
    part(box(1.1, 0.42, 0.7), WOOD, { at: [0, 0.27, -0.2] }),
    part(box(1.25, 0.05, 0.85), '#e0b377', { at: [0, 0.5, -0.2] }),
    part(cone(1.05, 0.6, 8), '#d9b45b', { at: [0, 1.32, -0.2] }),
    part(cone(0.7, 0.42, 8), '#c89f45', { at: [0, 1.55, -0.2] }),
  ]
  for (const x of [-0.6, 0.6]) for (const z of [-0.65, 0.25]) parts.push(post(x, z, 1.1, '#8a5c33'))
  for (const [i, x] of [-0.4, 0, 0.4].entries()) {
    parts.push(part(cylinder(0.09, 0.09, 0.05, 8), ['#ff8c42', '#35b8c9', '#ff5d73'][i], { at: [x, 0.32, 0.42] }), post(x, 0.42, 0.3, '#8a5c33'))
    parts.push(part(cylinder(0.03, 0.03, 0.12, 5), ['#ff5d73', '#ffd23f', '#58c46a'][i], { at: [x, 0.58, -0.1] }))
  }
  table(parts, -0.6, 0.75, '#35b8c9')
  table(parts, 0.6, 0.75, '#ff8c42')
  return mergeGeometries(parts)
}

function hotelGeometry(): THREE.BufferGeometry {
  const parts = [
    base(5, 4, '#d9cdb6'),
    part(box(4.5, 1.9, 1.5), '#fdf3e0', { at: [0, 1, -0.75] }),
    part(hipRoof(4.8, 1.85, 0.6, 3), '#2f8f9d', { at: [0, 1.94, -0.75] }),
    part(box(1.5, 0.08, 0.9), WHITE, { at: [0, 0.78, 0.85] }),
    part(box(0.9, 0.6, 0.05), GLASS, { at: [0, 0.38, 0.02] }),
    part(box(1.7, 0.02, 1.2), '#c9594a', { at: [0, 0.08, 1.2] }),
    part(box(1, 0.2, 0.08), '#f2b632', { at: [0, 0.95, 1.26] }),
  ]
  for (const side of [-1, 1]) {
    parts.push(part(box(1.15, 1.9, 1.6), CREAM, { at: [side * 1.7, 1, 0.55] }))
    parts.push(part(hipRoof(1.4, 1.95, 0.5, 0.35), '#38a3b1', { at: [side * 1.7, 1.94, 0.55] }))
    windows(parts, [side * 1.95, side * 1.45], [0.42, 1.02, 1.62], 1.36, -1.51)
    for (const y of [0.72, 1.32]) parts.push(part(box(1.05, 0.05, 0.22), WHITE, { at: [side * 1.7, y, 1.45] }), part(box(1.05, 0.12, 0.02), '#d5e8ea', { at: [side * 1.7, y + 0.1, 1.55] }))
    for (const y of [0.42, 1.02, 1.62]) for (const z of [0.15, 0.6, 1.05]) parts.push(part(box(0.05, 0.32, 0.26), GLASS, { at: [side * 2.29, y, z] }))
    parts.push(post(side * 0.65, 1.2, 0.78), part(ball(0.2), '#4fae4a', { at: [side * 0.95, 0.2, 1.45] }))
  }
  windows(parts, [-0.75, -0.25, 0.25, 0.75], [1.02, 1.62], 0.02, -1.51)
  return mergeGeometries(parts)
}

function cottageGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#c49a62'),
    part(box(1.4, 0.7, 1.1), '#f7fbfb', { at: [0, 0.42, -0.25] }),
    part(hipRoof(1.8, 1.5, 0.6, 0.6), '#d9a441', { at: [0, 0.77, -0.25] }),
    part(box(0.3, 0.5, 0.05), '#2f8f9d', { at: [0, 0.32, 0.31] }),
    part(box(1.5, 0.05, 0.6), '#e9d9b8', { at: [0, 0.74, 0.55] }),
  ]
  for (const x of [-0.45, 0.45]) parts.push(part(box(0.3, 0.3, 0.05), GLASS, { at: [x, 0.42, 0.31] }))
  for (const x of [-0.68, 0.68]) parts.push(post(x, 0.8, 0.74), part(ball(0.15), '#4fae4a', { at: [x, 0.18, 0.92] }))
  lounger(parts, -0.35, 0.75, '#35b8c9')
  return mergeGeometries(parts)
}

function poolGeometry(): THREE.BufferGeometry {
  const parts = [
    base(4, 3, '#e8dcc3'),
    part(box(2.7, 0.05, 1.5), WHITE, { at: [0, 0.075, -0.15] }),
    part(box(2.5, 0.05, 1.3), '#2fb9dd', { at: [0, 0.085, -0.15] }),
    part(cylinder(0.55, 0.55, 0.05, 14), '#2fb9dd', { at: [1.15, 0.088, 0.5] }),
    part(ball(0.12), '#ff5d73', { at: [0.4, 0.17, 0] }),
    part(new THREE.TorusGeometry(0.14, 0.05, 6, 10), '#ffd23f', { at: [-0.6, 0.14, -0.3], turn: [Math.PI / 2, 0, 0] }),
    part(box(0.26, 0.04, 0.6), WHITE, { at: [-1.4, 0.3, -0.15], turn: [0, Math.PI / 2, 0] }),
  ]
  for (const [i, x] of [-1.5, -1, -0.5, 0, 0.5].entries()) {
    lounger(parts, x, 1, i % 2 ? '#ff8c42' : '#35b8c9')
    if (i % 2 === 0) umbrella(parts, x + 0.22, 1.05, i === 2 ? '#ff8c42' : '#ffd23f')
  }
  for (const [x, z] of [[-1.75, -1.25], [1.75, -1.25], [1.75, 1.25]]) parts.push(part(ball(0.18), '#4fae4a', { at: [x, 0.2, z] }))
  return mergeGeometries(parts)
}

function tennisGeometry(): THREE.BufferGeometry {
  const parts = [base(4, 3, '#2c6e49'), part(box(3, 0.02, 1.7), '#3d7fc4', { at: [0, 0.07, 0] })]
  const line = (w: number, d: number, x: number, z: number) => parts.push(part(box(w, 0.012, d), WHITE, { at: [x, 0.086, z] }))
  for (const z of [-0.85, -0.65, 0.65, 0.85]) line(3, 0.035, 0, z)
  for (const x of [-1.5, 1.5]) line(0.035, 1.7, x, 0)
  for (const x of [-0.8, 0.8]) line(0.035, 1.3, x, 0)
  line(1.6, 0.035, 0, 0)
  parts.push(part(box(0.03, 0.2, 1.9), '#e8eef0', { at: [0, 0.18, 0] }), post(0, -0.98, 0.34, '#3a3f45'), post(0, 0.98, 0.34, '#3a3f45'))
  // Fence posts and rails, low enough to see over.
  for (const x of [-1.9, -0.95, 0, 0.95, 1.9]) for (const z of [-1.4, 1.4]) parts.push(post(x, z, 0.5, '#1f4a35'))
  for (const z of [-1.4, 1.4]) parts.push(part(box(3.8, 0.03, 0.03), '#1f4a35', { at: [0, 0.48, z] }))
  for (const x of [-1.9, 1.9]) parts.push(part(box(0.03, 0.03, 2.8), '#1f4a35', { at: [x, 0.48, 0] }))
  return mergeGeometries(parts)
}

function spaGeometry(): THREE.BufferGeometry {
  const parts = [
    base(3, 3, '#cfd8cc'),
    part(box(2.2, 0.75, 1.7), '#f4efe4', { at: [0, 0.44, -0.4] }),
    part(hipRoof(2.8, 2.3, 0.4, 1.2), '#5a7d6a', { at: [0, 0.8, -0.4] }),
    part(box(1.1, 0.3, 0.8), '#f4efe4', { at: [0, 1.15, -0.4] }),
    part(hipRoof(1.7, 1.4, 0.4, 0.5), '#6b9480', { at: [0, 1.28, -0.4] }),
    part(box(0.6, 0.55, 0.05), '#8a5c33', { at: [0, 0.34, 0.47] }),
    part(cylinder(0.42, 0.42, 0.08, 12), '#efe6d2', { at: [-0.85, 0.1, 1] }),
    part(cylinder(0.36, 0.36, 0.03, 12), '#8ee0f2', { at: [-0.85, 0.15, 1] }),
  ]
  for (const x of [-0.75, 0.75]) parts.push(part(box(0.5, 0.4, 0.05), GLASS, { at: [x, 0.45, 0.46] }))
  for (const [x, z] of [[0.9, 0.8], [1.2, 1.1], [0.7, 1.2]]) {
    parts.push(part(cylinder(0.02, 0.025, 0.8, 5), '#8fae5a', { at: [x, 0.4, z] }), part(cone(0.16, 0.4, 5), '#6fae4a', { at: [x, 0.85, z] }))
  }
  return mergeGeometries(parts)
}

function yachtclubGeometry(): THREE.BufferGeometry {
  const parts = [
    base(4, 3, '#c49a62'),
    part(box(3.4, 0.8, 1.6), '#f7fbfb', { at: [0, 0.46, -0.5] }),
    part(box(3.7, 0.07, 1.9), '#1d3f66', { at: [0, 0.9, -0.5] }),
    part(box(1.9, 0.65, 1.2), '#f7fbfb', { at: [0, 1.25, -0.5] }),
    part(hipRoof(2.3, 1.55, 0.45, 1), '#1d3f66', { at: [0, 1.57, -0.5] }),
    part(box(3.1, 0.42, 0.05), GLASS, { at: [0, 0.5, 0.31] }),
    part(box(1.6, 0.34, 0.05), GLASS, { at: [0, 1.28, 0.11] }),
    part(box(0.4, 0.6, 0.06), '#7a4a2b', { at: [0, 0.36, 0.33] }),
    part(cylinder(0.03, 0.04, 2.3, 6), WHITE, { at: [1.65, 1.15, 0.9] }),
    part(box(0.9, 0.04, 0.04), WHITE, { at: [1.65, 1.8, 0.9] }),
    part(box(0.42, 0.24, 0.03), '#d8463c', { at: [1.42, 2.15, 0.9] }),
    part(new THREE.TorusGeometry(0.17, 0.05, 6, 12), '#ff6b4a', { at: [-0.62, 0.62, 0.37] }),
  ]
  for (const x of [-1.2, -0.4, 0.4]) table(parts, x, 0.95, x === -0.4 ? '#ffffff' : '#1d3f66')
  return mergeGeometries(parts)
}

// ---- Marina. The origin is at water level. Pilings run below the deepest sea bed. ----

const piling = (x: number, z: number, top = 0.45) => [
  part(cylinder(0.055, 0.055, top + 3.1, 6), '#6f4a2b', { at: [x, (top - 3.1) / 2, z] }),
  part(cylinder(0.065, 0.065, 0.06, 6), '#f4ecd8', { at: [x, top, z] }),
]

/** Two finger docks with mooring posts. Open at both ends, so it suits a pier on either. */
function slipGeometry(w: number, d: number): THREE.BufferGeometry {
  const parts: Parts = []
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.09)
    parts.push(part(box(0.16, 0.07, d), '#c39055', { at: [x, 0.12, 0] }))
    for (let i = 0; i <= Math.ceil(d / 2); i++) parts.push(...piling(x, -d / 2 + 0.12 + (i / Math.ceil(d / 2)) * (d - 0.24)))
  }
  return mergeGeometries(parts)
}

function fueldockGeometry(): THREE.BufferGeometry {
  const parts = [
    part(box(1.9, 0.08, 1.9), '#b9834b', { at: [0, 0.14, 0] }),
    part(box(0.8, 0.7, 0.7), '#f7fbfb', { at: [-0.4, 0.52, -0.45] }),
    part(hipRoof(1.05, 0.95, 0.28, 0.4), '#d8463c', { at: [-0.4, 0.86, -0.45] }),
    part(box(0.3, 0.25, 0.04), GLASS, { at: [-0.4, 0.6, -0.09] }),
  ]
  for (const x of [0.35, 0.7]) parts.push(part(box(0.2, 0.42, 0.16), '#f2b632', { at: [x, 0.39, 0.45] }), part(box(0.14, 0.12, 0.02), '#30343a', { at: [x, 0.48, 0.54] }))
  parts.push(part(new THREE.TorusGeometry(0.13, 0.04, 6, 10), '#ff6b4a', { at: [-0.4, 0.3, -0.08] }))
  for (const x of [-0.86, 0.86]) for (const z of [-0.86, 0.86]) parts.push(...piling(x, z))
  return mergeGeometries(parts)
}

const buoyGeometry = () =>
  mergeGeometries([
    part(cylinder(0.26, 0.2, 0.22, 10), '#ff6b1f', { at: [0, 0.05, 0] }),
    part(cone(0.22, 0.6, 10), '#ff7f2a', { at: [0, 0.45, 0] }),
    part(cylinder(0.13, 0.17, 0.12, 10), WHITE, { at: [0, 0.42, 0] }),
    part(cylinder(0.015, 0.015, 0.4, 4), '#3a3f45', { at: [0, 0.9, 0] }),
    part(box(0.22, 0.14, 0.02), '#ffe14d', { at: [0.11, 1.02, 0] }),
  ])

/** Every placeable model except the pin, which is animated. */
export const MODELS: Record<Exclude<ObjectType, 'pin'>, () => THREE.BufferGeometry> = {
  tee: teeGeometry,
  pine: pineGeometry,
  palm: palmGeometry,
  flowers: flowersGeometry,
  fountain: fountainGeometry,
  clubhouse: clubhouseGeometry,
  proshop: proshopGeometry,
  restaurant: restaurantGeometry,
  beachbar: beachbarGeometry,
  hotel: hotelGeometry,
  cottage: cottageGeometry,
  pool: poolGeometry,
  tennis: tennisGeometry,
  spa: spaGeometry,
  yachtclub: yachtclubGeometry,
  slipsmall: () => slipGeometry(1, 2),
  slipmedium: () => slipGeometry(2, 3),
  slipsuper: () => slipGeometry(3, 6),
  fueldock: fueldockGeometry,
  buoy: buoyGeometry,
}

// ---- Guests ----

/** A guest facing +x. The shirt is separate and white, so each guest can tint it. */
export function guestGeometries(): { body: THREE.BufferGeometry; shirt: THREE.BufferGeometry } {
  return {
    body: mergeGeometries([
      part(box(0.09, 0.2, 0.07), '#f3ead7', { at: [0, 0.1, -0.05] }),
      part(box(0.09, 0.2, 0.07), '#f3ead7', { at: [0, 0.1, 0.05] }),
      part(new THREE.SphereGeometry(0.085, 8, 6), '#dda37c', { at: [0, 0.52, 0] }),
      part(cylinder(0.05, 0.11, 0.06, 8), '#f6e7bf', { at: [0, 0.6, 0] }),
    ]),
    shirt: part(box(0.14, 0.24, 0.21), WHITE, { at: [0, 0.32, 0] }),
  }
}

// ---- Boats. The bow points along +x and the waterline is y = 0. ----

/** Hull lofted from the stern to a pointed bow. */
function hull(length: number, width: number, freeboard: number, draft: number, color: string, deck: string): Parts {
  const stations = 9
  const ring = (i: number) => {
    const t = i / (stations - 1)
    const x = (t - 0.5) * length
    const w = (width / 2) * (t < 0.45 ? 0.82 + 0.4 * t : Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.55) ** 2.4)))
    const top = freeboard * (1 + 0.35 * t * t)
    const low = -draft * Math.max(0, 1 - Math.max(0, t - 0.6) * 2.2)
    return [[x, top, -w], [x, low, -w * 0.5], [x, low, w * 0.5], [x, top, w]]
  }
  const sides: number[] = []
  const top: number[] = []
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let i = 0; i < stations - 1; i++) {
    const [a, b] = [ring(i), ring(i + 1)]
    for (let k = 0; k < 3; k++) quad(sides, a[k], b[k], b[k + 1], a[k + 1])
    quad(top, a[0], a[3], b[3], b[0])
  }
  const s = ring(0)
  quad(sides, s[0], s[1], s[2], s[3])
  const mesh = (points: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    g.computeVertexNormals()
    return g
  }
  return [part(mesh(sides), color), part(mesh(top), deck)]
}

/** A sail with some belly. The luff stands at x = 0 and the foot runs aft. */
function sailGeometry(foot: number, height: number, color: string): THREE.BufferGeometry {
  const at = (u: number, v: number) => [-foot * u * (1 - v), height * v, Math.sin(Math.PI * u) * foot * 0.13 * (1 - v)]
  const points: number[] = []
  const [cols, rows] = [4, 6]
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const [a, b, c, d] = [at(i / cols, j / rows), at((i + 1) / cols, j / rows), at((i + 1) / cols, (j + 1) / rows), at(i / cols, (j + 1) / rows)]
      points.push(...a, ...b, ...c, ...a, ...c, ...d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.computeVertexNormals()
  return part(g, color)
}

interface RigPlan {
  mastX: number
  mast: number
  boom: number
  jib: number
  color: string
}

const RIGS: Partial<Record<BoatKind, RigPlan>> = {
  dinghy: { mastX: 0.25, mast: 1.7, boom: 0.85, jib: 0, color: '#ffd23f' },
  sailboat: { mastX: 0.25, mast: 2.9, boom: 1.25, jib: 0.85, color: '#ffffff' },
  sloop: { mastX: 0.45, mast: 4.6, boom: 2, jib: 1.4, color: '#fff3d6' },
}

const HULLS: Record<BoatKind, () => Parts> = {
  dinghy: () => [...hull(1.5, 0.62, 0.16, 0.1, '#ff6b4a', '#f4ecd8'), part(box(0.1, 0.05, 0.5), WOOD, { at: [-0.3, 0.2, 0] })],
  sailboat: () => [
    ...hull(2.5, 0.85, 0.24, 0.3, '#1d4f8c', '#d9ab6e'),
    part(box(0.95, 0.16, 0.46), WHITE, { at: [0.1, 0.36, 0] }),
    part(box(0.6, 0.07, 0.48), '#30506b', { at: [0.1, 0.37, 0] }),
    part(box(0.5, 0.1, 0.4), '#8a5c33', { at: [-0.8, 0.27, 0] }),
  ],
  cruiser: () => [
    ...hull(2.6, 1, 0.32, 0.25, '#ffffff', '#e0b377'),
    part(box(1.2, 0.28, 0.66), WHITE, { at: [0, 0.54, 0] }),
    part(box(0.9, 0.12, 0.7), '#30506b', { at: [0.1, 0.56, 0] }),
    part(box(0.75, 0.05, 0.7), '#d5e0e6', { at: [-0.1, 0.84, 0] }),
    part(box(0.05, 0.16, 0.6), WHITE, { at: [-0.4, 0.75, 0] }),
    part(box(2.2, 0.05, 1.01), '#d8463c', { at: [-0.15, 0.08, 0] }),
  ],
  superyacht: () => [
    ...hull(5.5, 1.75, 0.55, 0.5, '#f7fbfb', '#dcb27a'),
    part(box(3.2, 0.4, 1.3), WHITE, { at: [-0.25, 0.85, 0] }),
    part(box(3, 0.17, 1.34), '#274257', { at: [-0.15, 0.88, 0] }),
    part(box(2.1, 0.36, 1.1), WHITE, { at: [-0.35, 1.22, 0] }),
    part(box(1.9, 0.16, 1.14), '#274257', { at: [-0.2, 1.25, 0] }),
    part(box(1, 0.07, 0.95), WHITE, { at: [-0.5, 1.62, 0] }),
    part(box(0.07, 0.28, 0.8), WHITE, { at: [-0.8, 1.48, 0] }),
    part(cylinder(0.03, 0.05, 0.6, 6), WHITE, { at: [-0.5, 1.9, 0] }),
    part(ball(0.13), WHITE, { at: [-0.3, 1.74, 0] }),
    part(box(4.6, 0.09, 1.72), '#1d3f66', { at: [-0.4, 0.12, 0] }),
    part(cylinder(0.32, 0.32, 0.03, 12), '#2fb9dd', { at: [-2.15, 0.6, 0] }),
  ],
  sloop: () => [
    ...hull(4.2, 1.15, 0.32, 0.45, '#103a2c', '#dcb27a'),
    part(box(1.5, 0.18, 0.55), WHITE, { at: [0.1, 0.5, 0] }),
    part(box(1.2, 0.07, 0.57), '#30506b', { at: [0.1, 0.51, 0] }),
    part(box(3.6, 0.04, 1.16), '#f2b632', { at: [-0.25, 0.2, 0] }),
    part(new THREE.TorusGeometry(0.17, 0.02, 5, 12), '#3a3f45', { at: [-1.4, 0.62, 0], turn: [0, Math.PI / 2, 0] }),
  ],
}

export interface BoatModel {
  root: THREE.Group
  /** Turns around the mast. Null on motor boats. */
  boom: THREE.Object3D | null
  jib: THREE.Object3D | null
  sails: THREE.Object3D[]
  wake: THREE.Object3D
}

/** Builds boats that share one set of geometry per kind. */
export class BoatYard {
  private readonly hulls = new Map<BoatKind, THREE.BufferGeometry>()
  private readonly rigs = new Map<BoatKind, { spar: THREE.BufferGeometry; main: THREE.BufferGeometry; jib: THREE.BufferGeometry | null }>()
  private readonly material = modelMaterial()
  private readonly cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  private readonly foam = new THREE.MeshBasicMaterial({ color: '#e9fbff', transparent: true, opacity: 0.4, depthWrite: false })
  private readonly wakeShape = new THREE.ShapeGeometry(
    new THREE.Shape([[0, 0.16], [-1, 0.5], [-0.8, 0.12], [-1, 0], [-0.8, -0.12], [-1, -0.5], [0, -0.16]].map(([x, y]) => new THREE.Vector2(x, y))),
  ).rotateX(-Math.PI / 2)

  constructor() {
    this.material.side = THREE.DoubleSide
  }

  build(kind: BoatKind): BoatModel {
    const plan = RIGS[kind]
    if (!this.hulls.has(kind)) {
      const parts = HULLS[kind]()
      if (plan) parts.push(part(cylinder(0.02, 0.035, plan.mast + 0.2, 6), '#e8e2d2', { at: [plan.mastX, plan.mast / 2 + 0.2, 0] }))
      this.hulls.set(kind, mergeGeometries(parts))
      if (plan) {
        this.rigs.set(kind, {
          spar: part(cylinder(0.022, 0.022, plan.boom, 5), '#e8e2d2', { at: [-plan.boom / 2, 0, 0], turn: [Math.PI / 2, Math.PI / 2, 0] }),
          main: sailGeometry(plan.boom * 0.96, plan.mast * 0.86, plan.color),
          jib: plan.jib ? sailGeometry(plan.jib, plan.mast * 0.72, plan.color) : null,
        })
      }
    }
    const root = new THREE.Group()
    root.add(new THREE.Mesh(this.hulls.get(kind), this.material))
    const length = { dinghy: 1.5, sailboat: 2.5, cruiser: 2.6, superyacht: 5.5, sloop: 4.2 }[kind]
    const wake = new THREE.Mesh(this.wakeShape, this.foam)
    wake.position.set(-length * 0.35, 0.03, 0)
    wake.renderOrder = 2
    root.add(wake)

    let boom: THREE.Object3D | null = null
    let jib: THREE.Object3D | null = null
    const sails: THREE.Object3D[] = []
    const rig = this.rigs.get(kind)
    if (plan && rig) {
      boom = new THREE.Group()
      boom.position.set(plan.mastX, kind === 'dinghy' ? 0.42 : 0.62, 0)
      const main = new THREE.Mesh(rig.main, this.cloth)
      boom.add(new THREE.Mesh(rig.spar, this.material), main)
      root.add(boom)
      sails.push(main)
      if (rig.jib) {
        jib = new THREE.Mesh(rig.jib, this.cloth)
        // Lean the forestay back so the head of the jib meets the mast.
        jib.position.set(length * 0.46, 0.4, 0)
        jib.userData.rake = Math.atan2(length * 0.46 - plan.mastX, plan.mast * 0.72)
        root.add(jib)
        sails.push(jib)
      }
    }
    return { root, boom, jib, sails, wake }
  }

  dispose(): void {
    for (const g of this.hulls.values()) g.dispose()
    for (const { spar, main, jib } of this.rigs.values()) [spar, main, jib].forEach((g) => g?.dispose())
    this.wakeShape.dispose()
    for (const m of [this.material, this.cloth, this.foam]) m.dispose()
  }
}

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { CatalogType } from './catalog'
import { CATALOG_MODELS, RAISED } from './catalogModels'
import type { BoatKind } from './MarinaManager'
import { CREAM, GLASS, WHITE, WOOD, ball, base, box, cone, cylinder, hipRoof, lounger, modelMaterial, part, post, table, umbrella, windows, shrub, pool } from './modelParts'
import type { Parts } from './modelParts'
import * as farm from './farmMeshes'
import * as sport from './sportMeshes'
import { bench, bush, drum, blooms, lamp, statue, topiary } from './buildKit'
import type { CoreType, ObjectType, TreeType, WildType } from './types'

/** Low-poly model builders. Each static model is one geometry with baked vertex colours. */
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
    part(box(0.88, 0.02, 0.88), '#7f9d52', { at: [0, 0.025, 0] }),
    part(new THREE.SphereGeometry(0.03, 16, 12), '#f4f4ee', { at: [-0.32, 0.06, -0.32] }),
    part(new THREE.SphereGeometry(0.03, 16, 12), '#f4f4ee', { at: [0.32, 0.06, 0.32] }),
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
  const roof = '#a35a45'
  const glass = GLASS

  const parts = [
    part(box(4.9, 0.5, 2.9), '#b9ab94', { at: [0, -0.19, 0] }),
    part(box(3.9, 0.85, 1.7), cream, { at: [0, 0.48, -0.35] }),
    part(box(1.25, 1.25, 1.9), cream, { at: [0, 0.68, -0.2] }),
    part(hipRoof(4.3, 2.1, 0.6, 2.9), roof, { at: [0, 0.9, -0.35] }),
    part(hipRoof(1.6, 2.25, 0.55, 0.3), '#a8604a', { at: [0, 1.3, -0.2] }),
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
  for (const x of [-2.1, 2.1]) parts.push(part(shrub(0.2), '#4fae4a', { at: [x, 0.18, 1.2] }))
  return mergeGeometries(parts)
}

/**
 * Right-handed golfer. Local +x is the target line and the ball sits at the
 * origin. Turning `swing` around z moves the club back (negative) or through.
 */
// ---- Resort buildings. Each is centred on its footprint with the front facing south. ----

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
    part(hipRoof(1.9, 1.6, 0.45, 0.7), '#4d5f55', { at: [0, 0.86, -0.15] }),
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
    part(hipRoof(3, 1.65, 0.55, 1.6), '#8d4a38', { at: [0, 0.94, -0.7] }),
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
    part(hipRoof(4.8, 1.85, 0.6, 3), '#5d6b73', { at: [0, 1.94, -0.75] }),
    part(box(1.5, 0.08, 0.9), WHITE, { at: [0, 0.78, 0.85] }),
    part(box(0.9, 0.6, 0.05), GLASS, { at: [0, 0.38, 0.02] }),
    part(box(1.7, 0.02, 1.2), '#c9594a', { at: [0, 0.08, 1.2] }),
    part(box(1, 0.2, 0.08), '#f2b632', { at: [0, 0.95, 1.26] }),
  ]
  for (const side of [-1, 1]) {
    parts.push(part(box(1.15, 1.9, 1.6), CREAM, { at: [side * 1.7, 1, 0.55] }))
    parts.push(part(hipRoof(1.4, 1.95, 0.5, 0.35), '#5d6b73', { at: [side * 1.7, 1.94, 0.55] }))
    windows(parts, [side * 1.95, side * 1.45], [0.42, 1.02, 1.62], 1.36, -1.51)
    for (const y of [0.72, 1.32]) parts.push(part(box(1.05, 0.05, 0.22), WHITE, { at: [side * 1.7, y, 1.45] }), part(box(1.05, 0.12, 0.02), '#d5e8ea', { at: [side * 1.7, y + 0.1, 1.55] }))
    for (const y of [0.42, 1.02, 1.62]) for (const z of [0.15, 0.6, 1.05]) parts.push(part(box(0.05, 0.32, 0.26), GLASS, { at: [side * 2.29, y, z] }))
    parts.push(post(side * 0.65, 1.2, 0.78), part(shrub(0.2), '#4fae4a', { at: [side * 0.95, 0.2, 1.45] }))
  }
  windows(parts, [-0.75, -0.25, 0.25, 0.75], [1.02, 1.62], 0.02, -1.51)
  return mergeGeometries(parts)
}

function cottageGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#c49a62'),
    part(box(1.4, 0.7, 1.1), '#f7fbfb', { at: [0, 0.42, -0.25] }),
    part(hipRoof(1.8, 1.5, 0.6, 0.6), '#9a7a52', { at: [0, 0.77, -0.25] }),
    part(box(0.3, 0.5, 0.05), '#2f8f9d', { at: [0, 0.32, 0.31] }),
    part(box(1.5, 0.05, 0.6), '#e9d9b8', { at: [0, 0.74, 0.55] }),
  ]
  for (const x of [-0.45, 0.45]) parts.push(part(box(0.3, 0.3, 0.05), GLASS, { at: [x, 0.42, 0.31] }))
  for (const x of [-0.68, 0.68]) parts.push(post(x, 0.8, 0.74), part(shrub(0.15), '#4fae4a', { at: [x, 0.18, 0.92] }))
  lounger(parts, -0.35, 0.75, '#35b8c9')
  return mergeGeometries(parts)
}

function poolGeometry(): THREE.BufferGeometry {
  const parts = [
    base(4, 3, '#e8dcc3'),
    part(box(2.7, 0.05, 1.5), WHITE, { at: [0, 0.075, -0.15] }),
    part(pool(box(2.5, 0.05, 1.3)), '#2fb9dd', { at: [0, 0.085, -0.15] }),
    part(pool(cylinder(0.55, 0.55, 0.05, 14)), '#2fb9dd', { at: [1.15, 0.088, 0.5] }),
    part(ball(0.12), '#ff5d73', { at: [0.4, 0.17, 0] }),
    part(new THREE.TorusGeometry(0.14, 0.05, 6, 10), '#ffd23f', { at: [-0.6, 0.14, -0.3], turn: [Math.PI / 2, 0, 0] }),
    part(box(0.26, 0.04, 0.6), WHITE, { at: [-1.4, 0.3, -0.15], turn: [0, Math.PI / 2, 0] }),
  ]
  for (const [i, x] of [-1.5, -1, -0.5, 0, 0.5].entries()) {
    lounger(parts, x, 1, i % 2 ? '#ff8c42' : '#35b8c9')
    if (i % 2 === 0) umbrella(parts, x + 0.22, 1.05, i === 2 ? '#ff8c42' : '#ffd23f')
  }
  for (const [x, z] of [[-1.75, -1.25], [1.75, -1.25], [1.75, 1.25]]) parts.push(part(shrub(0.18), '#4fae4a', { at: [x, 0.2, z] }))
  return mergeGeometries(parts)
}

function spaGeometry(): THREE.BufferGeometry {
  const parts = [
    base(3, 3, '#cfd8cc'),
    part(box(2.2, 0.75, 1.7), '#f4efe4', { at: [0, 0.44, -0.4] }),
    part(hipRoof(2.8, 2.3, 0.4, 1.2), '#66706a', { at: [0, 0.8, -0.4] }),
    part(box(1.1, 0.3, 0.8), '#f4efe4', { at: [0, 1.15, -0.4] }),
    part(hipRoof(1.7, 1.4, 0.4, 0.5), '#707a73', { at: [0, 1.28, -0.4] }),
    part(box(0.6, 0.55, 0.05), '#8a5c33', { at: [0, 0.34, 0.47] }),
    part(cylinder(0.42, 0.42, 0.08, 12), '#efe6d2', { at: [-0.85, 0.1, 1] }),
    part(cylinder(0.36, 0.36, 0.03, 12), '#8ee0f2', { at: [-0.85, 0.15, 1] }),
  ]
  for (const x of [-0.75, 0.75]) parts.push(part(box(0.5, 0.4, 0.05), GLASS, { at: [x, 0.45, 0.46] }))
  for (const [x, z] of [[0.9, 0.8], [1.2, 1.1], [0.7, 1.2]]) {
    parts.push(part(cylinder(0.014, 0.018, 0.8, 5), '#6b5138', { at: [x, 0.4, z] }), part(shrub(0.13).scale(1, 2.6, 1), '#4fae4a', { at: [x, 0.85, z] }))
  }
  return mergeGeometries(parts)
}

function yachtclubGeometry(): THREE.BufferGeometry {
  const parts = [
    base(4, 3, '#c49a62'),
    part(box(3.4, 0.8, 1.6), '#f7fbfb', { at: [0, 0.46, -0.5] }),
    part(box(3.7, 0.07, 1.9), '#1d3f66', { at: [0, 0.9, -0.5] }),
    part(box(1.9, 0.65, 1.2), '#f7fbfb', { at: [0, 1.25, -0.5] }),
    part(hipRoof(2.3, 1.55, 0.45, 1), '#3b4a5c', { at: [0, 1.57, -0.5] }),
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
    part(hipRoof(1.05, 0.95, 0.28, 0.4), '#8d4a40', { at: [-0.4, 0.86, -0.45] }),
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

/** One piece of garden decor, made with the same kit as the buildings. */
const decor = (make: (p: Parts) => void) => (): THREE.BufferGeometry => {
  const parts: Parts = []
  make(parts)
  return mergeGeometries(parts)
}

/** Models of the first buildings, except the pin, which is animated. The catalogue has its own. */
const MODELS: Record<Exclude<CoreType, 'pin' | TreeType | WildType>, () => THREE.BufferGeometry> = {
  tee: teeGeometry,
  flowers: flowersGeometry,
  wildflowers: decor((p) => {
    const colors = ['#e8c545', '#f4f0e4', '#b46fc4', '#d9594c', '#6f86d6']
    for (let i = 0; i < 22; i++) {
      const [a, r] = [i * 2.4, 0.46 * Math.sqrt((i + 0.5) / 22)]
      const [x, z, h] = [Math.cos(a) * r, Math.sin(a) * r, 0.05 + ((i * 7) % 5) * 0.016]
      p.push(part(new THREE.ConeGeometry(0.075, h * 1.5, 4, 1, true), i % 2 ? '#7f9a4c' : '#90a856', { at: [x, h / 2, z] }))
      if (i % 3) p.push(part(new THREE.ConeGeometry(0.052, 0.035, 6), colors[(i * 3) % 5], { at: [x, h + 0.01, z] }))
    }
  }),
  bench: decor((p) => bench(p, 0, 0, 0.7)),
  lantern: decor((p) => lamp(p, 0, 0, 0.7)),
  topiary: decor((p) => topiary(p, 0, 0, 0.62)),
  urn: decor((p) => {
    drum(p, 0.13, 0.06, '#e3dccb', 0, 0.05, 0, 0.13, 14)
    drum(p, 0.05, 0.12, '#e3dccb', 0, 0.13, 0, 0.05, 12)
    drum(p, 0.09, 0.2, '#e9e2d2', 0, 0.28, 0, 0.19, 16)
    bush(p, 0, 0, 0.15, 0.3)
    const top: Parts = []
    blooms(top, 0, 0, 0.24, 0.24, 9)
    p.push(...top.map((g) => g.translate(0, 0.42, 0)))
  }),
  statue: decor((p) => statue(p, 0, 0, 0.75)),
  fountain: fountainGeometry,
  clubhouse: clubhouseGeometry,
  proshop: proshopGeometry,
  restaurant: restaurantGeometry,
  beachbar: beachbarGeometry,
  hotel: hotelGeometry,
  cottage: cottageGeometry,
  pool: poolGeometry,
  tennis: () => sport.tennisGeometry('#3d7fc4', '#2c6e49'),
  tennisgrass: () => sport.tennisGeometry('#57b548', '#2f7d3b'),
  tennisclay: () => sport.tennisGeometry('#c8623a', '#a94f2e'),
  padel: sport.padelGeometry,
  racketclub: sport.racketclubGeometry,
  cabana: sport.cabanaGeometry,
  volleyball: sport.volleyballGeometry,
  watershack: sport.watershackGeometry,
  slalom: sport.slalomGeometry,
  ramp: sport.rampGeometry,
  lodge: sport.lodgeGeometry,
  treestand: sport.treestandGeometry,
  duckblind: sport.duckblindGeometry,
  clays: sport.claysGeometry,
  feeder: sport.feederGeometry,
  villa: sport.villaGeometry,
  gate: sport.gateGeometry,
  shed: sport.shedGeometry,
  spa: spaGeometry,
  yachtclub: yachtclubGeometry,
  slipsmall: () => slipGeometry(1, 2),
  slipmedium: () => slipGeometry(2, 3),
  slipsuper: () => slipGeometry(3, 6),
  fueldock: fueldockGeometry,
  buoy: buoyGeometry,
  garden: farm.gardenGeometry,
  vineyard: farm.vineyardGeometry,
  winery: farm.wineryGeometry,
  laundry: farm.laundryGeometry,
  storehouse: farm.storehouseGeometry,
}

export type ModelType = Exclude<ObjectType, 'pin' | TreeType | WildType>

/** Build the model of a type at a level. */
export function modelGeometry(type: ModelType, level: number): THREE.BufferGeometry {
  const build = Object.hasOwn(CATALOG_MODELS, type) ? CATALOG_MODELS[type as CatalogType] : level > 1 ? RAISED[type] : undefined
  if (!build) return MODELS[type as keyof typeof MODELS]()
  const parts: Parts = []
  build(parts, level)
  const model = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return model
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
    part(pool(cylinder(0.32, 0.32, 0.03, 12)), '#2fb9dd', { at: [-2.15, 0.6, 0] }),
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

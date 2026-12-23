import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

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

export function pineGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    part(cylinder(0.06, 0.09, 0.4, 6), '#7a4f2c', { at: [0, 0.2, 0] }),
    part(cone(0.42, 0.75, 8), '#2c7a3f', { at: [0, 0.7, 0] }),
    part(cone(0.33, 0.62, 8), '#358c49', { at: [0, 1.08, 0], turn: [0, 0.4, 0] }),
    part(cone(0.22, 0.52, 8), '#43a157', { at: [0, 1.45, 0] }),
  ])
}

export function palmGeometry(): THREE.BufferGeometry {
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

export function teeGeometry(): THREE.BufferGeometry {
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
export function clubhouseGeometry(): THREE.BufferGeometry {
  const cream = '#fbf1dc'
  const trim = '#ffffff'
  const roof = '#c8553d'
  const glass = '#6fb7cf'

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

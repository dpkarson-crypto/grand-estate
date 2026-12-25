import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLASS, LAMP, STEEL, WHITE, WOOD, base, box, cylinder, hipRoof, part, post, shrub, table, windows } from './modelParts'
import type { Parts } from './modelParts'

/** Models for the working side of the estate: garden, vineyard, winery, laundry and stores. Fronts face south. */

const SOIL = '#5a4030'
const STONE = '#b8aa92'
const BOARD = '#8a6846'

/** A clipped mass of leaves, longer than it is tall. */
const foliage = (w: number, h: number, d: number) => {
  const g = shrub(0.5, 1)
  const { kind } = g.userData
  g.scale(w, h, d)
  g.userData.kind = kind
  return g
}

/** Pitched roof on a w x d base with gable ends. The ridge runs along x. */
const gable = (w: number, d: number, h: number) => hipRoof(w, d, h, w)

function barrel(parts: Parts, x: number, y: number, z: number, r = 0.11): void {
  parts.push(part(cylinder(r, r, r * 2.5, 14), WOOD, { at: [x, y, z], turn: [Math.PI / 2, 0, 0] }))
  for (const s of [-0.7, 0.7]) parts.push(part(cylinder(r * 1.04, r * 1.04, 0.02, 14), STEEL, { at: [x, y, z + s * r], turn: [Math.PI / 2, 0, 0] }))
}

function crates(parts: Parts, x: number, z: number, y = 0.06): void {
  for (const [dx, dy, dz, turn] of [[0, 0, 0, 0.1], [0.26, 0, 0.03, -0.06], [0.1, 0.17, 0, 0.3]]) {
    parts.push(part(box(0.23, 0.16, 0.18), BOARD, { at: [0, 0, 0], turn: [0, turn, 0] }).translate(x + dx, y + 0.08 + dy, z + dz))
    parts.push(part(box(0.19, 0.03, 0.14), ['#c9503a', '#7d9a3c', '#d99a3a'][Math.round(dy * 6 + dx * 4) % 3], { at: [0, 0, 0], turn: [0, turn, 0] }).translate(x + dx, y + 0.165 + dy, z + dz))
  }
}

export function gardenGeometry(): THREE.BufferGeometry {
  const parts: Parts = [part(box(2.9, 0.5, 2.9), '#b5a588', { at: [0, -0.21, 0] })]
  const beds: [number, number, string][] = [[-0.95, -0.15, '#6f8f3a'], [-0.95, 0.55, '#8a9f4a'], [-0.95, 1.15, '#5f7f38'], [0.25, 0.2, '#7d9a3c'], [0.25, 0.85, '#64843a']]
  beds.forEach(([x, z, leaf], i) => {
    parts.push(part(box(0.98, 0.13, 0.42), BOARD, { at: [x, 0.08, z] }), part(box(0.92, 0.04, 0.36), SOIL, { at: [x, 0.14, z] }))
    for (let k = 0; k < 7; k++) {
      for (const row of [-0.09, 0.09]) {
        const [px, pz] = [x - 0.39 + k * 0.13, z + row]
        if (i % 2) parts.push(part(foliage(0.1, 0.09 + (k % 3) * 0.02, 0.1), leaf, { at: [px, 0.19, pz] }))
        else {
          parts.push(part(foliage(0.07, 0.24, 0.07), leaf, { at: [px, 0.27, pz] }))
          if (k % 2) parts.push(part(box(0.03, 0.035, 0.03), i ? '#d99a3a' : '#c23b2a', { at: [px + 0.03, 0.26, pz + 0.03] }))
        }
      }
    }
  })
  // Glasshouse along the back.
  parts.push(part(box(2.5, 0.12, 0.75), STONE, { at: [-0.05, 0.1, -0.95] }), part(box(2.42, 0.42, 0.67), GLASS, { at: [-0.05, 0.36, -0.95] }))
  for (const s of [-1, 1]) parts.push(part(box(2.46, 0.02, 0.44), GLASS, { at: [0, 0, 0], turn: [s * 0.6, 0, 0] }).translate(-0.05, 0.69, -0.95 + s * 0.18))
  for (let i = 0; i <= 6; i++) for (const z of [-1.29, -0.61]) parts.push(part(box(0.025, 0.48, 0.025), WHITE, { at: [-1.27 + i * 0.407, 0.34, z] }))
  parts.push(part(box(2.48, 0.03, 0.04), WHITE, { at: [-0.05, 0.82, -0.95] }))
  // Bean poles, water butt, wheelbarrow and picket fence.
  for (let i = 0; i < 4; i++) parts.push(part(cylinder(0.008, 0.008, 0.62, 5), WOOD, { at: [0, 0.32, 0], turn: [0.18 * (i % 2 ? 1 : -1), 0, 0] }).translate(1.05, 0.06, 0.05 + i * 0.27), part(foliage(0.13, 0.5, 0.13), '#5f7f38', { at: [1.05, 0.34, 0.05 + i * 0.27] }))
  parts.push(part(cylinder(0.12, 0.11, 0.3, 12), '#4f6b58', { at: [1.3, 0.2, -0.75] }))
  crates(parts, 0.75, 1.2)
  for (let i = 0; i < 22; i++) {
    const at = -1.4 + i * 0.1333
    for (const x of [-1.42, 1.42]) parts.push(part(box(0.018, 0.2, 0.045), WHITE, { at: [x, 0.13, at] }))
    if (Math.abs(at) > 0.2) parts.push(part(box(0.045, 0.2, 0.018), WHITE, { at: [at, 0.13, 1.42] }))
  }
  return mergeGeometries(parts)
}

export function vineyardGeometry(): THREE.BufferGeometry {
  const parts: Parts = [part(box(3.95, 0.5, 3.95), '#8b7350', { at: [0, -0.235, 0] })]
  for (let row = 0; row < 7; row++) {
    const x = -1.65 + row * 0.55
    parts.push(part(box(0.2, 0.02, 3.6), SOIL, { at: [x, 0.02, 0] }))
    // A strip of mown grass between the rows.
    if (row < 6) parts.push(part(box(0.26, 0.015, 3.6), '#6d8240', { at: [x + 0.275, 0.018, 0] }))
    for (let i = 0; i <= 6; i++) parts.push(part(cylinder(0.014, 0.016, 0.42, 6), WOOD, { at: [x, 0.21, -1.75 + i * 0.583] }))
    for (const y of [0.24, 0.36]) parts.push(part(box(0.005, 0.005, 3.5), STEEL, { at: [x, y, 0] }))
    for (let i = 0; i < 12; i++) {
      const z = -1.61 + i * 0.292
      const vary = Math.sin(row * 7.3 + i * 4.1)
      parts.push(
        part(cylinder(0.01, 0.018, 0.2, 5), '#5a4433', { at: [x, 0.11, z] }),
        part(foliage(0.17 + vary * 0.02, 0.27 + vary * 0.05, 0.31), '#5d7a34', { at: [x, 0.31, z] }),
        part(cylinder(0.022, 0.006, 0.065, 6), '#4a2348', { at: [x + (i % 2 ? 0.08 : -0.08), 0.2, z + 0.05] }),
      )
    }
  }
  crates(parts, -1.4, 1.86, 0.02)
  return mergeGeometries(parts)
}

export function wineryGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    base(3, 3, '#cbbfa8'),
    part(box(2.4, 0.95, 1.25), STONE, { at: [-0.1, 0.52, -0.7] }),
    part(gable(2.65, 1.55, 0.55), '#9c5a3c', { at: [-0.1, 1, -0.7] }),
    // Round tower with a conical cap.
    part(cylinder(0.36, 0.38, 1.45, 18), STONE, { at: [1.05, 0.75, -0.15] }),
    part(new THREE.ConeGeometry(0.46, 0.5, 20), '#9c5a3c', { at: [1.05, 1.72, -0.15] }),
    part(box(0.16, 0.26, 0.03), GLASS, { at: [1.05, 1.1, 0.22] }),
    // Cellar doors.
    part(box(0.62, 0.68, 0.05), '#5a371d', { at: [-0.1, 0.4, -0.06] }),
    part(box(0.02, 0.68, 0.06), STEEL, { at: [-0.1, 0.4, -0.05] }),
    part(box(0.76, 0.06, 0.09), '#8a7c66', { at: [-0.1, 0.77, -0.05] }),
    part(box(0.07, 0.11, 0.07), LAMP, { at: [-0.55, 0.72, -0.03] }),
  ]
  windows(parts, [-1.05, 0.5], [0.55], -0.06, -1.34, 0.26, 0.36)
  // Vine-covered pergola over the tasting tables.
  for (const x of [-1.25, -0.1, 1.05]) for (const z of [0.35, 1.3]) parts.push(post(x, z, 0.8, '#7a5533'))
  for (let i = 0; i < 9; i++) parts.push(part(box(0.045, 0.045, 1.2), '#7a5533', { at: [-1.3 + i * 0.3, 0.83, 0.82] }))
  for (let i = 0; i < 8; i++) parts.push(part(foliage(0.34, 0.12, 0.5), '#5d7a34', { at: [-1.15 + i * 0.3, 0.89, 0.55 + (i % 3) * 0.26] }))
  table(parts, -0.7, 0.85, '#f4ecd8')
  table(parts, 0.45, 0.85, '#f4ecd8')
  for (const [x, y] of [[-1.25, 0.18], [-1, 0.18], [-1.125, 0.38]]) barrel(parts, x, y, 0.12)
  return mergeGeometries(parts)
}

export function laundryGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    base(2, 2, '#b9ab94'),
    part(box(1.55, 0.72, 0.85), '#f1ead8', { at: [-0.05, 0.42, -0.45] }),
    part(gable(1.72, 1.05, 0.4), '#5b6a72', { at: [-0.05, 0.78, -0.45] }),
    part(box(0.18, 0.62, 0.18), '#a9583f', { at: [0.5, 1.02, -0.6] }),
    part(box(0.27, 0.52, 0.04), '#3f6a73', { at: [-0.05, 0.33, -0.01] }),
  ]
  windows(parts, [-0.52, 0.45], [0.48], -0.02, -0.88, 0.28, 0.28)
  // Sheets on the line.
  for (const z of [0.35, 0.75]) {
    for (const x of [-0.85, 0.85]) parts.push(part(cylinder(0.014, 0.018, 0.62, 6), WOOD, { at: [x, 0.36, z] }))
    parts.push(part(box(1.7, 0.006, 0.006), STEEL, { at: [0, 0.65, z] }))
    ;[-0.62, -0.2, 0.22, 0.62].forEach((x, i) => parts.push(part(box(0.33, 0.36 - (i % 2) * 0.08, 0.012), i === 2 ? '#a9c4cf' : WHITE, { at: [0, 0, 0], turn: [(i % 2 ? 1 : -1) * 0.09, 0, 0] }).translate(x, 0.47 + (i % 2) * 0.04, z)))
  }
  parts.push(part(cylinder(0.12, 0.09, 0.14, 12), BOARD, { at: [0.4, 0.13, 0.55] }), part(cylinder(0.1, 0.1, 0.05, 12), WHITE, { at: [0.4, 0.21, 0.55] }))
  return mergeGeometries(parts)
}

export function storehouseGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    base(3, 2, '#a59c8c'),
    part(box(2, 0.95, 1.2), '#8c3f30', { at: [-0.35, 0.53, -0.3] }),
    part(gable(2.2, 1.45, 0.52), '#565b5e', { at: [-0.35, 1, -0.3] }),
    part(box(0.75, 0.72, 0.04), '#5a2a20', { at: [-0.55, 0.42, 0.31] }),
    part(box(2, 0.12, 0.42), '#8f8778', { at: [-0.35, 0.12, 0.5] }),
  ]
  for (const s of [-1, 1]) parts.push(part(box(0.05, 0.95, 0.045), WHITE, { at: [0, 0, 0], turn: [0, 0, s * 0.8] }).translate(-0.55, 0.42, 0.335))
  for (const x of [-0.95, -0.15]) parts.push(part(box(0.05, 0.76, 0.05), WHITE, { at: [x, 0.42, 0.33] }))
  windows(parts, [0.35], [0.6], 0.31, -0.91, 0.26, 0.26)
  crates(parts, 0.1, 0.5, 0.18)
  for (const [x, y] of [[-1.2, 0.29], [-1.2, 0.5]]) barrel(parts, x, y, 0.5, 0.1)
  // The delivery truck.
  parts.push(
    part(box(0.5, 0.46, 0.8), '#efe9da', { at: [1.12, 0.44, -0.25] }),
    part(box(0.46, 0.3, 0.32), '#2f5d73', { at: [1.12, 0.31, 0.36] }),
    part(box(0.4, 0.16, 0.05), GLASS, { at: [1.12, 0.44, 0.5], turn: [-0.35, 0, 0] }),
    part(box(0.44, 0.05, 1.25), STEEL, { at: [1.12, 0.17, 0] }),
  )
  for (const x of [0.9, 1.34]) for (const z of [-0.42, 0.36]) parts.push(part(cylinder(0.095, 0.095, 0.07, 14), '#26292d', { at: [0, 0, 0], turn: [0, 0, Math.PI / 2] }).translate(x, 0.145, z))
  return mergeGeometries(parts)
}

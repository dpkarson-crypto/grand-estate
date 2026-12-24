import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CREAM, GLASS, LAMP, STEEL, WHITE, WOOD, ball, base, box, cone, cylinder, hipRoof, lounger, part, post, table, umbrella, windows, shrub, pool } from './modelParts'
import type { Parts } from './modelParts'

/** Models for the resort, the racket club, the beach and the hunting preserve. Fronts face south. */

const LOG = '#7a4f2c'
const PALE_LOG = '#96683d'

// ---- Resort ----

export function villaGeometry(): THREE.BufferGeometry {
  const parts = [
    base(3, 3, '#e8dcc3'),
    part(box(2.3, 0.85, 1.3), '#fdf8ee', { at: [-0.15, 0.48, -0.55] }),
    part(box(1.3, 0.7, 1.1), '#fdf8ee', { at: [-0.6, 1.25, -0.6] }),
    part(hipRoof(1.7, 1.5, 0.4, 0.7), '#9c6a4c', { at: [-0.6, 1.6, -0.6] }),
    part(box(1.15, 0.06, 1.45), '#d9c9a8', { at: [0.55, 0.93, -0.55] }),
    // Roof terrace rail and planting.
    part(box(1.05, 0.14, 0.03), '#d5e8ea', { at: [0.55, 1.03, 0.15] }),
    part(shrub(0.13), '#4fae4a', { at: [0.95, 1.06, -1.05] }),
    part(box(0.95, 0.55, 0.05), GLASS, { at: [-0.55, 0.42, 0.11] }),
    part(box(0.7, 0.4, 0.05), GLASS, { at: [-0.6, 1.25, -0.04] }),
    part(box(0.32, 0.56, 0.05), '#2f5d73', { at: [0.4, 0.36, 0.11] }),
    // Plunge pool on the water side.
    part(box(1.5, 0.05, 0.75), WHITE, { at: [-0.4, 0.075, 0.85] }),
    part(pool(box(1.35, 0.05, 0.6)), '#2fb9dd', { at: [-0.4, 0.09, 0.85] }),
  ]
  for (const x of [-1.15, 0.85]) parts.push(part(box(0.05, 0.4, 0.5), GLASS, { at: [x < 0 ? -1.31 : 1.01, 0.48, -0.55] }))
  lounger(parts, 0.75, 0.85, '#f2b632')
  lounger(parts, 1.1, 0.85, '#f2b632')
  umbrella(parts, 0.93, 0.7, WHITE)
  parts.push(part(shrub(0.16), '#4fae4a', { at: [-1.3, 0.2, 0.4] }), part(shrub(0.16), '#4fae4a', { at: [1.25, 0.2, 0.25] }))
  return mergeGeometries(parts)
}

export function gateGeometry(): THREE.BufferGeometry {
  const parts: Parts = []
  for (const x of [-1.25, 1.25]) {
    parts.push(part(box(0.36, 1.35, 0.36), CREAM, { at: [x, 0.62, 0] }), part(hipRoof(0.5, 0.5, 0.24, 0.05), '#a35a45', { at: [x, 1.3, 0] }))
    parts.push(part(box(0.12, 0.18, 0.12), LAMP, { at: [x, 1.02, 0.24] }), part(shrub(0.2), '#4fae4a', { at: [x, 0.14, 0.36] }))
  }
  parts.push(part(box(2.3, 0.3, 0.1), '#103a2c', { at: [0, 1.35, 0] }), part(box(2.1, 0.05, 0.12), '#f2b632', { at: [0, 1.44, 0] }), part(box(2.1, 0.05, 0.12), '#f2b632', { at: [0, 1.26, 0] }))
  // Open wrought iron gates.
  for (const x of [-1.05, 1.05]) for (let i = 0; i < 4; i++) parts.push(part(box(0.03, 0.75, 0.03), '#1f4a35', { at: [x, 0.4, -0.1 - i * 0.11] }))
  return mergeGeometries(parts)
}

export function shedGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#b9ab94'),
    part(box(1.5, 0.75, 1.1), '#5d8a5a', { at: [0, 0.44, -0.3] }),
    part(hipRoof(1.75, 1.4, 0.42, 1), '#46505a', { at: [0, 0.82, -0.3] }),
    part(box(0.62, 0.56, 0.05), '#f4ecd8', { at: [-0.3, 0.35, 0.26] }),
    part(box(0.56, 0.03, 0.06), '#5d8a5a', { at: [-0.3, 0.35, 0.27] }),
    part(box(0.26, 0.26, 0.05), GLASS, { at: [0.45, 0.5, 0.26] }),
    // Mower, barrel and tools waiting outside.
    part(box(0.36, 0.16, 0.26), '#d8463c', { at: [0.45, 0.2, 0.62] }),
    part(box(0.12, 0.16, 0.2), STEEL, { at: [0.4, 0.34, 0.62] }),
    part(cylinder(0.13, 0.13, 0.3, 8), WOOD, { at: [-0.8, 0.2, 0.55] }),
  ]
  for (const [x, z] of [[0.32, 0.5], [0.58, 0.5], [0.32, 0.75], [0.58, 0.75]]) parts.push(part(cylinder(0.07, 0.07, 0.05, 8), '#26292d', { at: [x, 0.12, z], turn: [Math.PI / 2, 0, 0] }))
  for (const x of [-0.75, -0.66]) parts.push(part(cylinder(0.015, 0.015, 0.75, 4), WOOD, { at: [x, 0.42, 0.3], turn: [0.15, 0, 0] }))
  return mergeGeometries(parts)
}

// ---- Racket club ----

/** Four masts of lights at the corners. */
function floodlights(parts: Parts, x: number, z: number): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(post(sx * x, sz * z, 1.5, '#8b949c'), part(box(0.24, 0.12, 0.06), LAMP, { at: [sx * x, 1.5, sz * (z - 0.04)] }))
    }
  }
}

/** Lines, a net with posts, an umpire chair and a fence, on any colour of court. */
export function tennisGeometry(court: string, surround: string): THREE.BufferGeometry {
  const parts = [base(4, 3, surround), part(box(3, 0.02, 1.5), court, { at: [0, 0.07, 0] })]
  const line = (w: number, d: number, x: number, z: number) => parts.push(part(box(w, 0.012, d), WHITE, { at: [x, 0.086, z] }))
  for (const z of [-0.75, -0.57, 0.57, 0.75]) line(3, 0.026, 0, z)
  for (const x of [-1.5, 1.5]) line(0.026, 1.5, x, 0)
  for (const x of [-0.8, 0.8]) line(0.026, 1.14, x, 0)
  line(1.6, 0.026, 0, 0)
  net(parts, 0.85, 0.15)
  // Umpire chair.
  for (const [x, z] of [[-0.09, 1.02], [0.09, 1.02], [-0.09, 1.2], [0.09, 1.2]]) parts.push(part(box(0.025, 0.4, 0.025), WHITE, { at: [x, 0.26, z] }))
  parts.push(part(box(0.22, 0.04, 0.22), '#1f4a35', { at: [0, 0.46, 1.11] }), part(box(0.22, 0.2, 0.03), '#1f4a35', { at: [0, 0.56, 1.21] }))
  fence(parts, 1.9, 1.4, 0.5)
  floodlights(parts, 1.9, 1.4)
  return mergeGeometries(parts)
}

export function net(parts: Parts, half: number, height: number): void {
  // Strands rather than a solid sheet, so the far court shows through.
  for (let i = 0; i <= 14; i++) parts.push(part(box(0.008, height, 0.008), '#dfe6e8', { at: [0, 0.08 + height / 2, -half + (i / 14) * half * 2] }))
  for (const f of [0.35, 0.7]) parts.push(part(box(0.008, 0.008, half * 2), '#dfe6e8', { at: [0, 0.08 + height * f, 0] }))
  parts.push(part(box(0.02, 0.028, half * 2), WHITE, { at: [0, 0.08 + height, 0] }))
  for (const z of [-half, half]) parts.push(part(box(0.04, height + 0.05, 0.04), STEEL, { at: [0, 0.08 + height / 2, z] }))
}

function fence(parts: Parts, x: number, z: number, h: number): void {
  for (const px of [-x, -x / 2, 0, x / 2, x]) for (const pz of [-z, z]) parts.push(part(box(0.035, h, 0.035), '#1f4a35', { at: [px, 0.06 + h / 2, pz] }))
  for (const y of [h * 0.5, h]) {
    for (const pz of [-z, z]) parts.push(part(box(x * 2, 0.02, 0.02), '#1f4a35', { at: [0, 0.06 + y, pz] }))
    for (const px of [-x, x]) parts.push(part(box(0.02, 0.02, z * 2), '#1f4a35', { at: [px, 0.06 + y, 0] }))
  }
}

/** Blue turf in a steel frame. The panes are drawn separately so they can be see-through. */
export function padelGeometry(): THREE.BufferGeometry {
  const parts = [base(3, 2, '#c9ced2'), part(box(2.5, 0.02, 1.44), '#2467c9', { at: [0, 0.07, 0] })]
  const line = (w: number, d: number, x: number, z: number) => parts.push(part(box(w, 0.012, d), WHITE, { at: [x, 0.086, z] }))
  for (const x of [-0.87, 0.87]) line(0.026, 1.44, x, 0)
  line(1.74, 0.026, 0, 0)
  net(parts, 0.72, 0.13)
  for (const x of [-1.27, 1.27]) {
    for (const z of [-0.74, -0.37, 0, 0.37, 0.74]) parts.push(part(box(0.03, 0.5, 0.03), STEEL, { at: [x, 0.31, z] }))
    for (const y of [0.42, 0.56]) parts.push(part(box(0.025, 0.02, 1.5), STEEL, { at: [x, y, 0] }))
    // Steel mesh above the glass.
    for (let i = 0; i <= 12; i++) parts.push(part(box(0.008, 0.13, 0.008), STEEL, { at: [x, 0.49, -0.74 + i * 0.123] }))
  }
  for (const z of [-0.74, 0.74]) {
    for (const x of [-0.85, -0.42, 0.42, 0.85]) parts.push(part(box(0.03, x * x > 0.5 ? 0.5 : 0.36, 0.03), STEEL, { at: [x, x * x > 0.5 ? 0.31 : 0.24, z] }))
    for (const side of [-1, 1]) {
      parts.push(part(box(0.42, 0.02, 0.025), STEEL, { at: [side * 1.06, 0.56, z] }), part(box(0.86, 0.02, 0.025), STEEL, { at: [side * 0.43, 0.42, z] }))
      for (let i = 1; i < 7; i++) parts.push(part(box(0.008, 0.34, 0.008), STEEL, { at: [side * (0.16 + i * 0.1), 0.25, z] }))
    }
  }
  floodlights(parts, 1.36, 0.86)
  return mergeGeometries(parts)
}

/** Glass for the padel court: both back walls and the ends of the side walls. */
export function padelPanes(): THREE.BufferGeometry {
  const parts: Parts = []
  for (const x of [-1.27, 1.27]) parts.push(part(box(0.012, 0.36, 1.46), '#cfeefa', { at: [x, 0.24, 0] }))
  for (const x of [-1.06, 1.06]) for (const z of [-0.74, 0.74]) parts.push(part(box(0.42, 0.36, 0.012), '#cfeefa', { at: [x, 0.24, z] }))
  return mergeGeometries(parts)
}

export function racketclubGeometry(): THREE.BufferGeometry {
  const parts = [
    base(3, 2, '#d9cdb6'),
    part(box(2.5, 0.75, 0.95), '#fdf8ee', { at: [0, 0.44, -0.4] }),
    part(hipRoof(2.8, 1.3, 0.42, 1.7), '#44594d', { at: [0, 0.82, -0.4] }),
    part(box(0.36, 0.56, 0.05), '#7a4a2b', { at: [0, 0.35, 0.09] }),
    part(box(1.1, 0.2, 0.05), '#f2b632', { at: [0, 0.74, 0.12] }),
    // Pro bench under an awning.
    part(box(2.6, 0.05, 0.42), WHITE, { at: [0, 0.88, 0.28], turn: [0.25, 0, 0] }),
  ]
  windows(parts, [-0.95, -0.5, 0.5, 0.95], [0.46], 0.08, -0.88, 0.32, 0.36)
  table(parts, -0.6, 0.65, '#1f6b4a')
  table(parts, 0.6, 0.65, '#1f6b4a')
  // Crossed rackets on the wall.
  for (const s of [-1, 1]) {
    parts.push(part(new THREE.TorusGeometry(0.075, 0.014, 5, 12), '#d8463c', { at: [s * 0.08, 0.98, 0.14] }), part(box(0.02, 0.16, 0.02), WOOD, { at: [s * -0.02, 0.85, 0.14], turn: [0, 0, s * -0.5] }))
  }
  return mergeGeometries(parts)
}

// ---- Beach ----

export function cabanaGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    part(box(1.8, 0.06, 0.8), '#c49a62', { at: [0, 0, 0] }),
    part(hipRoof(1.85, 0.85, 0.24, 0.9), WHITE, { at: [0, 0.78, -0.02] }),
    part(box(1.75, 0.6, 0.03), '#8fd3e0', { at: [0, 0.45, -0.38] }),
  ]
  for (const x of [-0.85, 0, 0.85]) parts.push(post(x, -0.36, 0.8, '#f4ecd8'), post(x, 0.34, 0.8, '#f4ecd8'))
  for (let i = 0; i < 6; i++) if (i % 2) parts.push(part(box(0.3, 0.6, 0.035), WHITE, { at: [-0.73 + i * 0.292, 0.45, -0.38] }))
  lounger(parts, -0.45, 0.1, '#ff8c42')
  lounger(parts, 0.45, 0.1, '#ff8c42')
  parts.push(part(cylinder(0.09, 0.09, 0.14, 8), WOOD, { at: [0, 0.1, 0.12] }), part(cylinder(0.025, 0.02, 0.08, 5), '#ff5d73', { at: [0, 0.21, 0.12] }))
  return mergeGeometries(parts)
}

export function volleyballGeometry(): THREE.BufferGeometry {
  const parts: Parts = []
  for (const z of [-0.8, 0.8]) parts.push(part(box(2.5, 0.02, 0.035), '#2f6fd0', { at: [0, 0.03, z] }))
  for (const x of [-1.25, 1.25]) parts.push(part(box(0.035, 0.02, 1.6), '#2f6fd0', { at: [x, 0.03, 0] }))
  for (const z of [-0.88, 0.88]) parts.push(part(cylinder(0.035, 0.035, 0.85, 6), '#f2b632', { at: [0, 0.42, z] }))
  for (let i = 0; i <= 10; i++) parts.push(part(box(0.008, 0.26, 0.008), WHITE, { at: [0, 0.66, -0.85 + i * 0.17] }))
  for (const y of [0.54, 0.66, 0.79]) parts.push(part(box(0.014, y > 0.7 ? 0.03 : 0.01, 1.76), y > 0.7 ? '#ffe14d' : WHITE, { at: [0, y, 0] }))
  return mergeGeometries(parts)
}

export function watershackGeometry(): THREE.BufferGeometry {
  const parts = [
    base(2, 2, '#c49a62'),
    part(box(1.1, 0.7, 0.8), '#35b8c9', { at: [-0.25, 0.42, -0.4] }),
    part(hipRoof(1.5, 1.2, 0.42, 0.6), '#8a8f88', { at: [-0.25, 0.78, -0.4] }),
    part(box(0.7, 0.3, 0.05), GLASS, { at: [-0.25, 0.5, 0.01] }),
    part(box(0.85, 0.05, 0.22), WHITE, { at: [-0.25, 0.33, 0.1] }),
  ]
  // Boards on a rack.
  for (const [i, color] of ['#ff5d73', '#ffffff', '#ff8c42', '#58c46a'].entries()) parts.push(part(new THREE.CapsuleGeometry(0.08, 0.62, 3, 8), color, { at: [0.5 + i * 0.13, 0.5, -0.5], turn: [0.15, 0, 0] }))
  // A jet ski on the hard.
  parts.push(part(box(0.5, 0.12, 0.22), '#d8463c', { at: [0.45, 0.16, 0.5] }), part(box(0.24, 0.1, 0.16), '#26292d', { at: [0.38, 0.27, 0.5] }), part(box(0.05, 0.14, 0.2), WHITE, { at: [0.58, 0.29, 0.5] }))
  parts.push(post(-0.8, 0.75, 1.1, '#f4ecd8'), part(box(0.34, 0.2, 0.02), '#ff5d73', { at: [-0.62, 1, 0.75] }))
  return mergeGeometries(parts)
}

/** Red buoy to port, green to starboard. Ride between them. */
export function slalomGeometry(): THREE.BufferGeometry {
  const parts: Parts = []
  for (const [x, color] of [[-1.3, '#e63946'], [1.3, '#2fa84f']] as const) {
    parts.push(part(cylinder(0.2, 0.16, 0.2, 10), color, { at: [x, 0.05, 0] }), part(cone(0.17, 0.62, 10), color, { at: [x, 0.44, 0] }), part(cylinder(0.105, 0.13, 0.1, 10), WHITE, { at: [x, 0.4, 0] }))
  }
  return mergeGeometries(parts)
}

/** Rises toward the back, north. Ride up it from the front. */
export function rampGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  const [w, d, h] = [0.44, 0.95, 0.55]
  const a = [-w, 0.02, d]
  const b = [w, 0.02, d]
  const c = [w, h, -d]
  const e = [-w, h, -d]
  const c0 = [w, -0.1, -d]
  const e0 = [-w, -0.1, -d]
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, e, b, c0, c, a, e, e0, c, c0, e0, c, e0, e].flat(), 3))
  g.computeVertexNormals()
  const parts = [part(g, '#ffd23f')]
  for (const z of [0.55, 0.1, -0.35]) parts.push(part(box(0.86, 0.02, 0.14), '#e4572e', { at: [0, 0.035 + ((d - z) / (2 * d)) * (h - 0.02), z], turn: [Math.atan2(h, 2 * d), 0, 0] }))
  for (const x of [-0.4, 0.4]) parts.push(part(cylinder(0.09, 0.09, 1.8, 6), WHITE, { at: [x, 0, 0], turn: [Math.PI / 2, 0, 0] }))
  return mergeGeometries(parts)
}

// ---- Hunting ----

export function lodgeGeometry(): THREE.BufferGeometry {
  const parts = [
    base(4, 3, '#8d8478'),
    part(hipRoof(3.7, 2.1, 0.95, 2.6), '#4b4a42', { at: [0, 0.98, -0.45] }),
    part(box(0.5, 1.7, 0.4), '#8d8478', { at: [1.35, 0.95, -1.1] }),
    part(box(0.42, 0.62, 0.05), '#5a371d', { at: [0, 0.36, 0.22] }),
    part(hipRoof(1.4, 0.95, 0.4, 0.3), '#55544b', { at: [0, 0.86, 0.55] }),
    part(box(3.2, 0.05, 0.75), PALE_LOG, { at: [0, 0.08, 0.6] }),
  ]
  // Stacked log walls.
  for (let i = 0; i < 6; i++) {
    const y = 0.15 + i * 0.15
    parts.push(part(box(3.2, 0.14, 1.55), i % 2 ? LOG : PALE_LOG, { at: [0, y, -0.45] }))
    for (const x of [-1.62, 1.62]) parts.push(part(box(0.08, 0.1, 1.7), i % 2 ? PALE_LOG : LOG, { at: [x, y, -0.45] }))
  }
  windows(parts, [-1.1, -0.6, 0.6, 1.1], [0.55], 0.34, -1.24, 0.3, 0.34)
  for (const x of [-0.55, 0.55]) parts.push(post(x, 0.9, 0.88, LOG))
  // Antlers over the door, an outfitter's sign and a wood pile.
  for (const s of [-1, 1]) {
    parts.push(part(box(0.03, 0.26, 0.03), CREAM, { at: [s * 0.12, 0.98, 1.02], turn: [0, 0, s * -0.7] }), part(box(0.02, 0.13, 0.02), CREAM, { at: [s * 0.2, 1.04, 1.02], turn: [0, 0, s * 0.3] }))
  }
  parts.push(part(box(0.7, 0.24, 0.05), '#f2b632', { at: [-1.35, 0.72, 0.4] }), part(box(0.1, 0.15, 0.1), LAMP, { at: [0.35, 0.72, 0.9] }))
  for (let i = 0; i < 6; i++) parts.push(part(cylinder(0.07, 0.07, 0.45, 6), i % 2 ? LOG : PALE_LOG, { at: [1.4 + (i % 3) * 0.13, 0.14 + Math.floor(i / 3) * 0.12, 0.65], turn: [Math.PI / 2, 0, 0] }))
  return mergeGeometries(parts)
}

/** Ladder, platform and rail, with the open side to the south. */
export function treestandGeometry(): THREE.BufferGeometry {
  const parts: Parts = [part(box(0.8, 0.06, 0.8), PALE_LOG, { at: [0, 1.5, 0] }), part(box(0.28, 0.05, 0.24), '#3f5a45', { at: [0, 1.72, -0.15] })]
  for (const x of [-0.36, 0.36]) for (const z of [-0.36, 0.36]) parts.push(part(box(0.06, 2, 0.06), LOG, { at: [x, 1, z] }))
  for (const x of [-0.36, 0.36]) parts.push(part(box(0.04, 0.04, 0.76), LOG, { at: [x, 1.85, 0] }), part(box(0.03, 0.3, 0.72), '#5f7a3a', { at: [x, 1.68, 0] }))
  parts.push(part(box(0.76, 0.04, 0.04), LOG, { at: [0, 1.85, 0.36] }), part(box(0.72, 0.24, 0.03), '#5f7a3a', { at: [0, 1.66, 0.36] }))
  parts.push(part(hipRoof(1, 1, 0.3, 0.1), '#55544b', { at: [0, 1.98, 0] }))
  for (let i = 0; i < 6; i++) parts.push(part(box(0.3, 0.03, 0.04), PALE_LOG, { at: [0, 0.2 + i * 0.24, -0.42] }))
  for (const x of [-0.15, 0.15]) parts.push(part(box(0.03, 1.5, 0.03), LOG, { at: [x, 0.75, -0.42] }))
  return mergeGeometries(parts)
}

export function duckblindGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    part(box(1.8, 0.07, 0.8), PALE_LOG, { at: [0, 0.14, 0] }),
    part(box(1.8, 0.04, 0.4), '#b79a55', { at: [0, 0.9, -0.2], turn: [-0.2, 0, 0] }),
    part(box(1.4, 0.05, 0.18), WOOD, { at: [0, 0.32, -0.15] }),
  ]
  for (const x of [-0.85, 0.85]) for (const z of [-0.35, 0.35]) parts.push(part(box(0.06, z < 0 ? 1.4 : 1.1, 0.06), LOG, { at: [x, z < 0 ? 0.25 : 0.05, z] }))
  // Reeds along every wall, lower at the front to shoot over.
  for (let i = 0; i < 26; i++) {
    const along = -0.9 + (i % 13) * 0.15
    const front = i < 13
    const h = (front ? 0.42 : 0.72) + (i % 3) * 0.06
    parts.push(part(box(0.12, h, 0.04), i % 2 ? '#a8a04a' : '#8f9a45', { at: [along, 0.12 + h / 2, front ? 0.4 : -0.4], turn: [0, 0, ((i % 5) - 2) * 0.05] }))
  }
  return mergeGeometries(parts)
}

export function claysGeometry(): THREE.BufferGeometry {
  const parts: Parts = [
    base(2, 2, '#b9ab94'),
    // Shooting cage at the back, thrower at the front.
    part(box(1.1, 0.04, 0.7), PALE_LOG, { at: [0, 0.09, -0.4] }),
    part(hipRoof(1.35, 0.95, 0.3, 0.6), '#7a5a40', { at: [0, 1.05, -0.4] }),
    part(box(1, 0.06, 0.12), WOOD, { at: [0, 0.42, -0.08] }),
    part(box(0.36, 0.3, 0.3), '#4a6a50', { at: [0.65, 0.2, 0.65] }),
    part(cylinder(0.03, 0.03, 0.34, 6), STEEL, { at: [0.65, 0.42, 0.65], turn: [0.7, 0, 0] }),
    part(cylinder(0.1, 0.1, 0.03, 10), '#ff6b1f', { at: [0.65, 0.54, 0.76], turn: [0.7, 0, 0] }),
  ]
  for (const x of [-0.52, 0.52]) for (const z of [-0.72, -0.08]) parts.push(post(x, z, 1.06, LOG))
  for (let i = 0; i < 4; i++) parts.push(part(cylinder(0.09, 0.09, 0.03, 10), '#ff6b1f', { at: [-0.7, 0.09 + i * 0.035, 0.6] }))
  return mergeGeometries(parts)
}

export function feederGeometry(): THREE.BufferGeometry {
  const parts: Parts = [part(cylinder(0.2, 0.2, 0.42, 10), '#5f7a3a', { at: [0, 0.78, 0] }), part(cone(0.27, 0.2, 10), '#46505a', { at: [0, 1.09, 0] }), part(cone(0.2, 0.2, 10), '#8b949c', { at: [0, 0.48, 0], turn: [Math.PI, 0, 0] })]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    parts.push(part(cylinder(0.02, 0.02, 0.75, 5), STEEL, { at: [Math.cos(a) * 0.24, 0.34, Math.sin(a) * 0.24], turn: [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2] }))
  }
  for (let i = 0; i < 9; i++) parts.push(part(ball(0.035), '#e0b350', { at: [Math.cos(i * 2.4) * 0.09 * Math.sqrt(i), 0.03, Math.sin(i * 2.4) * 0.09 * Math.sqrt(i)] }))
  return mergeGeometries(parts)
}

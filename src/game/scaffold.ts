import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { STEEL, box, cylinder, part } from './modelParts'
import type { Parts } from './modelParts'

const LIFT = 0.42

/** Poles, planks, braces and a pile of materials around a building site, in the building's own space. */
export function scaffoldGeometry(w: number, d: number, height: number): THREE.BufferGeometry {
  const parts: Parts = []
  const [x, z] = [w / 2 - 0.12, d / 2 - 0.12]
  const levels = Math.max(1, Math.ceil(height / LIFT))
  const top = levels * LIFT + 0.18
  const side = (length: number, at: (t: number) => [number, number], along: boolean) => {
    const bays = Math.max(1, Math.round(length / 0.75))
    for (let i = 0; i <= bays; i++) {
      const [px, pz] = at(-length / 2 + (i / bays) * length)
      parts.push(part(cylinder(0.014, 0.014, top, 6), '#9aa0a3', { at: [px, top / 2, pz] }))
    }
    for (let l = 1; l <= levels; l++) {
      const [px, pz] = at(0)
      const y = l * LIFT
      parts.push(part(along ? box(length, 0.02, 0.17) : box(0.17, 0.02, length), '#a9854f', { at: [px, y, pz] }))
      if (l < levels || levels === 1) parts.push(part(along ? box(length, 0.012, 0.012) : box(0.012, 0.012, length), '#9aa0a3', { at: [px, y + 0.17, pz] }))
    }
    // One diagonal brace on every side.
    const rise = Math.min(top, length)
    const lean = Math.atan2(rise, length)
    const [px, pz] = at(0)
    parts.push(part(box(Math.hypot(length, rise), 0.012, 0.012), '#9aa0a3', { at: [0, 0, 0], turn: [0, 0, lean] }).rotateY(along ? 0 : Math.PI / 2).translate(px, rise / 2, pz))
  }
  side(2 * x, (t) => [t, z], true)
  side(2 * x, (t) => [t, -z], true)
  side(2 * z, (t) => [x, t], false)
  side(2 * z, (t) => [-x, t], false)
  // Green netting on the back, a ladder, bricks, timber and a cement mixer.
  parts.push(part(box(2 * x, top * 0.62, 0.006), '#3f6b57', { at: [0, top * 0.55, -z - 0.02] }))
  for (const s of [-0.05, 0.05]) parts.push(part(box(0.012, 0.95, 0.012), STEEL, { at: [0, 0, 0], turn: [-0.22, 0, 0] }).translate(x * 0.4 + s, 0.45, z + 0.08))
  for (let i = 0; i < 7; i++) parts.push(part(box(0.1, 0.01, 0.01), STEEL, { at: [x * 0.4, 0.08 + i * 0.13, z + 0.175 - i * 0.029] }))
  parts.push(part(box(0.32, 0.16, 0.2), '#a4543a', { at: [-x * 0.55, 0.12, z * 0.55] }))
  for (let i = 0; i < 4; i++) parts.push(part(box(0.75, 0.025, 0.05), '#b98f55', { at: [x * 0.35, 0.07 + (i % 2) * 0.026, z * 0.4 + i * 0.045] }))
  parts.push(part(cylinder(0.07, 0.12, 0.2, 14), '#d08a2e', { at: [-x * 0.1, 0.24, z * 0.6], turn: [0.7, 0, 0] }), part(box(0.05, 0.16, 0.16), STEEL, { at: [-x * 0.1, 0.12, z * 0.6] }))
  return mergeGeometries(parts)
}

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rod } from './organic'
import type { TileRect } from './types'

const COLORS = ['#c8402f', '#f2ede0', '#2c5a8c', '#e0b040', '#2f6b4a']
const HEIGHT = 0.95

/** Two triangles that make a flat patch with a colour. */
function cloth(points: THREE.Vector3[], color: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry().setFromPoints(points)
  g.computeVertexNormals()
  const c = new THREE.Color(color)
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(points.flatMap(() => c.toArray())), 3))
  return g
}

/** Poles at the corners of each area, strings of pennants between them, and a tall banner at the front. */
export function buntingGeometry(areas: TileRect[], heightAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const top = (x: number, z: number) => Math.max(0, heightAt(x, z))
  for (const { x, z, w, d } of areas) {
    const m = 0.25
    const corners = [[x - m, z - m], [x + w + m, z - m], [x + w + m, z + d + m], [x - m, z + d + m]]
    corners.forEach(([ax, az], i) => {
      const y = top(ax, az)
      parts.push(rod(0.016, 0.02, HEIGHT, [ax, y + HEIGHT / 2, az], '#e9e4d6', [0, 0, 0], 8))
      const [bx, bz] = corners[(i + 1) % 4]
      const yb = top(bx, bz)
      const length = Math.hypot(bx - ax, bz - az)
      const count = Math.max(4, Math.round(length / 0.17))
      const at = (t: number) => new THREE.Vector3(ax + (bx - ax) * t, y + (yb - y) * t + HEIGHT - 0.03 - Math.sin(Math.PI * t) * Math.min(0.28, length * 0.06), az + (bz - az) * t)
      for (let k = 0; k < count; k++) {
        const [p, q] = [at((k + 0.1) / count), at((k + 0.9) / count)]
        parts.push(cloth([p, q, p.clone().lerp(q, 0.5).add(new THREE.Vector3(0, -0.15, 0))], COLORS[k % COLORS.length]))
      }
    })
    // Tall feather banners either side of the front.
    for (const bx of [x + w * 0.25, x + w * 0.75]) {
      const bz = z + d + m
      const y = top(bx, bz)
      parts.push(rod(0.014, 0.018, 1.6, [bx, y + 0.8, bz], '#e9e4d6', [0, 0, 0], 8))
      const [a, b, c, e] = [[0.02, 0.45], [0.3, 0.55], [0.26, 1.5], [0.02, 1.6]].map(([u, v]) => new THREE.Vector3(bx + u, y + v, bz))
      parts.push(cloth([a, b, c, a, c, e], bx < x + w / 2 ? '#1f5a41' : '#c8402f'))
    }
  }
  return mergeGeometries(parts)
}

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { night } from './modelParts'

/** Smooth shapes for animals, vehicles and gear, which would look wrong as flat facets. */
type Point = [number, number, number]
type Paint = string | ((p: THREE.Vector3, up: number) => THREE.Color)

function paint(g: THREE.BufferGeometry, color: Paint): THREE.BufferGeometry {
  const pos = g.getAttribute('position')
  const normal = g.getAttribute('normal')
  const colors = new Float32Array(pos.count * 3)
  const plain = typeof color === 'string' ? new THREE.Color(color) : null
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) (plain ?? (color as (p: THREE.Vector3, up: number) => THREE.Color)(v.fromBufferAttribute(pos, i), normal.getY(i))).toArray(colors, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.deleteAttribute('uv')
  return g
}

/** A tube through points, each with half its width and half its height. Ends are rounded off. */
export function tube(points: Point[], sizes: [number, number][], color: Paint, sides = 12, smooth = 3): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  const steps = (points.length - 1) * smooth
  const position: number[] = []
  const index: number[] = []
  const across = new THREE.Vector3()
  const up = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const f = (i / steps) * (points.length - 1)
    const k = Math.min(points.length - 2, Math.floor(f))
    const t = f - k
    const ease = t * t * (3 - 2 * t)
    const at = curve.getPoint(i / steps)
    const along = curve.getTangent(i / steps)
    // Keep the width level.
    across.set(0, 0, 1).addScaledVector(along, -along.z)
    if (across.lengthSq() < 0.05) across.set(1, 0, 0).addScaledVector(along, -along.x)
    across.normalize()
    up.crossVectors(across, along)
    const end = i === 0 || i === steps ? 0.35 : 1
    const w = (sizes[k][0] + (sizes[k + 1][0] - sizes[k][0]) * ease) * end
    const h = (sizes[k][1] + (sizes[k + 1][1] - sizes[k][1]) * ease) * end
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2
      position.push(...at.clone().addScaledVector(across, Math.cos(a) * w).addScaledVector(up, Math.sin(a) * h).toArray())
      if (i < steps) {
        const [p, q] = [i * sides + s, i * sides + ((s + 1) % sides)]
        index.push(p, p + sides, q, q, p + sides, q + sides)
      }
    }
  }
  for (const [ring, flip] of [[0, false], [steps, true]] as const) {
    const c = position.length / 3
    position.push(...curve.getPoint(ring / steps).toArray())
    for (let s = 0; s < sides; s++) {
      const [p, q] = [ring * sides + s, ring * sides + ((s + 1) % sides)]
      index.push(c, flip ? q : p, flip ? p : q)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return paint(g, color).toNonIndexed()
}

export function blob(radius: Point, at: Point, color: Paint, turn: Point = [0, 0, 0]): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(1, 16, 12).scale(...radius).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at), color).toNonIndexed()
}

/** A box with soft edges. */
export function slab(size: Point, at: Point, color: Paint, round = 0.015, turn: Point = [0, 0, 0]): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(...size, 2, Math.min(round, Math.min(...size) * 0.49))
  const out = paint(g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at), color)
  return out.index ? out.toNonIndexed() : out
}

export function rod(top: number, bottom: number, length: number, at: Point, color: Paint, turn: Point = [0, 0, 0], sides = 16): THREE.BufferGeometry {
  return paint(new THREE.CylinderGeometry(top, bottom, length, sides).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at), color).toNonIndexed()
}

export function ringOf(radius: number, thick: number, at: Point, color: Paint, scale: Point = [1, 1, 1], turn: Point = [0, 0, 0]): THREE.BufferGeometry {
  return paint(new THREE.TorusGeometry(radius, thick, 8, 28).scale(...scale).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at), color).toNonIndexed()
}

/** Smooth shading, with a fine grain on fur and feathers. Shiny for paint and metal. */
export function smoothMaterial(kind: 'coat' | 'paint'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'coat' ? 0.9 : 0.35 })
  material.customProgramCacheKey = () => `smooth-${kind}`
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; uniform float uNight;')
      .replace('#include <color_fragment>', kind === 'coat'
        ? `#include <color_fragment>
{ vec3 q = vLocal * vec3(240.0, 420.0, 420.0); float n = sin(q.x + sin(q.y * 0.7) * 2.0) * sin(q.y * 0.9 + sin(q.z) * 1.5); diffuseColor.rgb *= 1.0 + 0.13 * n * (1.0 - smoothstep(0.002, 0.008, fwidth(vLocal.x) + fwidth(vLocal.y))); }`
        : '#include <color_fragment>')
      // Paint picks up the sky.
      .replace('#include <emissivemap_fragment>', kind === 'paint'
        ? 'totalEmissiveRadiance += vec3(0.32, 0.45, 0.56) * (0.04 + 0.5 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0)) * max(0.0, normal.y * 0.5 + 0.5) * (1.0 - uNight * 0.9);'
        : '#include <emissivemap_fragment>')
  }
  return material
}

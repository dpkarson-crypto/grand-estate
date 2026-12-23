import * as THREE from 'three'

/** Building blocks for low-poly models. Each part is a geometry with one baked vertex colour. */


type Transform = { at?: [number, number, number]; turn?: [number, number, number] }

export function part(source: THREE.BufferGeometry, color: string, { at = [0, 0, 0], turn = [0, 0, 0] }: Transform = {}): THREE.BufferGeometry {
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

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
export const cylinder = (top: number, bottom: number, h: number, sides: number) => new THREE.CylinderGeometry(top, bottom, h, sides)
export const cone = (r: number, h: number, sides: number) => new THREE.ConeGeometry(r, h, sides)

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
export const post = (x: number, z: number, h: number, color = WHITE) => part(box(0.07, h, 0.07), color, { at: [x, h / 2, z] })

/** Rows of windows on the front and back walls of a block. */
export function windows(parts: Parts, xs: number[], ys: number[], front: number, back: number, w = 0.3, h = 0.32): void {
  for (const x of xs) for (const y of ys) for (const z of [front, back]) parts.push(part(box(w, h, 0.05), GLASS, { at: [x, y, z] }))
}

export function umbrella(parts: Parts, x: number, z: number, color: string): void {
  parts.push(post(x, z, 0.55, '#f4ecd8'), part(cone(0.36, 0.18, 8), color, { at: [x, 0.6, z] }))
}

export function table(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(cylinder(0.17, 0.17, 0.04, 8), WHITE, { at: [x, 0.27, z] }))
  for (const s of [-0.27, 0.27]) parts.push(part(box(0.12, 0.16, 0.14), WOOD, { at: [x + s, 0.14, z] }))
  umbrella(parts, x, z, color)
}

export function lounger(parts: Parts, x: number, z: number, color: string): void {
  parts.push(part(box(0.2, 0.06, 0.42), color, { at: [x, 0.14, z] }), part(box(0.2, 0.05, 0.18), WHITE, { at: [x, 0.2, z - 0.22], turn: [0.7, 0, 0] }))
}


/** 0 by day and 1 at night. Shared by every material that glows. */
export const night = { value: 0 }

/** Lambert material for baked models. Windows and lamps light up as night falls. */
export function modelMaterial(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const rgb = (hex: string) => new THREE.Color(hex).toArray().map((n) => n.toFixed(4)).join(', ')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace(
        '#include <emissivemap_fragment>',
        `float pane = 1.0 - smoothstep(0.01, 0.03, distance(vColor.rgb, vec3(${rgb(GLASS)})));
float bulb = 1.0 - smoothstep(0.01, 0.03, distance(vColor.rgb, vec3(${rgb(LAMP)})));
totalEmissiveRadiance += uNight * (pane * vec3(1.0, 0.62, 0.22) + bulb * vec3(1.3, 1.0, 0.55));`,
      )
  }
  return material
}

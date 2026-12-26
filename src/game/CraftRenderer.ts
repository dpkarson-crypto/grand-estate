import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { night } from './modelParts'
import { blob, rod, slab, smoothMaterial, tube } from './organic'
import type { Craft, PortType } from './Transport'

/** The planes and ferries that bring guests. Both face +x. */

const WHITE = '#f4f5f2'
const GREEN = '#1f6b4a'
const NAVY = '#1c3a5c'
const GOLD = '#d9a92c'
const GLASS = '#1c262d'
const DARK = '#22262a'
const METAL = '#a9afb5'
const pair = (f: (s: number) => THREE.BufferGeometry[]) => [...f(-1), ...f(1)]
const rows = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1))

/** A flat shape seen from the side, with some thickness. */
function fin(points: [number, number][], thick: number, color: string, z = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 })
  g.translate(0, 0, z - thick / 2).deleteAttribute('uv')
  const c = new THREE.Color(color)
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3))
  return g
}
/** The same, seen from above. */
const plan = (points: [number, number][], thick: number, color: string, y: number) => fin(points, thick, color).rotateX(Math.PI / 2).translate(0, y, 0)

const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => {
  const flat = g.index ? g.toNonIndexed() : g
  for (const name of Object.keys(flat.attributes)) if (!['position', 'normal', 'color'].includes(name)) flat.deleteAttribute(name)
  return flat
}))

/** A high-winged plane with two propellers. */
function plane(): THREE.BufferGeometry {
  const y = 0.46
  return join([
    tube([[1.95, y - 0.09, 0], [1.72, y - 0.05, 0], [1.35, y, 0], [0.6, y + 0.02, 0], [-0.7, y + 0.02, 0], [-1.35, y + 0.1, 0], [-1.95, y + 0.22, 0]], [[0.05, 0.05], [0.16, 0.15], [0.26, 0.27], [0.28, 0.3], [0.28, 0.3], [0.17, 0.18], [0.04, 0.06]], (p) => new THREE.Color(p.y < y - 0.1 ? '#d5d9db' : WHITE), 20, 5),
    // A stripe and a row of windows down each side, the windscreen and the door.
    ...pair((s) => [slab([2.3, 0.035, 0.02], [0.05, y - 0.075, s * 0.275], GREEN, 0.006), slab([2.2, 0.012, 0.02], [0.05, y - 0.108, s * 0.273], GOLD, 0.004), ...rows(7, -0.65, 0.85).map((x) => slab([0.095, 0.095, 0.02], [x, y + 0.085, s * 0.271], GLASS, 0.03))]),
    slab([0.2, 0.12, 0.34], [1.42, y + 0.15, 0], GLASS, 0.05, [0, 0, -0.55]), slab([0.17, 0.3, 0.012], [-0.92, y - 0.02, 0.262], '#e2e4e2', 0.004),
    // Wings, engines and their fairings.
    plan([[0.42, 0], [0.32, 2.1], [0.18, 2.2], [-0.02, 2.2], [-0.12, 2.1], [-0.24, 0], [-0.12, -2.1], [-0.02, -2.2], [0.18, -2.2], [0.32, -2.1]], 0.035, WHITE, y + 0.34),
    slab([0.72, 0.08, 0.36], [0.08, y + 0.3, 0], WHITE, 0.035),
    ...pair((s) => [
      tube([[0.78, y + 0.26, s * 0.78], [0.6, y + 0.26, s * 0.78], [0.1, y + 0.27, s * 0.78], [-0.4, y + 0.3, s * 0.78]], [[0.06, 0.07], [0.1, 0.12], [0.1, 0.12], [0.03, 0.04]], WHITE, 14), slab([0.16, 0.022, 0.215], [0.42, y + 0.26, s * 0.78], GREEN, 0.008),
      // Wheels.
      rod(0.075, 0.075, 0.05, [-0.12, 0.075, s * 0.3], DARK, [Math.PI / 2, 0, 0]), rod(0.035, 0.035, 0.055, [-0.12, 0.075, s * 0.3], METAL, [Math.PI / 2, 0, 0], 10), rod(0.016, 0.016, 0.24, [-0.12, 0.17, s * 0.27], METAL, [s * 0.25, 0, 0], 8),
      slab([0.3, 0.09, 0.1], [-0.12, y - 0.24, s * 0.22], '#d5d9db', 0.04),
    ]),
    rod(0.06, 0.06, 0.045, [1.4, 0.06, 0], DARK, [Math.PI / 2, 0, 0]), rod(0.014, 0.014, 0.22, [1.4, 0.15, 0], METAL, [0, 0, 0], 8),
    // The tail.
    fin([[-1.2, y + 0.2], [-1.62, y + 0.92], [-1.95, y + 0.94], [-1.86, y + 0.2]], 0.03, GREEN), fin([[-1.5, y + 0.52], [-1.58, y + 0.64], [-1.915, y + 0.64], [-1.9, y + 0.52]], 0.034, GOLD),
    plan([[-1.5, 0], [-1.68, 0.78], [-1.94, 0.78], [-1.92, 0], [-1.94, -0.78], [-1.68, -0.78]], 0.022, WHITE, y + 0.95),
    blob([0.02, 0.02, 0.02], [0.1, y + 0.335, -2.21], '#30c060'), blob([0.02, 0.02, 0.02], [0.1, y + 0.335, 2.21], '#e03020'),
  ])
}

/** A car ferry with a bow and a wheelhouse at each end. */
function ferry(): THREE.BufferGeometry {
  const deck: [number, number][] = [[2.9, 0.42], [2.5, 0.82], [1.9, 0.98], [-1.9, 0.98], [-2.5, 0.82], [-2.9, 0.42], [-2.9, -0.42], [-2.5, -0.82], [-1.9, -0.98], [1.9, -0.98], [2.5, -0.82], [2.9, -0.42]]
  const low = deck.map(([x, z]): [number, number] => [x * 0.94, z * 0.9])
  return join([
    plan(low, 0.34, '#7a2a22', -0.08), plan(deck, 0.24, NAVY, 0.2), plan(deck.map(([x, z]) => [x * 1.005, z * 1.01]), 0.035, WHITE, 0.33), plan(deck.map(([x, z]) => [x * 0.985, z * 0.97]), 0.02, '#5d6a63', 0.365),
    // The saloon, with glass all round, a promenade deck above it and rails.
    slab([3.5, 0.44, 1.56], [0, 0.6, 0], WHITE, 0.03), ...pair((s) => rows(11, -1.52, 1.52).map((x) => slab([0.23, 0.2, 0.02], [x, 0.63, s * 0.782], GLASS, 0.02))), ...pair((s) => rows(4, -0.54, 0.54).map((z) => slab([0.02, 0.2, 0.24], [s * 1.752, 0.63, z], GLASS, 0.02))),
    slab([3.9, 0.05, 1.86], [0, 0.85, 0], '#e9e6da', 0.015), slab([3.86, 0.03, 1.82], [0, 0.884, 0], '#8a6a48', 0.01),
    ...pair((s) => [slab([3.84, 0.016, 0.016], [0, 1.1, s * 0.9], WHITE, 0.005), slab([3.84, 0.01, 0.01], [0, 1, s * 0.9], WHITE, 0.004), ...rows(14, -1.9, 1.9).map((x) => rod(0.008, 0.008, 0.22, [x, 1, s * 0.9], WHITE, [0, 0, 0], 5))]),
    ...pair((s) => [slab([0.016, 0.016, 1.8], [s * 1.92, 1.1, 0], WHITE, 0.005), slab([0.01, 0.01, 1.8], [s * 1.92, 1, 0], WHITE, 0.004)]),
    // A wheelhouse at each end, and the funnel between.
    ...pair((s) => [slab([0.62, 0.34, 0.86], [s * 1.25, 1.07, 0], WHITE, 0.03), slab([0.66, 0.15, 0.9], [s * 1.25, 1.12, 0], GLASS, 0.02), slab([0.78, 0.04, 1.02], [s * 1.25, 1.26, 0], GREEN, 0.014), rod(0.01, 0.014, 0.42, [s * 1.25, 1.48, 0], METAL, [0, 0, 0], 6), slab([0.02, 0.03, 0.3], [s * 1.25, 1.56, 0], WHITE, 0.006)]),
    rod(0.17, 0.2, 0.5, [0, 1.14, 0], GREEN), rod(0.178, 0.178, 0.09, [0, 1.27, 0], GOLD), rod(0.17, 0.17, 0.05, [0, 1.4, 0], DARK),
    // Benches in the open, liferings and boats in their davits.
    ...pair((s) => rows(3, 0.4, 0.8).map((x) => slab([0.07, 0.07, 0.8], [s * x, 0.94, 0], '#8a5c33', 0.01))),
    ...pair((s) => [tube([[-0.42, 1.02, s * 0.78], [-0.2, 0.98, s * 0.78], [0.2, 0.98, s * 0.78], [0.42, 1.02, s * 0.78]], [[0.02, 0.03], [0.08, 0.07], [0.08, 0.07], [0.02, 0.03]], '#e8652a', 10)]),
    // Ramps drawn up at the bows.
    ...pair((s) => [slab([0.05, 0.4, 0.72], [s * 2.72, 0.52, 0], METAL, 0.012, [0, 0, s * 0.25]), slab([0.6, 0.12, 0.03], [s * 2.35, 0.43, 0.8], WHITE, 0.01, [0, s * 0.45, 0]), slab([0.6, 0.12, 0.03], [s * 2.35, 0.43, -0.8], WHITE, 0.01, [0, -s * 0.45, 0])]),
  ])
}

const LIGHTS: Record<PortType, () => THREE.BufferGeometry> = {
  airport: () => join([blob([0.03, 0.03, 0.03], [1.93, 0.37, 0], '#fff3cf'), ...pair((s) => rows(7, -0.65, 0.85).map((x) => slab([0.07, 0.07, 0.008], [x, 0.545, s * 0.284], '#ffd98a', 0.02)))]),
  ferryport: () => join([...pair((s) => rows(11, -1.52, 1.52).map((x) => slab([0.2, 0.17, 0.008], [x, 0.63, s * 0.796], '#ffd98a', 0.01))), ...pair((s) => [blob([0.035, 0.035, 0.035], [s * 1.25, 1.7, 0], '#fff3cf')])]),
}

interface Shape {
  root: THREE.Group
  props: THREE.Object3D[]
  lights: THREE.Mesh
}

export class CraftRenderer {
  readonly group = new THREE.Group()
  private readonly paint = smoothMaterial('paint')
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true })
  private readonly blur = new THREE.MeshBasicMaterial({ color: '#3a3f44', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
  private readonly bodies = new Map<PortType, THREE.BufferGeometry>()
  private readonly shapes = new Map<number, Shape>()

  private build(type: PortType): Shape {
    if (!this.bodies.has(type)) this.bodies.set(type, type === 'airport' ? plane() : ferry())
    const root = new THREE.Group()
    const body = new THREE.Mesh(this.bodies.get(type), this.paint)
    body.castShadow = body.receiveShadow = true
    const lights = new THREE.Mesh(LIGHTS[type](), this.glow)
    root.add(body, lights)
    const props = type === 'airport' ? [-1, 1].map((s) => {
      const prop = new THREE.Group()
      prop.position.set(0.8, 0.72, s * 0.78)
      const blades = new THREE.Mesh(join([...[0, 1, 2, 3].map((k) => slab([0.012, 0.36, 0.05], [0, 0.2, 0], DARK, 0.005).rotateX((k * Math.PI) / 2)), rod(0.02, 0.05, 0.12, [0.03, 0, 0], GREEN, [0, 0, -Math.PI / 2])]), this.paint)
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.38, 28).rotateY(Math.PI / 2), this.blur)
      prop.add(blades, disc)
      root.add(prop)
      return prop
    }) : []
    this.group.add(root)
    return { root, props, lights }
  }

  /** `baseOf` gives the height a craft's own height is measured from. */
  update(crafts: readonly Craft[], time: number, baseOf: (craft: Craft) => number): void {
    this.glow.opacity = night.value
    for (const [id, s] of this.shapes) if (!crafts.some((c) => c.id === id)) {
      this.group.remove(s.root)
      s.lights.geometry.dispose()
      this.shapes.delete(id)
    }
    for (const c of crafts) {
      let s = this.shapes.get(c.id)
      if (!s) this.shapes.set(c.id, (s = this.build(c.type)))
      s.root.visible = c.phase !== 'away' && c.shown > 0.02
      s.lights.visible = night.value > 0.05
      if (!s.root.visible) continue
      const bob = c.type === 'ferryport' ? 0.02 * Math.sin(time * 1.1 + c.id) : 0
      s.root.position.set(c.x, baseOf(c) + c.y + bob, c.z)
      s.root.rotation.set(c.type === 'ferryport' ? 0.008 * Math.sin(time * 0.9) : 0, -c.heading, c.pitch, 'YXZ')
      s.root.scale.setScalar(Math.max(0.01, c.shown))
      const spinning = c.phase !== 'docked'
      for (const p of s.props) {
        p.children[1].visible = spinning
        if (spinning) p.rotation.x = time * 19
      }
    }
  }

  dispose(): void {
    for (const g of this.bodies.values()) g.dispose()
    for (const m of [this.paint, this.glow, this.blur]) m.dispose()
  }
}

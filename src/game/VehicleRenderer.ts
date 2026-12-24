import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRoom } from './instances'
import { night } from './modelParts'
import { rod, slab, smoothMaterial } from './organic'
import { VEHICLE_LENGTH } from './Traffic'
import type { Vehicle, VehicleKind } from './Traffic'

/** Every model faces +x with its wheels on the ground. The body is painted per vehicle, and the rest keeps its own colours. */

const GLASS = '#1c262d'
const RUBBER = '#17181a'
const CHROME = '#b9bec4'
type Point = [number, number]

/** A side view pushed out to a width, with rounded edges and arches cut for the wheels. */
function hull(points: Point[], width: number, color: string, wheels: number[] = [], arch = 0.105, round = 0.022): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(...points[0])
  for (const x of wheels) {
    shape.lineTo(x - arch, 0.08)
    shape.absarc(x, 0.08, arch, Math.PI, 0, true)
  }
  for (const p of points.slice(1)) shape.lineTo(...p)
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - round * 2, bevelEnabled: true, bevelThickness: round, bevelSize: round * 0.6, bevelOffset: -round * 0.6, bevelSegments: 3, curveSegments: 10 })
  g.translate(0, 0, round - width / 2)
  const c = new THREE.Color(color)
  const colors = new Float32Array(g.getAttribute('position').count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => {
  const flat = g.index ? g.toNonIndexed() : g
  for (const name of Object.keys(flat.attributes)) if (!['position', 'normal', 'color'].includes(name)) flat.deleteAttribute(name)
  return flat
}))

const wheelSet = (xs: number[], half: number, r: number) => xs.flatMap((x) => [-1, 1].flatMap((s) => [
  rod(r, r, 0.06, [x, r, s * half], RUBBER, [Math.PI / 2, 0, 0], 20), rod(r * 0.62, r * 0.62, 0.064, [x, r, s * half], CHROME, [Math.PI / 2, 0, 0], 16), rod(r * 0.16, r * 0.16, 0.068, [x, r, s * half], '#6b7076', [Math.PI / 2, 0, 0], 8),
]))
const pair = (f: (z: number) => THREE.BufferGeometry) => [f(-1), f(1)]

interface Model {
  body: () => THREE.BufferGeometry
  trim: () => THREE.BufferGeometry
  lights: () => THREE.BufferGeometry
}

function car(cabin: Point[], roof: Point[], rear: number, tall: number): Model {
  const [back, front] = [-0.35, 0.36]
  return {
    body: () => join([
      hull([[-0.555, 0.085], [0.555, 0.085], [0.582, 0.15], [0.565, 0.205], [0.44, 0.235], [0.24, 0.258 + tall], [-0.4, 0.262 + tall], [rear, 0.25 + tall], [-0.582, 0.17]], 0.47, '#ffffff', [back, front]),
      hull(roof, 0.375, '#ffffff', [], 0, 0.016),
      // Pillars between the windows, and the mirrors.
      ...pair((s) => slab([0.026, 0.12, 0.012], [-0.09, 0.315 + tall, s * 0.189], '#ffffff', 0.004)), ...pair((s) => slab([0.045, 0.03, 0.05], [0.2, 0.285 + tall, s * 0.245], '#ffffff', 0.012)),
    ]),
    trim: () => join([
      hull(cabin, 0.385, GLASS, [], 0, 0.018), ...wheelSet([back, front], 0.205, 0.085),
      slab([1.08, 0.035, 0.44], [0, 0.085, 0], '#222528', 0.012), slab([0.014, 0.05, 0.22], [0.576, 0.15, 0], '#15171a', 0.005), slab([0.012, 0.035, 0.12], [-0.582, 0.15, 0], '#e8e6dc', 0.003), slab([0.012, 0.03, 0.11], [0.586, 0.11, 0], '#e8e6dc', 0.003),
      ...pair((s) => slab([0.05, 0.008, 0.008], [-0.02, 0.225 + tall, s * 0.238], CHROME, 0.003)), ...pair((s) => slab([0.05, 0.008, 0.008], [-0.28, 0.225 + tall, s * 0.238], CHROME, 0.003)),
    ]),
    lights: () => join([...pair((s) => slab([0.03, 0.028, 0.09], [0.565, 0.188, s * 0.165], '#fff3cf', 0.01)), ...pair((s) => slab([0.02, 0.035, 0.08], [-0.574, 0.2 + tall, s * 0.175], '#d32a20', 0.008))]),
  }
}

const MODELS: Record<VehicleKind, Model> = {
  sedan: car([[-0.43, 0.245], [0.27, 0.245], [0.07, 0.374], [-0.25, 0.374]], [[-0.29, 0.362], [0.095, 0.362], [0.05, 0.392], [-0.23, 0.39]], -0.555, 0),
  wagon: car([[-0.545, 0.29], [0.26, 0.29], [0.12, 0.44], [-0.5, 0.44]], [[-0.53, 0.428], [0.14, 0.428], [0.09, 0.462], [-0.49, 0.462]], -0.57, 0.04),
  shuttle: {
    body: () => join([
      hull([[-0.87, 0.09], [0.87, 0.09], [0.895, 0.18], [0.88, 0.31], [-0.885, 0.31]], 0.58, '#ffffff', [-0.52, 0.55], 0.115), hull([[-0.885, 0.6], [0.72, 0.6], [0.66, 0.665], [-0.85, 0.67]], 0.575, '#ffffff'),
      ...[-0.86, -0.5, -0.14, 0.22, 0.56].flatMap((x) => pair((s) => slab([0.03, 0.31, 0.014], [x, 0.455, s * 0.276], '#ffffff', 0.004))),
    ]),
    trim: () => join([
      hull([[-0.875, 0.3], [0.878, 0.3], [0.725, 0.615], [-0.87, 0.615]], 0.55, GLASS), ...wheelSet([-0.52, 0.55], 0.25, 0.095), slab([1.7, 0.04, 0.54], [0, 0.09, 0], '#222528', 0.012),
      // A cream band, gold line, door and roof vents.
      ...pair((s) => slab([1.72, 0.05, 0.006], [0, 0.245, s * 0.291], '#f2e9d2', 0.002)), ...pair((s) => slab([1.72, 0.012, 0.007], [0, 0.208, s * 0.291], '#d9a92c', 0.002)),
      slab([0.24, 0.45, 0.012], [0.37, 0.365, 0.287], '#2b3a40', 0.004), slab([0.012, 0.43, 0.018], [0.37, 0.365, 0.289], '#c9cdd0', 0.004), slab([0.4, 0.045, 0.32], [-0.35, 0.69, 0], '#d9d6cb', 0.016), slab([0.012, 0.04, 0.3], [0.888, 0.13, 0], '#15171a', 0.004),
      ...pair((s) => slab([0.03, 0.09, 0.03], [0.85, 0.43, s * 0.32], '#17181a', 0.01)),
    ]),
    lights: () => join([...pair((s) => slab([0.02, 0.05, 0.08], [0.886, 0.235, s * 0.21], '#fff3cf', 0.012)), ...pair((s) => slab([0.016, 0.08, 0.045], [-0.884, 0.25, s * 0.235], '#d32a20', 0.008)), slab([0.02, 0.05, 0.3], [0.74, 0.635, 0], '#ffd27a', 0.008)]),
  },
}

const KINDS = Object.keys(MODELS) as VehicleKind[]

export class VehicleRenderer {
  readonly group = new THREE.Group()
  private readonly meshes: Record<VehicleKind, { body: THREE.InstancedMesh; trim: THREE.InstancedMesh; lights: THREE.InstancedMesh }>
  private readonly shade: THREE.InstancedMesh
  private readonly beam: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly height: (x: number, z: number) => number

  constructor(height: (x: number, z: number) => number) {
    this.height = height
    const paint = smoothMaterial('paint')
    const add = (g: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(g, material, 4)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = material === paint
      this.group.add(mesh)
      return mesh
    }
    this.meshes = Object.fromEntries(KINDS.map((k) => [k, { body: add(MODELS[k].body(), paint), trim: add(MODELS[k].trim(), paint), lights: add(MODELS[k].lights(), this.glow) }])) as typeof this.meshes
    for (const k of KINDS) this.meshes[k].body.setColorAt(0, new THREE.Color())
    this.shade = add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), softShade())
    this.shade.renderOrder = 1
    this.beam = add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), headlights()) as typeof this.beam
    this.beam.renderOrder = 2
  }

  update(vehicles: readonly Vehicle[]): void {
    this.glow.color.setScalar(0.75 + night.value * 1.6)
    const [m, q, up, at, size, color, slope, side] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color(), new THREE.Vector3(), new THREE.Vector3()]
    makeRoom(this.shade, vehicles.length)
    makeRoom(this.beam, vehicles.length)
    this.beam.visible = night.value > 0.05
    this.beam.material.opacity = night.value * 0.75
    let shades = 0
    for (const kind of KINDS) {
      const list = vehicles.filter((v) => v.kind === kind && v.shown > 0.01)
      const { body, trim, lights } = this.meshes[kind]
      const half = VEHICLE_LENGTH[kind] * 0.35
      for (const mesh of [body, trim, lights]) makeRoom(mesh, list.length)
      list.forEach((v, i) => {
        const [c, s] = [Math.cos(v.heading), Math.sin(v.heading)]
        const front = this.height(v.x + c * half, v.z + s * half)
        const back = this.height(v.x - c * half, v.z - s * half)
        // Sit on the slope, nose up or down.
        slope.set(c * half * 2, front - back, s * half * 2).normalize()
        side.set(-s, 0, c)
        up.crossVectors(side, slope).negate()
        if (up.y < 0) up.negate()
        m.makeBasis(slope, up, side.crossVectors(slope, up))
        q.setFromRotationMatrix(m)
        at.set(v.x, Math.max(0, (front + back) / 2) + 0.015 + v.raised, v.z)
        m.compose(at, q, size.setScalar(Math.max(0.01, v.shown)))
        for (const mesh of [body, trim, lights]) mesh.setMatrixAt(i, m)
        body.setColorAt(i, color.set(v.color))
        at.y += 0.01
        const reach = half / 0.35 / 2 + 1.05
        this.beam.setMatrixAt(shades, m.compose(slope.multiplyScalar(reach).add(at), q, size.set(2.3, 1, 1.5).multiplyScalar(v.shown)))
        this.shade.setMatrixAt(shades++, m.compose(at, q, size.set(VEHICLE_LENGTH[kind] * 1.22 * v.shown, 1, (kind === 'shuttle' ? 0.95 : 0.76) * v.shown)))
      })
      for (const mesh of [body, trim, lights]) {
        mesh.count = list.length
        mesh.instanceMatrix.needsUpdate = true
      }
      body.instanceColor!.needsUpdate = true
    }
    this.shade.count = this.beam.count = shades
    this.beam.instanceMatrix.needsUpdate = true
    this.shade.instanceMatrix.needsUpdate = true
  }
}

/** Two beams on the road ahead, widening and fading. The car is at the left edge. */
function headlights(): THREE.MeshBasicMaterial {
  const size = 48
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const far = (x + 0.5) / size
    const side = Math.abs((y + 0.5) / size - 0.5) * 2
    const width = 0.24 + far * 0.62
    const lit = Math.min(1, far * 7) * (1 - far) ** 1.3 * Math.max(0, 1 - (side / width) ** 2)
    data.set([255 * lit, 236 * lit, 190 * lit, 255], (y * size + x) * 4)
  }
  const map = new THREE.DataTexture(data, size, size)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
}

/** The dark patch under a vehicle, soft at the edges. */
function softShade(): THREE.MeshBasicMaterial {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [u, w] = [Math.abs((x + 0.5) / size - 0.5) * 2, Math.abs((y + 0.5) / size - 0.5) * 2]
    data[(y * size + x) * 4 + 3] = 150 * Math.min(1, (1 - u) * 5) * Math.min(1, (1 - w) * 3)
  }
  const map = new THREE.DataTexture(data, size, size)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return new THREE.MeshBasicMaterial({ color: '#000000', map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
}

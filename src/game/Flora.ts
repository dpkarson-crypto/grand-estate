import * as THREE from 'three'
import type { CourseManager } from './CourseManager'
import { TERRAINS, treeAt } from './Landforms'
import type { TerrainManager } from './TerrainManager'
import { bushGeometry, cactusGeometry, foliageMaterial, foliageShadow, oakGeometry, palmGeometry, pineGeometry, tuftGeometry } from './foliage'
import { makeRoom } from './instances'
import { modelMaterial, part } from './modelParts'
import { GRID, Surface, TREE_TYPES, isTree, isWild } from './types'
import type { PlacedObject, TreeType } from './types'

const TREES: Record<TreeType, (light?: boolean, tiny?: boolean) => THREE.BufferGeometry> = { pine: pineGeometry, palm: palmGeometry, oak: oakGeometry, cactus: cactusGeometry }
const LIMITS = { tufts: 14000, bushes: 6400, reeds: 6500, rocks: 3800 }
type Scatter = keyof typeof LIMITS
/** How far past the map trees are drawn. */
const FOREST = 64
/** Trees closer than this are drawn in full. */
const NEAR = 25
/** In a close view, shadows are drawn this far out, and trees past it cast none. */
const SHADED = 58

interface Tree {
  type: TreeType
  x: number
  y: number
  z: number
  size: number
  turn: number
}

/** Everything that grows, and the rocks. Only what is near the view is sent to be drawn, with distant trees in a lighter form. */
export class Flora {
  readonly group = new THREE.Group()
  private readonly trees: Record<'full' | 'light' | 'far' | 'tiny', Record<TreeType, THREE.InstancedMesh>>
  private readonly scatter: Record<Scatter, THREE.InstancedMesh>
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private planted: Tree[] = []
  /** Shrubs, grasses and boulders the player put down. */
  private beds: PlacedObject[] = []
  private wild: Tree[] = []
  private wildOf: unknown = null
  private readonly density: number
  private drawn = { x: -999, z: -999, reach: 0, full: true, tufts: true, tiny: false }

  constructor(terrain: TerrainManager, course: CourseManager, coarse: boolean) {
    this.terrain = terrain
    this.course = course
    this.density = coarse ? 0.45 : 0.8
    const [leafy, shadow] = [foliageMaterial(), foliageShadow()]
    const add = (g: THREE.BufferGeometry, material: THREE.Material, casts: boolean) => {
      const mesh = new THREE.InstancedMesh(g, material, 16)
      mesh.count = 0
      mesh.castShadow = casts
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      if (casts && material === leafy) mesh.customDepthMaterial = shadow
      this.group.add(mesh)
      return mesh
    }
    const each = (light: boolean, casts = true, tiny = false) => Object.fromEntries(TREE_TYPES.map((t) => [t, add(TREES[t](light, tiny), leafy, casts)])) as Record<TreeType, THREE.InstancedMesh>
    this.trees = { full: each(false), light: each(true), far: each(true, false), tiny: each(true, true, true) }
    this.scatter = { tufts: add(tuftGeometry(), leafy, false), reeds: add(tuftGeometry(), leafy, false), bushes: add(bushGeometry(), leafy, true), rocks: add(rockGeometry(), modelMaterial(true), true) }
    const white = new THREE.Color(1, 1, 1)
    for (const mesh of Object.values(this.scatter)) mesh.setColorAt(0, white)
  }

  /** The land, or something on it, has changed. */
  sync(): void {
    const { course, terrain } = this
    if (this.wildOf !== terrain.land) this.growWild()
    this.planted = []
    this.beds = []
    for (const o of course.objects.values()) {
      if (isWild(o.type)) this.beds.push(o)
      if (!isTree(o.type)) continue
      // The object id gives each tree a stable size and heading.
      const vary = (o.id * 0.618034) % 1
      this.planted.push({ type: o.type, x: o.x + 0.5, y: terrain.heightAt(o.x + 0.5, o.z + 0.5), z: o.z + 0.5, size: 0.85 + vary * 0.4, turn: vary * Math.PI * 2 })
    }
    this.drawn.reach = 0
  }

  /** Woods in the country beyond the map. */
  private growWild(): void {
    const { land, shape } = this.terrain
    this.wildOf = land
    this.wild = []
    let s = land.seed + 11
    const random = () => (s = (s * 48271) % 2147483647) / 2147483647
    for (let z = -FOREST; z < GRID + FOREST; z++) {
      for (let x = -FOREST; x < GRID + FOREST; x++) {
        if (this.terrain.inBounds(x, z)) continue
        const out = Math.max(-x, -z, x - GRID, z - GRID)
        if (random() > this.density * (1 - (out / FOREST) * 0.5)) continue
        const y = this.terrain.beyond(x + 0.5, z + 0.5)
        const type = treeAt(land.kind, x, z, y, shape.lush(x, z), land.seed, random)
        if (type) this.wild.push({ type, x: x + 0.5, y, z: z + 0.5, size: 0.9 + random() * 0.5, turn: random() * 6.28 })
      }
    }
  }

  /** Choose what to draw for a view centred here. Returns true when shadows need drawing again. */
  look(x: number, z: number, reach: number, full: boolean, tufts: boolean, tiny = false): boolean {
    const d = this.drawn
    // A margin around the view means small moves cost nothing.
    if (d.reach && Math.hypot(d.x - x, d.z - z) < (full ? 7 : 18) && reach <= d.reach && d.reach < reach * 1.7 + 30 && d.full === full && d.tufts === tufts && d.tiny === tiny) return false
    this.drawn = { x, z, reach: reach + (full ? 9 : 24), full, tufts, tiny }
    this.placeTrees()
    this.placeWild()
    return true
  }

  private placeTrees(): void {
    const { x, z, reach, full, tiny } = this.drawn
    const sizes = ['full', 'light', 'far', 'tiny'] as const
    const lists = { full: new Map<TreeType, Tree[]>(), light: new Map<TreeType, Tree[]>(), far: new Map<TreeType, Tree[]>(), tiny: new Map<TreeType, Tree[]>() }
    for (const t of TREE_TYPES) {
      for (const s of sizes) lists[s].set(t, [])
    }
    for (const list of [this.planted, this.wild]) {
      for (const tree of list) {
        const far = Math.hypot(tree.x - x, tree.z - z)
        if (far < reach) lists[tiny ? 'tiny' : !full ? 'light' : far < NEAR ? 'full' : far < SHADED ? 'light' : 'far'].get(tree.type)!.push(tree)
      }
    }
    const [m, q, up, at, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3()]
    for (const kind of sizes) {
      for (const type of TREE_TYPES) {
        const mesh = this.trees[kind][type]
        const list = lists[kind].get(type)!
        makeRoom(mesh, list.length)
        list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(at.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), size.setScalar(t.size))))
        mesh.count = list.length
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }

  /** Long grass, bushes under the trees, reeds at the water's edge and rocks on the steeper slopes. */
  private placeWild(): void {
    const { drawn, terrain, course } = this
    const def = TERRAINS[terrain.land.kind]
    const desert = def.wild === Surface.Dirt
    const [m, q, up, at, scale, tint] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()]
    const counts: Record<Scatter, number> = { tufts: 0, bushes: 0, reeds: 0, rocks: 0 }
    for (const kind of Object.keys(LIMITS) as Scatter[]) makeRoom(this.scatter[kind], LIMITS[kind])
    const add = (kind: Scatter, x: number, z: number, w: number, h: number, turn: number, color: THREE.Color, sink = 0) => {
      if (counts[kind] >= LIMITS[kind]) return
      const mesh = this.scatter[kind]
      mesh.setMatrixAt(counts[kind], m.compose(at.set(x, terrain.heightAt(x, z) - sink, z), q.setFromAxisAngle(up, turn * 6.28), scale.set(w, h, w)))
      mesh.setColorAt(counts[kind]++, color)
    }
    const stone = new THREE.Color(def.cliff)
    const pale = Math.max(stone.r, stone.g, stone.b)
    const [x0, x1] = [Math.max(1, Math.floor(drawn.x - drawn.reach)), Math.min(GRID - 1, Math.ceil(drawn.x + drawn.reach))]
    const [z0, z1] = [Math.max(1, Math.floor(drawn.z - drawn.reach)), Math.min(GRID - 1, Math.ceil(drawn.z + drawn.reach))]
    // A wide view thins the small things out evenly instead of running out part way.
    const share = Math.min(1, 4200 / Math.max(1, (x1 - x0) * (z1 - z0)) + 0.04)
    // From high up their shadows are too small to see.
    this.scatter.bushes.castShadow = this.scatter.rocks.castShadow = drawn.full
    // What the player planted comes first, so it is never thinned out.
    for (const o of this.beds) {
      if (o.x < x0 || o.x > x1 || o.z < z0 || o.z > z1) continue
      const roll = (k: number) => {
        const v = Math.sin(o.x * 127.1 + o.z * 311.7 + k * 74.7) * 43758.5453
        return v - Math.floor(v)
      }
      const [cx, cz] = [o.x + 0.5, o.z + 0.5]
      if (o.type === 'shrub') {
        const warm = roll(1)
        const size = 0.85 + roll(2) * 0.45
        const [dx, dz] = [(roll(3) - 0.5) * 0.3, (roll(4) - 0.5) * 0.3]
        if (desert) tint.setRGB(1 + warm * 0.3, 0.92 + warm * 0.1, 0.62)
        else tint.setRGB(0.62 + warm * 0.4, 0.74 + warm * 0.14, 0.5)
        add('bushes', cx + dx, cz + dz, size, size * (0.85 + roll(5) * 0.3), roll(6), tint)
        if (roll(7) < 0.6) add('bushes', cx - dx * 1.6, cz - dz * 1.6, size * 0.62, size * 0.55, roll(8), tint)
      } else if (o.type === 'grasses') {
        for (let i = 0; i < 6; i++) {
          const dry = roll(i + 10)
          const size = 0.34 + roll(i + 20) * 0.24
          add('reeds', o.x + 0.15 + roll(i + 30) * 0.7, o.z + 0.15 + roll(i + 40) * 0.7, size * 0.8, size, roll(i + 50), tint.setRGB(0.52 + dry * 0.34, 0.5 + dry * 0.14, 0.34))
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const size = i ? 0.22 + roll(i + 60) * 0.2 : 0.52 + roll(60) * 0.28
          const grey = 1.35 + roll(i + 64) * 0.5
          if (desert) tint.setRGB((stone.r / pale) * grey * 1.3, (stone.g / pale) * grey * 1.3, (stone.b / pale) * grey * 1.3)
          else tint.setRGB(grey, grey * 0.99, grey * 0.97)
          const [dx, dz] = i ? [(roll(i + 68) - 0.5) * 0.8, (roll(i + 72) - 0.5) * 0.8] : [0, 0]
          add('rocks', cx + dx, cz + dz, size, size * (1.05 + roll(i + 76) * 0.45), roll(i + 80), tint, size * 0.1)
        }
      }
    }
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const s = terrain.tileSurface(x, z)
        const grass = s === Surface.Grass || s === Surface.Rough
        if ((!grass && s !== Surface.Beach && s !== Surface.Dirt) || course.objectAt({ x, z })) continue
        const roll = (k: number) => {
          const v = Math.sin(x * 269.5 + z * 183.3 + k * 91.7) * 43758.5453
          return v - Math.floor(v)
        }
        const corners = terrain.corners(x, z)
        const [low, high] = [Math.min(...corners), Math.max(...corners)]
        const snowy = low > def.snow - 1.5
        if (drawn.tufts && grass && !snowy && low > 0.35) {
          const count = s === Surface.Rough ? 7 : roll(0) < 0.4 ? 1 + Math.floor(roll(1) * 2) : 0
          for (let i = 0; i < count; i++) {
            const size = (s === Surface.Rough ? 0.2 : 0.1) * (0.7 + roll(i + 100) * 0.6)
            const dry = roll(i + 110)
            add('tufts', x + 0.1 + roll(i + 120) * 0.8, z + 0.1 + roll(i + 130) * 0.8, size * 1.2, size, roll(i + 140), tint.setRGB(0.42 + dry * 0.3, 0.44 + dry * 0.12, 0.4))
          }
        }
        if (roll(90) > share) continue
        const steep = high - low > 0.42
        if (steep || (s === Surface.Beach && low < 0.15 && low > -0.4 && roll(1) < 0.05) || (s === Surface.Dirt && roll(1) < 0.07)) {
          const n = roll(2) < 0.35 ? 1 + Math.floor(roll(3) * 3) : 0
          for (let i = 0; i < n; i++) {
            const size = (0.1 + roll(i + 4) ** 2 * 0.3) * (def.snow < 50 || desert ? 1.5 : 1)
            const grey = (0.8 + roll(i + 40) * 0.5) * 0.9
            // The model is grey, so its colour is moved towards the local rock.
            tint.setRGB(grey, grey * 0.97, grey * 0.92)
            if (desert) tint.setRGB((stone.r / pale) * grey * 2, (stone.g / pale) * grey * 2, (stone.b / pale) * grey * 2)
            add('rocks', x + 0.15 + roll(i + 8) * 0.7, z + 0.15 + roll(i + 12) * 0.7, size, size * (0.6 + roll(i + 16) * 0.4), roll(i + 20), tint, size * 0.25)
          }
        }
        if (s === Surface.Beach || snowy) continue
        // Reeds stand in clumps where the ground is barely above the water.
        if (low < 0.16 && low > -0.12 && roll(50) < 0.6) {
          for (let i = 0; i < 5; i++) {
            const dry = roll(i + 51)
            const size = 0.3 + roll(i + 56) * 0.24
            add('reeds', x + roll(i + 61), z + roll(i + 66), size * 0.75, size, roll(i + 71), tint.setRGB(0.5 + dry * 0.3, 0.48 + dry * 0.12, 0.34))
          }
        }
        if (low < 0.4) continue
        const warm = roll(82)
        if (s === Surface.Dirt) {
          // Low grey-green scrub.
          if (steep || roll(80) > 0.1) continue
          const size = 0.35 + roll(81) * 0.4
          add('bushes', x + 0.25 + roll(83) * 0.5, z + 0.25 + roll(84) * 0.5, size, size * 0.75, roll(86), tint.setRGB(1.0 + warm * 0.35, 0.9 + warm * 0.1, 0.62))
          continue
        }
        let trees = 0
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (isTree(course.objectAt({ x: x + dx, z: z + dz })?.type)) trees++
        if (roll(80) > trees * 0.16) continue
        const size = 0.55 + roll(81) * 0.65
        add('bushes', x + 0.25 + roll(83) * 0.5, z + 0.25 + roll(84) * 0.5, size, size * (0.75 + roll(85) * 0.35), roll(86), tint.setRGB(0.62 + warm * 0.35, 0.72 + warm * 0.12, 0.5))
      }
    }
    for (const kind of Object.keys(LIMITS) as Scatter[]) {
      const mesh = this.scatter[kind]
      mesh.count = counts[kind]
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }
}

/** A weathered boulder, about one unit across. */
function rockGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 2)
  const p = g.getAttribute('position')
  const at = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i)
    const lump = Math.sin(at.x * 7 + 1) * Math.sin(at.y * 6) * Math.sin(at.z * 8 + 2) * 0.35 + Math.sin(at.x * 15 + at.z * 11) * 0.06
    at.multiplyScalar(1 + lump)
    p.setXYZ(i, at.x * 1.15, at.y * 0.85, at.z)
  }
  return part(g, '#726c62')
}

import * as THREE from 'three'
import type { TerrainManager } from './TerrainManager'
import { FAR_REACH, FAR_SIZE, FAR_STEP } from './shaders'
import { GRID, VERTS } from './types'

/** Distances from the map edge of the rings of land drawn beyond it. */
const RINGS = [0, 1, 2, 3.5, 5, 7, 9, 12, 15, 19, 23, 28, 33, 39, 46, 54, 63, 74, 87, 102, 120, 142, 170, 205, 250, 310, 390, 500, 650]
const AROUND = GRID * 4
const MID = GRID / 2

/** Land that carries on past the edge of the map, so the map has no visible end. Nothing can be built there. */
export class Backdrop {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  /** Heights beyond the map for the water, on a coarse grid. */
  readonly far: THREE.DataTexture
  private seen: unknown = null
  private edge = ''

  constructor(material: THREE.Material) {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(RINGS.length * AROUND * 3)
    const index: number[] = []
    RINGS.forEach((out, ring) => {
      for (let i = 0; i < AROUND; i++) {
        const side = Math.floor(i / GRID)
        const t = i % GRID
        const [x, z] = [[t, 0], [GRID, t], [GRID - t, GRID], [0, GRID - t]][side]
        const n = ring * AROUND + i
        pos[n * 3] = MID + (x - MID) * (1 + out / MID)
        pos[n * 3 + 2] = MID + (z - MID) * (1 + out / MID)
        if (ring === RINGS.length - 1) continue
        const next = ring * AROUND + ((i + 1) % AROUND)
        index.push(n, next, n + AROUND, next, next + AROUND, n + AROUND)
      }
    })
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3))
    g.setIndex(index)
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.far = new THREE.DataTexture(new Uint16Array(FAR_SIZE * FAR_SIZE), FAR_SIZE, FAR_SIZE, THREE.RedFormat, THREE.HalfFloatType)
    this.far.unpackAlignment = 1
    this.far.magFilter = this.far.minFilter = THREE.LinearFilter
  }

  /** Follow the terrain. Only new land or an edit at the very edge costs anything. */
  sync(terrain: TerrainManager): void {
    const last = GRID
    let edge = ''
    for (let i = 0; i < VERTS; i++) edge += `${terrain.vertexHeight(i, 0)},${terrain.vertexHeight(i, last)},${terrain.vertexHeight(0, i)},${terrain.vertexHeight(last, i)},`
    if (terrain.land === this.seen && edge === this.edge) return
    this.seen = terrain.land
    this.edge = edge

    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const normal = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrain.beyond(pos.getX(i), pos.getZ(i)))
    const n = new THREE.Vector3()
    const height = (x: number, z: number) => (x >= 0 && z >= 0 && x <= GRID && z <= GRID ? terrain.heightAt(x, z) : terrain.beyond(x, z))
    for (let i = 0; i < pos.count; i++) {
      const [x, z] = [pos.getX(i), pos.getZ(i)]
      const step = Math.max(1, RINGS[Math.floor(i / AROUND)] / MID)
      n.set(height(x - step, z) - height(x + step, z), step * 2, height(x, z - step) - height(x, z + step)).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    pos.needsUpdate = normal.needsUpdate = true

    const data = this.far.image.data as Uint16Array
    for (let j = 0; j < FAR_SIZE; j++) {
      for (let i = 0; i < FAR_SIZE; i++) data[j * FAR_SIZE + i] = THREE.DataUtils.toHalfFloat(height(i * FAR_STEP - FAR_REACH, j * FAR_STEP - FAR_REACH))
    }
    this.far.needsUpdate = true
  }

  dispose(): void {
    this.far.dispose()
  }
}

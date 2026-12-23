import * as THREE from 'three'

const CAPACITY = 420
const LIFE = 1.5
const EVERY = 0.07

interface Puff {
  x: number
  z: number
  size: number
  age: number
}

/** White wake behind anything moving fast on the water. */
export class FoamRenderer {
  readonly mesh: THREE.InstancedMesh
  private readonly puffs: Puff[] = []
  private readonly last = new Map<number, number>()
  private clock = 0
  private readonly matrix = new THREE.Matrix4()

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, depthWrite: false }), CAPACITY)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.count = 0
  }

  /** Leave foam at a spot. Each source leaves it at a steady rate, whatever the frame rate. */
  emit(source: number, x: number, z: number, size: number): void {
    if (this.clock - (this.last.get(source) ?? -1) < EVERY) return
    this.last.set(source, this.clock)
    if (this.puffs.length >= CAPACITY) this.puffs.shift()
    this.puffs.push({ x, z, size, age: 0 })
  }

  update(dt: number): void {
    this.clock += dt
    for (const p of this.puffs) p.age += dt
    while (this.puffs.length && this.puffs[0].age > LIFE) this.puffs.shift()
    // Sources come and go with the guests.
    if (this.last.size > 400) this.last.clear()
    this.puffs.forEach((p, i) => {
      const f = p.age / LIFE
      // Spread, then close up. One material cannot fade each puff on its own.
      const r = p.size * (f < 0.35 ? 0.6 + f * 2.6 : 1.5 * (1 - (f - 0.35) / 0.65))
      this.mesh.setMatrixAt(i, this.matrix.makeScale(r, 1, r).setPosition(p.x, 0.035 + (i % 7) * 0.0006, p.z))
    })
    this.mesh.count = this.puffs.length
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

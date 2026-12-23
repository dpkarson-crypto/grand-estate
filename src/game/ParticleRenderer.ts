import * as THREE from 'three'

const CAPACITY = 500
const RINGS = 30
const RING_SECONDS = 0.9

interface Chip {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  life: number
  size: number
  color: THREE.Color
}

/** Short bursts of chips: clay shards, feathers, dust and grass clippings. Also splash rings on the water. */
export class ParticleRenderer {
  readonly group = new THREE.Group()
  private readonly mesh: THREE.InstancedMesh
  private readonly ringMesh: THREE.InstancedMesh
  private readonly chips: Chip[] = []
  private readonly rings: { x: number; z: number; size: number; age: number }[] = []

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshLambertMaterial({ emissive: '#333333' }), CAPACITY)
    this.mesh.setColorAt(0, new THREE.Color())
    this.ringMesh = new THREE.InstancedMesh(new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }), RINGS)
    this.ringMesh.renderOrder = 2
    for (const m of [this.mesh, this.ringMesh]) {
      m.count = 0
      m.frustumCulled = false
      this.group.add(m)
    }
  }

  burst(x: number, y: number, z: number, color: string, count: number, force = 1): void {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i++) {
      if (this.chips.length >= CAPACITY) this.chips.shift()
      const angle = Math.random() * 6.28
      const out = Math.random() * 1.1 * force
      this.chips.push({ x, y, z, vx: Math.cos(angle) * out, vy: (0.5 + Math.random() * 1.3) * force, vz: Math.sin(angle) * out, age: 0, life: 0.5 + Math.random() * 0.5, size: 0.018 + Math.random() * 0.022, color: c })
    }
  }

  ring(x: number, z: number, size: number): void {
    if (this.rings.length >= RINGS) this.rings.shift()
    this.rings.push({ x, z, size, age: 0 })
  }

  update(dt: number): void {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    let n = 0
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i]
      c.age += dt
      if (c.age > c.life) {
        this.chips.splice(i, 1)
        continue
      }
      c.vy -= 4 * dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
      const s = c.size * Math.min(1, (c.life - c.age) * 5)
      this.mesh.setMatrixAt(n, m.compose(new THREE.Vector3(c.x, c.y, c.z), q.setFromEuler(e.set(c.age * 9 + i, c.age * 7, 0)), new THREE.Vector3(s, s, s)))
      this.mesh.setColorAt(n++, c.color)
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true

    for (const r of this.rings) r.age += dt
    while (this.rings.length && this.rings[0].age > RING_SECONDS) this.rings.shift()
    this.rings.forEach((r, i) => {
      const f = r.age / RING_SECONDS
      const s = r.size * (0.2 + f)
      this.ringMesh.setMatrixAt(i, m.makeScale(s, 1, s).setPosition(r.x, 0.045 - f * 0.05, r.z))
    })
    this.ringMesh.count = this.rings.length
    this.ringMesh.instanceMatrix.needsUpdate = true
  }
}

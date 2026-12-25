import * as THREE from 'three'

/** Make room for this many copies. Buffers grow when needed, because most kinds of thing are few. */
export function makeRoom(mesh: THREE.InstancedMesh, count: number): void {
  const now = mesh.instanceMatrix.count
  if (count <= now) return
  const size = Math.max(count, Math.ceil(now * 1.6), 16)
  // Frees the graphics memory of the old buffers. The mesh stays usable.
  mesh.dispose()
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(size * 16), 16)
  if (mesh.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3)
  const cut = mesh.geometry.getAttribute('aCut')
  if (cut) mesh.geometry.setAttribute('aCut', new THREE.InstancedBufferAttribute(new Float32Array(size), 1))
}

/**
 * Put the parts of a model that are too small to see from high up at the end, and return how much of it comes before them.
 * Drawing only that much is then a plainer model at no cost in memory.
 */
export function bigPartsFirst(g: THREE.BufferGeometry, size: number): number {
  const at = g.getAttribute('position')
  const index = g.getIndex()
  const count = index ? index.count : at.count
  const corner = (i: number) => (index ? index.getX(i) : i)
  const hash = (i: number) => Math.round(at.getX(i) * 2000) * 73856093 + Math.round(at.getY(i) * 2000) * 19349663 + Math.round(at.getZ(i) * 2000) * 83492791
  const big: number[] = []
  const small: number[] = []
  // Parts were joined one after the other, so a triangle that touches nothing before it starts a new one.
  let part: number[] = []
  let touched = new Set<number>()
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  const finish = () => {
    const list = box.isEmpty() || box.min.distanceTo(box.max) >= size ? big : small
    for (const i of part) list.push(i)
  }
  for (let i = 0; i < count; i += 3) {
    const three = [corner(i), corner(i + 1), corner(i + 2)]
    const keys = three.map(hash)
    if (part.length && !keys.some((k) => touched.has(k))) {
      finish()
      part = []
      touched = new Set()
      box.makeEmpty()
    }
    for (let k = 0; k < 3; k++) {
      part.push(three[k])
      touched.add(keys[k])
      box.expandByPoint(point.fromBufferAttribute(at, three[k]))
    }
  }
  finish()
  g.setIndex(big.concat(small))
  return big.length
}

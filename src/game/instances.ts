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

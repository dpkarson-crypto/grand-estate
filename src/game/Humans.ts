import * as THREE from 'three'
import { weathered } from './air'
import { BONES, rigOf, solve, type Rig, type Stance } from './humanPose'

/**
 * Realistic people. Each of the fourteen characters is a skinned mesh in two levels of detail, drawn as instances.
 * Bone matrices for everyone sit in one texture, so a crowd costs a few draw calls.
 * Bodies, faces and clothes come from the public-domain MakeHuman library. See tools/people for how they are built.
 */
export const CAST = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'] as const
export type Character = (typeof CAST)[number]

interface Lod { verts: number; tris: number; pos: number; nor: number; uv: number; bone: number; weight: number; index: number }
interface Entry { id: Character; joints: number[][]; height: number; lods: Lod[] }

const TEXELS = BONES * 3
const SKIN_PARS = `
uniform highp sampler2D uBones;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aZone;
attribute float aRow;
mat4 boneAt(float b) {
  int x = int(b + 0.5) * 3;
  int y = int(aRow + 0.5);
  vec4 r0 = texelFetch(uBones, ivec2(x, y), 0);
  vec4 r1 = texelFetch(uBones, ivec2(x + 1, y), 0);
  vec4 r2 = texelFetch(uBones, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
mat4 skinOf() {
  return boneAt(aBone.x) * aWeight.x + boneAt(aBone.y) * aWeight.y + boneAt(aBone.z) * aWeight.z + boneAt(aBone.w) * aWeight.w;
}
`

interface Batch { mesh: THREE.InstancedMesh; row: THREE.InstancedBufferAttribute; tints: THREE.InstancedBufferAttribute[]; shadow: { mesh: THREE.InstancedMesh; row: THREE.InstancedBufferAttribute } | null }

export interface Dress { top: THREE.Color; bottom: THREE.Color; hair: THREE.Color }

export class Humans {
  readonly group = new THREE.Group()
  /** Direction the light travels, for shadows on the ground. */
  readonly light = { value: new THREE.Vector3(0.5, -1, 0.2) }
  readonly shade = { value: 0.35 }
  ready = false
  private readonly capacity: number
  private readonly bones: THREE.DataTexture
  private readonly data: Float32Array
  private readonly rigs = new Map<Character, Rig>()
  private readonly batches = new Map<Character, Batch[]>()
  private rows = 0
  private disposed = false

  constructor(capacity: number) {
    this.capacity = capacity
    this.data = new Float32Array(TEXELS * 4 * capacity)
    this.bones = new THREE.DataTexture(this.data, TEXELS, capacity, THREE.RGBAFormat, THREE.FloatType)
    this.bones.needsUpdate = true
    void this.load().catch((error) => console.error('The people could not be loaded.', error))
  }

  private async load(): Promise<void> {
    const root = `${import.meta.env.BASE_URL}people/`
    const get = async (name: string) => {
      const response = await fetch(root + name)
      if (!response.ok) throw new Error(`${name}: ${response.status}`)
      return response
    }
    const [cast, buffer] = await Promise.all([get('people.json').then((r) => r.json() as Promise<Entry[]>), get('people.bin').then((r) => r.arrayBuffer())])
    if (this.disposed) return
    // Phones get textures at half the size, to save graphics memory.
    const small = window.matchMedia('(pointer: coarse)').matches ? '-s' : ''
    const loader = new THREE.TextureLoader()
    for (const entry of cast) {
      const map = loader.load(`${root}${entry.id}${small}.webp`)
      map.colorSpace = THREE.SRGBColorSpace
      map.flipY = false
      map.anisotropy = 4
      const material = this.skin(map)
      const shadow = this.shadow()
      this.rigs.set(entry.id, rigOf(entry.joints))
      this.batches.set(entry.id, entry.lods.map((lod, i) => this.batch(buffer, lod, material, i ? shadow : null)))
    }
    this.ready = true
  }

  private batch(buffer: ArrayBuffer, lod: Lod, material: THREE.Material, shadowMaterial: THREE.Material | null): Batch {
    const n = lod.verts
    const packed = new Uint16Array(buffer, lod.pos, n * 3)
    const position = new Float32Array(n * 3)
    for (let i = 0; i < position.length; i++) position[i] = (packed[i] / 65535) * 2.4 - (i % 3 === 1 ? 0.2 : 1.2)
    const packedNormal = new Int8Array(buffer, lod.nor, n * 4)
    const normal = new Int8Array(n * 3)
    const zone = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      normal.set(packedNormal.subarray(i * 4, i * 4 + 3), i * 3)
      zone[i] = packedNormal[i * 4 + 3]
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true))
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buffer, lod.uv, n * 2), 2, true))
    geometry.setAttribute('aBone', new THREE.BufferAttribute(new Uint8Array(buffer, lod.bone, n * 4), 4))
    geometry.setAttribute('aWeight', new THREE.BufferAttribute(new Uint8Array(buffer, lod.weight, n * 4), 4, true))
    geometry.setAttribute('aZone', new THREE.BufferAttribute(zone, 1))
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, lod.index, lod.tris * 3), 1))
    const live = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * size), size).setUsage(THREE.DynamicDrawUsage)
    const row = live(1)
    const tints = [live(3), live(3), live(3)]
    geometry.setAttribute('aRow', row)
    tints.forEach((t, i) => geometry.setAttribute(`aTint${i}`, t))
    const make = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(g, m, this.capacity)
      mesh.frustumCulled = false
      mesh.count = 0
      this.group.add(mesh)
      return mesh
    }
    let shadow: Batch['shadow'] = null
    if (shadowMaterial) {
      // Everyone casts from the light mesh, so it needs its own list of who is where.
      const flat = new THREE.BufferGeometry().setIndex(geometry.index)
      for (const name of ['position', 'aBone', 'aWeight']) flat.setAttribute(name, geometry.getAttribute(name))
      shadow = { mesh: make(flat, shadowMaterial), row: live(1) }
      flat.setAttribute('aRow', shadow.row)
      shadow.mesh.renderOrder = 1
    }
    return { mesh: make(geometry, material), row, tints, shadow }
  }

  private skin(map: THREE.Texture): THREE.Material {
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0, alphaTest: 0.42, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uBones = { value: this.bones }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${SKIN_PARS}\nattribute vec3 aTint0;\nattribute vec3 aTint1;\nattribute vec3 aTint2;\nvarying vec3 vTint;`)
        .replace('#include <beginnormal_vertex>', 'mat4 skin = skinOf();\nvec3 objectNormal = mat3(skin) * normal;\nvTint = aZone < 0.5 ? vec3(1.0) : aZone < 1.5 ? aTint0 : aZone < 2.5 ? aTint1 : aTint2;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (skin * vec4(position, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTint;')
      weathered(shader, 0.15)
    }
    return material
  }

  /** The body again, flattened onto the ground away from the sun. The stencil stops limbs darkening it twice. */
  private shadow(): THREE.Material {
    return new THREE.ShaderMaterial({
      uniforms: { uBones: { value: this.bones }, uLight: this.light, uShade: this.shade },
      vertexShader: `${SKIN_PARS}
uniform vec3 uLight;
void main() {
  vec4 p = instanceMatrix * skinOf() * vec4(position, 1.0);
  float ground = instanceMatrix[3].y + 0.012;
  float drop = max(0.0, p.y - ground);
  p.xz += uLight.xz / max(0.25, -uLight.y) * drop;
  p.y = ground;
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`,
      fragmentShader: 'uniform float uShade;\nvoid main() { gl_FragColor = vec4(0.02, 0.05, 0.04, uShade); }',
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    })
  }

  begin(): void {
    this.rows = 0
    for (const lods of this.batches.values()) for (const b of lods) {
      b.mesh.count = 0
      if (b.shadow) b.shadow.mesh.count = 0
    }
  }

  /** No room for anyone else in this frame. */
  get full(): boolean {
    return this.rows >= this.capacity
  }

  /** Returns where the right palm is, in metres from the feet of the character. */
  add(who: Character, stance: Stance, matrix: THREE.Matrix4, dress: Dress, near: boolean, shaded: boolean): THREE.Vector3 | null {
    const lods = this.batches.get(who)
    if (!lods || this.rows >= this.capacity) return null
    const row = this.rows++
    const { grip } = solve(this.rigs.get(who)!, stance, this.data, row * TEXELS * 4)
    const b = lods[near ? 0 : 1]
    const i = b.mesh.count++
    b.mesh.setMatrixAt(i, matrix)
    b.row.setX(i, row)
    dress.top.toArray(b.tints[0].array, i * 3)
    dress.bottom.toArray(b.tints[1].array, i * 3)
    dress.hair.toArray(b.tints[2].array, i * 3)
    const { shadow } = lods[1]
    if (shaded && shadow) {
      const k = shadow.mesh.count++
      shadow.mesh.setMatrixAt(k, matrix)
      shadow.row.setX(k, row)
    }
    return grip
  }

  end(): void {
    this.bones.needsUpdate = this.rows > 0
    for (const lods of this.batches.values()) for (const b of lods) {
      if (b.mesh.count) for (const a of [b.mesh.instanceMatrix, b.row, ...b.tints]) a.needsUpdate = true
      if (b.shadow?.mesh.count) for (const a of [b.shadow.mesh.instanceMatrix, b.shadow.row]) a.needsUpdate = true
    }
  }

  dispose(): void {
    this.disposed = true
    this.bones.dispose()
    for (const lods of this.batches.values()) (lods[0].mesh.material as THREE.MeshStandardMaterial).map?.dispose()
  }
}

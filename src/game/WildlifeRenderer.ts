import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { blob, rod, slab, smoothMaterial, tube } from './organic'
import type { Animal, Species } from './PreserveManager'

const CAPACITY = 60
const HIDE = new THREE.Color('#8a6242')
const BACK = new THREE.Color('#6a4a32')
const PALE = new THREE.Color('#d9c8ac')
const HORN = '#b59b78'
const HOOF = '#241c17'

/** Dark along the back and pale underneath, as most wild animals are. */
const coat = (back: THREE.Color, side: THREE.Color, belly: THREE.Color) => (_: THREE.Vector3, up: number) => (up > 0 ? side.clone().lerp(back, up) : side.clone().lerp(belly, Math.min(1, -up * 1.5)))
const deerCoat = coat(BACK, HIDE, PALE)
const feathers = (back: string, side: string, belly: string) => coat(new THREE.Color(back), new THREE.Color(side), new THREE.Color(belly))

function antlers(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    // The beam sweeps back, out and then forward, with tines rising from it.
    parts.push(tube([[0.1, 0.09, s * 0.022], [0.075, 0.16, s * 0.07], [0.09, 0.23, s * 0.115], [0.16, 0.27, s * 0.12], [0.2, 0.275, s * 0.09]], [[0.0085, 0.0085], [0.0075, 0.0075], [0.0065, 0.0065], [0.005, 0.005], [0.002, 0.002]], HORN, 7))
    for (const [x, y, z, h] of [[0.08, 0.15, 0.06, 0.05], [0.085, 0.215, 0.105, 0.1], [0.125, 0.255, 0.12, 0.09], [0.165, 0.272, 0.115, 0.06]]) parts.push(tube([[x, y, s * z], [x + 0.018, y + h * 0.6, s * z], [x + 0.014, y + h, s * z * 0.96]], [[0.006, 0.006], [0.0045, 0.0045], [0.001, 0.001]], HORN, 6))
  }
  return mergeGeometries(parts)
}

type PartName = 'deer' | 'deerLeg' | 'deerHead' | 'antlers' | 'turkey' | 'pheasant' | 'duck' | 'wing'

/** Every model faces +x with its feet at the origin. Heads, legs and wings hang from their joints. */
export const MODELS: Record<PartName, () => THREE.BufferGeometry> = {
  deer: () => mergeGeometries([
    tube([[-0.225, 0.375, 0], [-0.17, 0.385, 0], [-0.06, 0.365, 0], [0.07, 0.355, 0], [0.17, 0.37, 0], [0.235, 0.4, 0]], [[0.03, 0.04], [0.066, 0.078], [0.07, 0.078], [0.07, 0.088], [0.06, 0.082], [0.035, 0.05]], deerCoat, 16),
    // Haunches and shoulders.
    ...[-1, 1].flatMap((s) => [blob([0.075, 0.095, 0.036], [-0.155, 0.345, s * 0.042], deerCoat, [0, 0, 0.25]), blob([0.055, 0.085, 0.032], [0.15, 0.335, s * 0.042], deerCoat, [0, 0, -0.2])]),
    tube([[-0.225, 0.4, 0], [-0.265, 0.375, 0], [-0.28, 0.325, 0]], [[0.018, 0.012], [0.024, 0.014], [0.008, 0.006]], (_, up) => (up > 0 ? BACK : new THREE.Color('#f1ebdf')), 8),
  ]),
  deerLeg: () => mergeGeometries([
    tube([[0.005, 0.03, 0], [0.004, -0.05, 0], [-0.008, -0.125, 0], [0.002, -0.2, 0], [0.006, -0.262, 0]], [[0.024, 0.036], [0.018, 0.024], [0.011, 0.013], [0.0085, 0.009], [0.0095, 0.011]], (q) => HIDE.clone().lerp(new THREE.Color('#a98a68'), Math.min(1, -q.y * 3)), 8),
    tube([[0.006, -0.258, 0], [0.012, -0.274, 0], [0.018, -0.288, 0]], [[0.01, 0.012], [0.012, 0.015], [0.012, 0.016]], HOOF, 8),
  ]),
  deerHead: () => mergeGeometries([
    tube([[-0.02, -0.03, 0], [0.035, 0.05, 0], [0.075, 0.135, 0], [0.105, 0.195, 0]], [[0.046, 0.066], [0.036, 0.05], [0.028, 0.036], [0.026, 0.032]], (q, up) => deerCoat(q, up).lerp(PALE, q.x > 0.06 && q.y < 0.14 && up < 0 ? 0.6 : 0), 14),
    tube([[0.075, 0.2, 0], [0.12, 0.212, 0], [0.175, 0.195, 0], [0.225, 0.172, 0], [0.242, 0.165, 0]], [[0.022, 0.026], [0.032, 0.036], [0.024, 0.027], [0.0155, 0.018], [0.012, 0.013]], (q, up) => deerCoat(q, up).lerp(PALE, q.x > 0.2 || up < -0.3 ? 0.6 : 0), 14),
    blob([0.009, 0.009, 0.012], [0.246, 0.171, 0], '#17120f'),
    ...[-1, 1].flatMap((s) => [
      blob([0.008, 0.0085, 0.005], [0.147, 0.214, s * 0.0275], '#120d0a'),
      tube([[0.092, 0.225, s * 0.022], [0.078, 0.258, s * 0.058], [0.07, 0.275, s * 0.092]], [[0.008, 0.01], [0.007, 0.021], [0.002, 0.003]], (_, up) => (up > 0 ? BACK : PALE), 8),
    ]),
  ]),
  antlers: () => antlers().translate(0, 0.13, 0),
  turkey: () => {
    const body = feathers('#33241b', '#4d3526', '#2c211b')
    const fan: THREE.BufferGeometry[] = []
    for (let i = 0; i < 17; i++) {
      const a = (i / 16 - 0.5) * 2.7
      // Each tail feather is banded, dark then pale at the tip.
      fan.push(paintFeather(0.21, 0.03).rotateX(a).translate(-0.12, 0.215, 0))
    }
    return mergeGeometries([
      tube([[-0.14, 0.23, 0], [-0.08, 0.215, 0], [0.02, 0.195, 0], [0.09, 0.215, 0], [0.12, 0.25, 0]], [[0.03, 0.03], [0.08, 0.075], [0.095, 0.098], [0.07, 0.08], [0.03, 0.035]], body, 14),
      ...fan,
      tube([[0.09, 0.24, 0], [0.118, 0.3, 0], [0.125, 0.355, 0], [0.14, 0.39, 0]], [[0.032, 0.034], [0.017, 0.018], [0.013, 0.014], [0.012, 0.012]], (q) => new THREE.Color('#a8483c').lerp(new THREE.Color('#7f97ad'), Math.min(1, Math.max(0, (q.y - 0.3) * 10))), 10),
      blob([0.022, 0.017, 0.015], [0.148, 0.397, 0], '#8fa6b8'), blob([0.006, 0.02, 0.005], [0.166, 0.375, 0], '#b23a30'), tube([[0.164, 0.398, 0], [0.18, 0.394, 0], [0.19, 0.385, 0]], [[0.006, 0.006], [0.005, 0.005], [0.001, 0.001]], '#c9a55e', 6),
      ...[-1, 1].flatMap((s) => [tube([[0.01, 0.12, s * 0.04], [0, 0.07, s * 0.042], [0.012, 0.01, s * 0.042]], [[0.016, 0.02], [0.007, 0.008], [0.005, 0.006]], '#a5705a', 7), ...[-0.5, 0, 0.5].map((t) => tube([[0.012, 0.008, s * 0.042], [0.045, 0.005, s * 0.042 + t * 0.035]], [[0.005, 0.005], [0.002, 0.002]], '#a5705a', 6))]),
    ])
  },
  pheasant: () => {
    const body = feathers('#7a4424', '#a5592c', '#6b2f1c')
    return mergeGeometries([
      tube([[-0.09, 0.145, 0], [-0.04, 0.13, 0], [0.025, 0.12, 0], [0.065, 0.14, 0]], [[0.018, 0.016], [0.045, 0.042], [0.05, 0.052], [0.026, 0.03]], body, 12),
      tube([[-0.08, 0.15, 0], [-0.2, 0.16, 0], [-0.36, 0.175, 0]], [[0.022, 0.006], [0.014, 0.004], [0.002, 0.002]], (q) => new THREE.Color(Math.sin(q.x * 160) > 0.4 ? '#4a321f' : '#b08a55'), 8, 6),
      tube([[0.058, 0.14, 0], [0.078, 0.175, 0], [0.086, 0.205, 0]], [[0.026, 0.028], [0.014, 0.015], [0.013, 0.013]], (q) => new THREE.Color(q.y > 0.152 && q.y < 0.166 ? '#efeadd' : '#17443a'), 10, 6),
      blob([0.02, 0.016, 0.015], [0.092, 0.213, 0], '#17443a'), blob([0.011, 0.009, 0.0165], [0.099, 0.213, 0], '#b0291f'), tube([[0.108, 0.213, 0], [0.122, 0.207, 0]], [[0.005, 0.005], [0.001, 0.001]], '#cbb98a', 6),
      ...[-1, 1].map((s) => tube([[0.005, 0.085, s * 0.02], [0, 0.04, s * 0.021], [0.014, 0.004, s * 0.021]], [[0.009, 0.01], [0.0045, 0.005], [0.005, 0.004]], '#9a8c74', 6)),
    ])
  },
  duck: () => {
    const body = feathers('#77756c', '#a3a196', '#bdbab0')
    return mergeGeometries([
      tube([[-0.13, 0.075, 0], [-0.08, 0.055, 0], [0, 0.048, 0], [0.07, 0.055, 0], [0.105, 0.075, 0]], [[0.014, 0.01], [0.044, 0.034], [0.055, 0.045], [0.044, 0.042], [0.018, 0.022]], (q, up) => (q.x > 0.055 ? new THREE.Color('#5b3524') : q.x < -0.09 ? new THREE.Color(q.x < -0.115 ? '#e3dfd3' : '#1f2023') : body(q, up)), 14, 4),
      tube([[0.085, 0.07, 0], [0.105, 0.115, 0], [0.115, 0.145, 0]], [[0.024, 0.026], [0.015, 0.016], [0.015, 0.016]], (q) => new THREE.Color(q.y > 0.098 && q.y < 0.107 ? '#efece2' : q.y < 0.098 ? '#5b3524' : '#14533f'), 10, 6),
      blob([0.025, 0.019, 0.018], [0.125, 0.157, 0], '#14533f'), blob([0.0035, 0.0035, 0.002], [0.134, 0.162, 0.0165], '#0c0c0c'), blob([0.0035, 0.0035, 0.002], [0.134, 0.162, -0.0165], '#0c0c0c'),
      tube([[0.144, 0.155, 0], [0.165, 0.148, 0], [0.182, 0.146, 0]], [[0.01, 0.008], [0.0105, 0.0045], [0.0095, 0.002]], '#c9b23e', 8),
    ])
  },
  wing: () => mergeGeometries([0, 1, 2, 3, 4, 5, 6].map((i) => blob([0.05 - i * 0.003, 0.0035, 0.045], [-0.012 - i * 0.004, -i * 0.0012, 0.03 + i * 0.03], i > 4 ? '#3f372e' : i % 2 ? '#7a6a57' : '#8b7a66', [0, 0.35 + i * 0.06, 0]))),
}

/** One long feather standing up from the tail. */
function paintFeather(length: number, width: number): THREE.BufferGeometry {
  return tube([[0, 0, 0], [-0.012, length * 0.5, 0], [-0.03, length, 0]], [[width * 0.35, 0.002], [width, 0.002], [width * 0.9, 0.001]], (q) => new THREE.Color(q.y > length * 0.93 ? '#cdb48e' : q.y > length * 0.82 ? '#211812' : Math.sin(q.y * 210) > 0.3 ? '#4a3021' : '#75492e'), 6, 8)
}

const HIPS: Record<Species, number> = { deer: 0.29, turkey: 0, pheasant: 0, duck: 0 }

/** Draws the animals, a flying clay, and the gun in the player's hands. */
export class WildlifeRenderer {
  readonly group = new THREE.Group()
  private readonly meshes: Record<PartName, THREE.InstancedMesh>
  private readonly counts = new Map<PartName, number>()
  private readonly clay: THREE.Mesh
  private readonly guns: Record<'rifle' | 'shotgun', THREE.Mesh>
  private readonly heightAt: (x: number, z: number) => number

  constructor(heightAt: (x: number, z: number) => number) {
    this.heightAt = heightAt
    const material = smoothMaterial('coat')
    this.meshes = Object.fromEntries(Object.entries(MODELS).map(([name, build]) => {
      const mesh = new THREE.InstancedMesh(build(), material, CAPACITY * (name === 'deerLeg' ? 4 : 2))
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      this.group.add(mesh)
      return [name, mesh]
    })) as unknown as Record<PartName, THREE.InstancedMesh>
    this.clay = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.035, 14), new THREE.MeshLambertMaterial({ color: '#ff6b1f', emissive: '#7a2a00' }))
    const gun = (barrel: number, thick: number, scope: boolean) => {
      const steel = '#2a2d31'
      const walnut = (q: THREE.Vector3) => new THREE.Color('#5a3520').multiplyScalar(1 + 0.22 * Math.sin(q.z * 90 + Math.sin(q.y * 300) * 2))
      const parts = [
        ...(scope ? [rod(thick * 0.42, thick * 0.5, barrel, [0, 0.008, -barrel / 2 - 0.02], steel, [-Math.PI / 2, 0, 0])] : [-1, 1].map((s) => rod(0.0065, 0.007, barrel, [s * 0.0068, 0.008, -barrel / 2 - 0.02], steel, [-Math.PI / 2, 0, 0]))),
        // Fore-end, receiver, grip and stock.
        tube([[0, -0.004, -0.17], [0, -0.006, -0.1], [0, -0.004, -0.03]], [[0.007, 0.007], [0.0115, 0.01], [0.011, 0.011]], walnut, 12),
        slab([0.02, 0.026, 0.07], [0, 0.002, 0.005], '#3a3e44', 0.006),
        tube([[0, -0.004, 0.035], [0, -0.018, 0.065], [0, -0.022, 0.1], [0, -0.03, 0.17], [0, -0.034, 0.22]], [[0.0095, 0.011], [0.0085, 0.0105], [0.01, 0.017], [0.0115, 0.025], [0.0115, 0.028]], walnut, 12),
      ]
      if (scope) parts.push(rod(0.0068, 0.0068, 0.12, [0, 0.032, -0.02], '#15171a', [Math.PI / 2, 0, 0]), rod(0.0115, 0.0085, 0.03, [0, 0.032, -0.09], '#15171a', [-Math.PI / 2, 0, 0], 20), rod(0.0085, 0.0105, 0.026, [0, 0.032, 0.05], '#15171a', [-Math.PI / 2, 0, 0], 20), slab([0.007, 0.014, 0.01], [0, 0.02, -0.045], '#15171a', 0.002), slab([0.007, 0.014, 0.01], [0, 0.02, 0.015], '#15171a', 0.002))
      const mesh = new THREE.Mesh(mergeGeometries(parts), smoothMaterial('paint'))
      mesh.visible = false
      return mesh
    }
    this.guns = { rifle: gun(0.34, 0.012, true), shotgun: gun(0.3, 0.02, false) }
    this.group.add(this.clay, this.guns.rifle, this.guns.shotgun)
  }

  private add(name: PartName, m: THREE.Matrix4): void {
    const n = this.counts.get(name) ?? 0
    const mesh = this.meshes[name]
    if (n >= mesh.instanceMatrix.count) return
    mesh.setMatrixAt(n, m)
    this.counts.set(name, n + 1)
  }

  update(animals: readonly Animal[], time: number, clay: { x: number; y: number; z: number } | null, weapon: { kind: 'rifle' | 'shotgun'; kick: number } | null, eye: THREE.Camera): void {
    this.counts.clear()
    for (const a of animals) this.draw(a, time)
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = this.counts.get(name as PartName) ?? 0
      mesh.instanceMatrix.needsUpdate = true
    }
    this.clay.visible = clay !== null
    if (clay) {
      this.clay.position.set(clay.x, clay.y, clay.z)
      this.clay.rotation.set(0.25, time * 12, 0.1)
    }
    for (const [kind, gun] of Object.entries(this.guns)) {
      gun.visible = weapon?.kind === kind
      if (!weapon || !gun.visible) continue
      gun.position.set(0.06, -0.075 + weapon.kick * 0.15, -0.16 + weapon.kick * 0.5).applyMatrix4(eye.matrixWorld)
      gun.quaternion.copy(eye.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(weapon.kick * 1.2 + 0.03, 0.06, 0)))
    }
  }

  private draw(a: Animal, time: number): void {
    const flying = a.state === 'fly' && a.lift > 0.02
    const down = a.state === 'down'
    const y = Math.max(0, this.heightAt(a.x, a.z)) + a.lift + (a.kind === 'duck' && !flying ? -0.01 + Math.sin(time * 1.6 + a.id) * 0.012 : 0)
    const root = new THREE.Matrix4().makeRotationY(-a.heading)
    // A taken animal lies on its side, sinking away at the end.
    if (down) root.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 * Math.min(1, (5 - a.timer) * 4)))
    const size = a.size * (down ? Math.min(1, a.timer) : 1)
    root.scale(new THREE.Vector3(size, size, size)).setPosition(a.x, y, a.z)
    const joint = (x: number, h: number, z: number, turn: THREE.Matrix4) => root.clone().multiply(new THREE.Matrix4().makeTranslation(x, h, z)).multiply(turn)
    this.add(a.kind, root)
    if (a.kind === 'deer') {
      const run = a.state === 'flee' ? 15 : 6
      const reach = a.speed > 0.05 && !down ? (a.state === 'flee' ? 0.75 : 0.35) : 0
      for (const [i, x, z] of [[0, 0.16, 0.05], [1, 0.16, -0.05], [1, -0.16, 0.05], [0, -0.16, -0.05]]) this.add('deerLeg', joint(x, HIPS.deer, z, new THREE.Matrix4().makeRotationZ(Math.sin(time * run + a.id + i * Math.PI) * reach)))
      const eating = a.state === 'graze' || a.state === 'drink'
      const head = joint(0.18, 0.41, 0, new THREE.Matrix4().makeRotationZ(eating ? -1.75 + Math.sin(time * 2 + a.id) * 0.08 : Math.sin(time * 0.6 + a.id) * 0.08))
      this.add('deerHead', head)
      if (a.points) {
        const spread = 0.65 + a.points * 0.05
        this.add('antlers', head.clone().scale(new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(0.12, 0.2, 0)).scale(new THREE.Vector3(spread, spread, spread)).multiply(new THREE.Matrix4().makeTranslation(-0.12, -0.2, 0)))
      }
      return
    }
    const at = a.kind === 'turkey' ? 0.225 : a.kind === 'pheasant' ? 0.145 : 0.072
    const near = a.kind === 'turkey' ? 0.088 : 0.046
    const long = a.kind === 'turkey' ? 0.8 : 0.55
    const flap = Math.sin(time * 22 + a.id) * 0.8
    for (const s of [1, -1]) {
      if (flying) {
        this.add('wing', joint(0, at, s * 0.03, new THREE.Matrix4().makeRotationX(-s * flap).scale(new THREE.Vector3(1, 1, s))))
        continue
      }
      // At rest the wing lies along the flank, tip towards the tail.
      const fold = new THREE.Matrix4().makeBasis(new THREE.Vector3(0.15, 0.98, -s * 0.25), new THREE.Vector3(0, s * 0.25, 1), new THREE.Vector3(-1, 0.12, -s * 0.12))
      this.add('wing', joint(0.045, at, s * near, fold.scale(new THREE.Vector3(1, 1, long))))
    }
  }
}

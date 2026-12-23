import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Guest, Person, Tone } from './AgentManager'
import { MAX_GUESTS, MAX_PER_ROLE } from './GameBalanceConfig'
import { STEEL, WHITE, WOOD, box, cone, cylinder, modelMaterial, part } from './modelParts'
import { ROLES } from './types'

const CAPACITY = MAX_GUESTS + MAX_PER_ROLE * ROLES.length + 8
const HIP = 0.21
const SHOULDER = 0.42
const MAX_BUBBLES = 9

/** What each pose does to a body. Angles are in radians and limbs swing forward for positive values. */
interface Shape {
  legs: [number, number]
  arms: [number, number]
  /** Sideways swing of both arms, for golf. */
  sweep: number
  /** Lean back about the hips. */
  lean: number
  lift: number
  /** Extra turn of the body from the heading. */
  yaw: number
}

const SKINS = ['#dda37c', '#8d5a3a', '#f0c3a0', '#5f3b27', '#c58a60']

function shapeOf({ pose, moving, id, swing }: Person, t: number): Shape {
  const s: Shape = { legs: [0, 0], arms: [0.08, 0.08], sweep: 0, lean: 0, lift: 0, yaw: 0 }
  const stride = Math.sin(t * 9 + id) * 0.65
  if (moving) {
    s.legs = [stride, -stride]
    s.arms = [-stride * 0.8, stride * 0.8]
    s.lift = Math.abs(Math.cos(t * 9 + id)) * 0.02
  }
  switch (pose) {
    case 'sit':
      return { ...s, legs: [1.45, 1.45], arms: [0.7 + 0.35 * Math.max(0, Math.sin(t * 1.3 + id)), 0.6], lift: 0.02 }
    case 'lounge':
      return { ...s, legs: [0, 0], arms: [2.6, 2.6], lean: 1.25, lift: 0 }
    case 'swing': {
      // Back slowly, then through fast.
      const f = (t * 0.42 + id * 0.3) % 1
      const sweep = f < 0.55 ? -2.2 * Math.sin((f / 0.55) * (Math.PI / 2)) : f < 0.65 ? -2.2 + ((f - 0.55) / 0.1) * 4.3 : 2.1 * (1 - (f - 0.65) / 0.35)
      return { ...s, arms: [0.45, 0.45], sweep, yaw: Math.PI / 2 }
    }
    case 'putt':
      return { ...s, arms: [0.55, 0.55], sweep: Math.sin(t * 2.6 + id) * 0.4, lean: -0.2, yaw: Math.PI / 2 }
    case 'racket':
      // Drawn back while waiting, then a full swing across the body.
      if (swing !== undefined) return { ...s, arms: [-0.2 + (moving ? stride * 0.4 : 0), swing < 0.3 ? -0.7 + (swing / 0.3) * 3.1 : 0.9 + (moving ? stride * 0.3 : 0)] }
      return { ...s, arms: [-0.3 + (moving ? stride * 0.4 : 0), 1.1 + Math.sin(t * 5.5 + id * 2) * 0.9] }
    case 'work':
      return { ...s, arms: [0.95 + Math.sin(t * 5) * 0.12, 0.95 - Math.sin(t * 5) * 0.12], legs: [stride * 0.5, -stride * 0.5], lean: -0.12 }
    case 'cart':
      return { ...s, legs: [1.35, 1.35], arms: [1, 1], lift: 0.06 }
    case 'jetski':
      return { ...s, legs: [0.9, 0.9], arms: [1.15, 1.15], lean: -0.15, lift: 0.1 }
    case 'paddle':
      return { ...s, arms: [1 + Math.sin(t * 2.4 + id) * 0.7, 0.8 + Math.sin(t * 2.4 + id) * 0.7], legs: [0.1, -0.1], lift: 0.05 }
    case 'aim':
      return { ...s, arms: [1.45, 1.45] }
    case 'cheer': {
      const up = Math.sin(t * 0.9 + id * 1.7) > 0.25
      return up ? { ...s, arms: [2.7 + Math.sin(t * 10 + id) * 0.25, 2.7 - Math.sin(t * 10 + id) * 0.25], lift: Math.abs(Math.sin(t * 7 + id)) * 0.04 } : s
    }
    default:
      return s
  }
}

type Limb = 'leg' | 'arm' | 'torso' | 'head' | 'hat'
type Thing = 'club' | 'racket' | 'gun' | 'broom' | 'mower' | 'suitcase' | 'sack' | 'cart' | 'jetski' | 'paddle'

/** Every limb hangs from its pivot at the origin. */
const LIMBS: Record<Limb, () => THREE.BufferGeometry> = {
  leg: () => mergeGeometries([part(box(0.075, 0.2, 0.075), '#e9dfc8', { at: [0, -0.1, 0] }), part(box(0.11, 0.04, 0.08), '#4a3425', { at: [0.02, -0.19, 0] })]),
  arm: () => part(box(0.055, 0.2, 0.055), WHITE, { at: [0, -0.09, 0] }),
  torso: () => part(box(0.13, 0.23, 0.19), WHITE, { at: [0, 0.115, 0] }),
  head: () => part(new THREE.IcosahedronGeometry(0.09, 1), WHITE, { at: [0, 0.33, 0] }),
  hat: () => mergeGeometries([part(cylinder(0.075, 0.095, 0.06, 8), WHITE, { at: [0, 0.405, 0] }), part(box(0.09, 0.015, 0.13), WHITE, { at: [0.09, 0.385, 0] })]),
}

const wheel = (x: number, z: number, r: number) => part(cylinder(r, r, 0.05, 8), '#26292d', { at: [x, r, z], turn: [Math.PI / 2, 0, 0] })

const THINGS: Record<Thing, () => THREE.BufferGeometry> = {
  // Held things hang from the hand, along the arm.
  club: () => mergeGeometries([part(cylinder(0.009, 0.009, 0.36, 4), '#565d66', { at: [0, -0.32, 0] }), part(box(0.07, 0.03, 0.03), '#30343a', { at: [0.02, -0.5, 0] })]),
  racket: () => mergeGeometries([part(box(0.015, 0.13, 0.015), WOOD, { at: [0, -0.24, 0] }), part(new THREE.TorusGeometry(0.065, 0.01, 4, 10), '#d8463c', { at: [0, -0.37, 0] }), part(cylinder(0.06, 0.06, 0.004, 10), '#f4f6f0', { at: [0, -0.37, 0], turn: [Math.PI / 2, 0, 0] })]),
  gun: () => mergeGeometries([part(box(0.022, 0.42, 0.022), '#30343a', { at: [0.03, -0.3, 0] }), part(box(0.035, 0.16, 0.05), WOOD, { at: [0.03, -0.06, 0] })]),
  broom: () => mergeGeometries([part(cylinder(0.01, 0.01, 0.46, 4), WOOD, { at: [0, -0.3, 0], turn: [0, 0, 0.5] }), part(box(0.05, 0.07, 0.17), '#d9b45b', { at: [0.12, -0.5, 0] })]),
  // Ground things stand at the feet.
  mower: () => mergeGeometries([part(box(0.24, 0.1, 0.24), '#d8463c', { at: [0.42, 0.11, 0] }), part(box(0.1, 0.08, 0.12), STEEL, { at: [0.42, 0.2, 0] }), part(box(0.3, 0.015, 0.02), STEEL, { at: [0.21, 0.24, 0.08], turn: [0, 0, -0.5] }), part(box(0.3, 0.015, 0.02), STEEL, { at: [0.21, 0.24, -0.08], turn: [0, 0, -0.5] }), wheel(0.34, 0.13, 0.05), wheel(0.34, -0.13, 0.05), wheel(0.5, 0.13, 0.05), wheel(0.5, -0.13, 0.05)]),
  suitcase: () => mergeGeometries([part(box(0.17, 0.17, 0.08), '#a4552f', { at: [0, 0.12, 0.2] }), part(box(0.175, 0.02, 0.085), '#f2b632', { at: [0, 0.14, 0.2] }), part(box(0.06, 0.03, 0.02), STEEL, { at: [0, 0.22, 0.2] })]),
  sack: () => mergeGeometries([part(cylinder(0.08, 0.1, 0.18, 7), '#d9b877', { at: [0.2, 0.28, 0] }), part(cone(0.05, 0.08, 6), '#c39055', { at: [0.2, 0.4, 0] })]),
  cart: () => mergeGeometries([
    part(box(0.72, 0.09, 0.36), WHITE, { at: [0, 0.14, 0] }), part(box(0.14, 0.18, 0.34), '#1f6b4a', { at: [0.3, 0.22, 0] }), part(box(0.2, 0.08, 0.32), '#f2e3bd', { at: [-0.04, 0.21, 0] }),
    part(box(0.05, 0.2, 0.32), '#f2e3bd', { at: [-0.15, 0.32, 0] }), part(box(0.62, 0.025, 0.38), WHITE, { at: [0, 0.76, 0] }),
    ...[[0.26, 0.16], [0.26, -0.16], [-0.28, 0.16], [-0.28, -0.16]].map(([x, z]) => part(box(0.02, 0.55, 0.02), STEEL, { at: [x, 0.48, z] })),
    ...[[0.24, 0.17], [0.24, -0.17], [-0.24, 0.17], [-0.24, -0.17]].map(([x, z]) => wheel(x, z, 0.08)),
    part(cylinder(0.05, 0.045, 0.24, 6), '#d8463c', { at: [-0.32, 0.34, 0.07] }), part(cylinder(0.05, 0.045, 0.24, 6), '#2f6fd0', { at: [-0.32, 0.34, -0.07] }),
  ]),
  jetski: () => jetskiGeometry('#ff5d73'),
  paddle: () => mergeGeometries([part(new THREE.CapsuleGeometry(0.13, 0.6, 3, 8), '#ffd23f', { turn: [0, 0, Math.PI / 2], at: [0, 0.03, 0] }), part(cylinder(0.01, 0.01, 0.6, 4), WOOD, { at: [0.14, 0.32, 0.12], turn: [0.2, 0, 0] })]),
}

/** Also used by the jet ski slalom, at a larger size. */
export function jetskiGeometry(color: string): THREE.BufferGeometry {
  return mergeGeometries([
    part(box(0.5, 0.1, 0.22), color, { at: [-0.04, 0.06, 0] }),
    part(cone(0.13, 0.26, 4), color, { at: [0.32, 0.075, 0], turn: [0, 0, -Math.PI / 2] }),
    part(box(0.3, 0.08, 0.12), '#26292d', { at: [-0.12, 0.15, 0] }),
    part(box(0.12, 0.13, 0.14), WHITE, { at: [0.14, 0.17, 0] }),
    part(box(0.03, 0.03, 0.24), '#26292d', { at: [0.1, 0.27, 0] }),
    part(box(0.46, 0.02, 0.23), WHITE, { at: [-0.04, 0.04, 0] }),
  ])
}

const HELD: Record<string, Thing | undefined> = { club: 'club', racket: 'racket', gun: 'gun', broom: 'broom', mower: 'mower', suitcase: 'suitcase', sack: 'sack' }
const IN_HAND = new Set<Thing>(['club', 'racket', 'gun', 'broom'])

const FACES: Record<Tone, string> = {
  good: '<circle cx="9" cy="9" r="8" fill="#58c46a"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5 10.5 Q9 15 13 10.5" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
  bad: '<circle cx="9" cy="9" r="8" fill="#ff8c6b"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5 13 Q9 9 13 13" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
  info: '<circle cx="9" cy="9" r="8" fill="#ffd23f"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5.5 11.8 H12.5" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
}

/** Draws every guest and staff member as jointed low-poly figures, with the thoughts of the nearest few. */
export class PeopleRenderer {
  readonly group = new THREE.Group()
  private readonly limbs = {} as Record<Limb, THREE.InstancedMesh>
  private readonly things = {} as Record<Thing, THREE.InstancedMesh>
  private readonly shadows: THREE.InstancedMesh
  private readonly bubbles: { element: HTMLDivElement; text: string }[] = []
  private readonly root = new THREE.Matrix4()
  private readonly joint = new THREE.Matrix4()
  private readonly turn = new THREE.Matrix4()
  private readonly color = new THREE.Color()
  private readonly host: HTMLElement
  private readonly heightAt: (x: number, z: number) => number
  private counts = new Map<THREE.InstancedMesh, number>()

  constructor(host: HTMLElement, heightAt: (x: number, z: number) => number) {
    this.host = host
    this.heightAt = heightAt
    const add = (geometry: THREE.BufferGeometry, capacity: number) => {
      const mesh = new THREE.InstancedMesh(geometry, modelMaterial(), capacity)
      mesh.frustumCulled = false
      mesh.count = 0
      this.group.add(mesh)
      return mesh
    }
    for (const [name, build] of Object.entries(LIMBS)) {
      const mesh = add(build(), CAPACITY * (name === 'leg' || name === 'arm' ? 2 : 1))
      if (name !== 'leg') mesh.setColorAt(0, new THREE.Color())
      this.limbs[name as Limb] = mesh
    }
    for (const [name, build] of Object.entries(THINGS)) this.things[name as Thing] = add(build(), CAPACITY)
    // People move every frame, so soft discs stand in for real shadows.
    this.shadows = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0d2b1a', transparent: true, opacity: 0.3, depthWrite: false }), CAPACITY)
    this.shadows.frustumCulled = false
    this.group.add(this.shadows)
    for (let i = 0; i < MAX_BUBBLES; i++) {
      const element = document.createElement('div')
      element.className = 'thought'
      element.setAttribute('aria-hidden', 'true')
      element.style.display = 'none'
      host.appendChild(element)
      this.bubbles.push({ element, text: '' })
    }
  }

  /** Actors in a mini-game are drawn to their own scale. */
  update(people: Iterable<Person>, time: number, actors: readonly Person[] = [], scale = 1): void {
    this.counts.clear()
    for (const p of people) if (p.visible) this.draw(p, time, 1)
    for (const p of actors) this.draw(p, time, scale)
    for (const mesh of [...Object.values(this.limbs), ...Object.values(this.things), this.shadows]) {
      mesh.count = this.counts.get(mesh) ?? 0
      if (!mesh.count) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  private put(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4, color?: string): void {
    const n = this.counts.get(mesh) ?? 0
    if (n >= mesh.instanceMatrix.count) return
    mesh.setMatrixAt(n, matrix)
    if (color) mesh.setColorAt(n, this.color.set(color))
    this.counts.set(mesh, n + 1)
  }

  private draw(p: Person, time: number, scale: number): void {
    const afloat = p.pose === 'jetski' || p.pose === 'paddle'
    const s = shapeOf(p, time)
    const y = p.y ?? (afloat ? 0.03 + Math.sin(time * 2 + p.id) * 0.03 : this.heightAt(p.shownX, p.shownZ) + 0.02)
    const { root, joint, turn } = this
    const size = scale * (0.96 + ((p.id * 0.618) % 1) * 0.12)
    const stand = (yaw: number) => {
      root.makeRotationY(-yaw)
      if (p.tilt) root.multiply(turn.makeRotationX(p.tilt))
      root.scale(new THREE.Vector3(size, size, size)).setPosition(p.shownX, y, p.shownZ)
    }

    stand(p.heading)
    if (!afloat) this.put(this.shadows, root)
    const thing = p.pose === 'cart' ? 'cart' : p.pose === 'jetski' ? 'jetski' : p.pose === 'paddle' ? 'paddle' : p.prop ? HELD[p.prop] : undefined
    if (thing && !IN_HAND.has(thing)) this.put(this.things[thing], root)

    // Golfers stand side-on to the target.
    if (s.yaw) stand(p.heading - s.yaw)
    // Lean the whole body about the hips.
    joint.makeTranslation(0, HIP + s.lift, 0)
    root.multiply(joint)
    if (s.lean) root.multiply(turn.makeRotationZ(s.lean))
    const skin = SKINS[p.id % SKINS.length]
    this.put(this.limbs.torso, root, p.shirt)
    this.put(this.limbs.head, root, skin)
    this.put(this.limbs.hat, root, p.hat)
    for (const side of [0, 1]) {
      const z = side ? 0.05 : -0.05
      this.put(this.limbs.leg, joint.copy(root).multiply(turn.makeRotationZ(s.legs[side]).setPosition(0, 0, z)))
      joint.copy(root).multiply(turn.makeTranslation(0, SHOULDER - HIP, s.sweep ? z * 0.6 : z * 2.45))
      if (s.sweep) joint.multiply(turn.makeRotationX(-s.sweep))
      joint.multiply(turn.makeRotationZ(s.arms[side]))
      this.put(this.limbs.arm, joint, p.shirt)
      if (side && thing && IN_HAND.has(thing)) this.put(this.things[thing], joint)
    }
  }

  /** Place bubbles over the thinkers closest to the middle of the view. */
  think(guests: readonly Guest[], project: (x: number, z: number) => { x: number; y: number }, shown: boolean): void {
    const box = this.host.getBoundingClientRect()
    const found: { guest: Guest; x: number; y: number; off: number }[] = []
    if (shown) {
      for (const guest of guests) {
        if (!guest.thought || !guest.visible) continue
        const at = project(guest.shownX, guest.shownZ)
        const x = at.x - box.left
        const y = at.y - box.top
        if (x < 20 || y < 60 || x > box.width - 20 || y > box.height) continue
        found.push({ guest, x, y, off: Math.hypot(x - box.width / 2, y - box.height / 2) })
      }
      found.sort((a, b) => a.off - b.off)
    }
    this.bubbles.forEach((b, i) => {
      const item = found[i]
      b.element.style.display = item ? '' : 'none'
      if (!item) return
      const { text, tone, age } = item.guest.thought!
      const key = `${tone}${text}`
      if (b.text !== key) {
        b.text = key
        b.element.innerHTML = `<svg viewBox="0 0 18 18" width="16" height="16">${FACES[tone]}</svg><span></span>`
        b.element.lastElementChild!.textContent = text
        b.element.dataset.tone = tone
      }
      b.element.style.opacity = String(Math.min(1, age * 5, (4 - age) * 2))
      b.element.style.transform = `translate(${item.x}px, ${item.y - 30}px) translate(-50%, -100%)`
    })
  }

  dispose(): void {
    for (const b of this.bubbles) b.element.remove()
  }
}

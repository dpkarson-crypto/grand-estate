import { Quaternion, Vector3 } from 'three'

/**
 * Poses for the realistic people. A pose says where the hips, feet and hands go, and the joints between are solved,
 * so feet stay planted and both hands meet on a golf grip whatever the height of the person.
 * Distances are metres. Vectors are [forward, up, right], and the person faces forward.
 */
export type Vec = [number, number, number]

export interface Stance {
  /** Hips from their standing position. */
  hips: Vec
  /** Forward tip of the hips. Negative leans back. */
  lean: number
  /** Extra forward bend of the back. */
  bend: number
  /** Turn of the chest to the left, on top of the hips. */
  twist: number
  hipTwist: number
  /** Head turn to the left, and nod down. */
  look: [number, number]
  /** Ankles from the ground under the hips, left then right, with the toes pointed down by `toe`. */
  feet: [Vec, Vec]
  toe: [number, number]
  /** How far the knees splay outward. */
  splay: number
  /** Hands from their own shoulders, left then right. */
  hands: [Vec, Vec]
  /** Where the elbows point. */
  elbows: [Vec, Vec]
  /** Both hands on one grip, measured from between the shoulders. Replaces `hands`. */
  grip?: Vec
  /** A held thing hangs from the right hand along this direction. */
  hold?: Vec
}

export const BONES = 17
const [ROOT, SPINE, CHEST, NECK, HEAD, UPPER_ARM, , , , , , THIGH] = Array.from({ length: BONES }, (_, i) => i)

export interface Rig {
  joints: Vector3[]
  /** Directions and hinge axes of each limb at rest: left arm, right arm, left leg, right leg. */
  limbs: { first: number; upper: number; lower: number; rest: [Quaternion, Quaternion]; }[]
  ankle: number
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const flip = (v: Vec, out: Vector3) => out.set(-v[2], v[1], v[0])

const a = new Vector3()
const b = new Vector3()
const c = new Vector3()
/** Rotation that takes the axes onto a limb pointing along `along`, hinged about `hinge`. */
function frame(along: Vector3, hinge: Vector3, out: Quaternion): Quaternion {
  a.copy(along).normalize()
  b.copy(hinge).addScaledVector(a, -hinge.dot(a)).normalize()
  c.crossVectors(a, b)
  // Columns a, b, c.
  const t = a.x + b.y + c.z
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1)
    out.set((b.z - c.y) * s, (c.x - a.z) * s, (a.y - b.x) * s, 0.25 / s)
  } else if (a.x > b.y && a.x > c.z) {
    const s = 2 * Math.sqrt(1 + a.x - b.y - c.z)
    out.set(0.25 * s, (b.x + a.y) / s, (c.x + a.z) / s, (b.z - c.y) / s)
  } else if (b.y > c.z) {
    const s = 2 * Math.sqrt(1 + b.y - a.x - c.z)
    out.set((b.x + a.y) / s, 0.25 * s, (c.y + b.z) / s, (c.x - a.z) / s)
  } else {
    const s = 2 * Math.sqrt(1 + c.z - a.x - b.y)
    out.set((c.x + a.z) / s, (c.y + b.z) / s, 0.25 * s, (a.y - b.x) / s)
  }
  return out
}

export function rigOf(points: number[][]): Rig {
  const joints = points.map(([x, y, z]) => new Vector3(x, y, z))
  const limbs = [UPPER_ARM, UPPER_ARM + 3, THIGH, THIGH + 3].map((first, i) => {
    const up = joints[first + 1].clone().sub(joints[first])
    const low = joints[first + 2].clone().sub(joints[first + 1])
    const hinge = i < 2 ? new Vector3().crossVectors(up, low) : new Vector3().crossVectors(new Vector3(0, 0, 1), joints[first + 2].clone().sub(joints[first]))
    return { first, upper: up.length(), lower: low.length(), rest: [frame(up, hinge, new Quaternion()).invert(), frame(low, hinge, new Quaternion()).invert()] as [Quaternion, Quaternion] }
  })
  return { joints, limbs, ankle: joints[THIGH + 2].y }
}

const Q = Array.from({ length: BONES }, () => new Quaternion())
const P = Array.from({ length: BONES }, () => new Vector3())
const turn = new Quaternion()
const target = new Vector3()
const pole = new Vector3()
const reach = new Vector3()
const elbow = new Vector3()
const hinge = new Vector3()
const seg = new Vector3()

/** Solve a stance for one skeleton. Writes twelve numbers per bone, as the top three rows of its matrix. */
export function solve(rig: Rig, s: Stance, out: Float32Array, offset: number): { grip: Vector3 } {
  const { joints: J } = rig
  const spin = (q: Quaternion, axis: Vector3, angle: number) => q.multiply(turn.setFromAxisAngle(axis, angle))
  const attach = (bone: number, parent: number) => P[bone].copy(J[bone]).sub(J[parent]).applyQuaternion(Q[parent]).add(P[parent])
  P[ROOT].copy(J[ROOT]).add(flip(s.hips, target))
  spin(spin(Q[ROOT].identity(), Y, s.hipTwist), X, s.lean)
  attach(SPINE, ROOT)
  spin(spin(Q[SPINE].copy(Q[ROOT]), Y, s.twist * 0.45), X, s.bend * 0.5)
  attach(CHEST, SPINE)
  spin(spin(Q[CHEST].copy(Q[SPINE]), Y, s.twist * 0.55), X, s.bend * 0.5)
  attach(NECK, CHEST)
  // The head faces where it looks, however the back is bent.
  spin(spin(Q[HEAD].identity(), Y, s.look[0]), X, s.look[1])
  Q[NECK].copy(Q[CHEST]).slerp(Q[HEAD], 0.5)
  attach(HEAD, NECK)

  rig.limbs.forEach((limb, i) => {
    const { first, upper, lower, rest } = limb
    const arm = i < 2
    const side = i % 2
    attach(first, arm ? CHEST : ROOT)
    if (!arm) {
      flip(s.feet[side], target).y += rig.ankle
      pole.set((side ? -1 : 1) * s.splay, 0, 1).applyAxisAngle(Y, s.hipTwist)
    } else if (s.grip) {
      target.copy(P[UPPER_ARM]).add(P[UPPER_ARM + 3]).multiplyScalar(0.5).add(flip(s.grip, reach))
      if (s.hold) target.addScaledVector(flip(s.hold, reach).normalize(), side ? 0.05 : -0.05)
      flip(s.elbows[side], pole)
    } else {
      flip(s.hands[side], target).add(P[first])
      flip(s.elbows[side], pole)
    }
    reach.copy(target).sub(P[first])
    const far = Math.min(reach.length(), (upper + lower) * 0.998)
    reach.normalize()
    pole.addScaledVector(reach, -pole.dot(reach)).normalize()
    const along = (upper * upper - lower * lower + far * far) / (2 * far)
    const out2 = Math.sqrt(Math.max(0, upper * upper - along * along))
    elbow.copy(P[first]).addScaledVector(reach, along).addScaledVector(pole, out2)
    hinge.crossVectors(pole, reach)
    P[first + 1].copy(elbow)
    P[first + 2].copy(P[first]).addScaledVector(reach, far)
    frame(seg.copy(elbow).sub(P[first]), hinge, Q[first]).multiply(rest[0])
    frame(seg.copy(P[first + 2]).sub(elbow), hinge, Q[first + 1]).multiply(rest[1])
    if (arm) Q[first + 2].copy(Q[first + 1])
    else spin(spin(Q[first + 2].identity(), Y, s.hipTwist), X, s.toe[side])
  })

  for (let i = 0; i < BONES; i++) {
    const { x, y, z, w } = Q[i]
    const p = P[i]
    const j = J[i]
    const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
    const o = offset + i * 12
    for (let r = 0; r < 3; r++) {
      out[o + r * 4] = m[r * 3]
      out[o + r * 4 + 1] = m[r * 3 + 1]
      out[o + r * 4 + 2] = m[r * 3 + 2]
      out[o + r * 4 + 3] = p.getComponent(r) - (m[r * 3] * j.x + m[r * 3 + 1] * j.y + m[r * 3 + 2] * j.z)
    }
  }
  // Just past the wrist, in the palm.
  const wrist = P[UPPER_ARM + 5]
  return { grip: elbow.copy(wrist).add(seg.copy(wrist).sub(P[UPPER_ARM + 4]).normalize().multiplyScalar(0.07)) }
}

const HANG: [Vec, Vec] = [[0.03, -0.45, -0.1], [0.03, -0.45, 0.1]]
const BACK: [Vec, Vec] = [[-1, -0.1, -0.35], [-1, -0.1, 0.35]]

export function standing(): Stance {
  return { hips: [0, -0.015, 0], lean: 0, bend: 0.04, twist: 0, hipTwist: 0, look: [0, 0.02], feet: [[0, 0, -0.1], [0, 0, 0.1]], toe: [0, 0], splay: 0.12, hands: [[...HANG[0]], [...HANG[1]]], elbows: [[...BACK[0]], [...BACK[1]]] }
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (from: Vec, to: Vec, t: number): Vec => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]

/** One full stride is two steps, for `phase` from 0 to 1. `pace` is 0 for standing and 1 for a brisk walk. */
export function walking(s: Stance, phase: number, pace: number): void {
  const length = 0.37 * pace
  for (const side of [0, 1]) {
    const p = (phase + side * 0.5) % 1
    const back = p < 0.55
    const k = back ? p / 0.55 : (p - 0.55) / 0.45
    const f = back ? length * (1 - 2 * k) : length * (2 * smooth(k) - 1)
    const heel = back ? smooth(Math.max(0, (k - 0.6) / 0.4)) : 1 - smooth(Math.min(1, k * 1.8))
    s.feet[side][0] = f
    s.feet[side][1] = heel * 0.09 * pace + (back ? 0 : Math.sin(k * Math.PI) * 0.07 * pace)
    s.toe[side] = (heel * 0.75 - (back ? Math.max(0, 1 - k * 6) : smooth(k)) * 0.28) * pace
    s.feet[side][2] = (side ? 1 : -1) * 0.075
    // Each arm swings with the opposite leg.
    const swing = -Math.cos(p * Math.PI * 2) * pace
    s.hands[side] = [0.05 + swing * 0.2, -0.44 + Math.abs(swing) * 0.03 + Math.max(0, swing) * 0.06, (side ? 1 : -1) * (0.09 - Math.max(0, swing) * 0.05)]
  }
  const wave = Math.cos(phase * Math.PI * 2)
  s.hips = [0, -0.035 * pace - 0.018 * pace * Math.cos(phase * Math.PI * 4), wave * 0.012]
  s.hipTwist = -wave * 0.1 * pace
  s.twist = wave * 0.2 * pace
  s.lean = 0.05 * pace
}

/** A golf swing. -1 is the top of the backswing, 0 is contact and 1 is the finish. */
export function golfing(s: Stance, swing: number): void {
  const w = Math.max(-1, Math.min(1, swing))
  const arc = w * 2.1
  const club = w * 3.6
  s.feet = [[0, 0, -0.24], [w > 0.3 ? 0.05 * w : 0, w > 0.3 ? 0.07 * w : 0, 0.24]]
  s.toe = [0, w > 0.3 ? 0.8 * w : 0]
  s.hips = [-0.1 + Math.max(0, w) * 0.08, -0.07 + Math.max(0, w) * 0.045, -w * 0.07]
  s.lean = 0.42 - Math.max(0, w) * 0.4
  s.bend = 0.25 - Math.max(0, w) * 0.25
  s.hipTwist = w < 0 ? w * 0.55 : w * 1.15
  s.twist = w < 0 ? w * 0.85 : w * 0.35
  s.look = [Math.max(0, w - 0.3) * 1.6, 0.75 - Math.max(0, w - 0.2) * 0.9]
  const down: Vec = [0.42, -0.9, 0]
  const plane = (angle: number, size: number): Vec => [down[0] * Math.cos(angle) * size + 0.05, down[1] * Math.cos(angle) * size, -Math.sin(angle) * size]
  s.grip = plane(arc, 0.52 - Math.abs(w) * 0.1)
  s.hold = [0.62 * Math.cos(club), -0.78 * Math.cos(club), -Math.sin(club)]
  s.elbows = [[-0.2, -1, -0.5], [-0.2, -1, 0.5]]
}

/** A forehand. 0 is ready, -1 is drawn back and 1 is the finish across the body. */
export function racket(s: Stance, stroke: number): void {
  const ready: Vec = [0.36, -0.22, -0.02]
  const back: Vec = [-0.22, -0.16, 0.44]
  const end: Vec = [0.34, 0.12, -0.32]
  const at = stroke < 0 ? mix(ready, back, -stroke) : mix(back, end, stroke)
  if (stroke > 0) at[0] += Math.sin(stroke * Math.PI) * 0.3
  s.hands[1] = at
  s.hands[0] = [0.32, -0.2 + Math.abs(stroke) * 0.12, 0.04 - Math.abs(stroke) * 0.25]
  s.hold = stroke < 0 ? mix([0.5, 0.7, -0.4], [-0.6, 0.35, 0.7], -stroke) : [Math.sin(stroke * 2.6) * 1.1 - 0.5, 0.25 + stroke * 0.4, 0.9 - stroke * 1.7]
  s.twist = stroke < 0 ? stroke * 0.7 : -0.7 + stroke * 1.3
  s.elbows[1] = [-0.4, -1, 0.5]
  s.hips[1] -= 0.09
  s.bend += 0.14
  s.lean += 0.08
}

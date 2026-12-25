import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Guest, Person, Tone } from './AgentManager'
import { CROWD } from './GameBalanceConfig'
import { Humans, type Character, type Dress } from './Humans'
import { golfing, racket, standing, walking, type Stance } from './humanPose'
import { blob, ringOf, rod, slab, smoothMaterial, tube } from './organic'
import type { Archetype, Role } from './types'

/** People drawn in full at once. Anyone beyond that, or too small to make out, is a plain figure. */
const CAPACITY = 420
const CROWDS = CROWD.most + 300
/** People shorter than this on screen, in pixels, are plain figures. */
const PLAIN = 10
const MAX_BUBBLES = 9
/** Map units per metre of a person. They are drawn larger than life so they can be seen from the air. */
const METRE = 0.36
/** People taller than this on screen, in pixels, get the detailed mesh. */
const DETAIL = 95

const LOOKS: Record<Archetype | Role, Character[]> = {
  member: ['m1', 'm3', 'm2', 'f1', 'm4', 'f3', 'f4'],
  yachter: ['m6', 'f7', 'm6', 'f4', 'f5', 'm4', 'f6'],
  vacationer: ['f5', 'm3', 'f6', 'm1', 'f3', 'm2', 'f1'],
  outdoorsman: ['m5', 'm4', 'm5', 'm2', 'f3'],
  spectator: ['m1', 'f1', 'm3', 'f3', 'm2', 'f5', 'f6', 'm4'],
  athlete: ['f2', 'm2', 'f1', 'm1'],
  groundskeeper: ['m7', 'm5'],
  housekeeper: ['f3', 'f1'],
  dockhand: ['m2', 'm1'],
  pro: ['m1', 'f2'],
  grower: ['m1', 'f3', 'm5'],
  guide: ['m5', 'm4'],
}
const SUITS = new Set<Character>(['m6', 'f7'])
const TROUSERS = ['#e8dcc0', '#7d8ea6', '#4b5768', '#cbb58c', '#f1ede2', '#5d6b52'].map((c) => new THREE.Color(c))
const SUIT_TOPS = ['#5b6a86', '#8b8f98', '#a99a80'].map((c) => new THREE.Color(c))
const HAIR = ['#4a3222', '#241a14', '#8a6238', '#17120f', '#b58d56', '#6b4a30'].map((c) => new THREE.Color(c))
const GREY = new THREE.Color('#b9b6b0')
const DARK = ['#17120f', '#241a14'].map((c) => new THREE.Color(c))
const DARK_HAIRED = new Set<Character>(['m2', 'm3', 'm7', 'f2', 'f3', 'f5', 'f6'])
const OLD = new Set<Character>(['m4', 'f4'])

function dressOf(p: Person, who: Character, out: Dress): Dress {
  const n = p.id * 7 + 3
  if (SUITS.has(who)) out.top.copy(SUIT_TOPS[n % SUIT_TOPS.length])
  // Cloth is never as pure as a colour on screen.
  else out.top.set(p.shirt || '#ffffff').lerp(GREY, 0.3)
  out.bottom.copy(SUITS.has(who) ? out.top : TROUSERS[n % TROUSERS.length])
  out.hair.copy(OLD.has(who) ? GREY : DARK_HAIRED.has(who) ? DARK[n % 2] : HAIR[n % HAIR.length])
  return out
}

/** How someone holds themselves right now. `phase` is how far through a stride they are. */
function stanceOf(p: Person, t: number, phase: number, pace: number): Stance {
  const s = standing()
  const own = p.id * 1.7
  const breath = Math.sin(t * 1.5 + own)
  if (p.moving && pace > 0.05) walking(s, phase, pace)
  else {
    // Weight shifts from one leg to the other, and the head looks about.
    const shift = Math.sin(t * 0.35 + own) * 0.035
    s.hips[2] = shift
    s.feet[0][0] = 0.05
    s.bend += breath * 0.008
    s.look[0] = Math.sin(t * 0.27 + own * 2) * 0.5
  }
  switch (p.pose) {
    case 'stand':
      if (p.moving || p.prop) break
      if (p.id % 5 === 1) Object.assign(s, { hands: [s.hands[0], [0.02, -0.33, 0.1]], elbows: [s.elbows[0], [-0.35, 0, 1]] })
      else if (p.id % 5 === 3) {
        // Talking with the hands.
        const wave = Math.max(0, Math.sin(t * 0.6 + own)) * (0.6 + 0.4 * Math.sin(t * 3.1 + own))
        s.hands[1] = [0.12 + wave * 0.2, -0.4 + wave * 0.22, 0.08]
      }
      break
    case 'sit':
      s.hips = [-0.02, -0.335, 0]
      s.lean = -0.06
      s.bend = 0.14
      s.feet = [[0.44, 0, -0.12], [0.36, 0, 0.12]]
      s.hands = [[0.32, -0.32, 0.03], [0.3 + Math.max(0, breath) * 0.02, -0.34 + 0.36 * Math.max(0, Math.sin(t * 0.7 + own)) ** 4, -0.04]]
      break
    case 'lounge':
      s.hips = [-0.1, -0.46, 0]
      s.lean = -0.98
      s.bend = 0.1
      s.look = [0.2 * Math.sin(own), -0.55]
      s.feet = [[0.7, 0.28, -0.1], [p.id % 2 ? 0.7 : 0.45, 0.28, 0.1]]
      s.toe = [-0.35, p.id % 2 ? -0.35 : 0.1]
      s.hands = p.id % 3 ? [[0.36, -0.2, -0.12], [0.36, -0.2, 0.12]] : [[-0.2, 0.2, 0.1], [-0.2, 0.2, -0.1]]
      s.elbows = p.id % 3 ? [[0, -1, -0.6], [0, -1, 0.6]] : [[0.2, 0.3, -1], [0.2, 0.3, 1]]
      break
    case 'golf':
      golfing(s, p.swing ?? 0)
      break
    case 'swing': {
      const f = (t * 0.3 + p.id * 0.3) % 1
      // Address, back slowly, through fast, and hold the finish.
      golfing(s, f < 0.25 ? Math.sin(t * 5) * 0.02 : f < 0.5 ? -Math.sin(((f - 0.25) / 0.25) * (Math.PI / 2)) : f < 0.6 ? -1 + ((f - 0.5) / 0.1) * 2 : f < 0.9 ? 1 : 1 - (f - 0.9) * 10)
      break
    }
    case 'putt':
      golfing(s, Math.sin(t * 2.2 + p.id) * 0.09)
      s.bend += 0.12
      break
    case 'racket': {
      const beat = p.swing ?? ((t * 0.75 + p.id * 0.37) % 1) * 1.6
      racket(s, p.swing === undefined && beat > 1.1 ? -(beat - 1.1) / 0.5 : beat < 0.3 ? -1 + (beat / 0.3) * 2 : p.swing === undefined ? Math.max(0, 1 - (beat - 0.3) / 0.4) : beat < 0.75 ? 1 - (beat - 0.3) / 0.45 : -0.55)
      break
    }
    case 'work': {
      const push = Math.sin(t * 3.2 + own)
      s.lean = 0.16
      s.bend = 0.22
      s.look[1] = 0.45
      s.hands = [[0.42 + push * 0.1, -0.3, 0.06], [0.3 + push * 0.1, -0.42, -0.06]]
      s.hold = [0.75, -0.66, -0.25 + push * 0.12]
      break
    }
    case 'cart':
      s.hips = [-0.05, -0.12, 0]
      s.lean = -0.08
      s.feet = [[0.42, 0.35, -0.1], [0.45, 0.35, 0.1]]
      s.hands = [[0.42, -0.18, 0.02], [0.42, -0.18, -0.02]]
      break
    case 'bike': {
      const turn = phase * Math.PI * 4
      s.hips = [-0.17, 0.07, 0]
      s.lean = 0.42
      s.bend = 0.12
      s.look[1] = -0.35
      s.feet = [0, 1].map((side) => [0.06 + Math.cos(turn + side * Math.PI) * 0.16, 0.13 - Math.sin(turn + side * Math.PI) * 0.16, side ? 0.1 : -0.1]) as Stance['feet']
      s.toe = [0.15, 0.15]
      s.hands = [[0.46, -0.3, -0.03], [0.46, -0.3, 0.03]]
      s.elbows = [[-0.2, -1, -0.5], [-0.2, -1, 0.5]]
      break
    }
    case 'jog':
      s.lean += 0.12
      for (const side of [0, 1]) {
        const swing = -Math.cos((phase + side * 0.5) * Math.PI * 2)
        s.hands[side] = [0.2 + swing * 0.2, -0.2 + Math.max(0, swing) * 0.12, (side ? 1 : -1) * -0.03]
        s.elbows[side] = [-1, -0.5, side ? 0.3 : -0.3]
        s.feet[side][0] *= 1.35
        s.feet[side][1] *= 1.7
      }
      break
    case 'jetski':
      s.hips = [-0.12, -0.28, 0]
      s.lean = 0.24
      s.bend = 0.16
      s.look[1] = 0.05
      s.feet = [[0.02, 0.13, -0.3], [0.02, 0.13, 0.3]]
      s.splay = 0.7
      s.hands = [[0.47, -0.3, -0.06], [0.47, -0.3, 0.06]]
      s.elbows = [[-0.3, -0.5, -1], [-0.3, -0.5, 1]]
      break
    case 'paddle': {
      const row = Math.sin(t * 1.9 + own)
      s.feet = [[0.02, 0, -0.17], [-0.02, 0, 0.17]]
      s.hips[1] = -0.08
      s.lean = 0.1 + row * 0.06
      s.bend = 0.16 + row * 0.1
      s.twist = -0.25 - row * 0.2
      s.hands = [[0.34 + row * 0.08, 0.02 - row * 0.06, 0.32], [0.3 - row * 0.02, -0.34 - row * 0.06, 0.12]]
      s.hold = [0.05 - row * 0.4, -1, 0.12]
      break
    }
    case 'aim':
      // Side-on, with the stock in the right shoulder.
      s.hipTwist = -0.55
      s.twist = -0.1
      s.look = [0, 0.04]
      s.feet = [[0.18, 0, -0.1], [-0.12, 0, 0.12]]
      s.bend = 0.12
      s.hands = [[0.42, 0.05, 0.24], [0.22, -0.03, -0.1]]
      s.elbows = [[0, -1, -0.2], [-0.2, -0.7, 1]]
      s.hold = [1, 0.02, 0]
      break
    case 'cheer': {
      const mood = Math.sin(t * 0.9 + own)
      if (mood < 0) break
      const clap = Math.abs(Math.sin(t * 8 + own))
      if (p.id % 2) s.hands = [[0.12, 0.42 + clap * 0.06, -0.12], [0.12, 0.42 + clap * 0.06, 0.12]]
      else s.hands = [[0.34, -0.12, 0.17 - clap * 0.09], [0.34, -0.12, -0.17 + clap * 0.09]]
      s.elbows = [[0, -0.6, -1], [0, -0.6, 1]]
      break
    }
  }
  if (p.prop === 'suitcase') s.hands[1] = [0.02, -0.46, 0.13]
  if (p.prop === 'sack') s.hands = [[0.34, -0.3, 0.02], [0.34, -0.3, -0.02]]
  if (p.prop === 'mower') s.hands = [[0.44, -0.34, 0], [0.44, -0.34, 0]]
  if (p.prop === 'club' && !s.hold) s.hold = [0.35, -0.93, 0.1]
  if (p.prop === 'racket' && !s.hold) s.hold = [0.5, -0.8, 0.1]
  if (p.prop === 'broom' && !s.hold) s.hold = [0.3, -0.95, 0.1]
  if (p.prop === 'gun' && !s.hold) s.hold = [0.8, -0.6, -0.2]
  return s
}

type Thing = 'club' | 'racket' | 'gun' | 'broom' | 'mower' | 'suitcase' | 'sack' | 'cart' | 'bike' | 'jetski' | 'paddle' | 'oar'

const RUBBER = '#1d1f21'
const wheel = (x: number, z: number, r: number, wide = 0.05) => mergeGeometries([rod(r, r, wide, [x, r, z], RUBBER, [Math.PI / 2, 0, 0], 24), rod(r * 0.58, r * 0.58, wide * 1.06, [x, r, z], '#c4c8cc', [Math.PI / 2, 0, 0], 20), rod(r * 0.16, r * 0.16, wide * 1.12, [x, r, z], '#50555a', [Math.PI / 2, 0, 0], 12)])

const THINGS: Record<Thing, () => THREE.BufferGeometry> = {
  // Held things are in metres, and hang down from the palm.
  club: () => mergeGeometries([rod(0.013, 0.011, 0.28, [0, -0.04, 0], '#1d1f22'), rod(0.006, 0.005, 0.8, [0, -0.55, 0], '#b9bec4'), blob([0.05, 0.026, 0.042], [0.02, -0.95, 0.03], '#25282d')]),
  racket: () => mergeGeometries([
    rod(0.016, 0.017, 0.2, [0, -0.02, 0], '#26292d'), rod(0.008, 0.01, 0.16, [0, -0.19, 0], '#c8402f'), ringOf(0.125, 0.009, [0, -0.42, 0], '#c8402f', [1, 1.25, 1]),
    ...[-0.08, -0.04, 0, 0.04, 0.08].map((x) => rod(0.0012, 0.0012, 0.29 - Math.abs(x) * 1.1, [x, -0.42, 0], '#e8eadf', [0, 0, 0], 4)),
    ...[-0.1, -0.05, 0, 0.05, 0.1].map((y) => rod(0.0012, 0.0012, 0.24 - Math.abs(y) * 0.8, [0, -0.42 + y, 0], '#e8eadf', [0, 0, Math.PI / 2], 4)),
  ]),
  gun: () => mergeGeometries([rod(0.011, 0.011, 0.72, [0, -0.5, 0.012], '#2b2e33'), rod(0.011, 0.011, 0.72, [0, -0.5, -0.012], '#2b2e33'), slab([0.045, 0.2, 0.05], [0, -0.06, 0], '#7b838c'), slab([0.04, 0.24, 0.045], [0, -0.3, 0], '#5a3520', 0.018), slab([0.1, 0.34, 0.042], [-0.035, 0.18, 0], '#5a3520', 0.018, [0, 0, 0.12])]),
  broom: () => mergeGeometries([rod(0.013, 0.013, 1.3, [0, -0.25, 0], '#a47c4d'), slab([0.36, 0.05, 0.07], [0, -0.9, 0], '#6a4a2e'), slab([0.35, 0.09, 0.05], [0, -0.96, 0], '#c4a565', 0.01)]),
  oar: () => mergeGeometries([rod(0.014, 0.014, 1.5, [0, -0.1, 0], '#2b2e33'), slab([0.17, 0.4, 0.015], [0, -0.98, 0], '#d07a45', 0.007)]),
  // Ground things stand at the feet.
  mower: () => mergeGeometries([
    slab([0.27, 0.055, 0.24], [0.42, 0.085, 0], '#a83a2e', 0.025), rod(0.055, 0.06, 0.07, [0.42, 0.145, 0], '#2b2e32'), rod(0.045, 0.045, 0.02, [0.42, 0.19, 0], '#55595e'), slab([0.05, 0.03, 0.07], [0.36, 0.13, 0.05], '#1d1f21', 0.01), slab([0.12, 0.1, 0.18], [0.255, 0.12, 0], '#35383c', 0.03),
    ...[-0.085, 0.085].map((z) => tube([[0.33, 0.09, z], [0.24, 0.19, z], [0.165, 0.285, z]], [[0.0055, 0.0055], [0.0055, 0.0055], [0.0055, 0.0055]], '#3a3e42', 8)), rod(0.007, 0.007, 0.18, [0.165, 0.285, 0], '#1d1f21', [Math.PI / 2, 0, 0]),
    wheel(0.33, 0.13, 0.05, 0.03), wheel(0.33, -0.13, 0.05, 0.03), wheel(0.51, 0.13, 0.04, 0.03), wheel(0.51, -0.13, 0.04, 0.03),
  ]),
  suitcase: () => mergeGeometries([slab([0.14, 0.19, 0.075], [0.01, 0.115, 0.2], '#4d5a68', 0.018), ...[-0.045, -0.015, 0.015, 0.045].map((x) => slab([0.006, 0.17, 0.079], [0.01 + x, 0.115, 0.2], '#5f6d7c', 0.002)), rod(0.003, 0.003, 0.1, [-0.02, 0.25, 0.2], '#9aa0a6'), rod(0.003, 0.003, 0.1, [0.04, 0.25, 0.2], '#9aa0a6'), slab([0.075, 0.014, 0.018], [0.01, 0.3, 0.2], '#1d1f21', 0.006)]),
  sack: () => mergeGeometries([tube([[0.17, 0.2, 0], [0.175, 0.26, 0], [0.18, 0.35, 0], [0.18, 0.39, 0]], [[0.05, 0.07], [0.075, 0.085], [0.065, 0.075], [0.03, 0.03]], '#b09a70', 14)]),
  cart: () => mergeGeometries([
    // Chassis, moulded cowl, dash, seats, roof and bags.
    slab([0.8, 0.05, 0.36], [0, 0.11, 0], '#2b2e32', 0.02), slab([0.5, 0.035, 0.37], [0.03, 0.145, 0], '#8d9094', 0.012),
    tube([[0.2, 0.22, 0], [0.3, 0.235, 0], [0.4, 0.19, 0], [0.445, 0.14, 0]], [[0.185, 0.1], [0.185, 0.095], [0.175, 0.065], [0.15, 0.03]], '#e9e7df', 20), slab([0.03, 0.1, 0.35], [0.2, 0.3, 0], '#33373b', 0.012),
    tube([[-0.42, 0.18, 0], [-0.3, 0.2, 0], [-0.16, 0.19, 0], [-0.08, 0.16, 0]], [[0.16, 0.05], [0.185, 0.075], [0.185, 0.07], [0.18, 0.03]], '#e9e7df', 20),
    slab([0.2, 0.055, 0.34], [-0.05, 0.245, 0], '#cdbb98', 0.022), slab([0.05, 0.19, 0.34], [-0.165, 0.35, 0], '#cdbb98', 0.022, [0, 0, 0.12]),
    slab([0.74, 0.028, 0.4], [0.02, 0.775, 0], '#ecebe4', 0.013), ...[[0.27, 0.165], [0.27, -0.165], [-0.24, 0.165], [-0.24, -0.165]].map(([x, z]) => tube([[x + (x > 0 ? 0.035 : -0.02), 0.2, z], [x + 0.01, 0.5, z], [x - 0.02, 0.765, z]], [[0.0075, 0.0075], [0.0075, 0.0075], [0.0075, 0.0075]], '#4b4f54', 8)),
    slab([0.004, 0.32, 0.31], [0.275, 0.53, 0], '#a9bfc6', 0.002, [0, 0, 0.08]),
    ...[0.12, -0.12].map((z) => blob([0.012, 0.022, 0.03], [0.425, 0.2, z], '#f4f1e4')), ringOf(0.055, 0.006, [0.13, 0.35, -0.08], '#1d1f21', [1, 1, 1], [0, Math.PI / 2 - 0.1, 0.7]), rod(0.005, 0.005, 0.1, [0.165, 0.315, -0.08], '#1d1f21', [0, 0, 0.9]),
    ...[[0.29, 0.165], [0.29, -0.165], [-0.27, 0.165], [-0.27, -0.165]].map(([x, z]) => wheel(x, z, 0.082, 0.055)),
    ...[[0.075, '#27496b'], [-0.075, '#7d2f28']].flatMap(([z, c]) => [tube([[-0.36, 0.2, z as number], [-0.355, 0.32, z as number], [-0.35, 0.44, z as number]], [[0.042, 0.042], [0.05, 0.048], [0.052, 0.05]], c as string, 14), ...[[-0.02, 0.01], [0.012, -0.018], [0.018, 0.02]].map(([dx, dz], i) => blob([0.017, 0.022, 0.015], [-0.35 + dx, 0.5 + i * 0.015, (z as number) + dz], i ? '#a9aeb3' : '#25282d'))]),
  ]),
  bike: () => {
    const tyre = (x: number) => [ringOf(0.112, 0.0085, [x, 0.122, 0], RUBBER), ringOf(0.102, 0.004, [x, 0.122, 0], '#c4c8cc'), rod(0.008, 0.008, 0.03, [x, 0.122, 0], '#8d9094', [Math.PI / 2, 0, 0], 8), ...[0, 1, 2, 3].map((i) => rod(0.0011, 0.0011, 0.2, [x, 0.122, 0], '#aeb3b8', [0, 0, (i * Math.PI) / 4], 4))]
    const bar = (a: [number, number], b: [number, number], r = 0.0075, c = '#b5402f', z = 0) => rod(r, r, Math.hypot(b[0] - a[0], b[1] - a[1]), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], c, [0, 0, Math.atan2(a[0] - b[0], b[1] - a[1])], 8)
    return mergeGeometries([
      ...tyre(-0.19), ...tyre(0.2), bar([0, 0.115], [-0.065, 0.29]), bar([0, 0.115], [0.135, 0.27]), bar([-0.055, 0.265], [0.13, 0.29]), bar([-0.19, 0.122], [0, 0.115], 0.005), bar([-0.19, 0.122], [-0.055, 0.265], 0.005),
      bar([0.2, 0.122], [0.125, 0.33], 0.0065, '#c4c8cc'), rod(0.0055, 0.0055, 0.19, [0.14, 0.345, 0], '#2b2e32', [Math.PI / 2, 0, 0], 8), bar([0.125, 0.33], [0.14, 0.345], 0.0065, '#c4c8cc'),
      slab([0.1, 0.018, 0.05], [-0.075, 0.306, 0], '#3a2a20', 0.008), rod(0.032, 0.032, 0.006, [0, 0.115, 0.018], '#8d9094', [Math.PI / 2, 0, 0], 16),
      slab([0.085, 0.06, 0.1], [0.205, 0.31, 0], '#a98552', 0.01), slab([0.012, 0.012, 0.02], [-0.3, 0.2, 0], '#d32a20', 0.003),
    ])
  },
  jetski: () => jetskiGeometry('#c24a3a'),
  paddle: () => mergeGeometries([blob([0.56, 0.026, 0.13], [0, 0.01, 0], '#ece6d6'), slab([0.55, 0.012, 0.17], [-0.06, 0.034, 0], '#4a8d98', 0.005)]),
}

/** Also used by the jet ski slalom, at a larger size. */
export function jetskiGeometry(color: string): THREE.BufferGeometry {
  return mergeGeometries([
    // Hull, painted deck, bow cowl, seat, bars and footwells.
    tube([[-0.33, 0.035, 0], [-0.25, 0.03, 0], [0, 0.03, 0], [0.2, 0.045, 0], [0.34, 0.085, 0], [0.4, 0.11, 0]], [[0.1, 0.045], [0.125, 0.055], [0.13, 0.058], [0.11, 0.055], [0.05, 0.035], [0.01, 0.01]], '#eceae4', 18),
    tube([[-0.32, 0.075, 0], [-0.22, 0.08, 0], [0, 0.085, 0], [0.2, 0.1, 0], [0.33, 0.115, 0], [0.4, 0.118, 0]], [[0.085, 0.02], [0.105, 0.03], [0.112, 0.036], [0.095, 0.05], [0.045, 0.028], [0.01, 0.008]], color, 18),
    tube([[-0.02, 0.13, 0], [0.09, 0.19, 0], [0.17, 0.185, 0], [0.27, 0.14, 0]], [[0.05, 0.04], [0.065, 0.06], [0.06, 0.05], [0.03, 0.02]], color, 16),
    tube([[-0.3, 0.13, 0], [-0.2, 0.155, 0], [-0.08, 0.15, 0], [0.04, 0.17, 0]], [[0.03, 0.025], [0.05, 0.035], [0.05, 0.036], [0.035, 0.03]], '#26292d', 16),
    tube([[0.1, 0.262, -0.115], [0.115, 0.27, -0.05], [0.115, 0.27, 0.05], [0.1, 0.262, 0.115]], [[0.009, 0.009], [0.006, 0.006], [0.006, 0.006], [0.009, 0.009]], '#1d1f21', 10), rod(0.014, 0.02, 0.07, [0.12, 0.24, 0], '#1d1f21', [0, 0, 0.3]),
    slab([0.012, 0.045, 0.07], [0.175, 0.25, 0], '#4a5560', 0.005, [0, 0, 0.7]), ...[-0.045, 0.045].map((z) => blob([0.012, 0.012, 0.018], [0.265, 0.155, z], '#e8eef0')),
  ])
}

const HELD: Record<string, Thing | undefined> = { club: 'club', racket: 'racket', gun: 'gun', broom: 'broom', mower: 'mower', suitcase: 'suitcase', sack: 'sack' }
const IN_HAND = new Set<Thing>(['club', 'racket', 'gun', 'broom'])

const DOWN = new THREE.Vector3(0, -1, 0)
/** Metres from a golfer's feet to the ball. */
const GOLF_REACH = 1.02

const FACES: Record<Tone, string> = {
  good: '<circle cx="9" cy="9" r="8" fill="#58c46a"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5 10.5 Q9 15 13 10.5" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
  bad: '<circle cx="9" cy="9" r="8" fill="#ff8c6b"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5 13 Q9 9 13 13" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
  info: '<circle cx="9" cy="9" r="8" fill="#ffd23f"/><circle cx="6.2" cy="7" r="1.1"/><circle cx="11.8" cy="7" r="1.1"/><path d="M5.5 11.8 H12.5" fill="none" stroke="#103a2c" stroke-width="1.5" stroke-linecap="round"/>',
}

/** Someone too far off for a face: a shirt with arms in one mesh, and head and legs in the other, in metres. */
function plainFigure(): THREE.BufferGeometry[] {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z)
    const { r, g: green, b } = new THREE.Color(color)
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: g.getAttribute('position').count }, () => [r, green, b]).flat()), 3))
    return g
  }
  return [
    mergeGeometries([box(0.24, 0.62, 0.36, 0, 1.13, 0, '#ffffff'), box(0.13, 0.55, 0.1, 0.02, 1.12, -0.24, '#e8e8e8'), box(0.13, 0.55, 0.1, 0.02, 1.12, 0.24, '#e8e8e8')]),
    mergeGeometries([box(0.17, 0.82, 0.14, 0.03, 0.41, -0.1, '#ffffff'), box(0.17, 0.82, 0.14, -0.03, 0.41, 0.1, '#ffffff'), box(0.21, 0.27, 0.19, 0.01, 1.6, 0, '#c99a78')]),
  ]
}

/** Draws every guest and staff member with what they carry, and the thoughts of the nearest few. */
export class PeopleRenderer {
  readonly group = new THREE.Group()
  readonly humans = new Humans(CAPACITY)
  /** Shirts, and the rest of the plain figures. */
  private readonly plain: THREE.InstancedMesh[]
  private readonly things = {} as Record<Thing, THREE.InstancedMesh>
  private readonly bubbles: { element: HTMLDivElement; text: string }[] = []
  private readonly root = new THREE.Matrix4()
  private readonly body = new THREE.Matrix4()
  private readonly joint = new THREE.Matrix4()
  private readonly turn = new THREE.Matrix4()
  private readonly spin = new THREE.Quaternion()
  private readonly spot = new THREE.Vector3()
  private readonly way = new THREE.Vector3()
  private readonly dress: Dress = { top: new THREE.Color(), bottom: new THREE.Color(), hair: new THREE.Color() }
  /** Strides, by person, so feet move as fast as the ground goes by. */
  private readonly steps = new Map<number, { x: number; z: number; phase: number; pace: number; seen: number }>()
  private last = 0
  private readonly host: HTMLElement
  private readonly heightAt: (x: number, z: number) => number
  private counts = new Map<THREE.InstancedMesh, number>()

  constructor(host: HTMLElement, heightAt: (x: number, z: number) => number) {
    this.host = host
    this.heightAt = heightAt
    const paint = smoothMaterial('paint')
    const add = (geometry: THREE.BufferGeometry, capacity: number) => {
      const mesh = new THREE.InstancedMesh(geometry, paint, capacity)
      mesh.frustumCulled = false
      mesh.count = 0
      this.group.add(mesh)
      return mesh
    }
    this.group.add(this.humans.group)
    for (const [name, build] of Object.entries(THINGS)) this.things[name as Thing] = add(build(), CAPACITY)
    this.plain = plainFigure().map((geometry) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }), CROWDS)
      mesh.setColorAt(0, new THREE.Color())
      mesh.frustumCulled = false
      mesh.count = 0
      this.group.add(mesh)
      return mesh
    })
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
  update(people: Iterable<Person>, time: number, camera: THREE.Camera, viewHeight: number, actors: readonly Person[] = [], scale = 1): void {
    const dt = Math.max(0.001, Math.min(0.1, time - this.last))
    this.last = time
    this.counts.clear()
    this.humans.begin()
    if (this.humans.ready) {
      camera.updateMatrixWorld()
      const view = this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      const tall = (camera.projectionMatrix.elements[5] * viewHeight) / 2
      const draw = (p: Person, size: number, key: number) => {
        this.spot.set(p.shownX, p.y ?? 0, p.shownZ)
        const w = view.elements[3] * this.spot.x + view.elements[7] * this.spot.y + view.elements[11] * this.spot.z + view.elements[15]
        this.spot.applyMatrix4(view)
        // Skip anyone well outside the view.
        if (w <= 0 || Math.abs(this.spot.x) > 1.25 || Math.abs(this.spot.y) > 1.5) return
        this.draw(p, time, dt, size, (tall / w) * size * METRE * 1.75, key)
      }
      for (const p of people) if (p.visible) draw(p, 1, p.id)
      for (const p of actors) draw(p, scale, -1 - p.id)
      if (this.steps.size > CAPACITY * 2) for (const [id, step] of this.steps) if (time - step.seen > 20) this.steps.delete(id)
    }
    this.humans.end()
    for (const mesh of this.plain) {
      mesh.count = this.counts.get(mesh) ?? 0
      if (!mesh.count) continue
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, mesh.count * a.itemSize)
        a.needsUpdate = true
      }
    }
    for (const mesh of Object.values(this.things)) {
      mesh.count = this.counts.get(mesh) ?? 0
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    }
  }

  private readonly view = new THREE.Matrix4()

  private put(thing: Thing, matrix: THREE.Matrix4): void {
    const mesh = this.things[thing]
    const n = this.counts.get(mesh) ?? 0
    if (n >= mesh.instanceMatrix.count) return
    mesh.setMatrixAt(n, matrix)
    this.counts.set(mesh, n + 1)
  }

  private draw(p: Person, time: number, dt: number, scale: number, pixels: number, key: number): void {
    const cast = LOOKS[(p as { archetype?: Archetype }).archetype ?? (p as { role?: Role }).role ?? 'athlete']
    const who = cast[p.id % cast.length]
    const afloat = p.pose === 'jetski' || p.pose === 'paddle'
    const size = scale * METRE * (0.97 + ((p.id * 0.618) % 1) * 0.07)

    let step = this.steps.get(key)
    if (!step) this.steps.set(key, (step = { x: p.shownX, z: p.shownZ, phase: (p.id * 0.37) % 1, pace: 0, seen: time }))
    const metres = Math.hypot(p.shownX - step.x, p.shownZ - step.z) / size
    const pace = p.moving && !afloat ? Math.min(1, Math.max(0.35, metres / dt / 1.6)) : 0
    step.pace += (pace - step.pace) * (1 - Math.exp(-dt * 10))
    // Never faster than two strides a second, however quick the clock runs.
    if (p.moving) step.phase = (step.phase + Math.min(metres / 1.45, dt * 1.9)) % 1
    Object.assign(step, { x: p.shownX, z: p.shownZ, seen: time })
    const plain = pixels < PLAIN || this.humans.full
    const s = plain ? null : stanceOf(p, time, step.phase, step.pace)

    const y = p.y ?? (afloat ? 0.03 + Math.sin(time * 2 + p.id) * 0.03 : this.heightAt(p.shownX, p.shownZ) + 0.005)
    const golf = p.pose === 'golf' || p.pose === 'swing' || p.pose === 'putt'
    // Golfers stand side-on, a club's length from the ball.
    const facing = p.heading + (golf ? Math.PI / 2 : 0)
    const { root, body, joint, turn } = this
    const place = (yaw: number, unit: number) => {
      root.makeRotationY(-yaw)
      if (p.tilt) root.multiply(turn.makeRotationX(p.tilt))
      root.scale(this.way.set(unit, unit, unit)).setPosition(p.shownX, y, p.shownZ)
    }
    const thing: Thing | undefined = p.pose === 'cart' ? 'cart' : p.pose === 'bike' ? 'bike' : p.pose === 'jetski' ? 'jetski' : p.pose === 'paddle' ? 'paddle' : p.prop ? HELD[p.prop] : undefined
    if (thing && !IN_HAND.has(thing)) {
      place(p.heading, scale)
      this.put(thing, root)
    }
    place(facing, size)
    if (golf) root.multiply(turn.makeTranslation(-GOLF_REACH, 0, 0))
    if (!s) {
      const low = p.pose === 'lounge' ? 0.35 : p.pose === 'sit' || p.pose === 'cart' || p.pose === 'jetski' ? 0.72 : 1
      body.copy(root).multiply(turn.makeScale(1, low, 1))
      const { top, bottom } = dressOf(p, who, this.dress)
      this.plain.forEach((mesh, i) => {
        const n = this.counts.get(mesh) ?? 0
        if (n >= CROWDS) return
        mesh.setMatrixAt(n, body)
        mesh.setColorAt(n, i ? bottom : top)
        this.counts.set(mesh, n + 1)
      })
      return
    }
    // The characters are modelled facing +z.
    body.copy(root).multiply(turn.makeRotationY(Math.PI / 2))
    const palm = this.humans.add(who, s, body, dressOf(p, who, this.dress), pixels > DETAIL, !afloat && pixels > 9)
    const held: Thing | undefined = p.pose === 'paddle' ? 'oar' : thing && IN_HAND.has(thing) ? thing : undefined
    if (palm && held && s.hold) {
      this.way.set(-s.hold[2], s.hold[1], s.hold[0]).normalize()
      joint.makeRotationFromQuaternion(this.spin.setFromUnitVectors(DOWN, this.way)).setPosition(palm)
      this.put(held, joint.premultiply(body))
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
    this.humans.dispose()
    for (const mesh of this.plain) mesh.geometry.dispose()
    for (const b of this.bubbles) b.element.remove()
  }
}

/** Steady random numbers for shaping land. The same place and seed always give the same value. */

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function hash(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth value noise in the range 0 to 1. */
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smoothstep(0, 1, x - ix)
  const fz = smoothstep(0, 1, z - iz)
  const top = hash(ix, iz, seed) * (1 - fx) + hash(ix + 1, iz, seed) * fx
  const bottom = hash(ix, iz + 1, seed) * (1 - fx) + hash(ix + 1, iz + 1, seed) * fx
  return top * (1 - fz) + bottom * fz
}

/** Layered noise in the range 0 to 1. */
export function fbm(x: number, z: number, seed: number): number {
  return (noise(x, z, seed) * 4 + noise(x * 2.1, z * 2.1, seed + 17) * 2 + noise(x * 4.3, z * 4.3, seed + 31)) / 7
}

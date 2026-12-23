import type { CourseManager } from './CourseManager'
import type { TerrainManager } from './TerrainManager'
import { GRID, Surface } from './types'
import type { Hole } from './types'

export interface HoleRating {
  /** 0 to 100. Sets the green fee and how much golfers enjoy the hole. */
  quality: number
  /** The most useful next improvement. */
  tip: string
}

/** Judge a hole by its fairway, green, hazards and setting. */
export function rateHole(hole: Hole, terrain: TerrainManager, course: CourseManager): HoleRating {
  const tee = course.objects.get(hole.teeId)
  const pin = course.objects.get(hole.pinId)
  if (!tee || !pin) return { quality: 0, tip: '' }
  const a = course.centerOf(tee)
  const b = course.centerOf(pin)
  const length = Math.hypot(b.x - a.x, b.z - a.z)

  let mown = 0
  let blocked = 0
  let low = Infinity
  let high = -Infinity
  const steps = Math.ceil(length)
  for (let i = 1; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps
    const z = a.z + ((b.z - a.z) * i) / steps
    const s = terrain.surfaceAt(x, z)
    if (s === Surface.Fairway || s === Surface.Green) mown++
    const o = course.objectAt({ x: Math.floor(x), z: Math.floor(z) })
    if (o && o.type !== 'pin' && o.type !== 'tee') blocked++
    const h = terrain.heightAt(x, z)
    low = Math.min(low, h)
    high = Math.max(high, h)
  }

  let green = 0
  let bunkers = 0
  let water = 0
  let trees = 0
  const reach = 5
  const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - reach))
  const x1 = Math.min(GRID - 1, Math.ceil(Math.max(a.x, b.x) + reach))
  const z0 = Math.max(0, Math.floor(Math.min(a.z, b.z) - reach))
  const z1 = Math.min(GRID - 1, Math.ceil(Math.max(a.z, b.z) + reach))
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5
      const pz = z + 0.5
      const t = Math.max(0, Math.min(1, ((px - a.x) * (b.x - a.x) + (pz - a.z) * (b.z - a.z)) / (length * length)))
      if (Math.hypot(px - a.x - t * (b.x - a.x), pz - a.z - t * (b.z - a.z)) > reach) continue
      const s = terrain.tileSurface(x, z)
      if (s === Surface.Green && Math.hypot(px - b.x, pz - b.z) < 4) green++
      if (s === Surface.Bunker) bunkers++
      if (terrain.tileHeight(x, z) < 0 && s !== Surface.Pier) water++
      const o = course.objectAt({ x, z })
      if (o && (o.type === 'pine' || o.type === 'palm' || o.type === 'flowers')) trees++
    }
  }

  const parts = [
    { got: Math.min(1, green / 9) * 25, max: 25, tip: 'paint a bigger putting green' },
    { got: Math.min(1, mown / steps / 0.7) * 22, max: 22, tip: 'paint more fairway' },
    { got: Math.min(1, bunkers / 5) * 14, max: 14, tip: 'add sand bunkers' },
    { got: Math.min(1, water / 6) * 12, max: 12, tip: 'add a water hazard' },
    { got: Math.min(1, trees / 10) * 10, max: 10, tip: 'plant trees or flowers alongside' },
    { got: Math.min(1, (high - low) / 1.2) * 7, max: 7, tip: 'shape some rolling ground' },
  ]
  if (blocked) parts.push({ got: -Math.min(20, blocked * 7), max: 0, tip: 'clear the line from tee to pin' })
  const quality = Math.round(Math.max(5, Math.min(100, 10 + parts.reduce((sum, p) => sum + p.got, 0))))
  const worst = parts.reduce((w, p) => (p.max - p.got > w.max - w.got ? p : w))
  return { quality, tip: quality >= 95 ? '' : worst.tip }
}

export const greenFee = (quality: number) => 40 + quality * 1.1

import * as THREE from 'three'
import { night } from './modelParts'
import { GRID } from './types'
import type { Weather } from './Weather'

const SUNRISE = 5.5
const SUNSET = 20.5
/** The sun never sits lower than this, so shadows stay on the map. */
const LOWEST = 0.2
/** Radians the sun moves before the shadow map is redrawn. */
const SHADOW_STEP = 0.012

/** Sky and light through the day, by hour. Values between rows are blended. */
const HOURS: { at: number; sun: string; power: number; sky: string; ground: string; fill: number; air: string; sea: string }[] = [
  { at: 0, sun: '#9db8ff', power: 0.94, sky: '#5570a8', ground: '#26384a', fill: 0.68, air: '#0f2440', sea: '#33466b' },
  { at: 5, sun: '#9db8ff', power: 0.75, sky: '#5a75ac', ground: '#2a3c4c', fill: 0.68, air: '#17304f', sea: '#3c5078' },
  { at: 6.4, sun: '#ffc096', power: 3.8, sky: '#ffe8d6', ground: '#949680', fill: 1.6, air: '#e2a184', sea: '#c7a596' },
  { at: 8, sun: '#ffe7c0', power: 4.3, sky: '#f4f8ee', ground: '#a8b780', fill: 1.2, air: '#8ccbe2', sea: '#f3efe4' },
  { at: 12, sun: '#fff1d2', power: 3.88, sky: '#f4f8ee', ground: '#a8b780', fill: 1.04, air: '#7cc6e6', sea: '#ffffff' },
  { at: 16.5, sun: '#ffeac2', power: 4.1, sky: '#f8f4e6', ground: '#a8b780', fill: 1.08, air: '#86c8e0', sea: '#fffaf0' },
  // Kept blue until late, or the blend to peach passes through grey.
  { at: 17.8, sun: '#ffdca8', power: 4.4, sky: '#fcf0dc', ground: '#a3a778', fill: 1.15, air: '#a5c6d4', sea: '#fbeedd' },
  { at: 18.6, sun: '#ffc683', power: 4.6, sky: '#ffe6cb', ground: '#9c9a78', fill: 1.2, air: '#f0b07c', sea: '#eec4a0' },
  { at: 20, sun: '#ff8a55', power: 2.2, sky: '#cfaebf', ground: '#66667a', fill: 1.05, air: '#8d6588', sea: '#8f7a94' },
  { at: 21.3, sun: '#9db8ff', power: 0.75, sky: '#5a75ac', ground: '#2a3c4c', fill: 0.68, air: '#17304f', sea: '#3c5078' },
  { at: 24, sun: '#9db8ff', power: 0.94, sky: '#5570a8', ground: '#26384a', fill: 0.68, air: '#0f2440', sea: '#33466b' },
]

/** Sun, moon and sky for the time on the estate clock. */
export class Daylight {
  readonly sun = new THREE.DirectionalLight()
  private readonly fill = new THREE.HemisphereLight()
  /** Colour of the air at the horizon. */
  readonly air = new THREE.Color()
  /** Tint for water, which has no lights of its own. */
  readonly sea = new THREE.Color()
  private readonly mix = new THREE.Color()
  private shadowAngle = -9
  /** Half the width of the ground that shadows are drawn on. */
  private reach = 0

  constructor(scene: THREE.Scene, shadowSize: number) {
    const { sun } = this
    sun.castShadow = true
    sun.shadow.mapSize.set(shadowSize, shadowSize)
    sun.shadow.radius = 1
    sun.shadow.normalBias = 0.05
    sun.shadow.bias = -0.0004
    sun.target.position.set(GRID / 2, 0, GRID / 2)
    scene.add(sun, sun.target, this.fill)
  }

  /** Keep shadows on what is in view, so close views get sharper ones. Returns true when they need drawing again. */
  cover(x: number, y: number, z: number, reach: number): boolean {
    const { target, shadow } = this.sun
    const near = reach * 1.25
    if (this.reach && Math.hypot(target.position.x - x, target.position.z - z) < this.reach - reach && this.reach < near * 1.35 && Math.abs(target.position.y - y) < 4) return false
    this.reach = near
    target.position.set(x, y, z)
    target.updateMatrixWorld()
    Object.assign(shadow.camera, { left: -near, right: near, top: near * 0.95, bottom: -near * 0.95, near: 1, far: near * 3.4 + 40 })
    shadow.camera.updateProjectionMatrix()
    return true
  }

  /** Returns true when shadows have moved enough to need drawing again. */
  update(hour: number, weather: Weather, flash = 0): boolean {
    const i = Math.max(1, HOURS.findIndex((h) => h.at >= hour))
    const [a, b] = [HOURS[i - 1], HOURS[i]]
    const t = (hour - a.at) / (b.at - a.at)
    const blend = (out: THREE.Color, from: string, to: string) => out.set(from).lerp(this.mix.set(to), t)
    blend(this.sun.color, a.sun, b.sun)
    blend(this.fill.color, a.sky, b.sky)
    blend(this.fill.groundColor, a.ground, b.ground)
    blend(this.air, a.air, b.air)
    blend(this.sea, a.sea, b.sea)
    this.fill.intensity = a.fill + (b.fill - a.fill) * t

    const day = (hour - SUNRISE) / (SUNSET - SUNRISE)
    const up = day > 0 && day < 1
    // The light dips to nothing as the sun hands over to the moon, so the jump between them is not seen.
    const handover = Math.min(1, Math.min(Math.abs(hour - SUNRISE), Math.abs(hour - SUNSET)) / 0.5)
    this.sun.intensity = (a.power + (b.power - a.power) * t) * handover
    night.value = up ? THREE.MathUtils.clamp(Math.max((6.8 - hour) / 1.3, (hour - 18.4) / 1.4), 0, 1) : 1

    // Cloud dims the sun and greys the sky, and spreads what light there is.
    const dull = THREE.MathUtils.smoothstep(weather.cloud, 0.5, 1)
    const grey = (c: THREE.Color, amount: number, dim: number) => {
      const level = (c.r * 0.3 + c.g * 0.59 + c.b * 0.11) * dim
      c.lerp(this.mix.setRGB(level * 0.96, level, level * 1.05), amount * dull)
    }
    this.sun.intensity *= 1 - dull * (0.74 + weather.storm * 0.14)
    this.fill.intensity *= 1 + dull * 0.12 - weather.storm * 0.3
    this.fill.intensity += flash * 2.2
    grey(this.air, 0.85, 0.82 - weather.storm * 0.3)
    grey(this.sea, 0.75, 0.68 - weather.storm * 0.2)
    grey(this.fill.color, 0.6, 0.95)
    grey(this.sun.color, 0.5, 1)
    night.value = Math.max(night.value, dull * weather.storm * 0.55)

    // East to west across the south side of the sky.
    const angle = up ? day * Math.PI : 1.1
    const height = Math.max(LOWEST, Math.sin(angle) * (up ? 0.92 : 0.8))
    const flat = Math.sqrt(1 - height * height)
    const bearing = Math.PI * (0.95 + 0.35 * Math.cos(angle)) + (up ? 0 : 0.6)
    const { x, y, z } = this.sun.target.position
    const far = this.reach * 1.7 + 20
    this.sun.position.set(x + Math.cos(bearing) * flat * far, y + height * far, z + Math.sin(bearing) * flat * far)
    const now = angle + (up ? 0 : 10)
    if (Math.abs(now - this.shadowAngle) < SHADOW_STEP) return false
    this.shadowAngle = now
    return true
  }
}

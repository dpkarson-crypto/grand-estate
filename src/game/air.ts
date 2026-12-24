import * as THREE from 'three'
import type { Weather } from './Weather'

/** What the weather does to light and surfaces, shared by every outdoor material. */
export const air = {
  /** Share of the sky covered. */
  uCover: { value: 0.2 },
  /** How far the clouds have drifted, in tiles. */
  uDrift: { value: new THREE.Vector2() },
  /** How wet the ground is. It dries slowly after rain. */
  uWet: { value: 0 },
  uRain: { value: 0 },
  uGust: { value: 0.3 },
  /** Colour of the sky, for wet surfaces to reflect. */
  uSkyGlow: { value: new THREE.Color() },
}

export const CLOUD_PARS = /* glsl */ `
uniform float uCover; uniform vec2 uDrift;
float cloudHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cloudNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(i), cloudHash(i + vec2(1, 0)), f.x), mix(cloudHash(i + vec2(0, 1)), cloudHash(i + vec2(1, 1)), f.x), f.y);
}
/** Sunlight left after passing clouds, at a place on the ground. */
float cloudShade(vec2 at) {
  vec2 p = (at + uDrift) * 0.045;
  float f = cloudNoise(p) * 0.6 + cloudNoise(p * 2.3 + 7.0) * 0.27 + cloudNoise(p * 5.1 + 19.0) * 0.13;
  float edge = mix(0.74, 0.26, uCover);
  // Under a full overcast the whole sun is dimmed instead, so there is nothing to cast a shadow.
  return 1.0 - 0.62 * smoothstep(edge, edge + 0.16, f) * (1.0 - smoothstep(0.75, 1.0, uCover));
}`

/** Cloud shadows and rain, for any lit material. Call from onBeforeCompile, after other changes. */
export function weathered(shader: { uniforms: Record<string, { value: unknown }>; fragmentShader: string }, soaks = 1): void {
  Object.assign(shader.uniforms, { uCover: air.uCover, uDrift: air.uDrift, uWet: air.uWet, uSkyGlow: air.uSkyGlow })
  const wet = (rough: string) => `
vec3 outAt = cameraPosition + transpose(mat3(viewMatrix)) * -vViewPosition;
float outShade = cloudShade(outAt.xz);
{
  vec3 up = transpose(mat3(viewMatrix)) * normal;
  float soaked = uWet * ${soaks.toFixed(2)} * smoothstep(-0.2, 0.6, up.y);
  diffuseColor.rgb *= 1.0 - 0.34 * soaked;
  ${rough}
  // Wet ground picks up the sky at a glancing angle, more where water has gathered.
  float pool = smoothstep(0.45, 0.75, cloudNoise(outAt.xz * 1.7 + 3.0));
  float glance = pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.0);
  totalEmissiveRadiance += uSkyGlow * soaked * smoothstep(0.8, 1.0, up.y) * (0.03 + 0.14 * pool + 0.4 * glance);
}
`
  const light = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= outShade;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${CLOUD_PARS}\nuniform float uWet; uniform vec3 uSkyGlow;`)
    .replace('#include <lights_lambert_fragment>', `${wet('')}#include <lights_lambert_fragment>`)
    .replace('#include <lights_physical_fragment>', `${wet('roughnessFactor = mix(roughnessFactor, 0.35, soaked * 0.7);')}#include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_begin>', light)
}

const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Moves the clouds, wets and dries the ground, and throws lightning. */
export class Sky {
  /** Brightness of a lightning flash, 0 to 1. */
  flash = 0
  /** Seconds until the thunder for each flash. */
  onStrike: (delay: number) => void = () => {}
  private readonly heading = new THREE.Vector2(0.8, 0.6)
  private settled = false

  update(w: Weather, dt: number, glow: THREE.Color): void {
    const ease = this.settled ? 1 - Math.exp(-dt * 0.8) : 1
    const toward = (u: { value: number }, goal: number, rate = ease) => (u.value += (goal - u.value) * rate)
    toward(air.uCover, w.cloud)
    toward(air.uRain, w.rain)
    toward(air.uGust, 0.25 + w.wind * 1.5)
    // Rain soaks in within seconds. Drying takes much longer.
    toward(air.uWet, Math.min(1, w.rain * 1.8 + w.mist * 0.2), this.settled ? 1 - Math.exp(-dt * (w.rain > air.uWet.value ? 0.25 : 0.05)) : 1)
    this.settled = true
    air.uDrift.value.addScaledVector(this.heading, dt * (0.5 + w.wind * 2.2))
    air.uSkyGlow.value.copy(glow)
    this.flash *= Math.exp(-dt * 7)
    if (w.storm > 0.5 && Math.random() < dt * 0.09) {
      if (!CALM) this.flash = 0.6 + Math.random() * 0.4
      this.onStrike(0.6 + Math.random() * 2.6)
    }
  }
}

const DROPS = 1500

/** Streaks of rain in a box that follows the view. */
export function rainMesh(): THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const position = new Float32Array(DROPS * 6)
  const end = new Float32Array(DROPS * 2)
  for (let i = 0; i < DROPS; i++) {
    const seed = [Math.random(), Math.random(), Math.random()]
    position.set([...seed, ...seed], i * 6)
    end[i * 2 + 1] = 1
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSize: { value: 20 }, uMiddle: { value: new THREE.Vector3() }, uRain: air.uRain, uGust: air.uGust, uLight: air.uSkyGlow },
    vertexShader: /* glsl */ `
attribute float aEnd; uniform float uTime; uniform float uSize; uniform float uGust; uniform float uRain; uniform vec3 uMiddle; varying float vShow;
void main() {
  vec3 fall = vec3(uGust * 0.22, -1.0, uGust * 0.16);
  float speed = 0.9 + fract(position.x * 37.0) * 0.5;
  vec3 p = fract(position + fall * uTime * speed);
  p = (p - 0.5) * vec3(uSize * 2.4, uSize * 1.3, uSize * 2.4) + uMiddle - fall * aEnd * uSize * 0.035;
  vShow = step(fract(position.z * 91.0), uRain) * (1.0 - aEnd * 0.8);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: 'varying float vShow; uniform vec3 uLight;\nvoid main() { if (vShow <= 0.0) discard; gl_FragColor = vec4(uLight * 0.7 + 0.25, vShow * 0.34); }',
  })
  const mesh = new THREE.LineSegments(g, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.visible = false
  return mesh
}

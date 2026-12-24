import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { CLOUD_PARS, air } from './air'

const FULL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const quad = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, defines = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }))

const VIEW = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uUnproject;
vec3 viewAt(vec2 q) { vec4 a = uUnproject * vec4(q * 2.0 - 1.0, texture2D(tDepth, q).r * 2.0 - 1.0, 1.0); return a.xyz / a.w; }`

/**
 * The finishing passes: soft shade where surfaces meet, glow around bright things, mist and a light grade.
 * Slow devices skip all of it and draw straight to the screen.
 */
export class Post {
  private readonly gl: THREE.WebGLRenderer
  private readonly scene: THREE.WebGLRenderTarget
  private readonly shade = target()
  /** Glow at a quarter and an eighth of the size, with a spare of each for blurring. */
  private readonly glow = [target(true), target(true), target(true), target(true)]
  private readonly size = new THREE.Vector2()
  private readonly occlusion = quad(/* glsl */ `
varying vec2 vUv; uniform mat4 uProject; uniform vec2 uPixel;
${VIEW}
void main() {
  if (texture2D(tDepth, vUv).r > 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewAt(vUv);
  vec3 a = viewAt(vUv + vec2(uPixel.x, 0.0)) - p, a2 = p - viewAt(vUv - vec2(uPixel.x, 0.0));
  vec3 b = viewAt(vUv + vec2(0.0, uPixel.y)) - p, b2 = p - viewAt(vUv - vec2(0.0, uPixel.y));
  if (abs(a2.z) < abs(a.z)) a = a2;
  if (abs(b2.z) < abs(b.z)) b = b2;
  vec3 n = normalize(cross(a, b));
  const float REACH = 0.5;
  float r = min(REACH * uProject[1][1] / -p.z * 0.5, 0.1);
  // Too small to see, so not worth looking for.
  if (r < uPixel.y * 1.5) { gl_FragColor = vec4(1.0); return; }
  float spin = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) * 6.283;
  float dark = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float t = spin + float(i) * 2.4;
    vec2 e = vec2(cos(t) * uProject[0][0] / uProject[1][1], sin(t)) * r * (float(i) + 0.5) / float(SAMPLES);
    vec3 v = viewAt(vUv + e) - p;
    float l = dot(v, v);
    dark += max(0.0, dot(v, n) / sqrt(l + 1e-5) - 0.14) * smoothstep(REACH * REACH * 1.6, REACH * REACH * 0.2, l);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - dark / float(SAMPLES) * 1.9, 0.0, 1.0)), 1.0);
}`, { tDepth: { value: null }, uUnproject: { value: new THREE.Matrix4() }, uProject: { value: new THREE.Matrix4() }, uPixel: { value: new THREE.Vector2() } }, { SAMPLES: 9 })
  private readonly bright = quad(/* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPixel; uniform float uFloor;
void main() {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture2D(tMap, vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uPixel * 0.5).rgb, vec3(6.0)) * 0.25;
  float top = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uFloor, uFloor * 1.8, top), 1.0);
}`, { tMap: { value: null }, uPixel: { value: new THREE.Vector2() }, uFloor: { value: 1 } })
  private readonly blur = quad(/* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uStep;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb * 0.227;
  c += (texture2D(tMap, vUv + uStep * 1.385).rgb + texture2D(tMap, vUv - uStep * 1.385).rgb) * 0.316;
  c += (texture2D(tMap, vUv + uStep * 3.231).rgb + texture2D(tMap, vUv - uStep * 3.231).rgb) * 0.0703;
  gl_FragColor = vec4(c, 1.0);
}`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } })
  private readonly final = quad(/* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform sampler2D tShade; uniform sampler2D tGlow; uniform sampler2D tHalo;
uniform mat4 uWorld; uniform vec3 uEye; uniform vec2 uPixel; uniform float uMist; uniform float uHaze; uniform float uFlash; uniform float uNight; uniform vec3 uAir;
${CLOUD_PARS}
${VIEW}
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float o = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) o += texture2D(tShade, vUv + (vec2(float(i), float(j)) - 1.0) * uPixel * 1.3).r;
  o /= 9.0;
  vec3 at = (uWorld * vec4(viewAt(vUv), 1.0)).xyz;
  vec3 ray = at - uEye;
  // The shade found on the sea bed must not show through the water.
  o = mix(1.0, o, smoothstep(-0.5, -0.05, at.y));
  // Shade is warm, and bright things such as lamps are left alone.
  c *= mix(vec3(o), vec3(1.0), vec3(0.14, 0.10, 0.08) + smoothstep(1.0, 2.5, c.r) * 0.7);
  c += texture2D(tGlow, vUv).rgb * 0.16 + texture2D(tHalo, vUv).rgb * 0.2;
  if (uMist + uHaze > 0.001) {
    bool open = texture2D(tDepth, vUv).r > 0.99999;
    // The sea writes no depth, so stop the ray at its surface.
    if (at.y < 0.0 && uEye.y > 0.0) { at = uEye + ray * uEye.y / (uEye.y - at.y); open = false; }
    float bank = cloudNoise(at.xz * 0.09 + uDrift * 0.12) * 0.65 + cloudNoise(at.xz * 0.27 - uDrift * 0.09) * 0.35;
    float low = smoothstep(3.4, 0.0, at.y);
    float f = uMist * low * (0.12 + 0.72 * smoothstep(0.3, 0.75, bank));
    f = max(f, open ? 0.0 : uHaze * (1.0 - exp(-length(at - uEye) * (0.0035 + uMist * 0.035))));
    c = mix(c, mix(uAir, vec3(dot(uAir, vec3(0.33))), 0.5) * 1.05, clamp(f, 0.0, 0.8));
  }
  c *= 1.1 + uFlash * 1.4 + uNight * 0.35;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 g = clamp(gl_FragColor.rgb, 0.0, 1.0);
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.16);
  g = mix(vec3(dot(g, vec3(0.3, 0.59, 0.11))), g, 1.05);
  vec2 d = vUv - 0.5;
  g *= 1.0 - dot(d, d) * 0.22;
  gl_FragColor.rgb = g + (cloudHash(gl_FragCoord.xy) - 0.5) / 255.0;
}`, {
    tMap: { value: null }, tShade: { value: null }, tGlow: { value: null }, tHalo: { value: null }, tDepth: { value: null }, uUnproject: { value: new THREE.Matrix4() }, uWorld: { value: new THREE.Matrix4() },
    uEye: { value: new THREE.Vector3() }, uPixel: { value: new THREE.Vector2() }, uMist: { value: 0 }, uHaze: { value: 0 }, uFlash: { value: 0 }, uNight: { value: 0 }, uAir: { value: new THREE.Color() }, uCover: air.uCover, uDrift: air.uDrift,
  })

  constructor(gl: THREE.WebGLRenderer, samples: number) {
    this.gl = gl
    this.scene = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples, stencilBuffer: true, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat) })
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, look: { mist: number; haze: number; flash: number; air: THREE.Color; night: number }): void {
    const { gl } = this
    this.fit()
    gl.setRenderTarget(this.scene)
    gl.render(scene, camera)

    const { width: w, height: h } = this.scene
    const set = (q: FullScreenQuad, values: Record<string, unknown>) => {
      const { uniforms } = q.material as THREE.ShaderMaterial
      for (const [k, v] of Object.entries(values)) uniforms[k].value = v
    }
    const pass = (q: FullScreenQuad, to: THREE.WebGLRenderTarget | null) => {
      gl.setRenderTarget(to)
      q.render(gl)
    }
    const shared = { tDepth: this.scene.depthTexture, uUnproject: camera.projectionMatrixInverse }
    const half = new THREE.Vector2(2 / w, 2 / h)
    set(this.occlusion, { ...shared, uProject: camera.projectionMatrix, uPixel: half })
    pass(this.occlusion, this.shade)

    const [a, b, c, d] = this.glow
    // By day only the brightest things glow. After dark, lamps and windows do.
    set(this.bright, { tMap: this.scene.texture, uPixel: new THREE.Vector2(4 / w, 4 / h), uFloor: 1.25 - look.night * 0.65 })
    pass(this.bright, a)
    const smear = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
      set(this.blur, { tMap: from.texture, uStep: new THREE.Vector2(x / from.width, y / from.height) })
      pass(this.blur, to)
    }
    smear(a, b, 1, 0)
    smear(b, a, 0, 1)
    smear(a, c, 1.5, 0)
    smear(c, d, 0, 1.5)
    smear(d, c, 2.5, 0)
    smear(c, d, 0, 2.5)

    set(this.final, { ...shared, tMap: this.scene.texture, tShade: this.shade.texture, tGlow: a.texture, tHalo: d.texture, uWorld: camera.matrixWorld, uEye: camera.position, uPixel: half, uMist: look.mist, uHaze: look.haze, uFlash: look.flash, uNight: look.night, uAir: look.air })
    pass(this.final, null)
  }

  private fit(): void {
    this.gl.getDrawingBufferSize(this.size)
    const { x: w, y: h } = this.size
    if (this.scene.width === w && this.scene.height === h) return
    const part = (n: number) => [Math.max(1, Math.floor(w / n)), Math.max(1, Math.floor(h / n))] as const
    this.scene.setSize(w, h)
    this.shade.setSize(...part(2))
    this.glow.forEach((t, i) => t.setSize(...part(i < 2 ? 4 : 8)))
  }

  /** Give the memory back. It is set up again on the next use. */
  dispose(): void {
    this.scene.dispose()
    this.shade.dispose()
    for (const t of this.glow) t.dispose()
  }
}

function target(bright = false): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(8, 8, { type: bright ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false })
}

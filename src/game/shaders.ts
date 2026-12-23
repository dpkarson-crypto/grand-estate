import * as THREE from 'three'
import { GRID, SURFACES, VERTS } from './types'

export interface TerrainUniforms {
  uSurface: { value: THREE.Texture }
  uPalette: { value: THREE.Color[] }
  uGrid: { value: number }
}

const NOISE = /* glsl */ `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}`

/** Lambert terrain material that draws each tile's surface with mown stripes, texture and rounded edges. */
export function terrainMaterial(uniforms: TerrainUniforms): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position; vUp = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec3 vGround; varying vec3 vUp;
uniform sampler2D uSurface; uniform vec3 uPalette[${Object.keys(SURFACES).length}]; uniform float uGrid;
${NOISE}
int surfaceOf(ivec2 t) { return int(texelFetch(uSurface, clamp(t, 0, ${GRID - 1}), 0).r * 255.0 + 0.5); }

// Same rule as TerrainManager.surfaceAt: the surface with the most weight among the four nearest tiles.
int classify(vec2 p) {
  vec2 q = p - 0.5; ivec2 b = ivec2(floor(q)); vec2 f = q - floor(q);
  int s0 = surfaceOf(b), s1 = surfaceOf(b + ivec2(1, 0)), s2 = surfaceOf(b + ivec2(0, 1)), s3 = surfaceOf(b + ivec2(1, 1));
  if (s0 == s1 && s1 == s2 && s2 == s3) return s0;
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  float t0 = w.x + (s1 == s0 ? w.y : 0.0) + (s2 == s0 ? w.z : 0.0) + (s3 == s0 ? w.w : 0.0);
  float t1 = w.y + (s0 == s1 ? w.x : 0.0) + (s2 == s1 ? w.z : 0.0) + (s3 == s1 ? w.w : 0.0);
  float t2 = w.z + (s0 == s2 ? w.x : 0.0) + (s1 == s2 ? w.y : 0.0) + (s3 == s2 ? w.w : 0.0);
  float t3 = w.w + (s0 == s3 ? w.x : 0.0) + (s1 == s3 ? w.y : 0.0) + (s2 == s3 ? w.z : 0.0);
  int s = s0; float t = t0;
  if (t1 > t) { s = s1; t = t1; }
  if (t2 > t) { s = s2; t = t2; }
  if (t3 > t) { s = s3; }
  return s;
}

vec3 surfaceColor(vec2 p, float h, float steep) {
  int s = classify(p);
  vec3 c = uPalette[s];
  float fine = vnoise(p * 9.0);
  float broad = vnoise(p * 0.45);
  if (s == 0) {
    c *= mix(0.86, 1.12, broad) * mix(0.95, 1.05, fine);
    // Drier meadow drifts through the lawn.
    c = mix(c, c * vec3(1.32, 1.02, 0.8), smoothstep(0.52, 0.78, vnoise(p * 0.16 + 31.0)) * 0.6);
    c = mix(c, uPalette[3] * 1.05, smoothstep(2.4, 4.2, h) * 0.75);
    c = mix(uPalette[5], c, smoothstep(0.08, 0.3, h + (fine - 0.5) * 0.12));
    c = mix(c, vec3(0.30, 0.19, 0.10), smoothstep(0.62, 0.95, steep) * 0.4);
  } else if (s == 1) {
    c *= step(0.5, fract((p.x + p.y) * 0.5)) > 0.5 ? 1.1 : 0.84;
  } else if (s == 2) {
    c *= (step(0.5, fract(p.x * 2.0)) > 0.5 ? 1.05 : 0.97);
  } else if (s == 3) {
    c *= mix(0.68, 1.25, vnoise(p * 14.0)) * mix(0.85, 1.12, vnoise(p * 3.0));
  } else if (s == 4) {
    c *= 0.96 + 0.07 * sin(p.x * 26.0 + 5.0 * vnoise(p * 2.0));
  } else if (s == 5) {
    c *= mix(0.94, 1.05, fine);
  } else if (s == 6) {
    vec2 slab = abs(fract(p * 2.0) - 0.5);
    c *= max(slab.x, slab.y) > 0.46 ? 0.82 : mix(0.96, 1.06, hash21(floor(p * 2.0)));
  } else if (s == 8) {
    // Smooth asphalt with a pale dashed centre on each tile.
    c *= mix(0.92, 1.06, fine);
  }
  // Wet sand at the waterline, then a darker bed below it.
  c = mix(c, uPalette[5] * vec3(0.72, 0.74, 0.70), smoothstep(0.06, -0.08, h));
  return c;
}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
{
  float steep = length(vUp.xz) / max(vUp.y, 0.01);
  vec2 dx = dFdx(vGround.xz) * 0.25, dy = dFdy(vGround.xz) * 0.25;
  vec3 c = surfaceColor(vGround.xz + dx + dy * 0.5, vGround.y, steep) + surfaceColor(vGround.xz - dx - dy * 0.5, vGround.y, steep)
    + surfaceColor(vGround.xz + dy - dx * 0.5, vGround.y, steep) + surfaceColor(vGround.xz - dy + dx * 0.5, vGround.y, steep);
  diffuseColor.rgb = c * 0.25;
  vec2 g = abs(fract(vGround.xz - 0.5) - 0.5) / fwidth(vGround.xz);
  diffuseColor.rgb *= 1.0 - uGrid * (1.0 - min(min(g.x, g.y), 1.0));
}`,
      )
  }
  return material
}

export const surfacePalette = () => Object.values(SURFACES).map((s) => new THREE.Color(s.color))

/** Sea level plane. Reads the heightmap so colour, clarity and foam follow the depth. */
export function waterMaterial(heights: THREE.Texture, chart: { value: number }, light: { value: THREE.Color }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uHeights: { value: heights }, uTime: { value: 0 }, uChart: chart, uLight: light },
    vertexShader: /* glsl */ `
varying vec2 vPos;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
varying vec2 vPos; uniform sampler2D uHeights; uniform float uTime; uniform float uChart; uniform vec3 uLight;
${NOISE}
void main() {
  bool inside = vPos.x > 0.0 && vPos.y > 0.0 && vPos.x < ${GRID}.0 && vPos.y < ${GRID}.0;
  float depth = inside ? -texture2D(uHeights, (vPos + 0.5) / ${VERTS}.0).r : 3.0;
  // Fade to deep sea at the map edge so shallows do not end in a hard line.
  vec2 e = min(vPos, ${GRID}.0 - vPos);
  float deep = max(smoothstep(0.1, 2.3, depth + (vnoise(vPos * 0.35) - 0.5) * 0.5), inside ? smoothstep(6.0, 0.0, min(e.x, e.y)) : 1.0);
  vec3 c = mix(vec3(0.10, 0.72, 0.70), vec3(0.02, 0.42, 0.60), smoothstep(0.0, 0.55, deep));
  c = mix(c, vec3(0.012, 0.20, 0.42), smoothstep(0.45, 1.0, deep));
  c *= 0.93 + 0.14 * vnoise(vPos * 0.07);
  // Fully opaque where deep, which hides the edge of the modelled sea bed.
  float alpha = mix(0.6, 1.0, smoothstep(0.0, 0.7, deep));
  float swell = vnoise(vPos * 1.1 + vec2(uTime * 0.35, uTime * 0.2)) + vnoise(vPos * 2.3 - vec2(uTime * 0.28, -uTime * 0.31));
  // Glints fade as the view widens, where they would turn to speckle.
  float glint = smoothstep(1.56, 1.75, swell) * smoothstep(0.075, 0.03, fwidth(vPos.x));
  c = mix(c, vec3(0.75, 0.95, 1.0), glint * 0.12);
  c *= 0.94 + 0.08 * swell;
  float wash = 0.12 + 0.06 * sin(uTime * 1.4 + 6.0 * vnoise(vPos * 0.6));
  float foam = smoothstep(wash, wash - 0.07, depth + (vnoise(vPos * 6.0 + uTime * 0.3) - 0.5) * 0.12);
  foam *= smoothstep(0.1, 0.4, min(e.x, e.y));
  c = mix(c, vec3(0.95, 1.0, 0.98), foam * 0.8);
  alpha = max(alpha, foam * 0.8);
  if (uChart > 0.0 && depth > 0.0) {
    // One band per tile, judged by its shallowest corner, which is the rule for placing slips.
    ivec2 t = ivec2(floor(vPos));
    float shoal = !inside ? 3.0 : -max(max(texelFetch(uHeights, t, 0).r, texelFetch(uHeights, t + ivec2(1, 0), 0).r),
      max(texelFetch(uHeights, t + ivec2(0, 1), 0).r, texelFetch(uHeights, t + ivec2(1, 1), 0).r));
    vec3 band = shoal > 1.797 ? vec3(0.010, 0.035, 0.20) : shoal > 0.797 ? vec3(0.03, 0.22, 0.72) : vec3(0.16, 0.78, 0.74);
    vec2 g = abs(fract(vPos - 0.5) - 0.5) / fwidth(vPos);
    band += 0.05 * (1.0 - min(min(g.x, g.y), 1.0));
    c = mix(c, band, uChart * 0.92);
    alpha = mix(alpha, 0.95, uChart);
  }
  gl_FragColor = vec4(c * mix(uLight, vec3(1.0), uChart * 0.8), alpha);
  #include <colorspace_fragment>
}`,
  })
}

/** Soft pools of light under lanterns and floodlights. Added over whatever is below, and only after dark. */
export function glowMaterial(night: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
    uniforms: { uNight: night },
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec2 vAt; uniform float uNight;
void main() { float f = max(0.0, 1.0 - length(vAt)); gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * f * f * 0.55 * uNight, 1.0); }`,
  })
}

/** Horizon to zenith, drawn on a big sphere around the camera in the close-up views. */
export function skyMaterial(air: { value: THREE.Color }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uAir: air },
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec3 vDir; uniform vec3 uAir;
void main() {
  float up = clamp(normalize(vDir).y, 0.0, 1.0);
  gl_FragColor = vec4(mix(mix(uAir, vec3(1.0), 0.25), uAir * vec3(0.42, 0.66, 0.95), pow(up, 0.55)), 1.0);
  #include <colorspace_fragment>
}`,
  })
}

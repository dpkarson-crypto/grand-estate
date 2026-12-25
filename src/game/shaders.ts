import * as THREE from 'three'
import { CLOUD_PARS, air as weather, weathered } from './air'
import { PHOTO_PARS, layer, photoMeans, photos } from './photos'
import { TERRAINS } from './Landforms'
import type { TerrainKind } from './Landforms'
import { GRID, SURFACES, Surface, VERTS } from './types'

/** How far beyond the map the sea bed is known, and the size of each sample. */
export const FAR_REACH = 160
export const FAR_STEP = 2
export const FAR_SIZE = (GRID + FAR_REACH * 2) / FAR_STEP + 1

export interface TerrainUniforms {
  uSurface: { value: THREE.Texture }
  /** Where walkways, cart paths, roads and sidewalks run, in red, green, blue and alpha. */
  uPaved: { value: THREE.Texture }
  /** Bike lanes in red, and in green what is painted on the tile: 1 and 2 crossings, 3 and 4 a bicycle, along x and z. */
  uMarks: { value: THREE.Texture }
  uPalette: { value: THREE.Color[] }
  uGrid: { value: number }
  uWild: { value: number }
  uSnow: { value: number }
  uStrata: { value: number }
  uCliff: { value: THREE.Color }
}

const NOISE = /* glsl */ `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}`

/** Ground drawn from photos, tinted for each surface, with mown stripes and rounded, slightly ragged edges. */
export function terrainMaterial(uniforms: TerrainUniforms): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uPhotos: photos, uMeans: photoMeans })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position; vUp = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec3 vGround; varying vec3 vUp;
uniform sampler2D uSurface; uniform sampler2D uPaved; uniform sampler2D uMarks; uniform vec3 uPalette[${Object.keys(SURFACES).length}]; uniform float uGrid;
uniform int uWild; uniform float uSnow; uniform float uStrata; uniform vec3 uCliff;
${NOISE}
${PHOTO_PARS}
float relief;
/** Paving blurred over a few tiles with a cubic curve, so bends drawn on square tiles come out round. */
vec4 pavingAt(sampler2D map, vec2 p) {
  vec2 q = p - 0.5; vec2 i = floor(q); vec2 f = q - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = 1.0 - g0;
  vec2 a = (i - 0.5 + w1 / g0) / ${GRID}.0, b = (i + 1.5 + w3 / g1) / ${GRID}.0;
  vec4 v = (texture2D(map, a) * g0.x + texture2D(map, vec2(b.x, a.y)) * g1.x) * g0.y + (texture2D(map, vec2(a.x, b.y)) * g0.x + texture2D(map, b) * g1.x) * g1.y;
  // Only a road carries on past the edge of the map, into the country.
  vec2 out2 = max(-p, p - ${GRID}.0); float past = max(out2.x, out2.y);
  float home = step(past, 0.0);
  return v * vec4(home, home, 1.0 - smoothstep(30.0, 60.0, past), home) * step(min(out2.x, out2.y), 0.0);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
/** Distance to a painted bicycle, about 0.7 long. */
float bicycle(vec2 p) {
  float d = min(abs(length(p - vec2(-0.2, -0.08)) - 0.115), abs(length(p - vec2(0.2, -0.08)) - 0.115));
  vec2 crank = vec2(-0.01, -0.08), seat = vec2(-0.09, 0.09), head = vec2(0.13, 0.1);
  d = min(d, min(seg(p, vec2(-0.2, -0.08), crank), min(seg(p, vec2(-0.2, -0.08), seat), min(seg(p, crank, seat), min(seg(p, crank, head), seg(p, seat, head))))));
  return min(d, min(seg(p, vec2(0.2, -0.08), vec2(0.12, 0.17)), min(seg(p, vec2(0.12, 0.17), vec2(0.19, 0.18)), seg(p, vec2(-0.14, 0.13), vec2(-0.05, 0.13)))));
}
int surfaceOf(ivec2 t) {
  if (t.x < 0 || t.y < 0 || t.x >= ${GRID} || t.y >= ${GRID}) return uWild;
  return int(texelFetch(uSurface, clamp(t, 0, ${GRID - 1}), 0).r * 255.0 + 0.5);
}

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

/** Colour of the surface at a point, and in \`kind\` how much is turf, sand, stone and asphalt. */
vec3 surfaceColor(vec2 p, float h, float steep, float broad, float patchy, inout vec4 kind, inout float wild) {
  int s = classify(p);
  vec3 c = uPalette[s];
  if (s == 0 || s == 3) {
    c *= mix(0.8, 1.16, broad);
    // Drier meadow drifts through the lawn.
    c = mix(c, c * vec3(1.35, 1.06, 0.8), patchy * (s == 0 ? 0.55 : 0.25));
    float sand = s == 0 ? smoothstep(0.32, 0.06, h + (broad - 0.5) * 0.2) : 0.0;
    c = mix(c, uPalette[5], sand);
    kind.x += 1.0 - sand; kind.y += sand; wild += 1.0;
  } else if (s == 1) {
    c *= mix(0.9, 1.09, smoothstep(0.47, 0.53, abs(fract((p.x + p.y) * 0.25) - 0.5) * 2.0)) * mix(0.93, 1.05, broad);
    kind.x += 0.55;
  } else if (s == 2) {
    c *= mix(0.965, 1.035, smoothstep(0.45, 0.55, abs(fract(p.x) - 0.5) * 2.0));
    kind.x += 0.22;
  } else if (s == 4 || s == 5) {
    kind.y += 1.0;
  } else if (s == 9) {
    // Pale where the wind has laid sand, darker where the ground is stony.
    c *= mix(0.86, 1.13, broad);
    c = mix(c, c * vec3(1.16, 1.13, 1.05), patchy);
    c = mix(c, uPalette[5], smoothstep(0.36, 0.08, h + (broad - 0.5) * 0.2));
    kind.y += 1.0; wild += 1.0;
  }
  // Wet sand at the waterline, then a darker bed below it.
  c = mix(c, uPalette[5] * vec3(0.55, 0.56, 0.54), smoothstep(0.07, -0.06, h));
  return c;
}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
{
  vec2 p = vGround.xz;
  float h = vGround.y;
  float steep = length(vUp.xz) / max(vUp.y, 0.01);
  float broad = vnoise(p * 0.45) * 0.6 + vnoise(p * 1.9 + 7.0) * 0.4;
  float patchy = smoothstep(0.5, 0.8, vnoise(p * 0.16 + 31.0));
  vec2 dx = dFdx(p) * 0.25, dy = dFdy(p) * 0.25;
  vec2 q = p + (vec2(vnoise(p * 5.0), vnoise(p * 5.0 + 40.0)) - 0.5) * 0.07;
  vec4 kind = vec4(0.0); float wild = 0.0;
  vec3 c = surfaceColor(q + dx + dy * 0.5, h, steep, broad, patchy, kind, wild) + surfaceColor(q - dx - dy * 0.5, h, steep, broad, patchy, kind, wild)
    + surfaceColor(q + dy - dx * 0.5, h, steep, broad, patchy, kind, wild) + surfaceColor(q - dy + dx * 0.5, h, steep, broad, patchy, kind, wild);
  c *= 0.25; kind *= 0.25; wild *= 0.25;
  vec2 pq = p + (q - p) * 0.45;
  vec4 pave = pavingAt(uPaved, pq);
  vec2 marks = pavingAt(uMarks, pq).rg;
  float laid = pave.r + pave.g + pave.b + pave.a + marks.r;
  float soft = clamp(fwidth(laid), 0.012, 0.3);
  float cover = smoothstep(0.38 - soft, 0.38 + soft, laid) * smoothstep(0.0, 0.05, h);
  if (cover > 0.0) {
    // Each kind of paving meets the next at a clean line.
    float driven = max(pave.b, pave.g), px = max(length(dFdx(p)), length(dFdy(p)));
    float kerbGap = abs(pave.a - max(driven, marks.r)), laneGap = abs(marks.r - max(driven, pave.a));
    float kerbed = step(0.12, pave.a) * step(0.12, max(driven, marks.r)), edged = step(0.12, marks.r) * step(0.12, max(driven, pave.a));
    float most = max(max(pave.r, driven), max(pave.a, marks.r));
    float crisp = mix(0.03, 0.16, clamp(px * 6.0, 0.0, 1.0));
    float bike = smoothstep(most - crisp, most, marks.r);
    pave = smoothstep(vec4(most - crisp), vec4(most), pave);
    float sum = pave.r + pave.g + pave.b + pave.a + bike;
    pave /= sum; bike /= sum;
    vec2 slab = abs(fract(p * 2.0) - 0.5);
    float joint = smoothstep(0.46 - px, 0.49, max(slab.x, slab.y)) * clamp(1.6 - px * 14.0, 0.0, 1.0);
    vec3 top = uPalette[6] * pave.r + uPalette[8] * pave.g + uPalette[10] * pave.b + uPalette[11] * pave.a * (1.0 - joint * 0.2) + uPalette[12] * bike;
    vec3 white = vec3(0.86, 0.86, 0.82);
    top = mix(top, vec3(0.74, 0.73, 0.7), kerbed * (1.0 - smoothstep(0.05, 0.05 + px, kerbGap)) * 0.9);
    top = mix(top, white, edged * (1.0 - kerbed) * (1.0 - smoothstep(0.03, 0.03 + px, laneGap)) * 0.85);
    ivec2 t = ivec2(floor(p));
    if (t.x >= 0 && t.y >= 0 && t.x < ${GRID} && t.y < ${GRID}) {
      int mark = int(texelFetch(uMarks, t, 0).g * 255.0 / 50.0 + 0.5);
      vec2 f = fract(p);
      if (mark == 1 || mark == 2) {
        vec2 z = mark == 1 ? f : f.yx;
        float bars = smoothstep(0.24 + px * 1.5, 0.24 - px * 1.5, abs(fract(z.x * 2.5) - 0.5)) * smoothstep(0.42 + px, 0.42 - px, abs(z.y - 0.5));
        top = mix(top, white, bars * pave.b * 0.92);
      } else if (mark >= 3) {
        vec2 b = f - 0.5;
        b = mark == 3 ? vec2(b.x, -b.y) : vec2(-b.y, -b.x);
        top = mix(top, white, (1.0 - smoothstep(0.012, 0.022 + px, bicycle(b * 1.05))) * bike * 0.9);
      }
    }
    // A worn, slightly darker edge where paving meets the grass.
    c = mix(c, top * mix(0.8, 1.0, smoothstep(0.38, 0.47, laid)), cover);
    kind = mix(kind, vec4(0.0, 0.0, pave.r, pave.g + pave.b + pave.a * 0.45 + bike * 0.8), cover);
    wild *= 1.0 - cover;
  }
  // Two sizes of the same photo, turned against each other, hide the repeat.
  vec2 r = mat2(0.8, 0.6, -0.6, 0.8) * p;
  vec3 turf = photo(${layer('grass')}, p * 0.62) * 0.6 + photo(${layer('grass')}, r * 0.23) * 0.4;
  vec3 soil = photo(${layer('ground')}, r * 0.17);
  turf *= mix(vec3(1.0), soil, 0.42);
  vec3 grain = photo(${layer('sand')}, p * 0.34) * 0.55 + photo(${layer('sand')}, r * 0.09) * 0.45;
  vec3 stones = photo(${layer('paving')}, p * 0.5);
  vec3 tar = photo(${layer('asphalt')}, p * 0.7);
  // Steep ground shows its rock, in layers where the land has them. High ground is stony, then white.
  float bare = smoothstep(mix(0.62, 0.46, uStrata), mix(1.0, 0.7, uStrata), steep) * min(1.0, kind.x + wild);
  bare = max(bare * 0.9, wild * smoothstep(uSnow - 3.2, uSnow - 0.4, h + (broad - 0.5) * 2.4) * 0.85);
  float layers = vnoise(vec2(h * 3.1 + vnoise(p * 0.12) * 1.6, 3.0)) * 0.65 + vnoise(vec2(h * 9.0 + vnoise(p * 0.3), 9.0)) * 0.35;
  // Seen from the side it faces, so the rock is as sharp on a cliff as on the flat.
  vec3 facing = pow(abs(normalize(vUp)), vec3(4.0)); facing /= facing.x + facing.y + facing.z;
  vec3 crag = photo(${layer('stone')}, vec2(p.y, h) * 0.42) * facing.x + photo(${layer('stone')}, p * 0.42) * facing.y + photo(${layer('stone')}, vec2(p.x, h) * 0.42) * facing.z;
  crag = crag * 0.65 + photo(${layer('stone')}, r * 0.11) * 0.35;
  // Dry high country is redder than the flats, so the heights stand out from above.
  c = mix(c, uCliff * mix(1.25, 1.6, broad), wild * step(0.9, uStrata) * smoothstep(3.0, 9.0, h) * 0.6);
  c = mix(c, uCliff * mix(1.0, 0.62 + 0.85 * layers, uStrata) * mix(0.8, 1.15, broad), bare);
  float white = wild * smoothstep(uSnow - 0.3, uSnow + 0.7, h + (broad - 0.5) * 2.2 + (patchy - 0.5) * 0.8) * smoothstep(0.72, 0.4, steep + (broad - 0.5) * 0.3);
  c = mix(c, vec3(0.60, 0.65, 0.72), white);
  vec3 detail = vec3(1.0) + (turf - 1.0) * min(1.0, kind.x * 1.15) + (grain - 1.0) * kind.y + (stones - 1.0) * kind.z * 0.95 + (tar - 1.0) * kind.w;
  detail = mix(detail, crag, bare * 0.85);
  // Wind-packed snow, with the rock showing through in places.
  detail = mix(detail, vec3(1.0) + (grain - 1.0) * 0.45 + (crag - 1.0) * (0.16 + 0.3 * smoothstep(0.2, 0.7, steep)), white);
  c *= clamp(detail, 0.42, 1.75);
  relief = dot(stones, vec3(0.333)) * 0.02 * kind.z;
  diffuseColor.rgb = c;
  vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
  diffuseColor.rgb *= 1.0 - uGrid * (1.0 - min(min(g.x, g.y), 1.0));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
{
  // Raise the light parts of the photo a little, fading out before it shimmers.
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  float near = 1.0 - smoothstep(0.01, 0.05, fwidth(vGround.x));
  vec3 slope = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2);
  normal = normalize(abs(det) * normal - slope * near);
}`,
      )
    weathered(shader)
  }
  return material
}

/** Colours in daylight. The brighter ones in SURFACES are for buttons. */
const DAYLIGHT: Record<Surface, string> = {
  [Surface.Grass]: '#627642', [Surface.Fairway]: '#74924b', [Surface.Green]: '#7aa056', [Surface.Rough]: '#4d6034', [Surface.Bunker]: '#dccba6',
  [Surface.Beach]: '#d9c4a0', [Surface.Path]: '#b3a998', [Surface.Pier]: '#8d6d4a', [Surface.CartPath]: '#7f7f80', [Surface.Dirt]: '#a98a62',
  [Surface.Road]: '#66686c', [Surface.Sidewalk]: '#bdbab0', [Surface.BikeLane]: '#4f8068',
}
export const surfaceColor = (kind: TerrainKind, s: Surface) => TERRAINS[kind].colors[s] ?? DAYLIGHT[s]
export const surfacePalette = (kind: TerrainKind) => Object.keys(SURFACES).map((s) => new THREE.Color(surfaceColor(kind, Number(s) as Surface)))

/** Sea level plane. Reads the heightmap so colour, clarity and foam follow the depth, and reflects the sky and sun. */
export function waterMaterial(heights: THREE.Texture, far: THREE.Texture, tint: { value: THREE.Vector3 }, chart: { value: number }, light: { value: THREE.Color }, air: { value: THREE.Color }, sun: { value: THREE.Vector3 }, glow: { value: THREE.Color }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uHeights: { value: heights }, uFar: { value: far }, uTint: tint, uTime: { value: 0 }, uChart: chart, uLight: light, uAir: air, uSun: sun, uGlow: glow, uCover: weather.uCover, uDrift: weather.uDrift, uRain: weather.uRain, uGust: weather.uGust },
    vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
varying vec3 vWorld; uniform sampler2D uHeights; uniform sampler2D uFar; uniform vec3 uTint; uniform float uTime; uniform float uChart; uniform vec3 uLight; uniform vec3 uAir; uniform vec3 uSun; uniform vec3 uGlow; uniform float uRain; uniform float uGust;
${NOISE}
${CLOUD_PARS}
/** Slope of a wave train and its height. */
vec3 wave(vec2 p, vec2 dir, float freq, float speed, float size) {
  float a = dot(p, dir) * freq + uTime * speed + vnoise(p * freq * 0.23 + dir * 9.0) * 5.0;
  return vec3(dir * cos(a) * size * freq, sin(a) * size);
}
void main() {
  vec2 vPos = vWorld.xz;
  bool inside = vPos.x > 0.0 && vPos.y > 0.0 && vPos.x < ${GRID}.0 && vPos.y < ${GRID}.0;
  // Beyond the map a coarser survey takes over, and past that all water is deep.
  vec2 e = min(vPos + ${FAR_REACH}.0, ${GRID + FAR_REACH}.0 - vPos);
  float margin = min(e.x, e.y);
  float depth = inside ? -texture2D(uHeights, (vPos + 0.5) / ${VERTS}.0).r : margin > 0.0 ? -texture2D(uFar, ((vPos + ${FAR_REACH}.0) / ${FAR_STEP}.0 + 0.5) / ${FAR_SIZE}.0).r : 3.0;
  float deep = max(smoothstep(0.05, 2.3, depth + (vnoise(vPos * 0.35) - 0.5) * 0.5), smoothstep(30.0, 0.0, margin));
  vec3 c = mix(vec3(0.09, 0.40, 0.36), vec3(0.015, 0.20, 0.25), smoothstep(0.0, 0.5, deep));
  c = mix(c, vec3(0.006, 0.062, 0.11), smoothstep(0.35, 1.0, deep));
  c *= uTint * (0.85 + 0.3 * vnoise(vPos * 0.07));
  float alpha = mix(0.35, 1.0, smoothstep(0.0, 0.6, deep));

  // Small waves fade as they become finer than a pixel, which is what stops the sea from sparkling with noise.
  float grain = fwidth(vPos.x) + fwidth(vPos.y);
  vec3 w = wave(vPos, vec2(0.8, 0.6), 0.55, 0.7, 0.035) + wave(vPos, vec2(-0.45, 0.89), 0.9, -0.9, 0.02);
  w += (wave(vPos, vec2(0.95, -0.3), 2.3, 1.5, 0.008) + wave(vPos, vec2(0.2, 0.98), 3.4, -1.9, 0.0055)) * smoothstep(0.7, 0.15, grain);
  w += (wave(vPos, vec2(-0.7, -0.7), 7.5, 3.1, 0.0018) + wave(vPos, vec2(0.6, -0.8), 11.0, 3.9, 0.0011)) * smoothstep(0.22, 0.04, grain);
  // Wind raises the sea, and rain pits it with rings.
  float calm = mix(0.35, 1.0, smoothstep(0.0, 0.8, deep)) * (0.75 + uGust * 0.75);
  float patter = 0.0;
  if (uRain > 0.01 && grain < 0.14) {
    for (int i = 0; i < 2; i++) {
      vec2 q = vPos * (3.2 + float(i) * 1.7) + float(i) * 5.3;
      vec2 cell = floor(q);
      float beat = uTime * 1.3 + hash21(cell) * 9.0, t = fract(beat);
      vec2 off = fract(q) - 0.5 - (vec2(hash21(cell + floor(beat)), hash21(cell - floor(beat))) - 0.5) * 0.5;
      patter += smoothstep(0.05, 0.0, abs(length(off) - t * 0.3)) * (1.0 - t);
    }
    patter *= uRain * smoothstep(0.14, 0.05, grain);
  }
  float sunlit = cloudShade(vPos);
  vec3 n = normalize(vec3(-w.x * calm, 1.0, -w.y * calm));
  vec3 eye = normalize(cameraPosition - vWorld);
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(n, eye)), 5.0);
  vec3 bounce = reflect(-eye, n);
  vec3 sky = mix(mix(uAir, vec3(1.0), 0.25), uAir * vec3(0.42, 0.66, 0.95), pow(clamp(bounce.y, 0.0, 1.0), 0.5));
  // Bright shallows need sun. Under heavy cloud the sea turns slate.
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.8, 1.0, 1.1), smoothstep(0.55, 1.0, uCover) * 0.85);
  c = c * uLight * 1.15 * mix(0.72, 1.0, sunlit) + c * w.z * 5.0;
  c = mix(c, sky, clamp(fresnel * 1.5, 0.0, 0.85));
  float shine = max(0.0, dot(bounce, uSun));
  c += uGlow * (pow(shine, 420.0) * 1.6 + pow(shine, 60.0) * 0.07) * smoothstep(0.5, 1.0, sunlit) * (1.0 - uRain * 0.8);
  c += uAir * patter * 0.35;
  alpha = max(alpha, fresnel);

  // Two lines of surf that roll in and thin out.
  float edge = depth + (vnoise(vPos * 1.3) - 0.5) * 0.14;
  float froth = vnoise(vPos * 9.0 + uTime * 0.2) * 0.6 + vnoise(vPos * 21.0 - uTime * 0.3) * 0.4;
  float roll = fract(uTime * 0.09 + vnoise(vPos * 0.25) * 0.8);
  float line = smoothstep(0.05, 0.0, abs(edge - 0.42 * (1.0 - roll))) * (1.0 - roll) * roll * 3.2;
  float foam = smoothstep(0.075, 0.0, edge) * 0.9 + line;
  foam *= smoothstep(0.25, 0.7, froth + 0.12) * smoothstep(0.0, 8.0, margin);
  foam = clamp(foam, 0.0, 1.0);
  c = mix(c, vec3(0.88, 0.92, 0.92) * uLight, foam * 0.85);
  alpha = max(alpha, foam * 0.85);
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
  gl_FragColor = vec4(c, alpha);
  #include <tonemapping_fragment>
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
export function skyMaterial(air: { value: THREE.Color }, sun: { value: THREE.Vector3 }, glow: { value: THREE.Color }, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uAir: air, uSun: sun, uGlow: glow, uTime: time, uCover: weather.uCover },
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
varying vec3 vDir; uniform vec3 uAir; uniform vec3 uSun; uniform vec3 uGlow; uniform float uTime; uniform float uCover;
${NOISE}
float cloud(vec2 p) {
  float f = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { f += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return f;
}
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(mix(uAir, vec3(1.0), 0.3), uAir * vec3(0.30, 0.55, 0.92), pow(up, 0.5));
  float toward = max(0.0, dot(d, uSun));
  vec2 p = d.xz / (up + 0.12) * 0.9 + uTime * 0.004;
  float thin = mix(0.66, 0.12, uCover);
  float body = smoothstep(thin, thin + 0.28, cloud(p)) * smoothstep(0.02, 0.22 - uCover * 0.12, up);
  float lit = 0.75 + 0.35 * smoothstep(0.0, 0.25, cloud(p) - cloud(p + uSun.xz * 0.12));
  vec3 puff = mix(mix(uAir, vec3(1.0), 0.75) * 1.05, uAir * 0.8, smoothstep(0.6, 1.0, uCover));
  c = mix(c, puff * lit, body * mix(0.85, 0.97, uCover));
  c += uGlow * (pow(toward, 900.0) * 6.0 + pow(toward, 12.0) * 0.09) * (1.0 - body * 0.7) * (1.0 - smoothstep(0.6, 0.95, uCover));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  })
}

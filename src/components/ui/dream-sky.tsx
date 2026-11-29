"use client";

import { useEffect, useRef } from "react";
import { DEFAULT_FLOWER, FLOWER_GRID, FLOWER_ROOT, designBounds, flowerScale, freeSpot, gardenHill, paintFlower, type FlowerDesign, type GardenFlower, type GardenSpot } from "@/lib/garden";
import { GARDEN_PAGE_TARGET, garden } from "@/lib/garden-store";

/*
  DreamSky — a hand-drawn cartoon sky painted in one fragment shader.
  Brushy pink gradient, sun rays fanning out from the eye logo, cel-shaded
  clouds and rolling hills with wobbly ink outlines that "boil" a few times a
  second like traditional animation. Flowers that visitors build and plant grow on
  the hills in a second pass that draws each one as a swaying quad, tucked behind
  any hill in front of it.
*/

const vertexSource = "attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }";

const sharedSource = /* glsl */ `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uBoil;
uniform vec3 uFocus;
uniform float uDock;
uniform vec2 uLook;
uniform float uWake;

float px;
vec2 bo;

float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.07 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}

// Night while the sun sleeps. When it wakes, daylight spreads out from it in a
// widening ring with a warm dawn glow on its leading edge. \`starLight\` only shows at night.
vec3 nightGrade(vec3 col, vec2 p, vec2 focus, float focusRadius, vec3 starLight) {
  if (uWake >= 1.0) return col;
  float w = uWake * uWake * (3.0 - 2.0 * uWake);
  float reach = mix(-0.3, 2.4, w);
  float fromSun = length(p - focus) + (noise(p * 4.0 + bo * 0.05) - 0.5) * 0.06;
  float day = 1.0 - smoothstep(reach - 0.3, reach, fromSun);
  // Night is a moonlit navy: brightness maps from deep midnight to pale moonlight blue.
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  vec3 night = mix(vec3(0.016, 0.03, 0.085), vec3(0.34, 0.42, 0.64), pow(lum, 2.4)) + starLight;
  // Moonlit halo around the sleeping sun.
  night += vec3(0.2, 0.26, 0.4) * exp(-pow(length(p - focus) / max(focusRadius * 3.2, 0.05), 2.0));
  col = mix(night, col, day);
  float dawn = smoothstep(reach - 0.55, reach - 0.18, fromSun) * (1.0 - smoothstep(reach - 0.18, reach + 0.04, fromSun));
  return col + vec3(1.0, 0.66, 0.48) * dawn * 0.45 * (1.0 - w * w);
}

// Lines shift slightly with every redrawn "frame" of the boil.
float wobble(vec2 p) {
  return (noise(p * 7.0 + bo) - 0.5) * 0.007 + (noise(p * 23.0 - bo) - 0.5) * 0.0022;
}

// Hills stay low so the text above them sits on open sky.
float hillHeight(float x, float k) {
  float base = mix(-0.24, -0.35, k * 0.5) - uDock * mix(0.10, 0.16, k * 0.5);
  return base
    + 0.040 * sin(x * (2.3 + k * 0.9) + k * 2.1)
    + 0.022 * sin(x * (5.1 - k * 1.3) + 1.3 + k)
    + 0.007 * sin(x * 13.0 + k * 4.0);
}
`;

const fragmentSource = /* glsl */ `${sharedSource}
const vec3 INK = vec3(0.235, 0.035, 0.105);

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// An ink stroke whose weight swells and thins like a pressed brush pen.
float ink(float d, vec2 p, float width) {
  float w = width * (0.55 + 0.75 * noise(p * 5.0 + bo * 0.37));
  return 1.0 - smoothstep(w - px, w + px, abs(d));
}

float hatch(vec2 p, float density, float weight) {
  float t = (p.x * 0.8 + p.y) * density + (noise(p * 30.0 + bo) - 0.5) * 0.9;
  float dist = abs(fract(t) - 0.5) / (density * 1.28);
  return 1.0 - smoothstep(weight - px, weight + px, dist);
}

float cloudShape(vec2 q, float s, float seed) {
  float d = 1e5;
  for (int j = 0; j < 5; j++) {
    float fj = float(j);
    float h = hash(vec2(seed * 7.13 + 0.5, fj * 3.1 + 0.2));
    float middle = 1.0 - abs(fj - 2.0) * 0.5;
    float radius = s * (0.26 + 0.24 * middle + 0.10 * h);
    vec2 center = vec2((fj - 2.0) * 0.40 * s + (h - 0.5) * 0.12 * s, radius * 0.62 - 0.06 * s);
    d = smin(d, length(q - center) - radius, 0.05 * s);
  }
  return smax(d, -q.y - 0.02 * s, 0.05 * s);
}

vec3 hillColor(float k) {
  if (k < 0.5) return vec3(1.0, 0.68, 0.76);
  if (k < 1.5) return vec3(0.97, 0.43, 0.57);
  return vec3(0.86, 0.15, 0.32);
}

// A grass blade: a stroke that tapers to a point.
float sdBlade(vec2 p, vec2 a, vec2 b, float w) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - w * (1.0 - 0.85 * h);
}

float bushShape(vec2 q, float s, float seed) {
  float d = length(q - vec2(-0.72 * s, 0.40 * s)) - 0.52 * s;
  d = smin(d, length(q - vec2(0.0, 0.74 * s)) - 0.68 * s, 0.12 * s);
  d = smin(d, length(q - vec2(0.74 * s, 0.44 * s)) - 0.54 * s, 0.12 * s);
  return smin(d, length(q - vec2((hash(vec2(seed, 5.1)) - 0.5) * 0.6 * s, 0.18 * s)) - 0.5 * s, 0.12 * s);
}

// Bushes and tufts of grass growing along one hill's crest.
vec3 hillDetails(vec3 col, vec2 p, vec2 hp, float fk, vec3 base, float ground) {
  vec2 light = vec2(-0.55, 0.85);
  float bw = 0.15 + 0.05 * fk;
  float bc = floor(hp.x / bw);
  for (int o = -1; o <= 1; o++) {
    float c = bc + float(o);
    float pick = hash(vec2(c, 11.0 + fk));
    if (pick < 0.4) continue;
    float bx = (c + 0.2 + 0.6 * hash(vec2(c, 3.3 + fk))) * bw;
    float s = (0.016 + 0.014 * hash(vec2(c, 6.6 + fk))) * (0.85 + 0.3 * fk);
    vec2 q = hp - vec2(bx, hillHeight(bx, fk) - 0.3 * s);
    if (abs(q.x) > 1.5 * s || q.y > 1.6 * s || q.y < -0.2 * s) continue;
    float d = smax(bushShape(q, s, c) + wobble(p) * 0.6, -ground, 0.002);
    float shade = smoothstep(-0.003, 0.003, bushShape(q - light * s * 0.22, s, c));
    vec3 bush = mix(min(base * 1.06 + 0.1, vec3(1.0)), base * vec3(0.8, 0.66, 0.74), shade);
    bush = mix(bush, bush * 0.86, shade * hatch(p, 150.0, 0.0011));
    col = mix(col, bush, 1.0 - smoothstep(-px, px, d));
    if (pick > 0.72) {
      for (int f = 0; f < 3; f++) {
        float ff = float(f);
        vec2 spot = vec2((ff - 1.0) * 0.55 * s + (hash(vec2(c, ff)) - 0.5) * 0.2 * s, (0.45 + 0.35 * hash(vec2(ff, c))) * s);
        float blossom = length(q - spot) - 0.1 * s;
        col = mix(col, vec3(1.0, 0.96, 0.94), (1.0 - smoothstep(-px, px, blossom)) * step(d, 0.0));
      }
    }
    col = mix(col, INK, ink(d, p, 0.0018));
  }

  float gw = 0.045;
  float gc = floor(hp.x / gw);
  for (int o = -1; o <= 1; o++) {
    float c = gc + float(o);
    if (hash(vec2(c, 21.0 + fk)) < 0.6) continue;
    float tx = (c + 0.15 + 0.7 * hash(vec2(c, 9.1 + fk))) * gw;
    vec2 root = vec2(tx, hillHeight(tx, fk) - 0.003);
    float len = (0.013 + 0.010 * hash(vec2(c, 2.4 + fk))) * (0.8 + 0.2 * fk);
    if (abs(hp.x - tx) > len * 1.2 || hp.y > root.y + len * 1.2 || hp.y < root.y - 0.006) continue;
    float sway = sin(uTime * 1.7 + c * 0.9 + fk) * 0.14;
    float d = 1e5;
    for (int b = 0; b < 3; b++) {
      float fb = float(b) - 1.0;
      float angle = fb * 0.42 + sway;
      vec2 a = root + vec2(fb * 0.0028, 0.0);
      vec2 tip = a + vec2(sin(angle), cos(angle)) * len * (fb == 0.0 ? 1.0 : 0.72);
      d = min(d, sdBlade(hp, a, tip, 0.0026));
    }
    d = smax(d + wobble(p) * 0.3, -ground - 0.0015, 0.001);
    vec3 blade = mix(base * vec3(0.86, 0.76, 0.82), min(base * 1.1 + 0.06, vec3(1.0)), smoothstep(root.y, root.y + len, hp.y));
    col = mix(col, blade, 1.0 - smoothstep(-px, px, d));
    col = mix(col, INK, ink(d, p, 0.0011));
  }
  return col;
}

// Tufts of grass dotted down a hill's slope, scattered on a jittered grid that follows the hill.
vec3 hillTufts(vec3 col, vec2 p, vec2 hp, float fk, vec3 ground) {
  float scale = 0.8 + 0.2 * fk;
  vec2 size = vec2(0.075, 0.045) * scale;
  vec2 cell = floor(vec2(hp.x, hillHeight(hp.x, fk) - hp.y) / size);
  for (int ox = -1; ox <= 1; ox++) {
    for (int oy = -1; oy <= 1; oy++) {
      vec2 c = cell + vec2(float(ox), float(oy));
      // The top row is left to the grass along the crest.
      if (c.y < 1.0 || hash(c + vec2(31.0 + fk, 7.0)) < 0.86) continue;
      float tx = (c.x + 0.15 + 0.7 * hash(c + vec2(4.1, fk))) * size.x;
      float len = (0.010 + 0.008 * hash(c + vec2(2.4, fk))) * scale;
      if (abs(hp.x - tx) > len * 1.2) continue;
      vec2 root = vec2(tx, hillHeight(tx, fk) - (c.y + 0.2 + 0.6 * hash(c + vec2(fk, 8.3))) * size.y);
      if (hp.y > root.y + len * 1.2 || hp.y < root.y - 0.004) continue;
      float sway = sin(uTime * 1.7 + c.x * 0.9 + c.y * 1.3 + fk) * 0.14;
      float d = 1e5;
      for (int b = 0; b < 3; b++) {
        float fb = float(b) - 1.0;
        float angle = fb * 0.42 + sway;
        vec2 a = root + vec2(fb * 0.0024, 0.0);
        vec2 tip = a + vec2(sin(angle), cos(angle)) * len * (fb == 0.0 ? 1.0 : 0.72);
        d = min(d, sdBlade(hp, a, tip, 0.0022));
      }
      d += wobble(p) * 0.3;
      vec3 blade = mix(ground * vec3(0.84, 0.74, 0.8), min(ground * 1.12 + 0.05, vec3(1.0)), smoothstep(root.y, root.y + len, hp.y));
      col = mix(col, blade, 1.0 - smoothstep(-px, px, d));
      col = mix(col, INK, ink(d, p, 0.001));
    }
  }
  return col;
}

void main() {
  px = 1.0 / uRes.y;
  float boilStep = mod(uBoil, 4.0);
  bo = vec2(hash(vec2(boilStep, 1.3)), hash(vec2(2.7, boilStep))) * 50.0;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * px;
  float aspect = uRes.x / uRes.y;

  // Brushy sky: raspberry overhead melting into a peachy horizon.
  float drift = fbm(vec2(p.x * 1.5, p.y * 3.0) + uTime * 0.012);
  float yy = p.y + (drift - 0.5) * 0.12;
  vec3 col = mix(vec3(1.0, 0.83, 0.77), vec3(1.0, 0.50, 0.64), smoothstep(-0.42, 0.02, yy));
  col = mix(col, vec3(0.87, 0.20, 0.38), smoothstep(0.02, 0.52, yy));
  float strokes = fbm(vec2(p.x * 2.5 + p.y * 0.6, p.y * 22.0) + drift * 2.0);
  col *= 0.95 + 0.10 * strokes;

  // Cartoon sun rays fanning out from the eye.
  vec2 focus = (uFocus.xy - 0.5 * uRes) * px;
  float focusRadius = uFocus.z * px;
  vec2 fromFocus = p - focus;
  float radius = length(fromFocus);
  float angle = atan(fromFocus.y, fromFocus.x);
  float rays = sin(angle * 12.0 + uTime * 0.42 + (noise(vec2(radius * 6.0, angle * 2.0) + bo * 0.3) - 0.5) * 0.35);
  float rayFade = (1.0 - smoothstep(0.0, 1.25, radius)) * (1.0 - uDock * 0.45);
  col = mix(col, col + vec3(0.10, 0.07, 0.07), smoothstep(-0.12, 0.12, rays) * rayFade);
  col += vec3(1.0, 0.88, 0.86) * 0.32 * exp(-pow(radius / max(focusRadius * 2.4, 0.05), 2.0));

  // Twinkling sparkles.
  vec2 grid = p * 7.0;
  vec2 cell = floor(grid);
  float chance = hash(cell + 3.3);
  if (chance > 0.76) {
    vec2 offset = (vec2(hash(cell + 1.1), hash(cell + 2.2)) - 0.5) * 0.6;
    vec2 q = (fract(grid) - 0.5 - offset) / 7.0;
    float twinkle = 0.5 + 0.5 * sin(uTime * (1.4 + chance * 2.0) + chance * 40.0);
    float size = 0.0075 * twinkle * (0.6 + chance * 0.5);
    float star = min(length(q * vec2(1.0, 4.2)), length(q * vec2(4.2, 1.0))) - size;
    col = mix(col, vec3(1.0, 0.97, 0.91), (1.0 - smoothstep(-px * 2.0, px * 2.0, star)) * smoothstep(-0.2, 0.0, p.y));
    col += vec3(1.0, 0.9, 0.9) * 0.18 * twinkle * exp(-length(q) / max(size, 0.001) * 0.9);
  }

  // Puffy cel-shaded clouds, far to near.
  vec2 light = vec2(-0.55, 0.85);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float depth = (fi + 1.0) / 6.0;
    float s = mix(0.05, 0.12, depth) * (0.85 + 0.3 * hash(vec2(fi, 2.0)));
    float span = aspect + 0.9;
    float x = mod(hash(vec2(fi, 9.0)) * span + uTime * mix(0.004, 0.012, depth), span) - span * 0.5;
    float y = 0.03 + 0.36 * hash(vec2(fi + 0.4, 5.0));
    vec2 q = p - vec2(x + uLook.x * 0.018 * depth, y + uLook.y * 0.008 * depth);
    if (abs(q.x) > s * 1.4 || q.y < -s * 0.25 || q.y > s * 1.1) continue;
    float d = cloudShape(q, s, fi) + wobble(p);
    if (d > 0.006) continue;
    float shade = smoothstep(-0.003, 0.003, cloudShape(q - light * s * 0.17, s, fi) + wobble(p * 1.3));
    float rim = smoothstep(-0.003, 0.003, cloudShape(q + light * s * 0.07, s, fi));
    vec3 cloud = mix(vec3(1.0, 0.965, 0.95), vec3(1.0, 0.78, 0.85), shade);
    cloud = mix(cloud, cloud * vec3(0.92, 0.78, 0.85), shade * hatch(p, 150.0, 0.0011));
    cloud = mix(cloud, vec3(1.0), rim * (1.0 - shade) * 0.75);
    // Clouds soften on catalog pages, where the sun docks in the corner.
    float cloudFade = 1.0 - 0.85 * uDock;
    col = mix(col, mix(col, cloud, mix(0.72, 1.0, depth) * cloudFade), 1.0 - smoothstep(-px, px, d));
    col = mix(col, INK, ink(d, p, 0.0022 * mix(0.7, 1.0, depth)) * mix(0.55, 1.0, depth) * cloudFade);
  }

  // Three rolling hills with crest highlights and pencil hatching.
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float x = p.x + uLook.x * (0.006 + 0.012 * fk);
    float edge = hillHeight(x, fk);
    float d = p.y - edge + wobble(p + fk);
    vec3 base = hillColor(fk);
    if (d <= 0.006) {
      float below = -d;
      vec3 hill = mix(min(base * vec3(1.06, 1.14, 1.08) + 0.05, vec3(1.0)), base, smoothstep(0.010, 0.028, below));
      hill = mix(hill, base * vec3(0.80, 0.70, 0.78), smoothstep(0.08, 0.32, below));
      hill = mix(hill, hill * 0.82, hatch(p + fk * 0.37, 120.0, 0.001) * smoothstep(0.05, 0.16, below) * 0.7);
      col = mix(col, hill, 1.0 - smoothstep(-px, px, d));
      // Grass on the slope, skipped where the next hill will cover it anyway.
      float next = fk < 1.5 ? hillHeight(p.x + uLook.x * (0.018 + 0.012 * fk), fk + 1.0) : -1e5;
      if (below > 0.012 && p.y > next - 0.03) col = hillTufts(col, p, vec2(x, p.y), fk, hill);
      col = mix(col, INK, ink(d, p, 0.0026));
    }
    if (d > -0.02 && d < 0.07) col = hillDetails(col, p, vec2(x, p.y), fk, base, d);
  }

  // A deeper rose behind catalog pages keeps white text readable.
  col = mix(col, col * vec3(0.72, 0.5, 0.6), uDock);

  if (uWake < 1.0) {
    // Stars above the hills.
    vec2 starCell = floor(p * 26.0);
    vec2 starPos = (starCell + 0.2 + 0.6 * vec2(hash(starCell + 5.1), hash(starCell + 9.3))) / 26.0;
    float starOn = step(0.8, hash(starCell + 1.7)) * step(hillHeight(p.x, 0.0) + 0.03, p.y);
    float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + 2.0 * hash(starCell + 3.3)) + hash(starCell) * 6.28);
    col = nightGrade(col, p, focus, focusRadius, vec3(1.0, 0.93, 0.96) * starOn * twinkle * (1.0 - smoothstep(0.0, 0.0035, length(p - starPos))));
  }

  // Paper tooth and a soft vignette.
  col += (hash(floor(gl_FragCoord.xy) + 0.37) - 0.5) * 0.028 + (noise(p * vec2(420.0, 60.0)) - 0.5) * 0.018;
  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - 0.28 * dot(uv, uv);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Planted flowers: one quad per drawing, read from an atlas, graded like the sky behind them.
const flowerVertexSource = `
attribute vec2 aPos;
attribute vec2 aUv;
attribute vec3 aInfo;
uniform vec2 uRes;
varying vec2 vUv;
varying vec2 vP;
varying float vCell;
varying float vAlpha;
varying float vHill;
void main() {
  vP = aPos;
  vUv = aUv;
  vCell = aInfo.x;
  vAlpha = aInfo.y;
  vHill = aInfo.z;
  gl_Position = vec4(aPos.x * 2.0 * uRes.y / uRes.x, aPos.y * 2.0, 0.0, 1.0);
}`;

const flowerFragmentSource = /* glsl */ `${sharedSource}
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec2 vP;
varying float vCell;
varying float vAlpha;
varying float vHill;
const float GRID = ${2048 / 128}.0;

void main() {
  px = 1.0 / uRes.y;
  float boilStep = mod(uBoil, 4.0);
  bo = vec2(hash(vec2(boilStep, 1.3)), hash(vec2(2.7, boilStep))) * 50.0;
  // The drawing boils with the rest of the sky.
  vec2 uv = clamp(vUv + (vec2(noise(vP * 70.0 + bo), noise(vP * 70.0 - bo)) - 0.5) * 0.02, 0.004, 0.996);
  vec2 cell = vec2(mod(vCell, GRID), floor(vCell / GRID));
  vec4 tex = texture2D(uAtlas, (cell + uv) / GRID);
  float alpha = tex.a * vAlpha;
  // Flowers on the back hills tuck in behind the hills in front, ink lines and all.
  for (int k = 1; k < 3; k++) {
    float fk = float(k);
    if (fk < vHill + 0.5) continue;
    float d = vP.y - hillHeight(vP.x + uLook.x * (0.006 + 0.012 * fk), fk) + wobble(vP + fk);
    alpha *= smoothstep(0.0032, 0.0032 + 1.5 * px, d);
  }
  if (alpha < 0.004) discard;
  vec3 col = tex.rgb / max(tex.a, 0.0001);
  col = mix(col, col * vec3(0.72, 0.5, 0.6), uDock);
  vec2 focus = (uFocus.xy - 0.5 * uRes) * px;
  col = nightGrade(col, vP, focus, uFocus.z * px, vec3(0.0));
  vec2 screen = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - 0.28 * dot(screen, screen);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

const ATLAS_SIZE = 2048;
const ATLAS_CELL = 128;
const ATLAS_GRID = ATLAS_SIZE / ATLAS_CELL;
const PREVIEW_CELL = ATLAS_GRID * ATLAS_GRID - 1;
const ROOT_LIFT = 1 - FLOWER_ROOT.y / FLOWER_GRID;
const FLOAT_PER_VERTEX = 7;
const FLOAT_PER_FLOWER = FLOAT_PER_VERTEX * 6;
/** Where the front hill's slope ends, just above the bottom of the screen. */
const FRONT_FOOT = -0.458;

/** A hill's crest, exactly as the shader draws it (hill 0 is at the back, 2 at the front). */
function hillCrest(x: number, hill: number, dock: number) {
  return -0.24 - 0.055 * hill - dock * (0.1 + 0.03 * hill)
    + 0.04 * Math.sin(x * (2.3 + hill * 0.9) + hill * 2.1)
    + 0.022 * Math.sin(x * (5.1 - hill * 1.3) + 1.3 + hill)
    + 0.007 * Math.sin(x * 13 + hill * 4);
}

/** How far each hill slides as the view leans, as the shader does it. */
const hillShift = (hill: number) => 0.006 + 0.012 * hill;

/** A full-grown flower's height in sky units, before it's scaled for depth. */
const FLOWER_SIZE = 0.15;
/** Room left between a flower and the side of the screen, for its sway and the view's lean. */
const EDGE_ROOM = 0.02;
type Box = { left: number; right: number };

/** The top of a hill's slope at a point across it, and how far down the slope runs. */
function slopeAt(hillX: number, hill: number, dock: number) {
  // A slope runs from just under its crest down to the next hill's crest (or the screen's foot).
  // It's measured with the hills risen, so flowers sink along with their own hill.
  const foot = hill === 2 ? FRONT_FOOT : hillCrest(hillX, hill + 1, 0);
  return { top: hillCrest(hillX, hill, dock) - 0.012, span: Math.max(hillCrest(hillX, hill, 0) - foot, 0) };
}

/**
 * How far across a flower can grow on this screen, so all of its drawing shows: x = 0 puts its
 * left edge at the left of the screen and x = 1 its right edge at the right, on any width.
 */
function flowerRange(depth: number, aspect: number, box: Box) {
  const size = FLOWER_SIZE * flowerScale(depth);
  const lo = -aspect / 2 + (0.5 - box.left) * size + EDGE_ROOM;
  const hi = aspect / 2 - (box.right - 0.5) * size - EDGE_ROOM;
  return hi > lo ? { lo, hi } : { lo: (lo + hi) / 2, hi: (lo + hi) / 2 };
}

/** Where a flower's stem meets its hill, in sky units. */
function flowerRoot(x: number, depth: number, aspect: number, dock: number, lookX: number, box: Box) {
  const { hill, slope } = gardenHill(depth);
  const { lo, hi } = flowerRange(depth, aspect, box);
  const hillX = lo + x * (hi - lo);
  const { top, span } = slopeAt(hillX, hill, dock);
  return { hill, x: hillX - lookX * hillShift(hill), y: top - slope * span };
}

type PlacedFlower = { flower: GardenFlower | null; hill: number; rootX: number; rootY: number; size: number; sway: number; bounds: ReturnType<typeof designBounds> };

function seedOf(id: string) { return parseInt(id.replace(/-/g, "").slice(0, 8), 16) / 0xffffffff || 0.5; }

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.error(gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function link(gl: WebGLRenderingContext, vertexText: string, fragmentText: string, attributes: string[]) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexText);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentText);
  const program = gl.createProgram();
  if (vertex && fragment && program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name));
    gl.linkProgram(program);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

type SkyFrame = { elapsed: number; boil: number; focus: number[]; dock: number; look: { x: number; y: number }; wake: number };

/** Planted flowers: paints drawings into an atlas and draws them on the hills each frame. */
function createGarden(gl: WebGLRenderingContext, canvas: HTMLCanvasElement) {
  const program = link(gl, flowerVertexSource, flowerFragmentSource, ["aPos", "aUv", "aInfo"]);
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!program || !buffer || !texture) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    return null;
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = { res: uniform("uRes"), time: uniform("uTime"), boil: uniform("uBoil"), focus: uniform("uFocus"), dock: uniform("uDock"), look: uniform("uLook"), wake: uniform("uWake") };
  gl.useProgram(program);
  gl.uniform1i(uniform("uAtlas"), 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  let atlas: CanvasRenderingContext2D | null = null;
  const cells = new Map<string, number>();
  const bounds = new Map<string, ReturnType<typeof designBounds>>();
  let paintedFlowers: GardenFlower[] | null = null;
  let paintedPreview: FlowerDesign | null = null;
  let previewBounds = designBounds(DEFAULT_FLOWER);
  let data = new Float32Array(FLOAT_PER_FLOWER * 16);
  let placed: PlacedFlower[] = [];

  function paintCell(cell: number, drawing: FlowerDesign, seed: number) {
    atlas ??= document.createElement("canvas").getContext("2d");
    if (!atlas) return;
    if (atlas.canvas.width !== ATLAS_SIZE) atlas.canvas.width = atlas.canvas.height = ATLAS_SIZE;
    const x = (cell % ATLAS_GRID) * ATLAS_CELL;
    const y = Math.floor(cell / ATLAS_GRID) * ATLAS_CELL;
    atlas.clearRect(x, y, ATLAS_CELL, ATLAS_CELL);
    paintFlower(atlas, drawing, ATLAS_CELL, x, y, { seed });
  }

  /** Repaints the atlas only when the planted flowers or the flower being placed change. */
  function sync() {
    const { flowers, placing } = garden.get();
    const preview = placing?.draft.drawing ?? null;
    if (flowers === paintedFlowers && preview === paintedPreview) return;
    const keep = new Set(flowers.map(flower => flower.id));
    for (const id of cells.keys()) if (!keep.has(id)) { cells.delete(id); bounds.delete(id); }
    const used = new Set(cells.values());
    let next = 0;
    for (const flower of flowers) {
      if (cells.has(flower.id)) continue;
      while (used.has(next)) next++;
      if (next >= PREVIEW_CELL) break;
      cells.set(flower.id, next);
      used.add(next);
      bounds.set(flower.id, designBounds(flower.drawing));
      paintCell(next, flower.drawing, seedOf(flower.id));
    }
    if (preview && preview !== paintedPreview) {
      paintCell(PREVIEW_CELL, preview, 0.37);
      previewBounds = designBounds(preview);
    }
    paintedFlowers = flowers;
    paintedPreview = preview;
    if (!atlas) return;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Sky units under a point in the window. */
  function skyPoint(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    const aspect = rect.width / rect.height;
    return { x: ((clientX - rect.left) / rect.width - 0.5) * aspect, y: 0.5 - (clientY - rect.top) / rect.height, aspect, rect };
  }

  let lastFrame: SkyFrame | null = null;
  let stepAside: { aim: GardenSpot; flowers: GardenFlower[]; spot: GardenSpot } | null = null;

  /** Whether a point is hidden behind a hill in front of the given one. */
  function behindHill(point: { x: number; y: number }, hill: number, frame: SkyFrame) {
    for (let front = hill + 1; front < 3; front++) if (point.y < hillCrest(point.x + frame.look.x * hillShift(front), front, frame.dock)) return true;
    return false;
  }

  /** The spot on the hills under a point in the window, as the flower being placed would take it. */
  function spotAt(clientX: number, clientY: number) {
    if (!lastFrame) return null;
    const point = skyPoint(clientX, clientY);
    // The front-most hill under the point; above them all, the back hill's crest.
    for (let hill = 2; hill >= 0; hill--) {
      const hillX = point.x + lastFrame.look.x * hillShift(hill);
      if (hill > 0 && point.y > hillCrest(hillX, hill, lastFrame.dock)) continue;
      const { top, span } = slopeAt(hillX, hill, lastFrame.dock);
      const depth = hill - 2 + (span ? Math.min(hill === 2 ? 1 : 0.999, Math.max(0, (top - point.y) / span)) : 0);
      // Near a side, the flower stops where all of it still shows.
      const { lo, hi } = flowerRange(depth, point.aspect, previewBounds);
      return { x: hi > lo ? Math.min(1, Math.max(0, (hillX - lo) / (hi - lo))) : 0.5, depth };
    }
    return null;
  }
  garden.setLocator(spotAt);

  function layout(frame: SkyFrame, now: number) {
    lastFrame = frame;
    const { flowers, placing, born } = garden.get();
    const aspect = canvas.clientWidth / canvas.clientHeight || 1;
    const items: { flower: GardenFlower | null; x: number; depth: number; cell: number; alpha: number; grow: number; seed: number; box: Box }[] = [];
    for (const flower of flowers) {
      const cell = cells.get(flower.id);
      if (cell === undefined) continue;
      const age = born[flower.id] === undefined ? 1 : Math.min(1, (now - born[flower.id]) / 900);
      // Newly planted flowers spring up out of the ground.
      const grow = age >= 1 ? 1 : 1 + 2.7 * (age - 1) ** 3 + 1.7 * (age - 1) ** 2;
      items.push({ flower, x: flower.x, depth: flower.depth, cell, alpha: 1, grow, seed: seedOf(flower.id), box: bounds.get(flower.id)! });
    }
    if (placing) {
      // The flower being placed follows the pointer, snapped onto the hill.
      if (placing.pointer) placing.spot = spotAt(placing.pointer.x, placing.pointer.y) ?? placing.spot;
      // It steps aside from flowers already growing there, just as it will when planted.
      const aim = placing.spot ?? { x: 0.5, depth: 0.35 };
      if (!stepAside || stepAside.aim.x !== aim.x || stepAside.aim.depth !== aim.depth || stepAside.flowers !== flowers) stepAside = { aim, flowers, spot: freeSpot(aim, flowers) };
      const spot = stepAside.spot;
      items.push({ flower: null, x: spot.x, depth: spot.depth, cell: PREVIEW_CELL, alpha: 0.78 + 0.12 * Math.sin(now / 260), grow: 1, seed: 0.3, box: previewBounds });
    }
    items.sort((a, b) => a.depth - b.depth);
    if (data.length < items.length * FLOAT_PER_FLOWER) data = new Float32Array(items.length * FLOAT_PER_FLOWER * 2);
    placed = [];
    let offset = 0;
    for (const item of items) {
      const root = flowerRoot(item.x, item.depth, aspect, frame.dock, frame.look.x, item.box);
      const rootX = root.x;
      const size = FLOWER_SIZE * flowerScale(item.depth) * Math.max(item.grow, 0.001);
      const sway = Math.sin(frame.elapsed * 1.3 + item.seed * 6.283) * 0.07;
      const cos = Math.cos(sway), sin = Math.sin(sway);
      const corner = (cx: number, cy: number) => {
        const lx = cx * size, ly = cy * size;
        data[offset++] = rootX + lx * cos - ly * sin;
        data[offset++] = root.y + lx * sin + ly * cos;
        data[offset++] = cx + 0.5;
        data[offset++] = 1 - ROOT_LIFT - cy;
        data[offset++] = item.cell;
        data[offset++] = item.alpha;
        data[offset++] = root.hill;
      };
      const top = 1 - ROOT_LIFT, bottom = -ROOT_LIFT;
      corner(-0.5, bottom); corner(0.5, bottom); corner(0.5, top);
      corner(-0.5, bottom); corner(0.5, top); corner(-0.5, top);
      placed.push({ flower: item.flower, hill: root.hill, rootX, rootY: root.y, size, sway, bounds: item.flower ? bounds.get(item.flower.id)! : previewBounds });
    }
    return items.length;
  }

  function draw(frame: SkyFrame, now: number) {
    sync();
    const count = layout(frame, now);
    if (!count || !atlas) return;
    gl.useProgram(program);
    gl.uniform2f(uniforms.res, canvas.width, canvas.height);
    gl.uniform1f(uniforms.time, frame.elapsed);
    gl.uniform1f(uniforms.boil, frame.boil);
    gl.uniform3f(uniforms.focus, frame.focus[0], frame.focus[1], frame.focus[2]);
    gl.uniform1f(uniforms.dock, frame.dock);
    gl.uniform2f(uniforms.look, frame.look.x, frame.look.y);
    gl.uniform1f(uniforms.wake, frame.wake);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * FLOAT_PER_FLOWER), gl.DYNAMIC_DRAW);
    const stride = FLOAT_PER_VERTEX * 4;
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, count * 6);
    gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
  }

  /** The front-most planted flower under a point in the window, with where its card goes. */
  function flowerAt(clientX: number, clientY: number) {
    const point = skyPoint(clientX, clientY);
    for (let i = placed.length - 1; i >= 0; i--) {
      const { flower, hill, rootX, rootY, size, sway, bounds: box } = placed[i];
      if (!flower || (lastFrame && behindHill(point, hill, lastFrame))) continue;
      const dx = point.x - rootX, dy = point.y - rootY;
      const lx = (dx * Math.cos(sway) + dy * Math.sin(sway)) / size;
      const ly = (-dx * Math.sin(sway) + dy * Math.cos(sway)) / size;
      const u = lx + 0.5, v = 1 - ROOT_LIFT - ly;
      if (u < box.left || u > box.right || v < box.top || v > box.bottom) continue;
      // The card sits just above the top of the drawing.
      const tipX = rootX + ((box.left + box.right) / 2 - 0.5) * size;
      const tipY = rootY + (1 - ROOT_LIFT - box.top) * size;
      return {
        flower,
        left: point.rect.left + (tipX / point.aspect + 0.5) * point.rect.width,
        top: point.rect.top + (0.5 - tipY) * point.rect.height,
      };
    }
    return null;
  }

  return {
    draw,
    flowerAt,
    dispose() {
      garden.setLocator(null);
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
      if (atlas) atlas.canvas.width = atlas.canvas.height = 0;
    },
  };
}

function startSky(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, onReady: () => void) {
  const program = link(gl, vertexSource, fragmentSource, ["position"]);
  const buffer = gl.createBuffer();
  if (!program || !buffer) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    onReady();
    return undefined;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  const gardenLayer = createGarden(gl, canvas);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("uRes");
  const time = uniform("uTime");
  const boil = uniform("uBoil");
  const focus = uniform("uFocus");
  const dockUniform = uniform("uDock");
  const lookUniform = uniform("uLook");
  const wakeUniform = uniform("uWake");

  const finePointer = window.matchMedia("(pointer: fine)").matches;
  let frame = 0;
  let previous = 0;
  let lastDraw = 0;
  let elapsed = 18;
  let dock = 0;
  let ready = false;
  let focusElement: Element | null = null;
  // Night (0) until the sleeping sun wakes, then day (1); -1 until the first frame.
  let wake = -1;
  let wakeStart = 0;
  const look = { x: 0, y: 0, targetX: 0, targetY: 0 };

  function readFocus() {
    if (!focusElement?.isConnected) focusElement = document.querySelector("[data-sky-focus]");
    if (!focusElement) return { x: canvas.width / 2, y: canvas.height * 1.15, radius: 0, docked: true, asleep: false };
    const rect = focusElement.getBoundingClientRect();
    // The sky can start above the top of the screen (it's pinned to the bottom), so measure from it.
    const sky = canvas.getBoundingClientRect();
    const scaleX = canvas.width / sky.width;
    const scaleY = canvas.height / sky.height;
    return {
      x: (rect.left - sky.left + rect.width / 2) * scaleX,
      y: canvas.height - (rect.top - sky.top + rect.height / 2) * scaleY,
      radius: (rect.width / 2) * scaleX,
      docked: focusElement.hasAttribute("data-docked"),
      asleep: focusElement.hasAttribute("data-asleep"),
    };
  }

  function draw(delta: number) {
    const target = readFocus();
    const ease = 1 - Math.exp(-delta * 3.2);
    dock += ((target.docked ? 1 : 0) - dock) * ease;
    // Sunrise runs on the wall clock, like the CSS transitions that warm the sun itself.
    if (target.asleep) {
      wake = 0;
      wakeStart = 0;
    } else if (wake < 0) wake = 1;
    else if (wake < 1) {
      wakeStart ||= performance.now();
      wake = Math.min(1, (performance.now() - wakeStart) / 1500);
    }
    look.x += (look.targetX - look.x) * (1 - Math.exp(-delta * 2.5));
    look.y += (look.targetY - look.y) * (1 - Math.exp(-delta * 2.5));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(time, elapsed);
    gl.uniform1f(boil, Math.floor(elapsed * 7));
    gl.uniform3f(focus, target.x, target.y, target.radius);
    gl.uniform1f(dockUniform, dock);
    gl.uniform2f(lookUniform, look.x, look.y);
    gl.uniform1f(wakeUniform, Math.max(wake, 0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gardenLayer?.draw({ elapsed, boil: Math.floor(elapsed * 7), focus: [target.x, target.y, target.radius], dock, look, wake: Math.max(wake, 0) }, performance.now());
    if (!ready) {
      ready = true;
      canvas.dataset.skyReady = "";
      onReady();
    }
  }

  function tick(now: number) {
    if (document.hidden) return;
    const delta = previous ? Math.min(now - previous, 100) / 1000 : 0;
    previous = now;
    // While a dialog covers the page the sky holds still, leaving the phone's power to the dialog.
    const covered = document.querySelector("dialog[open]") !== null;
    if (!covered) elapsed += delta;
    // Thirty frames a second (twenty-four on phones) keeps the hand-drawn feel and spares batteries.
    if (!covered && now - lastDraw >= 1000 / (finePointer ? 31 : 25)) {
      draw(lastDraw ? Math.min(now - lastDraw, 100) / 1000 : 0);
      lastDraw = now;
    }
    frame = requestAnimationFrame(tick);
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    previous = 0;
    lastDraw = 0;
    if (!document.hidden) frame = requestAnimationFrame(tick);
  }

  function resize() {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    const budget = finePointer ? 2_000_000 : 1_000_000;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(budget / (clientWidth * clientHeight)));
    canvas.width = Math.max(1, Math.round(clientWidth * scale));
    canvas.height = Math.max(1, Math.round(clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.uniform2f(resolution, canvas.width, canvas.height);
    draw(0);
  }

  /** A planted flower under the pointer, unless the page itself is under it. */
  function hovered(event: PointerEvent) {
    if (!gardenLayer || garden.get().placing) return null;
    if (event.target instanceof Element && event.target.closest(GARDEN_PAGE_TARGET)) return null;
    return gardenLayer.flowerAt(event.clientX, event.clientY);
  }

  function point(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    look.targetX = (event.clientX / window.innerWidth) * 2 - 1;
    look.targetY = 1 - (event.clientY / window.innerHeight) * 2;
    const hit = hovered(event);
    garden.setHover(hit && { ...hit, tapped: false });
  }

  // On touch screens a tap on a flower shows its card instead.
  let tapStart: { x: number; y: number } | null = null;
  function pressed(event: PointerEvent) { tapStart = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY }; }
  function released(event: PointerEvent) {
    if (!tapStart || Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > 12) return;
    tapStart = null;
    const hit = hovered(event);
    if (hit) garden.setHover({ ...hit, tapped: true });
    else if (garden.get().hover?.tapped) garden.setHover(null);
  }
  function left() { if (!garden.get().hover?.tapped) garden.setHover(null); }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", syncMotion);
  window.addEventListener("pointermove", point, { passive: true });
  window.addEventListener("pointerdown", pressed, { passive: true });
  window.addEventListener("pointerup", released, { passive: true });
  document.documentElement.addEventListener("pointerleave", left);
  resize();
  syncMotion();

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", syncMotion);
    window.removeEventListener("pointermove", point);
    window.removeEventListener("pointerdown", pressed);
    window.removeEventListener("pointerup", released);
    document.documentElement.removeEventListener("pointerleave", left);
    cancelAnimationFrame(frame);
    delete canvas.dataset.skyReady;
    gardenLayer?.dispose();
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
  };
}

export function DreamSky({ onReady }: { onReady?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readyRef = useRef(onReady);
  useEffect(() => { readyRef.current = onReady; }, [onReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ready = () => readyRef.current?.();
    const gl = canvas?.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power", preserveDrawingBuffer: false });
    if (!canvas || !gl) {
      ready();
      return;
    }
    let stop = startSky(canvas, gl, ready);
    const lose = (event: Event) => {
      event.preventDefault();
      stop?.();
      stop = undefined;
    };
    const restore = () => { stop = startSky(canvas, gl, ready); };
    canvas.addEventListener("webglcontextlost", lose);
    canvas.addEventListener("webglcontextrestored", restore);
    return () => {
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("webglcontextrestored", restore);
      stop?.();
    };
  }, []);

  return <canvas ref={canvasRef} className="dream-sky-canvas" />;
}

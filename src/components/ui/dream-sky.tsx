"use client";

import { useEffect, useRef } from "react";

/*
  DreamSky — a hand-drawn cartoon sky painted in one fragment shader.
  Brushy pink gradient, sun rays fanning out from the eye logo, cel-shaded
  clouds and rolling hills with wobbly ink outlines that "boil" a few times a
  second like traditional animation, plus swaying heart flowers on the hill.
*/

const vertexSource = "attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }";

const fragmentSource = /* glsl */ `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uBoil;
uniform vec3 uFocus;
uniform float uDock;
uniform vec2 uLook;
uniform vec4 uClear[2];
uniform float uClearMix;
uniform float uWake;

const vec3 INK = vec3(0.235, 0.035, 0.105);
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

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// Lines shift slightly with every redrawn "frame" of the boil.
float wobble(vec2 p) {
  return (noise(p * 7.0 + bo) - 0.5) * 0.007 + (noise(p * 23.0 - bo) - 0.5) * 0.0022;
}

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

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return length(p - vec2(0.25, 0.75)) - 0.35355;
  vec2 a = p - vec2(0.0, 1.0);
  vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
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

// Distance from one text area on the page (huge when there is none).
float rectDistance(vec2 p, vec4 r) {
  if (r.z <= r.x) return 10.0;
  vec2 lo = (r.xy - 0.5 * uRes) * px;
  vec2 hi = (r.zw - 0.5 * uRes) * px;
  vec2 d = abs(p - (lo + hi) * 0.5) - (hi - lo) * 0.5;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float textDistance(vec2 p) {
  return min(rectDistance(p, uClear[0]), rectDistance(p, uClear[1]));
}

// 0 inside the text area (plus a soft margin), 1 well clear of it.
float clearOfText(vec2 p) {
  return mix(1.0, smoothstep(0.0, 0.08, textDistance(p)), uClearMix);
}

// Hills stay low so the text above them sits on open sky.
float hillHeight(float x, float k) {
  float base = mix(-0.24, -0.35, k * 0.5) - uDock * mix(0.10, 0.16, k * 0.5);
  return base
    + 0.040 * sin(x * (2.3 + k * 0.9) + k * 2.1)
    + 0.022 * sin(x * (5.1 - k * 1.3) + 1.3 + k)
    + 0.007 * sin(x * 13.0 + k * 4.0);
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

  float gw = 0.03;
  float gc = floor(hp.x / gw);
  for (int o = -1; o <= 1; o++) {
    float c = gc + float(o);
    if (hash(vec2(c, 21.0 + fk)) < 0.3) continue;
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
  // The sky deepens to raspberry behind the about text so white type reads.
  col = mix(col, vec3(0.87, 0.24, 0.42), 0.6 * uClearMix * (1.0 - smoothstep(-0.02, 0.32, textDistance(p))));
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
    // Clouds never sit behind text: they fade around the about text and on catalog pages.
    float cloudFade = (1.0 - 0.85 * uDock) * clearOfText(p);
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
      // Hill outlines fade to a whisper where they pass behind text.
      col = mix(col, INK, ink(d, p, 0.0026) * mix(0.15, 1.0, clearOfText(p)));
    }
    // Grass and bushes stay out from behind text.
    if (d > -0.02 && d < 0.07) col = mix(col, hillDetails(col, p, vec2(x, p.y), fk, base, d), clearOfText(p));
  }

  // Hearts and daisies swaying on the front hill, kept clear of text.
  vec3 beforeFlowers = col;
  float hx = p.x + uLook.x * 0.03;
  vec2 hp = vec2(hx, p.y);
  float cellWidth = 0.075;
  float column = floor(hx / cellWidth);
  for (int o = -1; o <= 1; o++) {
    float c = column + float(o);
    float pick = hash(vec2(c, 4.4));
    if (pick < 0.35) continue;
    float fx = (c + 0.2 + 0.6 * hash(vec2(c, 1.1))) * cellWidth;
    vec2 root = vec2(fx, hillHeight(fx, 2.0) - 0.014 - 0.07 * hash(vec2(c, 7.7)));
    float sway = sin(uTime * 1.6 + c * 1.3) * 0.2;
    float stemLength = 0.028 + 0.014 * hash(vec2(c, 3.9));
    vec2 head = root + vec2(sin(sway), cos(sway)) * stemLength;
    col = mix(col, INK, 1.0 - smoothstep(0.0012 - px, 0.0012 + px, sdSegment(hp, root, head)));
    float size = 0.010 + 0.004 * hash(vec2(c, 8.1));
    vec2 local = hp - head;
    float flower;
    vec3 petal;
    if (pick > 0.68) {
      float tilt = sway * 0.6;
      local = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * local;
      flower = sdHeart(local / size + vec2(0.0, 0.5)) * size;
      petal = pick > 0.84 ? vec3(1.0, 0.95, 0.92) : vec3(1.0, 0.56, 0.72);
    } else {
      float a = atan(local.y, local.x) + uTime * 0.3;
      flower = length(local) - size * (0.78 + 0.24 * cos(5.0 * a));
      petal = vec3(1.0, 0.96, 0.93);
    }
    flower += wobble(p) * 0.4;
    col = mix(col, petal, 1.0 - smoothstep(-px, px, flower));
    if (pick <= 0.68) col = mix(col, vec3(1.0, 0.72, 0.42), 1.0 - smoothstep(size * 0.34 - px, size * 0.34 + px, length(local)));
    col = mix(col, INK, ink(flower, p, 0.0016));
  }
  col = mix(beforeFlowers, col, clearOfText(p));

  // A deeper rose behind catalog pages keeps white text readable.
  col = mix(col, col * vec3(0.72, 0.5, 0.6), uDock);

  // Night while the sun sleeps. When it wakes, daylight spreads out from it in a
  // widening ring with a warm dawn glow on its leading edge.
  if (uWake < 1.0) {
    float w = uWake * uWake * (3.0 - 2.0 * uWake);
    float reach = mix(-0.3, 2.4, w);
    float fromSun = length(p - focus) + (noise(p * 4.0 + bo * 0.05) - 0.5) * 0.06;
    float day = 1.0 - smoothstep(reach - 0.3, reach, fromSun);
    // Night is a moonlit navy: brightness maps from deep midnight to pale moonlight blue.
    float lum = dot(col, vec3(0.3, 0.59, 0.11));
    vec3 night = mix(vec3(0.016, 0.03, 0.085), vec3(0.34, 0.42, 0.64), pow(lum, 2.4));
    // Stars above the hills.
    vec2 starCell = floor(p * 26.0);
    vec2 starPos = (starCell + 0.2 + 0.6 * vec2(hash(starCell + 5.1), hash(starCell + 9.3))) / 26.0;
    float starOn = step(0.8, hash(starCell + 1.7)) * step(hillHeight(p.x, 0.0) + 0.03, p.y);
    float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + 2.0 * hash(starCell + 3.3)) + hash(starCell) * 6.28);
    night += vec3(1.0, 0.93, 0.96) * starOn * twinkle * (1.0 - smoothstep(0.0, 0.0035, length(p - starPos)));
    // Moonlit halo around the sleeping sun.
    night += vec3(0.2, 0.26, 0.4) * exp(-pow(length(p - focus) / max(focusRadius * 3.2, 0.05), 2.0));
    col = mix(night, col, day);
    float dawn = smoothstep(reach - 0.55, reach - 0.18, fromSun) * (1.0 - smoothstep(reach - 0.18, reach + 0.04, fromSun));
    col += vec3(1.0, 0.66, 0.48) * dawn * 0.45 * (1.0 - w * w);
  }

  // Paper tooth and a soft vignette.
  col += (hash(floor(gl_FragCoord.xy) + 0.37) - 0.5) * 0.028 + (noise(p * vec2(420.0, 60.0)) - 0.5) * 0.018;
  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - 0.28 * dot(uv, uv);
  gl_FragColor = vec4(col, 1.0);
}
`;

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

function startSky(canvas: HTMLCanvasElement, gl: WebGLRenderingContext, onReady: () => void) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (vertex && fragment && program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!program || !buffer || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    onReady();
    return undefined;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("uRes");
  const time = uniform("uTime");
  const boil = uniform("uBoil");
  const focus = uniform("uFocus");
  const dockUniform = uniform("uDock");
  const lookUniform = uniform("uLook");
  const clearUniform = uniform("uClear");
  const clearMixUniform = uniform("uClearMix");
  const wakeUniform = uniform("uWake");

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  let frame = 0;
  let previous = 0;
  let lastDraw = 0;
  let elapsed = 18;
  let dock = 0;
  let ready = false;
  let lastKey = "";
  let focusElement: Element | null = null;
  let clearElements: Element[] = [];
  let clearMix = 0;
  // Night (0) until the sleeping sun wakes, then day (1); -1 until the first frame.
  let wake = -1;
  let wakeStart = 0;
  const look = { x: 0, y: 0, targetX: 0, targetY: 0 };

  function readFocus() {
    if (!focusElement?.isConnected) focusElement = document.querySelector("[data-sky-focus]");
    if (!focusElement) return { x: canvas.width / 2, y: canvas.height * 1.15, radius: 0, docked: true, asleep: false };
    const rect = focusElement.getBoundingClientRect();
    const scaleX = canvas.width / canvas.clientWidth;
    const scaleY = canvas.height / canvas.clientHeight;
    return {
      x: (rect.left + rect.width / 2) * scaleX,
      y: canvas.height - (rect.top + rect.height / 2) * scaleY,
      radius: (rect.width / 2) * scaleX,
      docked: focusElement.hasAttribute("data-docked"),
      asleep: focusElement.hasAttribute("data-asleep"),
    };
  }

  // Up to two visible text areas the art keeps clear of, in canvas pixels.
  function readClear() {
    if (clearElements.some(element => !element.isConnected) || !clearElements.length) {
      clearElements = Array.from(document.querySelectorAll("[data-sky-clear]"));
    }
    const scaleX = canvas.width / canvas.clientWidth;
    const scaleY = canvas.height / canvas.clientHeight;
    const rects: number[] = [];
    for (const element of clearElements) {
      if (rects.length === 8) break;
      if (getComputedStyle(element).visibility === "hidden") continue;
      const rect = element.getBoundingClientRect();
      if (!rect.width) continue;
      rects.push(rect.left * scaleX, canvas.height - rect.bottom * scaleY, rect.right * scaleX, canvas.height - rect.top * scaleY);
    }
    const visible = rects.length > 0;
    while (rects.length < 8) rects.push(0);
    return { rects, visible };
  }

  function draw(delta: number) {
    const still = motion.matches;
    const target = readFocus();
    const clear = readClear();
    const ease = still ? 1 : 1 - Math.exp(-delta * 3.2);
    dock += ((target.docked ? 1 : 0) - dock) * ease;
    clearMix += ((clear.visible ? 1 : 0) - clearMix) * ease;
    // Sunrise runs on the wall clock, like the CSS transitions that warm the sun itself.
    if (target.asleep) {
      wake = 0;
      wakeStart = 0;
    } else if (wake < 0 || still) wake = 1;
    else if (wake < 1) {
      wakeStart ||= performance.now();
      wake = Math.min(1, (performance.now() - wakeStart) / 1500);
    }
    look.x += (look.targetX - look.x) * (still ? 1 : 1 - Math.exp(-delta * 2.5));
    look.y += (look.targetY - look.y) * (still ? 1 : 1 - Math.exp(-delta * 2.5));
    if (still) {
      const key = `${canvas.width}:${canvas.height}:${target.x.toFixed(1)}:${target.y.toFixed(1)}:${dock.toFixed(3)}:${clear.rects.map(v => v.toFixed(0)).join(",")}:${clearMix.toFixed(3)}:${wake}`;
      if (key === lastKey && ready) return;
      lastKey = key;
    }
    gl.uniform1f(time, elapsed);
    gl.uniform1f(boil, still ? 0 : Math.floor(elapsed * 7));
    gl.uniform3f(focus, target.x, target.y, target.radius);
    gl.uniform1f(dockUniform, dock);
    gl.uniform2f(lookUniform, look.x, look.y);
    gl.uniform4fv(clearUniform, clear.rects);
    gl.uniform1f(clearMixUniform, clearMix);
    gl.uniform1f(wakeUniform, Math.max(wake, 0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
    if (!motion.matches) elapsed += delta;
    // Thirty frames a second keeps the hand-drawn feel and spares batteries.
    if (now - lastDraw >= 1000 / 31) {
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
    gl.uniform2f(resolution, canvas.width, canvas.height);
    lastKey = "";
    draw(0);
  }

  function point(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    look.targetX = (event.clientX / window.innerWidth) * 2 - 1;
    look.targetY = 1 - (event.clientY / window.innerHeight) * 2;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", syncMotion);
  window.addEventListener("pointermove", point, { passive: true });
  resize();
  syncMotion();

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", syncMotion);
    window.removeEventListener("pointermove", point);
    cancelAnimationFrame(frame);
    delete canvas.dataset.skyReady;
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

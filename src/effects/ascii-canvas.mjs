/**
 * Antigravity Atelier v5 — Fast 3D Volumetric WebGL2 ASCII Worlds
 *
 * Pure browser ESM, zero external dependencies, zero network access.
 * Uses uniform-guarded loop bounds (`loopZero()`) to prevent D3D11 FXC unrolling,
 * KHR_parallel_shader_compile + lazy prewarm(), and a locked 3D camera at 24 FPS.
 */

const makePalette = (id, sidebar, canvas, card, raised, accent, accent2, text, highlight, swatches) =>
  Object.freeze({ id, sidebar, canvas, card, raised, accent, accent2, text, highlight, swatches: Object.freeze(swatches) });

export const SCENE_PALETTES = Object.freeze({
  underwater: makePalette('underwater', '#061118', '#040D14', '#0C1C25', '#142B35', '#43D0C8', '#26A6A0', '#EBF5F7', '#FF7A9C',
    ['#040D14', '#43D0C8', '#2EB886', '#FF7A9C', '#F2B263']),
  beach: makePalette('beach', '#E6EEF0', '#9CCCE0', '#F1EFE8', '#F6F4EE', '#0B87A8', '#086F8C', '#102B3E', '#F3DC96',
    ['#4E9AD6', '#249EB2', '#F3DC96', '#2E8A57', '#DFCFA8']),
  milkyway: makePalette('milkyway', '#070810', '#05060C', '#121420', '#1C1F30', '#9D8CF2', '#7B68D8', '#F0F2FA', '#F5D6A8',
    ['#05060C', '#8C7AF0', '#C46BB8', '#F5D6A8', '#5A9CFF']),
  dragon: makePalette('dragon', '#E4EFEA', '#B8CEC8', '#EFF5F2', '#F5FAF8', '#0A7855', '#075E42', '#0A211C', '#C9983A',
    ['#DCEAE5', '#8DB3A8', '#255249', '#16A864', '#D4A548']),
  kyoto: makePalette('kyoto', '#120E0D', '#100C0B', '#1D1715', '#28201C', '#EAA24E', '#C87932', '#F8EFE4', '#FFE0A3',
    ['#100C0B', '#EAA24E', '#E84D82', '#32D8E0', '#28201C']),
  castle: makePalette('castle', '#0F1322', '#0D111E', '#161B2E', '#202740', '#E8B09A', '#C48472', '#F2EFFA', '#F4CC80',
    ['#0D111E', '#7E8CE0', '#E8B09A', '#F4CC80', '#5FA886']),
  off: makePalette('off', '#0E0E10', '#121215', '#1A1A1F', '#24242A', '#E2E4EC', '#BFC3D0', '#F2F2F5', '#E2E4EC',
    ['#121215', '#1A1A1F', '#24242A', '#A8A8B2', '#E2E4EC'])
});

export function getSceneColors(scene) {
  return SCENE_PALETTES[scene] || SCENE_PALETTES.milkyway;
}

const VALID_SCENES = new Set(['milkyway', 'underwater', 'beach', 'dragon', 'kyoto', 'castle', 'off']);
const RENDERABLE_SCENES = Object.freeze(['milkyway', 'underwater', 'beach', 'dragon', 'kyoto', 'castle']);
const MONO_STACK = '"JetBrains Mono", "Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace';
const MAX_DPR = 1.5;
const MAX_ATLAS_DPR = 2;
const RESIZE_DEBOUNCE_MS = 80;
const ACTIVE_FPS = 24;
const BLURRED_FPS = 3;
export const SCENE_CROSSFADE_MS = 320;

// 24-slot 7-bit ASCII strip: 0..11 density ramp | 12..15 contours | 16..23 material accents
const ATLAS_GLYPHS = ' .,:;-=+*#%@|/\\_~^\'oO()+';
const ATLAS_COUNT = ATLAS_GLYPHS.length;

const noop = () => {};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const NOOP_CONTROLLER = Object.freeze({
  setScene: noop, setOpacity: noop, setPalette: noop, setPaused: noop,
  setStaticHold: noop, setReducedMotion: noop, prewarm: noop, prewarmScene: noop, refresh: noop, destroy: noop,
  getDebugInfo: () => ({
    renderer: 'none', scene: 'off', paused: false, staticHold: false, reducedMotion: false,
    width: 0, height: 0, cols: 0, rows: 0, parallelCompile: false, targetFps: 0,
    crossfading: false, crossfadeDurationMs: SCENE_CROSSFADE_MS
  })
});

/* ==========================================================================
   Shared GLSL 300 es Preludes (FXC Anti-Unroll Optimized)
   ========================================================================== */

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const GLSL_HASH12 = `float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

const GLSL_COMMON = `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outMeta;
uniform vec2 uRes;
uniform float uTime;

const float PI = 3.14159265;
const float TAU = 6.28318530;

// Uniform-dependent zero stops Windows ANGLE/D3D11 FXC from unrolling heavy loops
int loopZero() { return min(int(uRes.x), 0); }

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float safeAtan(float y, float x) { return (abs(x) + abs(y) < 1e-5) ? 0.0 : atan(y, x); }
float inRange(float x, float a, float b) { return step(a, x) * step(x, b); }
float edgeBar(float u, float a, float b) { return 1.0 - smoothstep(a, b, min(u, 1.0 - u)); }
float expFog(float d, float s, float k) { return 1.0 - exp(-max(0.0, d - s) * k); }
float fresnelPow(vec3 n, vec3 rd, float p) { return pow(clamp(1.0 - max(dot(n, -rd), 0.0), 0.0, 1.0), p); }
vec3 tetDir(int i) { return 0.5773 * (2.0 * vec3((((i + 3) >> 1) & 1), ((i >> 1) & 1), (i & 1)) - 1.0); }

${GLSL_HASH12}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z
  );
}

float ridgeNoise(vec2 p) { return 1.0 - abs(vnoise2(p) * 2.0 - 1.0); }

float fbm2(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  int z = loopZero();
  for (int i = z; i < 3; i++) {
    v += a * vnoise2(p);
    p = m * p * 2.03 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r;
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-4);
}

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

vec2 screenUv(float xShift) {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  uv.x -= xShift;
  return uv;
}

mat3 buildCamera(vec3 ro, vec3 ta) {
  vec3 cw = normalize(ta - ro);
  vec3 cu = normalize(cross(vec3(0.0, 1.0, 0.0), cw));
  return mat3(cu, cross(cw, cu), cw);
}

vec3 camRay(vec3 ro, vec3 ta, vec2 uv, float fov, out mat3 cam) {
  cam = buildCamera(ro, ta);
  return normalize(cam * vec3(uv, fov));
}

vec3 vibrantTone(vec3 c, float satBoost) {
  c = max(c, 0.0);
  float peak = max(c.r, max(c.g, c.b));
  float mappedPeak = (peak * (1.18 + 0.16 * peak)) / (1.0 + peak * 1.24);
  vec3 outC = (peak > 1e-4) ? c * (mappedPeak / peak) : c;
  float lum = dot(outC, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(lum), outC, satBoost), 0.0, 1.0);
}

vec3 daylightTone(vec3 c, float knee, float satBoost, float maxOut) {
  float peak = max(c.r, max(c.g, c.b));
  float mapped = (peak * 0.86) / (0.86 + knee * peak);
  c = (peak > 1e-4) ? c * (mapped / peak) : c;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(lum), c, satBoost), 0.0, maxOut);
}

vec4 packMeta(vec3 viewN, float dist, float matTag) {
  float prox = clamp(1.0 / (1.0 + max(dist, 0.0) * 0.11), 0.0, 1.0);
  return vec4(viewN.x * 0.5 + 0.5, viewN.y * 0.5 + 0.5, prox, matTag);
}
`;

const glslTetNormal = (fnName, mapName, eps) => `vec3 ${fnName}(vec3 p) {
  int z = loopZero();
  vec3 n = vec3(0.0);
  for (int i = z; i < 4; i++) { vec3 e = tetDir(i); n += e * ${mapName}(p + e * ${eps}).x; }
  return normalize(n);
}`;

/* ==========================================================================
   SCENE 1: 3D PELAGIC CORAL SANCTUARY (underwater)
   ========================================================================== */

const FRAG_UNDERWATER = GLSL_COMMON + `
float causticPattern(vec2 p, float t) {
  float n1 = abs(vnoise2(p * 1.15 + vec2(t * 0.24, -t * 0.18)) * 2.0 - 1.0);
  float n2 = abs(vnoise2((rot2(0.85) * p) * 1.38 + vec2(-t * 0.21, t * 0.26)) * 2.0 - 1.0);
  return pow(clamp(1.0 - min(n1, n2), 0.0, 1.0), 4.2);
}

float seabedHeight(vec2 xz) {
  float valley = smoothstep(2.2, 6.2, abs(xz.x - 0.25 * sin(xz.y * 0.16)));
  return -1.58 + fbm2(xz * 0.18) * 0.62 * 0.42 + valley * 1.38;
}

// Hoisted per-frame scalar invariants (avoids D3D11/ANGLE FXC dynamic array spilling)
const mat2 ARCH_ROT = mat2(0.990216, 0.139543, -0.139543, 0.990216);
float gBedC1, gBedC2, gBedK0, gBedK1, gJellyPulse0, gJellyPulse1;
vec3 gMantaPos, gJellyPos0, gJellyPos1, gFishPos0, gFishPos1, gFishPos2;
mat2 gMantaRot;

vec3 computeFishPos(float ff, float t) {
  float ang = t * (0.28 + ff * 0.03) + ff * 2.05;
  float rad = 1.60 + 0.35 * sin(ff * 2.1);
  return vec3(cos(ang) * rad * 1.42, 0.92 + 0.34 * sin(ang * 1.2 + ff) + (ff - 1.0) * 0.18, 4.15 + sin(ang) * 1.65);
}

void initUnderwaterInvariants(float t) {
  gBedC1 = seabedHeight(vec2(3.15, 0.6)) + 0.26;
  gBedC2 = seabedHeight(vec2(-2.95, 1.0)) + 0.24;
  gBedK0 = seabedHeight(vec2(-3.65, 1.6));
  gBedK1 = seabedHeight(vec2(3.75, 1.5));
  gMantaPos = vec3(2.55 + sin(t * 0.15) * 0.58, 2.58 + cos(t * 0.19) * 0.16, 4.35);
  gMantaRot = rot2(0.32 + sin(t * 0.15) * 0.10);
  gJellyPulse0 = sin(t * 1.30);
  gJellyPulse1 = sin(t * 1.30 + 2.5);
  gJellyPos0 = vec3(-2.10 + sin(t * 0.18) * 0.24, 1.98 + gJellyPulse0 * 0.12, 2.25);
  gJellyPos1 = vec3(2.65 + cos(t * 0.17) * 0.24, 1.48 + gJellyPulse1 * 0.11, 3.70);
  gFishPos0 = computeFishPos(0.0, t);
  gFishPos1 = computeFishPos(1.0, t);
  gFishPos2 = computeFishPos(2.0, t);
}

// matId: 1=sand, 2=reef arch, 3=coral rose/amber, 4=coral violet, 5=kelp, 6=jellyfish, 7=fish, 8=manta
vec2 mapScene(vec3 p) {
  float t = uTime;
  int z0 = loopZero();
  vec2 res = vec2((p.y - seabedHeight(p.xz)) * 0.86, 1.0);

  vec3 ap = p - vec3(0.25, 0.25, 8.8);
  if (dot(ap, ap) < 30.0) {
    ap.xz *= ARCH_ROT;
    vec2 qArch = vec2(length(vec2(ap.x * 0.52, max(ap.y, -0.5) * 0.74)) - 3.05, ap.z * 0.80);
    float dArch = length(qArch) - (0.58 + 0.14 * vnoise3(p * 0.9));
    if (dArch < res.x + 0.35) {
      float merged = smin(res.x, dArch, 0.45);
      res = (dArch < res.x) ? vec2(merged, 2.0) : vec2(merged, res.y);
    }
  }

  vec3 c1 = p - vec3(3.15, gBedC1, 0.6);
  if (dot(c1, c1) < 3.6) {
    float dC1 = smin(length(c1 * vec3(0.88, 1.0, 0.88)) - 0.54, sdCapsule(c1, vec3(0.08, 0.12, 0.0), vec3(0.46, 1.02, -0.08), 0.12), 0.18);
    if (dC1 < res.x) res = vec2(dC1 * 0.86, 3.0);
  }
  vec3 c2 = p - vec3(-2.95, gBedC2, 1.0);
  if (dot(c2, c2) < 3.4) {
    float dC2 = smin(length(c2 * vec3(0.88, 1.0, 0.88)) - 0.52, sdCapsule(c2, vec3(-0.08, 0.12, 0.0), vec3(-0.42, 0.96, -0.08), 0.11), 0.16);
    if (dC2 < res.x) res = vec2(dC2 * 0.86, 4.0);
  }

  for (int k = z0; k < 2; k++) {
    float kf = float(k);
    vec2 kBase = (k == 0) ? vec2(-3.65, 1.6) : vec2(3.75, 1.5);
    vec2 kd = p.xz - kBase;
    if (dot(kd, kd) < 1.8) {
      vec3 kp = p - vec3(kBase.x, (k == 0) ? gBedK0 : gBedK1, kBase.y);
      kp.x -= sin(t * 0.82 + kf * 1.9 + kp.y * 0.72) * 0.22 * clamp(kp.y * 0.30, 0.0, 1.0);
      float leafW = 0.075 + 0.036 * sin(kp.y * 3.8 + kf);
      float dKelp = length(vec3(kp.x, max(0.0, max(-kp.y, kp.y - 3.9)), kp.z * 1.85)) - leafW;
      if (dKelp < res.x) res = vec2(dKelp * 0.78, 5.0);
    }
  }

  vec3 mp = p - gMantaPos;
  if (dot(mp, mp) < 3.6) {
    mp.xz *= gMantaRot;
    float wingSpan = abs(mp.x);
    vec3 mq = vec3(mp.x, mp.y - sin(t * 1.55 - wingSpan * 2.0) * 0.20 * smoothstep(0.14, 1.18, wingSpan), mp.z);
    float chord = max(0.06, 0.62 - wingSpan * 0.44);
    float thickness = mix(0.12, 0.025, clamp(wingSpan / 1.18, 0.0, 1.0));
    float dWing = length(vec3(max(0.0, wingSpan - 1.16), mq.y / thickness * 0.12, max(0.0, abs(mq.z + wingSpan * 0.22) - chord))) - 0.075;
    float dTail = sdCapsule(mp, vec3(0.0, 0.0, -0.45), vec3(sin(t * 1.4) * 0.12, -0.05, -1.45), 0.024);
    float dManta = smin(dWing, dTail, 0.06);
    if (dManta < res.x) res = vec2(dManta * 0.76, 8.0);
  }

  for (int j = z0; j < 2; j++) {
    float jf = float(j);
    float pulse = (j == 0) ? gJellyPulse0 : gJellyPulse1;
    vec3 jp = p - ((j == 0) ? gJellyPos0 : gJellyPos1);
    if (dot(jp, jp) < 2.4) {
      float dBell = max(length(jp * vec3(1.0, 1.32 - 0.14 * pulse, 1.0)) - (0.42 + 0.04 * pulse), -(jp.y + 0.03));
      float dTent = 9.0;
      if (jp.y < 0.04 && jp.y > -1.18 && dot(jp.xz, jp.xz) < 0.25) {
        vec3 tp = jp;
        tp.x += sin(t * 1.6 + tp.y * 3.8 + jf) * 0.07 * (-tp.y);
        float ring = abs(length(tp.xz) - (0.19 - 0.035 * (-tp.y)));
        dTent = max(length(vec2(ring, abs(sin(atan(tp.z, tp.x) * 3.0)) * 0.11)) - 0.028, max(tp.y - 0.02, -tp.y - 1.15));
      }
      float dJelly = min(dBell, dTent);
      if (dJelly < res.x) res = vec2(dJelly * 0.82, 6.0);
    }
  }

  for (int f = z0; f < 3; f++) {
    float ff = float(f);
    vec3 fp = p - ((f == 0) ? gFishPos0 : ((f == 1) ? gFishPos1 : gFishPos2));
    if (dot(fp, fp) < 0.58) {
      float ang = t * (0.28 + ff * 0.03) + ff * 2.05;
      float rad = 1.60 + 0.35 * sin(ff * 2.1);
      vec3 fDir = normalize(vec3(-sin(ang) * rad * 1.42, 0.16 * cos(ang * 1.2 + ff), cos(ang) * 1.65));
      vec3 fRight = normalize(cross(vec3(0.0, 1.0, 0.0), fDir));
      vec3 lp = vec3(dot(fp, fRight), dot(fp, cross(fDir, fRight)), dot(fp, fDir));
      lp.x += sin(t * 8.5 + ff * 2.0 - lp.z * 6.0) * 0.04 * clamp(-lp.z * 2.2, 0.0, 1.0);
      float dFish = smin(sdEllipsoid(lp, vec3(0.065, 0.12, 0.27)), sdEllipsoid(lp - vec3(0.0, 0.0, -0.25), vec3(0.022, 0.135, 0.10)), 0.042);
      if (dFish < res.x) res = vec2(dFish * 0.88, 7.0);
    }
  }
  return res;
}

${glslTetNormal('calcNormal', 'mapScene', '0.018')}

void main() {
  vec2 uv = screenUv(0.07);
  float t = uTime;
  int z0 = loopZero();
  initUnderwaterInvariants(t);

  vec3 ro = vec3(0.0, 1.58, -4.85);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(0.0, 1.50, 4.60), uv, 1.40, cam);

  float dist = 0.0, maxDist = 22.0, matId = 0.0;
  for (int i = z0; i < 36; i++) {
    vec2 h = mapScene(ro + rd * dist);
    if (h.x < 0.018) { matId = h.y; break; }
    dist += h.x;
    if (dist > maxDist) break;
  }

  vec3 deepCol = mix(vec3(0.006, 0.028, 0.062), vec3(0.016, 0.125, 0.215), smoothstep(-0.25, 0.58, rd.y));
  vec3 col = deepCol, viewN = vec3(0.0, 0.0, 1.0);
  float metaDist = maxDist, metaMat = 0.0;
  float asciiDens = 0.02 + 0.06 * smoothstep(0.05, 0.55, rd.y);
  vec3 sunDir = normalize(vec3(0.28, 0.90, 0.32));

  float hitDist = (matId > 0.5) ? dist : maxDist;
  if (rd.y > 0.06) {
    float surfT = (4.85 - ro.y) / rd.y;
    if (surfT > 0.0 && surfT < hitDist) {
      vec3 sp = ro + rd * surfT;
      float wv = vnoise2(sp.xz * 0.45 + vec2(t * 0.28, -t * 0.20));
      float caust = causticPattern(sp.xz * 0.48, t);
      vec3 surfCol = mix(vec3(0.025, 0.20, 0.34), vec3(0.18, 0.72, 0.84), smoothstep(0.08, 0.48, rd.y) * (0.42 + 0.52 * caust));
      surfCol += vec3(0.32, 0.82, 0.90) * pow(max(dot(rd, sunDir), 0.0), 8.0) * 0.50;
      float surfFog = exp(-surfT * 0.072);
      col = mix(deepCol, surfCol, surfFog);
      asciiDens = mix(0.04, 0.18 + 0.30 * caust + 0.08 * wv, surfFog);
      viewN = normalize(vec3((wv - 0.5) * 0.30, -0.9, 0.2));
      metaDist = hitDist = surfT;
      metaMat = 0.25;
    }
  }

  if (matId > 0.5 && dist <= hitDist + 0.02) {
    vec3 p = ro + rd * dist, n = calcNormal(p);
    viewN = n * cam;
    metaDist = dist;

    float diff = clamp(dot(n, sunDir), 0.0, 1.0);
    float skyDiff = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    float rim = fresnelPow(n, rd, 2.4);
    float caust = causticPattern(p.xz * 0.68 + p.y * 0.15, t);
    float caustMask = smoothstep(0.10, 0.76, n.y) * exp(-max(0.0, 2.8 - p.y) * 0.22);

    vec3 albedo = vec3(0.5), emit = vec3(0.0);
    float baseDens = 0.08, densScale = 0.72;
    if (matId < 1.5) {
      albedo = mix(vec3(0.08, 0.19, 0.26), vec3(0.18, 0.34, 0.36), vnoise2(p.xz * 1.4));
      metaMat = 0.50; baseDens = 0.06; densScale = 0.36;
    } else if (matId < 2.5) {
      albedo = mix(vec3(0.07, 0.26, 0.40), vec3(0.18, 0.54, 0.66), vnoise3(p));
      emit = vec3(0.06, 0.24, 0.34) * (0.28 + 0.55 * rim);
      metaMat = 0.50; baseDens = 0.18; densScale = 0.64;
    } else if (matId < 3.5) {
      albedo = mix(vec3(0.88, 0.30, 0.48), vec3(0.92, 0.56, 0.24), vnoise3(p * 1.6));
      emit = albedo * 0.24; metaMat = 0.75; baseDens = 0.22; densScale = 0.66;
    } else if (matId < 4.5) {
      albedo = mix(vec3(0.68, 0.36, 0.92), vec3(0.90, 0.70, 0.32), vnoise3(p * 1.7 + vec3(3.0)));
      emit = albedo * 0.24; metaMat = 0.75; baseDens = 0.22; densScale = 0.66;
    } else if (matId < 5.5) {
      albedo = mix(vec3(0.06, 0.42, 0.30), vec3(0.22, 0.78, 0.52), smoothstep(0.0, 3.4, p.y - seabedHeight(p.xz)));
      emit = albedo * 0.16; metaMat = 0.75; baseDens = 0.16; densScale = 0.56;
    } else if (matId < 6.5) {
      albedo = vec3(0.84, 0.52, 0.98);
      emit = mix(vec3(0.62, 0.34, 0.94), vec3(0.26, 0.88, 0.96), rim) * (0.76 + 0.72 * rim);
      metaMat = 0.78; baseDens = 0.30; densScale = 0.80;
    } else if (matId < 7.5) {
      albedo = vec3(0.96, 0.68, 0.26);
      emit = albedo * 0.44; metaMat = 0.75; baseDens = 0.32; densScale = 0.76;
    } else {
      albedo = mix(vec3(0.18, 0.44, 0.68), vec3(0.62, 0.92, 0.96), smoothstep(0.05, -0.45, n.y));
      emit = vec3(0.28, 0.88, 0.96) * (0.40 + 0.76 * rim);
      metaMat = 0.76; baseDens = 0.34; densScale = 0.78;
    }

    vec3 lit = albedo * (vec3(0.10, 0.26, 0.38) * skyDiff + vec3(0.84, 0.92, 0.98) * diff * 0.85)
             + vec3(0.22, 0.80, 0.90) * caust * caustMask * (matId < 2.5 ? 0.38 : 0.24)
             + vec3(0.22, 0.78, 0.88) * rim * 0.34 + emit;
    vec3 absorb = exp(-max(0.0, dist - 4.4) * vec3(0.12, 0.058, 0.038));
    vec3 fogCol = mix(vec3(0.008, 0.056, 0.115), vec3(0.024, 0.16, 0.25), smoothstep(-0.2, 0.5, rd.y));
    col = mix(fogCol, lit, absorb);
    float lum = dot(col, vec3(0.30, 0.56, 0.14));
    asciiDens = clamp(baseDens * absorb.g + pow(lum, 0.95) * densScale + caust * caustMask * 0.10 * absorb.g, 0.02, 0.84);
  }

  float volShaft = 0.0, stepLen = min(hitDist, 13.5) / 6.0;
  for (int i = z0; i < 6; i++) {
    float sd = (float(i) + 0.5) * stepLen;
    vec3 vp = ro + rd * sd;
    vec2 proj = vp.xz - sunDir.xz * (4.85 - vp.y) / sunDir.y;
    float shaftStripe = 0.5 + 0.5 * sin(proj.x * 1.10 + proj.y * 0.30 + t * 0.20);
    float beam = pow(smoothstep(0.38, 0.86, vnoise2(proj * 0.38 + vec2(t * 0.10, -t * 0.06)) * 0.55 + shaftStripe * 0.48), 2.5);
    volShaft += beam * smoothstep(-0.2, 4.4, vp.y) * exp(-sd * 0.095) * stepLen * 0.28;
  }
  col += vec3(0.20, 0.84, 0.94) * volShaft;
  asciiDens = clamp(asciiDens + volShaft * 0.40, 0.02, 0.86);

  for (int b = z0; b < 2; b++) {
    float bf = float(b), shellZ = 2.6 + bf * 2.8;
    if (shellZ < hitDist) {
      vec3 bp = ro + rd * shellZ;
      bp.y -= t * (0.34 + bf * 0.10);
      bp.x += sin(bp.y * 1.1 + bf * 2.0) * 0.16;
      vec3 rnd = hash33(floor(bp * 1.35) + bf * 19.0);
      if (rnd.x > 0.945) {
        float bub = smoothstep(0.13, 0.03, length(fract(bp * 1.35) - 0.5 - (rnd - 0.5) * 0.48));
        col += vec3(0.46, 0.90, 0.96) * bub * (0.64 - bf * 0.12);
        if (bub > 0.38) { asciiDens = max(asciiDens, 0.76); metaMat = 1.0; }
      }
    }
  }

  outColor = vec4(vibrantTone(col * 1.02, 1.16), asciiDens);
  outMeta = packMeta(viewN, metaDist, metaMat);
}
`;

/* ==========================================================================
   SCENE 2: 3D ZENITH-SUN TROPICAL COVE (beach)
   ========================================================================== */

const FRAG_BEACH = GLSL_COMMON + `
float oceanHeight(vec2 xz, float t) {
  return sin(xz.y * 0.78 - t * 1.20 + sin(xz.x * 0.30) * 0.75) * 0.14
       + sin(xz.y * 1.42 - xz.x * 0.40 - t * 1.65) * 0.07
       + (vnoise2(xz * 1.15 + vec2(t * 0.24, -t * 0.52)) - 0.5) * 0.055;
}

float shoreZ(float x, float t) {
  return 2.25 + 0.080 * (x - 0.4) * (x - 0.4) + sin(x * 0.44) * 0.34 + sin(t * 0.72 + x * 0.22) * 0.26;
}

float gPalmSwayL, gPalmSwayR;

// Returns vec2(distance, matId): 2.0 = trunk/coconuts, 5.0 = emerald fronds
vec2 sdPalm(vec3 p, vec3 base, float leanDir, float scale, float sway, float t) {
  vec3 lp = (p - base) / scale;
  vec3 boundD = lp - vec3(leanDir * 0.85, 1.85, 0.0);
  if (dot(boundD, boundD) > 18.0) return vec2(3.8 * scale, 2.0);
  float topH = 2.85, h = clamp(lp.y / topH, 0.0, 1.0);
  vec3 trunkCenter = vec3(leanDir * (0.86 * h * h) + sway * h * h, clamp(lp.y, 0.0, topH), -0.18 * h * h);
  vec2 res = vec2(length(lp - trunkCenter) - (mix(0.145, 0.078, h) + 0.008 * sin(lp.y * 14.0)), 2.0);

  vec3 cp = lp - vec3(leanDir * 0.86 + sway, topH, -0.18);
  if (dot(cp, cp) < 9.6) {
    float dCoco = min(length(cp - vec3(0.12, -0.14, 0.08)) - 0.11,
                  min(length(cp - vec3(-0.11, -0.15, 0.07)) - 0.105, length(cp - vec3(0.01, -0.17, -0.11)) - 0.105));
    if (dCoco < res.x) res = vec2(dCoco, 2.0);

    float sectorSize = TAU / 7.0, ang = atan(cp.z, cp.x) - leanDir * 0.35;
    float sectorId = floor(ang / sectorSize + 0.5), localAng = ang - sectorId * sectorSize;
    float rXZ = length(cp.xz);
    vec3 fp = vec3(rXZ * cos(localAng), cp.y, rXZ * sin(localAng));
    float fx = clamp(fp.x, 0.0, 1.82);
    float archY = 0.46 * sin(fx * 1.24) - 0.28 * fx * fx + sin(t * 1.25 + sectorId * 1.7) * 0.045 * fx;
    float taper = sin(clamp(fx / 1.82, 0.0, 1.0) * PI);
    vec3 q = fp - vec3(fx, archY, 0.0);
    float dFrond = (length(vec3(q.x, q.y * 1.85, max(abs(q.z) - 0.25 * taper, 0.0))) - (0.046 + 0.032 * taper)) * 0.72;
    if (dFrond < res.x) res = vec2(dFrond, 5.0);
  }
  return vec2(res.x * scale, res.y);
}

// landMat: 1=sand, 2=palm trunk/coconuts, 4=coastal boulder, 5=palm fronds
vec2 mapLand(vec3 p) {
  float t = uTime;
  float beachSlope = max(0.0, shoreZ(p.x, 0.0) - p.z) * 0.21;
  vec2 res = vec2((p.y - (-0.25 + beachSlope + vnoise2(p.xz * 0.65) * 0.095)) * 0.86, 1.0);
  vec2 palmL = sdPalm(p, vec3(-3.70, 0.10, 1.45), 1.0, 0.96, gPalmSwayL, t);
  if (palmL.x < res.x) res = palmL;
  vec2 palmR = sdPalm(p, vec3(4.65, -0.04, 1.65), -1.0, 1.00, gPalmSwayR, t);
  if (palmR.x < res.x) res = palmR;

  vec3 rk = p - vec3(4.35, 0.12, 2.05);
  if (dot(rk, rk) < 3.2) {
    float dRk = min(sdEllipsoid(rk, vec3(0.68, 0.34, 0.56)), sdEllipsoid(rk - vec3(-0.62, -0.12, 0.25), vec3(0.42, 0.22, 0.36)));
    if (dRk < res.x) res = vec2(dRk * 0.88, 4.0);
  }
  return res;
}

${glslTetNormal('calcLandNormal', 'mapLand', '0.022')}

vec3 evalSkyGradient(vec3 rd, vec3 sunDir) {
  float h = clamp(rd.y, 0.0, 1.0);
  vec3 sky = mix(vec3(0.73, 0.86, 0.89), vec3(0.44, 0.73, 0.88), smoothstep(0.0, 0.24, h));
  sky = mix(sky, vec3(0.22, 0.54, 0.82), smoothstep(0.22, 0.74, h));

  float mu = max(dot(rd, sunDir), 0.0);
  vec3 sRight = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir));
  float rayAng = atan(dot(rd, cross(sunDir, sRight)), dot(rd, sRight));
  float sunRays = (0.5 + 0.5 * sin(rayAng * 10.0)) * pow(mu, 8.0) * 0.14;
  sky += vec3(0.26, 0.22, 0.10) * pow(mu, 4.5) * 0.42 + vec3(0.88, 0.80, 0.48) * (pow(mu, 24.0) * 0.46 + sunRays);
  return mix(sky, vec3(0.96, 0.90, 0.66), smoothstep(0.9922, 0.9960, mu));
}

void main() {
  vec2 uv = screenUv(0.07);
  float t = uTime;
  int z0 = loopZero();
  gPalmSwayL = sin(t * 0.85 - 3.85) * 0.08;
  gPalmSwayR = sin(t * 0.85 + 5.05) * 0.08;

  vec3 ro = vec3(0.0, 1.80, -4.90);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(0.0, 2.02, 6.50), uv, 1.38, cam);
  vec3 sunDir = normalize(vec3(0.43, 0.27, 0.86)), zenithLight = normalize(vec3(0.24, 0.90, 0.36));

  float landT = 0.0, landMat = 0.0;
  for (int i = z0; i < 44; i++) {
    vec2 h = mapLand(ro + rd * landT);
    if (h.x < 0.014) { landMat = h.y; break; }
    landT += h.x;
    if (landT > 76.0) break;
  }

  float waterT = -1.0;
  if (rd.y < -0.002) {
    float wt = -ro.y / rd.y;
    if (wt > 0.0 && wt < 105.0) {
      for (int s = z0; s < 2; s++) {
        vec3 wp = ro + rd * wt;
        wt += (wp.y - oceanHeight(wp.xz, t)) / max(-rd.y, 0.08) * 0.7;
      }
      waterT = wt;
    }
  }

  vec3 col = evalSkyGradient(rd, sunDir);
  float cloudDens = 0.0;
  if (rd.y > 0.02) {
    vec2 cp = rd.xz * (11.2 / max(rd.y, 0.03)) * 0.048 + vec2(t * 0.018, -t * 0.005);
    float rawCloud = fbm2(cp) * 0.72 + vnoise2(cp * 2.1 + vec2(3.1, 1.7)) * 0.28;
    float sunClear = 1.0 - smoothstep(0.955, 0.992, max(dot(rd, sunDir), 0.0));
    float cMask = smoothstep(0.56, 0.80, rawCloud) * smoothstep(0.04, 0.18, rd.y) * smoothstep(0.78, 0.26, rd.y) * sunClear;
    float topLit = clamp(smoothstep(0.36, 0.70, vnoise2(cp - vec2(0.08, 0.12))) * 0.55 + 0.45, 0.0, 1.0);
    col = mix(col, mix(vec3(0.75, 0.83, 0.88), vec3(0.89, 0.91, 0.90), topLit), cMask * 0.84);
    cloudDens = cMask;
  }

  vec3 viewN = vec3(0.0, 0.0, 1.0);
  float metaDist = 90.0, metaMat = 0.0, sunMu = max(dot(rd, sunDir), 0.0);
  float asciiDens = clamp(0.06 + 0.18 * smoothstep(0.42, 0.0, max(rd.y, 0.0)) + cloudDens * 0.30 + pow(sunMu, 12.0) * 0.84, 0.04, 0.90);
  if (sunMu > 0.985) metaMat = 1.0;

  bool hitWater = (waterT > 0.0) && (landMat < 0.5 || waterT < landT);
  bool hitLand = (landMat > 0.5) && (!hitWater || landT <= waterT);

  if (hitWater) {
    vec3 wp = ro + rd * waterT;
    float eps = 0.09 + waterT * 0.004, h0 = oceanHeight(wp.xz, t);
    vec3 wn = normalize(vec3(h0 - oceanHeight(wp.xz + vec2(eps, 0.0), t), eps * 1.25, h0 - oceanHeight(wp.xz + vec2(0.0, eps), t)));
    viewN = wn * cam; metaDist = waterT; metaMat = 0.25;

    vec3 reflDir = reflect(rd, wn); reflDir.y = max(reflDir.y, 0.01);
    float shoreDist = max(0.0, wp.z - shoreZ(wp.x, t)), shallow = exp(-shoreDist * 0.13), crest = smoothstep(-0.08, 0.18, h0);
    vec3 waterBase = mix(mix(vec3(0.11, 0.42, 0.72), vec3(0.14, 0.60, 0.78), crest),
                         mix(vec3(0.14, 0.66, 0.74), vec3(0.26, 0.79, 0.78), crest), shallow);
    waterBase += vec3(0.18, 0.78, 0.78) * pow(clamp(ridgeNoise(wp.xz * 1.5 + vec2(t * 0.3, -t * 0.2)), 0.0, 1.0), 3.0) * shallow * 0.22;

    float fresnel = 0.08 + 0.56 * fresnelPow(wn, rd, 3.6);
    float nh = max(dot(wn, normalize(sunDir - rd)), 0.0);
    float specWide = pow(nh, 28.0) * 0.26, specSharp = pow(nh, 170.0) * 0.85;
    col = mix(waterBase, evalSkyGradient(reflDir, sunDir), clamp(fresnel * 0.40, 0.0, 0.50)) + vec3(0.92, 0.88, 0.70) * (specWide + specSharp);

    float foamLine1 = exp(-pow(shoreDist * 2.4, 2.0));
    float foamLine2 = exp(-pow((shoreDist - 1.55) * 2.0, 2.0)) * (0.46 + 0.54 * sin(t * 1.3 + wp.x * 0.65));
    float foam = clamp((foamLine1 * 1.12 + foamLine2 * 0.62) * smoothstep(0.28, 0.68, vnoise2(wp.xz * 2.4 + vec2(0.0, -t * 0.42))), 0.0, 1.0);
    col = mix(mix(col, vec3(0.88, 0.91, 0.90), foam * 0.86), vec3(0.71, 0.85, 0.89), expFog(waterT, 0.0, 0.011) * 0.54);
    asciiDens = clamp(0.14 + crest * 0.20 + specWide * 0.38 + specSharp * 0.36 + foam * 0.48, 0.10, 0.82);
    if (specSharp > 0.32) metaMat = 1.0;
  } else if (hitLand) {
    vec3 p = ro + rd * landT, n = calcLandNormal(p);
    viewN = n * cam; metaDist = landT;
    float diff = clamp(dot(n, zenithLight), 0.0, 1.0), rim = fresnelPow(n, rd, 2.2);

    if (landMat < 1.5) {
      float sz = shoreZ(p.x, t), wet = smoothstep(1.30, 0.0, sz - p.z);
      vec3 drySand = mix(vec3(0.80, 0.72, 0.55), vec3(0.88, 0.82, 0.67), vnoise2(p.xz * 2.6));
      vec3 lit = mix(drySand, vec3(0.66, 0.61, 0.48), wet * 0.46) * (0.80 + 0.24 * diff);
      if (wet > 0.06) {
        vec3 refl = reflect(rd, n);
        lit = mix(lit, evalSkyGradient(vec3(refl.x, max(refl.y, 0.02), refl.z), sunDir), wet * 0.30);
      }
      vec2 sf = p.xz - vec2(-2.25, 0.45);
      if (length(sf) < 0.20 + 0.085 * cos(atan(sf.y, sf.x) * 5.0)) lit = vec3(0.86, 0.42, 0.32);
      float foam = exp(-pow((sz - p.z) * 3.0, 2.0)) * smoothstep(0.32, 0.72, vnoise2(p.xz * 2.6));
      col = mix(lit, vec3(0.88, 0.91, 0.90), foam * 0.86);
      metaMat = (foam > 0.44) ? 0.25 : 0.50;
      asciiDens = clamp(0.11 + diff * 0.22 + foam * 0.46 + wet * 0.08, 0.09, 0.78);
    } else if (landMat < 2.5) {
      vec3 bark = mix(vec3(0.46, 0.33, 0.21), vec3(0.62, 0.47, 0.31), 0.5 + 0.5 * sin(p.y * 14.0));
      col = bark * (0.62 + 0.44 * diff) + vec3(0.84, 0.76, 0.56) * rim * 0.18;
      metaMat = 0.75; asciiDens = clamp(0.36 + diff * 0.22 + rim * 0.22, 0.28, 0.84);
    } else if (landMat < 4.5) {
      col = mix(vec3(0.64, 0.59, 0.50), vec3(0.78, 0.74, 0.64), vnoise2(p.xz * 3.0)) * (0.66 + 0.38 * diff);
      metaMat = 0.50; asciiDens = clamp(0.24 + diff * 0.26, 0.18, 0.80);
    } else {
      col = mix(vec3(0.11, 0.52, 0.26), vec3(0.42, 0.76, 0.30), diff) * (0.62 + 0.46 * diff) + vec3(0.82, 0.90, 0.62) * rim * 0.22;
      metaMat = 0.75; asciiDens = clamp(0.38 + diff * 0.22 + rim * 0.24, 0.30, 0.86);
    }
  }

  vec3 boatPos = vec3(6.8 + sin(t * 0.09) * 1.4, 0.04, 24.0);
  float bDist = length(boatPos - ro);
  if ((!hitLand || bDist < landT) && (!hitWater || bDist < waterT + 1.5)) {
    vec3 bLocal = (ro + rd * bDist) - boatPos;
    bool inSail = (bLocal.y > 0.28 && bLocal.y < 2.25 && bLocal.x > -0.06 && bLocal.x < (2.25 - bLocal.y) * 0.56)
               || (bLocal.y > 0.32 && bLocal.y < 1.75 && bLocal.x < -0.10 && bLocal.x > -(1.75 - bLocal.y) * 0.34);
    bool inHull = bLocal.y > -0.02 && bLocal.y < 0.28 && abs(bLocal.x) < (0.86 - max(0.0, 0.14 - bLocal.y) * 1.4);
    if (inSail || inHull) {
      col = inSail ? vec3(0.92, 0.93, 0.90) : vec3(0.16, 0.36, 0.56);
      asciiDens = inSail ? 0.86 : 0.78;
      metaDist = bDist;
      metaMat = inSail ? 1.0 : 0.75;
    }
  }

  outColor = vec4(daylightTone(col, 0.16, 1.08, 0.90), asciiDens);
  outMeta = packMeta(viewN, metaDist, metaMat);
}
`;

/* ==========================================================================
   SCENE 3: 3D ALPINE MILKY WAY & MIRROR TARN (milkyway)
   ========================================================================== */

const FRAG_MILKYWAY = GLSL_COMMON + `
float mountainHeight(vec2 xz) {
  float valleyDist = abs(xz.x - 0.55 * sin(xz.y * 0.10));
  float lakeBasin = smoothstep(2.4, 6.8, valleyDist) + smoothstep(24.0, 44.0, xz.y) * 0.48;
  float h = 0.0, amp = 2.30;
  vec2 p = xz * 0.086;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  int z0 = loopZero();
  for (int i = z0; i < 3; i++) {
    float n = ridgeNoise(p);
    h += n * n * amp;
    p = m * p * 2.04 + vec2(7.3, 13.1);
    amp *= 0.48;
  }
  float rawH = (h + smoothstep(14.0, 48.0, xz.y) * 1.85) * clamp(lakeBasin, 0.0, 1.22) - 1.22;

  float pineZone = smoothstep(3.2, 6.2, valleyDist) * smoothstep(22.0, 7.0, xz.y) * smoothstep(2.4, 0.4, rawH);
  if (pineZone > 0.01) {
    vec2 pineCell = floor(xz * 0.85), pineF = fract(xz * 0.85) - 0.5;
    float pRand = hash12(pineCell + vec2(3.7, 9.1));
    if (pRand > 0.36) {
      vec2 pOff = (vec2(hash12(pineCell * 1.7), hash12(pineCell * 2.3)) - 0.5) * 0.36;
      rawH += clamp(1.0 - length(pineF - pOff) * 3.1, 0.0, 1.0) * (0.58 + 0.42 * pRand) * pineZone * 0.95;
    }
  }

  vec2 dCamp = xz - vec2(-3.2, 5.6);
  float dCamp2 = dot(dCamp, dCamp);
  return (dCamp2 < 16.0) ? max(rawH, 1.12 * exp(-dCamp2 * 0.38) - 0.58) : rawH;
}

vec3 evalCosmicSkyFast(vec3 rd) {
  vec3 col = mix(vec3(0.014, 0.024, 0.068), vec3(0.004, 0.005, 0.015), smoothstep(0.0, 0.55, max(rd.y, 0.0)));
  vec3 gr = rd; gr.xy *= rot2(-0.42);
  float galLat = (gr.y - 0.14) - 0.055 * sin(gr.x * 3.8);
  float band = exp(-galLat * galLat * 26.0);
  float core = exp(-(galLat * galLat * 28.0 + (gr.x - 0.32) * (gr.x - 0.32) * 7.5));
  vec3 bandCol = mix(vec3(0.42, 0.34, 0.85), vec3(0.92, 0.76, 0.48), core * 0.85);
  return col + bandCol * band * (0.35 + 0.55 * vnoise2(gr.xy * 5.2)) * 0.62;
}

vec3 evalCosmicSky(vec3 rd, float t, out float starDens) {
  int z0 = loopZero();
  vec3 col = mix(vec3(0.014, 0.024, 0.068), vec3(0.004, 0.005, 0.015), smoothstep(0.0, 0.58, max(rd.y, 0.0)));
  float airglow = exp(-max(rd.y, 0.0) * 11.5);
  col += vec3(0.04, 0.13, 0.24) * airglow * 0.36;

  vec3 gr = rd; gr.xy *= rot2(-0.44);
  float galLat = (gr.y - 0.085) - 0.055 * sin(gr.x * 3.8);
  float bandEnv = exp(-galLat * galLat * 26.0), wideHalo = exp(-galLat * galLat * 6.5);
  float coreEnv = exp(-(galLat * galLat * 26.0 + (gr.x - 0.36) * (gr.x - 0.36) * 7.0));

  vec3 galAcc = vec3(0.0);
  float densAcc = 0.0, dustAcc = 0.0;
  for (int i = z0; i < 8; i++) {
    vec3 gp = gr * (1.65 + float(i) * 0.46) + vec3(0.0, 0.0, t * 0.016);
    float cloud = vnoise3(gp * vec3(1.6, 2.5, 1.6)) * 0.65 + vnoise3(gp * vec3(3.3, 4.8, 3.0) + vec3(4.1, 1.7, 8.3)) * 0.35;
    float riftLat = galLat - 0.032 * (cloud - 0.5);
    float rift = exp(-riftLat * riftLat * 165.0) * smoothstep(0.32, 0.68, cloud);
    float emission = (bandEnv * smoothstep(0.24, 0.78, cloud) + wideHalo * 0.24 * cloud) * (1.0 - 0.86 * rift);
    float nebShift = vnoise3(gp * 1.45 + vec3(7.2, 2.8, 5.1));
    vec3 stepCol = mix(vec3(0.46, 0.38, 0.94), vec3(0.96, 0.80, 0.48), coreEnv * 0.88)
                 + vec3(0.86, 0.28, 0.76) * wideHalo * smoothstep(0.50, 0.82, nebShift) * 0.78
                 + vec3(0.20, 0.68, 0.96) * wideHalo * smoothstep(0.50, 0.82, 1.0 - nebShift) * 0.68;
    galAcc += stepCol * (0.64 + 1.15 * coreEnv) * emission * 0.27;
    densAcc += emission * 0.18;
    dustAcc += rift * bandEnv * 0.12;
  }
  col = (col + galAcc * smoothstep(-0.04, 0.08, rd.y)) * (1.0 - clamp(dustAcc * 0.48, 0.0, 0.58));

  float aurMask = smoothstep(0.08, 0.20, rd.y) * smoothstep(0.46, 0.22, rd.y) * smoothstep(0.16, 0.42, rd.x);
  if (aurMask > 0.005) {
    float wave = sin(rd.x * 10.5 + t * 0.26 + vnoise2(vec2(rd.x * 3.0, t * 0.08)) * 2.2);
    float curtain = pow(0.5 + 0.5 * wave, 1.8) * smoothstep(0.20, 0.72, vnoise2(vec2(rd.x * 5.2 - t * 0.10, rd.y * 2.2)));
    col += mix(vec3(0.16, 0.94, 0.76), vec3(0.54, 0.46, 0.98), smoothstep(0.14, 0.38, rd.y)) * curtain * aurMask * 0.78;
    densAcc += curtain * aurMask * 0.50;
  }

  vec3 moonDir = normalize(vec3(-0.46, 0.30, 0.84));
  if (dot(rd, moonDir) > 0.94) {
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
    vec2 mLocal = vec2(dot(rd, mRight), dot(rd, cross(moonDir, mRight)));
    float mRad = length(mLocal), moonHalo = exp(-mRad * 26.0) * 0.36;
    float crescent = clamp(smoothstep(0.036, 0.031, mRad) - smoothstep(0.031, 0.025, length(mLocal - vec2(0.015, 0.008))) * 0.92, 0.0, 1.0);
    col += vec3(0.56, 0.68, 0.98) * moonHalo + vec3(0.98, 0.96, 0.90) * crescent * 1.35;
    densAcc += crescent * 0.92 + moonHalo * 0.28;
  }

  float starGlow = 0.0;
  vec2 skyAngles = vec2(atan(rd.x, max(rd.z, 0.001)), asin(clamp(rd.y, -1.0, 1.0)));
  for (int s = z0; s < 3; s++) {
    float sf = float(s);
    vec2 sp = skyAngles * (19.0 + sf * 14.0) + vec2(sf * 17.3, sf * 9.1);
    vec2 cell = floor(sp), f = fract(sp) - 0.5;
    float h1 = hash12(cell + sf * 37.0);
    float h2 = hash12(cell * 1.73 + vec2(11.3, 29.7) + sf * 19.0);
    float h3 = hash12(cell * 2.41 + vec2(5.1, 13.9) + sf * 23.0);
    if (h1 > (0.875 - sf * 0.025) - bandEnv * 0.07) {
      float d = length(f - (vec2(h2, h3) - 0.5) * 0.62);
      float bright = smoothstep(0.21 - sf * 0.035, 0.03, d) * (0.62 + 0.38 * sin(t * (1.2 + h2 * 2.8) + h3 * TAU));
      vec3 sCol = (h2 < 0.28) ? vec3(0.58, 0.84, 1.0) : ((h2 > 0.76) ? vec3(1.0, 0.84, 0.56) : vec3(0.95, 0.96, 1.0));
      col += sCol * bright * (1.35 - sf * 0.24);
      starGlow = max(starGlow, bright * (0.94 - sf * 0.14));
    }
  }

  float mCycle = fract(t * 0.10);
  if (mCycle < 0.14) {
    float u = mCycle / 0.14;
    vec3 head = normalize(vec3(0.62 - u * 0.74, 0.54 - u * 0.26, 1.0));
    vec3 tail = normalize(vec3(0.62 - max(0.0, u - 0.18) * 0.74, 0.54 - max(0.0, u - 0.18) * 0.26, 1.0));
    vec3 pa = rd - head, ba = tail - head;
    float hSeg = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
    float streak = exp(-length(pa - ba * hSeg) * 250.0) * (1.0 - hSeg) * sin(u * PI);
    col += vec3(0.90, 0.94, 1.0) * streak * 2.0;
    starGlow = max(starGlow, streak);
  }

  starDens = clamp(0.015 + densAcc * 0.88 + starGlow * 0.94 + airglow * 0.10, 0.015, 0.94);
  return col;
}

vec3 calcMountainNormal(vec3 p) {
  float e = 0.09 + length(p.xz) * 0.004;
  return normalize(vec3(
    mountainHeight(p.xz - vec2(e, 0.0)) - mountainHeight(p.xz + vec2(e, 0.0)),
    2.0 * e,
    mountainHeight(p.xz - vec2(0.0, e)) - mountainHeight(p.xz + vec2(0.0, e))
  ));
}

void main() {
  vec2 uv = screenUv(0.07);
  float t = uTime;
  int z0 = loopZero();

  vec3 ro = vec3(0.0, 2.05, -5.5);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(0.0, 3.06, 6.5), uv, 1.34, cam);

  float mT = 0.0;
  bool hitMtn = false;
  for (int i = z0; i < 38; i++) {
    vec3 p = ro + rd * mT;
    float h = p.y - mountainHeight(p.xz);
    if (h < 0.025 + mT * 0.003) { hitMtn = true; break; }
    mT += h * 0.60;
    if (mT > 58.0) break;
  }

  float lakeT = (rd.y < -0.003) ? (-ro.y / rd.y) : -1.0;
  bool hitLake = (lakeT > 0.0 && lakeT < 36.0) && (!hitMtn || lakeT < mT);
  const vec3 campPos = vec3(-3.2, 0.72, 5.6);
  float campFlicker = 0.86 + 0.14 * sin(t * 7.5) * sin(t * 4.3);

  vec3 col = vec3(0.0), viewN = vec3(0.0, 0.0, 1.0);
  float metaDist = 60.0, metaMat = 0.0, asciiDens = 0.03;

  if (hitLake) {
    vec3 lp = ro + rd * lakeT;
    vec3 wn = normalize(vec3(sin(lp.z * 3.4 + t * 1.1 + sin(lp.x * 1.5) * 0.6) * 0.016, 1.0, cos(lp.x * 4.8 - t * 1.4) * 0.012));
    viewN = wn * cam; metaDist = lakeT; metaMat = 0.25;

    vec3 reflRd = reflect(rd, wn); reflRd.y = max(reflRd.y, 0.01);
    float refMtn = mountainHeight(lp.xz + reflRd.xz * 12.0) / 14.0;
    vec3 reflCol = mix(vec3(0.018, 0.025, 0.065), evalCosmicSkyFast(reflRd) * 0.90, smoothstep(refMtn - 0.06, refMtn + 0.08, reflRd.y));
    vec2 toCamp = lp.xz - campPos.xz;
    float campRefl = exp(-abs(toCamp.x) * 1.6 - max(0.0, -toCamp.y) * 0.24) * step(lp.z, campPos.z + 1.2);
    reflCol += vec3(0.95, 0.54, 0.20) * campRefl * campFlicker * (0.45 + 0.40 * sin(lp.z * 8.0 + t * 4.2));

    float fresnel = 0.22 + 0.68 * fresnelPow(wn, rd, 3.0);
    col = mix(mix(vec3(0.012, 0.018, 0.048), reflCol, fresnel), vec3(0.045, 0.06, 0.14), expFog(lakeT, 0.0, 0.038) * 0.48);
    asciiDens = clamp(0.07 + dot(col, vec3(0.3, 0.55, 0.15)) * 1.15 + campRefl * 0.55, 0.06, 0.78);
  } else if (hitMtn) {
    vec3 p = ro + rd * mT, n = calcMountainNormal(p);
    viewN = n * cam; metaDist = mT; metaMat = 0.50;

    float diff = clamp(dot(n, normalize(vec3(0.45, 0.58, 0.62))), 0.0, 1.0);
    float rim = fresnelPow(n, rd, 2.3);
    float snow = smoothstep(1.05, 2.85, p.y) * smoothstep(0.42, 0.80, n.y);
    vec3 albedo = mix(mix(vec3(0.045, 0.055, 0.13), vec3(0.13, 0.16, 0.32), vnoise2(p.xz * 0.48)), vec3(0.52, 0.58, 0.86), snow * 0.72);
    vec3 lit = albedo * (vec3(0.18, 0.20, 0.40) + vec3(0.72, 0.76, 0.96) * diff * 1.05) + vec3(0.54, 0.46, 0.92) * rim * (0.34 + 0.44 * snow);

    vec3 toC = campPos - p;
    float cDist = length(toC), cAtten = campFlicker / (1.0 + cDist * cDist * 0.62);
    lit += vec3(0.95, 0.50, 0.18) * cAtten * (0.38 + 1.15 * max(dot(n, toC / max(cDist, 0.01)), 0.0));

    float distFog = expFog(mT, 0.0, 0.042);
    vec3 mistCol = mix(vec3(0.055, 0.075, 0.18), vec3(0.15, 0.12, 0.34), smoothstep(10.0, 42.0, mT));
    col = mix(lit, mistCol, clamp(distFog * 0.74 + exp(-max(p.y, 0.0) * 0.60) * distFog * 0.30, 0.0, 0.85));
    asciiDens = clamp(0.10 + diff * 0.38 + snow * 0.30 + rim * 0.24 + cAtten * 0.52, 0.08, 0.88);
  } else {
    float sDens = 0.0;
    col = evalCosmicSky(rd, t, sDens);
    asciiDens = sDens;
    metaMat = (sDens > 0.78) ? 1.0 : 0.0;
  }

  vec3 toFire = campPos - ro;
  float fDist = length(toFire);
  if (!hitMtn || fDist < mT + 0.4) {
    float dFire = length(rd - toFire / fDist) * fDist;
    float fireCore = exp(-dFire * dFire * 36.0) * campFlicker;
    col += vec3(1.18, 0.78, 0.32) * fireCore + vec3(0.92, 0.40, 0.14) * exp(-dFire * dFire * 4.2) * campFlicker * 0.46;
    if (fireCore > 0.22) { asciiDens = max(asciiDens, 0.92); metaMat = 1.0; }

    vec3 tentPos = campPos + vec3(-0.72, 0.06, 0.22);
    vec3 tLocal = (ro + rd * length(tentPos - ro)) - tentPos;
    if (tLocal.y > -0.02 && tLocal.y < 0.52 && abs(tLocal.x) < (0.52 - tLocal.y) * 0.78 && abs(tLocal.z) < 0.55) {
      col = mix(col, vec3(1.02, 0.68, 0.30) * (0.65 + 0.35 * (1.0 - tLocal.y / 0.52)), 0.88);
      asciiDens = max(asciiDens, 0.84);
      metaMat = 0.75;
    }
  }

  outColor = vec4(vibrantTone(col * 1.02, 1.18), asciiDens);
  outMeta = packMeta(viewN, metaDist, metaMat);
}
`;

/* ==========================================================================
   SCENE 4: 3D MISTY CHINESE MOUNTAIN SANCTUARY & MYTHIC DRAGON (dragon)
   ========================================================================== */

const FRAG_DRAGON = GLSL_COMMON + `
const vec2 SPIRE_C = vec2(-0.12, 6.30);
const float DRAGON_ARC = 9.45;

// Hoisted per-frame scalar globals (avoids D3D11 FXC register spilling)
float gHeadAng;
vec3 gHeadPos, gHeadFwd, gHeadRight, gHeadUp;
vec3 gLimbPos0, gLimbFwd0, gLimbRight0, gLimbUp0;
vec3 gLimbPos1, gLimbFwd1, gLimbRight1, gLimbUp1;

vec3 spineWithDerivLocal(float u, float t, out vec3 dS_du) {
  float a = gHeadAng - u * DRAGON_ARC, ca = cos(a), sa = sin(a);
  float w1 = a * 2.0 - 0.50, w2 = u * 18.5 - t * 1.85, w3 = a - 0.45, w4 = u * 21.5 - t * 2.05 + 0.60;
  float r = mix(3.58, 4.40, u) + 0.24 * cos(w1) + 0.30 * sin(w2);
  float dr = (4.40 - 3.58) + 0.24 * (2.0 * DRAGON_ARC) * sin(w1) + 0.30 * 18.5 * cos(w2);
  float ampY = 0.36 + 0.16 * u, neckLift = 0.16 * exp(-u * u * 28.0);
  float y = mix(8.18, 5.82, u) + 0.26 * sin(w3) + ampY * sin(w4) + neckLift;
  float dy = (5.82 - 8.18) - 0.26 * DRAGON_ARC * cos(w3) + 0.16 * sin(w4) + ampY * 21.5 * cos(w4) - 56.0 * u * neckLift;
  dS_du = vec3(dr * ca + r * sa * DRAGON_ARC, dy, dr * sa - r * ca * DRAGON_ARC);
  return vec3(ca * r, y, sa * r);
}

void setLimbFrame(float u, float t, out vec3 pos, out vec3 fwd, out vec3 right, out vec3 up) {
  vec3 dL;
  vec3 l = spineWithDerivLocal(u, t, dL);
  pos = vec3(l.x + SPIRE_C.x, l.y, l.z + SPIRE_C.y);
  fwd = normalize(-dL);
  right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  up = cross(fwd, right);
}

void initDragonInvariants(float t) {
  gHeadAng = -2.85 + t * 0.21;
  vec3 dH, hL = spineWithDerivLocal(0.0, t, dH);
  gHeadPos = vec3(hL.x + SPIRE_C.x, hL.y, hL.z + SPIRE_C.y);
  gHeadFwd = normalize(vec3(-dH.x, clamp(-dH.y * 0.26 + 0.35, -1.9, 2.8), -dH.z));
  gHeadRight = normalize(cross(vec3(0.0, 1.0, 0.0), gHeadFwd));
  gHeadUp = cross(gHeadFwd, gHeadRight);
  setLimbFrame(0.18, t, gLimbPos0, gLimbFwd0, gLimbRight0, gLimbUp0);
  setLimbFrame(0.54, t, gLimbPos1, gLimbFwd1, gLimbRight1, gLimbUp1);
}

float sdKarstSpire(vec3 p, vec2 c, float h, float rBase, float rTop, vec2 rotSeed) {
  float ty = clamp((p.y + 1.8) / (h + 1.8), 0.0, 1.0), oneMinus = max(1.0 - ty, 0.0);
  vec2 d = (p.xz - c) - rotSeed * ((ty * 0.16 + ty * ty * 0.14) * rBase);
  float r = length(d), rBound = rBase * 1.56;
  if (r > rBound + 1.8 && p.y < h + 1.4) return r - rBound;
  float axisCalm = smoothstep(0.03, 0.24, r);
  vec2 dir = d / max(r, 1e-4);
  float u0 = dir.x * rotSeed.x - dir.y * rotSeed.y, v0 = dir.x * rotSeed.y + dir.y * rotSeed.x;
  float tw = (ty - 0.42) * 0.68;
  vec2 uvR = normalize(vec2(u0 - v0 * tw, v0 + u0 * tw));
  float u = uvR.x, v = uvR.y, c2 = u * u - v * v, s2 = 2.0 * u * v;
  float c4 = c2 * c2 - s2 * s2, c3 = u * (4.0 * u * u - 3.0), s3 = v * (3.0 - 4.0 * v * v);
  float bench = (0.068 * sin(ty * 19.0 + u0 * 2.0) + 0.028 * sin(ty * 38.0 - v0 * 1.6)) * oneMinus * axisCalm;
  float rad = rBase * (pow(oneMinus, 1.24) * 1.12 + bench) + rTop * 0.02 * oneMinus;
  rad += (0.34 * (1.0 - abs(c3)) + 0.25 * c4 + 0.20 * (abs(c2) - 0.5) + 0.15 * s3 - 0.08) * pow(oneMinus, 0.88) * 0.85 * rBase * axisCalm;
  vec2 q2 = vec2(r - rad, p.y - h);
  return (length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0)) * 0.58;
}

vec2 sdChineseHouseTier(vec3 p, vec3 pos, vec3 sz, vec2 yawCS, float flags) {
  vec3 dp = p - pos;
  vec3 hp = vec3(dp.x * yawCS.x - dp.z * yawCS.y, dp.y, dp.x * yawCS.y + dp.z * yawCS.x);
  vec2 res = vec2(9.0, 1.0);
  bool isBase = (flags > 0.5 && flags < 1.5) || (flags > 2.5), isOpenTing = (flags > 2.5);
  if (isBase) {
    float downY = clamp(-hp.y, 0.0, 0.34);
    float dShelf = (sdBox(hp - vec3(0.0, -0.15, 0.10 + downY * 0.45), vec3(sz.x * (1.06 + downY * 1.15), 0.15, sz.z * (1.04 + downY * 0.65))) - 0.025) * 0.84;
    res = vec2(dShelf, 1.0);
  }
  if (isOpenTing) {
    vec3 colP = vec3(abs(hp.x) - sz.x * 0.84, hp.y - sz.y * 0.48, abs(hp.z) - sz.z * 0.82);
    float dCols = length(max(abs(colP) - vec3(0.022, sz.y * 0.48, 0.022), 0.0)) - 0.008;
    float dRail = max(abs(max(abs(hp.x) - sz.x * 0.86, abs(hp.z) - sz.z * 0.84)) - 0.016, abs(hp.y - 0.042) - 0.038);
    float dTimber = min(dCols, dRail) * 0.85;
    if (dTimber < res.x) res = vec2(dTimber, 9.0);
    float dLantern = length(hp - vec3(0.0, sz.y * 0.62, 0.0)) - 0.052;
    if (dLantern < res.x) res = vec2(dLantern, 4.0);
  } else {
    float dWall = sdBox(hp - vec3(0.0, sz.y * 0.50, 0.0), vec3(sz.x, sz.y * 0.50, sz.z));
    if (dWall < res.x) res = vec2(dWall, 7.0);
  }

  vec3 rp = hp - vec3(0.0, sz.y * 0.93, 0.0);
  float eW = sz.x * (isOpenTing ? 1.62 : 1.54), eD = sz.z * (isOpenTing ? 1.62 : 1.54);
  float ridgeHalf = isOpenTing ? 0.0 : max(eW - eD * 0.90, 0.0);
  float rx = max(abs(rp.x) - ridgeHalf, 0.0) / max(eW - ridgeHalf, 1e-3), rz = abs(rp.z) / eD;
  float rE = max(rx, rz), cL = max(length(vec2(rx, rz)) - 0.80, 0.0);
  float eaveFlare = (0.15 * rE * rE + 0.88 * cL * cL) * sz.y, uRoof = max(1.0 - rE, 0.0);
  float roofTop = sz.y * (isOpenTing ? 1.04 : 0.96) * (0.18 * uRoof + 0.82 * uRoof * uRoof * uRoof) + eaveFlare;
  float dRoof = max(max(abs(rp.x) - eW, abs(rp.z) - eD), max(rp.y - roofTop, eaveFlare - 0.030 - rp.y)) * 0.62;
  if (dRoof < res.x) res = vec2(dRoof, 8.0);

  if (flags > 1.5) {
    float finBase = sz.y * (isOpenTing ? 1.88 : 1.86);
    float dFinial = sdCapsule(hp, vec3(0.0, finBase, 0.0), vec3(0.0, finBase + (isOpenTing ? 0.18 : 0.34), 0.0), 0.018);
    if (dFinial < res.x) res = vec2(dFinial, 3.0);
  }
  return res;
}

vec2 sdBridgeOrStair(vec3 p, vec3 a, vec3 b, float curveAmt, float w, bool isBridge) {
  vec3 ba = b - a;
  float len = max(length(ba), 1e-4), t = dot(p - a, ba) / (len * len), tc = clamp(t, 0.0, 1.0);
  vec3 c = a + ba * tc;
  float arc = 4.0 * tc * (1.0 - tc);
  vec3 fwd = normalize(vec3(ba.x, 0.0, ba.z) + vec3(1e-4, 0.0, 0.0)), right = vec3(-fwd.z, 0.0, fwd.x);
  if (isBridge) c.y += arc * curveAmt;
  else { c += right * (sin(tc * TAU) * curveAmt * 0.48); c.y -= arc * 0.055; c.z -= arc * abs(curveAmt) * 0.68; }

  vec3 dp = p - c;
  if (dot(dp, dp) > 1.10) return vec2(sqrt(dot(dp, dp)) - 0.65, 6.0);
  float dx = abs(dot(dp, right)), dy = dp.y, dz = isBridge ? (abs(t - tc) * len) : abs(dot(dp, fwd));
  if (isBridge) {
    float thick = mix(0.140, 0.054, arc);
    float dDeck = length(max(vec3(dx - w, abs(dy + thick * 0.5) - thick * 0.5, dz), 0.0)) - 0.014;
    float rx = abs(dx - w * 0.94), postPhase = abs(fract(tc * 10.0) - 0.5) * (len / 10.0);
    float dTopRail = length(max(vec3(rx - 0.011, abs(dy - 0.088) - 0.011, dz), 0.0)) - 0.006;
    float dPost = length(max(vec3(rx - 0.011, abs(dy - 0.045) - 0.045, max(dz, postPhase - 0.014)), 0.0)) - 0.006;
    float dRail = min(dTopRail, dPost) * 0.85;
    return (dRail < dDeck * 0.85) ? vec2(dRail, 9.0) : vec2(dDeck * 0.85, 6.0);
  }
  float dDeck = length(max(vec3(dx - w, abs(dy + 0.022) - 0.030, dz - 0.025), 0.0)) - 0.010;
  float dCurb = length(max(vec3(abs(dx - w) - 0.012, abs(dy - 0.024) - 0.020, dz - 0.025), 0.0)) - 0.007;
  return vec2(min(dDeck, dCurb) * 0.82, 10.0);
}

vec2 evalDragonBody(vec3 q, float u, float t) {
  vec3 dS, s0 = spineWithDerivLocal(u, t, dS);
  u = clamp(u + clamp(dot(q - s0, dS) / max(dot(dS, dS), 1e-5), -0.056, 0.056), 0.0, 1.0);
  s0 = spineWithDerivLocal(u, t, dS);
  float uRef = clamp(u + clamp(dot(q - s0, dS) / max(dot(dS, dS), 1e-5), -0.024, 0.024), 0.0, 1.0);
  s0 += dS * (uRef - u);
  u = uRef;

  vec3 T = normalize(-dS), U = normalize(vec3(0.0, 1.0, 0.0) - T * T.y), R = cross(U, T), rel = q - s0;
  float lx = dot(rel, R), ly = dot(rel, U), lz = dot(rel, T);
  float rBody = mix(0.152, 0.238, smoothstep(0.0, 0.12, u)) * mix(1.0, 0.16, smoothstep(0.30, 0.99, u)) * (1.0 + 0.036 * sin(u * 72.0));
  vec2 res = vec2((length(vec3(lx * 1.06, ly * 0.94, lz)) - rBody) * 0.80, 2.0);

  float finMask = smoothstep(0.015, 0.055, u) * smoothstep(0.94, 0.80, u);
  if (finMask > 0.01) {
    float scallop = 0.68 + 0.32 * abs(sin(u * 165.0));
    float finMaxY = rBody * (0.96 + 0.30 * scallop * finMask);
    float finW = 0.013 * smoothstep(0.015, 0.050, u) * mix(0.45, 1.0, finMask);
    float dFin = (length(vec3(lx * 1.25, clamp(ly, rBody * 0.62, finMaxY) - ly, lz)) - finW) * 0.78;
    if (dFin < res.x) res = vec2(dFin, (step(rBody * (0.90 + 0.22 * scallop * finMask), ly) > 0.5) ? 3.0 : 2.0);
  }

  float plumeEnv = smoothstep(0.85, 0.945, u) * smoothstep(1.0, 0.972, u);
  if (plumeEnv > 0.01) {
    float pH = (0.21 * plumeEnv) * (0.70 + 0.30 * sin(u * 175.0));
    float dPlumeUp = length(vec3(lx * 1.55, clamp(ly, 0.0, pH) - ly, lz)) - (0.022 * plumeEnv + 0.010);
    float dPlumeDn = length(vec3(lx * 1.55, clamp(ly, -pH * 0.75, 0.0) - ly, lz)) - (0.018 * plumeEnv + 0.009);
    float dPlume = min(dPlumeUp, dPlumeDn) * 0.78;
    if (dPlume < res.x) res = vec2(dPlume, (abs(ly) > pH * 0.52) ? 3.0 : 2.0);
  }
  return res;
}

vec2 evalDragonLimb(vec3 p, vec3 pos, vec3 rightV, vec3 upV, vec3 fwdV) {
  vec3 dp = p - pos;
  if (dot(dp, dp) > 0.92) return vec2(9.0, 2.0);
  vec3 sp = vec3(abs(dot(dp, rightV)), dot(dp, upV), dot(dp, fwdV));
  float dLimb = smin(smin(
    sdCapsule(sp, vec3(0.15, -0.04, 0.04), vec3(0.27, -0.14, -0.22), 0.052),
    sdCapsule(sp, vec3(0.27, -0.14, -0.22), vec3(0.30, -0.21, 0.06), 0.040), 0.042),
    sdCapsule(sp, vec3(0.27, -0.14, -0.22), vec3(0.35, -0.09, -0.46), 0.025), 0.032) * 0.84;
  vec3 cp = vec3(abs(sp.x - 0.31), sp.y + 0.21, sp.z - 0.05);
  float dClaw = min(sdCapsule(cp, vec3(0.0), vec3(0.0, -0.02, 0.19), 0.020), sdCapsule(cp, vec3(0.0), vec3(0.09, -0.01, 0.15), 0.017)) * 0.84;
  return (dClaw < dLimb) ? vec2(dClaw, 3.0) : vec2(dLimb, 2.0);
}

vec2 dragonCurveRY(float u, float t) {
  float a = gHeadAng - u * DRAGON_ARC;
  float r = mix(3.58, 4.40, u) + 0.24 * cos(a * 2.0 - 0.50) + 0.30 * sin(u * 18.5 - t * 1.85);
  float y = mix(8.18, 5.82, u) + 0.26 * sin(a - 0.45) + (0.36 + 0.16 * u) * sin(u * 21.5 - t * 2.05 + 0.60) + ((u < 0.14) ? 0.14 : 0.0);
  return vec2(r, y);
}

vec2 mapDragon(vec3 p, float t) {
  vec3 q = vec3(p.x - SPIRE_C.x, p.y, p.z - SPIRE_C.y);
  float rXZ = length(q.xz);
  float dShell = length(vec2(max(abs(rXZ - 3.95) - 2.40, 0.0), max(abs(q.y - 7.05) - 3.45, 0.0)));
  if (dShell > 0.16) return vec2(dShell + 0.08, 2.0);

  float dPhi0 = mod(gHeadAng - safeAtan(q.z, q.x) + 0.45, TAU) - 0.45;
  float uA = clamp(dPhi0 / DRAGON_ARC, 0.0, 1.0), uB = clamp((dPhi0 + TAU) / DRAGON_ARC, 0.0, 1.0);
  vec2 ryA = dragonCurveRY(uA, t), ryB = dragonCurveRY(uB, t);
  float angErrA = (dPhi0 < 0.0) ? (ryA.x * dPhi0) : 0.0;
  float angErrB = (dPhi0 + TAU > DRAGON_ARC) ? (ryB.x * (dPhi0 + TAU - DRAGON_ARC)) : 0.0;
  float dist2A = (rXZ - ryA.x) * (rXZ - ryA.x) + (q.y - ryA.y) * (q.y - ryA.y) + angErrA * angErrA;
  float dist2B = (rXZ - ryB.x) * (rXZ - ryB.x) + (q.y - ryB.y) * (q.y - ryB.y) + angErrB * angErrB;
  vec2 res = evalDragonBody(q, (dist2A <= dist2B) ? uA : uB, t);

  vec3 dl0 = p - gLimbPos0, dl1 = p - gLimbPos1;
  bool useL0 = dot(dl0, dl0) <= dot(dl1, dl1);
  vec2 limb = evalDragonLimb(p, useL0 ? gLimbPos0 : gLimbPos1, useL0 ? gLimbRight0 : gLimbRight1, useL0 ? gLimbUp0 : gLimbUp1, useL0 ? gLimbFwd0 : gLimbFwd1);
  if (limb.x < res.x) res = limb;

  vec3 hd = p - gHeadPos;
  if (dot(hd, hd) < 9.6) {
    vec3 hp = vec3(dot(hd, gHeadRight), dot(hd, gHeadUp), dot(hd, gHeadFwd));
    float sx = abs(hp.x);
    vec3 sp = vec3(sx, hp.y, hp.z);

    float dSkull = sdEllipsoid(hp - vec3(0.0, 0.13, 0.06), vec3(0.28, 0.21, 0.44));
    float dCheek = sdCapsule(sp, vec3(0.15, 0.02, 0.52), vec3(0.29, 0.05, -0.06), 0.088);
    float snT = clamp((hp.z - 0.16) / 1.56, 0.0, 1.0);
    float snY = 0.092 - 0.024 * sin(snT * PI) + 0.048 * pow(snT, 3.0);
    float snR = mix(0.168, 0.096, snT) + 0.028 * smoothstep(0.76, 1.0, snT);
    float dSnout = (length(vec3(hp.x * 0.88, (hp.y - snY) * 1.28, hp.z - (0.16 + 1.56 * snT))) - snR) * 0.80;
    float dNostril = sdEllipsoid(sp - vec3(0.088, 0.145, 1.62), vec3(0.058, 0.054, 0.085));
    float jT = clamp((hp.z - 0.14) / 1.38, 0.0, 1.0);
    float jY = mix(-0.075, -0.145, jT) + 0.032 * smoothstep(0.75, 1.0, jT);
    float dJaw = (length(vec3(hp.x * 0.96, (hp.y - jY) * 1.35, hp.z - (0.14 + 1.38 * jT))) - mix(0.096, 0.052, jT)) * 0.82;
    float dBrow = sdCapsule(sp, vec3(0.10, 0.25, 0.08), vec3(0.23, 0.285, 0.68), 0.060);

    float mT = clamp((-0.02 - hp.z) / 1.32, 0.0, 1.0), maneWave = 0.042 * sin(hp.z * 4.4 + t * 3.2) * mT;
    float dManeCrown = (length(vec3(hp.x, hp.y - (0.22 + 0.03 * mT + maneWave), hp.z - (-0.02 - 1.32 * mT))) - mix(0.072, 0.015, mT)) * 0.82;
    float dManeSide  = (length(vec3(sx - (0.20 + 0.06 * mT), hp.y - (0.07 - 0.03 * mT - maneWave * 0.8), hp.z - (-0.02 - 1.18 * mT))) - mix(0.060, 0.014, mT)) * 0.82;
    float dManeRuff  = (length(vec3(sx - (0.17 + 0.05 * mT), hp.y - (-0.04 - 0.04 * mT + maneWave * 0.6), hp.z - (0.04 - 0.94 * mT))) - mix(0.048, 0.012, mT)) * 0.82;
    float dMane = smin(smin(dManeCrown, dManeSide, 0.060), dManeRuff, 0.050);

    float dHeadJade = smin(smin(smin(dSkull, smin(smin(dSnout, dNostril, 0.040), dCheek, 0.072), 0.078), dBrow, 0.050), smin(dJaw, dMane, 0.060), 0.045) * 0.84;
    if (dHeadJade < res.x + 0.15) {
      float mHead = smin(res.x, dHeadJade, 0.11);
      res = (dHeadJade < res.x) ? vec2(mHead, 2.0) : vec2(mHead, res.y);
    }

    float az = clamp(-0.04 - hp.z, 0.0, 1.62), aN = az * 0.617;
    float antX = 0.11 + 0.25 * aN - 0.035 * sin(aN * 3.2), antY = 0.21 + 0.11 * sin(aN * 2.0) + 0.07 * aN;
    float dAntCurve = (length(vec3(sx - antX, hp.y - antY, hp.z - (-0.04 - az))) - mix(0.025, 0.010, aN)) * 0.78;
    float dTine1 = sdCapsule(sp, vec3(0.20, 0.28, -0.56), vec3(0.31, 0.39, -1.04), 0.012);
    float dTine2 = sdCapsule(sp, vec3(0.27, 0.32, -0.98), vec3(0.37, 0.42, -1.46), 0.010);

    float wz = clamp(1.50 - hp.z, 0.0, 2.65), wNorm = wz * 0.377, wFlare = smoothstep(0.0, 0.22, wNorm);
    float wX = 0.12 + 0.36 * wFlare + 0.50 * wNorm + 0.14 * sin(wz * 2.2 - t * 2.7) * wFlare;
    float wY = 0.04 - 0.20 * wFlare - 0.06 * wz + 0.11 * sin(wz * 2.0 - t * 2.9 + 0.6) * wFlare;
    float dWhisker = (length(vec3(sx - wX, hp.y - wY, hp.z - (1.50 - wz))) - mix(0.017, 0.008, wNorm)) * 0.70;
    float bT = clamp((0.88 - hp.z) / 0.88, 0.0, 1.0);
    float dBeard = (length(vec3(hp.x, hp.y - (-0.155 - 0.14 * bT), hp.z - (0.88 - 0.88 * bT))) - mix(0.022, 0.008, bT)) * 0.80;
    float dHeadGold = min(min(dAntCurve, min(dTine1, dTine2)), min(dWhisker, dBeard)) * 0.84;
    if (dHeadGold < res.x) res = vec2(dHeadGold, 3.0);

    float dEye = sdEllipsoid(sp - vec3(0.205, 0.165, 0.56), vec3(0.058, 0.062, 0.095));
    if (dEye < res.x) res = vec2(dEye, 4.0);
  }
  return res;
}

// 11 Huangshan Karst Spires, 18 House/Pagoda Tiers, 20 Bridge/Stair Spans
const vec4 SPIRE_CH[11] = vec4[11](
  vec4(-0.12, 6.30, 10.95, 3.45), vec4(-2.02, 5.68, 8.05, 2.02), vec4(2.10, 5.55, 6.55, 2.06),
  vec4(1.42, 6.65, 9.55, 1.75),   vec4(0.08, 4.38, 3.65, 1.96),  vec4(-7.35, 8.25, 10.25, 3.48),
  vec4(-5.65, 5.70, 6.85, 2.68),  vec4(-9.65, 8.95, 8.85, 2.48), vec4(7.35, 7.95, 10.45, 3.12),
  vec4(5.75, 5.72, 6.65, 2.32),   vec4(9.45, 8.75, 8.75, 2.48)
);
const vec4 SPIRE_RS[11] = vec4[11](
  vec4(0.20,  0.380,  0.925, 0.0), vec4(0.18, -0.572, -0.820, 0.0), vec4(0.22,  0.640, -0.768, 0.0),
  vec4(0.16, -0.540,  0.842, 0.0), vec4(0.28,  0.280, -0.960, 0.0), vec4(0.20, -0.500,  0.866, 0.0),
  vec4(0.24,  0.660,  0.751, 0.0), vec4(0.18,  0.880, -0.475, 0.0), vec4(0.18, -0.350, -0.937, 0.0),
  vec4(0.24, -0.650,  0.760, 0.0), vec4(0.18,  0.780,  0.626, 0.0)
);
const vec4 HOUSE_POS_F[18] = vec4[18](
  vec4(-4.76, 1.50, 4.18, 3.0), vec4(-5.62, 2.00, 4.74, 1.0), vec4(-4.96, 2.50, 4.66, 1.0),
  vec4(-4.78, 3.50, 4.94, 1.0), vec4(-5.58, 4.50, 5.58, 1.0), vec4(-2.58, 2.00, 4.24, 3.0),
  vec4( 0.12, 1.50, 3.30, 1.0), vec4(-0.15, 2.50, 3.56, 3.0), vec4(-2.18, 3.50, 4.28, 1.0),
  vec4( 0.45, 3.50, 4.38, 1.0), vec4( 1.98, 4.00, 4.74, 1.0), vec4(-0.82, 4.50, 5.64, 3.0),
  vec4(-1.98, 5.50, 4.90, 1.0), vec4( 5.92, 3.50, 5.18, 1.0), vec4( 5.42, 4.50, 5.70, 3.0),
  vec4(-5.58, 5.00, 5.58, 2.0), vec4(-1.98, 6.00, 4.90, 0.0), vec4(-1.98, 6.50, 4.90, 2.0)
);
const vec4 HOUSE_SZ_YAW[18] = vec4[18](
  vec4(0.30, 0.28, 0.28,  0.14), vec4(0.36, 0.27, 0.26,  0.12), vec4(0.44, 0.29, 0.28, -0.18),
  vec4(0.46, 0.31, 0.30,  0.22), vec4(0.35, 0.30, 0.34,  0.10), vec4(0.30, 0.28, 0.28, -0.16),
  vec4(0.40, 0.30, 0.28,  0.08), vec4(0.31, 0.29, 0.29, -0.12), vec4(0.38, 0.29, 0.28, -0.20),
  vec4(0.46, 0.31, 0.29,  0.18), vec4(0.45, 0.32, 0.30,  0.22), vec4(0.32, 0.29, 0.30, -0.15),
  vec4(0.38, 0.32, 0.37,  0.10), vec4(0.38, 0.28, 0.27, -0.18), vec4(0.34, 0.30, 0.32, -0.22),
  vec4(0.25, 0.26, 0.25,  0.10), vec4(0.29, 0.28, 0.28,  0.10), vec4(0.21, 0.24, 0.21,  0.10)
);
const vec4 SPAN_A[20] = vec4[20](
  vec4(-4.38, 3.50, 4.92, 0.40), vec4(-4.48, 1.54, 4.18, 0.32), vec4( 2.38, 4.00, 4.72, 0.48), vec4(-4.76, 1.50, 4.16, 0.16),
  vec4(-5.62, 2.00, 4.70, 0.16), vec4(-4.96, 2.50, 4.62, 0.16), vec4(-5.34, 3.00, 4.82, 0.16), vec4(-4.78, 3.50, 4.88, 0.18),
  vec4(-5.25, 4.00, 5.20, 0.18), vec4( 0.12, 1.50, 3.26, 0.16), vec4(-2.58, 2.00, 4.18, 0.22), vec4(-0.15, 2.50, 3.50, 0.24),
  vec4(-1.28, 3.00, 4.12, 0.22), vec4(-0.15, 2.50, 3.50, 0.20), vec4( 0.45, 3.50, 4.32, 0.18), vec4( 0.45, 3.50, 4.32, 0.24),
  vec4(-2.18, 3.50, 4.22, 0.26), vec4(-1.46, 5.00, 5.14, 0.22), vec4(-0.82, 4.50, 5.54, 0.22), vec4( 5.92, 3.50, 5.10, 0.34)
);
const vec4 SPAN_B[20] = vec4[20](
  vec4(-2.52, 3.50, 4.26, 0.110), vec4(-2.86, 2.00, 4.22, 0.098), vec4( 5.08, 4.50, 5.68, 0.112), vec4(-5.62, 2.00, 4.70, 0.072),
  vec4(-4.96, 2.50, 4.62, 0.072), vec4(-5.34, 3.00, 4.82, 0.072), vec4(-4.78, 3.50, 4.88, 0.074), vec4(-5.25, 4.00, 5.20, 0.072),
  vec4(-5.58, 4.50, 5.52, 0.072), vec4(-0.15, 2.50, 3.50, 0.076), vec4(-0.15, 2.50, 3.50, 0.072), vec4(-1.28, 3.00, 4.12, 0.074),
  vec4(-2.18, 3.50, 4.22, 0.074), vec4( 0.45, 3.50, 4.32, 0.076), vec4( 1.98, 4.00, 4.68, 0.074), vec4(-0.82, 4.50, 5.54, 0.074),
  vec4(-1.46, 5.00, 5.14, 0.072), vec4(-1.98, 5.50, 4.86, 0.076), vec4(-1.46, 5.00, 5.14, 0.074), vec4( 5.42, 4.50, 5.60, 0.074)
);

vec2 mapScene(vec3 p) {
  float t = uTime;
  int z0 = loopZero();
  vec2 res = vec2((p.y + 1.85 - vnoise2(p.xz * 0.22) * 0.45) * 0.85, 1.0);

  vec2 dc = p.xz - SPIRE_C;
  bool inCenter = dot(dc, dc) < 27.5, rightSpur = dc.x >= 0.0, rightSide = p.x >= 0.0;
  float dCenter = inCenter ? 99.0 : max(length(dc) - 4.55, 0.14), dFlank = 99.0;
  int kStart = inCenter ? 0 : 3, flankOff = rightSide ? 5 : 2;
  for (int k = z0; k < 6; k++) {
    if (k < kStart) continue;
    int idx = (k == 0) ? 0 : (k == 1) ? (rightSpur ? 2 : 1) : (k == 2) ? ((p.y > 4.65 || p.z > 5.85) ? 3 : 4) : (k + flankOff);
    vec4 ch = SPIRE_CH[idx], rs = SPIRE_RS[idx];
    float dK = sdKarstSpire(p, ch.xy, ch.z, ch.w, rs.x, rs.yz);
    if (k < 3) dCenter = (k == 0) ? dK : smin(dCenter, dK, 0.46);
    else dFlank = (k == 3) ? dK : smin(dFlank, dK, 0.38);
  }
  float dMtns = min(dCenter, dFlank);
  if (dMtns < res.x) res = vec2(dMtns, 1.0);

  vec3 pineAnchor = inCenter ? (rightSpur ? vec3(2.55, 4.85, 5.25) : vec3(-2.86, 4.65, 5.65))
                             : (rightSide ? vec3(5.18, 5.25, 6.10) : vec3(-5.05, 4.95, 6.10));
  vec3 pineP = p - pineAnchor;
  if (dot(pineP, pineP) < 1.85) {
    pineP.x *= inCenter ? (rightSpur ? 1.0 : -1.0) : (rightSide ? -1.0 : 1.0);
    float dTrunk = smin(smin(
      sdCapsule(pineP, vec3(-0.72, -0.26, 0.08), vec3(0.10, 0.04, 0.02), 0.072),
      sdCapsule(pineP, vec3( 0.10,  0.04, 0.02), vec3(0.46, 0.17, -0.03), 0.050), 0.045),
      sdCapsule(pineP, vec3( 0.04,  0.02, 0.02), vec3(0.32, -0.09, 0.04), 0.040), 0.035);
    float jag = 0.038 * abs(sin(pineP.x * 23.0 + pineP.y * 14.0)) - 0.022 * cos(pineP.x * 31.0 - pineP.z * 19.0);
    float dCanopy = (min(min(
      sdEllipsoid(pineP - vec3(0.48,  0.19, -0.03), vec3(0.24, 0.068, 0.18)),
      sdEllipsoid(pineP - vec3(0.22,  0.28,  0.04), vec3(0.19, 0.060, 0.15))),
      sdEllipsoid(pineP - vec3(0.36, -0.08,  0.05), vec3(0.18, 0.054, 0.14))) + jag) * 0.80;
    if (dTrunk * 0.84 < res.x) res = vec2(dTrunk * 0.84, 9.0);
    if (dCanopy < res.x) res = vec2(dCanopy, 5.0);
  }

  if (p.y > 0.15 && p.y < 7.65 && abs(p.x) < 7.6 && p.z > 2.1 && p.z < 7.2) {
    for (int idx = z0; idx < 38; idx++) {
      if (idx < 18) {
        vec4 hpF = HOUSE_POS_F[idx];
        if (abs(p.x - hpF.x) > 0.92 || abs(p.z - hpF.z) > 0.92 || p.y < hpF.y - 0.44 || p.y > hpF.y + 1.05) continue;
        vec4 hsY = HOUSE_SZ_YAW[idx];
        vec2 dh = sdChineseHouseTier(p, hpF.xyz, hsY.xyz, vec2(sqrt(1.0 - hsY.w * hsY.w), hsY.w), hpF.w);
        if (dh.x < res.x) res = dh;
      } else {
        int si = idx - 18;
        vec4 sA = SPAN_A[si], sB = SPAN_B[si];
        bool isBr = (si < 3);
        vec3 bMin = min(sA.xyz, sB.xyz) - vec3(0.34, 0.24, isBr ? 0.34 : 0.38);
        vec3 bMax = max(sA.xyz, sB.xyz) + vec3(0.34, isBr ? 0.82 : 0.22, 0.34);
        if (any(lessThan(p, bMin)) || any(greaterThan(p, bMax))) continue;
        vec2 dSp = sdBridgeOrStair(p, sA.xyz, sB.xyz, sA.w, sB.w, isBr);
        if (dSp.x < res.x) res = dSp;
      }
    }
  }

  vec2 drg = mapDragon(p, t);
  return (drg.x < res.x) ? drg : res;
}

vec3 evalDaylightBackdrop(vec3 rd, float t, out float bgDens, out float bgDist, out float bgMat, out vec3 bgViewN) {
  int z0 = loopZero();
  float h = clamp(rd.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.815, 0.885, 0.880), vec3(0.565, 0.695, 0.705), smoothstep(0.0, 0.25, h));
  col = mix(col, vec3(0.345, 0.495, 0.525), smoothstep(0.20, 0.68, h));

  float cloudMask = 0.0;
  if (rd.y > 0.005) {
    vec2 cUv = rd.xz / max(rd.y + 0.22, 0.13) * vec2(0.55, 0.95) + vec2(-t * 0.022, t * 0.006);
    float rawC = fbm2(cUv) * 0.68 + vnoise2(cUv * 2.4 + vec2(3.7, 1.9)) * 0.32;
    float hiScarf = exp(-pow((rd.y - 0.34 - 0.03 * sin(rd.x * 3.0 - t * 0.08)) * 7.5, 2.0));
    float midScarfBg = exp(-pow((rd.y - 0.21 + 0.025 * cos(rd.x * 2.5 + t * 0.07)) * 8.0, 2.0));
    cloudMask = clamp(smoothstep(0.42, 0.76, rawC) * smoothstep(0.01, 0.14, rd.y) * smoothstep(0.74, 0.24, rd.y) * 0.65
                    + smoothstep(0.32, 0.68, rawC) * (hiScarf * 0.86 + midScarfBg * 0.72), 0.0, 1.0);
    col = mix(col, mix(vec3(0.72, 0.83, 0.84), vec3(0.93, 0.97, 0.96), smoothstep(0.34, 0.76, rawC)), cloudMask * 0.84);
    float rayCoord = rd.x * 3.1 - rd.y * 1.45 - t * 0.04;
    float rayBand = smoothstep(0.42, 0.86, 0.5 + 0.5 * sin(rayCoord * 2.6 + sin(rayCoord * 1.3))) * smoothstep(0.04, 0.42, rd.y) * smoothstep(0.78, 0.28, rd.y);
    col += vec3(0.11, 0.15, 0.15) * rayBand * smoothstep(0.30, 0.76, vnoise2(vec2(rayCoord * 1.6, 1.8))) * 0.65;
  }

  bgMat = 0.0; bgDist = 62.0; bgViewN = vec3(0.0, 0.0, 1.0);
  bgDens = clamp(0.04 + 0.11 * smoothstep(0.36, 0.0, h) + cloudMask * 0.18, 0.04, 0.34);

  float az = safeAtan(rd.x, max(rd.z, 0.08)), centerDip = 1.0 - 0.34 * exp(-az * az * 7.5);
  for (int L = z0; L < 3; L++) {
    float lf = float(L), freq = 2.9 + lf * 0.9, ph = (L == 0) ? 0.45 : (L == 1) ? -1.50 : 2.10;
    float peakY = ((0.07 - lf * 0.05) + (0.198 - lf * 0.020) * pow(1.0 - abs(sin(az * freq + ph)), 1.95 + lf * 0.12)
                + (0.112 - lf * 0.017) * pow(1.0 - abs(cos(az * freq * 2.04 - 1.1 + lf * 0.7)), 2.3 + lf * 0.1)
                + (vnoise2(vec2(az * (14.0 + lf * 4.0), 2.3 + lf * 4.5)) - 0.5) * (0.042 - lf * 0.006))
                * max(centerDip, 0.48 - lf * 0.05);
    if (rd.y < peakY) {
      float ridgeTex = vnoise2(vec2(az * (20.0 + lf * 5.0), rd.y * 28.0));
      float valleyMist = smoothstep(peakY - 0.01, -0.06 - lf * 0.02, rd.y);
      float peakMistBand = exp(-pow((rd.y - (peakY - 0.035)) * 26.0, 2.0)) * smoothstep(0.32, 0.70, vnoise2(vec2(az * 7.5 - t * 0.08, lf * 3.1)));
      vec3 mtnC = mix(mix(vec3(0.46, 0.61, 0.63), vec3(0.15, 0.31, 0.34), lf * 0.5),
                      mix(vec3(0.60, 0.73, 0.74), vec3(0.27, 0.44, 0.46), lf * 0.5), ridgeTex * 0.55 + 0.22);
      vec3 cMist = mix(vec3(0.79, 0.88, 0.88), vec3(0.74, 0.84, 0.85), lf * 0.5);
      col = mix(mtnC, cMist, clamp(valleyMist * (0.78 - lf * 0.03) + peakMistBand * 0.56, 0.0, 0.90));
      bgDens = clamp(0.16 + lf * 0.05 + (1.0 - valleyMist) * (0.13 + lf * 0.03), 0.10, 0.50);
      bgDist = 52.0 - lf * 12.5; bgMat = 0.50;
      bgViewN = normalize(vec3(sin(az * freq) * (0.26 + lf * 0.04), 0.55 - lf * 0.03, 0.78));
    }
  }
  return col;
}

void main() {
  vec2 uv = screenUv(0.07);
  float t = uTime;
  int z0 = loopZero();
  initDragonInvariants(t);

  vec3 ro = vec3(0.0, 2.80, -9.60);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(0.0, 4.18, 6.20), uv, 1.38, cam);

  // Single-call-site unified raymarch (<=56 steps) + 4-tap tetrahedral normal
  float dist = 0.0, maxDist = 33.5, matId = 0.0;
  vec3 hitP = ro, nAcc = vec3(0.0);
  int phase = 0;
  for (int i = z0; i < 60; i++) {
    vec3 e = (phase == 0) ? vec3(0.0) : tetDir(phase - 1);
    vec3 sp = (phase == 0) ? (ro + rd * dist) : (hitP + e * 0.015);
    vec2 h = mapScene(sp);
    if (phase == 0) {
      if (h.x < 0.011 + dist * 0.0009) { matId = h.y; hitP = sp; phase = 1; }
      else { dist += h.x; if (dist > maxDist || i >= 55) break; }
    } else {
      nAcc += e * h.x;
      if (++phase > 4) break;
    }
  }

  vec3 viewN = vec3(0.0, 0.0, 1.0), col = vec3(0.0);
  float metaDist = 62.0, metaMat = 0.0, asciiDens = 0.05;
  vec3 skyKey = normalize(vec3(-0.42, 0.84, -0.34)), skyRim = normalize(vec3(0.45, 0.68, 0.58));
  float hitDist = (matId > 0.5) ? dist : maxDist;
  bool isDragonHit = (matId > 1.5 && matId < 4.5), isArchHit = (matId > 5.5);

  if (matId > 0.5) {
    vec3 p = hitP, n = normalize(nAcc + vec3(0.0, 1e-5, 0.0)), geoN = n;
    float rockStrata = 0.5, rockGrain = 0.5, cliffCrevice = 0.5;
    if (matId < 1.5) {
      vec2 vUvR = vec2(p.x * 1.55 + p.z * 1.15, p.y * 0.48), hUvR = vec2(p.x * 0.90 - p.z * 0.70, p.y * 2.85 + p.x * 0.25);
      float vVeins = fbm2(vUvR), hLedge = fbm2(hUvR), fineCrag = vnoise2(vec2(p.x * 4.4 + p.z * 3.1, p.y * 2.2));
      float bx = (vnoise2(vUvR * 2.8 + vec2(0.12, 0.0)) - vnoise2(vUvR * 2.8)) * 2.05
               + (vnoise2(vec2(p.x * 5.2, p.y * 1.8) + vec2(0.10, 0.0)) - vnoise2(vec2(p.x * 5.2, p.y * 1.8))) * 1.05;
      float by = (vnoise2(hUvR * 2.8 + vec2(0.0, 0.12)) - vnoise2(hUvR * 2.8)) * 2.25;
      n = normalize(n - vec3(bx, by, bx * 0.72));
      rockStrata = hLedge * 0.52 + vVeins * 0.48;
      rockGrain = smoothstep(0.16, 0.80, vVeins * 0.54 + hLedge * 0.28 + fineCrag * 0.18);
      cliffCrevice = smoothstep(0.22, 0.75, vVeins * 0.68 + fineCrag * 0.32);
    }

    viewN = n * cam; metaDist = dist;
    float diff = clamp(dot(n, skyKey), 0.0, 1.0), rimDiff = clamp(dot(n, skyRim), 0.0, 1.0);
    float skyDiff = clamp(n.y * 0.5 + 0.5, 0.0, 1.0), mistBounce = clamp(-n.y * 0.5 + 0.5, 0.0, 1.0);
    float fresnel = fresnelPow(n, rd, 2.2);

    if (matId < 1.5) {
      float moss = smoothstep(0.18, 0.60, n.y) * smoothstep(0.24, 0.66, fbm2(p.xz * 1.75 + vec2(p.y * 0.36)) + 0.16) * smoothstep(9.8, 7.2, p.y);
      float cliffPine = smoothstep(0.34, 0.70, n.y) * smoothstep(0.36, 0.74, vnoise2(p.xz * 3.8)) * smoothstep(0.8, 2.8, p.y);
      float streak = smoothstep(0.16, 0.78, vnoise2(vec2(p.x * 3.2 + p.z * 2.3, p.y * 0.34)));
      vec3 albedo = mix(mix(vec3(0.038, 0.088, 0.118), vec3(0.155, 0.270, 0.298), rockGrain * 0.82 + 0.10),
                        vec3(0.42, 0.54, 0.54), smoothstep(0.45, 0.78, rockStrata) * 0.68)
                  * (0.62 + 0.40 * cliffCrevice) * (0.72 + 0.30 * streak);
      albedo = mix(mix(albedo, vec3(0.050, 0.245, 0.175), moss * 0.78), vec3(0.025, 0.145, 0.105), cliffPine * 0.86);
      vec3 lit = albedo * (vec3(0.42, 0.56, 0.59) * skyDiff + vec3(0.92, 0.98, 0.97) * diff * 0.92)
               + vec3(0.48, 0.68, 0.70) * mistBounce * 0.16 + vec3(0.68, 0.86, 0.88) * fresnel * (0.18 + 0.28 * rimDiff);

      float summitWisp = exp(-pow((p.y - 7.75 - 0.45 * sin(p.x * 0.35 - t * 0.14)) * 0.72, 2.0))
                       * smoothstep(0.32, 0.72, vnoise2(vec2(p.x * 0.55 - t * 0.11, p.y * 0.75 + p.z * 0.35)));
      lit = mix(lit, vec3(0.79, 0.88, 0.89), summitWisp * 0.46);

      float wfWave = 0.048 * sin(p.y * 2.1 + p.z * 0.7);
      float wf1 = (exp(-pow((p.x - 2.12 + wfWave) * 14.0, 2.0)) + 0.65 * exp(-pow((p.x - 2.30 - wfWave * 0.7) * 18.0, 2.0)))
                * smoothstep(3.98, 3.65, p.y) * smoothstep(0.45, 1.85, p.y) * step(p.z, 5.6);
      float wf2 = exp(-pow((p.x - 7.05 + wfWave) * 12.5, 2.0)) * smoothstep(6.25, 5.75, p.y) * smoothstep(0.55, 2.0, p.y) * step(p.z, 8.2);
      float wf3 = exp(-pow((p.x + 5.32 - wfWave) * 13.5, 2.0)) * smoothstep(3.45, 3.10, p.y) * smoothstep(0.45, 1.75, p.y) * step(p.z, 5.6);
      float wfMask = clamp((wf1 + wf2 + wf3) * smoothstep(0.64, 0.06, geoN.y), 0.0, 1.0);
      if (wfMask > 0.02) {
        float streakFlow = 0.50 + 0.50 * vnoise2(vec2(p.x * 28.0, p.y * 2.8 + t * 3.9));
        lit = mix(lit, mix(vec3(0.75, 0.89, 0.89), vec3(0.97, 1.00, 0.99), (0.74 + 0.26 * sin(p.y * 11.5 + t * 5.4)) * streakFlow), wfMask * (0.60 + 0.36 * streakFlow));
      }
      col = mix(lit, mix(vec3(0.67, 0.79, 0.80), vec3(0.80, 0.88, 0.88), smoothstep(13.0, 30.0, dist)), expFog(dist, 13.0, 0.052) * 0.80);
      metaMat = (wfMask > 0.30) ? 0.25 : 0.50;
      asciiDens = clamp(0.22 + (1.0 - diff) * 0.28 + (1.0 - rockGrain) * 0.22 + moss * 0.10 - summitWisp * 0.08, 0.14, 0.76);
    } else if (matId < 2.5) {
      vec3 q = vec3(p.x - SPIRE_C.x, p.y, p.z - SPIRE_C.y);
      float ang = safeAtan(q.z, q.x), scProd = abs(sin(ang * 26.0 + q.y * 9.0) * sin(q.y * 18.0 - ang * 10.2));
      float scales = smoothstep(0.15, 0.75, scProd), scaleGroove = smoothstep(0.0, 0.24, scProd);
      float belly = smoothstep(-0.16, -0.62, n.y);
      vec3 bellyCol = mix(vec3(0.48, 0.62, 0.50), vec3(0.86, 0.92, 0.78), smoothstep(0.08, 0.34, fract(ang * 15.0 + q.y * 3.8)));
      vec3 scaleCol = mix(mix(vec3(0.010, 0.145, 0.112), vec3(0.036, 0.485, 0.315), 0.24 + 0.76 * scaleGroove), vec3(0.22, 0.86, 0.58), scales * (0.30 + 0.46 * diff));

      vec3 hdSh = p - gHeadPos;
      float headMask = 1.0 - smoothstep(2.2, 4.4, dot(hdSh, hdSh));
      if (headMask > 0.01) {
        vec3 hpS = vec3(dot(hdSh, gHeadRight), dot(hdSh, gHeadUp), dot(hdSh, gHeadFwd));
        float hScale = smoothstep(0.12, 0.72, abs(sin(hpS.z * 24.0) * sin(hpS.x * 26.0 + hpS.y * 18.0)));
        vec3 headJade = mix(vec3(0.018, 0.27, 0.18), vec3(0.08, 0.65, 0.42), 0.35 + 0.65 * hScale);
        float bridgeHi = smoothstep(0.18, 0.02, abs(hpS.x)) * smoothstep(0.05, 0.22, hpS.y) * smoothstep(0.08, 0.52, hpS.z);
        float browHi = smoothstep(0.13, 0.02, length(vec2(abs(hpS.x) - 0.19, hpS.y - 0.28))) * smoothstep(0.05, 0.72, hpS.z);
        headJade = mix(headJade, vec3(0.36, 0.94, 0.68), clamp(bridgeHi * 0.58 + browHi * 0.52, 0.0, 0.76));
        vec3 eyeOff = vec3(abs(hpS.x) - 0.205, hpS.y - 0.165, hpS.z - 0.56);
        vec3 nostOff = vec3(abs(hpS.x) - 0.095, hpS.y - 0.145, hpS.z - 1.66);
        float mouthCrease = smoothstep(0.38, 0.72, hpS.z) * smoothstep(0.055, 0.0, abs(hpS.y + 0.028));
        headJade *= 1.0 - clamp(exp(-dot(eyeOff, eyeOff) * 32.0) * 0.74 + mouthCrease * 0.72 + exp(-dot(nostOff, nostOff) * 140.0) * 0.64, 0.0, 0.82);
        scaleCol = mix(scaleCol, mix(headJade, vec3(0.012, 0.22, 0.16), smoothstep(0.05, -0.22, hpS.z) * 0.52), headMask);
      }

      vec3 albedo = mix(scaleCol, bellyCol, belly * (0.82 - 0.42 * headMask));
      float spec = pow(max(dot(n, normalize(skyKey - rd)), 0.0), 32.0);
      vec3 lit = albedo * (vec3(0.40, 0.58, 0.56) * skyDiff + vec3(0.94, 0.99, 0.98) * diff * 0.94 + vec3(0.45, 0.66, 0.64) * mistBounce * 0.62)
               + vec3(0.42, 0.96, 0.76) * spec * (0.52 + 0.36 * scales) + vec3(0.36, 0.92, 0.80) * fresnel * (0.20 + 0.26 * rimDiff);
      col = mix(mix(lit, vec3(0.010, 0.17, 0.13), fresnel * 0.20), vec3(0.70, 0.82, 0.83), expFog(dist, 12.6, 0.050) * 0.54);
      metaMat = 0.75;
      asciiDens = clamp(0.40 + (1.0 - diff) * 0.22 + (1.0 - scaleGroove) * 0.16 + fresnel * 0.14 - belly * 0.12, 0.32, 0.84);
    } else if (matId < 3.5) {
      float spec = pow(max(dot(n, normalize(skyKey - rd)), 0.0), 34.0);
      vec3 lit = mix(mix(vec3(0.35, 0.23, 0.05), vec3(0.84, 0.64, 0.20), 0.34 + 0.66 * diff) + vec3(1.00, 0.92, 0.55) * spec * 0.64, vec3(0.28, 0.18, 0.03), fresnel * 0.22);
      col = mix(lit, vec3(0.77, 0.85, 0.81), expFog(dist, 13.5, 0.036) * 0.32);
      metaMat = 0.75; asciiDens = clamp(0.50 + (1.0 - diff) * 0.20 + fresnel * 0.14, 0.42, 0.84);
    } else if (matId < 4.5) {
      vec3 hdE = p - gHeadPos;
      vec2 eLocal = vec2(dot(hdE, gHeadFwd) - 0.57, dot(hdE, gHeadUp) - 0.165);
      float slit = clamp(smoothstep(0.014, 0.028, abs(eLocal.x)) + smoothstep(0.044, 0.058, abs(eLocal.y)), 0.0, 1.0);
      vec3 irisCol = mix(vec3(1.00, 0.90, 0.36), vec3(0.86, 0.44, 0.06), smoothstep(0.022, 0.084, length(eLocal)));
      col = mix(vec3(0.05, 0.04, 0.02), irisCol, slit) + vec3(0.95, 0.98, 0.92) * smoothstep(0.026, 0.007, length(eLocal - vec2(0.020))) * 0.55;
      metaMat = 1.0; asciiDens = 0.92;
    } else if (matId < 5.5) {
      float needles = vnoise2(p.xy * 7.5 + vec2(p.z * 4.5));
      vec3 lit = mix(vec3(0.026, 0.135, 0.082), vec3(0.115, 0.350, 0.205), diff * 0.60 + needles * 0.40) * (0.58 + 0.46 * skyDiff) + vec3(0.38, 0.58, 0.48) * fresnel * 0.16;
      col = mix(lit, vec3(0.75, 0.85, 0.83), expFog(dist, 14.0, 0.044) * 0.58);
      metaMat = 0.75; asciiDens = clamp(0.42 + (1.0 - diff) * 0.24 + needles * 0.14, 0.34, 0.78);
    } else if (matId < 6.5) {
      float mortar = 0.72 + 0.28 * smoothstep(0.04, 0.14, fract(p.y * 9.5)) * smoothstep(0.04, 0.12, fract((p.x + p.z) * 5.4 + floor(p.y * 9.5) * 0.5));
      vec3 stoneCol = mix(vec3(0.28, 0.36, 0.35), vec3(0.58, 0.64, 0.61), vnoise2(p.xy * 4.6 + vec2(p.z * 2.4)) * 0.65 + 0.25) * mortar;
      stoneCol = mix(stoneCol, vec3(0.12, 0.28, 0.20), smoothstep(0.30, 0.72, vnoise2(p.xz * 3.4)) * smoothstep(0.35, -0.35, n.y) * 0.48);
      col = mix(stoneCol * (0.56 + 0.54 * diff + 0.18 * skyDiff), vec3(0.75, 0.85, 0.83), expFog(dist, 14.8, 0.042) * 0.56);
      metaMat = 0.50; asciiDens = clamp(0.34 + (1.0 - diff) * 0.22 + (1.0 - mortar) * 0.14, 0.24, 0.74);
    } else if (matId < 7.5) {
      float hy = fract(p.y * 2.0) * 0.50, bayPhase = abs(fract((p.x + p.z) * 3.6) - 0.5);
      float timber = smoothstep(0.075, 0.135, bayPhase) * smoothstep(0.036, 0.058, hy) * smoothstep(0.265, 0.220, hy);
      float mullion = 0.48 + 0.52 * smoothstep(0.025, 0.065, abs(fract((p.x + p.z) * 10.8) - 0.5));
      float isWin = smoothstep(0.19, 0.12, bayPhase) * smoothstep(0.095, 0.125, hy) * smoothstep(0.205, 0.175, hy) * step(abs(n.y), 0.42);
      vec3 plaster = vec3(0.64, 0.63, 0.58) * (0.90 + 0.10 * vnoise2(p.xy * 6.0 + p.z * 3.0)) * (0.60 + 0.42 * diff) * mix(0.44, 0.98, smoothstep(0.255, 0.155, hy));
      vec3 lit = mix(vec3(0.16, 0.095, 0.065) * (0.52 + 0.46 * diff), plaster, timber);
      float winHalo = smoothstep(0.26, 0.10, bayPhase) * smoothstep(0.06, 0.14, hy) * smoothstep(0.24, 0.16, hy) * step(abs(n.y), 0.42);
      lit = mix(lit + vec3(0.24, 0.15, 0.04) * winHalo * 0.65, vec3(1.00, 0.74, 0.28) * (0.76 + 0.28 * mullion), isWin * 0.86);
      col = mix(lit, vec3(0.70, 0.82, 0.83), expFog(dist, 14.4, 0.044) * (isWin > 0.35 ? 0.18 : 0.56));
      metaMat = (isWin > 0.48) ? 1.0 : 0.75; asciiDens = clamp(0.32 + (1.0 - timber) * 0.24 + isWin * 0.24, 0.22, 0.78);
    } else if (matId < 8.5) {
      vec3 lit = mix(vec3(0.075, 0.135, 0.175), vec3(0.25, 0.36, 0.41), diff * 0.64 + (0.68 + 0.32 * sin((p.x - p.z) * 38.0)) * 0.36) * (0.72 + 0.42 * skyDiff)
               + vec3(0.66, 0.78, 0.79) * (smoothstep(0.72, 0.96, n.y) * 0.14 + fresnel * 0.34);
      col = mix(lit, vec3(0.75, 0.85, 0.83), expFog(dist, 14.8, 0.040) * 0.50);
      metaMat = 0.50; asciiDens = clamp(0.48 + (1.0 - diff) * 0.24, 0.38, 0.82);
    } else if (matId < 9.5) {
      bool isPineBark = (p.y > 4.60 && abs(p.x) > 2.35 && abs(p.x) < 5.45);
      vec3 woodBase = isPineBark ? mix(vec3(0.11, 0.08, 0.06), vec3(0.24, 0.18, 0.13), 0.35 + 0.65 * diff)
                                 : mix(vec3(0.22, 0.10, 0.08), vec3(0.44, 0.17, 0.13), 0.36 + 0.64 * diff);
      float bridgeLamp = isPineBark ? 0.0 : smoothstep(0.04, 0.01, abs(fract(p.x * 0.85) - 0.5)) * step(0.45, n.y) * step(p.y, 4.8);
      col = mix(mix(woodBase, vec3(0.95, 0.74, 0.34), bridgeLamp * 0.68), vec3(0.76, 0.85, 0.83), expFog(dist, 14.8, 0.038) * 0.46);
      metaMat = 0.75; asciiDens = clamp(0.48 + (1.0 - diff) * 0.22, 0.38, 0.80);
    } else {
      float isTread = smoothstep(0.28, 0.44, fract(p.y * 16.0)), rockTex = vnoise2(p.xz * 5.2 + p.y * 2.1);
      vec3 stepCol = mix(vec3(0.14, 0.22, 0.21), mix(vec3(0.32, 0.41, 0.38), vec3(0.46, 0.54, 0.50), rockTex), isTread);
      stepCol = mix(stepCol, vec3(0.10, 0.28, 0.19), smoothstep(0.35, 0.75, rockTex) * 0.34);
      float lanternSpot = smoothstep(0.045, 0.012, abs(fract(p.y * 1.20) - 0.5)) * smoothstep(0.11, 0.025, abs(fract(p.x * 1.15) - 0.5)) * step(n.y, 0.45);
      vec3 lit = mix(stepCol * (0.56 + 0.52 * diff + 0.18 * skyDiff), vec3(0.94, 0.74, 0.34), lanternSpot * 0.68);
      col = mix(lit, vec3(0.75, 0.85, 0.83), expFog(dist, 14.8, 0.044) * 0.54);
      metaMat = 0.50; asciiDens = clamp(0.32 + (1.0 - isTread) * 0.22 + (1.0 - diff) * 0.18, 0.24, 0.74);
    }
  } else {
    col = evalDaylightBackdrop(rd, t, asciiDens, metaDist, metaMat, viewN);
  }

  float mistEnd = min(hitDist, 28.0), mistStart = 3.4;
  if (mistEnd > mistStart) {
    float stepLen = (mistEnd - mistStart) / 10.0, trans = 1.0;
    vec3 mistAcc = vec3(0.0);
    for (int i = z0; i < 10; i++) {
      vec3 vp = ro + rd * (mistStart + (float(i) + 0.5) * stepLen);
      if (vp.y < 10.9) {
        float lowSea = smoothstep(2.18 + 0.48 * sin(vp.x * 0.26 + vp.z * 0.18 - t * 0.14), -0.30, vp.y) * 1.65;
        float centerPart = 0.36 + 0.64 * smoothstep(2.2, 5.4, length(vp.xz - vec2(-0.1, 4.4)));
        float scarfMod = smoothstep(0.22, 0.86, 0.5 + 0.5 * cos(vp.x * 0.28 + vp.z * 0.18 - t * 0.15));
        float midScarf = exp(-pow((vp.y - (3.35 + 0.55 * sin(vp.x * 0.24 - vp.z * 0.16 + t * 0.12))) * 1.28, 2.0)) * scarfMod * centerPart * 1.02;

        vec2 dP0 = vp.xz - vec2(-0.12, 5.80), dPL = vp.xz - vec2(-7.35, 7.90), dPR = vp.xz - vec2(7.35, 7.60);
        float nearPeak = max(exp(-dot(dP0, dP0) * 0.036), max(exp(-dot(dPL, dPL) * 0.032), exp(-dot(dPR, dPR) * 0.034)));
        float wispMod1 = smoothstep(0.16, 0.82, 0.5 + 0.5 * sin(vp.x * 0.34 - vp.z * 0.18 - t * 0.14));
        float wispMod2 = smoothstep(0.20, 0.84, 0.5 + 0.5 * cos(vp.x * 0.38 + vp.z * 0.22 + t * 0.12));
        float collar1 = exp(-pow((vp.y - (7.05 + 0.38 * sin(vp.x * 0.26 + vp.z * 0.16 - t * 0.13))) * 1.95, 2.0)) * (0.48 + 1.95 * nearPeak) * (0.40 + 0.80 * wispMod1);
        float collar2 = exp(-pow((vp.y - (8.95 + 0.34 * cos(vp.x * 0.30 - vp.z * 0.18 + t * 0.11))) * 2.15, 2.0)) * (0.50 + 2.05 * nearPeak) * (0.38 + 0.84 * wispMod2);
        float summitMist = (collar1 * 2.15 + collar2 * 2.25) * smoothstep(0.4, 3.2, vp.z);

        vec3 mp = vp * vec3(0.14, 0.72, 0.16) + vec3(-t * 0.14, 0.0, t * 0.04);
        float cn = vnoise3(mp) * 0.62 + vnoise2(mp.xz * 2.35 + vec2(mp.y * 1.45, 4.3)) * 0.38;
        float dens = smoothstep(0.34, 0.72, cn) * (lowSea + midScarf) + smoothstep(0.36, 0.68, cn) * summitMist;
        if (dens > 0.008) {
          float isHi = smoothstep(5.4, 7.2, vp.y);
          float puffTop = clamp(smoothstep(0.36, 0.76, cn + 0.16 * sin(vp.y * 2.1)) * 0.65 + isHi * 0.35, 0.0, 1.0);
          vec3 localMist = mix(mix(vec3(0.58, 0.72, 0.74), vec3(0.68, 0.81, 0.83), isHi), mix(vec3(0.88, 0.94, 0.94), vec3(0.95, 0.99, 0.98), isHi), puffTop);
          float a = 1.0 - exp(-dens * stepLen * 0.45);
          mistAcc += trans * a * localMist;
          trans *= (1.0 - a);
        }
      }
    }
    float veil = isDragonHit ? mix(0.22, 0.90, smoothstep(11.8, 19.6, hitDist)) : (isArchHit ? mix(0.60, 0.86, smoothstep(5.2, 6.8, hitP.y)) : 1.0);
    float mixAmt = (1.0 - trans) * veil;
    col = col * (1.0 - mixAmt) + mistAcc * veil;
    if (!isDragonHit && mixAmt > 0.24) {
      asciiDens = mix(asciiDens, clamp(0.07 + mixAmt * 0.22, 0.06, 0.32), smoothstep(0.24, 0.72, mixAmt));
      if (matId > 0.5 && mixAmt > 0.58) { metaMat = 0.25; metaDist = max(metaDist, mix(metaDist, 36.0, smoothstep(0.58, 0.88, mixAmt))); }
    }
  }

  float moteAlt = smoothstep(-0.08, 0.16, uv.y) * smoothstep(0.46, 0.22, uv.y);
  if (moteAlt > 0.01) {
    vec2 mUv = uv * vec2(17.0, 12.0) + vec2(-t * 0.16, -t * 0.08), mCell = floor(mUv), mFrac = fract(mUv) - 0.5;
    float mSeed = hash12(mCell);
    if (mSeed > 0.82) {
      vec2 mOff = (vec2(hash12(mCell + 13.1), hash12(mCell + 29.7)) - 0.5) * 0.62;
      float d2 = dot(mFrac - mOff, mFrac - mOff), mPulse = 0.35 + 0.65 * sin(t * (1.5 + mSeed * 2.4) + mSeed * 31.0);
      col += mix(vec3(0.56, 0.98, 0.88), vec3(1.00, 0.86, 0.52), step(0.92, mSeed)) * (exp(-d2 * 340.0) * 0.34 + exp(-d2 * 78.0) * 0.0484) * mPulse * moteAlt;
    }
  }

  float veilAxis = uv.x * 2.5 - uv.y * 1.15 - t * 0.025;
  col += vec3(0.065, 0.095, 0.095) * smoothstep(0.55, 0.94, 0.5 + 0.5 * sin(veilAxis * 3.1 + sin(veilAxis * 1.4)))
       * smoothstep(-0.22, 0.28, uv.y) * smoothstep(0.62, 0.16, uv.y);
  col *= 1.0 - 0.15 * clamp(dot(uv * vec2(0.75, 0.95), uv * vec2(0.75, 0.95)), 0.0, 1.4);

  outColor = vec4(daylightTone(col, 0.14, 1.14, 0.88), asciiDens);
  outMeta = packMeta(viewN, metaDist, metaMat);
}
`;

/* ==========================================================================
   SCENE 5: 3D KYOTO RAIN ALLEYWAY & YASAKA PAGODA (kyoto)
   ========================================================================== */

const FRAG_KYOTO = GLSL_COMMON + `
const float ALLEY_W = 2.65;

float bar(float x, float w0, float w1) { return 1.0 - smoothstep(w0, w1, abs(x)); }
float bayRoofH(float bayId, float side) { return 4.30 + 0.78 * hash12(vec2(bayId * 1.7 + 2.0, side * 3.1)); }

float tileLayer(float x, float z, float sx, float sz, float g0, float g1, float seedOff, out float tone) {
  float row = floor(z * sz), colI = x * sx + mod(row, 2.0) * 0.5;
  vec2 tile = fract(vec2(colI, z * sz));
  tone = hash12(vec2(floor(colI) + seedOff, row));
  return 1.0 - smoothstep(g0, g1, min(min(tile.x, 1.0 - tile.x), min(tile.y, 1.0 - tile.y)));
}

float kyotoRoofMask(vec2 p, vec2 c, float halfW, float ridgeH, float lift, out float tileShade) {
  float dx = p.x - c.x, u = abs(dx) / max(halfW, 1e-4);
  float sori = lift * pow(clamp(u, 0.0, 1.05), 2.35);
  float topY = c.y + ridgeH * (1.0 - smoothstep(0.0, 1.0, u)) + sori * 0.65, botY = c.y - 0.009 + sori;
  float m = step(u, 1.05) * smoothstep(botY - 0.0035, botY + 0.0018, p.y) * smoothstep(topY + 0.0035, topY - 0.0025, p.y);
  tileShade = mix(0.32, 0.96, 0.5 + 0.5 * sin(dx * 190.0)) * mix(0.68, 1.18, clamp((p.y - botY) / max(topY - botY, 0.004), 0.0, 1.0));
  return m;
}

float neonKanjiGlyph(vec2 cellUv, float style) {
  vec2 q = cellUv - 0.5;
  float hTop = bar(q.y - 0.25, 0.035, 0.095) * bar(q.x, 0.28, 0.36);
  float hMid = bar(q.y + 0.01, 0.035, 0.090) * bar(q.x, 0.22, 0.30);
  float hBot = bar(q.y + 0.27, 0.035, 0.095) * bar(q.x, 0.30, 0.38);
  float vCtr = bar(q.x, 0.035, 0.095) * bar(q.y, 0.28, 0.36);
  float boxL = bar(abs(q.x) - 0.23, 0.030, 0.085) * bar(q.y, 0.20, 0.28);
  float diag = bar(q.x * 0.85 + q.y * 0.65, 0.035, 0.095) * (1.0 - smoothstep(0.24, 0.34, length(q)));
  float g0 = max(max(hTop, hBot), max(vCtr, hMid));
  float g1 = max(max(hTop, hBot), max(boxL, hMid));
  float g2 = max(max(hTop, vCtr), max(diag, hBot * 0.85));
  return (style < 0.5) ? g0 : ((style < 1.5) ? g1 : g2);
}

vec3 evalNeonBladeSign(vec2 uvL, float signSeed, vec3 neonCol, float t, out float mask, out float densOut) {
  vec2 inBox = step(vec2(0.0), uvL) * step(uvL, vec2(1.0));
  mask = inBox.x * inBox.y;
  if (mask < 0.5) { densOut = 0.0; return vec3(0.0); }

  float hum = 0.94 + 0.06 * sin(t * 2.1 + signSeed * 4.3);
  if (signSeed > 1.5 && signSeed < 2.5 && sin(t * 17.0) * sin(t * 7.3 + 1.1) > 0.92) hum *= 0.74;

  float edgeDist = min(min(uvL.x, 1.0 - uvL.x), min(uvL.y, 1.0 - uvL.y));
  float rimTube = bar(edgeDist - 0.070, 0.025, 0.065), innerFace = smoothstep(0.11, 0.15, edgeDist);
  float ySpan = clamp((uvL.y - 0.14) / 0.72, 0.0, 0.999), rowF = fract(ySpan * 3.0);
  float rowGap = smoothstep(0.06, 0.14, rowF) * smoothstep(0.94, 0.86, rowF);
  float glyphMask = neonKanjiGlyph(vec2(clamp((uvL.x - 0.16) / 0.68, 0.0, 1.0), rowF), mod(floor(ySpan * 3.0) + signSeed, 3.0)) * innerFace * rowGap;
  float tube = clamp(max(rimTube * 0.88, glyphMask), 0.0, 1.0);
  densOut = mix(0.20, 0.84, tube);
  return mix(vec3(0.050, 0.040, 0.052) + neonCol * (0.12 * innerFace), mix(neonCol, vec3(1.00, 0.96, 0.94), 0.36) * 1.24, tube) * hum;
}

vec3 evalMachiyaFacade(float side, float z, float y, float roofH, float bayId, float bayU, float t, out float densOut, out float matOut) {
  float bayRand = hash12(vec2(bayId + 3.1, side * 5.7 + 11.3));
  float bayRand2 = hash12(vec2(bayId * 2.3 + 7.4, side * 9.1));
  float flicker = 0.95 + 0.05 * sin(t * 2.5 + bayId * 1.9 + side);
  float plank = 0.80 + 0.20 * sin(z * 26.0 + bayId);
  vec3 col = vec3(0.112, 0.080, 0.072) * plank;
  float dens = 0.28 + 0.08 * plank;
  matOut = 0.60;

  if (y < 2.22) {
    float doorZone = smoothstep(0.07, 0.11, bayU) * smoothstep(0.93, 0.89, bayU) * smoothstep(0.42, 0.48, y) * smoothstep(2.08, 2.02, y);
    if (doorZone > 0.01) {
      vec2 duv = vec2((bayU - 0.09) / 0.82, (y - 0.45) / 1.60), glowC = (duv - vec2(0.50, 0.36)) * vec2(1.15, 1.30);
      float paperLum = 0.38 + 0.62 * exp(-dot(glowC, glowC) * 1.45);
      float interiorShadow = smoothstep(0.18, 0.05, length((duv - vec2(0.32 + 0.32 * bayRand, 0.30)) * vec2(1.6, 0.9))) * 0.36;
      vec3 shojiWarm = mix(vec3(0.58, 0.24, 0.10), vec3(1.02, 0.72, 0.34), clamp(paperLum - interiorShadow, 0.0, 1.0)) * flicker;

      if (mod(bayId + (side > 0.0 ? 1.0 : 0.0), 2.0) < 0.5) {
        vec2 gCell = fract(duv * vec2(4.0, 3.0));
        float gridBar = clamp(max(edgeBar(gCell.x, 0.08, 0.14), edgeBar(gCell.y, 0.09, 0.15)), 0.0, 1.0);
        vec3 doorCol = mix(shojiWarm, vec3(0.085, 0.058, 0.048), gridBar * 0.90);
        float doorDens = mix(0.62 + 0.20 * paperLum, 0.24, gridBar);

        float norenSway = sin(t * 1.35 + z * 0.9 + duv.x * 3.1) * 0.025 * (1.0 - smoothstep(0.60, 0.98, duv.y));
        float norenBot = 0.58 + 0.03 * sin((duv.x + norenSway) * 9.4);
        float inNoren = smoothstep(norenBot - 0.02, norenBot + 0.02, duv.y) * smoothstep(0.99, 0.95, duv.y)
                      * smoothstep(0.05, 0.09, duv.x) * smoothstep(0.95, 0.91, duv.x);
        float flapU = fract((duv.x - 0.07 + norenSway) * 3.5);
        float norenMask = inNoren * (1.0 - edgeBar(flapU, 0.03, 0.075) * 0.92);
        if (norenMask > 0.01) {
          float crestDist = length((vec2(flapU, (duv.y - norenBot) / max(0.98 - norenBot, 0.1)) - vec2(0.5, 0.52)) * vec2(1.0, 1.3));
          float kamonRing = bar(crestDist - 0.16, 0.02, 0.07);
          vec3 norenBase = (bayRand > 0.45) ? vec3(0.11, 0.17, 0.26) : vec3(0.32, 0.10, 0.12);
          doorCol = mix(doorCol, mix(norenBase, vec3(0.86, 0.76, 0.60), kamonRing * 0.72), norenMask);
          doorDens = mix(doorDens, 0.36 + kamonRing * 0.36, norenMask);
        }
        col = mix(col, doorCol, doorZone);
        dens = mix(dens, doorDens, doorZone);
      } else {
        float lattice = clamp(max(edgeBar(fract(duv.x * 11.0), 0.16, 0.28) * 0.88, bar(duv.y - 0.48, 0.04, 0.08)), 0.0, 1.0);
        col = mix(col, mix(shojiWarm * 0.92, vec3(0.095, 0.064, 0.052), lattice), doorZone);
        dens = mix(dens, mix(0.68, 0.26, lattice), doorZone);
      }
    }
    float wainscot = smoothstep(0.46, 0.40, y);
    if (wainscot > 0.01) col = mix(col, vec3(0.11, 0.092, 0.085) * (0.84 + 0.16 * vnoise2(vec2(z * 6.0, y * 9.0))), wainscot * 0.85);
    col *= mix(0.56, 1.0, smoothstep(2.22, 1.72, y));
  } else {
    vec3 shikkuiPlaster = vec3(0.285, 0.242, 0.218) * (0.90 + 0.10 * vnoise2(vec2(z * 4.2, y * 4.2)));
    col = mix(vec3(0.185, 0.128, 0.102) * plank, shikkuiPlaster, 0.68);
    dens = 0.32 + 0.06 * vnoise2(vec2(z * 5.0, y * 5.0));

    float winTop = min(roofH - 0.32, 3.92);
    float win2f = smoothstep(0.14, 0.18, bayU) * smoothstep(0.86, 0.82, bayU) * smoothstep(2.74, 2.80, y) * smoothstep(winTop + 0.04, winTop - 0.02, y);
    if (win2f > 0.01) {
      vec2 wuv = vec2((bayU - 0.16) / 0.68, clamp((y - 2.77) / max(winTop - 2.77, 0.3), 0.0, 1.0));
      vec2 gCell2 = fract(wuv * vec2(4.0, 2.0));
      float bar2 = clamp(max(edgeBar(gCell2.x, 0.08, 0.14), edgeBar(gCell2.y, 0.10, 0.16)), 0.0, 1.0);
      float railing = clamp(max(bar(wuv.y - 0.32, 0.035, 0.065), step(wuv.y, 0.32) * bar(fract(wuv.x * 9.0) - 0.5, 0.14, 0.24) * 0.85), 0.0, 1.0);
      vec3 paneCol; float paneDens;
      if (bayRand2 > 0.32) {
        vec2 wC = (wuv - vec2(0.5, 0.45)) * 1.3;
        float lum2 = 0.45 + 0.55 * exp(-dot(wC, wC));
        vec3 warm2 = (bayRand > 0.68) ? mix(vec3(0.62, 0.24, 0.22), vec3(0.98, 0.64, 0.42), lum2)
                                      : mix(vec3(0.56, 0.26, 0.11), vec3(0.96, 0.68, 0.34), lum2);
        paneCol = mix(warm2 * flicker * 0.88, vec3(0.085, 0.060, 0.052), max(bar2 * 0.88, railing * 0.92));
        paneDens = mix(0.56 + 0.22 * lum2, 0.24, max(bar2, railing));
      } else {
        float mushiko = bar(fract(wuv.x * 7.0) - 0.5, 0.14, 0.24);
        paneCol = mix(vec3(0.095, 0.098, 0.135), vec3(0.055, 0.044, 0.042), max(mushiko * 0.85, railing));
        paneDens = mix(0.28, 0.20, max(mushiko, railing));
      }
      col = mix(col, paneCol, win2f);
      dens = mix(dens, paneDens, win2f);
    }
    col *= mix(0.52, 1.0, smoothstep(roofH, roofH - 0.55, y));
  }

  float timberFrame = clamp(max(
    max(edgeBar(bayU, 0.045, 0.075), bar(bayU - 0.52, 0.028, 0.052) * step(2.22, y) * 0.75),
    max(bar(y - 2.12, 0.045, 0.085), max(bar(y - 2.56, 0.040, 0.078), bar(y - (roofH - 0.14), 0.045, 0.082)))), 0.0, 1.0);
  col = mix(col, vec3(0.068, 0.048, 0.042), timberFrame * 0.88);
  dens = mix(dens, 0.24, timberFrame * 0.72);

  vec2 dR = vec2((z - 4.25) * 0.68, (y - 3.12) * 0.85);
  vec2 dC = vec2((z - 5.85) * 0.65, (y - 3.04) * 0.85);
  vec2 dK = vec2((z - 8.75) * 0.72, (y - 2.78) * 0.90);
  float nearRose = step(side, 0.0) * exp(-dot(dR, dR)), nearCyan = step(0.0, side) * exp(-dot(dC, dC)), nearCoral = step(side, 0.0) * exp(-dot(dK, dK));
  col += vec3(0.56, 0.10, 0.26) * nearRose * 0.52 + vec3(0.06, 0.44, 0.50) * nearCyan * 0.48 + vec3(0.50, 0.18, 0.06) * nearCoral * 0.40;
  col += vec3(0.32, 0.15, 0.055) * exp(-pow((y - 1.92) * 1.45, 2.0)) * (0.45 + 0.55 * pow(0.5 + 0.5 * cos(z * 2.45 + (side > 0.0 ? 1.2 : 0.0)), 2.0));
  col += vec3(0.22, 0.20, 0.24) * smoothstep(0.62, 0.95, vnoise2(vec2(z * 14.0, y * 1.8 - t * 0.45))) * 0.06;

  densOut = clamp(dens + (nearRose + nearCyan) * 0.16, 0.16, 0.88);
  return col;
}

float rainLayer(vec2 uv, float scaleX, float scaleY, float speed, float seed, float t) {
  vec2 g = vec2((uv.x + uv.y * 0.17) * scaleX, uv.y * scaleY + t * speed), cell = floor(g), f = fract(g);
  if (hash12(cell + vec2(seed * 17.3, seed * 31.7)) < 0.70) return 0.0;
  float xOff = 0.18 + 0.64 * hash12(cell + vec2(9.1, seed * 11.4));
  return bar(f.x - xOff, 0.014, 0.080) * smoothstep(0.02, 0.26, f.y) * smoothstep(0.98, 0.36, f.y) * (0.45 + 0.55 * hash12(cell + vec2(3.7, 21.9)));
}

void main() {
  vec2 uv = screenUv(0.08);
  float t = uTime;
  int z0 = loopZero();

  vec3 ro = vec3(0.0, 1.42, -0.25);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(-0.02, 2.26, 10.50), uv, 1.24, cam);
  float horizonY = -0.097;

  // 1. Night sky, veiled moon, Higashiyama hills & 5-tier Yasaka Pagoda
  float skyH = clamp((uv.y - horizonY) / (0.52 - horizonY), 0.0, 1.0);
  vec3 col = mix(mix(vec3(0.36, 0.21, 0.175), vec3(0.145, 0.135, 0.210), smoothstep(0.0, 0.45, skyH)), vec3(0.072, 0.072, 0.128), smoothstep(0.42, 1.0, skyH));
  vec2 cloudDrift = vec2(t * 0.016, -t * 0.004);
  float cloudA = fbm2(uv * vec2(2.6, 4.2) + cloudDrift), cloudB = fbm2(uv * vec2(4.8, 7.2) - cloudDrift * 0.7 + vec2(4.1, 2.7));
  float moonDist = length((uv - vec2(0.11, 0.34)) * vec2(0.86, 1.0));
  float moonHalo = exp(-moonDist * moonDist * 4.6) * (0.60 + 0.40 * cloudA), moonDisc = smoothstep(0.048, 0.016, moonDist) * (0.58 + 0.42 * cloudA);
  col += vec3(0.30, 0.32, 0.40) * moonHalo * smoothstep(horizonY, horizonY + 0.20, uv.y) + vec3(0.70, 0.68, 0.60) * moonDisc
       + mix(vec3(0.12, 0.105, 0.148), vec3(0.22, 0.175, 0.165), 1.0 - skyH) * smoothstep(0.30, 0.78, cloudA * 0.65 + cloudB * 0.35);

  vec3 viewN = vec3(0.0, 0.0, 1.0);
  float tBest = 80.0, metaMat = 0.05;
  float asciiDens = clamp(0.15 + cloudA * 0.20 + moonHalo * 0.34 + moonDisc * 0.42, 0.10, 0.66);

  float farRidge = horizonY + 0.23 + 0.068 * sin(uv.x * 2.5 + 0.8) + 0.036 * fbm2(vec2(uv.x * 4.2, 1.7));
  if (uv.y < farRidge && uv.y >= horizonY - 0.02) {
    float hNorm = clamp((farRidge - uv.y) / 0.26, 0.0, 1.0), crestRim = smoothstep(0.024, 0.0, farRidge - uv.y);
    vec3 ridgeCol = mix(vec3(0.195, 0.168, 0.215), vec3(0.105, 0.090, 0.115), hNorm) + vec3(0.28, 0.28, 0.34) * crestRim * 0.65;
    col = mix(vec3(0.34, 0.21, 0.165), ridgeCol, 0.26 + 0.68 * smoothstep(0.0, 0.38, (uv.y - horizonY) / 0.25));
    tBest = 46.0; metaMat = 0.42; asciiDens = 0.28 + 0.16 * hNorm + crestRim * 0.18;
  }

  float midRidge = horizonY + 0.14 + 0.044 * sin(uv.x * 3.8 - 0.9) + 0.024 * fbm2(vec2(uv.x * 6.5, 4.3));
  if (uv.y < midRidge && uv.y >= horizonY - 0.02) {
    float hNorm = clamp((midRidge - uv.y) / 0.16, 0.0, 1.0);
    float townGlow = exp(-pow(uv.x + 0.01, 2.0) * 5.2) * (1.0 - hNorm * 0.65) * 0.78;
    col = mix(col, mix(vec3(0.15, 0.12, 0.138), vec3(0.088, 0.072, 0.082), hNorm) + vec3(0.84, 0.40, 0.19) * townGlow, 0.90);
    tBest = 34.0; metaMat = 0.46; asciiDens = 0.34 + 0.14 * hNorm + townGlow * 0.24;
  }

  vec2 dpHalo = (uv - vec2(-0.015, horizonY + 0.18)) * vec2(3.5, 2.4);
  float pagHalo = exp(-dot(dpHalo, dpHalo));
  col += vec3(0.62, 0.34, 0.19) * pagHalo * smoothstep(horizonY - 0.04, horizonY + 0.04, uv.y);

  vec2 pagBase = vec2(-0.015, horizonY + 0.015);
  if (abs(uv.x - pagBase.x) < 0.22 && uv.y >= horizonY - 0.01 && uv.y < 0.48) {
    float pagMask = 0.0, pagRoof = 0.0, pagTrim = 0.0, pagWin = 0.0, dxP = uv.x - pagBase.x;
    for (int tier = z0; tier < 5; tier++) {
      float ft = float(tier), tierY = pagBase.y + 0.052 + ft * 0.058, halfW = 0.130 - ft * 0.014, wallW = halfW * 0.56;
      pagMask = max(pagMask, step(abs(dxP), wallW) * inRange(uv.y, tierY - 0.052, tierY));
      pagTrim = max(pagTrim, step(abs(dxP), wallW * 0.96) * smoothstep(tierY - 0.017, tierY - 0.012, uv.y) * smoothstep(tierY - 0.002, tierY - 0.006, uv.y));
      float dyW = uv.y - (tierY - 0.026);
      float wC = bar(dxP, 0.003, 0.012) * bar(dyW, 0.004, 0.014);
      float wS = max(bar(dxP + wallW * 0.42, 0.003, 0.010), bar(dxP - wallW * 0.42, 0.003, 0.010)) * bar(dyW, 0.004, 0.012);
      pagWin = max(pagWin, max(wC, wS) * (0.80 + 0.20 * sin(t * 1.3 + ft * 2.1)));
      float tSh, rM = kyotoRoofMask(uv, vec2(pagBase.x, tierY), halfW, 0.028 - ft * 0.0015, 0.021, tSh);
      if (rM > 0.01) { pagMask = max(pagMask, rM); pagRoof = max(pagRoof, tSh * rM); }
    }
    float spireY = pagBase.y + 0.336;
    float pagSpire = max(bar(dxP, 0.0010, 0.0048) * inRange(uv.y, spireY, spireY + 0.102),
                         bar(dxP, 0.0025, 0.0110) * inRange(uv.y, spireY + 0.016, spireY + 0.074) * step(0.40, fract((uv.y - spireY) * 140.0)));
    pagMask = max(pagMask, pagSpire);
    if (pagMask > 0.01) {
      vec3 pagCol = mix(mix(mix(vec3(0.115, 0.090, 0.108), vec3(0.46, 0.36, 0.31), pagRoof * 0.88), vec3(0.84, 0.74, 0.64), pagTrim * 0.82), vec3(0.76, 0.66, 0.56), pagSpire * 0.72)
                  + vec3(1.28, 0.82, 0.32) * pagWin * 1.05;
      col = mix(col, mix(vec3(0.36, 0.22, 0.155), pagCol, 0.42 + 0.58 * smoothstep(horizonY, horizonY + 0.13, uv.y)), pagMask * 0.96);
      tBest = 24.0; metaMat = 0.58; viewN = normalize(vec3(dxP * 3.5, 0.38, 0.82));
      asciiDens = mix(asciiDens, 0.52 + pagRoof * 0.28 + pagTrim * 0.24 + pagSpire * 0.28 + pagWin * 0.36, pagMask);
    }
  }

  if (rd.z > 0.05) {
    float tEnd = (16.5 - ro.z) / rd.z;
    vec3 pEnd = ro + rd * tEnd;
    if (abs(pEnd.x) < ALLEY_W + 0.2 && pEnd.y >= 0.0 && pEnd.y < 3.4) {
      if (pEnd.y < 1.15) {
        float tread = smoothstep(0.18, 0.35, fract(pEnd.y * 5.5));
        vec3 stCol = mix(vec3(0.11, 0.088, 0.084), vec3(0.24, 0.185, 0.155), tread) + vec3(0.36, 0.19, 0.095) * exp(-pEnd.x * pEnd.x * 0.65) * 0.55;
        col = mix(col, stCol, 0.88); tBest = tEnd; metaMat = 0.54; viewN = normalize(vec3(0.0, 0.45, 0.88)); asciiDens = 0.36 + tread * 0.22;
      }
      float posts = max(bar(pEnd.x + 1.05, 0.05, 0.11), bar(pEnd.x - 1.05, 0.05, 0.11)) * inRange(pEnd.y, 0.95, 2.75);
      float beams = max(bar(pEnd.y - 2.38, 0.03, 0.08) * step(abs(pEnd.x), 1.32), bar(pEnd.y - (2.74 + 0.06 * pEnd.x * pEnd.x), 0.04, 0.10) * step(abs(pEnd.x), 1.54));
      float torii = clamp(max(posts, beams), 0.0, 1.0);
      if (torii > 0.01) {
        col = mix(col, mix(vec3(0.36, 0.11, 0.095), vec3(0.54, 0.18, 0.13), smoothstep(1.0, 2.8, pEnd.y)), torii * 0.82);
        tBest = min(tBest, tEnd - 0.1); metaMat = 0.60; asciiDens = max(asciiDens, 0.54 * torii);
      }
    }
  }

  // 2. Overhead sagging power wires
  if (uv.y > horizonY + 0.05 && abs(uv.x) < 0.65) {
    for (int w = z0; w < 4; w++) {
      float fw = float(w), wz = 3.2 + fw * 2.55, tW = (wz - ro.z) / max(rd.z, 0.05);
      if (tW > 0.5 && tW < tBest) {
        vec3 pw = ro + rd * tW;
        if (abs(pw.x) < ALLEY_W + 0.1) {
          float wireY = 3.85 + 0.18 * sin(fw * 1.7) + pw.x * ((w == 1 || w == 3) ? -0.09 : 0.08) - (0.24 + 0.07 * sin(fw * 2.1)) * (1.0 - (pw.x * pw.x) / (ALLEY_W * ALLEY_W));
          float wTh = 0.016 + 0.0028 * wz, wireM = bar(pw.y - wireY, wTh * 0.28, wTh);
          if (wireM > 0.01) {
            vec3 wireCol = vec3(0.28, 0.26, 0.34) + mix(vec3(0.65, 0.48, 0.34), (pw.x < 0.0) ? vec3(0.98, 0.38, 0.62) : vec3(0.28, 0.92, 1.00), 0.60) * smoothstep(0.88, 0.98, sin(pw.x * 16.0 + fw * 3.1)) * 0.55;
            col = mix(col, wireCol, wireM * 0.88); tBest = tW; metaMat = 0.56; asciiDens = max(asciiDens, 0.50 * wireM);
          }
        }
      }
    }
  }

  // 3. Rain-slicked flagstone & cobblestone alley floor
  if (rd.y < -0.002) {
    float tG = -ro.y / rd.y;
    vec3 pG = ro + rd * tG;
    if (tG > 0.5 && tG < tBest && pG.z > 0.8 && pG.z < 16.8 && abs(pG.x) <= ALLEY_W + 0.12) {
      float gx = pG.x, gz = pG.z, ax = abs(gx), depthFade = exp(-gz * 0.095);
      float isCenter = smoothstep(0.86, 0.78, ax), isCurb = smoothstep(2.18, 2.26, ax), gutter = exp(-pow((ax - 2.16) * 18.0, 2.0));
      float cTone, sTone;
      float cGrout = tileLayer(gx, gz, 1.45, 1.35, 0.025, 0.060, 0.0, cTone);
      float sGrout = tileLayer(gx, gz, 3.80, 3.60, 0.040, 0.100, 19.0, sTone);
      float grout = mix(sGrout, cGrout, isCenter), stoneGrain = vnoise2(vec2(gx * 4.8, gz * 4.8));
      float puddleMask = smoothstep(0.34, 0.68, fbm2(vec2(gx * 0.65, gz * 0.35)));

      vec3 wetStone = mix(mix(vec3(0.095, 0.082, 0.092), vec3(0.195, 0.162, 0.160), mix(sTone, cTone, isCenter) * 0.55 + stoneGrain * 0.45),
                          vec3(0.225, 0.188, 0.172), isCenter * 0.30 + isCurb * 0.34)
                    * (1.0 - grout * 0.54 * depthFade) * (1.0 - gutter * 0.55);

      float ripWave = 0.0, ripRing = 0.0;
      for (int r = z0; r < 8; r++) {
        float fr = float(r), ph = t * (0.46 + 0.065 * fr) + fr * 0.291, life = fract(ph), cycle = floor(ph);
        vec2 rPos = vec2((hash12(vec2(cycle, fr * 6.7 + 1.1)) - 0.5) * 3.8, 2.1 + hash12(vec2(cycle + 11.3, fr * 4.9)) * 9.8);
        float dR = length(vec2(gx, gz) - rPos), rad = life * 0.56;
        float ring = exp(-pow((dR - rad) * 14.5, 2.0)) * (1.0 - life) * smoothstep(0.0, 0.10, life);
        ripWave += sin((dR - rad) * 34.0) * ring;
        ripRing += ring;
      }

      float rx = gx + ripWave * 0.095 + (stoneGrain - 0.5) * 0.045;
      float shimmer = 0.78 + 0.22 * sin(gz * 7.5 - t * 2.5 + ripWave * 5.0);
      float wetGloss = mix(0.55, 1.08, puddleMask) * mix(0.45, 1.0, smoothstep(1.8, 9.5, gz));
      float lanW = 0.68 + gz * 0.045;
      vec3 warmRef = vec3(1.12, 0.58, 0.20) * (exp(-pow((rx + 2.05) / lanW, 2.0)) * (0.62 + 0.38 * sin(gz * 1.95) * sin(gz * 1.95))
                   + exp(-pow((rx - 2.05) / lanW, 2.0)) * (0.62 + 0.38 * cos(gz * 1.85) * cos(gz * 1.85))) * shimmer * 0.88
                   + vec3(0.68, 0.40, 0.22) * exp(-pow((rx + 0.04) / (0.72 + gz * 0.04), 2.0)) * smoothstep(2.0, 11.5, gz) * 0.44;
      float refRose = exp(-pow((rx + 1.48) / (0.48 + gz * 0.032), 2.0)) * smoothstep(1.6, 4.4, gz) * smoothstep(10.5, 4.4, gz) * (0.78 + 0.22 * sin(gz * 9.0 - t * 2.8));
      float refCyan = exp(-pow((rx - 1.42) / (0.50 + gz * 0.034), 2.0)) * smoothstep(2.2, 5.8, gz) * smoothstep(12.2, 5.8, gz) * (0.78 + 0.22 * cos(gz * 8.4 - t * 2.4));
      float refCoral = exp(-pow((rx + 1.55) / 0.56, 2.0)) * smoothstep(4.5, 8.6, gz) * smoothstep(14.0, 8.6, gz);
      float refViolet = exp(-pow((rx - 1.52) / 0.56, 2.0)) * smoothstep(6.5, 10.6, gz) * smoothstep(15.5, 10.6, gz);
      vec3 neonRef = vec3(1.24, 0.24, 0.58) * refRose * 1.05 + vec3(0.16, 1.02, 1.12) * refCyan * 1.00
                   + vec3(1.12, 0.40, 0.16) * refCoral * 0.54 + vec3(0.62, 0.38, 1.16) * refViolet * 0.46;

      vec3 totalRef = (warmRef * 1.08 + neonRef) * wetGloss;
      vec3 groundCol = wetStone + vec3(0.19, 0.18, 0.25) * mix(0.32, 0.78, puddleMask) * smoothstep(1.8, 12.0, gz) * 0.54 + totalRef;
      vec3 ringCol = mix(vec3(0.84, 0.78, 0.76), normalize(totalRef + vec3(0.05)) * 1.24, clamp(length(totalRef) * 0.9, 0.0, 1.0));
      groundCol += ringCol * ripRing * 1.12 * depthFade + (vec3(0.55, 0.32, 0.16) + neonRef * 0.45) * gutter * 0.45 * depthFade;
      col = mix(groundCol, vec3(0.24, 0.155, 0.135), expFog(gz, 5.2, 0.085) * 0.58);
      tBest = tG; metaMat = 0.24; viewN = normalize(vec3(ripWave * 0.30, 0.94, 0.18));
      asciiDens = clamp(0.20 + length(totalRef) * 0.52 + ripRing * 0.58 + grout * 0.10, 0.16, 0.92);
    }
  }

  // 4. Left & right 3D receding machiya facades + projecting kawara eaves
  for (int s = z0; s < 2; s++) {
    float side = (s == 0) ? -1.0 : 1.0;
    if (rd.x * side > 1e-4) {
      float tW = (side * ALLEY_W - ro.x) / rd.x;
      if (tW > 0.4 && tW < tBest) {
        vec3 pw = ro + rd * tW;
        if (pw.z >= 1.2 && pw.z <= 16.4 && pw.y >= 0.0) {
          float bayPos = (pw.z - 1.2) / 2.45, bayId = floor(bayPos), roofH = bayRoofH(bayId, side);
          if (pw.y <= roofH) {
            float fDens, fMat;
            vec3 fCol = evalMachiyaFacade(side, pw.z, pw.y, roofH, bayId, fract(bayPos), t, fDens, fMat);
            col = mix(fCol, vec3(0.24, 0.155, 0.135), expFog(pw.z, 4.8, 0.072) * 0.62);
            tBest = tW; metaMat = fMat; viewN = normalize(vec3(-side * 0.92, 0.08, 0.36)); asciiDens = fDens;
          }
        }
      }
    }

    vec3 nHis = normalize(vec3(-side * 0.72, 1.0, 0.0));
    float denH = dot(rd, nHis);
    if (abs(denH) > 1e-4) {
      float tH = dot(vec3(side * (ALLEY_W - 0.52), 2.18, 0.0) - ro, nHis) / denH;
      if (tH > 0.4 && tH < tBest) {
        vec3 ph = ro + rd * tH;
        float ax = abs(ph.x);
        if (ph.x * side > 0.0 && ph.z >= 1.2 && ph.z <= 16.3 && ax >= ALLEY_W - 0.52 && ax <= ALLEY_W + 0.04) {
          float tileRib = 0.5 + 0.5 * sin(ph.z * 20.0), edgeLip = smoothstep(ALLEY_W - 0.44, ALLEY_W - 0.52, ax);
          vec3 roofCol = (denH > 0.0)
            ? (vec3(0.10, 0.070, 0.058) * (0.72 + 0.28 * sin(ph.z * 16.0)) + vec3(0.32, 0.15, 0.06) * (0.4 + 0.6 * edgeLip))
            : (mix(vec3(0.095, 0.085, 0.105), vec3(0.28, 0.24, 0.25), tileRib * 0.80)
               + vec3(0.75, 0.16, 0.38) * step(side, 0.0) * exp(-pow((ph.z - 4.25) * 0.70, 2.0)) * 0.65
               + vec3(0.10, 0.64, 0.72) * step(0.0, side) * exp(-pow((ph.z - 5.85) * 0.65, 2.0)) * 0.60
               + vec3(0.36, 0.22, 0.14) * edgeLip * 0.55);
          col = mix(roofCol, vec3(0.24, 0.155, 0.135), expFog(ph.z, 4.8, 0.072) * 0.60);
          tBest = tH; metaMat = 0.62; viewN = normalize(denH > 0.0 ? -nHis : nHis);
          asciiDens = clamp(0.42 + tileRib * 0.28 + edgeLip * 0.18, 0.26, 0.84);
        }
      }
    }

    vec3 nTop = normalize(vec3(-side * 0.78, 1.0, 0.0));
    float denT = dot(rd, nTop);
    if (abs(denT) > 1e-4 && rd.x * side > 1e-4) {
      float zApprox = clamp(ro.z + rd.z * max((side * (ALLEY_W - 0.28) - ro.x) / rd.x, 1.2), 1.2, 16.2);
      float tT = dot(vec3(side * (ALLEY_W - 0.58), bayRoofH(floor((zApprox - 1.2) / 2.45), side) - 0.10, 0.0) - ro, nTop) / denT;
      if (tT > 0.4 && tT < tBest) {
        vec3 pt = ro + rd * tT;
        float axT = abs(pt.x);
        if (pt.x * side > 0.0 && pt.z >= 1.2 && pt.z <= 16.3 && axT >= ALLEY_W - 0.58 && axT <= ALLEY_W + 0.08) {
          float tileRibT = 0.5 + 0.5 * sin(pt.z * 18.0), rimT = smoothstep(ALLEY_W - 0.46, ALLEY_W - 0.58, axT);
          vec3 topCol = mix(vec3(0.085, 0.075, 0.095), vec3(0.24, 0.21, 0.24), tileRibT * 0.78) + vec3(0.32, 0.24, 0.20) * rimT * 0.60;
          col = mix(topCol, vec3(0.22, 0.15, 0.145), expFog(pt.z, 5.0, 0.070) * 0.58);
          tBest = tT; metaMat = 0.62; viewN = normalize(denT > 0.0 ? -nTop : nTop);
          asciiDens = clamp(0.40 + tileRibT * 0.26 + rimT * 0.20, 0.24, 0.82);
        }
      }
    }
  }

  // 5. Four 3D projecting neon blade signs
  vec3 neonHaloAcc = vec3(0.0);
  if (rd.z > 0.05) {
    for (int n = z0; n < 4; n++) {
      float sz = (n == 0) ? 4.25 : ((n == 1) ? 5.85 : ((n == 2) ? 8.75 : 10.90));
      float sSide = (n == 0 || n == 2) ? -1.0 : 1.0, wSign = (n < 2) ? 0.58 : 0.48, hSign = (n < 2) ? 1.06 : 0.84;
      float yBot = (n == 0) ? 2.58 : ((n == 1) ? 2.50 : ((n == 2) ? 2.34 : 2.26));
      vec3 nCol = (n == 0) ? vec3(1.28, 0.22, 0.56) : (n == 1) ? vec3(0.14, 1.06, 1.16) : (n == 2) ? vec3(1.24, 0.42, 0.16) : vec3(0.66, 0.40, 1.22);
      float tS = (sz - ro.z) / rd.z;
      if (tS > 0.5) {
        vec3 ps = ro + rd * tS;
        float xOuter = sSide * (ALLEY_W - 0.06), xInner = sSide * (ALLEY_W - 0.06 - wSign);
        float xMin = min(xOuter, xInner), xMax = max(xOuter, xInner);
        vec2 dHalo = (ps.xy - vec2(0.5 * (xMin + xMax), yBot + 0.5 * hSign)) / vec2(wSign * 1.45, hSign * 1.05);
        if (tS < tBest + 1.4) neonHaloAcc += nCol * exp(-dot(dHalo, dHalo) * 1.95) * (n < 2 ? 0.34 : 0.24) * exp(-sz * 0.04);
        if (tS < tBest) {
          float sMask, sDens;
          vec3 sCol = evalNeonBladeSign(vec2((ps.x - xMin) / max(xMax - xMin, 1e-4), (ps.y - yBot) / hSign), float(n), nCol, t, sMask, sDens);
          if (sMask > 0.5) {
            col = mix(sCol, vec3(0.24, 0.155, 0.14), expFog(sz, 5.0, 0.060) * 0.36);
            tBest = tS; metaMat = 0.66; viewN = vec3(0.0, 0.0, 1.0); asciiDens = sDens;
          } else {
            float brX = inRange(ps.x, min(xOuter, xOuter + sSide * 0.14), max(xOuter, xOuter + sSide * 0.14));
            float brY = clamp(bar(ps.y - (yBot + 0.18), 0.015, 0.045) + bar(ps.y - (yBot + hSign - 0.18), 0.015, 0.045), 0.0, 1.0);
            if (brX * brY > 0.5) { col = vec3(0.06, 0.05, 0.055); tBest = tS; metaMat = 0.60; asciiDens = 0.32; }
          }
        }
      }
    }
  }

  // 6. Eight swaying chochin paper lanterns
  vec3 lanternHaloAcc = vec3(0.0);
  if (rd.z > 0.05) {
    for (int i = z0; i < 8; i++) {
      float fi = float(i), lSide = (mod(fi, 2.0) < 0.5) ? -1.0 : 1.0;
      float lz = (lSide < 0.0 ? 2.65 : 3.35) + floor(fi * 0.5) * 2.55, lx = lSide * (ALLEY_W - 0.42);
      float sway = sin(t * 0.92 + fi * 1.7) * 0.044 + sin(t * 1.65 + fi * 2.9) * 0.012;
      vec2 rad = vec2(0.165, 0.275), center = vec2(lx + sway, 2.08 - rad.y);
      float tL = (lz - ro.z) / rd.z;
      if (tL > 0.5) {
        vec3 pl = ro + rd * tL;
        vec2 dl = pl.xy - center;
        float flick = 0.94 + 0.06 * sin(t * 3.1 + fi * 2.3), r2 = dot(dl * vec2(1.15, 0.95), dl * vec2(1.15, 0.95));
        if (tL < tBest + 0.9) lanternHaloAcc += vec3(1.00, 0.52, 0.19) * (exp(-r2 * 4.2) * 0.34 + exp(-r2 * 0.85) * 0.12) * flick * exp(-lz * 0.055);
        if (tL < tBest) {
          float cordM = bar(pl.x - mix(lx, center.x, clamp((2.18 - pl.y) / 0.14, 0.0, 1.0)), 0.004, 0.014) * inRange(pl.y, center.y + rad.y * 0.82, 2.18);
          vec2 q = dl / rad;
          float bodyM = smoothstep(1.06, 0.90, length(q)), maskL = max(bodyM, cordM);
          if (maskL > 0.02) {
            float caps = clamp(smoothstep(0.72, 0.80, q.y) * smoothstep(0.70, 0.52, abs(q.x)) + smoothstep(-0.72, -0.80, q.y) * smoothstep(0.64, 0.46, abs(q.x)), 0.0, 1.0) * bodyM;
            float core = exp(-dot(q * vec2(1.1, 0.85), q * vec2(1.1, 0.85)) * 1.45);
            vec3 edgePaper = (mod(fi, 3.0) < 1.5) ? vec3(0.98, 0.22, 0.11) : vec3(0.95, 0.52, 0.18);
            vec3 rice = mix(edgePaper, vec3(1.08, 0.88, 0.52), clamp(core * 1.18, 0.0, 1.0)) * (0.82 + 0.18 * smoothstep(0.15, 0.55, abs(sin(q.y * 18.0)))) * flick;
            vec3 lCol = mix(vec3(0.08, 0.055, 0.048), mix(rice, vec3(0.08, 0.055, 0.048), caps), bodyM);
            col = mix(col, mix(lCol, vec3(0.28, 0.17, 0.13), expFog(lz, 5.0, 0.055) * 0.35), maskL);
            tBest = tL; metaMat = 0.68; viewN = normalize(vec3(q.x * 0.7, q.y * 0.4, 0.85)); asciiDens = max(asciiDens, (0.86 - caps * 0.45) * maskL);
          }
        }
      }
    }
  }

  // 7a. Kasuga stone lantern (right curb)
  if (rd.z > 0.05) {
    float tToro = (3.55 - ro.z) / rd.z;
    if (tToro > 0.5 && tToro < tBest) {
      vec3 pt = ro + rd * tToro;
      float dx = pt.x - 1.74, dy = pt.y;
      if (abs(dx) < 0.45 && dy >= 0.0 && dy < 1.38) {
        float ped = bar(dx, 0.15, 0.18) * inRange(dy, 0.0, 0.16), post = bar(dx, 0.065, 0.085) * inRange(dy, 0.14, 0.66);
        float plat = bar(dx, 0.19, 0.22) * inRange(dy, 0.62, 0.74), chmb = bar(dx, 0.13, 0.16) * inRange(dy, 0.72, 1.00);
        float roofU = abs(dx) / 0.30, rTop = 1.00 + 0.22 * (1.0 - smoothstep(0.0, 1.0, roofU)) + 0.05 * roofU * roofU, rBot = 0.98 + 0.05 * roofU * roofU;
        float cap = step(roofU, 1.05) * smoothstep(rBot - 0.02, rBot + 0.01, dy) * smoothstep(rTop + 0.02, rTop - 0.01, dy);
        float sMask = clamp(max(max(ped, post), max(max(plat, chmb), max(cap, smoothstep(0.065, 0.025, length(vec2(dx, dy - 1.24)))))), 0.0, 1.0);
        float fDist = length(vec2(dx * 1.15, dy - 0.86)), fFlick = 0.90 + 0.10 * sin(t * 4.5 + 1.2);
        float fWin = bar(dx, 0.035, 0.095) * bar(dy - 0.86, 0.04, 0.11);
        lanternHaloAcc += vec3(1.02, 0.56, 0.20) * exp(-fDist * fDist * 6.5) * 0.28 * fFlick;
        if (sMask > 0.02) {
          vec3 sCol = mix(vec3(0.26, 0.225, 0.205) * (0.84 + 0.16 * vnoise2(pt.xy * 18.0)), vec3(0.16, 0.30, 0.16), cap * smoothstep(1.04, 1.18, dy) * 0.68)
                    + vec3(0.85, 0.45, 0.15) * exp(-fDist * fDist * 22.0) * 0.65 * fFlick;
          sCol = mix(sCol, mix(vec3(1.10, 0.62, 0.18), vec3(1.36, 1.16, 0.78), smoothstep(0.10, 0.015, fDist)) * fFlick, fWin * 0.95);
          col = mix(col, sCol, sMask); tBest = tToro; metaMat = 0.66; viewN = normalize(vec3(dx * 4.0, 0.22, 0.90)); asciiDens = max(asciiDens, (0.54 + fWin * 0.34) * sMask);
        }
      }
    }
  }

  // 7b. Swaying bamboo cluster (left foreground)
  if (rd.z > 0.05 && uv.x < -0.26) {
    float tBam = (2.45 - ro.z) / rd.z;
    if (tBam > 0.5 && tBam < tBest) {
      vec3 pb = ro + rd * tBam;
      if (pb.y >= 0.0 && pb.y < 3.6 && pb.x < -1.45 && pb.x > -2.75) {
        for (int b = z0; b < 4; b++) {
          float fb = float(b), hF = clamp(pb.y / 3.4, 0.0, 1.0);
          float bx = -2.02 - fb * 0.17 + (0.10 + 0.06 * sin(fb * 2.5)) * hF + sin(t * 0.68 + fb * 1.8) * 0.055 * hF * hF;
          float sw = mix(0.036, 0.020, hF), dB = abs(pb.x - bx), stalkM = smoothstep(sw + 0.010, sw * 0.42, dB);
          if (stalkM > 0.02) {
            float rim = smoothstep(-0.2, 1.0, (pb.x - bx) / max(sw, 1e-4));
            vec3 bamCol = (mix(vec3(0.075, 0.165, 0.120), vec3(0.18, 0.33, 0.21), rim * 0.78) + vec3(0.45, 0.18, 0.24) * rim * 0.42)
                        * (1.0 - bar(fract(pb.y * 2.6 + fb * 0.37) - 0.5, 0.01, 0.06) * 0.35);
            col = mix(col, bamCol, stalkM * 0.92); tBest = tBam; metaMat = 0.54; asciiDens = max(asciiDens, (0.48 + rim * 0.24) * stalkM);
          }
          float leafBand = smoothstep(0.24, 0.45, hF);
          if (leafBand > 0.01 && dB < 0.24) {
            vec2 lp = vec2((pb.x - bx) * 9.5, pb.y * 6.5 + fb * 2.7);
            float lm = smoothstep(0.38, 0.76, sin(lp.x * 2.2 + lp.y * 1.4 + sin(t * 0.9 + fb) * 0.4) * cos(lp.y * 2.4 - lp.x * 1.1)) * smoothstep(0.24, 0.03, dB) * leafBand;
            if (lm > 0.02) {
              col = mix(col, vec3(0.11, 0.25, 0.16) + vec3(0.28, 0.12, 0.14) * smoothstep(-0.2, 0.8, (pb.x - bx) * 4.0), lm * 0.74);
              tBest = min(tBest, tBam); asciiDens = max(asciiDens, 0.46 * lm);
            }
          }
        }
      }
    }
  }

  // 7c. Doorway steam, rain-mist halos, upper-left eave & upper-right Momiji maple
  vec2 steamUv = uv - vec2(-0.46, -0.02);
  float steamEnv = exp(-dot(steamUv * vec2(5.2, 4.0), steamUv * vec2(5.2, 4.0)));
  if (steamEnv > 0.02) {
    float sNoise = fbm2(vec2(steamUv.x * 11.0 + sin(t * 0.7 + steamUv.y * 8.0) * 0.6, steamUv.y * 9.0 - t * 0.48));
    col += vec3(0.95, 0.72, 0.54) * smoothstep(0.42, 0.80, sNoise) * steamEnv * 0.24;
  }
  col += (lanternHaloAcc * 1.15 + neonHaloAcc * 1.10) * smoothstep(horizonY - 0.06, horizonY + 0.05, uv.y);

  float eaveL = 0.46 + (uv.x + 0.58) * 0.28, topMaskL = smoothstep(eaveL - 0.008, eaveL + 0.004, uv.y) * step(uv.x, -0.28);
  if (topMaskL > 0.01) {
    float lip = smoothstep(0.022, 0.0, abs(uv.y - eaveL));
    col = mix(col, vec3(0.085, 0.062, 0.056) * (0.72 + 0.28 * sin(uv.x * 110.0)) + vec3(0.56, 0.22, 0.30) * lip, topMaskL * 0.95);
    tBest = 1.6; metaMat = 0.64; asciiDens = mix(asciiDens, 0.42 + lip * 0.36, topMaskL);
  }

  if (uv.x > 0.24 && uv.y > 0.22) {
    float branchY = 0.45 - (0.78 - uv.x) * 0.26 + 0.022 * sin(uv.x * 9.0) + sin(t * 0.75) * 0.008 * smoothstep(0.75, 0.26, uv.x);
    vec2 mUv = vec2((uv.x - 0.48) * 18.0, (uv.y - branchY) * 22.0);
    float mCluster = smoothstep(0.32, 0.76, sin(mUv.x * 1.9 + mUv.y * 1.1) * cos(mUv.y * 2.1 - mUv.x * 1.3))
                   * exp(-pow((uv.y - (branchY - 0.03)) * 12.0, 2.0)) * smoothstep(0.24, 0.42, uv.x);
    float momiji = clamp(max(bar(uv.y - branchY, 0.002, 0.008) * smoothstep(0.24, 0.38, uv.x), mCluster * 0.90), 0.0, 1.0);
    if (momiji > 0.02) {
      vec3 mCol = mix(vec3(0.11, 0.045, 0.052), vec3(0.46, 0.14, 0.14), mCluster) + vec3(0.10, 0.42, 0.48) * smoothstep(0.42, 0.26, uv.y) * 0.35;
      col = mix(col, mCol, momiji * 0.88); tBest = min(tBest, 1.8); metaMat = 0.56; asciiDens = max(asciiDens, 0.54 * momiji);
    }
  }

  // 8. Multi-depth slanted rain & vignette
  float rainTotal = (rainLayer(uv, 44.0, 7.6, 2.9, 1.0, t) * 0.38 + rainLayer(uv, 26.0, 5.0, 4.3, 2.0, t) * 0.66 + rainLayer(uv, 15.0, 3.3, 5.8, 3.0, t) * 0.82) * (1.0 - topMaskL * 0.92);
  if (rainTotal > 0.01) {
    vec3 rainTint = mix(vec3(0.78, 0.80, 0.88), vec3(1.24, 0.92, 0.54), clamp(length(lanternHaloAcc) * 2.4 + pagHalo * 0.55, 0.0, 1.0) * 0.72);
    rainTint = mix(rainTint, normalize(neonHaloAcc + vec3(0.05)) * 1.32, clamp(length(neonHaloAcc) * 2.8, 0.0, 1.0) * 0.68);
    col += rainTint * rainTotal * 0.78;
    if (rainTotal > 0.20) { viewN = normalize(vec3(0.92, -0.35, 0.2)); metaMat = 0.50; asciiDens = max(asciiDens, clamp(0.54 + rainTotal * 0.46, 0.0, 0.92)); }
  }

  col *= 1.0 - 0.16 * clamp(dot(uv * vec2(0.68, 0.88), uv * vec2(0.68, 0.88)), 0.0, 1.4);
  outColor = vec4(vibrantTone(col, 1.18), asciiDens);
  outMeta = packMeta(viewN, tBest, metaMat);
}
`;

/* ==========================================================================
   SCENE 6: 3D ENCHANTED TWILIGHT FAIRYTALE CASTLE & MIRROR LAKE (castle)
   ========================================================================== */

const FRAG_CASTLE = GLSL_COMMON + `
// Analytical 3D layered castle & twilight valley (ultra-fast D3D11 FXC & GPU driver PSO compile)
vec3 gMoonDir, gMoonRight, gMoonUp;
vec2 gCloudDrift;
float gCandleA, gCandleB, gCandleC, gBreeze;

float sq(float x) { return x * x; }
float n2Fast(vec2 p) { return vnoise2(p) * 0.66 + vnoise2(p * 2.07 + vec2(7.3, 4.1)) * 0.34; }

void initCastleInvariants(float t) {
  gMoonDir = normalize(vec3(-0.38, 0.335, 1.37));
  gMoonRight = normalize(cross(vec3(0.0, 1.0, 0.0), gMoonDir));
  gMoonUp = cross(gMoonDir, gMoonRight);
  gCloudDrift = vec2(t * 0.012, -t * 0.0025);
  gCandleA = 0.91 + 0.09 * sin(t * 3.7 + 0.5) * sin(t * 2.1 + 1.3);
  gCandleB = 0.91 + 0.09 * sin(t * 4.2 + 2.4) * cos(t * 2.5 + 0.8);
  gCandleC = 0.93 + 0.07 * sin(t * 3.0 + 4.1);
  gBreeze = sin(t * 0.72) * 0.013 + sin(t * 1.35) * 0.004;
}

const vec4 CASTLE_BOX_C[4] = vec4[4](
  vec4(2.86, 2.58, 5.14, 1.0), vec4(2.26, 2.68, 4.69, 1.0),
  vec4(4.36, 2.94, 5.03, 1.0), vec4(1.64, 3.08, 5.39, 0.0)
);
const vec2 CASTLE_BOX_S[4] = vec2[4](
  vec2(1.54, 0.62), vec2(0.60, 0.66), vec2(0.45, 0.66), vec2(0.48, 0.30)
);
const vec3 TURRET_BASE[10] = vec3[10](
  vec3(1.68, 3.90, 5.22), vec3(2.84, 3.90, 5.22), vec3(1.16, 1.98, 5.50), vec3(3.16, 1.96, 4.88), vec3(3.20, 2.84, 6.14),
  vec3(2.76, 5.62, 6.00), vec3(3.64, 5.62, 6.00), vec3(4.14, 4.46, 6.62), vec3(4.94, 2.66, 6.26), vec3(7.06, 0.32, 5.55)
);
const vec4 TURRET_SIZE[10] = vec4[10](
  vec4(0.15, 0.88, 0.70, 0.16), vec4(0.14, 0.86, 0.68, 0.15), vec4(0.36, 1.96, 1.46, 0.30), vec4(0.37, 1.72, 0.00, 0.00), vec4(0.50, 3.04, 1.88, 0.36),
  vec4(0.15, 0.44, 0.68, 0.14), vec4(0.15, 0.44, 0.68, 0.14), vec4(0.21, 1.48, 1.12, 0.22), vec4(0.28, 1.62, 1.24, 0.24), vec4(0.36, 2.98, 0.00, 0.00)
);
// xy = center (x<0 encodes row/mirror mode), zw = halfSz
const vec4 WIN_GEOM[12] = vec4[12](
  vec4(2.28, 4.26, 0.26, 0.42), vec4(-1.0, 3.50, 0.078, 0.17), vec4(-2.0, 2.62, 0.10, 0.28),
  vec4(1.16, 3.56, 0.085, 0.18), vec4(1.16, 2.78, 0.075, 0.16), vec4(-4.0, 5.62, 0.080, 0.17),
  vec4(3.20, 4.82, 0.10, 0.26), vec4(-3.0, 3.78, 0.082, 0.19), vec4(4.36, 2.80, 0.22, 0.34),
  vec4(4.96, 3.72, 0.08, 0.18), vec4(3.16, 3.02, 0.065, 0.15), vec4(7.04, 2.66, 0.07, 0.16)
);
// x=tracery, y=zMax, z=flickScale, w=candleIdx (0=A, 1=B, 2=C)
const vec4 WIN_META[12] = vec4[12](
  vec4(1.0, 9.00, 1.00, 0.0), vec4(0.0, 5.45, 1.00, 1.0), vec4(1.0, 5.25, 1.00, 0.0),
  vec4(0.0, 9.00, 1.00, 2.0), vec4(0.0, 9.00, 1.00, 1.0), vec4(0.0, 9.00, 1.00, 1.0),
  vec4(1.0, 9.00, 1.00, 0.0), vec4(0.0, 9.00, 1.00, 2.0), vec4(0.0, 9.00, 1.20, 0.0),
  vec4(0.0, 9.00, 1.00, 1.0), vec4(0.0, 4.92, 1.00, 2.0), vec4(0.0, 9.00, 1.00, 1.0)
);
const vec4 FG_PINE_GEOM[4] = vec4[4](
  vec4(-0.66, -0.45, 0.64, 0.16), vec4(-0.52, -0.38, 0.40, 0.10),
  vec4(0.73, -0.38, 0.52, 0.10), vec4(0.81, -0.42, 0.62, 0.13)
);
const vec2 FG_PINE_META[4] = vec2[4](vec2(1.1, 1.0), vec2(0.8, 1.0), vec2(0.9, -1.0), vec2(1.1, -1.0));

// Analytical front-surface depth-tested castle hit (cylinders, witch-hat spires, gables, viaduct, cliff & waterfall)
// matId: 1=mossy cliff, 2=stone masonry, 3=blue-slate roof, 4=finial, 6=cascading waterfall
void traceCastleAnalytical(vec3 ro, vec3 rd, out float hitDist, out float matId, out vec3 hitP, out vec3 hitN) {
  hitDist = 99.0; matId = 0.0; hitP = ro; hitN = vec3(0.0, 0.0, -1.0);
  if (rd.z < 0.05) return;
  float invZ = 1.0 / rd.z;
  vec3 pMid = ro + rd * ((5.60 - ro.z) * invZ);
  if (pMid.x < -0.20 || pMid.x > 8.60 || pMid.y < -0.50 || pMid.y > 8.80) return;

  int z0 = loopZero();

  // 1. Rugged mossy cliff promontory (z ~ 4.4..5.6, carved clear behind 3 viaduct arches x=4.5..6.8)
  float tCliff = (5.05 - ro.z) * invZ;
  vec3 pc = ro + rd * tCliff;
  float cliffTop = 2.26 + 0.14 * sin(pc.x * 2.1 + 0.4) + 0.08 * sin(pc.x * 5.3);
  float leftMask = smoothstep(0.45, 1.05, pc.x) * smoothstep(4.52, 4.18, pc.x) * step(-0.20, pc.y) * step(pc.y, cliffTop);
  float rightMask = smoothstep(6.72, 7.12, pc.x) * smoothstep(8.35, 7.95, pc.x) * step(-0.20, pc.y) * step(pc.y, 1.52 + 0.14 * sin(pc.x * 3.1));
  if (leftMask > 0.35 || rightMask > 0.35) {
    float cragN = vnoise2(vec2(pc.x * 1.9, pc.y * 1.4));
    float bulge = (leftMask > 0.35 ? sin(clamp((pc.x - 0.55) / 3.9, 0.0, 1.0) * PI) : 0.72) * (0.85 + 0.35 * cragN);
    hitDist = tCliff - bulge * 0.78; matId = 1.0;
    hitP = vec3(pc.x, pc.y, 5.25 - bulge * 0.75);
    hitN = normalize(vec3((pc.x - 2.6) * 0.16 + (cragN - 0.5) * 0.65, 0.22 + smoothstep(cliffTop - 0.48, cliffTop, pc.y) * 0.72, -0.86));
  }

  // 2. Lower curtain walls, front loggia, courtyard gatehouse & arched flying gallery
  for (int b = z0; b < 4; b++) {
    vec4 bc = CASTLE_BOX_C[b];
    vec2 bs = CASTLE_BOX_S[b];
    float tB = (bc.z - ro.z) * invZ;
    if (tB >= hitDist) continue;
    vec3 pb = ro + rd * tB;
    float crenel = bc.w * smoothstep(-0.15, 0.15, sin(pb.x * 16.5)) * 0.068;
    float dy = pb.y - bc.y;
    bool inBox = (abs(pb.x - bc.x) <= bs.x && dy >= -bs.y && dy <= bs.y + crenel);
    if (bc.w < 0.5 && inBox && length(vec2(pb.x - 1.64, max(pb.y - 2.90, 0.0))) < 0.25) inBox = false;
    if (inBox) {
      hitDist = tB; matId = 2.0; hitP = pb;
      hitN = normalize(vec3((pb.x - bc.x) / bs.x * 0.22, step(bs.y - 0.04, dy) * 0.35, -0.96));
    }
  }

  // 3. Grand Gothic Gable Hall & East Gothic Wing
  for (int g = z0; g < 2; g++) {
    vec3 hc = (g == 0) ? vec3(2.28, 3.86, 5.02) : vec3(4.16, 3.64, 5.36);
    vec2 hSz = (g == 0) ? vec2(0.62, 0.86) : vec2(0.52, 0.70);
    float rBaseY = (g == 0) ? 4.64 : 4.30, rH = (g == 0) ? 1.22 : 1.06, rW = (g == 0) ? 0.72 : 0.59;
    float tG = (hc.z - ro.z) * invZ;
    if (tG >= hitDist) continue;
    vec3 pg = ro + rd * tG;
    float ax = abs(pg.x - hc.x);
    if (ax <= hSz.x && abs(pg.y - hc.y) <= hSz.y) {
      hitDist = tG; matId = 2.0; hitP = pg;
      hitN = normalize(vec3((pg.x - hc.x) / hSz.x * 0.24, 0.04, -0.97));
    } else if (pg.y >= rBaseY && pg.y <= rBaseY + rH) {
      float ty = (pg.y - rBaseY) / rH;
      if (ax <= rW * (0.06 + 0.94 * (1.0 - ty))) {
        bool isStoneFace = (ax <= hSz.x * (0.04 + 0.96 * max(1.0 - (pg.y - rBaseY) / (rH - 0.10), 0.0)) && pg.y <= rBaseY + rH - 0.10);
        hitDist = tG - (isStoneFace ? 0.02 : 0.0);
        matId = isStoneFace ? 2.0 : 3.0; hitP = pg;
        hitN = isStoneFace ? vec3(0.0, 0.05, -0.99) : normalize(vec3(sign(pg.x - hc.x) * 0.76, 0.44, -0.48));
      }
    } else if (g == 0 && ax <= 0.045 && pg.y >= 5.82 && pg.y <= 6.16) {
      hitDist = tG; matId = 4.0; hitP = pg; hitN = vec3(0.0, 0.15, -0.98);
    }
  }

  // 4. All 10 cylindrical stone turrets, battlements, concave witch-hat spires & needle finials (icb table!)
  for (int k = z0; k < 10; k++) {
    vec3 tb = TURRET_BASE[k];
    vec4 tp = TURRET_SIZE[k];
    float r = tp.x, h = tp.y, roofH = tp.z, finH = tp.w;
    float tCyl = (tb.z - ro.z) * invZ;
    if (tCyl - r * 1.35 >= hitDist) continue;
    vec3 pt = ro + rd * tCyl;
    float dy = pt.y - tb.y, dxRaw = pt.x - tb.x, ax = abs(dxRaw);
    float totalH = h + (roofH > 0.01 ? (roofH + finH) : 0.22);
    if (dy < 0.0 || dy > totalH || ax > r * 1.36) continue;

    float mWave = smoothstep(-0.2, 0.2, sin(dxRaw / r * 9.5)) * (roofH > 0.01 ? 0.065 : 0.115);
    float crownTop = h + 0.04 + mWave;
    float cylR = (dy > h - 0.22 && dy <= crownTop) ? (r * 1.18) : r;
    if (dy <= crownTop && ax <= cylR) {
      float nx = clamp(dxRaw / cylR, -1.0, 1.0), nz = sqrt(max(0.0, 1.0 - nx * nx));
      float dHit = tCyl - cylR * nz;
      if (dHit < hitDist) { hitDist = dHit; matId = 2.0; hitP = vec3(pt.x, pt.y, tb.z - cylR * nz); hitN = vec3(nx, 0.0, -nz); }
    }
    if (roofH > 0.01 && dy >= h - 0.04) {
      if (dy <= h + roofH) {
        float u = clamp(1.0 - (dy - (h - 0.04)) / roofH, 0.0, 1.0);
        float rad = r * 1.32 * (0.065 + 0.935 * u * (0.86 + 0.14 * u));
        if (ax <= rad) {
          float nx = clamp(dxRaw / max(rad, 0.02), -1.0, 1.0), nz = sqrt(max(0.0, 1.0 - nx * nx));
          float dHit = tCyl - rad * nz;
          if (dHit < hitDist) { hitDist = dHit; matId = 3.0; hitP = vec3(pt.x, pt.y, tb.z - rad * nz); hitN = normalize(vec3(nx, 0.36, -nz)); }
        }
      } else if (finH > 0.01 && ax <= 0.045) {
        float dHit = tCyl - 0.04;
        if (dHit < hitDist) { hitDist = dHit; matId = 4.0; hitP = vec3(pt.x, pt.y, tb.z); hitN = vec3(0.0, 0.15, -0.98); }
      }
    }
  }

  // 5. Graceful 3-Arch Stone Viaduct Bridge (crisp open semicircular arches at x = 4.90, 5.68, 6.46)
  float tBr = (5.34 - ro.z) * invZ;
  if (tBr < hitDist) {
    vec3 pb = ro + rd * tBr;
    float brMerlon = smoothstep(-0.2, 0.2, sin(pb.x * 15.0)) * 0.055;
    if (pb.x >= 4.32 && pb.x <= 7.05 && pb.y >= 0.18 && pb.y <= 2.86 + brMerlon) {
      float archCenter = clamp(4.90 + floor((pb.x - 4.90) / 0.78 + 0.5) * 0.78, 4.90, 6.46);
      if (length(vec2(pb.x - archCenter, max(pb.y - 1.92, 0.0))) >= 0.315) {
        hitDist = tBr; matId = 2.0; hitP = pb;
        hitN = normalize(vec3((pb.x - archCenter) * 0.18, 0.08 + smoothstep(0.08, 0.0, abs(pb.y - 2.62)) * 0.42, -0.96));
      }
    }
  }

  // 6. Animated 3D Cascading Waterfall plunging off the mossy cliff into the mirror lake
  float tWf = (3.78 - ro.z) * invZ;
  if (tWf < hitDist) {
    vec3 pw = ro + rd * tWf;
    if (pw.y >= -0.06 && pw.y <= 1.84) {
      float wfT = clamp((1.82 - pw.y) / 1.82, 0.0, 1.0);
      float wfHalfW = mix(0.40, 0.58, wfT) + 0.036 * sin(pw.x * 17.0 + sin(pw.y * 4.2) * 0.6);
      float dxW = pw.x - 3.62;
      if (abs(dxW) <= wfHalfW) {
        float wfZ = 4.22 - 0.80 * sqrt(wfT) * mix(1.0, wfT, 0.40);
        float dHit = (wfZ - ro.z) * invZ;
        if (dHit < hitDist) { hitDist = dHit; matId = 6.0; hitP = vec3(pw.x, pw.y, wfZ); hitN = normalize(vec3(dxW / wfHalfW * 0.34, 0.24, -0.91)); }
      }
    }
  }
}

// Pointed Gothic windows + warm amber masonry bounce (branch-free icb table lookup!)
float evalCastleWindows(vec3 p, vec3 n, out float warmBounce) {
  warmBounce = 0.0;
  if (abs(n.y) > 0.55 || n.z > 0.45) return 0.0;
  int z0 = loopZero();
  float w = 0.0;
  float midRowX = clamp(2.00 + floor((p.x - 2.00) / 0.28 + 0.5) * 0.28, 2.00, 2.56);
  float lowRowX = clamp(1.94 + floor((p.x - 1.94) / 0.32 + 0.5) * 0.32, 1.94, 2.58);
  float eastRowX = clamp(3.86 + floor((p.x - 3.86) / 0.26 + 0.5) * 0.26, 3.86, 4.38);

  for (int k = z0; k < 12; k++) {
    vec4 g = WIN_GEOM[k];
    vec4 m = WIN_META[k];
    float dx = (g.x > 0.0) ? (p.x - g.x)
             : (g.x > -1.5) ? (p.x - midRowX)
             : (g.x > -2.5) ? (p.x - lowRowX)
             : (g.x > -3.5) ? (p.x - eastRowX)
             : (abs(p.x - 3.20) - 0.17);
    float nx = abs(dx) / g.z, ny = (p.y - g.y) / g.w;
    if (nx > 1.15 || abs(ny) > 1.15 || p.z > m.y) continue;
    float flick = (m.w < 0.5) ? gCandleA : ((m.w < 1.5) ? gCandleB : gCandleC);
    float archT = max((ny - 0.12) / 0.88, 0.0);
    float archLim = (ny > 0.12) ? sqrt(max(0.0, 1.0 - archT * sqrt(archT))) * 1.02 : 1.0;
    float shape = smoothstep(archLim + 0.09, archLim - 0.08, nx) * smoothstep(-1.05, -0.90, ny) * smoothstep(1.05, 0.90, ny);
    float bar = mix(1.0, min(mix(0.32, 1.0, smoothstep(0.04, 0.13, nx)), mix(0.38, 1.0, smoothstep(0.04, 0.12, abs(ny - 0.10)))), m.x);
    w = max(w, shape * bar * flick * m.z);
  }

  vec2 d1 = p.xy - vec2(2.28, 4.26), d2 = p.xy - vec2(2.26, 2.62), d3 = p.xy - vec2(4.36, 2.80), d4 = p.xy - vec2(3.20, 5.25);
  warmBounce = (exp(-dot(d1, d1) * 1.7) * 0.68 + exp(-dot(d2, d2) * 1.8) * 0.56 + exp(-dot(d3, d3) * 2.0) * 0.76 + exp(-dot(d4, d4) * 1.7) * 0.44) * gCandleA;
  return clamp(w, 0.0, 1.25);
}

float coniferCrest(float x, float freq, float amp, float seed) {
  float g = x * freq + seed;
  float id = floor(g), f = fract(g) - 0.5;
  float h = 0.46 + 0.54 * hash12(vec2(id, seed));
  float tip = clamp(1.0 - abs(f) * 2.35, 0.0, 1.0);
  return tip * h * (0.82 + 0.18 * sin(tip * 18.0 + h * 6.0)) * amp;
}

vec3 evalTwilightMoonAndSky(vec3 rd, bool isRefl, out float crescent, out float moonHalo, out float mRad) {
  float h = clamp(rd.y, 0.0, 1.0);
  vec3 sky = isRefl
    ? mix(mix(vec3(0.36, 0.38, 0.62), vec3(0.92, 0.62, 0.68), smoothstep(0.02, 0.16, h)),
          mix(vec3(0.48, 0.48, 0.82), vec3(0.24, 0.28, 0.54), smoothstep(0.32, 0.62, h)), smoothstep(0.14, 0.34, h))
    : mix(mix(vec3(1.02, 0.64, 0.60), vec3(0.42, 0.37, 0.70), smoothstep(0.0, 0.25, h)), vec3(0.14, 0.17, 0.38), smoothstep(0.22, 0.64, h));
  vec2 mLocal = vec2(dot(rd, gMoonRight), dot(rd, gMoonUp));
  mRad = length(mLocal);
  float moonDisc = smoothstep(0.066, 0.058, mRad);
  crescent = clamp(moonDisc - smoothstep(0.061, 0.052, length(mLocal - vec2(0.021, 0.018))) * 0.96, 0.0, 1.0);
  moonHalo = exp(-mRad * 6.4) * 0.50 + exp(-mRad * 16.5) * 0.44;
  float muGate = isRefl ? step(0.86, max(dot(rd, gMoonDir), 0.0)) : 1.0;
  sky += vec3(0.62, 0.64, 0.92) * moonHalo * (isRefl ? 0.46 : 0.72)
       + vec3(0.92, 0.88, 0.86) * moonDisc * (1.0 - crescent) * (isRefl ? 0.0 : 0.10)
       + vec3(1.30, 1.26, 1.18) * crescent * muGate;
  if (isRefl) {
    sky += vec3(0.60, 0.38, 0.36) * exp(-sq((rd.x + 0.10) * 1.9)) * smoothstep(0.0, 0.10, h) * exp(-h * 4.2) * 0.82
         + vec3(0.56, 0.60, 0.84) * exp(-sq((rd.x + 0.27) * 5.2)) * smoothstep(0.04, 0.28, h) * 0.44;
  }
  return sky;
}

vec3 evalTwilightBackdrop(vec3 rd, vec2 uv, float t, out float bgDens, out float bgDist, out float bgMat, out vec3 bgViewN) {
  float crescent, moonHalo, mRad;
  vec3 col = evalTwilightMoonAndSky(rd, false, crescent, moonHalo, mRad);
  float peachGlow = clamp(exp(-sq((uv.y - 0.042) * 6.2)) * exp(-sq((uv.x + 0.08) * 1.55))
                        + exp(-sq((uv.x + 0.14) * 2.0)) * exp(-max(uv.y + 0.04, 0.0) * 5.0) * 0.65, 0.0, 1.35);
  col += vec3(0.76, 0.45, 0.36) * peachGlow * 0.88;

  // Faint twinkling dusk stars (single loop-free grid pass)
  float starGlow = 0.0;
  if (rd.y > 0.14) {
    vec2 sp = uv * 34.0 + vec2(13.7, 29.3);
    vec2 cell = floor(sp), f = fract(sp) - 0.5;
    float h1 = hash12(cell + 41.0);
    if (h1 > 0.915) {
      float h2 = hash12(cell * 1.9 + vec2(7.3, 19.1)), h3 = hash12(cell * 2.7 + vec2(17.1, 5.3));
      float st = smoothstep(0.19, 0.03, length(f - (vec2(h2, h3) - 0.5) * 0.56)) * (0.55 + 0.45 * sin(t * (1.4 + h2 * 2.4) + h3 * TAU)) * smoothstep(0.14, 0.32, rd.y);
      col += mix(vec3(0.86, 0.92, 1.06), vec3(1.06, 0.92, 0.68), step(0.65, h2)) * st;
      starGlow = st * 0.86;
    }
  }

  float cloudMask = 0.0;
  if (rd.y > -0.02) {
    vec2 cUv = vec2(uv.x * 2.2, uv.y * 3.8) + gCloudDrift;
    float cA = vnoise2(cUv), cB = vnoise2(cUv * 2.15 - gCloudDrift * 0.7 + vec2(5.2, 2.8));
    float veilPuff = exp(-dot((uv - vec2(-0.46, 0.215)) * vec2(4.0, 12.0), (uv - vec2(-0.46, 0.215)) * vec2(4.0, 12.0)));
    float hornClear = 1.0 - 0.62 * exp(-dot((uv - vec2(-0.33, 0.21)) * 18.0, (uv - vec2(-0.33, 0.21)) * 18.0));
    cloudMask = clamp((smoothstep(0.42, 0.76, cA * 0.62 + cB * 0.38) * smoothstep(-0.02, 0.09, uv.y) * smoothstep(0.50, 0.16, uv.y) * 0.74 + veilPuff * smoothstep(0.30, 0.72, cB) * 0.68) * hornClear, 0.0, 0.90);
    col = mix(col, mix(mix(vec3(0.38, 0.33, 0.58), vec3(0.66, 0.44, 0.56), clamp(peachGlow, 0.0, 1.0)),
                       mix(vec3(0.98, 0.76, 0.76), vec3(1.08, 1.04, 0.98), exp(-mRad * 4.4)),
                       clamp(smoothstep(0.32, 0.74, cB) * 0.55 + exp(-mRad * 3.8) * 0.72, 0.0, 1.0)), cloudMask * 0.68);
  }

  // Diagonal volumetric moonbeam god-rays fanning down-right across the valley
  vec2 fromMoon = uv - vec2(-0.38, 0.27);
  float rayAlong = dot(fromMoon, vec2(0.73, -0.68)), rayAcross = dot(fromMoon, vec2(0.68, 0.73));
  float rayFan = exp(-sq(rayAcross / (0.088 + max(rayAlong, 0.0) * 0.36))) * smoothstep(-0.01, 0.07, rayAlong) * smoothstep(1.08, 0.16, rayAlong);
  float rWave = 0.5 + 0.5 * sin(rayAcross * 36.0 + sin(rayAcross * 9.0 + t * 0.3) * 0.9);
  float godRays = rayFan * (0.36 + 0.64 * rWave * sqrt(rWave)) * 0.60;
  col += mix(vec3(0.88, 0.84, 1.00), vec3(1.12, 0.88, 0.76), smoothstep(0.05, 0.62, rayAlong)) * godRays;

  bgMat = (crescent > 0.36 || starGlow > 0.52) ? 0.96 : 0.0;
  bgDist = 74.0; bgViewN = vec3(0.0, 0.0, 1.0);
  float calmCenter = 1.0 - 0.25 * exp(-sq((uv.x + 0.04) * 2.8)) * smoothstep(0.02, 0.34, uv.y);
  bgDens = clamp(max(clamp((0.08 + smoothstep(0.28, -0.05, uv.y) * (0.14 + clamp(peachGlow, 0.0, 1.0) * 0.15) + cloudMask * 0.28 + godRays * 0.64 + moonHalo * 0.30) * calmCenter, 0.05, 0.62), crescent * 0.88 + starGlow * 0.80), 0.05, 0.92);

  // Distant misty valley mountain & midground conifer ridges
  float farMtnY = -0.04 + 0.115 * exp(-sq((uv.x + 0.13) * 3.8)) + 0.065 * exp(-sq((uv.x - 0.03) * 4.5))
                + 0.058 * exp(-sq((uv.x + 0.48) * 2.8)) + sin(uv.x * 11.0) * 0.012;
  if (uv.y < farMtnY && uv.y > -0.22) {
    float rim = smoothstep(0.026, 0.0, farMtnY - uv.y), mistH = smoothstep(farMtnY, -0.16, uv.y);
    col = mix(col, mix(vec3(0.32, 0.29, 0.52), vec3(0.50, 0.46, 0.68), mistH * 0.65) + vec3(1.00, 0.68, 0.64) * rim * 0.58, 0.86);
    bgDist = 52.0; bgMat = 0.46; bgViewN = normalize(vec3(0.18, 0.62, 0.76));
    bgDens = clamp(0.20 + (1.0 - mistH) * 0.16 + rim * 0.18, 0.14, 0.52);
  }

  float pineH = max(-0.115 + smoothstep(0.05, -0.68, uv.x) * 0.23 + 0.024 * sin(uv.x * 5.2 + 0.6),
                    -0.195 + smoothstep(0.58, 0.84, uv.x) * 0.34)
              + coniferCrest(uv.x, 22.0, 0.036, 1.7) + coniferCrest(uv.x + 0.018, 35.0, 0.022, 8.3);
  if (uv.y < pineH && uv.y > -0.24) {
    float depth = clamp((pineH - uv.y) / 0.22, 0.0, 1.0);
    float crestRim = smoothstep(0.020, 0.0, pineH - uv.y), valleyMist = smoothstep(pineH - 0.03, -0.17, uv.y);
    vec3 pineCol = mix(vec3(0.16, 0.34, 0.33), vec3(0.08, 0.18, 0.24), depth)
                 + mix(vec3(0.48, 0.58, 0.76), vec3(0.92, 0.70, 0.64), clamp(peachGlow, 0.0, 1.0)) * crestRim * 0.58
                 + vec3(0.84, 0.78, 0.90) * godRays * 0.78;
    col = mix(col, mix(pineCol, vec3(0.46, 0.52, 0.72), valleyMist * 0.58), 0.94);
    bgDist = 34.0; bgMat = 0.50; bgViewN = normalize(vec3(-0.22, 0.56, 0.80));
    bgDens = clamp(0.28 + depth * 0.18 + crestRim * 0.22 - valleyMist * 0.10, 0.18, 0.64);
  }

  // Pale periwinkle-lavender chasm mist directly behind the 3 viaduct arches
  vec2 archUv = (uv - vec2(0.51, -0.105)) * vec2(6.6, 9.2);
  float archMist = exp(-dot(archUv, archUv));
  if (archMist > 0.02) {
    col = mix(col, mix(vec3(0.70, 0.78, 1.06), vec3(0.98, 0.76, 0.80), smoothstep(-0.18, -0.01, uv.y)), clamp(archMist * 0.90, 0.0, 0.92));
    bgDist = max(bgDist, 54.0); bgMat = 0.0;
    bgDens = mix(bgDens, 0.36 + archMist * 0.24, clamp(archMist * 0.90, 0.0, 0.90));
  }
  return col;
}

vec3 evalCastleLakeReflection(vec3 lp, vec3 reflRd, float t, vec3 skyRefl, out float reflGlow) {
  reflGlow = 0.0;
  if (lp.z > 5.65 || reflRd.z < 0.05) return skyRefl;
  vec2 rpRaw = lp.xy + reflRd.xy * ((5.65 - lp.z) / reflRd.z);
  vec2 rp = vec2(rpRaw.x, rpRaw.y * 2.05 + 0.38);
  vec3 col = skyRefl;

  float pineRefY = max(smoothstep(0.4, -5.6, rp.x) * 3.2, smoothstep(5.4, 8.6, rp.x) * 3.4);
  col = mix(col, vec3(0.14, 0.26, 0.34), step(rp.y, pineRefY) * 0.56);

  // Compact castle silhouette reflection (cliff + spires + 3-arch viaduct)
  bool inCliff = (rp.x > 0.85 && rp.x < 4.55 && rp.y > 0.0 && rp.y < 2.25);
  bool inKeep = (rp.x > 0.95 && rp.x < 5.10 && rp.y >= 2.0 && rp.y < 3.65)
             || (abs(rp.x - 1.16) < mix(0.42, 0.05, clamp((rp.y - 3.92) / 1.56, 0.0, 1.0)) && rp.y >= 2.0 && rp.y < 5.56)
             || (abs(rp.x - 2.28) < mix(0.68, 0.05, clamp((rp.y - 4.66) / 1.24, 0.0, 1.0)) && rp.y >= 2.1 && rp.y < 5.95)
             || (abs(rp.x - 3.20) < mix(0.56, 0.05, clamp((rp.y - 5.88) / 2.02, 0.0, 1.0)) && rp.y >= 2.2 && rp.y < 8.05)
             || (abs(rp.x - 4.16) < mix(0.58, 0.06, clamp((rp.y - 4.32) / 1.10, 0.0, 1.0)) && rp.y >= 2.2 && rp.y < 5.42);
  float archC = clamp(4.90 + floor((rp.x - 4.90) / 0.78 + 0.5) * 0.78, 4.90, 6.46);
  bool inBridge = (rp.x > 4.35 && rp.x < 7.42 && rp.y > 0.25 && rp.y < 3.15 && (rp.x > 6.72 || length(vec2(rp.x - archC, max(rp.y - 1.92, 0.0))) >= 0.315));
  if (inCliff || inKeep || inBridge) {
    vec3 silCol = (rp.y > 4.35 && inKeep) ? vec3(0.30, 0.40, 0.72) : (inCliff && !inKeep ? vec3(0.18, 0.28, 0.34) : vec3(0.46, 0.44, 0.66));
    col = mix(col, silCol, 0.66);
  }

  float rSin = 0.5 + 0.5 * sin(lp.z * 14.5 - t * 2.1 + sin(lp.x * 2.8) * 1.4);
  float ripBands = 0.45 + 0.55 * rSin * mix(1.0, sqrt(rSin), 0.6);
  vec2 w1 = (rp - vec2(2.28, 4.26)) * vec2(1.9, 0.65), w2 = (rp - vec2(2.26, 2.62)) * vec2(1.6, 0.75);
  vec2 w3 = (rp - vec2(3.20, 5.50)) * vec2(2.1, 0.72), w4 = (rp - vec2(4.28, 3.15)) * vec2(1.6, 0.68);
  vec2 wLan = (rp - vec2(archC, 3.04)) * vec2(2.8, 0.80);
  float amberRef = clamp(((exp(-dot(w1, w1)) * 0.92 + exp(-dot(w2, w2)) * 0.88 + exp(-dot(w3, w3)) * 0.68 + exp(-dot(w4, w4)) * 0.95) * gCandleA
                 + exp(-dot(wLan, wLan)) * step(4.40, rp.x) * step(rp.x, 6.95) * 0.82 * gCandleB) * ripBands, 0.0, 1.15);
  col += vec3(1.18, 0.80, 0.34) * amberRef * 0.78;
  reflGlow = amberRef * 0.75;

  if (lp.z < 3.70) {
    vec2 rWf = lp.xy + reflRd.xy * ((3.70 - lp.z) / reflRd.z);
    float wfRef = exp(-sq((rWf.x - 3.62) * 1.65)) * smoothstep(2.4, 0.0, rWf.y) * step(-0.1, rWf.y);
    float wfSpark = 0.50 + 0.50 * sin(lp.z * 14.0 + t * 4.2 + rWf.x * 7.0);
    col = mix(col, vec3(0.84, 0.92, 1.04), wfRef * wfSpark * 0.68);
    reflGlow += wfRef * wfSpark * 0.58;
  }
  return col;
}

void main() {
  vec2 uv = screenUv(0.07);
  float t = uTime;
  int z0 = loopZero();
  initCastleInvariants(t);

  vec3 ro = vec3(0.0, 2.05, -9.20);
  mat3 cam;
  vec3 rd = camRay(ro, vec3(0.0, 2.75, 6.00), uv, 1.38, cam);
  vec3 moonKey = normalize(vec3(-0.62, 0.58, -0.52));
  vec3 horizonKey = normalize(vec3(-0.24, 0.16, 0.96));

  // 1. Fast analytical 3D castle, cliff, viaduct & waterfall intersection (zero raymarching!)
  float dist, matId;
  vec3 hitP, hitN;
  traceCastleAnalytical(ro, rd, dist, matId, hitP, hitN);

  // 2. Analytic twilight mirror lake plane (y = 0.0)
  float lakeT = (rd.y < -0.004) ? (-ro.y / rd.y) : -1.0;
  bool hitCastle = (matId > 0.5);
  bool hitLake = (lakeT > 0.5 && lakeT < 27.5) && (!hitCastle || lakeT < dist);

  vec3 col = vec3(0.0), viewN = vec3(0.0, 0.0, 1.0);
  float tBest = 74.0, metaMat = 0.0, asciiDens = 0.06;

  if (hitLake) {
    vec3 lp = ro + rd * lakeT;
    float rW1 = sin(lp.z * 6.8 - t * 1.15 + sin(lp.x * 1.8) * 0.9) * 0.015;
    float rW2 = sin(lp.z * 13.5 + lp.x * 2.4 - t * 1.75) * 0.008;
    float wfD = length(lp.xz - vec2(3.62, 3.42));
    float poolRing = sin(wfD * 14.0 - t * 3.8) * exp(-wfD * 0.90);
    vec3 wn = normalize(vec3(rW2 * 0.55 + poolRing * 0.028, 1.0, rW1 + rW2 + poolRing * 0.036));
    viewN = wn * cam; tBest = lakeT; metaMat = 0.25;

    vec3 reflRd = reflect(rd, wn); reflRd.y = max(reflRd.y, 0.004);
    float reflGlow = 0.0, rCr, rMh, rMr;
    vec3 reflCol = evalCastleLakeReflection(lp, reflRd, t, evalTwilightMoonAndSky(reflRd, true, rCr, rMh, rMr), reflGlow);
    float omW = clamp(1.0 - max(dot(wn, -rd), 0.0), 0.0, 1.0);
    col = mix(vec3(0.14, 0.18, 0.34), reflCol, 0.62 + 0.34 * omW * omW);
    float ripBand = 0.5 + 0.5 * sin(lp.z * 11.0 - t * 1.45 + sin(lp.x * 2.1) * 0.9);
    col += mix(vec3(0.16, 0.17, 0.30), vec3(0.28, 0.20, 0.28), smoothstep(-3.0, 2.5, lp.x)) * (ripBand * 0.52);
    float foamRing = exp(-wfD * 1.28) * (0.50 + 0.50 * sin(wfD * 15.0 - t * 4.2));
    col = mix(col, vec3(0.92, 0.96, 1.04), clamp(foamRing * 0.80, 0.0, 0.84));
    col = mix(col, vec3(0.44, 0.48, 0.68), expFog(lakeT, 12.0, 0.070) * 0.52);
    float lakeLum = dot(col, vec3(0.30, 0.55, 0.15));
    asciiDens = clamp(max(clamp(0.28 + lakeLum * 0.28 + ripBand * 0.13 + reflGlow * 0.14, 0.26, 0.71), foamRing * 0.84), 0.26, 0.86);
  } else if (hitCastle) {
    vec3 p = hitP, n = hitN;
    viewN = n * cam; tBest = dist;
    float diff = clamp(dot(n, moonKey), 0.0, 1.0);
    float backRim = clamp(dot(n, horizonKey), 0.0, 1.0);
    float skyDiff = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    float omC = clamp(1.0 - max(dot(n, -rd), 0.0), 0.0, 1.0);
    float fres = omC * omC;

    if (matId < 1.5) {
      float rockTex = vnoise2(vec2(p.x * 2.8 + p.z * 1.6, p.y * 2.1));
      float strata = 0.78 + 0.22 * sin(p.y * 9.0 + rockTex * 3.2);
      float moss = smoothstep(0.26, 0.66, n.y) * smoothstep(0.24, 0.68, rockTex + 0.22);
      vec3 albedo = mix(mix(vec3(0.26, 0.24, 0.34), vec3(0.62, 0.52, 0.54), rockTex * 0.70 + 0.22) * strata,
                        mix(vec3(0.14, 0.38, 0.28), vec3(0.36, 0.66, 0.44), diff * 0.65 + rockTex * 0.35), moss * 0.86);
      vec3 lit = albedo * (vec3(0.42, 0.46, 0.66) * skyDiff + vec3(0.94, 0.92, 1.02) * diff * 0.98)
               + vec3(0.86, 0.66, 0.66) * fres * (0.24 + 0.34 * backRim)
               + vec3(1.05, 0.66, 0.26) * exp(-dot(p.xy - vec2(2.3, 2.3), p.xy - vec2(2.3, 2.3)) * 0.78) * 0.38 * gCandleA;
      col = mix(lit, vec3(0.36, 0.40, 0.58), expFog(dist, 12.0, 0.028) * 0.28);
      metaMat = 0.50;
      asciiDens = clamp(0.28 + diff * 0.30 + fres * 0.22 + moss * 0.12, 0.22, 0.80);
    } else if (matId < 2.5) {
      float row = floor(p.y * 6.5);
      float mortar = 0.76 + 0.24 * smoothstep(0.04, 0.14, fract(p.y * 6.5)) * smoothstep(0.04, 0.12, fract((p.x + p.z) * 3.8 + mod(row, 2.0) * 0.5));
      float stoneN = vnoise2(vec2(p.x * 3.6 + p.z * 2.4, p.y * 3.6));
      vec3 stone = mix(vec3(0.40, 0.38, 0.52), vec3(0.84, 0.78, 0.88), stoneN * 0.58 + 0.32) * mortar;
      float ivyMask = smoothstep(4.2, 2.1, p.y) * smoothstep(4.60, 4.10, p.x) * smoothstep(0.50, 0.76, stoneN * 0.7 + 0.3 * sin(p.x * 4.5 + p.y * 2.5));
      stone = mix(stone, vec3(0.18, 0.48, 0.34), ivyMask * 0.66);
      float warmBounce = 0.0;
      float winMask = evalCastleWindows(p, n, warmBounce);
      vec3 lit = stone * (vec3(0.48, 0.50, 0.70) * skyDiff + vec3(0.98, 0.94, 1.02) * diff * 0.92)
               + vec3(0.84, 0.72, 0.80) * fres * (0.24 + 0.28 * backRim) + vec3(1.12, 0.70, 0.26) * warmBounce * 0.72;
      col = mix(lit, mix(vec3(1.14, 0.72, 0.22), vec3(1.44, 1.12, 0.56), smoothstep(0.22, 0.92, winMask)), clamp(winMask, 0.0, 1.0));
      col = mix(col, vec3(0.36, 0.36, 0.56), expFog(dist, 14.0, 0.022) * (winMask > 0.3 ? 0.06 : 0.18));
      metaMat = (winMask > 0.40) ? 0.95 : 0.54;
      asciiDens = clamp(max(clamp(0.34 + diff * 0.24 + fres * 0.14 + (1.0 - mortar) * 0.10, 0.28, 0.72), winMask * 0.90), 0.28, 0.92);
    } else if (matId < 3.5) {
      float shingle = 0.82 + 0.18 * sin(p.y * 22.0 + sin((p.x + p.z) * 14.0) * 0.8);
      vec3 slate = mix(vec3(0.24, 0.34, 0.60), vec3(0.56, 0.68, 0.96), diff * 0.65 + 0.24) * shingle;
      col = mix(slate * (0.68 + 0.40 * skyDiff) + vec3(0.82, 0.84, 0.98) * fres * (0.26 + 0.22 * diff), vec3(0.38, 0.38, 0.58), expFog(dist, 14.0, 0.018) * 0.16);
      metaMat = 0.52;
      asciiDens = clamp(0.42 + diff * 0.22 + fres * 0.12, 0.34, 0.74);
    } else if (matId < 4.5) {
      col = vec3(0.86, 0.84, 0.96) * (0.72 + 0.36 * diff) + vec3(1.02, 0.90, 0.78) * fres * 0.36;
      metaMat = 0.52; asciiDens = 0.56;
    } else {
      float streak = smoothstep(0.16, 0.78, n2Fast(vec2(p.x * 18.0, p.y * 2.4 + t * 3.2)));
      float foam = smoothstep(0.62, 0.04, p.y) * 0.62 + smoothstep(1.52, 1.82, p.y) * 0.44;
      col = mix(vec3(0.44, 0.68, 0.88), vec3(1.10, 1.15, 1.24), clamp(streak * 0.84 + foam, 0.0, 1.0)) + vec3(0.64, 0.76, 0.96) * fres * 0.36;
      metaMat = 0.25;
      asciiDens = clamp(0.58 + streak * 0.30 + smoothstep(0.62, 0.04, p.y) * 0.14, 0.48, 0.92);
    }
  } else {
    col = evalTwilightBackdrop(rd, uv, t, asciiDens, tBest, metaMat, viewN);
  }

  // 3. Three tiny glowing amber bridge lanterns along the 3-arch viaduct parapet
  if (rd.z > 0.05) {
    float tLan = (5.34 - ro.z) / rd.z;
    if (tLan > 0.5 && tLan < tBest + 0.6) {
      vec3 pl = ro + rd * tLan;
      for (int l = z0; l < 3; l++) {
        float lx = 4.90 + float(l) * 0.78;
        float flick = (l == 0) ? gCandleA : ((l == 1) ? gCandleB : gCandleC);
        vec2 dl = pl.xy - vec2(lx, 3.04);
        float d2 = dot(dl, dl);
        col += vec3(1.26, 0.84, 0.30) * (exp(-d2 * 48.0) * 1.22 + exp(-d2 * 6.5) * 0.32) * flick;
        if (d2 < 0.010 && tLan < tBest) { tBest = tLan; metaMat = 0.96; asciiDens = max(asciiDens, 0.90); }
      }
    }
  }

  // 4. Drifting luminous valley mist ribbons & waterfall splash spray
  float valleyBand = exp(-sq((uv.y + 0.118 - 0.022 * sin(uv.x * 4.2 - t * 0.09)) * 14.0)) * smoothstep(0.56, -0.35, uv.x);
  float cliffBaseBand = exp(-sq((uv.y + 0.155) * 18.0)) * smoothstep(0.02, 0.24, uv.x) * smoothstep(0.72, 0.44, uv.x);
  float mistRibbon = clamp((valleyBand * 0.56 + cliffBaseBand * 0.40) * smoothstep(0.26, 0.74, vnoise2(vec2(uv.x * 4.4 - t * 0.055, uv.y * 8.5 + 1.3))), 0.0, 0.62);
  vec2 wfSprayUv = (uv - vec2(0.32, -0.275)) * vec2(7.0, 14.0);
  float wfSpray = exp(-dot(wfSprayUv, wfSprayUv)) * (0.55 + 0.45 * sin(uv.x * 38.0 + uv.y * 28.0 - t * 3.2)) * 0.66;
  float totalMist = clamp(mistRibbon + wfSpray, 0.0, 0.76);
  if (totalMist > 0.01) {
    col = mix(col, mix(vec3(0.56, 0.64, 0.82), vec3(0.88, 0.94, 1.04), clamp(wfSpray * 1.4, 0.0, 1.0)), totalMist * 0.68);
    asciiDens = clamp(asciiDens + totalMist * 0.24, 0.06, 0.90);
    if (wfSpray > 0.28) metaMat = 0.25;
  }

  // 5. Soft foreground enchanted forest pines, mossy shore boulders & upper-right leafy canopy
  float fgPines = 0.0, pRim = 0.0;
  for (int k = z0; k < 4; k++) {
    vec4 pt = FG_PINE_GEOM[k];
    vec2 pm = FG_PINE_META[k];
    float ty = (uv.y - pt.y) / pt.z;
    if (ty < -0.02 || ty > 1.04) continue;
    float dx = uv.x - (pt.x + gBreeze * pm.x * ty * ty);
    float trunk = smoothstep(pt.w * 0.16, pt.w * 0.06, abs(dx)) * step(ty, 0.22) * step(0.0, ty);
    float u = max(1.0 - ty, 0.0);
    float halfW = pt.w * u * (0.90 + 0.10 * sqrt(u)) * (0.56 + 0.44 * (1.0 - fract(ty * 7.5))) * smoothstep(0.03, 0.18, ty);
    float jagW = halfW * (0.84 + 0.16 * sin(ty * 46.0 + abs(dx) * 85.0));
    float crown = smoothstep(jagW + 0.008, jagW - 0.008, abs(dx)) * step(0.04, ty) * step(ty, 1.0);
    fgPines = max(fgPines, max(trunk, crown));
    pRim = max(pRim, smoothstep(-0.15, 0.92, (dx * pm.y) / max(halfW, 0.01)) * crown);
  }
  if (fgPines > 0.02) {
    col = mix(col, mix(vec3(0.075, 0.165, 0.175), vec3(0.22, 0.42, 0.34), pRim * 0.72) + vec3(0.46, 0.52, 0.70) * pRim * 0.38, fgPines * 0.92);
    tBest = min(tBest, 5.2); metaMat = 0.72;
    viewN = normalize(vec3((uv.x < 0.0 ? 0.5 : -0.5), 0.25, 0.82));
    asciiDens = mix(asciiDens, 0.36 + pRim * 0.30, fgPines);
  }

  if (uv.y < -0.31) {
    float bNoise = (vnoise2(uv * 14.0) - 0.5) * 0.26;
    float fgRock = max(smoothstep(1.08, 0.82, length((uv - vec2(-0.56, -0.46)) * vec2(3.6, 8.8)) + bNoise),
                       smoothstep(1.08, 0.82, length((uv - vec2(0.58, -0.46)) * vec2(3.8, 9.2)) + bNoise));
    if (fgRock > 0.02) {
      float mossTop = smoothstep(-0.46, -0.37, uv.y) * smoothstep(0.25, 0.72, bNoise + 0.55);
      col = mix(col, mix(vec3(0.10, 0.14, 0.20), vec3(0.22, 0.46, 0.32), mossTop * 0.86) + vec3(0.38, 0.48, 0.64) * smoothstep(-0.43, -0.35, uv.y) * 0.28, fgRock * 0.92);
      tBest = min(tBest, 4.4); metaMat = 0.72; asciiDens = mix(asciiDens, 0.38 + mossTop * 0.24, fgRock);
    }
  }

  if (uv.x > 0.50 && uv.y > 0.34) {
    float leafN = vnoise2(uv * 14.0 + vec2(gBreeze * 1.6, 0.0));
    float cx = max(uv.x - 0.50, 0.0) * 1.45;
    float bEdge = 0.51 - cx * mix(1.0, sqrt(cx), 0.5) * 0.42 + (leafN - 0.5) * 0.11;
    float canopy = smoothstep(bEdge - 0.035, bEdge + 0.025, uv.y) * smoothstep(0.50, 0.58, uv.x);
    if (canopy > 0.02) {
      col = mix(col, mix(vec3(0.06, 0.14, 0.14), vec3(0.18, 0.36, 0.28), leafN * 0.80) + vec3(0.32, 0.38, 0.56) * smoothstep(0.04, 0.0, uv.y - bEdge) * 0.26, canopy * 0.85);
      metaMat = 0.78; asciiDens = mix(asciiDens, 0.38 + leafN * 0.18, canopy);
    }
  }

  // 6. Warm golden fireflies / arcane motes drifting slowly upward through the twilight air
  float ffBand = smoothstep(0.16, -0.14, uv.y) * smoothstep(-0.52, -0.42, uv.y);
  if (ffBand > 0.01) {
    for (int f = z0; f < 2; f++) {
      float ff = float(f);
      vec2 fUv = uv * ((f == 0) ? vec2(11.0, 8.5) : vec2(17.0, 12.5)) + vec2(sin(t * 0.14 + ff * 2.1) * 0.35, -t * (0.095 + ff * 0.045));
      vec2 fCell = floor(fUv), fFrac = fract(fUv) - 0.5;
      float fSeed = hash12(fCell + vec2(ff * 31.7, 17.3));
      if (fSeed > 0.83 - ff * 0.03) {
        float fA = hash12(fCell * 1.7 + vec2(9.1, 23.4)), fB = hash12(fCell * 2.3 + vec2(19.7, 4.3));
        float dF = length(fFrac - (vec2(fA, fB) - 0.5) * 0.52 - vec2(sin(t * (0.9 + fA) + fB * TAU) * 0.18, cos(t * (0.7 + fB) + fA * TAU) * 0.14));
        float pWave = 0.5 + 0.5 * sin(t * (1.8 + fA * 2.2) + fSeed * TAU);
        float pulse = (0.28 + 0.72 * pWave * pWave) * ffBand * mix(0.42, 1.0, smoothstep(0.10, 0.46, abs(uv.x)) + smoothstep(-0.22, -0.44, uv.y));
        float core = smoothstep(0.10 - ff * 0.015, 0.018, dF) * pulse;
        col += vec3(1.32, 0.98, 0.42) * core * 1.20 + vec3(1.02, 0.70, 0.24) * exp(-dF * dF * 20.0) * pulse * (0.48 - ff * 0.10);
        if (core > 0.26) { asciiDens = max(asciiDens, 0.86); metaMat = 0.98; tBest = min(tBest, 3.0 + ff * 2.0); }
      }
    }
  }

  col *= 1.0 - 0.13 * clamp(dot(uv * vec2(0.64, 0.84), uv * vec2(0.64, 0.84)), 0.0, 1.4);
  outColor = vec4(vibrantTone(col * 1.06, 1.18), asciiDens);
  outMeta = packMeta(viewN, tBest, metaMat);
}
`;

/* ==========================================================================
   PASS 2: NORMAL- & DEPTH-AWARE ASCII COMPOSITOR (WITH 320ms CROSSFADE)
   ========================================================================== */

const FRAG_ASCII_POST = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uScene;
uniform sampler2D uMeta;
uniform sampler2D uAtlas;
uniform sampler2D uPrevFrame;
uniform vec2 uGrid;
uniform float uAtlasCount;
uniform vec3 uBaseBg;
uniform float uLightMode;
uniform float uCrossfade;

${GLSL_HASH12}

void main() {
  vec2 cellCoord = vUv * uGrid, cellId = floor(cellCoord), cellUv = fract(cellCoord);
  vec2 cellCenterUv = (cellId + 0.5) / uGrid, texel = 1.0 / uGrid;

  vec4 sc = texture(uScene, cellCenterUv), mt = texture(uMeta, cellCenterUv);
  vec3 col = sc.rgb;
  float dens = sc.a, prox = mt.b, mat = mt.a;

  // 3D Depth + Normal Sobel silhouette edge detection
  vec4 mL = texture(uMeta, cellCenterUv - vec2(texel.x, 0.0));
  vec4 mR = texture(uMeta, cellCenterUv + vec2(texel.x, 0.0));
  vec4 mD = texture(uMeta, cellCenterUv - vec2(0.0, texel.y));
  vec4 mU = texture(uMeta, cellCenterUv + vec2(0.0, texel.y));
  float dGx = (mR.b - mL.b) * 3.8, dGy = (mU.b - mD.b) * 3.8;
  vec2 nDx = mR.rg - mL.rg, nDy = mU.rg - mD.rg;
  float gx = dGx + (nDx.x + nDx.y) * 0.42, gy = dGy + (nDy.x + nDy.y) * 0.42;
  float edgeMag = length(vec2(gx, gy));

  vec3 softGlow = texture(uScene, vUv).rgb * 0.40
    + (texture(uScene, vUv + vec2(texel.x * 1.4, 0.0)).rgb + texture(uScene, vUv - vec2(texel.x * 1.4, 0.0)).rgb
     + texture(uScene, vUv + vec2(0.0, texel.y * 1.4)).rgb + texture(uScene, vUv - vec2(0.0, texel.y * 1.4)).rgb) * 0.15;

  float dVal = clamp(smoothstep(0.07, 0.96, dens) + (hash12(cellId) - 0.5) * 0.065, 0.0, 1.0);
  float glyphIdx = floor(dVal * 11.99), edgeBoost = 1.0;

  if (edgeMag > 0.54 && mat > 0.35 && mat < 0.90) {
    float ang = atan(gy, gx), a = abs(ang);
    if (a < 0.38 || a > 2.76) glyphIdx = 12.0;
    else if (a > 1.18 && a < 1.96) glyphIdx = (dGy < -0.18 && mat < 0.62) ? 17.0 : 15.0;
    else glyphIdx = ((ang > 0.0 && ang < 1.57) || ang < -1.57) ? 14.0 : 13.0;
    edgeBoost = 1.18;
  } else if (mat > 0.15 && mat < 0.35) {
    glyphIdx = (dVal < 0.10) ? 0.0 : (dVal < 0.24) ? 1.0 : (dVal < 0.42) ? 5.0 : (dVal < 0.62) ? 16.0 : (dVal < 0.78) ? 6.0 : (dVal < 0.90) ? 8.0 : 9.0;
  } else if (mat > 0.90) {
    glyphIdx = (dVal > 0.84) ? ((prox > 0.32) ? 20.0 : 8.0) : (dVal > 0.60) ? ((prox > 0.32) ? 19.0 : 23.0) : 18.0;
    edgeBoost = 1.18;
  } else if (mat < 0.10) {
    glyphIdx = (uLightMode > 0.5)
      ? ((dVal < 0.14) ? 0.0 : (dVal < 0.32) ? 18.0 : (dVal < 0.52) ? 1.0 : (dVal < 0.72) ? 3.0 : (dVal < 0.88) ? 23.0 : 8.0)
      : ((dVal < 0.09) ? 0.0 : (dVal < 0.22) ? 18.0 : (dVal < 0.36) ? 1.0 : (dVal < 0.50) ? 3.0 : (dVal < 0.66) ? 23.0 : (dVal < 0.82) ? 8.0 : 10.0);
  } else if (mat > 0.65 && mat < 0.85 && abs(mt.r - 0.5) > 0.34 && dVal > 0.28 && dVal < 0.66) {
    glyphIdx = (mt.r < 0.5) ? 21.0 : 22.0;
  }

  float mask = texture(uAtlas, vec2((glyphIdx + cellUv.x) / uAtlasCount, 1.0 - cellUv.y)).r;
  vec3 finalRgb;

  if (uLightMode > 0.5) {
    bool isCeladon = (uBaseBg.g > uBaseBg.b);
    vec3 volBg = mix(uBaseBg, texture(uScene, vUv).rgb, isCeladon ? 0.91 : 0.88) * (isCeladon ? 0.96 : 0.95);
    float colLum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 glyphCol; float inkAlpha;
    if (mat > 0.90 || colLum > 0.75) {
      glyphCol = mix(col, isCeladon ? vec3(0.90, 0.95, 0.93) : vec3(0.95, 0.92, 0.82), isCeladon ? 0.36 : 0.42);
      inkAlpha = mask * clamp(0.30 + dVal * 0.38, 0.0, 0.70) * (isCeladon ? 0.88 : 1.0);
    } else {
      glyphCol = clamp(mix(vec3(colLum), col, 1.24) * mix(0.68, 0.80, prox) * edgeBoost, 0.0, 0.92);
      inkAlpha = mask * clamp(0.22 + dVal * 0.36, 0.0, 0.58) * (isCeladon ? mix(0.84, 0.96, clamp(edgeMag, 0.0, 1.0)) : 1.0);
    }
    finalRgb = mix(volBg, glyphCol, inkAlpha);
  } else {
    float glowLum = dot(softGlow, vec3(0.30, 0.55, 0.15));
    vec3 volBg = mix(uBaseBg, softGlow, mix(0.06, 0.24, smoothstep(0.12, 0.85, glowLum))) + softGlow * pow(max(glowLum, 0.0), 2.3) * 0.22;
    finalRgb = mix(volBg, col * mix(0.84, 1.18, prox) * edgeBoost, mask * clamp(0.42 + dVal * 0.64, 0.0, 1.0));
  }

  if (uCrossfade > 0.001) finalRgb = mix(finalRgb, texture(uPrevFrame, vUv).rgb, uCrossfade);
  fragColor = vec4(clamp(finalRgb, 0.0, 1.0), 1.0);
}
`;

/* ==========================================================================
   WebGL2 Helpers (Parallel-Compile Aware) & Crisp Monospace Atlas
   ========================================================================== */

const SCENE_SOURCES = Object.freeze({
  underwater: FRAG_UNDERWATER, beach: FRAG_BEACH, milkyway: FRAG_MILKYWAY, dragon: FRAG_DRAGON, kyoto: FRAG_KYOTO, castle: FRAG_CASTLE
});
const POST_UNIFORM_NAMES = Object.freeze([
  'uScene', 'uMeta', 'uAtlas', 'uPrevFrame', 'uGrid', 'uAtlasCount', 'uBaseBg', 'uLightMode', 'uCrossfade'
]);

function hexToVec3(hex) {
  const n = parseInt(hex.slice(1), 16);
  return Object.freeze([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
}

const SCENE_BG_VEC3 = Object.freeze(
  Object.fromEntries(Object.keys(SCENE_PALETTES).map((k) => [k, hexToVec3(SCENE_PALETTES[k].canvas)]))
);

function startAsyncProgram(gl, vertSrc, fragSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (prog) gl.deleteProgram(prog);
    return null;
  }
  gl.shaderSource(vs, vertSrc); gl.compileShader(vs);
  gl.shaderSource(fs, fragSrc); gl.compileShader(fs);
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { prog, vs, fs, ready: false, failed: false, uniforms: null };
}

function finalizeProgramSync(gl, entry) {
  if (!entry || entry.ready || entry.failed) return Boolean(entry?.ready);
  gl.deleteShader(entry.vs);
  gl.deleteShader(entry.fs);
  entry.vs = entry.fs = null;
  if (!gl.getProgramParameter(entry.prog, gl.LINK_STATUS)) {
    gl.deleteProgram(entry.prog);
    entry.prog = null;
    entry.failed = true;
    return false;
  }
  entry.ready = true;
  return true;
}

function deleteProgramEntry(gl, entry) {
  if (!entry) return;
  if (entry.vs) gl.deleteShader(entry.vs);
  if (entry.fs) gl.deleteShader(entry.fs);
  if (entry.prog) gl.deleteProgram(entry.prog);
}

function createTexture2D(gl, unit, filter, w, h, pixels) {
  const tex = gl.createTexture();
  gl.activeTexture(unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (w === null) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return tex;
}

function buildGlyphAtlasCanvas(cellW, cellH, dpr) {
  const gw = Math.max(8, Math.round(cellW * dpr));
  const gh = Math.max(12, Math.round(cellH * dpr));
  const c = document.createElement('canvas');
  c.width = gw * ATLAS_COUNT;
  c.height = gh;
  const g = c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffffff';
  g.font = `600 ${Math.max(8, Math.round(gh * 0.84))}px ${MONO_STACK}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < ATLAS_COUNT; i += 1) {
    if (ATLAS_GLYPHS[i] !== ' ') g.fillText(ATLAS_GLYPHS[i], i * gw + gw * 0.5, gh * 0.52);
  }
  return c;
}

/* ==========================================================================
   Lightweight 2D Fallback (used only if WebGL2 context cannot be created)
   ========================================================================== */

function createFallback2D(canvas, getState) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { hasContext: false, resize: noop, render: noop, destroy: noop };
  let W = 0, H = 0;
  return {
    hasContext: true,
    resize(w, h, dpr) {
      W = w; H = h;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    render(t) {
      const { scene } = getState();
      if (scene === 'off' || W <= 0 || H <= 0) { ctx.clearRect(0, 0, W, H); return; }
      const pal = getSceneColors(scene);
      ctx.fillStyle = pal.canvas;
      ctx.fillRect(0, 0, W, H);
      ctx.font = `600 12px ${MONO_STACK}`;
      ctx.fillStyle = pal.accent;
      for (let y = 16; y < H; y += 16) {
        for (let x = 6; x < W; x += 12) {
          const v = Math.sin(x * 0.015 + t * 0.6) * Math.cos(y * 0.018 - t * 0.4);
          if (v > 0.25) {
            ctx.globalAlpha = 0.2 + v * 0.45;
            ctx.fillText(v > 0.72 ? '*' : (v > 0.48 ? '+' : '.'), x, y);
          }
        }
      }
      ctx.globalAlpha = 1;
    },
    destroy: noop
  };
}

/* ==========================================================================
   Main Exported Controller
   ========================================================================== */

export function createAsciiBackground({
  container, scene = 'milkyway', opacity = 0.9, reducedMotion = false
} = {}) {
  if (!container || typeof document === 'undefined' || typeof window === 'undefined') return NOOP_CONTROLLER;

  let currentScene = VALID_SCENES.has(scene) ? scene : 'milkyway';
  let currentOpacity = clamp(Number.isFinite(opacity) ? opacity : 0.9, 0, 1);
  let paused = false, staticHold = false, contentSkipped = false, userReduced = Boolean(reducedMotion);
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let osReduced = Boolean(mq && mq.matches);
  const isReduced = () => userReduced || osReduced;
  const isStaticOnly = () => userReduced || osReduced || staticHold;

  const canvas = document.createElement('canvas');
  canvas.className = 'at-ascii-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-ag-atelier-owned', '1');
  const syncCanvasOpacityTransition = () => {
    canvas.style.transition = isReduced() ? 'none' : `opacity ${SCENE_CROSSFADE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
  };
  syncCanvasOpacityTransition();
  container.appendChild(canvas);

  const gl = canvas.getContext('webgl2', {
    antialias: false, depth: false, stencil: false, alpha: false,
    preserveDrawingBuffer: false, powerPreference: 'low-power'
  });
  const parallelExt = gl ? gl.getExtension('KHR_parallel_shader_compile') : null;

  let destroyed = false, contextLost = false;
  let W = 0, H = 0, dpr = 1, atlasDpr = 1, cols = 1, rows = 1, fboW = 2, fboH = 2;
  let windowFocused = typeof document.hasFocus === 'function' ? Boolean(document.hasFocus()) : true;
  let resizeTimer = 0, offClearTimer = 0, raf = 0, frameTimer = 0, lastNow = 0, simT = 9.4;

  let vao = null, postEntry = null, fbo = null, colorTex = null, metaTex = null, atlasTex = null;
  let fadePrevFbo = null, fadePrevTex = null, fadePrevW = 0, fadePrevH = 0, dummyPrevTex = null;
  let fadeActive = false, fadeStartMs = 0, fadeMix = 0, compileHoldingPrev = false, fallback = null;
  const sceneEntries = Object.create(null);
  const prewarmTimers = [];

  let glState;
  function resetGlState() {
    glState = {
      vaoBound: false, fbo: undefined, program: null, vpW: -1, vpH: -1,
      texturesDirty: true, prevTexBound: null, postGridCols: -1, postGridRows: -1,
      postScene: '', postCrossfade: -1
    };
  }
  resetGlState();

  const isBlocked = () => destroyed || document.hidden || currentScene === 'off' || contextLost || paused || contentSkipped;
  const clearTimer = (id) => { if (id) window.clearTimeout(id); return 0; };
  const cancelCrossfade = () => { fadeActive = false; fadeStartMs = 0; fadeMix = 0; compileHoldingPrev = false; };
  const bindVaoCached = () => { if (!glState.vaoBound && vao) { gl.bindVertexArray(vao); glState.vaoBound = true; } };
  const bindFboCached = (target) => { if (glState.fbo !== target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target); glState.fbo = target; } };
  const useProgramCached = (prog) => { if (glState.program !== prog) { gl.useProgram(prog); glState.program = prog; } };
  const setViewportCached = (w, h) => {
    if (glState.vpW !== w || glState.vpH !== h) { gl.viewport(0, 0, w, h); glState.vpW = w; glState.vpH = h; }
  };

  function clearPrewarmTimers() {
    for (let i = 0; i < prewarmTimers.length; i += 1) window.clearTimeout(prewarmTimers[i]);
    prewarmTimers.length = 0;
  }

  function createFboAttachments(textures) {
    const fb = gl.createFramebuffer();
    glState.fbo = undefined;
    bindFboCached(fb);
    const bufs = [];
    for (let i = 0; i < textures.length; i += 1) {
      const att = gl.COLOR_ATTACHMENT0 + i;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_2D, textures[i], 0);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
    bindFboCached(null);
    return fb;
  }

  function ensureDummyPrevTex() {
    if (!gl || contextLost) return null;
    if (!dummyPrevTex) {
      dummyPrevTex = createTexture2D(gl, gl.TEXTURE3, gl.NEAREST, 1, 1, new Uint8Array([0, 0, 0, 255]));
      glState.prevTexBound = dummyPrevTex;
    }
    return dummyPrevTex;
  }

  function ensureFadePrevTarget() {
    if (!gl || contextLost || canvas.width < 1 || canvas.height < 1) return false;
    if (fadePrevFbo && fadePrevTex && fadePrevW === canvas.width && fadePrevH === canvas.height) return true;
    if (fadePrevTex) { gl.deleteTexture(fadePrevTex); fadePrevTex = null; }
    if (fadePrevFbo) { gl.deleteFramebuffer(fadePrevFbo); fadePrevFbo = null; }
    fadePrevW = canvas.width;
    fadePrevH = canvas.height;
    fadePrevTex = createTexture2D(gl, gl.TEXTURE3, gl.LINEAR, fadePrevW, fadePrevH, null);
    gl.bindTexture(gl.TEXTURE_2D, ensureDummyPrevTex());
    glState.prevTexBound = dummyPrevTex;
    fadePrevFbo = createFboAttachments([fadePrevTex]);
    glState.texturesDirty = true;
    return true;
  }

  function initPostUniforms(entry) {
    const u = Object.create(null);
    for (const name of POST_UNIFORM_NAMES) u[name] = gl.getUniformLocation(entry.prog, name);
    entry.uniforms = u;
    useProgramCached(entry.prog);
    gl.uniform1i(u.uScene, 0);
    gl.uniform1i(u.uMeta, 1);
    gl.uniform1i(u.uAtlas, 2);
    gl.uniform1i(u.uPrevFrame, 3);
    gl.uniform1f(u.uAtlasCount, ATLAS_COUNT);
    gl.uniform1f(u.uCrossfade, 0.0);
    glState.postCrossfade = 0.0;
  }

  function pollProgramReady(entry, isPost) {
    if (!gl || !entry || entry.failed) return false;
    if (entry.ready) return true;
    if (parallelExt && !gl.getProgramParameter(entry.prog, parallelExt.COMPLETION_STATUS_KHR)) return false;
    if (!finalizeProgramSync(gl, entry)) return false;
    if (isPost) {
      initPostUniforms(entry);
    } else {
      // Link & cache uniforms only; defer driver PSO creation until a scene is actually rendered
      entry.uniforms = { uRes: gl.getUniformLocation(entry.prog, 'uRes'), uTime: gl.getUniformLocation(entry.prog, 'uTime') };
      entry.lastW = entry.lastH = -1;
    }
    return true;
  }

  function kickCompileScene(name) {
    if (!gl || contextLost || !SCENE_SOURCES[name]) return null;
    if (!sceneEntries[name]) sceneEntries[name] = startAsyncProgram(gl, FULLSCREEN_VERT, SCENE_SOURCES[name]);
    return sceneEntries[name];
  }

  function initWebGL() {
    if (!gl) return false;
    resetGlState();
    vao = gl.createVertexArray();
    postEntry = startAsyncProgram(gl, FULLSCREEN_VERT, FRAG_ASCII_POST);
    if (!postEntry || !finalizeProgramSync(gl, postEntry)) return false;
    initPostUniforms(postEntry);
    ensureDummyPrevTex();
    if (currentScene !== 'off') kickCompileScene(currentScene);
    return true;
  }

  function hasPendingCompile() {
    for (const name of RENDERABLE_SCENES) {
      const e = sceneEntries[name];
      if (e && !e.ready && !e.failed) return true;
    }
    return false;
  }

  function queueNextPrewarmStep(delayMs) {
    if (!glReady || staticHold || isBlocked() || !parallelExt) return;
    clearPrewarmTimers();
    const tid = window.setTimeout(() => {
      prewarmTimers.length = 0;
      if (staticHold || isBlocked() || !parallelExt) return;
      // Never compete with an active scene compile, crossfade, or another in-flight prewarm link
      const activeEntry = sceneEntries[currentScene];
      if (fadeActive || (activeEntry && !activeEntry.ready && !activeEntry.failed) || hasPendingCompile()) {
        queueNextPrewarmStep(900);
        return;
      }
      for (const name of RENDERABLE_SCENES) {
        if (!sceneEntries[name]) {
          kickCompileScene(name);
          queueNextPrewarmStep(1200);
          return;
        }
      }
    }, delayMs);
    prewarmTimers.push(tid);
  }

  function schedulePrewarm() {
    if (!glReady || staticHold || isBlocked() || !parallelExt) return;
    queueNextPrewarmStep(1500);
  }

  function rebuildFboAndAtlas() {
    if (!gl || contextLost) return;
    const small = W < 360;
    const cellW = small ? 5 : 8, cellH = small ? 8 : 13;
    cols = Math.max(16, Math.round(W / cellW));
    rows = Math.max(12, Math.round(H / cellH));
    fboW = Math.min(960, Math.max(cols, Math.round(W * 0.42)));
    fboH = Math.min(540, Math.max(rows, Math.round(H * 0.42)));

    if (colorTex) gl.deleteTexture(colorTex);
    if (metaTex) gl.deleteTexture(metaTex);
    if (fbo) gl.deleteFramebuffer(fbo);

    colorTex = createTexture2D(gl, gl.TEXTURE0, gl.LINEAR, fboW, fboH, null);
    metaTex = createTexture2D(gl, gl.TEXTURE1, gl.NEAREST, fboW, fboH, null);
    fbo = createFboAttachments([colorTex, metaTex]);

    const atlasCanvas = buildGlyphAtlasCanvas(cellW, cellH, atlasDpr);
    if (atlasCanvas) {
      if (atlasTex) gl.deleteTexture(atlasTex);
      atlasTex = createTexture2D(gl, gl.TEXTURE2, gl.LINEAR, null, null, atlasCanvas);
    }

    glState.texturesDirty = true;
    glState.prevTexBound = null;
    glState.postGridCols = glState.postGridRows = -1;
    if (fadePrevTex && (fadePrevW !== canvas.width || fadePrevH !== canvas.height)) {
      cancelCrossfade();
      gl.deleteTexture(fadePrevTex);
      if (fadePrevFbo) gl.deleteFramebuffer(fadePrevFbo);
      fadePrevTex = fadePrevFbo = null;
      fadePrevW = fadePrevH = 0;
    }
  }

  const glReady = initWebGL();
  if (!glReady) fallback = createFallback2D(canvas, () => ({ scene: currentScene }));

  function resize() {
    const r = container.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const nw = Math.max(1, Math.round(r.width)), nh = Math.max(1, Math.round(r.height));
    const rawDpr = window.devicePixelRatio || 1;
    const ndpr = Math.min(rawDpr, MAX_DPR), nAtlasDpr = Math.min(rawDpr, MAX_ATLAS_DPR);
    if (nw === W && nh === H && ndpr === dpr && nAtlasDpr === atlasDpr) return false;
    W = nw; H = nh; dpr = ndpr; atlasDpr = nAtlasDpr;
    compileHoldingPrev = false;
    if (glReady && !contextLost) {
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      rebuildFboAndAtlas();
    } else if (fallback) {
      cols = Math.max(1, Math.floor(W / 12));
      rows = Math.max(1, Math.floor(H / 16));
      fallback.resize(W, H, dpr);
    }
    return true;
  }

  function clearWithSceneBase(sceneName) {
    if (!glReady || contextLost) return;
    const bg3 = SCENE_BG_VEC3[sceneName] || SCENE_BG_VEC3.milkyway;
    bindFboCached(null);
    setViewportCached(canvas.width, canvas.height);
    gl.clearColor(bg3[0], bg3[1], bg3[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function drawScenePass(entry, t) {
    entry.drawn = true;
    bindVaoCached();
    bindFboCached(fbo);
    setViewportCached(fboW, fboH);
    useProgramCached(entry.prog);
    if (entry.lastW !== fboW || entry.lastH !== fboH) {
      gl.uniform2f(entry.uniforms.uRes, fboW, fboH);
      entry.lastW = fboW;
      entry.lastH = fboH;
    }
    gl.uniform1f(entry.uniforms.uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function drawPostPass(targetFbo, sceneName, mixPrev, prevTexToBind) {
    const pu = postEntry.uniforms;
    bindVaoCached();
    bindFboCached(targetFbo);
    setViewportCached(canvas.width, canvas.height);
    useProgramCached(postEntry.prog);

    if (glState.texturesDirty) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, colorTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, metaTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      glState.texturesDirty = false;
    }

    const prevTex = prevTexToBind || ensureDummyPrevTex();
    if (glState.prevTexBound !== prevTex) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, prevTex);
      glState.prevTexBound = prevTex;
    }

    if (glState.postGridCols !== cols || glState.postGridRows !== rows) {
      gl.uniform2f(pu.uGrid, cols, rows);
      glState.postGridCols = cols;
      glState.postGridRows = rows;
    }
    if (glState.postScene !== sceneName) {
      const bg3 = SCENE_BG_VEC3[sceneName] || SCENE_BG_VEC3.milkyway;
      gl.uniform3f(pu.uBaseBg, bg3[0], bg3[1], bg3[2]);
      gl.uniform1f(pu.uLightMode, (sceneName === 'beach' || sceneName === 'dragon') ? 1.0 : 0.0);
      glState.postScene = sceneName;
    }
    if (Math.abs(glState.postCrossfade - mixPrev) > 0.0005) {
      gl.uniform1f(pu.uCrossfade, mixPrev);
      glState.postCrossfade = mixPrev;
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function captureOutgoingSceneSnapshot(sceneName, t) {
    if (!glReady || contextLost || !postEntry?.ready || !fbo || !atlasTex || sceneName === 'off' || W <= 0 || H <= 0) return false;
    const prevEntry = sceneEntries[sceneName];
    if (!prevEntry?.ready || !ensureFadePrevTarget()) return false;
    drawScenePass(prevEntry, t);
    drawPostPass(fadePrevFbo, sceneName, 0.0, ensureDummyPrevTex());
    bindFboCached(null);
    return true;
  }

  function renderFrame(t, nowMs) {
    if (currentScene === 'off' || W <= 0 || H <= 0) {
      cancelCrossfade();
      if (glReady && !contextLost) clearWithSceneBase('off');
      else if (fallback) fallback.render(t);
      return true;
    }
    if (!glReady || contextLost) {
      cancelCrossfade();
      if (fallback) fallback.render(t);
      return true;
    }

    const entry = kickCompileScene(currentScene);
    if (!entry || !postEntry?.ready || !fbo || !atlasTex) return false;
    if (!pollProgramReady(entry, false)) {
      if (!compileHoldingPrev) {
        if (fadeActive && fadePrevTex) drawPostPass(null, currentScene, 1.0, fadePrevTex);
        else clearWithSceneBase(currentScene);
        compileHoldingPrev = true;
      }
      return false;
    }
    compileHoldingPrev = false;

    drawScenePass(entry, t);

    let mixPrev = 0.0;
    if (fadeActive && fadePrevTex && !isReduced()) {
      const clockNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : performance.now();
      if (!fadeStartMs) fadeStartMs = clockNow;
      const p = clamp((clockNow - fadeStartMs) / SCENE_CROSSFADE_MS, 0, 1);
      if (p >= 1) cancelCrossfade();
      else { mixPrev = Math.pow(1 - p, 3); fadeMix = mixPrev; }
    } else if (fadeActive) {
      cancelCrossfade();
    }

    drawPostPass(null, currentScene, mixPrev, mixPrev > 0.001 ? fadePrevTex : ensureDummyPrevTex());
    return true;
  }

  /* =============================== Loop =============================== */
  function scheduleNextFrame(delayMs) {
    if (raf || frameTimer) return;
    if (isBlocked()) { lastNow = 0; return; }
    if (delayMs > 4) {
      frameTimer = window.setTimeout(() => {
        frameTimer = 0;
        if (raf) return;
        if (isBlocked()) { lastNow = 0; return; }
        raf = window.requestAnimationFrame(frame);
      }, Math.round(delayMs));
      return;
    }
    raf = window.requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = 0;
    if (isBlocked()) { lastNow = 0; return; }

    const entry = sceneEntries[currentScene];
    const waitingCompile = Boolean(entry && !entry.ready && !entry.failed);
    if (parallelExt && !staticHold && !waitingCompile && !fadeActive) {
      for (const name of RENDERABLE_SCENES) {
        const e = sceneEntries[name];
        if (e && !e.ready && !e.failed && pollProgramReady(e, false)) break;
      }
    }

    const minInterval = 1000 / (windowFocused ? ACTIVE_FPS : BLURRED_FPS);
    if (!waitingCompile && !fadeActive && lastNow && (now - lastNow) < (minInterval - 2)) {
      scheduleNextFrame(minInterval - (now - lastNow) - 4);
      return;
    }

    const dt = lastNow ? Math.min(0.14, (now - lastNow) / 1000) : 0;
    lastNow = now;
    if (!isStaticOnly() && !waitingCompile) simT += dt;
    const painted = renderFrame(simT, now);
    if (isStaticOnly() && painted && !fadeActive) return;
    if (fadeActive && painted) raf = window.requestAnimationFrame(frame);
    else if (waitingCompile) scheduleNextFrame(32);
    else scheduleNextFrame(Math.max(0, minInterval - 8));
  }

  function start() {
    if (raf || frameTimer || isBlocked()) return;
    if (isStaticOnly() && renderFrame(simT)) return;
    raf = window.requestAnimationFrame(frame);
  }

  function stop() {
    frameTimer = clearTimer(frameTimer);
    if (raf) window.cancelAnimationFrame(raf);
    raf = lastNow = 0;
  }

  /* ============================== Events ============================== */
  const cleanups = [];
  const listen = (obj, ev, fn) => { obj.addEventListener(ev, fn); cleanups.push(() => obj.removeEventListener(ev, fn)); };

  listen(canvas, 'webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    clearPrewarmTimers();
    cancelCrossfade();
    offClearTimer = clearTimer(offClearTimer);
    fadePrevTex = fadePrevFbo = dummyPrevTex = null;
    fadePrevW = fadePrevH = 0;
    resetGlState();
    stop();
  });
  listen(canvas, 'webglcontextrestored', () => {
    contextLost = false;
    for (const k of Object.keys(sceneEntries)) delete sceneEntries[k];
    if (initWebGL()) { rebuildFboAndAtlas(); start(); }
  });
  listen(document, 'visibilitychange', () => { if (document.hidden) stop(); else start(); });
  listen(window, 'blur', () => { windowFocused = false; });
  listen(window, 'focus', () => {
    if (!windowFocused) {
      windowFocused = true;
      frameTimer = clearTimer(frameTimer);
      lastNow = 0;
      if (!isBlocked() && !isStaticOnly()) start();
    }
  });
  if (typeof container.addEventListener === 'function') {
    listen(container, 'contentvisibilityautostatechange', (ev) => {
      const skipped = Boolean(ev && ev.skipped);
      if (skipped === contentSkipped) return;
      contentSkipped = skipped;
      if (contentSkipped) stop(); else if (!isBlocked()) start();
    });
  }
  if (mq && typeof mq.addEventListener === 'function') {
    listen(mq, 'change', (e) => {
      osReduced = e.matches;
      syncCanvasOpacityTransition();
      if (isReduced()) cancelCrossfade();
      stop(); start();
    });
  }
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (destroyed || paused) return;
      resizeTimer = clearTimer(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = 0;
        if (!destroyed && !paused && resize()) renderFrame(simT);
      }, RESIZE_DEBOUNCE_MS);
    });
    ro.observe(container);
    cleanups.push(() => ro.disconnect());
  }

  resize();
  canvas.style.opacity = currentScene === 'off' ? '0' : String(currentOpacity);
  renderFrame(simT);
  start();

  return {
    setScene(next) {
      const s = VALID_SCENES.has(next) ? next : 'milkyway';
      if (s === currentScene) return;
      const prevScene = currentScene;
      offClearTimer = clearTimer(offClearTimer);
      syncCanvasOpacityTransition();

      if (s === 'off') {
        clearPrewarmTimers();
        cancelCrossfade();
        currentScene = 'off';
        stop();
        canvas.style.opacity = '0';
        if (isReduced() || paused || prevScene === 'off') renderFrame(simT);
        else offClearTimer = window.setTimeout(() => {
          offClearTimer = 0;
          if (!destroyed && currentScene === 'off') renderFrame(simT);
        }, SCENE_CROSSFADE_MS + 30);
        return;
      }

      const canGpuCrossfade = !isStaticOnly() && !paused && !contentSkipped && !document.hidden
        && glReady && !contextLost && prevScene !== 'off' && W > 0 && H > 0;
      if (canGpuCrossfade) {
        const nowMs = performance.now();
        if (fadeActive && fadePrevTex && fadeStartMs > 0 && (nowMs - fadeStartMs) < 110) {
          fadeStartMs = 0; fadeMix = 1.0;
        } else if (captureOutgoingSceneSnapshot(prevScene, simT)) {
          fadeActive = true; fadeStartMs = 0; fadeMix = 1.0;
        } else {
          cancelCrossfade();
        }
      } else {
        cancelCrossfade();
      }

      currentScene = s;
      compileHoldingPrev = false;
      clearPrewarmTimers();
      canvas.style.opacity = String(currentOpacity);
      const nextEntry = kickCompileScene(currentScene);
      stop();
      if (paused) return;
      // Defer first-ever GPU draw of a newly linked scene by one RAF so click UI feedback & CSS paint commit immediately
      if (!isStaticOnly() && nextEntry && !nextEntry.drawn) {
        if (fadeActive && fadePrevTex) {
          drawPostPass(null, currentScene, 1.0, fadePrevTex);
          compileHoldingPrev = true;
        }
        lastNow = 0;
        start();
        return;
      }
      const nowMs = performance.now();
      const painted = renderFrame(simT, nowMs);
      if (isStaticOnly() && painted) { stop(); return; }
      lastNow = painted ? nowMs : 0;
      start();
    },
    setOpacity(next) {
      if (typeof next !== 'number' || !Number.isFinite(next)) return;
      currentOpacity = clamp(next, 0, 1);
      canvas.style.opacity = currentScene === 'off' ? '0' : String(currentOpacity);
    },
    setPalette: noop,
    setPaused(next) {
      const p = Boolean(next);
      if (p === paused) return;
      paused = p;
      resizeTimer = clearTimer(resizeTimer);
      if (paused) { clearPrewarmTimers(); stop(); return; }
      if (!destroyed && !document.hidden && !contextLost && !contentSkipped) {
        resize();
        if (currentScene !== 'off') {
          const painted = renderFrame(simT);
          if (!isStaticOnly() || !painted) { lastNow = painted ? performance.now() : 0; start(); }
        }
      }
    },
    setStaticHold(next) {
      const h = Boolean(next);
      if (h === staticHold) return;
      staticHold = h;
      if (staticHold) { clearPrewarmTimers(); cancelCrossfade(); stop(); return; }
      if (!isBlocked()) { lastNow = 0; start(); }
    },
    setReducedMotion(next) {
      userReduced = Boolean(next);
      syncCanvasOpacityTransition();
      if (isStaticOnly()) cancelCrossfade();
      stop();
      if (!paused && !contentSkipped) start();
    },
    prewarm() { schedulePrewarm(); },
    prewarmScene(name) {
      if (!glReady || contextLost || staticHold || isBlocked() || !parallelExt) return;
      if (!SCENE_SOURCES[name] || sceneEntries[name]) return;
      clearPrewarmTimers();
      kickCompileScene(name);
      queueNextPrewarmStep(1800);
    },
    refresh() {
      resizeTimer = clearTimer(resizeTimer);
      if (paused || contentSkipped) return;
      const r = container.getBoundingClientRect();
      if (r.width >= 1 && r.height >= 1) { W = 0; resize(); }
      renderFrame(simT);
    },
    getDebugInfo() {
      const renderer = destroyed ? 'none' : (glReady && !contextLost ? 'webgl2' : (fallback?.hasContext ? '2d' : 'none'));
      const active = !isBlocked() && !isStaticOnly();
      return {
        renderer, scene: currentScene, paused, staticHold, reducedMotion: isReduced(),
        width: W, height: H, cols, rows, parallelCompile: Boolean(parallelExt),
        targetFps: active ? (windowFocused ? ACTIVE_FPS : BLURRED_FPS) : 0,
        crossfading: fadeActive, crossfadeDurationMs: SCENE_CROSSFADE_MS
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelCrossfade();
      offClearTimer = clearTimer(offClearTimer);
      resizeTimer = clearTimer(resizeTimer);
      stop();
      clearPrewarmTimers();
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      if (gl && !contextLost) {
        gl.bindVertexArray(null);
        gl.useProgram(null);
        if (fbo) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, null, 0);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
        if (fadePrevFbo) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fadePrevFbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
        for (let unit = 0; unit < 4; unit += 1) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, null); }
        for (const k of Object.keys(sceneEntries)) { deleteProgramEntry(gl, sceneEntries[k]); delete sceneEntries[k]; }
        deleteProgramEntry(gl, postEntry);
        postEntry = null;
        for (const t of [colorTex, metaTex, atlasTex, fadePrevTex, dummyPrevTex]) if (t) gl.deleteTexture(t);
        for (const fb of [fadePrevFbo, fbo]) if (fb) gl.deleteFramebuffer(fb);
        if (vao) gl.deleteVertexArray(vao);
        colorTex = metaTex = atlasTex = fadePrevTex = dummyPrevTex = fadePrevFbo = fbo = vao = null;
        fadePrevW = fadePrevH = 0;
      }
      resetGlState();
      if (fallback) { fallback.destroy(); fallback = null; }
      canvas.width = canvas.height = 0;
      canvas.remove();
    }
  };
}

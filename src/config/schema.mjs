/** Antigravity Atelier — Configuration Schema (browser-safe pure ESM, zero Node built-ins). */

export const VALID_ASCII_SCENES = Object.freeze(['off', 'underwater', 'beach', 'milkyway', 'dragon', 'kyoto', 'castle']);
export const VALID_SCENES = VALID_ASCII_SCENES;
export const VALID_EFFORT_LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh']);
export const VALID_SOUND_PROFILES = Object.freeze(['focused', 'full']);
export const SCENE_PALETTE_MAP = Object.freeze(Object.fromEntries(VALID_ASCII_SCENES.map((s) => [s, s])));

export const DEFAULT_CONFIG = Object.freeze({
  asciiScene: 'milkyway',
  asciiOpacity: 0.90,
  messageBoxes: true,
  messageBoxOpacity: 0.50,
  effortSlider: true,
  effortSpill: 0.85,
  effortLevel: 'high',
  soundEffects: true,
  soundVolume: 0.65,
  soundProfile: 'focused',
  completionChime: true,
  thinkingPulse: true,
  reducedMotion: false
});

const CONFIG_KEYS = Object.freeze(Object.keys(DEFAULT_CONFIG));
const isPlainRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const pickEnum = (v, allowed, fb) => (typeof v === 'string' && allowed.includes(v) ? v : fb);
const pickBool = (v, fb) => (typeof v === 'boolean' ? v : fb);
const pickUnit = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fb);

function resolveScene(src, fb) {
  if (typeof src.asciiScene === 'string') return pickEnum(src.asciiScene, VALID_ASCII_SCENES, fb);
  for (const key of ['scene', 'palette']) {
    if (typeof src[key] === 'string' && VALID_ASCII_SCENES.includes(src[key])) return src[key];
  }
  return fb;
}

function sanitizeWithFallback(raw, fb) {
  const s = isPlainRecord(raw) ? raw : {};
  return {
    asciiScene: resolveScene(s, fb.asciiScene),
    asciiOpacity: pickUnit(s.asciiOpacity, fb.asciiOpacity),
    messageBoxes: pickBool(s.messageBoxes, fb.messageBoxes),
    messageBoxOpacity: pickUnit(s.messageBoxOpacity, fb.messageBoxOpacity),
    effortSlider: pickBool(s.effortSlider, fb.effortSlider),
    effortSpill: pickUnit(s.effortSpill, fb.effortSpill),
    effortLevel: pickEnum(s.effortLevel, VALID_EFFORT_LEVELS, fb.effortLevel),
    soundEffects: pickBool(s.soundEffects, fb.soundEffects),
    soundVolume: pickUnit(s.soundVolume, fb.soundVolume),
    soundProfile: pickEnum(s.soundProfile, VALID_SOUND_PROFILES, fb.soundProfile),
    completionChime: pickBool(s.completionChime, fb.completionChime),
    thinkingPulse: pickBool(s.thinkingPulse, fb.thinkingPulse),
    reducedMotion: pickBool(s.reducedMotion, fb.reducedMotion)
  };
}

export function getPaletteForScene(scene) {
  return typeof scene === 'string' && Object.hasOwn(SCENE_PALETTE_MAP, scene)
    ? SCENE_PALETTE_MAP[scene]
    : DEFAULT_CONFIG.asciiScene;
}

export function isValidPatchKey(key) {
  return typeof key === 'string' && Object.hasOwn(DEFAULT_CONFIG, key);
}

export function sanitizeConfig(raw) {
  return sanitizeWithFallback(raw, DEFAULT_CONFIG);
}

export function mergeConfig(base, patch) {
  const cleanBase = sanitizeConfig(base);
  if (!isPlainRecord(patch)) return cleanBase;
  const picked = {};
  for (const key of CONFIG_KEYS) {
    if (Object.hasOwn(patch, key) && patch[key] !== undefined) picked[key] = patch[key];
  }
  return sanitizeWithFallback(picked, cleanBase);
}

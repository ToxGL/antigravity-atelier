/**
 * Antigravity Atelier v0.4 — Precision Horology Glass Elemental Effort Slider
 *
 * Pure browser ESM, zero dependencies, zero network, zero innerHTML.
 * Supports 2, 3, or 4 dynamic stops across Frost (Low), Liquid (Medium),
 * Vapor (High), and Cosmos (Extra High) for both dark and daylight glass.
 */

const LEVEL_CATALOG = Object.freeze({
  low: Object.freeze({ id: 'low', label: 'Low', element: 'Frost', key: 'frost' }),
  medium: Object.freeze({ id: 'medium', label: 'Medium', element: 'Liquid', key: 'liquid' }),
  high: Object.freeze({ id: 'high', label: 'High', element: 'Vapor', key: 'vapor' }),
  xhigh: Object.freeze({ id: 'xhigh', label: 'Extra High', element: 'Cosmos', key: 'cosmos' })
});

const DEFAULT_LEVEL_IDS = Object.freeze(['low', 'medium', 'high', 'xhigh']);
const VALID_SCENES = new Set(['milkyway', 'underwater', 'beach', 'dragon', 'kyoto', 'castle', 'off']);
const LIGHT_SCENES = new Set(['beach', 'dragon']);
const MAX_DPR = 2;
const THUMB_HALF_W = 6; // 12px crystal thumb -> 0%..100% full trough travel
const MAX_PARTICLES = 88;
const IDLE_FPS = 30;
const COSMOS_IDLE_FPS = 48;
const BLURRED_FPS = 10;
const WHITE_RGB = Object.freeze([255, 255, 255]);
const LIQUID_LINE = Object.freeze([[132, 240, 234], [10, 146, 164]]);

const INK = Object.freeze([
  { frost: [184, 224, 250], liquid: [72, 212, 206], vapor: [242, 180, 128], cosmos: [170, 150, 250] },
  { frost: [14, 124, 184], liquid: [8, 138, 146], vapor: [202, 102, 48], cosmos: [104, 72, 218] }
]);

const ULTRA_STOPS = Object.freeze([
  [
    [86, 212, 218], [96, 172, 250], [134, 128, 250], [188, 130, 248],
    [236, 142, 198], [248, 198, 138], [224, 152, 206], [126, 166, 248]
  ],
  [
    [14, 148, 184], [38, 112, 214], [108, 76, 216], [178, 66, 174],
    [210, 88, 118], [216, 134, 62], [182, 86, 162], [62, 114, 210]
  ]
]);

const band3 = (cEdge, cMid) => [[0, `rgba(${cEdge},0)`], [0.5, `rgba(${cMid})`], [1, `rgba(${cEdge},0)`]];

// Constant gradient stop tables indexed by [dark, light]
const GRAD_STOPS = Object.freeze({
  frostMist: [
    [[0, 'rgba(184,228,255,0.24)'], [0.45, 'rgba(154,212,248,0.09)'], [1, 'rgba(154,212,248,0)']],
    [[0, 'rgba(32,144,204,0.24)'], [0.45, 'rgba(72,174,224,0.10)'], [1, 'rgba(72,174,224,0)']]
  ],
  frostFill: [
    [[0, 'rgba(64,122,174,0.86)'], [0.55, 'rgba(148,204,242,0.94)'], [1, 'rgba(218,242,255,0.98)']],
    [[0, 'rgba(14,102,162,0.90)'], [0.55, 'rgba(38,148,206,0.95)'], [1, 'rgba(104,192,236,0.98)']]
  ],
  frostFacet: [
    [[0, 'rgba(255,255,255,0)'], [0.46, 'rgba(232,248,255,0.26)'], [0.54, 'rgba(255,255,255,0.36)'], [1, 'rgba(255,255,255,0)']],
    [[0, 'rgba(255,255,255,0)'], [0.46, 'rgba(244,252,255,0.34)'], [0.54, 'rgba(255,255,255,0.44)'], [1, 'rgba(255,255,255,0)']]
  ],
  liquidFill: [
    [[0, 'rgba(78,222,218,0.95)'], [0.55, 'rgba(24,146,170,0.96)'], [1, 'rgba(12,92,128,0.98)']],
    [[0, 'rgba(24,178,186,0.96)'], [0.52, 'rgba(10,138,156,0.97)'], [1, 'rgba(8,98,126,0.99)']]
  ],
  liquidCaust1: [band3('218,255,252', '214,255,252,0.26'), band3('218,255,252', '232,255,254,0.34')],
  liquidCaust2: [band3('196,250,255', '180,248,255,0.16'), band3('196,250,255', '214,252,255,0.22')],
  vaporFill: [
    [[0, 'rgba(150,78,68,0.88)'], [0.46, 'rgba(220,138,92,0.95)'], [0.82, 'rgba(244,186,132,0.98)'], [1, 'rgba(255,224,184,1)']],
    [[0, 'rgba(164,70,50,0.92)'], [0.48, 'rgba(212,112,56,0.96)'], [0.84, 'rgba(236,156,84,0.98)'], [1, 'rgba(248,192,118,1)']]
  ],
  vaporTherm1: [band3('255,238,208', '255,240,212,0.30'), band3('255,238,208', '255,244,218,0.38')],
  vaporTherm2: [band3('255,226,194', '255,222,188,0.18'), band3('255,226,194', '255,236,204,0.24')],
  cosmosWave1: [
    [[0, 'rgba(255,255,255,0)'], [0.55, 'rgba(196,234,255,0.26)'], [0.84, 'rgba(255,255,255,0.68)'], [1, 'rgba(255,255,255,0)']],
    [[0, 'rgba(255,255,255,0)'], [0.55, 'rgba(186,226,255,0.24)'], [0.84, 'rgba(255,255,255,0.62)'], [1, 'rgba(255,255,255,0)']]
  ],
  cosmosWave2: [
    [[0, 'rgba(255,255,255,0)'], [0.76, 'rgba(248,232,255,0.36)'], [1, 'rgba(255,255,255,0)']],
    [[0, 'rgba(255,255,255,0)'], [0.76, 'rgba(255,240,252,0.34)'], [1, 'rgba(255,255,255,0)']]
  ],
  cosmosWake: [
    [[0, 'rgba(255,255,255,0)'], [0.65, 'rgba(202,236,255,0.34)'], [1, 'rgba(255,255,255,0.78)']],
    [[0, 'rgba(255,255,255,0)'], [0.65, 'rgba(180,224,255,0.28)'], [1, 'rgba(255,255,255,0.68)']]
  ],
  topSheen: [
    [[0, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']],
    [[0, 'rgba(255,255,255,0.34)'], [1, 'rgba(255,255,255,0)']]
  ],
  botDepth: [
    [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.18)']],
    [[0, 'rgba(0,0,0,0)'], [1, 'rgba(8,36,56,0.14)']]
  ],
  horizonMask: [[0, 'rgba(0,0,0,0)'], [0.35, 'rgba(0,0,0,0.18)'], [0.75, 'rgba(0,0,0,0.78)'], [1, 'rgba(0,0,0,1)']]
});

const SPRITE_SPECS = Object.freeze([
  ['vaporChampagneDark', 64, [252, 218, 174]], ['vaporCopperDark', 64, [230, 138, 96]],
  ['vaporAmberLight', 64, [224, 130, 62]], ['vaporRoseLight', 64, [196, 86, 54]],
  ['steamDark', 64, [238, 246, 255]], ['steamLight', 64, [168, 214, 232]],
  ['nebulaDarkA', 128, [122, 108, 246]], ['nebulaDarkB', 128, [74, 172, 238]],
  ['nebulaLightA', 128, [96, 72, 216]], ['nebulaLightB', 128, [18, 138, 198]]
]);

const noop = () => {};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`;
const rgbaStr = (rgb, a) => `rgba(${rgb},${a.toFixed(3)})`;

function hash(i) {
  let n = Math.imul((i | 0) + 0x9e3779b9, 1597334677);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967295;
}

function sampleUltraColor(phase, isLight = false, out = null) {
  const stops = ULTRA_STOPS[isLight ? 1 : 0];
  const n = stops.length;
  const scaled = (((phase % 1) + 1) % 1) * n;
  const i0 = Math.floor(scaled) % n;
  const i1 = (i0 + 1) % n;
  const u = smooth(scaled - Math.floor(scaled));
  const a = stops[i0];
  const b = stops[i1];
  const dst = out || [0, 0, 0];
  for (let c = 0; c < 3; c += 1) dst[c] = Math.round(a[c] + (b[c] - a[c]) * u);
  return dst;
}

function normalizeLevels(rawLevels) {
  const out = [];
  const seen = new Set();
  for (const item of (Array.isArray(rawLevels) && rawLevels.length > 0 ? rawLevels : DEFAULT_LEVEL_IDS)) {
    const id = typeof item === 'string' ? item : item?.id;
    if (typeof id === 'string' && Object.hasOwn(LEVEL_CATALOG, id) && !seen.has(id)) {
      seen.add(id);
      out.push(LEVEL_CATALOG[id]);
    }
  }
  return out.length > 0 ? out : DEFAULT_LEVEL_IDS.map((id) => LEVEL_CATALOG[id]);
}

export function isLightEffortScene(scene) {
  return typeof scene === 'string' && LIGHT_SCENES.has(scene);
}

function resolveScene(scene, palette) {
  if (VALID_SCENES.has(scene)) return scene;
  if (VALID_SCENES.has(palette)) return palette;
  const attr = typeof document !== 'undefined' ? document.documentElement?.getAttribute('data-ag-scene') : null;
  return VALID_SCENES.has(attr) ? attr : 'milkyway';
}

function makeEl(tag, className, attrs) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function applyStops(grad, stops) {
  for (let i = 0; i < stops.length; i += 1) grad.addColorStop(stops[i][0], stops[i][1]);
  return grad;
}

function fillLinear(ctx, x0, y0, x1, y1, stops, rx, ry, rw, rh) {
  ctx.fillStyle = applyStops(ctx.createLinearGradient(x0, y0, x1, y1), stops);
  ctx.fillRect(rx, ry, rw, rh);
}

function fillRadialRect(ctx, cx, cy, r0, r1, stops, rx, ry, rw, rh) {
  ctx.fillStyle = applyStops(ctx.createRadialGradient(cx, cy, r0, cx, cy, r1), stops);
  ctx.fillRect(rx, ry, rw, rh);
}

function drawEllipseGlow(ctx, cx, cy, sx, sy, r0, r, stops) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);
  ctx.fillStyle = applyStops(ctx.createRadialGradient(0, 0, r0, 0, 0, r), stops);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDiamond(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.moveTo(x, y - ry);
  ctx.lineTo(x + rx, y);
  ctx.lineTo(x, y + ry);
  ctx.lineTo(x - rx, y);
  ctx.closePath();
  ctx.fill();
}

function drawWedge(ctx, x0, x1, cy, y0, y1, stops) {
  ctx.fillStyle = applyStops(ctx.createLinearGradient(x0, cy, x1, cy), stops);
  ctx.beginPath();
  ctx.moveTo(x1, cy - y1);
  ctx.lineTo(x0, cy - y0);
  ctx.lineTo(x0, cy + y0);
  ctx.lineTo(x1, cy + y1);
  ctx.closePath();
  ctx.fill();
}

function drawCometStreak(ctx, x, y, tx, ty, col, headA, midStop, midA, lw, coreR, coreA) {
  ctx.strokeStyle = applyStops(ctx.createLinearGradient(x, y, tx, ty), [
    [0, rgbaStr('255,255,255', headA)], [midStop, rgba(col, midA)], [1, rgba(col, 0)]
  ]);
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.fillStyle = rgbaStr('255,255,255', coreA);
  ctx.beginPath();
  ctx.arc(x, y, coreR, 0, Math.PI * 2);
  ctx.fill();
}

function drawSoftPuff(ctx, x, y, wSpan, hSpan, mainSprite, mainA, coreSprite, coreA, coreScale) {
  ctx.globalAlpha = mainA;
  if (mainSprite) ctx.drawImage(mainSprite, x - wSpan * 0.5, y - hSpan * 0.5, wSpan, hSpan);
  if (coreSprite && coreA > 0) {
    ctx.globalAlpha = coreA;
    const cw = wSpan * coreScale;
    const ch = hSpan * coreScale;
    ctx.drawImage(coreSprite, x - cw * 0.5, y - ch * 0.5, cw, ch);
  }
  ctx.globalAlpha = 1;
}

function makePuffSprite(size, tint) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = size / 2;
  fillRadialRect(g, r, r, 0, r, [
    [0, rgba(tint, 1)], [0.28, rgba(tint, 0.5)], [0.64, rgba(tint, 0.12)], [1, rgba(tint, 0)]
  ], 0, 0, size, size);
  return c;
}

const NOOP_CONTROLLER = Object.freeze({
  setLevel: noop, setLevels: noop,
  getLevel: () => 'high',
  getLevels: () => [...DEFAULT_LEVEL_IDS],
  setScene: noop, setPalette: noop, setSpillIntensity: noop, setSpill: noop,
  setReducedMotion: noop, triggerResize: noop, destroy: noop
});

export function createEffortSlider({
  mountEl, panelEl, levels, initialLevel = 'high', scene, palette,
  spillIntensity = 0.85, spill: spillOpt, reducedMotion = false, sound, onChange
} = {}) {
  if (!mountEl || typeof document === 'undefined' || typeof window === 'undefined') return NOOP_CONTROLLER;

  let activeLevels = normalizeLevels(levels);
  const maxIdx = () => Math.max(1, activeLevels.length - 1);

  function findIndex(levelId) {
    const idx = activeLevels.findIndex((item) => item.id === levelId);
    if (idx >= 0) return idx;
    if (levelId === 'xhigh') return activeLevels.length - 1;
    if (levelId === 'low') return 0;
    return Math.min(activeLevels.length - 1, Math.max(0, activeLevels.length - 2));
  }

  let committed = findIndex(initialLevel);
  let shown = committed;
  let currentScene = resolveScene(scene, palette);
  const initialSpill = Number.isFinite(spillOpt) ? spillOpt : spillIntensity;
  let spill = clamp(Number.isFinite(initialSpill) ? initialSpill : 0.85, 0, 1);
  let userReduced = Boolean(reducedMotion);
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let osReduced = Boolean(mq && mq.matches);
  const reduced = () => userReduced || osReduced;
  const isLightScene = () =>
    isLightEffortScene(currentScene) ||
    isLightEffortScene(typeof document !== 'undefined' ? document.documentElement?.getAttribute('data-ag-scene') : null);

  let pos = committed, target = committed, vel = 0, snapPulse = 0;
  let dragging = false, pointerId = null, dragOffset = 0;

  /* ------------------------------ DOM ------------------------------ */
  const section = makeEl('div', 'at-effort-section', { 'data-ag-atelier-owned': '1' });
  section.dataset.scene = currentScene;

  const header = makeEl('div', 'at-effort-header');
  const title = makeEl('span', 'at-effort-title');
  title.textContent = 'Reasoning effort';
  const badge = makeEl('span', 'at-effort-badge');
  const badgeLevel = makeEl('span', 'at-effort-badge-level');
  const badgeEl = makeEl('span', 'at-effort-badge-element');
  badge.append(badgeLevel, badgeEl);
  header.append(title, badge);

  const slider = makeEl('div', 'at-effort-slider', {
    role: 'slider', tabindex: '0', 'aria-label': 'Reasoning effort', 'aria-valuemin': '0'
  });
  slider.dataset.dragging = 'false';
  slider.style.touchAction = 'none';

  const track = makeEl('div', 'at-effort-track');
  const trackCanvas = makeEl('canvas', 'at-effort-track-canvas', { 'aria-hidden': 'true' });
  track.appendChild(trackCanvas);
  const ticks = makeEl('div', 'at-effort-ticks', { 'aria-hidden': 'true' });
  const thumb = makeEl('div', 'at-effort-thumb', { 'aria-hidden': 'true' });
  slider.append(track, ticks, thumb);

  const labels = makeEl('div', 'at-effort-labels');
  let tickEls = [], labelBtns = [];

  function rebuildDetentControls() {
    const count = activeLevels.length;
    const mIdx = Math.max(1, count - 1);
    slider.setAttribute('aria-valuemax', String(count - 1));
    ticks.textContent = labels.textContent = '';
    tickEls = [];
    labelBtns = [];

    for (let i = 0; i < count; i += 1) {
      const lvl = activeLevels[i];
      const frac = count === 1 ? 0.5 : i / mIdx;
      const calcLeft = `calc(${THUMB_HALF_W}px + (100% - ${THUMB_HALF_W * 2}px) * ${frac.toFixed(6)})`;

      const tick = makeEl('span', 'at-effort-tick');
      tick.style.left = calcLeft;
      ticks.appendChild(tick);
      tickEls.push(tick);

      const btn = makeEl('button', 'at-effort-label');
      btn.type = 'button';
      btn.dataset.level = lvl.id;
      btn.textContent = lvl.label;
      if (i === 0) { btn.classList.add('is-first'); btn.style.left = '0'; }
      else if (i === count - 1) { btn.classList.add('is-last'); btn.style.right = '0'; }
      else { btn.classList.add('is-mid'); btn.style.left = calcLeft; }
      btn.addEventListener('click', (e) => { e.preventDefault(); target = i; commit(i, true); });
      labels.appendChild(btn);
      labelBtns.push(btn);
    }
  }

  section.append(header, slider, labels);
  mountEl.appendChild(section);

  let backdrop = null, bctx = null, addedRelative = false;
  if (panelEl) {
    if (window.getComputedStyle(panelEl).position === 'static') {
      panelEl.style.position = 'relative';
      addedRelative = true;
    }
    backdrop = makeEl('canvas', 'at-effort-backdrop', { 'aria-hidden': 'true', 'data-ag-atelier-owned': '1' });
    Object.assign(backdrop.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', zIndex: '0', display: 'block', borderRadius: 'inherit'
    });
    panelEl.insertBefore(backdrop, panelEl.firstChild);
    bctx = backdrop.getContext('2d');
  }
  const tctx = trackCanvas.getContext('2d');

  /* ---------------------------- Geometry ---------------------------- */
  let dpr = 1, sliderW = 280, trackW = 278, trackH = 6, panelW = 0, panelH = 0;
  let trackBox = { x: 14, y: 200, w: 280, h: 8 };
  let frostGlints = [], stars = [], panelStars = [];

  function buildTextures() {
    const fCount = clamp(Math.round(trackW / 38), 5, 9);
    frostGlints = Array.from({ length: fCount }, (_, i) => ({
      x: (i + 0.25 + hash(i * 7 + 1) * 0.55) * (trackW / fCount),
      y: 1 + hash(i * 7 + 2) * Math.max(1.5, trackH - 2),
      p: hash(i * 7 + 3) * 6.283,
      r: 0.7 + hash(i * 7 + 4) * 0.55
    }));

    const sCount = clamp(Math.round(trackW / 11), 18, 30);
    stars = Array.from({ length: sCount }, (_, i) => ({
      x: hash(i * 5 + 11) * trackW,
      y: 0.7 + hash(i * 5 + 12) * Math.max(1.6, trackH - 1.4),
      p: hash(i * 5 + 13) * 6.283,
      s: 0.6 + hash(i * 5 + 14) * 0.65,
      speed: 88 + hash(i * 5 + 16) * 86,
      tail: 6 + hash(i * 5 + 17) * 10,
      warm: hash(i * 5 + 15) > 0.7
    }));

    panelStars = [];
    if (panelW > 0 && panelH > 0) {
      const bandTop = Math.max(0, trackBox.y - 44);
      const bandH = Math.max(16, Math.max(bandTop + 24, panelH - 5) - bandTop);
      const pc = clamp(Math.round((panelW * bandH) / 1450), 14, 24);
      panelStars = Array.from({ length: pc }, (_, i) => ({
        x: 8 + hash(i * 9 + 101) * Math.max(8, panelW - 16),
        y: bandTop + hash(i * 9 + 102) * bandH,
        p: hash(i * 9 + 103) * 6.283,
        s: 0.55 + hash(i * 9 + 104) * 0.55,
        sp: 0.55 + hash(i * 9 + 105) * 1.15,
        opal: hash(i * 9 + 106)
      }));
    }
  }

  function resizeCanvas(canvasEl, w, h) {
    const cw = Math.max(1, Math.round(w * dpr));
    const ch = Math.max(1, Math.round(h * dpr));
    if (canvasEl.width !== cw || canvasEl.height !== ch) { canvasEl.width = cw; canvasEl.height = ch; }
  }

  function measure() {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const sr = slider.getBoundingClientRect();
    const tr = track.getBoundingClientRect();
    const nextSliderW = slider.clientWidth || sr.width;
    const nextTrackW = track.clientWidth || tr.width;
    if (nextSliderW > 0) sliderW = nextSliderW;
    if (nextTrackW > 0) { trackW = nextTrackW; trackH = Math.max(4, track.clientHeight || tr.height || 6); }
    resizeCanvas(trackCanvas, trackW, trackH);

    if (panelEl && backdrop) {
      const pr = panelEl.getBoundingClientRect();
      panelW = panelEl.clientWidth || pr.width;
      panelH = panelEl.clientHeight || pr.height;
      const sx = pr.width > 0 ? panelW / pr.width : 1;
      const sy = pr.height > 0 ? panelH / pr.height : 1;
      trackBox = { x: (tr.left - pr.left) * sx, y: (tr.top - pr.top) * sy, w: tr.width * sx, h: tr.height * sy };
      resizeCanvas(backdrop, panelW, panelH);
    }
    buildTextures();
  }

  const detentX = (p, w) => (activeLevels.length <= 1
    ? w * 0.5
    : THUMB_HALF_W + (p / maxIdx()) * Math.max(1, w - THUMB_HALF_W * 2));
  const posFromX = (x, w) => (activeLevels.length <= 1
    ? 0
    : ((x - THUMB_HALF_W) / Math.max(1, w - THUMB_HALF_W * 2)) * maxIdx());
  const fillWidth = (p, w) => {
    const m = activeLevels.length - 1;
    if (m <= 0 || p >= m - 0.002) return w;
    return p <= 0.002 ? Math.min(w, THUMB_HALF_W) : clamp(detentX(p, w), THUMB_HALF_W, w);
  };

  // Reusable per-frame scratch buffers (zero heap churn inside RAF loop)
  const weightsBuf = { frost: 0, liquid: 0, vapor: 0, cosmos: 0 };
  const [inkBuf, cosmosInkBuf, liveInkBuf, auraLBuf, auraMBuf, auraRBuf, starColBuf, dustColBuf, dustBrightBuf] =
    Array.from({ length: 9 }, () => [0, 0, 0]);
  const waveX = new Float32Array(256);
  const waveY = new Float32Array(256);

  function weightsFor(p) {
    weightsBuf.frost = weightsBuf.liquid = weightsBuf.vapor = weightsBuf.cosmos = 0;
    const count = activeLevels.length;
    if (count === 1) { weightsBuf[activeLevels[0].key] = 1; return weightsBuf; }
    const clamped = clamp(p, 0, count - 1);
    const i = Math.min(count - 2, Math.floor(clamped));
    const u = smooth(clamped - i);
    weightsBuf[activeLevels[i].key] += 1 - u;
    weightsBuf[activeLevels[i + 1].key] += u;
    return weightsBuf;
  }

  /* ----------------------------- State ------------------------------ */
  function renderDetent(idx) {
    const safeIdx = clamp(idx, 0, activeLevels.length - 1);
    const meta = activeLevels[safeIdx];
    section.dataset.effort = meta.id;
    badgeLevel.textContent = meta.label;
    badgeEl.textContent = meta.element;
    slider.setAttribute('aria-valuenow', String(safeIdx));
    slider.setAttribute('aria-valuetext', `${meta.label}, ${meta.element}`);
    for (let i = 0; i < activeLevels.length; i += 1) {
      const on = i === safeIdx;
      if (labelBtns[i]) {
        labelBtns[i].classList.toggle('is-active', on);
        if (on) labelBtns[i].setAttribute('aria-current', 'true');
        else labelBtns[i].removeAttribute('aria-current');
      }
      if (tickEls[i]) tickEls[i].classList.toggle('is-passed', i <= safeIdx);
    }
  }

  function syncCosmosStream() {
    if (!sound || typeof sound.setCosmosStream !== 'function') return;
    if (destroyed || document.hidden) { sound.setCosmosStream(false); return; }
    if (!visible && checkPanelVisible()) visible = true;
    if (!visible) { sound.setCosmosStream(false); return; }
    const activeMeta = activeLevels[shown] || activeLevels[committed];
    sound.setCosmosStream(Boolean(activeMeta && activeMeta.id === 'xhigh'), spill);
  }

  function playEffortStepAudio(nextIdx, prevIdx) {
    if (!sound || typeof sound.playEffortStep !== 'function' || !activeLevels[nextIdx]) return;
    sound.playEffortStep(activeLevels[nextIdx].id, (activeLevels[prevIdx] || activeLevels[nextIdx]).id);
  }

  function previewDetent(near, pulse) {
    if (near === shown) return false;
    const prevShown = shown;
    shown = near;
    snapPulse = Math.max(snapPulse, pulse);
    renderDetent(near);
    triggerPhaseTransition(prevShown, near);
    playEffortStepAudio(near, prevShown);
    syncCosmosStream();
    return true;
  }

  function applyExternalDetent(idx, syncAudio) {
    committed = target = shown = idx;
    snapPulse = Math.max(snapPulse, 0.7);
    renderDetent(idx);
    if (reduced()) { pos = idx; vel = 0; }
    if (syncAudio) syncCosmosStream();
    wake();
  }

  function commit(idx, fromUser) {
    const next = clamp(Math.round(idx), 0, activeLevels.length - 1);
    const prevShown = shown;
    const prevCommitted = committed;
    target = next;
    if (shown !== next) {
      shown = next;
      renderDetent(next);
      triggerPhaseTransition(prevShown, next);
      if (fromUser) playEffortStepAudio(next, prevShown);
    }
    if (next !== committed) {
      committed = next;
      snapPulse = 1;
      burst(activeLevels[next].key, next);
      if (prevShown === next && prevCommitted !== next) triggerPhaseTransition(prevCommitted, next);
      if (fromUser && typeof onChange === 'function') { try { onChange(activeLevels[next].id); } catch {} }
    } else if (fromUser) {
      snapPulse = Math.max(snapPulse, 0.45);
    }
    if (reduced()) { pos = next; vel = 0; }
    syncCosmosStream();
    wake();
  }

  /* ---------------------------- Pointer ----------------------------- */
  let dragRectLeft = 0, dragRectScale = 1;
  const localX = (e) => (e.clientX - dragRectLeft) * dragRectScale;

  function onPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    measure();
    const r = slider.getBoundingClientRect();
    dragRectLeft = r.left;
    dragRectScale = r.width > 0 ? sliderW / r.width : 1;
    dragging = true;
    pointerId = e.pointerId;
    try { slider.setPointerCapture(e.pointerId); } catch {}
    slider.dataset.dragging = 'true';
    const p = posFromX(localX(e), sliderW);
    dragOffset = Math.abs(p - pos) < 0.24 ? pos - p : 0;
    target = clamp(p + dragOffset, 0, activeLevels.length - 1);
    previewDetent(clamp(Math.round(target), 0, activeLevels.length - 1), 0.55);
    slider.focus({ preventScroll: true });
    wake();
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== pointerId) return;
    const hi = activeLevels.length - 1;
    let p = posFromX(localX(e), sliderW) + dragOffset;
    if (p < 0) p = -0.1 * (1 - Math.exp(p / 0.42));
    if (p > hi) p = hi + 0.1 * (1 - Math.exp(-(p - hi) / 0.42));
    target = p;
    if (!previewDetent(clamp(Math.round(p), 0, hi), 0.6) && sound && typeof sound.playEffortScrub === 'function') {
      sound.playEffortScrub(clamp(p / maxIdx(), 0, 1));
    }
    wake();
  }

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== pointerId)) return;
    dragging = false;
    slider.dataset.dragging = 'false';
    try { slider.releasePointerCapture(pointerId); } catch {}
    pointerId = null;
    commit(target + clamp(vel * 0.045, -0.42, 0.42), true);
  }

  function onKey(e) {
    const hi = activeLevels.length - 1;
    const map = { ArrowRight: committed + 1, ArrowUp: committed + 1, ArrowLeft: committed - 1, ArrowDown: committed - 1, Home: 0, End: hi };
    if (!Object.hasOwn(map, e.key)) return;
    e.preventDefault();
    commit(clamp(map[e.key], 0, hi), true);
  }

  /* --------------------------- Particles ---------------------------- */
  const particles = [], phaseFx = [], comets = [];
  const sprites = Object.create(null);
  for (const [key, size, rgb] of SPRITE_SPECS) sprites[key] = makePuffSprite(size, rgb);

  let seedCounter = 1;
  const rnd = () => hash(seedCounter++ + ((performance.now() * 1000) | 0));
  const rand = (lo, span) => lo + rnd() * span;
  const spread = (span) => (rnd() - 0.5) * span;
  const clearFx = () => { particles.length = phaseFx.length = comets.length = 0; };
  const fillEndPanelX = () => trackBox.x + detentX(clamp(pos, 0, activeLevels.length - 1), trackBox.w);

  function spawn(kind, elKey, x, y, extra = {}) {
    if (particles.length >= MAX_PARTICLES) {
      if (extra.transition || kind === 'comet') {
        const dropIdx = particles.findIndex((item) => !item.transition);
        if (dropIdx >= 0) particles.splice(dropIdx, 1);
        else return;
      } else return;
    }
    particles.push(Object.assign(
      { kind, el: elKey, x, y, vx: 0, vy: 0, life: 0, max: 1.6, size: 1.2, rot: 0, vrot: 0, tail: 0, transition: false, seed: rnd() * 100 },
      extra
    ));
  }

  function pushPhaseFx(kind, fromIdx, toIdx, maxDur) {
    if (phaseFx.length >= 4) phaseFx.shift();
    phaseFx.push({
      kind, x: trackBox.x + detentX(toIdx, trackBox.w), xFrom: trackBox.x + detentX(fromIdx, trackBox.w),
      tx: detentX(toIdx, trackW), txFrom: detentX(fromIdx, trackW),
      dir: toIdx >= fromIdx ? 1 : -1, life: 0, max: maxDur, seed: rnd() * 100
    });
  }

  function triggerPhaseTransition(fromIdx, toIdx) {
    if (reduced() || fromIdx === toIdx) return;
    const fromKey = activeLevels[fromIdx]?.key;
    const toKey = activeLevels[toIdx]?.key;
    if (!fromKey || !toKey || fromKey === toKey) return;

    const xFrom = trackBox.x + detentX(fromIdx, trackBox.w);
    const x = trackBox.x + detentX(toIdx, trackBox.w);
    const xA = Math.min(xFrom, x);
    const segW = Math.max(28, Math.max(xFrom, x) - xA);
    const y = trackBox.y + trackBox.h / 2;
    const canSpill = Boolean(backdrop && spill > 0.01);

    if ((fromKey === 'frost' && toKey === 'liquid') || (fromKey === 'liquid' && toKey === 'frost') || toKey === 'frost') {
      const freezingIn = toKey === 'frost';
      pushPhaseFx(freezingIn ? 'freeze' : 'thaw', fromIdx, toIdx, freezingIn ? 0.86 : 0.78);
      if (!canSpill) return;
      const mistN = freezingIn ? 7 : 5;
      for (let i = 0; i < mistN; i += 1) {
        spawn('cryo', 'frost', xA + ((i + 0.5) / mistN) * segW + spread(10), y + spread(5), {
          vx: (freezingIn ? -1 : 1) * rand(4, 8), vy: freezingIn ? rand(3, 6) : -rand(4, 6),
          max: rand(0.72, 0.36), size: rand(5.2, 2.8), transition: true
        });
      }
      const glintN = freezingIn ? 11 : 7;
      for (let i = 0; i < glintN; i += 1) {
        spawn('shard', 'frost', xA + ((i + rand(0.2, 0.6)) / glintN) * segW, y + spread(10), {
          vx: (freezingIn ? -1 : 1) * rand(6, 14) + spread(8), vy: (rnd() - 0.62) * 16,
          rot: rnd() * Math.PI * 2, vrot: spread(3.8), max: rand(0.58, 0.38), size: rand(1.05, 0.78), transition: true
        });
      }
      if (!freezingIn) {
        for (let i = 0; i < 8; i += 1) {
          spawn('droplet', 'liquid', xA + ((i + rand(0.3, 0.5)) / 8) * segW, y + spread(6), {
            vx: rand(10, 18), vy: -rand(10, 14), max: rand(0.56, 0.32), size: rand(0.85, 0.65), transition: true
          });
        }
      }
      return;
    }

    if ((fromKey === 'liquid' && toKey === 'vapor') || (fromKey === 'vapor' && toKey === 'liquid') || (fromKey === 'frost' && toKey === 'vapor')) {
      const evap = toKey === 'vapor';
      pushPhaseFx(evap ? 'evaporate' : 'condense', fromIdx, toIdx, evap ? 0.94 : 0.76);
      if (!canSpill) return;
      if (evap) {
        for (let i = 0; i < 10; i += 1) {
          spawn('steam', 'vapor', xA + ((i + rand(0.3, 0.4)) / 10) * segW, y + spread(3), {
            vx: rand(6, 10), vy: -rand(16, 18), max: rand(0.82, 0.44), size: rand(5, 3.2), transition: true
          });
        }
        for (let i = 0; i < 7; i += 1) {
          spawn('ember', 'vapor', xA + ((i + rand(0.2, 0.6)) / 7) * segW, y, {
            vx: rand(4, 12), vy: -rand(18, 20), max: rand(0.62, 0.38), size: rand(0.72, 0.48), transition: true
          });
        }
      } else {
        for (let i = 0; i < 9; i += 1) {
          spawn('droplet', 'liquid', xA + ((i + rand(0.25, 0.5)) / 9) * segW, y - rand(5, 12), {
            vx: -rand(5, 10), vy: rand(8, 12), max: rand(0.54, 0.3), size: rand(0.85, 0.65), transition: true
          });
        }
      }
      return;
    }

    if (toKey === 'cosmos') {
      const xStart = Math.max(trackBox.x, x - Math.max(76, trackBox.w * 0.48));
      pushPhaseFx('comet-ignite', fromIdx, toIdx, 0.7);
      if (!canSpill) return;
      for (let i = 0; i < 12; i += 1) {
        spawn('comet', 'cosmos', xStart + ((i + rnd() * 0.6) / 12) * Math.max(24, x - xStart), y + spread(10), {
          vx: rand(105, 95), vy: spread(6), max: rand(0.3, 0.24), size: rand(1.05, 0.7), tail: rand(18, 22), transition: true
        });
      }
    }
  }

  function burst(elKey, idx) {
    if (!backdrop || reduced()) return;
    const x = trackBox.x + detentX(idx, trackBox.w);
    const y = trackBox.y + trackBox.h / 2;
    if (elKey === 'frost') {
      for (let i = 0; i < 6; i += 1) {
        const a = -Math.PI * rand(0.15, 0.7), s = rand(5, 10);
        spawn('mote', 'frost', x + spread(10), y + spread(4), {
          vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, max: rand(0.95, 0.65), size: rand(0.95, 0.65)
        });
      }
    } else if (elKey === 'liquid') {
      for (let i = 0; i < 5; i += 1) {
        spawn('bubble', 'liquid', x + spread(18), y + spread(3), { vy: -rand(9, 11), max: rand(1, 0.65), size: rand(0.75, 0.7) });
      }
    } else if (elKey === 'vapor') {
      for (let i = 0; i < 5; i += 1) {
        spawn('wisp', 'vapor', x + spread(20), y + 1, { vy: -rand(7, 7), vx: spread(5), max: rand(1.35, 0.75), size: rand(5.5, 2.5) });
      }
      for (let i = 0; i < 3; i += 1) {
        spawn('ember', 'vapor', x + spread(16), y, { vy: -rand(8, 8), vx: spread(6), max: rand(0.9, 0.55), size: rand(0.65, 0.35) });
      }
    } else {
      const burstSpan = Math.max(48, x - trackBox.x);
      for (let i = 0; i < 8; i += 1) {
        spawn('comet', 'cosmos', trackBox.x + rnd() * burstSpan * 0.78, y + spread(8), {
          vx: rand(92, 90), vy: spread(6), max: rand(0.32, 0.24), size: rand(0.95, 0.65), tail: rand(16, 20), transition: true
        });
      }
    }
  }

  function emitAmbient(dt, w) {
    if (!backdrop || spill <= 0.01) return;
    const x0 = trackBox.x, y = trackBox.y + trackBox.h / 2;
    const span = Math.max(12, fillEndPanelX() - x0);
    const k = dt * (0.3 + spill * 0.65);

    if (w.frost > 0.15 && rnd() < k * 2.3 * w.frost) {
      spawn('mote', 'frost', x0 + rnd() * Math.max(32, span), y + (rnd() - 0.45) * 10, {
        vy: -rand(2.4, 3.4), vx: spread(2.6), max: rand(1.35, 0.95), size: rand(0.85, 0.65)
      });
    }
    if (w.liquid > 0.15 && rnd() < k * 2.4 * w.liquid) {
      spawn('bubble', 'liquid', x0 + rnd() * span, y + 1, { vy: -rand(7.5, 8.5), max: rand(1.15, 0.75), size: rand(0.65, 0.7) });
    }
    if (w.vapor > 0.15) {
      if (rnd() < k * 3.4 * w.vapor) {
        spawn('wisp', 'vapor', x0 + rnd() * span, y + 2, { vy: -rand(6.5, 6.5), vx: spread(3.5), max: rand(1.55, 0.85), size: rand(5, 2.4) });
      }
      if (rnd() < k * 1.4 * w.vapor) {
        spawn('ember', 'vapor', x0 + rnd() * span, y, { vy: -rand(6, 7), vx: spread(3), max: rand(1.1, 0.65), size: rand(0.6, 0.35) });
      }
    }
    if (w.cosmos > 0.15) {
      if (rnd() < k * 14 * w.cosmos * (dragging ? 1.65 : 1)) {
        spawn('comet', 'cosmos', x0 + rnd() * Math.max(16, span * 0.82), y + spread(15), {
          vx: rand(92, 96) + Math.min(72, Math.abs(vel) * 16), vy: spread(5), max: rand(0.28, 0.24), size: rand(0.9, 0.68), tail: rand(16, 22)
        });
      }
      if (rnd() < k * 5.2 * w.cosmos) {
        spawn('dust', 'cosmos', x0 + rnd() * Math.max(16, span * 0.85), y + spread(12), {
          vx: rand(30, 38), vy: spread(5), max: rand(0.78, 0.55), size: rand(0.65, 0.52)
        });
      }
    }
    if (w.cosmos > 0.55 && comets.length < 3 && panelW > 80 && rnd() < dt * 1.8) {
      comets.push({
        x: trackBox.x + trackBox.w * rand(0.02, 0.34), y: Math.max(8, trackBox.y - rand(3, 22)),
        life: 0, max: rand(0.36, 0.2), dir: 1, span: rand(112, 72), tail: rand(36, 22), slope: spread(5), hue: rnd()
      });
    }
  }

  function stepParticles(dt, t, w) {
    const maxCometX = fillEndPanelX() + 2;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt * (!p.transition && (w[p.el] || 0) < 0.08 ? 4.5 : 1);
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      if (p.kind === 'wisp') { p.vx = (p.vx + Math.sin(t * 1.1 + p.y * 0.055 + p.seed) * 7.5 * dt) * 0.96; p.size += dt * 6.2; }
      else if (p.kind === 'steam') { p.vx = (p.vx + Math.sin(t * 3 + p.y * 0.08 + p.seed) * 10 * dt) * 0.95; p.vy *= 0.975; p.size += dt * 11.5; }
      else if (p.kind === 'cryo') { p.vx *= 0.94; p.vy *= 0.95; p.size += dt * 7.2; }
      else if (p.kind === 'shard') { p.vx *= 0.94; p.vy *= 0.95; p.rot += p.vrot * dt; }
      else if (p.kind === 'droplet') { p.vx *= 0.95; p.vy += 40 * dt; }
      else if (p.kind === 'comet') { p.vx *= 0.99; p.vy *= 0.96; if (p.x > maxCometX) { particles.splice(i, 1); continue; } }
      else if (p.kind === 'bubble') { p.x += Math.sin(t * 3.6 + p.seed) * 3.4 * dt; }
      else if (p.kind === 'ember') { p.vx = (p.vx + Math.sin(t * 2.4 + p.seed) * 4.2 * dt) * 0.97; }
      else { p.vx *= 0.975; p.vy *= 0.982; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = phaseFx.length - 1; i >= 0; i -= 1) {
      if ((phaseFx[i].life += dt) >= phaseFx[i].max) phaseFx.splice(i, 1);
    }
    const cometDecay = w.cosmos < 0.08 ? 4.5 : 1;
    for (let i = comets.length - 1; i >= 0; i -= 1) {
      if ((comets[i].life += dt * cometDecay) >= comets[i].max) comets.splice(i, 1);
    }
  }

  function mixInk(w, t = 0, isLight = false) {
    const base = INK[isLight ? 1 : 0];
    const cosmosRgb = reduced() ? base.cosmos : sampleUltraColor(t * 0.44 + 0.15, isLight, cosmosInkBuf);
    for (let c = 0; c < 3; c += 1) {
      inkBuf[c] = (base.frost[c] * w.frost + base.liquid[c] * w.liquid + base.vapor[c] * w.vapor + cosmosRgb[c] * w.cosmos) | 0;
    }
    return inkBuf;
  }

  /* ---------------------------- Drawing ----------------------------- */
  function drawTrack(t, w, isLight) {
    if (!tctx) return;
    const W = trackW, H = trackH, li = isLight ? 1 : 0, isRed = reduced();
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.clearRect(0, 0, W, H);
    const fx = fillWidth(clamp(pos, 0, activeLevels.length - 1), W);
    const slosh = clamp(vel * 0.16, -1.35, 1.35);
    const fillBand = (cx, half, stops) => fillLinear(tctx, cx - half, 0, cx + half, 0, stops, 0, 0, fx, H);
    const twSq = (rate, phase) => Math.pow(0.5 + 0.5 * Math.sin(t * rate + phase), 2);

    // Subtle frost condensation extending ahead of the thumb at Low
    if (w.frost > 0.02) {
      const mistSpan = Math.min(W - fx, Math.max(54, W * 0.24));
      if (mistSpan > 2) {
        tctx.save();
        tctx.globalAlpha = w.frost;
        fillLinear(tctx, fx, 0, fx + mistSpan, 0, GRAD_STOPS.frostMist[li], fx, 0, mistSpan, H);
        for (const f of frostGlints) {
          if (f.x <= fx || f.x > fx + mistSpan * 0.82) continue;
          const a = (isRed ? 0.45 : 0.22 + 0.48 * twSq(1.45, f.p)) * (1 - (f.x - fx) / (mistSpan * 0.85));
          tctx.fillStyle = rgbaStr(isLight ? '18,124,186' : '224,246,255', a * (isLight ? 0.62 : 0.68));
          drawDiamond(tctx, f.x, f.y, f.r * 0.65, f.r * 0.85);
        }
        tctx.restore();
      }
    }

    tctx.save();
    tctx.beginPath();
    tctx.rect(0, 0, fx, H);
    tctx.clip();

    // 1. Frost
    if (w.frost > 0.01) {
      tctx.globalAlpha = w.frost;
      fillLinear(tctx, 0, 0, Math.max(fx, 1), 0, GRAD_STOPS.frostFill[li], 0, 0, fx, H);
      const bx1 = (isRed ? 0.35 : ((t * 0.14) % 1.4) - 0.2) * Math.max(W, 1);
      const bHalf = Math.max(26, W * 0.14);
      fillLinear(tctx, bx1 - bHalf, 0, bx1 + bHalf, H, GRAD_STOPS.frostFacet[li], 0, 0, fx, H);
      for (const f of frostGlints) {
        if (f.x > fx) continue;
        const a = isRed ? 0.42 : 0.22 + 0.46 * twSq(1.45, f.p);
        tctx.fillStyle = rgbaStr(isLight ? '255,255,255' : '242,251,255', a * (isLight ? 0.85 : 0.78));
        drawDiamond(tctx, f.x, f.y, f.r * 0.75, f.r);
      }
    }

    // 2. Liquid
    if (w.liquid > 0.01) {
      tctx.globalAlpha = w.liquid;
      tctx.fillStyle = isLight ? 'rgba(10,94,118,0.24)' : 'rgba(10,56,78,0.50)';
      tctx.fillRect(0, 0, fx, H);

      let waveCount = 0;
      const phaseA = isRed ? 0 : t * 2.1, phaseB = isRed ? 0 : t * 1.15, invFx = 1 / Math.max(fx, 1);
      tctx.beginPath();
      tctx.moveTo(0, H);
      for (let x = 0; x <= fx + 2; x += 2) {
        const y = H * 0.22 + Math.sin(x * 0.075 - phaseA) * 0.52 + Math.sin(x * 0.036 + phaseB) * 0.3 + slosh * (x * invFx - 0.5);
        if (waveCount < waveX.length) { waveX[waveCount] = x; waveY[waveCount] = y; waveCount += 1; }
        tctx.lineTo(x, y);
      }
      tctx.lineTo(fx + 2, H);
      tctx.closePath();

      tctx.save();
      tctx.fillStyle = applyStops(tctx.createLinearGradient(0, 0, 0, H), GRAD_STOPS.liquidFill[li]);
      tctx.fill();
      tctx.clip();
      fillBand((isRed ? 0.38 : ((t * 0.24) % 1.45) - 0.22) * Math.max(W, 1), Math.max(28, W * 0.16), GRAD_STOPS.liquidCaust1[li]);
      fillBand((isRed ? 0.72 : 1.18 - ((t * 0.16 + 0.4) % 1.4)) * Math.max(W, 1), Math.max(20, W * 0.11), GRAD_STOPS.liquidCaust2[li]);
      tctx.restore();

      if (waveCount > 1) {
        tctx.strokeStyle = isLight ? 'rgba(242,255,255,0.76)' : 'rgba(224,255,252,0.58)';
        tctx.lineWidth = 0.85;
        tctx.beginPath();
        tctx.moveTo(waveX[0], waveY[0]);
        for (let i = 1; i < waveCount; i += 1) tctx.lineTo(waveX[i], waveY[i]);
        tctx.stroke();
      }
    }

    // 3. Vapor
    if (w.vapor > 0.01) {
      tctx.globalAlpha = w.vapor;
      fillLinear(tctx, 0, 0, Math.max(fx, 1), 0, GRAD_STOPS.vaporFill[li], 0, 0, fx, H);
      fillBand((isRed ? 0.55 : ((t * 0.28) % 1.48) - 0.24) * Math.max(W, 1), Math.max(32, W * 0.18), GRAD_STOPS.vaporTherm1[li]);
      fillBand((isRed ? 0.25 : ((t * 0.17 + 0.62) % 1.42) - 0.2) * Math.max(W, 1), Math.max(20, W * 0.1), GRAD_STOPS.vaporTherm2[li]);
    }

    // 4. Cosmos (Codex Ultra)
    if (w.cosmos > 0.01) {
      tctx.globalAlpha = w.cosmos;
      const stops = ULTRA_STOPS[li];
      const period = Math.max(W * 1.15, 200);
      const shift = isRed ? 0 : ((t * 195) % period);
      const g = tctx.createLinearGradient(shift - period, 0, shift + period, 0);
      const n = stops.length, fillAlpha = isLight ? 0.96 : 0.95;
      for (let cycle = 0; cycle < 2; cycle += 1) {
        for (let i = 0; i < n; i += 1) g.addColorStop((cycle * n + i) / (n * 2), rgba(stops[i], fillAlpha));
      }
      g.addColorStop(1, rgba(stops[0], fillAlpha));
      tctx.fillStyle = g;
      tctx.fillRect(0, 0, fx, H);

      if (!isRed) {
        const headX = (((t * 1.28) % 1.38) - 0.22) * Math.max(fx, 1);
        fillLinear(tctx, headX - Math.max(54, W * 0.28), 0, headX + 12, 0, GRAD_STOPS.cosmosWave1[li], 0, 0, fx, H);
        const head2X = (((t * 0.86 + 0.52) % 1.36) - 0.18) * Math.max(fx, 1);
        fillLinear(tctx, head2X - Math.max(36, W * 0.18), 0, head2X + 8, 0, GRAD_STOPS.cosmosWave2[li], 0, 0, fx, H);
      }

      const spanW = Math.max(W, 1);
      for (const s of stars) {
        const sx = isRed ? s.x : ((s.x + t * s.speed) % spanW);
        if (sx > fx) continue;
        const a = isRed ? 0.45 : 0.36 + 0.64 * twSq(5.2, s.p);
        if (isRed) {
          tctx.fillStyle = rgbaStr('255,255,255', a * 0.85);
          tctx.fillRect(sx, s.y, s.s, s.s);
        } else {
          const tailX = Math.max(0, sx - s.tail);
          tctx.strokeStyle = applyStops(tctx.createLinearGradient(tailX, s.y, sx, s.y), [
            [0, 'rgba(255,255,255,0)'],
            [1, rgbaStr(s.warm ? '255,244,216' : '255,255,255', a * (s.warm ? (isLight ? 0.9 : 0.96) : (isLight ? 0.92 : 0.98)))]
          ]);
          tctx.lineWidth = Math.max(0.75, s.s);
          tctx.beginPath();
          tctx.moveTo(tailX, s.y);
          tctx.lineTo(sx, s.y);
          tctx.stroke();
        }
      }

      if (!isRed) {
        const wakeStart = Math.max(0, fx - clamp(42 + Math.abs(vel) * 14, 42, 92));
        fillLinear(tctx, wakeStart, 0, fx, 0, GRAD_STOPS.cosmosWake[li], wakeStart, 0, fx - wakeStart, H);
      }
    }

    // Phase-transition track wavefronts
    if (!isRed) {
      for (const fxWave of phaseFx) {
        const u = clamp(fxWave.life / fxWave.max, 0, 1);
        const fade = Math.sin(Math.PI * u);
        if (fxWave.kind === 'freeze' || fxWave.kind === 'thaw') {
          const r = 14 + u * Math.max(72, W * 0.42), cx = fxWave.tx;
          fillRadialRect(tctx, cx, H * 0.5, 0, r, [
            [0, rgbaStr(isLight ? '196,240,255' : '226,248,255', (isLight ? 0.58 : 0.68) * fade)],
            [0.55, rgbaStr(isLight ? '38,160,218' : '148,216,255', (isLight ? 0.34 : 0.36) * fade)],
            [1, 'rgba(180,236,255,0)']
          ], Math.max(0, cx - r), 0, Math.min(W, r * 2), H);
        } else if (fxWave.kind === 'evaporate') {
          const sweepX = fxWave.txFrom + (fxWave.tx - fxWave.txFrom) * smooth(u);
          fillRadialRect(tctx, sweepX, H * 0.5, 0, 48 + u * 44, [
            [0, rgbaStr('255,242,210', 0.64 * fade)], [0.5, rgbaStr('248,168,96', 0.36 * fade)], [1, 'rgba(248,168,96,0)']
          ], 0, 0, W, H);
        } else if (fxWave.kind === 'comet-ignite') {
          const headX = fxWave.txFrom + (fxWave.tx - fxWave.txFrom) * smooth(Math.min(1, u * 1.4));
          const tailStart = Math.max(0, headX - (70 + u * 60));
          fillLinear(tctx, tailStart, 0, headX + 10, 0, [
            [0, 'rgba(255,255,255,0)'], [0.65, rgbaStr('180,220,255', 0.45 * fade)], [1, rgbaStr('255,255,255', 0.88 * fade)]
          ], tailStart, 0, Math.max(1, headX + 10 - tailStart), H);
        }
      }
    }

    // Unified crystal tube finishing & specular glint leading into the thumb
    tctx.globalAlpha = 1;
    fillLinear(tctx, 0, 0, 0, Math.max(2, H * 0.46), GRAD_STOPS.topSheen[li], 0, 0, fx, H * 0.46);
    fillLinear(tctx, 0, H * 0.66, 0, H, GRAD_STOPS.botDepth[li], 0, H * 0.66, fx, H * 0.34);

    const glintBoost = (dragging ? 0.1 : 0) + snapPulse * 0.2;
    const leadStart = Math.max(0, fx - 20);
    fillLinear(tctx, leadStart, 0, fx, 0, [
      [0, rgba(mixInk(w, t, isLight), 0)],
      [0.72, rgba(WHITE_RGB, (isLight ? 0.22 : 0.18) + glintBoost * 0.5)],
      [1, rgba(WHITE_RGB, clamp((isLight ? 0.46 : 0.4) + glintBoost, 0, 0.72))]
    ], leadStart, 0, fx - leadStart, H);

    tctx.restore();
  }

  function drawBackdrop(t, w, isLight) {
    if (!bctx || panelW <= 0 || panelH <= 0) return;
    const ctx = bctx, li = isLight ? 1 : 0, isRed = reduced();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, panelW, panelH);
    if (spill <= 0.001) return;

    const cy = trackBox.y + trackBox.h / 2;
    const ink = mixInk(w, t, isLight);
    const fadeTop = Math.max(0, cy - 66);
    const kx = fillEndPanelX();

    // 1. Subtle lower horizon glow & 2. Localized halo behind thumb
    fillLinear(ctx, 0, panelH, 0, fadeTop, [
      [0, rgba(ink, (isLight ? 0.115 : 0.125) * spill)],
      [0.48, rgba(ink, (isLight ? 0.042 : 0.046) * spill)],
      [1, rgba(ink, 0)]
    ], 0, fadeTop, panelW, panelH - fadeTop);

    const haloR = 46 + snapPulse * 10;
    const haloA = (isLight ? 0.16 : 0.17) * spill * (1 + snapPulse * 0.3);
    fillRadialRect(ctx, kx, cy, 0, haloR, [
      [0, rgba(ink, haloA)], [0.55, rgba(ink, haloA * 0.28)], [1, rgba(ink, 0)]
    ], kx - haloR, cy - haloR, haloR * 2, haloR * 2);

    // 3. Frost floor rim & arctic sheen
    if (w.frost > 0.02) {
      const a = w.frost * spill, rimCol = isLight ? '18,128,192' : '202,236,255', fCol = isLight ? '24,138,200' : '196,236,255';
      fillLinear(ctx, 0, panelH, 0, panelH - 22, [
        [0, rgbaStr(rimCol, (isLight ? 0.13 : 0.16) * a)], [1, `rgba(${rimCol},0)`]
      ], 0, panelH - 22, panelW, 22);
      drawEllipseGlow(ctx, trackBox.x + Math.max(22, (kx - trackBox.x) * 0.55), cy + 2, 1.15, 0.48, 2, 64, [
        [0, rgbaStr(fCol, (isLight ? 0.12 : 0.14) * a)], [1, `rgba(${fCol},0)`]
      ]);
    }

    // 4. Liquid meniscus caustic pool & light threads
    if (w.liquid > 0.02) {
      const a = w.liquid * spill, span = Math.max(24, kx - trackBox.x), pCol = isLight ? '10,150,162' : '82,224,218';
      drawEllipseGlow(ctx, trackBox.x + span * 0.5, cy + 12, 1, 0.34, 2, Math.max(36, span * 0.58), [
        [0, rgbaStr(pCol, (isLight ? 0.14 : 0.12) * a)], [1, `rgba(${pCol},0)`]
      ]);
      const xStart = trackBox.x + 2, xEnd = Math.max(xStart + 24, kx), col = LIQUID_LINE[li];
      ctx.lineWidth = 0.85;
      for (let k = 0; k < 2; k += 1) {
        const lineA = (isLight ? 0.14 : 0.085) * a * (k === 0 ? 1 : 0.62);
        ctx.strokeStyle = applyStops(ctx.createLinearGradient(xStart, 0, xEnd, 0), [
          [0, rgba(col, 0)], [0.22, rgba(col, lineA)], [0.78, rgba(col, lineA)], [1, rgba(col, 0)]
        ]);
        ctx.beginPath();
        const yb = cy + 13 + k * 7;
        for (let x = xStart; x <= xEnd; x += 5) {
          const y = yb + Math.sin(x * 0.036 + (isRed ? 0 : t * (0.95 + k * 0.25)) + k * 1.4) * 1.5;
          if (x === xStart) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // 5. Vapor champagne-amber horizon glow
    if (w.vapor > 0.02) {
      const a = w.vapor * spill;
      fillLinear(ctx, 0, panelH, 0, panelH - 30, [
        [0, rgbaStr(isLight ? '208,112,54' : '244,178,122', (isLight ? 0.12 : 0.13) * a)],
        [0.55, rgbaStr(isLight ? '226,142,76' : '224,130,88', 0.045 * a)],
        [1, 'rgba(244,178,122,0)']
      ], 0, panelH - 30, panelW, 30);
    }

    // 6. Cosmos opal pools, wake, nebula cushions, stardust & comets
    if (w.cosmos > 0.02) {
      const a = w.cosmos * spill, phase = isRed ? 0 : t * 0.44;
      const auraL = sampleUltraColor(phase, isLight, auraLBuf);
      const auraM = sampleUltraColor(phase + 0.3, isLight, auraMBuf);
      const auraR = sampleUltraColor(phase + 0.62, isLight, auraRBuf);
      const basePeak = (isLight ? 0.155 : 0.175) * a;
      const sideR = Math.max(54, trackBox.w * 0.34), midR = Math.max(62, trackBox.w * 0.4);
      const poolStops = (c, pk) => [[0, rgba(c, pk)], [0.58, rgba(c, pk * 0.32)], [1, rgba(c, 0)]];

      drawEllipseGlow(ctx, trackBox.x + trackBox.w * 0.22, cy, 1, 0.44, 2, sideR, poolStops(auraL, basePeak * 0.85));
      drawEllipseGlow(ctx, trackBox.x + trackBox.w * 0.52, cy, 1, 0.44, 2, midR, poolStops(auraM, basePeak));
      drawEllipseGlow(ctx, trackBox.x + trackBox.w * 0.8, cy, 1, 0.44, 2, sideR, poolStops(auraR, basePeak * 0.88));

      if (!isRed) {
        drawWedge(ctx, kx - Math.max(76, trackBox.w * 0.42), kx + 4, cy, 11, 2, [
          [0, rgba(auraL, 0)], [0.55, rgba(auraM, (isLight ? 0.16 : 0.2) * a)],
          [0.88, rgba(WHITE_RGB, (isLight ? 0.22 : 0.28) * a)], [1, rgba(WHITE_RGB, 0)]
        ]);
      }

      const nebA = isLight ? sprites.nebulaLightA : sprites.nebulaDarkA;
      const nebB = isLight ? sprites.nebulaLightB : sprites.nebulaDarkB;
      ctx.globalAlpha = a * (isLight ? 0.1 : 0.22);
      if (nebA) ctx.drawImage(nebA, panelW * 0.16 + (isRed ? 0 : Math.sin(t * 0.42) * 20) - 86, cy - 42, 172, 118);
      if (nebB) ctx.drawImage(nebB, panelW * 0.62 + (isRed ? 0 : Math.cos(t * 0.36) * 20) - 82, cy - 36, 164, 112);
      ctx.globalAlpha = 1;

      for (const s of panelStars) {
        const tw = isRed ? 0.55 : 0.26 + 0.74 * Math.pow(0.5 + 0.5 * Math.sin(t * s.sp * 2.2 + s.p), 2);
        ctx.fillStyle = isLight
          ? rgba(sampleUltraColor(phase + s.opal, true, starColBuf), tw * a * 0.56)
          : rgbaStr('238,240,255', tw * a * 0.74);
        ctx.fillRect(s.x, s.y, s.s, s.s);
      }

      const cometMaxX = Math.min(kx + 2, trackBox.x + trackBox.w);
      for (const c of comets) {
        const u = clamp(c.life / c.max, 0, 1), mx = c.x + c.dir * u * c.span;
        if (mx > cometMaxX) continue;
        const my = c.y + u * c.slope, fade = Math.sin(Math.PI * u) * a;
        drawCometStreak(
          ctx, mx, my, mx - c.dir * c.tail, my - (c.slope / Math.max(1, c.span)) * c.tail,
          sampleUltraColor(phase + c.hue, isLight, starColBuf),
          (isLight ? 0.88 : 0.95) * fade, 0.28, (isLight ? 0.68 : 0.76) * fade, 1.45, 1.35, 0.95 * fade
        );
      }
    }

    // 6b. Phase-Transition Atmospheric Washes
    if (!isRed) {
      for (const fxWave of phaseFx) {
        const u = clamp(fxWave.life / fxWave.max, 0, 1), su = smooth(u), fade = Math.sin(Math.PI * u) * spill;
        const sweepX = fxWave.xFrom + (fxWave.x - fxWave.xFrom) * su;
        if (fxWave.kind === 'freeze' || fxWave.kind === 'thaw') {
          drawEllipseGlow(ctx, sweepX, cy, 1, 0.38, 1, 38 + su * 28, [
            [0, rgbaStr(isLight ? '28,152,212' : '210,242,255', (isLight ? 0.22 : 0.24) * fade)],
            [0.55, rgbaStr(isLight ? '28,152,212' : '148,216,255', (isLight ? 0.08 : 0.09) * fade)],
            [1, 'rgba(180,236,255,0)']
          ]);
        } else if (fxWave.kind === 'evaporate') {
          drawEllipseGlow(ctx, sweepX, cy - su * 16, 1, 0.42, 1, 44 + su * 26, [
            [0, rgbaStr(isLight ? '220,126,58' : '255,224,178', (isLight ? 0.18 : 0.2) * fade)],
            [0.58, rgbaStr(isLight ? '220,126,58' : '244,168,102', (isLight ? 0.06 : 0.07) * fade)],
            [1, 'rgba(244,168,102,0)']
          ]);
        } else if (fxWave.kind === 'comet-ignite') {
          const headX = fxWave.xFrom + (fxWave.x - fxWave.xFrom) * smooth(Math.min(1, u * 1.35));
          const colIgn = sampleUltraColor(t * 0.48 + 0.2, isLight, starColBuf);
          drawWedge(ctx, headX - (68 + su * 52), headX + 8, cy, 10, 2, [
            [0, rgba(colIgn, 0)], [0.65, rgba(colIgn, (isLight ? 0.22 : 0.26) * fade)],
            [1, rgba(WHITE_RGB, (isLight ? 0.34 : 0.42) * fade)]
          ]);
        }
      }
    }

    // 7. Particles
    for (const p of particles) {
      const elWeight = p.transition ? 1 : (w[p.el] || 0);
      if (elWeight < 0.03) continue;
      const u = clamp(p.life / p.max, 0, 1);
      const env = Math.sin(Math.PI * u) * smooth(elWeight);

      if (p.kind === 'mote') {
        ctx.fillStyle = rgbaStr(isLight ? '14,126,190' : '222,244,255', env * (isLight ? 0.62 : 0.66) * spill);
        drawDiamond(ctx, p.x, p.y, p.size * 0.62, p.size);
      } else if (p.kind === 'cryo') {
        drawSoftPuff(ctx, p.x, p.y, p.size * 2.4, p.size * 1.4,
          isLight ? sprites.steamLight : sprites.steamDark, env * (isLight ? 0.14 : 0.13) * spill, null, 0, 1);
      } else if (p.kind === 'shard') {
        const alpha = env * (0.6 + 0.4 * Math.sin(t * 9 + p.seed)) * (isLight ? 0.72 : 0.84) * spill;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = rgbaStr(isLight ? '18,136,202' : '226,248,255', alpha);
        drawDiamond(ctx, 0, 0, p.size * 0.36, p.size * 1.35);
        ctx.fillStyle = rgbaStr('255,255,255', alpha * 0.92);
        ctx.fillRect(-0.5, -0.5, 1, 1);
        ctx.restore();
      } else if (p.kind === 'droplet' || p.kind === 'bubble') {
        const isDrop = p.kind === 'droplet';
        const alpha = env * (isDrop ? (isLight ? 0.76 : 0.8) : (isLight ? 0.56 : 0.54)) * spill;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        if (isDrop) {
          ctx.fillStyle = rgbaStr(isLight ? '12,152,168' : '146,248,242', alpha);
          ctx.fill();
        } else {
          ctx.strokeStyle = rgbaStr(isLight ? '8,144,162' : '196,255,248', alpha);
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
        ctx.fillStyle = rgbaStr(isDrop || isLight ? '255,255,255' : '242,255,254', alpha * (isDrop || isLight ? 0.9 : 0.85));
        const hl = isDrop ? 0.7 : 0.55;
        ctx.fillRect(p.x - p.size * 0.35, p.y - p.size * 0.35, hl, hl);
      } else if (p.kind === 'steam') {
        drawSoftPuff(
          ctx, p.x, p.y, p.size * 2.1, p.size * 1.65,
          isLight ? sprites.steamLight : sprites.steamDark, env * (isLight ? 0.18 : 0.2) * spill,
          isLight ? sprites.vaporAmberLight : sprites.vaporChampagneDark, env * (isLight ? 0.14 : 0.16) * spill * (1 - u * 0.5), 0.84
        );
      } else if (p.kind === 'comet') {
        const speed = Math.hypot(p.vx, p.vy) || 1, tailLen = p.tail * (0.55 + 0.45 * (1 - u)), alpha = env * spill;
        drawCometStreak(
          ctx, p.x, p.y, p.x - (p.vx / speed) * tailLen, p.y - (p.vy / speed) * tailLen,
          sampleUltraColor(t * 0.46 + p.seed * 0.015, isLight, dustColBuf),
          alpha * 0.96, 0.32, alpha * (isLight ? 0.78 : 0.88),
          Math.max(0.85, p.size * (1 - u * 0.35)), Math.max(0.65, p.size * 0.65), alpha * 0.95
        );
      } else if (p.kind === 'wisp') {
        drawSoftPuff(
          ctx, p.x, p.y, p.size * 2.35, p.size * 1.4,
          isLight ? sprites.vaporAmberLight : sprites.vaporChampagneDark, env * (isLight ? 0.052 : 0.062) * spill,
          isLight ? sprites.vaporRoseLight : sprites.vaporCopperDark, env * (isLight ? 0.044 : 0.048) * spill * (1 - u), 0.64
        );
      } else if (p.kind === 'ember') {
        ctx.fillStyle = rgbaStr(isLight ? '202,100,44' : '255,226,178', env * (isLight ? 0.64 : 0.72) * spill);
        ctx.fillRect(p.x, p.y, p.size, p.size);
      } else if (p.kind === 'dust') {
        const tw = 0.45 + 0.55 * Math.sin(t * 6.5 + p.seed * 7);
        const dustCol = sampleUltraColor(t * 0.18 + p.seed * 0.01, isLight, dustColBuf);
        if (isLight) ctx.fillStyle = rgba(dustCol, env * tw * 0.72 * spill);
        else {
          for (let c = 0; c < 3; c += 1) dustBrightBuf[c] = Math.min(255, dustCol[c] + 62);
          ctx.fillStyle = rgba(dustBrightBuf, env * tw * 0.88 * spill);
        }
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
    }

    // 8. Tight vertical horizon mask (keeps model rows above 100% crisp)
    ctx.globalCompositeOperation = 'destination-in';
    fillLinear(ctx, 0, fadeTop, 0, cy - 2, GRAD_STOPS.horizonMask, 0, 0, panelW, panelH);
    ctx.globalCompositeOperation = 'source-over';
  }

  let lastThumbTransform = '', lastInkProp = '';

  function placeThumb() {
    const x = detentX(pos, sliderW);
    const sx = 1 + Math.min(0.055, Math.abs(vel) * 0.007);
    const nextTransform = `translate3d(${x.toFixed(2)}px, -50%, 0) translateX(-50%) scale(${sx.toFixed(3)}, ${(1 / Math.sqrt(sx)).toFixed(3)})`;
    if (nextTransform !== lastThumbTransform) { thumb.style.transform = nextTransform; lastThumbTransform = nextTransform; }
  }

  /* ----------------------------- Loop ------------------------------- */
  let raf = 0, sleepTimer = 0, last = 0, simT = 3.7;
  let visible = false, windowFocused = true, forcePaint = true, destroyed = false;

  function checkPanelVisible() {
    if (document.hidden) return false;
    const host = panelEl || section;
    if (!host.isConnected || host.hidden || host.getAttribute('aria-hidden') === 'true') return false;
    const r = host.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = window.getComputedStyle(host);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    const opening = host.classList.contains('is-open') || host.dataset.open === 'true' || host.dataset.state === 'open';
    return opening || parseFloat(cs.opacity) > 0.02;
  }

  function pauseLoop() { last = 0; if (raf) { window.cancelAnimationFrame(raf); raf = 0; } }

  function scheduleHiddenPoll() {
    if (destroyed || sleepTimer) return;
    sleepTimer = window.setTimeout(() => {
      sleepTimer = 0;
      if (destroyed) return;
      if (checkPanelVisible()) { visible = true; measure(); syncCosmosStream(); wake(true); }
      else scheduleHiddenPoll();
    }, 450);
  }

  function syncVisibility() {
    if (destroyed) return;
    const nextVis = checkPanelVisible();
    if (nextVis && !visible) { visible = true; measure(); syncCosmosStream(); wake(true); }
    else if (!nextVis && visible) { visible = false; syncCosmosStream(); pauseLoop(); scheduleHiddenPoll(); }
  }

  function stepSpring(dt) {
    const k = dragging ? 580 : 340, c = 2 * Math.sqrt(k) * (dragging ? 0.98 : 0.88);
    const steps = dt > 0.02 ? 2 : 1, h = dt / steps;
    for (let s = 0; s < steps; s += 1) { vel += ((target - pos) * k - vel * c) * h; pos += vel * h; }
    if (!dragging && Math.abs(target - pos) < 0.0005 && Math.abs(vel) < 0.002) { pos = target; vel = 0; }
  }

  function frame(now) {
    raf = 0;
    if (destroyed) return;
    if (!visible || document.hidden) { last = 0; scheduleHiddenPoll(); return; }

    const isRed = reduced();
    const activeMotion = dragging || phaseFx.length > 0 || Math.abs(target - pos) > 0.0005 || Math.abs(vel) > 0.002 || snapPulse > 0.002;
    if (!activeMotion && !isRed && !forcePaint && last) {
      const targetIdleFps = windowFocused ? (activeLevels[committed]?.key === 'cosmos' ? COSMOS_IDLE_FPS : IDLE_FPS) : BLURRED_FPS;
      if ((now - last) < (1000 / targetIdleFps - 2)) { raf = window.requestAnimationFrame(frame); return; }
    }
    forcePaint = false;

    const dt = last ? Math.min(0.06, (now - last) / 1000) : 1 / 60;
    last = now;
    if (isRed) { pos = dragging ? target : Math.round(target); vel = snapPulse = 0; }
    else {
      if (activeMotion) stepSpring(dt);
      if (snapPulse > 0.001) { snapPulse *= Math.exp(-dt * 8.5); if (snapPulse < 0.001) snapPulse = 0; }
      simT += dt;
    }

    const isLight = isLightScene();
    const w = weightsFor(pos);
    if (w.cosmos > 0.35 && !isRed) {
      const liveInk = sampleUltraColor(simT * 0.44 + 0.15, isLight, liveInkBuf);
      const nextInk = `${liveInk[0]}, ${liveInk[1]}, ${liveInk[2]}`;
      if (nextInk !== lastInkProp) { section.style.setProperty('--ink', nextInk); lastInkProp = nextInk; }
    } else if (lastInkProp) {
      section.style.removeProperty('--ink');
      lastInkProp = '';
    }

    if (!isRed) { emitAmbient(dt, w); stepParticles(dt, simT, w); }
    placeThumb();
    drawTrack(simT, w, isLight);
    drawBackdrop(simT, w, isLight);

    if (isRed && !dragging) return;
    raf = window.requestAnimationFrame(frame);
  }

  function wake(immediate = true) {
    if (immediate) forcePaint = true;
    if (destroyed || raf || !visible || document.hidden) return;
    if (sleepTimer) { window.clearTimeout(sleepTimer); sleepTimer = 0; }
    raf = window.requestAnimationFrame(frame);
  }

  function applySpill(next) {
    if (typeof next === 'number' && Number.isFinite(next)) spill = clamp(next, 0, 1);
    syncCosmosStream();
    wake(true);
  }

  /* --------------------------- Listeners ---------------------------- */
  const cleanups = [];
  const listen = (obj, ev, fn) => { obj.addEventListener(ev, fn); cleanups.push(() => obj.removeEventListener(ev, fn)); };

  for (const [ev, fn] of [
    ['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', endDrag],
    ['pointercancel', endDrag], ['lostpointercapture', endDrag], ['keydown', onKey]
  ]) listen(slider, ev, fn);

  listen(document, 'visibilitychange', () => {
    if (document.hidden) { visible = false; syncCosmosStream(); pauseLoop(); }
    else syncVisibility();
  });
  listen(window, 'blur', () => { windowFocused = false; });
  listen(window, 'focus', () => {
    if (!windowFocused) { windowFocused = true; last = 0; if (visible && !document.hidden) wake(true); }
  });
  if (mq && typeof mq.addEventListener === 'function') listen(mq, 'change', (e) => { osReduced = e.matches; wake(true); });

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => { if (!destroyed) { measure(); syncVisibility(); if (visible) wake(true); } });
    ro.observe(slider);
    if (panelEl) ro.observe(panelEl);
    cleanups.push(() => ro.disconnect());
  }
  if (panelEl && typeof MutationObserver === 'function') {
    const panelMo = new MutationObserver(syncVisibility);
    panelMo.observe(panelEl, { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-open', 'data-state'] });
    cleanups.push(() => panelMo.disconnect());
  }

  rebuildDetentControls();
  renderDetent(committed);
  measure();
  placeThumb();
  visible = checkPanelVisible();
  if (visible) { syncCosmosStream(); wake(true); }
  else scheduleHiddenPoll();

  return {
    setLevel(level) {
      const idx = activeLevels.findIndex((item) => item.id === level);
      if (idx >= 0 && !dragging && idx !== committed) applyExternalDetent(idx, true);
    },
    setLevels(nextLevels, nextActiveLevel) {
      const normalized = normalizeLevels(nextLevels);
      const prevElKey = activeLevels[committed]?.key;
      const desiredLevel = nextActiveLevel || activeLevels[committed]?.id || 'high';
      if (activeLevels.map((l) => l.id).join(',') === normalized.map((l) => l.id).join(',')) {
        const nextIdx = findIndex(desiredLevel);
        if (nextIdx === committed) { wake(); return; }
        if (!dragging) applyExternalDetent(nextIdx, false);
        return;
      }
      activeLevels = normalized;
      rebuildDetentControls();
      const nextIdx = findIndex(desiredLevel);
      if (prevElKey && activeLevels[nextIdx]?.key && prevElKey !== activeLevels[nextIdx].key) clearFx();
      committed = shown = target = pos = nextIdx;
      vel = 0;
      renderDetent(nextIdx);
      measure();
      placeThumb();
      syncCosmosStream();
      wake();
    },
    getLevel: () => activeLevels[committed]?.id || 'high',
    getLevels: () => activeLevels.map((l) => l.id),
    setScene(next) { currentScene = resolveScene(next, currentScene); section.dataset.scene = currentScene; wake(); },
    setPalette(next) { if (VALID_SCENES.has(next)) { currentScene = next; section.dataset.scene = currentScene; wake(); } },
    setSpillIntensity: applySpill,
    setSpill: applySpill,
    setReducedMotion(next) {
      userReduced = Boolean(next);
      if (reduced()) { pos = Math.round(target); vel = snapPulse = 0; clearFx(); }
      wake();
    },
    triggerResize() {
      measure();
      visible = checkPanelVisible();
      placeThumb();
      syncCosmosStream();
      if (visible) wake(true);
      else { pauseLoop(); scheduleHiddenPoll(); }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (sound && typeof sound.setCosmosStream === 'function') { try { sound.setCosmosStream(false); } catch {} }
      pauseLoop();
      if (sleepTimer) { window.clearTimeout(sleepTimer); sleepTimer = 0; }
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      trackCanvas.width = trackCanvas.height = 0;
      if (backdrop) { backdrop.width = backdrop.height = 0; backdrop.remove(); }
      section.remove();
      if (addedRelative && panelEl) panelEl.style.position = '';
      clearFx();
    }
  };
}

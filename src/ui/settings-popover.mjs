/**
 * Antigravity Atelier v0.4 — Compact macOS-Style Settings Popover
 *
 * Pure browser ESM control with brand lockup, dynamic filled range tracks,
 * HiDPI live scene mini-thumbnails with offscreen static layer caching,
 * flat control rows, and 2-step 1-click stock restore.
 */

import { DEFAULT_CONFIG, sanitizeConfig } from '../config/schema.mjs';
import { createIcon, createLogoMark } from './icons.mjs';

const SCENE_CARDS = Object.freeze([
  { id: 'underwater', label: 'Underwater', fullLabel: 'Underwater' },
  { id: 'beach', label: 'Beach', fullLabel: 'Beach' },
  { id: 'milkyway', label: 'Milky Way', fullLabel: 'Milky Way' },
  { id: 'dragon', label: 'Jade Dragon', fullLabel: 'Jade Dragon' },
  { id: 'kyoto', label: 'Kyoto Rain', fullLabel: 'Kyoto Rain' },
  { id: 'castle', label: 'Fae Castle', fullLabel: 'Enchanted Castle' },
]);

const SOUND_MODES = Object.freeze([
  { id: 'off', label: 'Off' },
  { id: 'focused', label: 'Focused' },
  { id: 'full', label: 'Full' },
]);

const THUMB_W = 224;
const THUMB_H = 140;
const THUMB_FRAME_MS = 1000 / 12;
const TAU = Math.PI * 2;
const DOM_PROPS = new Set(['type', 'id', 'htmlFor', 'hidden', 'tabIndex', 'min', 'max', 'step', 'width', 'height']);

const UNDERWATER_JELLIES = Object.freeze([
  Object.freeze({ rx: 0.27, ry: 0.44, dx: 3.5, dy: 2.6, fx: 0.55, fy: 1.3, s: 1, phase: 0 }),
  Object.freeze({ rx: 0.80, ry: 0.55, dx: 2.5, dy: 2.0, fx: 0.50, fy: 1.25, s: 0.62, phase: 2.2 }),
]);
const UNDERWATER_BUBBLES = Object.freeze([
  [28, 118, 1.35, 9.5, 0.3], [54, 86, 0.95, 7.2, 1.4], [82, 124, 1.15, 8.8, 2.5], [108, 68, 0.85, 6.6, 3.8],
  [132, 108, 1.45, 10.4, 0.9], [158, 92, 0.9, 7.8, 4.2], [184, 116, 1.2, 8.4, 2.1], [202, 74, 0.85, 6.8, 5.1],
  [44, 52, 0.8, 6.2, 3.1], [146, 46, 1.05, 8.0, 1.7],
]);
const BEACH_LEFT_FRONDS = Object.freeze([
  [-2.45, 25, '#1D7443'], [-1.75, 29, '#2A8A4E'], [-0.95, 31, '#3D9C56'],
  [-0.25, 33, '#25824A'], [0.35, 28, '#3B9A54'], [0.95, 24, '#1B6D40'],
]);
const BEACH_RIGHT_FRONDS = Object.freeze([[2.85, 27, '#1D7443'], [2.35, 30, '#369452'], [1.82, 25, '#25824A']]);
const MILKYWAY_STATIC_STARS = Object.freeze([
  [28, 36, '#B8DCFF', 0.8, 0.72], [46, 12, '#FDE6A8', 0.95, 0.78], [74, 10, '#B8DCFF', 0.85, 0.74],
  [102, 18, '#F5F7FF', 0.95, 0.76], [128, 14, '#D9CCFF', 1.0, 0.74], [166, 40, '#B8DCFF', 0.9, 0.70],
  [194, 24, '#FDE6A8', 1.0, 0.76], [214, 38, '#B8DCFF', 0.85, 0.68], [22, 54, '#D9CCFF', 0.85, 0.70],
  [42, 46, '#F5F7FF', 0.75, 0.66], [84, 60, '#F5F7FF', 0.8, 0.68], [96, 48, '#B8DCFF', 0.95, 0.74],
  [112, 64, '#F5F7FF', 0.85, 0.70], [150, 48, '#F5F7FF', 0.9, 0.72], [172, 56, '#D9CCFF', 0.85, 0.68],
  [204, 58, '#B8DCFF', 0.8, 0.66], [54, 68, '#F5F7FF', 0.7, 0.64], [124, 28, '#FDE6A8', 0.75, 0.72],
  [160, 10, '#B8DCFF', 0.8, 0.70], [92, 16, '#F5F7FF', 0.75, 0.72],
]);
const MILKYWAY_TWINKLE_STARS = Object.freeze([
  [14, 14, '#F5F7FF', 1.15, 0.2], [60, 26, '#F5F7FF', 1.05, 3.4], [88, 34, '#FDE6A8', 1.2, 0.8],
  [116, 44, '#F5F7FF', 1.3, 1.9], [140, 32, '#FDE6A8', 1.25, 0.5], [154, 20, '#F5F7FF', 1.15, 3.8],
  [178, 16, '#F5F7FF', 1.2, 1.1], [208, 12, '#F5F7FF', 1.1, 3.1], [66, 52, '#FDE6A8', 1.0, 1.6],
  [134, 54, '#FDE6A8', 1.05, 4.1], [190, 46, '#F5F7FF', 0.95, 5.4], [34, 20, '#F5F7FF', 0.75, 2.0],
  [182, 34, '#FDE6A8', 0.85, 1.2], [106, 36, '#D9CCFF', 0.9, 5.2],
]);
const ALPINE_PINES = Object.freeze([
  [6, 98, 17, 7], [15, 100, 21, 8.5], [25, 103, 18, 7.5], [35, 105, 15, 6.5],
  [44, 107, 13, 6], [53, 111, 11, 5.2], [62, 114, 9, 4.5],
  [162, 114, 10, 4.8], [171, 111, 13, 5.8], [181, 107, 16, 6.8], [192, 104, 19, 7.8],
  [203, 101, 22, 8.8], [214, 98, 19, 8],
]);
const KYOTO_RAIN_STREAKS = Object.freeze([
  [18, 0.12, 16, 1.05, 0.42], [38, 0.48, 22, 1.35, 0.58], [56, 0.82, 14, 0.92, 0.40],
  [74, 0.26, 20, 1.25, 0.52], [94, 0.64, 15, 0.96, 0.36], [112, 0.08, 18, 1.15, 0.42],
  [132, 0.54, 16, 1.02, 0.44], [150, 0.90, 22, 1.38, 0.60], [168, 0.34, 18, 1.20, 0.56],
  [188, 0.72, 15, 0.98, 0.48], [206, 0.18, 20, 1.28, 0.52], [26, 0.62, 13, 0.88, 0.34],
  [64, 0.44, 17, 1.18, 0.50], [104, 0.78, 13, 0.90, 0.34], [142, 0.22, 19, 1.22, 0.48],
  [178, 0.58, 16, 1.08, 0.54],
]);
const CASTLE_DISTANT_PINES = Object.freeze([
  [44, 62, 10, 2.6, '#395751', '#4C6E66'], [52, 61, 11, 2.8, '#36544F', '#4A6B63'],
  [60, 65, 11, 2.8, '#33504B', '#476860'], [68, 72, 12, 3.0, '#2F4D47', '#42635B'],
  [76, 78, 12, 3.0, '#2B4943', '#3E6058'], [85, 84, 12, 3.1, '#2B4843', '#3F6058'],
  [97, 94, 13, 3.4, '#294742', '#3E6058'], [107, 94, 16, 4.0, '#24413B', '#385950'],
  [115, 92, 14, 3.5, '#25423B', '#38594E'],
  [184, 60, 11, 2.8, '#39555B', '#4D6C72'], [194, 54, 12, 3.0, '#365258', '#4A686E'],
]);
const CASTLE_FRAME_PINES = Object.freeze([
  [7, 95, 44, 10.5, '#132824', '#244438'], [21, 97, 57, 13.5, '#102420', '#234436'],
  [34, 96, 36, 8.8, '#17302A', '#2B503F'], [60, 101, 29, 6.8, '#1A362E', '#2F5744'],
  [199, 89, 38, 8.6, '#17322D', '#2A4E43'], [209, 91, 45, 9.8, '#132B26', '#24453B'],
  [219, 93, 36, 8.5, '#102420', '#1E3C32'],
]);
const CASTLE_WINDOWS = Object.freeze([
  [139.5, 45.5, 3.5, 6.2, 11.0, 0.4], [137.4, 57.5, 1.3, 2.4, 4.2, 1.7],
  [139.6, 57.5, 1.3, 2.4, 4.2, 2.9], [141.8, 57.5, 1.3, 2.4, 4.2, 4.1],
  [136.6, 67.8, 1.8, 3.6, 7.2, 0.9], [139.3, 68.0, 2.0, 3.8, 8.0, 2.2],
  [141.9, 68.2, 1.6, 3.3, 6.6, 3.5], [150.4, 25.5, 1.5, 2.6, 6.2, 1.2],
  [149.4, 34.5, 1.1, 2.2, 4.4, 5.1], [157.4, 48.2, 1.3, 2.4, 5.0, 0.6],
  [159.8, 48.0, 1.5, 2.6, 5.6, 2.5], [162.2, 48.4, 1.3, 2.4, 4.8, 4.4],
  [162.2, 62.8, 3.5, 4.8, 10.5, 1.8], [125.6, 54.0, 1.2, 2.2, 4.8, 3.1],
  [151.6, 64.5, 1.1, 2.2, 4.4, 4.8],
]);
const CASTLE_BRIDGE_LANTERNS = Object.freeze([
  [170.5, 63.6, 0.5], [177.8, 63.3, 2.3], [184.4, 63.5, 4.1],
]);
const CASTLE_WATERFALL_STREAMS = Object.freeze([
  [152.2, 150.8, 1.25, 1.35, 0.08, 0.78], [154.6, 153.5, 1.55, 1.55, 0.42, 0.88],
  [157.0, 156.4, 1.35, 1.42, 0.75, 0.82], [159.4, 159.6, 1.10, 1.28, 0.24, 0.70],
  [161.2, 161.6, 0.90, 1.48, 0.61, 0.64],
]);
const CASTLE_FIREFLIES = Object.freeze([
  [15, 114, 3.2, 2.4, 0.62, 0.88, 1.35, 0.3], [29, 104, 3.8, 2.0, 0.54, 0.76, 1.15, 1.8],
  [42, 111, 2.8, 2.2, 0.72, 0.95, 1.00, 3.2], [57, 118, 3.4, 1.8, 0.58, 0.84, 1.05, 4.7],
  [68, 114, 2.6, 1.6, 0.66, 0.78, 0.90, 2.4], [102, 113, 3.0, 1.4, 0.48, 0.72, 0.85, 5.1],
  [174, 119, 3.2, 1.8, 0.60, 0.86, 1.15, 1.1], [188, 107, 3.6, 2.2, 0.56, 0.82, 1.05, 3.9],
  [200, 103, 3.0, 2.4, 0.64, 0.90, 1.20, 0.7], [211, 113, 2.8, 2.0, 0.52, 0.74, 1.40, 2.6],
  [195, 121, 2.4, 1.6, 0.68, 0.88, 0.95, 5.6],
]);

const DRAGON_SAMPLES = 84;
const DRAGON_SPINE = Array.from({ length: DRAGON_SAMPLES + 1 }, () => ({
  x: 0, y: 0, z: 0, r: 0, tx: 0, ty: 0, px: 0, py: 0, ux: 0, uy: -1,
}));

let instanceCounter = 0;

const formatPercent = (v) => `${Math.round(v * 100)}%`;
const sceneStatusLabel = (id) => (id === 'off' ? 'Off' : SCENE_CARDS.find((c) => c.id === id)?.fullLabel || id);
const getTargetThumbDpr = () =>
  typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
    ? Math.min(2, Math.max(1, window.devicePixelRatio))
    : 1;

function syncRangeTrack(input, pct) {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)));
  input.value = String(clamped);
  input.style.setProperty('--at-range-pct', `${clamped}%`);
  input.setAttribute('aria-valuetext', `${clamped}%`);
}

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (DOM_PROPS.has(k)) node[k] = v;
      else node.setAttribute(k, String(v));
    }
  }
  for (const child of children) if (child != null) node.appendChild(child);
  return node;
}

/* ---------- Shared 2D Canvas Primitives ---------- */

function linGrad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function radGrad(ctx, x0, y0, r0, r1, stops, x1 = x0, y1 = y0) {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function fillRectGrad(ctx, x, y, w, h, stops, x0 = x, y0 = y, x1 = x, y1 = y + h) {
  ctx.fillStyle = linGrad(ctx, x0, y0, x1, y1, stops);
  ctx.fillRect(x, y, w, h);
}

function fillRectRad(ctx, gx, gy, r0, r1, stops, rx, ry, rw, rh, gx1 = gx, gy1 = gy) {
  ctx.fillStyle = radGrad(ctx, gx, gy, r0, r1, stops, gx1, gy1);
  ctx.fillRect(rx, ry, rw, rh);
}

function fillCircle(ctx, x, y, r, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function fillEllipses(ctx, items, style) {
  ctx.fillStyle = style;
  for (const [cx, cy, rx, ry, rot = 0] of items) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, TAU);
    ctx.fill();
  }
}

function fillPoly(ctx, pts, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}

function fillShape(ctx, style, cmds, strokeStyle, strokeW) {
  ctx.beginPath();
  for (const [op, ...a] of cmds) {
    if (op === 'M') ctx.moveTo(a[0], a[1]);
    else if (op === 'L') ctx.lineTo(a[0], a[1]);
    else if (op === 'Q') ctx.quadraticCurveTo(a[0], a[1], a[2], a[3]);
    else ctx.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
  }
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }
}

function strokePolylines(ctx, paths, style, lw, cap, join) {
  ctx.strokeStyle = style;
  ctx.lineWidth = lw;
  if (cap) ctx.lineCap = cap;
  if (join) ctx.lineJoin = join;
  ctx.beginPath();
  for (const pts of paths) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
}

function strokeCurves(ctx, curves, style, lw, cap, join) {
  ctx.strokeStyle = style;
  ctx.lineWidth = lw;
  if (cap) ctx.lineCap = cap;
  if (join) ctx.lineJoin = join;
  ctx.beginPath();
  for (const c of curves) {
    ctx.moveTo(c[0], c[1]);
    if (c.length === 6) ctx.quadraticCurveTo(c[2], c[3], c[4], c[5]);
    else ctx.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]);
  }
  ctx.stroke();
}

function drawScaledGlow(ctx, cx, cy, rx, ry, stops, r0 = rx * 0.06) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  fillCircle(ctx, 0, 0, rx, radGrad(ctx, 0, 0, r0, rx, stops));
  ctx.restore();
}

function drawAmberLantern(ctx, x, y, haloR, haloStops, coreColor, coreR, rectSize) {
  fillCircle(ctx, x, y, haloR, radGrad(ctx, x, y, rectSize ? 0.15 : 0.1, haloR, haloStops));
  if (rectSize) {
    ctx.fillStyle = coreColor;
    ctx.fillRect(x - rectSize[0] * 0.5, y - rectSize[1] * 0.5, rectSize[0], rectSize[1]);
  } else {
    fillCircle(ctx, x, y, coreR, coreColor);
  }
}

function drawSubtleAsciiVeil(ctx, w, h, alpha = 0.04) {
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  for (let y = 6; y < h; y += 8) for (let x = 6; x < w; x += 8) ctx.fillRect(x, y, 1, 1);
}

/* ---------- Scene 1: Underwater ---------- */

function drawUnderwaterStatic(ctx, w, h) {
  fillRectGrad(ctx, 0, 0, w, h, [[0, '#0C3A4E'], [0.36, '#072434'], [0.74, '#041520'], [1, '#020B12']]);
  const snellX = w * 0.54;
  fillRectRad(ctx, snellX, -4, 6, w * 0.62, [
    [0, 'rgba(134, 242, 248, 0.46)'], [0.42, 'rgba(54, 186, 198, 0.18)'], [1, 'rgba(4, 15, 24, 0)'],
  ], 0, 0, w, h * 0.78, snellX, 6);

  fillShape(ctx, linGrad(ctx, 0, h * 0.34, 0, h * 0.92, [[0, '#13475C'], [0.55, '#0B2F40'], [1, '#061B26']]), [
    ['M', w * 0.14, h * 0.92], ['C', w * 0.16, h * 0.40, w * 0.36, h * 0.30, w * 0.51, h * 0.31],
    ['C', w * 0.67, h * 0.32, w * 0.84, h * 0.42, w * 0.86, h * 0.92], ['L', w * 0.72, h * 0.92],
    ['C', w * 0.71, h * 0.54, w * 0.61, h * 0.43, w * 0.51, h * 0.43],
    ['C', w * 0.40, h * 0.43, w * 0.29, h * 0.54, w * 0.28, h * 0.92],
  ]);
  strokeCurves(ctx, [[w * 0.26, h * 0.46, w * 0.37, h * 0.31, w * 0.63, h * 0.31, w * 0.74, h * 0.46]], 'rgba(116, 232, 238, 0.34)', 1.2);

  fillShape(ctx, linGrad(ctx, 0, h * 0.72, 0, h, [[0, '#092330'], [0.55, '#061923'], [1, '#030E15']]), [
    ['M', 0, h], ['L', 0, h * 0.74], ['Q', w * 0.25, h * 0.86, w * 0.50, h * 0.84],
    ['Q', w * 0.76, h * 0.82, w, h * 0.73], ['L', w, h],
  ]);

  for (const args of [
    [w * 0.52, h * 0.90, 2, 44, [[0, 'rgba(92, 224, 228, 0.16)'], [1, 'rgba(6, 20, 30, 0)']], w * 0.24, h * 0.76, w * 0.56, h * 0.24],
    [w * 0.88, h * 0.86, 2, 30, [[0, 'rgba(248, 122, 150, 0.56)'], [0.52, 'rgba(238, 146, 86, 0.24)'], [1, 'rgba(248, 122, 150, 0)']], w * 0.66, h * 0.62, w * 0.34, h * 0.38],
    [w * 0.12, h * 0.87, 2, 26, [[0, 'rgba(174, 118, 248, 0.50)'], [0.55, 'rgba(67, 208, 200, 0.20)'], [1, 'rgba(174, 118, 248, 0)']], 0, h * 0.64, w * 0.32, h * 0.36],
  ]) fillRectRad(ctx, ...args);

  strokeCurves(ctx, [[w * 0.88, h * 0.96, w * 0.86, h * 0.84, w * 0.82, h * 0.77], [w * 0.88, h * 0.92, w * 0.91, h * 0.83, w * 0.94, h * 0.78]], 'rgba(245, 134, 154, 0.62)', 2.1, 'round');
  strokeCurves(ctx, [[w * 0.12, h * 0.96, w * 0.15, h * 0.85, w * 0.18, h * 0.79], [w * 0.11, h * 0.92, w * 0.08, h * 0.84, w * 0.06, h * 0.80]], 'rgba(178, 128, 246, 0.56)', 2.0, 'round');
  drawSubtleAsciiVeil(ctx, w, h, 0.04);
}

function drawUnderwaterDynamic(ctx, w, h, t) {
  strokeCurves(ctx, [0, 1].map((r) => {
    const ry = 4.5 + r * 4.5;
    return [w * 0.24, ry + Math.sin(t * 1.1 + r) * 1.2, w * 0.54, ry - 2.6 + Math.cos(t * 0.9 + r) * 1.4, w * 0.84, ry + Math.sin(t * 1.2 + r + 1) * 1.2];
  }), 'rgba(148, 244, 248, 0.28)', 1.1);

  for (let i = 0; i < 4; i += 1) {
    const xTop = w * (0.20 + i * 0.19) + Math.sin(t * 0.55 + i * 1.45) * 4.5;
    const widthTop = 10 + (i % 2) * 5;
    const widthBot = 28 + (i % 2) * 8;
    const peakAlpha = i === 1 || i === 2 ? 0.15 : 0.095;
    fillPoly(ctx, [[xTop, 0], [xTop + widthTop, 0], [xTop + 28 + widthBot, h * 0.88], [xTop + 28, h * 0.88]], linGrad(ctx, xTop, 0, xTop + 28, h * 0.86, [
      [0, `rgba(130, 242, 248, ${peakAlpha})`], [0.55, `rgba(67, 208, 200, ${(peakAlpha * 0.42).toFixed(3)})`], [1, 'rgba(4, 18, 28, 0)'],
    ]));
  }

  const flap = Math.sin(t * 1.55) * 2.4;
  ctx.save();
  ctx.translate(w * 0.71 + Math.sin(t * 0.42) * 5, h * 0.29 + Math.cos(t * 0.52) * 2.2);
  ctx.rotate(-0.14 + Math.sin(t * 0.42) * 0.04);
  strokeCurves(ctx, [[3, 1.5, 13, 3.5 + flap * 0.35, 22, 5.2 - flap * 0.3]], 'rgba(72, 188, 206, 0.55)', 0.9);
  fillShape(ctx, linGrad(ctx, -16, -6, 10, 8, [[0, '#1B5A78'], [0.65, '#0E3850'], [1, '#267896']]), [
    ['M', -11, -1], ['Q', -5, -8.5 - flap * 0.5, 4, -10.5 - flap], ['Q', 2.5, -2.5, 5.5, 1.5],
    ['Q', 0, 6.5 + flap * 0.55, -8.5, 8.2 + flap * 0.65], ['Q', -8.5, 2.5, -11, -1],
  ]);
  strokeCurves(ctx, [[-10.5, -0.5, -4.5, -7.8 - flap * 0.5, 3.6, -9.8 - flap]], 'rgba(130, 240, 246, 0.55)', 0.85);
  ctx.restore();

  for (let i = 0; i < UNDERWATER_JELLIES.length; i += 1) {
    const sp = UNDERWATER_JELLIES[i];
    const jx = w * sp.rx + (i === 0 ? Math.sin(t * sp.fx) : Math.cos(t * sp.fx)) * sp.dx;
    const jy = h * sp.ry + Math.sin(t * sp.fy + sp.phase) * sp.dy;
    const r = 9.5 * sp.s * (1 + 0.06 * Math.sin(t * 1.3 + sp.phase));
    fillCircle(ctx, jx, jy, r * 2.3, radGrad(ctx, jx, jy, 1, r * 2.3, [
      [0, 'rgba(202, 166, 255, 0.36)'], [0.48, 'rgba(84, 224, 238, 0.16)'], [1, 'rgba(6, 20, 30, 0)'],
    ]));
    const tentacles = [-1.5, -0.5, 0.5, 1.5].map((k) => {
      const tx = jx + k * 2.4 * sp.s;
      const sw = Math.sin(t * 1.7 + k + sp.phase) * 2.6 * sp.s;
      return [tx, jy + 1.5 * sp.s, tx + sw, jy + 10 * sp.s, tx - sw * 0.6, jy + 19 * sp.s];
    });
    strokeCurves(ctx, tentacles, 'rgba(176, 232, 252, 0.46)', 0.8 * sp.s);
    fillShape(ctx, radGrad(ctx, jx, jy - r * 0.35, 0.8, r * 1.15, [
      [0, 'rgba(238, 218, 255, 0.92)'], [0.58, 'rgba(172, 128, 248, 0.68)'], [1, 'rgba(84, 224, 238, 0.56)'],
    ], jx, jy), [
      ['M', jx - r, jy + 1.5 * sp.s], ['C', jx - r, jy - r * 1.15, jx + r, jy - r * 1.15, jx + r, jy + 1.5 * sp.s],
      ['Q', jx, jy + 3.2 * sp.s, jx - r, jy + 1.5 * sp.s],
    ]);
  }

  const kSw = Math.sin(t * 0.85) * 3.2;
  strokeCurves(ctx, [
    [11, h, 8 + kSw * 0.4, h * 0.78, 16 - kSw * 0.5, h * 0.60, 12 + kSw, h * 0.42],
    [w - 11, h, w - 8 - kSw * 0.4, h * 0.80, w - 16 + kSw * 0.5, h * 0.62, w - 12 - kSw, h * 0.45],
  ], 'rgba(42, 168, 128, 0.56)', 2.0, 'round');

  const span = h - 18;
  for (const [bx0, by0, br, speed, phase] of UNDERWATER_BUBBLES) {
    const by = h - 8 - (((h - 8 - by0) + t * speed) % span);
    const bx = bx0 + Math.sin(t * 1.15 + phase) * 2.2;
    ctx.strokeStyle = 'rgba(168, 242, 248, 0.45)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.stroke();
    fillCircle(ctx, bx - br * 0.3, by - br * 0.3, Math.max(0.35, br * 0.28), 'rgba(226, 252, 255, 0.65)');
  }
}

/* ---------- Scene 2: Beach ---------- */

function drawBeachStatic(ctx, w, h) {
  const horizonY = h * 0.54;
  fillRectGrad(ctx, 0, 0, w, horizonY + 1, [[0, '#3684C6'], [0.50, '#6AB5DC'], [1, '#BCDDE4']], 0, 0, 0, horizonY);

  const sunX = w * 0.67;
  const sunY = h * 0.19;
  fillCircle(ctx, sunX, sunY, 48, radGrad(ctx, sunX, sunY, 3, 48, [
    [0, 'rgba(250, 240, 198, 0.78)'], [0.30, 'rgba(246, 228, 166, 0.36)'],
    [0.68, 'rgba(220, 232, 226, 0.10)'], [1, 'rgba(130, 196, 228, 0)'],
  ]));
  fillCircle(ctx, sunX, sunY, 7.6, radGrad(ctx, sunX, sunY, 1, 7.6, [
    [0, '#F8EFCA'], [0.75, '#F3E3AD'], [1, 'rgba(243, 227, 173, 0.15)'],
  ]));

  fillShape(ctx, linGrad(ctx, 0, h * 0.39, 0, horizonY, [[0, '#3C8B6C'], [0.65, '#4F9A7C'], [1, '#92C2B6']]), [
    ['M', w * 0.04, horizonY + 1], ['Q', w * 0.16, h * 0.38, w * 0.25, h * 0.47], ['Q', w * 0.30, h * 0.44, w * 0.37, horizonY + 1],
  ]);
  strokePolylines(ctx, [[[w * 0.06, horizonY + 0.3], [w * 0.36, horizonY + 0.3]]], 'rgba(224, 212, 178, 0.72)', 1.2);

  fillRectGrad(ctx, 0, horizonY, w, h * 0.32, [[0, '#1B6DA8'], [0.38, '#1D9CB8'], [0.76, '#30C2BA'], [1, '#5CD3C5']], 0, horizonY, 0, h * 0.84);
  fillShape(ctx, linGrad(ctx, 0, h * 0.74, 0, h, [[0, '#BEA987'], [0.24, '#DFCCA6'], [1, '#CEB584']]), [
    ['M', 0, h], ['L', 0, h * 0.77], ['C', w * 0.30, h * 0.72, w * 0.68, h * 0.84, w, h * 0.77], ['L', w, h],
  ]);

  const crownLy = h * 0.30;
  strokeCurves(ctx, [[9, h * 1.02, 17, h * 0.62, 33, crownLy]], '#7A593A', 3.2, 'round');
  strokeCurves(ctx, [[10.2, h * 1.02, 18.2, h * 0.62, 33.8, crownLy]], '#A07C54', 1.1, 'round');
  drawSubtleAsciiVeil(ctx, w, h, 0.03);
}

function drawBeachCloud(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  fillShape(ctx, linGrad(ctx, 0, -12, 0, 6, [
    [0, 'rgba(240, 244, 242, 0.88)'], [0.68, 'rgba(226, 235, 236, 0.76)'], [1, 'rgba(182, 210, 222, 0.52)'],
  ]), [
    ['M', -24, 5], ['C', -24, -2, -16, -5, -10, -3], ['C', -6, -12, 8, -13, 13, -4], ['C', 20, -5, 25, 0, 24, 5],
  ]);
  ctx.restore();
}

function drawPalmFronds(ctx, cx, cy, fronds, swayDelta, lw, midMulX, midMulY, midLift, endMulY, endDrop) {
  ctx.lineCap = 'round';
  ctx.lineWidth = lw;
  for (const [ang, len, color] of fronds) {
    const a = ang + swayDelta;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(cx + Math.cos(a) * len * midMulX, cy + Math.sin(a) * len * midMulY - midLift, cx + Math.cos(a) * len, cy + Math.sin(a) * len * endMulY + endDrop);
    ctx.stroke();
  }
}

function drawBeachDynamic(ctx, w, h, t) {
  const horizonY = h * 0.54;
  const sunX = w * 0.67;
  const drift = Math.sin(t * 0.35) * 4.5;
  drawBeachCloud(ctx, w * 0.32 + drift, h * 0.24, 0.92);
  drawBeachCloud(ctx, w * 0.49 - drift * 0.6, h * 0.33, 0.56);

  ctx.strokeStyle = 'rgba(34, 72, 102, 0.54)';
  ctx.lineWidth = 0.95;
  ctx.lineCap = 'round';
  for (let g = 0; g < 2; g += 1) {
    const gx = w * (0.46 + g * 0.10) + Math.sin(t * 0.55 + g * 2) * 3;
    const gy = h * (0.16 + g * 0.05) + Math.cos(t * 0.9 + g) * 1;
    const wingY = Math.sin(t * 3.2 + g * 2.1) * 1.1;
    const span = 4.2 - g * 0.9;
    ctx.beginPath();
    ctx.moveTo(gx - span, gy + wingY);
    ctx.quadraticCurveTo(gx - span * 0.45, gy - 1.9, gx, gy + 0.4);
    ctx.quadraticCurveTo(gx + span * 0.45, gy - 1.9, gx + span, gy + wingY);
    ctx.stroke();
  }

  for (let row = 0; row < 6; row += 1) {
    const rw = 18 - row * 1.8 + Math.sin(t * 2.0 + row * 1.1) * 2.6;
    ctx.fillStyle = `rgba(246, 236, 196, ${(0.56 - row * 0.075).toFixed(2)})`;
    ctx.fillRect(sunX - rw * 0.5 + Math.sin(t + row) * 1.2, horizonY + 4 + row * 4.6, rw, 1.3);
  }

  const bx = w * 0.76 + Math.sin(t * 0.45) * 3.2;
  const by = horizonY + 5.5 + Math.sin(t * 1.4) * 0.55;
  ctx.fillStyle = 'rgba(232, 240, 238, 0.24)';
  ctx.fillRect(bx - 5.5, by + 1.5, 11.5, 1.2);
  fillPoly(ctx, [[bx + 0.4, by - 14.5], [bx + 7.2, by - 2.2], [bx + 0.4, by - 2.2]], '#EFF1EB');
  fillPoly(ctx, [[bx - 0.6, by - 11.5], [bx - 5.2, by - 2.4], [bx - 0.6, by - 2.4]], '#DCE6E8');
  fillPoly(ctx, [[bx - 6.2, by - 1.5], [bx + 7.2, by - 1.5], [bx + 5.0, by + 1.4], [bx - 4.4, by + 1.4]], '#1E4C72');

  const ws = Math.sin(t * 1.15) * 1.8;
  strokeCurves(ctx, [[0, h * 0.755 + ws * 0.5, w * 0.30, h * 0.705 - ws * 0.4, w * 0.68, h * 0.825 + ws * 0.4, w, h * 0.755 - ws * 0.3]], 'rgba(238, 243, 241, 0.46)', 3.2);
  strokeCurves(ctx, [[0, h * 0.772 + ws * 0.35, w * 0.30, h * 0.722 - ws * 0.35, w * 0.68, h * 0.842 + ws * 0.35, w, h * 0.772 - ws * 0.25]], 'rgba(242, 246, 244, 0.88)', 1.6);

  const sway = Math.sin(t * 0.9) * 1.6 * 0.025;
  drawPalmFronds(ctx, 33, h * 0.30, BEACH_LEFT_FRONDS, sway, 2.0, 0.56, 0.44, 3.5, 0.72, 5.5);
  drawPalmFronds(ctx, w - 2, h * 0.24, BEACH_RIGHT_FRONDS, -sway, 1.9, 0.55, 0.36, 2.5, 0.65, 4.5);
}

/* ---------- Scene 3: Milky Way ---------- */

function drawMilkyWayStatic(ctx, w, h) {
  fillRectGrad(ctx, 0, 0, w, h, [[0, '#03040A'], [0.52, '#080C1B'], [0.80, '#0F1730'], [1, '#070A16']]);

  ctx.save();
  ctx.translate(w * 0.53, h * 0.38);
  ctx.rotate(-0.46);
  for (const [sx, sy, cx, cy, r0, r1, stops, gx] of [
    [1.15, 0.36, 8, 0, 6, w * 0.62, [[0, 'rgba(154, 130, 242, 0.32)'], [0.45, 'rgba(176, 108, 212, 0.18)'], [0.75, 'rgba(66, 146, 224, 0.10)'], [1, 'rgba(5, 7, 16, 0)']], 8],
    [1.25, 0.52, 16, 0, 2, 48, [[0, 'rgba(248, 220, 162, 0.62)'], [0.42, 'rgba(184, 152, 246, 0.28)'], [1, 'rgba(8, 11, 24, 0)']], 18],
  ]) {
    ctx.save();
    ctx.scale(sx, sy);
    fillCircle(ctx, cx, cy, r1, radGrad(ctx, gx, 0, r0, r1, stops));
    ctx.restore();
  }
  fillShape(ctx, linGrad(ctx, -w * 0.52, 0, w * 0.52, 0, [
    [0, 'rgba(5, 6, 14, 0)'], [0.22, 'rgba(5, 6, 14, 0.62)'], [0.55, 'rgba(5, 6, 14, 0.74)'],
    [0.84, 'rgba(5, 6, 14, 0.54)'], [1, 'rgba(5, 6, 14, 0)'],
  ]), [['M', -w * 0.52, 0], ['Q', -w * 0.10, -4.6, w * 0.52, -0.5], ['Q', w * 0.12, 4.4, -w * 0.52, 0]]);
  ctx.restore();

  const moonX = w * 0.18;
  const moonY = h * 0.20;
  fillCircle(ctx, moonX, moonY, 19, radGrad(ctx, moonX, moonY, 1.5, 19, [
    [0, 'rgba(154, 180, 248, 0.26)'], [0.55, 'rgba(116, 140, 224, 0.08)'], [1, 'rgba(6, 8, 20, 0)'],
  ]));
  ctx.save();
  ctx.translate(moonX, moonY);
  ctx.rotate(0.38);
  const rOut = 5.0;
  const rIn = 5.1;
  const dOff = 2.1;
  const ix = (rOut * rOut - rIn * rIn + dOff * dOff) / (2 * dOff);
  const iy = Math.sqrt(Math.max(0, rOut * rOut - ix * ix));
  ctx.fillStyle = '#F7F2E2';
  ctx.beginPath();
  ctx.arc(0, 0, rOut, -Math.atan2(iy, ix), Math.atan2(iy, ix), true);
  ctx.arc(dOff, 0, rIn, Math.atan2(iy, ix - dOff), -Math.atan2(iy, ix - dOff), false);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  for (const [sx, sy, col, rad, alpha] of MILKYWAY_STATIC_STARS) {
    ctx.globalAlpha = alpha;
    fillCircle(ctx, sx, sy, rad, col);
  }
  ctx.globalAlpha = 1;

  fillPoly(ctx, [
    [0, h], [0, h * 0.64], [w * 0.15, h * 0.53], [w * 0.30, h * 0.67], [w * 0.44, h * 0.62],
    [w * 0.56, h * 0.68], [w * 0.71, h * 0.52], [w * 0.85, h * 0.61], [w, h * 0.55], [w, h],
  ], '#111834');
  strokePolylines(ctx, [
    [[0, h * 0.64], [w * 0.15, h * 0.53], [w * 0.30, h * 0.67]],
    [[w * 0.56, h * 0.68], [w * 0.71, h * 0.52], [w * 0.85, h * 0.61]],
  ], 'rgba(164, 182, 240, 0.24)', 0.9);

  const lakeY = h * 0.75;
  fillRectGrad(ctx, 0, lakeY, w, h - lakeY, [[0, '#101836'], [0.50, '#0A1026'], [1, '#060916']]);
  fillRectRad(ctx, w * 0.54, h * 0.86, 2, 46, [
    [0, 'rgba(196, 174, 242, 0.20)'], [0.55, 'rgba(128, 120, 218, 0.10)'], [1, 'rgba(8, 11, 24, 0)'],
  ], w * 0.28, lakeY, w * 0.50, h - lakeY);

  fillPoly(ctx, [[0, h], [0, h * 0.65], [w * 0.22, h * 0.72], [w * 0.38, lakeY], [w * 0.24, h]], '#070A16');
  fillPoly(ctx, [[w, h], [w, h * 0.64], [w * 0.78, h * 0.72], [w * 0.64, lakeY], [w * 0.78, h]], '#070A16');

  for (const [px, py, ph, pw] of ALPINE_PINES) {
    fillPoly(ctx, [
      [px, py - ph], [px + pw * 0.45, py - ph * 0.46], [px + pw * 0.26, py - ph * 0.46],
      [px + pw * 0.62, py], [px - pw * 0.62, py], [px - pw * 0.26, py - ph * 0.46], [px - pw * 0.45, py - ph * 0.46],
    ], '#04060E');
  }

  const tentX = w * 0.285;
  const tentY = lakeY + 0.5;
  fillPoly(ctx, [[tentX, tentY - 9.2], [tentX + 6.4, tentY], [tentX - 6.4, tentY]], linGrad(ctx, tentX, tentY - 9, tentX, tentY, [
    [0, '#F5A64A'], [0.65, '#FFE099'], [1, '#F6B65C'],
  ]));
  strokePolylines(ctx, [[[tentX, tentY - 9.0], [tentX, tentY]]], 'rgba(42, 22, 10, 0.42)', 0.7);
  drawSubtleAsciiVeil(ctx, w, h, 0.04);
}

function drawMilkyWayDynamic(ctx, w, h, t) {
  for (let c = 0; c < 3; c += 1) {
    const ax = w * (0.71 + c * 0.085) + Math.sin(t * 0.45 + c * 1.6) * 3.5;
    const ayTop = h * (0.16 + c * 0.03);
    const ayBot = h * (0.48 + c * 0.015);
    const bend = Math.sin(t * 0.6 + c) * 4;
    fillShape(ctx, linGrad(ctx, ax, ayBot, ax + 6, ayTop, [
      [0, 'rgba(42, 224, 184, 0)'], [0.32, 'rgba(46, 224, 184, 0.22)'],
      [0.72, 'rgba(132, 114, 244, 0.12)'], [1, 'rgba(132, 114, 244, 0)'],
    ]), [
      ['M', ax - 7, ayBot], ['Q', ax + bend, (ayTop + ayBot) * 0.5, ax + 3, ayTop],
      ['L', ax + 12, ayTop + 4], ['Q', ax + 8 + bend, (ayTop + ayBot) * 0.5, ax + 5, ayBot],
    ]);
  }

  for (const [sx, sy, col, rad, phase] of MILKYWAY_TWINKLE_STARS) {
    ctx.globalAlpha = 0.48 + 0.52 * Math.sin(t * 1.45 + phase);
    fillCircle(ctx, sx, sy, rad, col);
  }
  ctx.globalAlpha = 1;

  const meteorPhase = (t * 0.14) % 1;
  if (meteorPhase < 0.18) {
    const u = meteorPhase / 0.18;
    const hx = w * 0.88 - u * 44;
    const hy = h * 0.12 + u * 18;
    strokePolylines(ctx, [[[hx, hy], [hx + 14, hy - 5.8]]], linGrad(ctx, hx, hy, hx + 14, hy - 5.8, [
      [0, `rgba(240, 246, 255, ${(Math.sin(u * Math.PI) * 0.72).toFixed(3)})`], [1, 'rgba(180, 204, 255, 0)'],
    ]), 1.1);
  }

  const lakeY = h * 0.75;
  const fl = 0.88 + 0.12 * Math.sin(t * 6.4) * Math.cos(t * 3.7);
  const fireX = w * 0.345;
  const fireY = lakeY + 1.5;
  fillCircle(ctx, fireX - 4, fireY - 2, 24, radGrad(ctx, fireX - 4, fireY - 2, 1, 24, [
    [0, `rgba(255, 178, 86, ${(0.34 * fl).toFixed(3)})`],
    [0.55, `rgba(232, 108, 42, ${(0.14 * fl).toFixed(3)})`], [1, 'rgba(8, 10, 20, 0)'],
  ]));
  fillCircle(ctx, fireX, fireY - 1.2, 1.55, `rgba(255, 226, 152, ${(0.95 * fl).toFixed(3)})`);

  for (let row = 0; row < 6; row += 1) {
    const ry = lakeY + 3.5 + row * 4.4;
    const wave = Math.sin(t * 2.4 + row * 1.3) * 1.4;
    const rw = (9.5 - row * 1.1) * fl;
    const alpha = (0.48 - row * 0.065) * fl;
    ctx.fillStyle = `rgba(252, 166, 78, ${Math.max(0.06, alpha).toFixed(3)})`;
    ctx.fillRect(fireX - rw * 0.55 + wave, ry, rw, 1.35);
    if (row < 4) {
      ctx.fillStyle = `rgba(248, 194, 112, ${(alpha * 0.55).toFixed(3)})`;
      ctx.fillRect(w * 0.285 - 3.6 - wave * 0.5, ry + 1.1, 7.2 - row * 0.8, 1.0);
    }
  }
}

/* ---------- Scene 4: Jade Dragon ---------- */

const drawSoftCloudPuff = (ctx, cx, cy, rx, ry, r, g, b, a) => drawScaledGlow(ctx, cx, cy, rx, ry, [
  [0, `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`], [0.50, `rgba(${r}, ${g}, ${b}, ${(a * 0.50).toFixed(3)})`],
  [0.80, `rgba(${r}, ${g}, ${b}, ${(a * 0.16).toFixed(3)})`], [1, `rgba(${r}, ${g}, ${b}, 0)`],
]);

const drawDragonMistRibbon = (ctx, cx, cy, rx, ry, a) => drawScaledGlow(ctx, cx, cy, rx, ry, [
  [0, `rgba(244, 251, 249, ${a.toFixed(3)})`], [0.52, `rgba(218, 237, 231, ${(a * 0.56).toFixed(3)})`],
  [1, 'rgba(206, 228, 222, 0)'],
]);

function drawCurlingMistBand(ctx, x0, y0, cx1, cy1, cx2, cy2, x1, y1, th, a) {
  ctx.save();
  strokeCurves(ctx, [[x0, y0, cx1, cy1, cx2, cy2, x1, y1]], linGrad(ctx, x0, y0, x1, y1, [
    [0, 'rgba(238, 248, 246, 0)'], [0.22, `rgba(240, 249, 247, ${(a * 0.55).toFixed(3)})`],
    [0.52, `rgba(246, 252, 250, ${(a * 0.68).toFixed(3)})`], [0.80, `rgba(236, 246, 243, ${(a * 0.45).toFixed(3)})`],
    [1, 'rgba(232, 244, 240, 0)'],
  ]), th, 'round', 'round');
  strokeCurves(ctx, [[x0, y0 - th * 0.08, cx1, cy1 - th * 0.14, cx2, cy2 - th * 0.12, x1, y1 - th * 0.06]], linGrad(ctx, x0, y0, x1, y1, [
    [0, 'rgba(250, 254, 253, 0)'], [0.26, `rgba(250, 254, 253, ${(a * 0.72).toFixed(3)})`],
    [0.54, `rgba(252, 255, 254, ${a.toFixed(3)})`], [0.82, `rgba(244, 251, 249, ${(a * 0.52).toFixed(3)})`],
    [1, 'rgba(240, 249, 246, 0)'],
  ]), th * 0.46, 'round', 'round');
  drawSoftCloudPuff(ctx, 0.125 * x0 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x1, 0.125 * y0 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y1, th * 1.45, th * 0.56, 248, 253, 251, a * 0.62);
  drawSoftCloudPuff(ctx, 0.422 * x0 + 0.422 * cx1 + 0.141 * cx2 + 0.016 * x1, 0.422 * y0 + 0.422 * cy1 + 0.141 * cy2 + 0.016 * y1, th * 1.15, th * 0.48, 242, 250, 248, a * 0.46);
  ctx.restore();
}

function drawHuangshanPine(ctx, px, py, dir, scale = 1) {
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);
  strokeCurves(ctx, [
    [-dir * 0.8, 1.8, dir * 1.2, -1.6, dir * 3.8, -2.5, dir * 7.6, -2.2],
    [dir * 1.6, -0.8, dir * 2.4, -3.5, dir * 4.4, -4.4],
  ], '#153129', 1.15, 'round');
  const pads = [
    [dir * 7.8, -2.9, 4.4, 1.25, dir * 0.10], [dir * 4.5, -4.7, 3.6, 1.15, -dir * 0.08],
    [dir * 1.6, -3.6, 2.7, 0.95, dir * 0.14], [dir * 10.2, -1.9, 2.6, 0.90, dir * 0.18],
  ];
  fillEllipses(ctx, pads.map(([x, y, rx, ry, rot]) => [x, y + 0.35, rx, ry, rot]), '#144433');
  fillEllipses(ctx, pads.map(([x, y, rx, ry, rot]) => [x - dir * 0.25, y - 0.15, rx * 0.80, ry * 0.68, rot]), '#256B50');
  ctx.restore();
}

function drawChineseHouse(ctx, cx, baseY, bw, bh, tiers = 1) {
  const halfW = bw * 0.5;
  const wallTop = baseY - bh;
  ctx.save();

  fillPoly(ctx, [
    [cx - halfW - 1.3, baseY - 0.4], [cx + halfW + 1.3, baseY - 0.4],
    [cx + halfW * 0.72, baseY + 3.4], [cx - halfW * 0.72, baseY + 3.4],
  ], linGrad(ctx, cx, baseY - 0.8, cx, baseY + 3.6, [[0, '#2C5147'], [0.55, '#20423A'], [1, 'rgba(28, 60, 52, 0)']]));
  strokePolylines(ctx, [
    [[cx - halfW * 0.78, baseY - 0.2], [cx - halfW * 0.56, baseY + 2.2]],
    [[cx + halfW * 0.78, baseY - 0.2], [cx + halfW * 0.56, baseY + 2.2]],
  ], 'rgba(24, 42, 37, 0.78)', 0.6);
  strokePolylines(ctx, [[[cx - halfW - 1.1, baseY - 0.45], [cx + halfW + 1.1, baseY - 0.45]]], 'rgba(214, 230, 224, 0.48)', 0.55);

  ctx.fillStyle = '#ECE4D2';
  ctx.fillRect(cx - halfW, wallTop, bw * 0.58, bh);
  ctx.fillStyle = '#C7BBA3';
  ctx.fillRect(cx - halfW + bw * 0.58, wallTop, bw * 0.42, bh);
  ctx.fillStyle = '#293430';
  ctx.fillRect(cx - halfW + 0.35, wallTop, 0.65, bh);
  ctx.fillRect(cx + halfW - 1.0, wallTop, 0.65, bh);
  ctx.fillRect(cx - halfW, wallTop, bw, 0.72);
  if (tiers >= 2) {
    ctx.fillStyle = '#6B392F';
    ctx.fillRect(cx - halfW - 0.5, baseY - 1.25, bw + 1.0, 0.55);
  }

  const glowX = cx - bw * 0.08;
  const glowY = wallTop + bh * 0.55;
  drawAmberLantern(ctx, glowX, glowY, 3.8, [
    [0, 'rgba(255, 212, 124, 0.68)'], [0.45, 'rgba(242, 168, 72, 0.24)'], [1, 'rgba(242, 168, 72, 0)'],
  ], '#FCD078', 0, [1.7, 1.5]);
  ctx.fillStyle = 'rgba(46, 36, 26, 0.48)';
  ctx.fillRect(glowX - 0.12, glowY - 0.75, 0.25, 1.5);

  const drawFeiyanRoof = (ry, rw, rh) => {
    const hw = rw * 0.5;
    const tipOut = hw + Math.min(3.5, 2.1 + rw * 0.12);
    const tipUp = ry - 1.25;
    fillShape(ctx, linGrad(ctx, cx, ry - rh, cx, ry + 1.0, [[0, '#273D3D'], [0.55, '#192B2C'], [1, '#122021']]), [
      ['M', cx - tipOut, tipUp], ['Q', cx - hw * 0.64, ry + 0.55, cx - hw * 0.22, ry - rh], ['L', cx + hw * 0.22, ry - rh],
      ['Q', cx + hw * 0.64, ry + 0.55, cx + tipOut, tipUp], ['Q', cx + hw * 0.45, ry + 0.95, cx, ry + 0.78],
      ['Q', cx - hw * 0.45, ry + 0.95, cx - tipOut, tipUp],
    ]);
    strokePolylines(ctx, [[[cx - hw * 0.26, ry - rh + 0.15], [cx + hw * 0.26, ry - rh + 0.15]]], 'rgba(210, 228, 224, 0.62)', 0.55, 'round');
    strokeCurves(ctx, [
      [cx - tipOut, tipUp, cx - hw * 0.75, ry + 0.2, cx - hw * 0.46, ry - rh * 0.35],
      [cx + tipOut, tipUp, cx + hw * 0.75, ry + 0.2, cx + hw * 0.46, ry - rh * 0.35],
    ], 'rgba(210, 228, 224, 0.62)', 0.55, 'round');
  };

  drawFeiyanRoof(wallTop + 0.55, bw, Math.max(2.3, bh * 0.46));
  let topRoofY = wallTop - Math.max(2.3, bh * 0.46) + 0.55;
  let curW = bw;
  let curH = bh;

  for (let tier = 2; tier <= tiers; tier += 1) {
    const nextW = curW * 0.70;
    const nextH = curH * 0.66;
    const nextTop = topRoofY - nextH + 0.35;
    ctx.fillStyle = '#6A382E';
    ctx.fillRect(cx - nextW * 0.42, nextTop, nextW * 0.84, nextH);
    ctx.fillStyle = '#4B261F';
    ctx.fillRect(cx + nextW * 0.08, nextTop, nextW * 0.34, nextH);
    drawAmberLantern(ctx, cx, nextTop + nextH * 0.52, 2.6, [[0, 'rgba(255, 214, 130, 0.62)'], [1, 'rgba(242, 168, 72, 0)']], '#FDD684', 0, [1.3, 1.1]);
    const roofH = Math.max(2.1, 2.75 - (tier - 2) * 0.35);
    drawFeiyanRoof(nextTop + 0.45, nextW + 0.9, roofH);
    topRoofY = nextTop + 0.45 - roofH;
    curW = nextW;
    curH = nextH;
  }

  if (tiers >= 2) {
    strokePolylines(ctx, [[[cx, topRoofY + 0.2], [cx, topRoofY - (tiers >= 3 ? 3.8 : 2.9)]]], '#DFB04A', 0.72, 'round');
    fillCircle(ctx, cx, topRoofY - (tiers >= 3 ? 1.8 : 1.3), 0.55, '#F5D682');
  }
  ctx.restore();
}

function drawStoneStairPath(ctx, points, lanternIndices = null) {
  if (points.length < 2) return;
  ctx.save();
  strokePolylines(ctx, [points], 'rgba(14, 38, 33, 0.56)', 2.15, 'round', 'round');
  ctx.strokeStyle = 'rgba(188, 208, 201, 0.46)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  for (let seg = 0; seg < points.length - 1; seg += 1) {
    const [x0, y0] = points[seg];
    const [x1, y1] = points[seg + 1];
    const steps = Math.max(3, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 1.95));
    for (let k = 0; k <= steps; k += 1) {
      const sx = x0 + ((x1 - x0) * k) / steps;
      const sy = y0 + ((y1 - y0) * k) / steps;
      ctx.fillStyle = 'rgba(13, 34, 30, 0.60)';
      ctx.fillRect(sx - 0.95, sy + 0.25, 1.9, 0.55);
      ctx.fillStyle = 'rgba(232, 241, 236, 0.88)';
      ctx.fillRect(sx - 0.92, sy - 0.36, 1.84, 0.62);
    }
  }
  if (lanternIndices) {
    for (const idx of lanternIndices) {
      if (points[idx]) drawAmberLantern(ctx, points[idx][0], points[idx][1] - 1.4, 2.4, [[0, 'rgba(255, 214, 130, 0.65)'], [1, 'rgba(244, 174, 76, 0)']], '#FCE09A', 0.55);
    }
  }
  ctx.restore();
}

function drawMountainBridge(ctx, x0, y0, x1, y1, archLift) {
  const midX = (x0 + x1) * 0.5;
  const midY = (y0 + y1) * 0.5 - archLift;
  ctx.save();
  strokeCurves(ctx, [[x0, y0 + 1.35, midX, midY + 1.25, x1, y1 + 1.35]], '#1E3C37', 1.85, 'round');
  strokeCurves(ctx, [[x0, y0 + 0.35, midX, midY + 0.22, x1, y1 + 0.35]], '#E2ECE7', 1.1, 'round');
  strokeCurves(ctx, [[x0, y0 - 1.55, midX, midY - 1.72, x1, y1 - 1.55]], '#6C362D', 0.68, 'round');
  const posts = Array.from({ length: 8 }, (_, i) => {
    const u = i / 7;
    const inv = 1 - u;
    const bx = inv * inv * x0 + 2 * inv * u * midX + u * u * x1;
    const by = inv * inv * y0 + 2 * inv * u * midY + u * u * y1;
    return [[bx, by + 0.25], [bx, by - 1.75]];
  });
  strokePolylines(ctx, posts, '#263834', 0.55, 'round');
  const stops = [[0, 'rgba(255, 214, 128, 0.72)'], [1, 'rgba(242, 168, 72, 0)']];
  drawAmberLantern(ctx, x0 + 1.0, y0 - 1.9, 2.6, stops, '#FCD884', 0.65);
  drawAmberLantern(ctx, x1 - 1.0, y1 - 1.9, 2.6, stops, '#FCD884', 0.65);
  ctx.restore();
}

function drawDragonStatic(ctx, w, h) {
  fillRectGrad(ctx, 0, 0, w, h, [[0, '#7DA7A1'], [0.28, '#A6C8C1'], [0.58, '#CEE2DC'], [0.84, '#E3F0EC'], [1, '#DBEBE6']]);
  for (const c of [[w * 0.18, h * 0.11, 78, 17, 246, 253, 250, 0.44], [w * 0.78, h * 0.14, 84, 18, 244, 251, 248, 0.42], [w * 0.48, h * 0.22, 102, 20, 242, 250, 247, 0.36]]) {
    drawSoftCloudPuff(ctx, ...c);
  }
  fillPoly(ctx, [
    [0, h], [0, h * 0.40], [w * 0.05, h * 0.29], [w * 0.10, h * 0.38], [w * 0.16, h * 0.21],
    [w * 0.23, h * 0.34], [w * 0.28, h * 0.31], [w * 0.35, h * 0.54], [w * 0.65, h * 0.53],
    [w * 0.72, h * 0.35], [w * 0.78, h * 0.19], [w * 0.84, h * 0.32], [w * 0.89, h * 0.27],
    [w * 0.96, h * 0.37], [w, h * 0.33], [w, h],
  ], linGrad(ctx, 0, h * 0.18, 0, h * 0.88, [[0, '#7CA49D'], [0.48, '#9BBDB6'], [1, '#D6E7E2']]));

  drawCurlingMistBand(ctx, -6, h * 0.26, w * 0.12, h * 0.21, w * 0.24, h * 0.30, w * 0.38, h * 0.25, 11, 0.56);
  drawCurlingMistBand(ctx, w * 0.64, h * 0.27, w * 0.75, h * 0.20, w * 0.87, h * 0.28, w + 8, h * 0.22, 12, 0.58);
  fillRectGrad(ctx, 0, h * 0.40, w, h * 0.50, [[0, 'rgba(238, 248, 245, 0)'], [0.46, 'rgba(238, 248, 245, 0.62)'], [1, 'rgba(226, 241, 237, 0.46)']]);

  fillPoly(ctx, [
    [0, h], [0, h * 0.36], [w * 0.07, h * 0.30], [w * 0.13, h * 0.40], [w * 0.19, h * 0.38],
    [w * 0.24, h * 0.51], [w * 0.25, h * 0.58], [w * 0.28, h * 0.74], [w * 0.34, h],
  ], linGrad(ctx, 0, h * 0.30, w * 0.34, h, [[0, '#366359'], [0.48, '#4A776D'], [0.82, '#85AAA2'], [1, '#CBE0DA']]));
  fillPoly(ctx, [
    [w, h], [w, h * 0.44], [w * 0.91, h * 0.38], [w * 0.85, h * 0.49], [w * 0.78, h * 0.52],
    [w * 0.74, h * 0.65], [w * 0.72, h * 0.76], [w * 0.67, h * 0.88], [w * 0.64, h],
  ], linGrad(ctx, w, h * 0.37, w * 0.64, h, [[0, '#3D6A60'], [0.50, '#537F75'], [0.84, '#8BB0A8'], [1, '#CFE2DC']]));
  fillPoly(ctx, [[w * 0.07, h * 0.30], [w * 0.13, h * 0.40], [w * 0.19, h * 0.38], [w * 0.24, h * 0.51], [w * 0.28, h * 0.74], [w * 0.16, h * 0.72], [w * 0.11, h * 0.46]], 'rgba(13, 36, 32, 0.28)');

  strokePolylines(ctx, [
    [[w * 0.05, h * 0.39], [w * 0.10, h * 0.66]], [[w * 0.18, h * 0.43], [w * 0.22, h * 0.70]],
    [[w * 0.89, h * 0.44], [w * 0.83, h * 0.72]], [[w * 0.78, h * 0.56], [w * 0.74, h * 0.80]],
  ], 'rgba(12, 34, 30, 0.32)', 0.75);
  fillEllipses(ctx, [[w * 0.07, h * 0.33, 5.2, 1.5, -0.14], [w * 0.20, h * 0.41, 5.0, 1.5, 0.12], [w * 0.90, h * 0.41, 5.5, 1.6, 0.16]], '#245F48');
  drawHuangshanPine(ctx, w * 0.21, h * 0.41, 1, 0.88);
  drawHuangshanPine(ctx, w * 0.90, h * 0.39, -1, 0.90);

  strokeCurves(ctx, [[w * 0.855, h * 0.50, w * 0.848, h * 0.65, w * 0.86, h * 0.82]], linGrad(ctx, 0, h * 0.50, 0, h * 0.82, [
    [0, 'rgba(240, 252, 249, 0.80)'], [0.75, 'rgba(222, 245, 240, 0.45)'], [1, 'rgba(222, 245, 240, 0.04)'],
  ]), 1.25);
  strokePolylines(ctx, [
    [[0, h * 0.36], [w * 0.07, h * 0.30], [w * 0.13, h * 0.40]],
    [[w * 0.19, h * 0.38], [w * 0.24, h * 0.51]], [[w * 0.78, h * 0.52], [w * 0.74, h * 0.65]],
  ], 'rgba(232, 246, 242, 0.46)', 0.85);

  for (const [pts, lanterns] of [
    [[[10, 128], [21, 114], [14, 104], [17, 95], [27, 86], [36, 77]], [2, 4]],
    [[[17, 67], [26, 72], [36, 77], [49, 79]], null],
    [[[173, 92], [182, 92], [193, 85], [189, 79], [201, 74]], [2]],
    [[[182, 93], [195, 103], [187, 115], [199, 128]], null],
  ]) drawStoneStairPath(ctx, pts, lanterns);
  for (const house of [[17, 67, 11.2, 4.9, 1], [36, 77, 12.6, 5.2, 1], [16, 95, 13.2, 5.4, 1], [201, 74, 11.2, 5.0, 2], [182, 92, 11.8, 4.9, 1]]) {
    drawChineseHouse(ctx, ...house);
  }
  drawSubtleAsciiVeil(ctx, w, h, 0.022);
}

function drawDragonPeak(ctx, w, h) {
  const cx = w * 0.52;
  fillPoly(ctx, [
    [cx - 64, h], [cx - 55, h * 0.79], [cx - 46, h * 0.62], [cx - 47, h * 0.51], [cx - 35, h * 0.42],
    [cx - 30, h * 0.43], [cx - 24, h * 0.30], [cx - 17, h * 0.20], [cx - 12, h * 0.11], [cx - 7, h * 0.075],
    [cx - 1, h * 0.13], [cx + 4, h * 0.22], [cx + 12, h * 0.29], [cx + 18, h * 0.24], [cx + 24, h * 0.26],
    [cx + 30, h * 0.38], [cx + 39, h * 0.47], [cx + 46, h * 0.58], [cx + 54, h * 0.77], [cx + 62, h],
  ], linGrad(ctx, cx - 50, h * 0.07, cx + 56, h, [[0, '#3C6D62'], [0.24, '#2A554A'], [0.56, '#1D423A'], [0.84, '#2C564D'], [1, '#5D877E']]));
  fillPoly(ctx, [
    [cx - 7, h * 0.075], [cx - 1, h * 0.13], [cx + 4, h * 0.22], [cx + 12, h * 0.29], [cx + 18, h * 0.24],
    [cx + 24, h * 0.26], [cx + 30, h * 0.38], [cx + 39, h * 0.47], [cx + 46, h * 0.58], [cx + 54, h * 0.77],
    [cx + 62, h], [cx + 6, h], [cx + 9, h * 0.62], [cx + 3, h * 0.35], [cx - 3, h * 0.17],
  ], 'rgba(10, 31, 27, 0.42)');
  fillPoly(ctx, [[cx + 18, h * 0.24], [cx + 12, h * 0.29], [cx + 14, h * 0.52], [cx + 21, h * 0.44]], 'rgba(128, 174, 162, 0.22)');

  strokePolylines(ctx, [
    [[cx - 15, h * 0.22], [cx - 19, h * 0.48]], [[cx - 31, h * 0.46], [cx - 37, h * 0.74]],
    [[cx + 7, h * 0.32], [cx + 13, h * 0.60]], [[cx + 27, h * 0.36], [cx + 35, h * 0.68]],
    [[cx - 25, h * 0.34], [cx - 7, h * 0.33]], [[cx + 14, h * 0.43], [cx + 33, h * 0.42]],
  ], 'rgba(9, 28, 24, 0.36)', 0.78);

  const wfGrad = linGrad(ctx, 0, h * 0.32, 0, h * 0.76, [[0, 'rgba(242, 253, 250, 0.84)'], [0.70, 'rgba(220, 245, 240, 0.54)'], [1, 'rgba(220, 245, 240, 0.04)']]);
  strokeCurves(ctx, [[cx + 12, h * 0.32, cx + 10.5, h * 0.54, cx + 13.5, h * 0.76]], wfGrad, 1.45);
  strokeCurves(ctx, [[cx + 14.2, h * 0.36, cx + 13.2, h * 0.55, cx + 15.2, h * 0.72]], wfGrad, 0.7);

  fillEllipses(ctx, [
    [cx - 34, h * 0.44, 6.4, 1.9, -0.16], [cx + 22, h * 0.28, 5.4, 1.6, 0.14],
    [cx - 17, h * 0.32, 5.8, 1.7, -0.10], [cx - 41, h * 0.62, 6.2, 1.8, -0.10], [cx + 38, h * 0.50, 5.8, 1.7, 0.14],
  ], '#236149');
  strokePolylines(ctx, [
    [[cx - 47, h * 0.51], [cx - 35, h * 0.42], [cx - 30, h * 0.43], [cx - 24, h * 0.30], [cx - 17, h * 0.20], [cx - 12, h * 0.11], [cx - 7, h * 0.075]],
    [[cx + 12, h * 0.29], [cx + 18, h * 0.24], [cx + 24, h * 0.26]],
  ], 'rgba(228, 246, 240, 0.58)', 0.95, null, 'round');

  for (const pine of [[cx - 35, h * 0.42, -1, 0.95], [cx + 23, h * 0.26, 1, 0.85], [cx + 39, h * 0.49, 1, 0.80]]) drawHuangshanPine(ctx, ...pine);
  for (const [pts, lanterns] of [
    [[[cx - 16, 44], [cx - 5, 51], [cx - 18, 59], [cx - 10, 66], [cx - 28, 74]], [1, 3]],
    [[[cx - 32, 74], [cx - 19, 83], [cx - 5, 92], [cx + 10, 91], [cx + 25, 89]], [1]],
    [[[cx - 5, 93], [cx - 16, 104], [cx - 4, 114], [cx - 13, 127]], [2]],
  ]) drawStoneStairPath(ctx, pts, lanterns);
  for (const house of [[cx - 16, 44, 11.4, 4.7, 3], [cx - 32, 74, 11.2, 4.8, 1], [cx + 25, 89, 11.4, 4.8, 1], [cx - 5, 92, 13.0, 5.3, 1]]) {
    drawChineseHouse(ctx, ...house);
  }
}

function drawDragonLimb(ctx, pt, isFront, isFore, t) {
  const sc = (isFront ? 0.94 : 0.78) * (isFore ? 1.0 : 0.85);
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.rotate(Math.atan2(pt.ty, pt.tx) + Math.sin(t * 2.1 + (isFore ? 0 : 2.2)) * 0.14);
  ctx.scale(sc, sc * (pt.tx < 0 ? -1 : 1));
  const y0 = pt.r * 0.42;
  strokeCurves(ctx, [[0, y0, -3.0, y0 + 2.7, 0.9, y0 + 4.3]], isFront ? '#075835' : '#1E694D', 2.0, 'round', 'round');
  ctx.strokeStyle = isFront ? '#22C476' : '#359870';
  ctx.lineWidth = 1.0;
  ctx.stroke();
  strokeCurves(ctx, [[-2.4, y0 + 2.2, -4.4, y0 + 2.4, -5.8, y0 + 3.2]], isFront ? '#6AF4B0' : '#58B08E', 0.7, 'round');
  const pawY = y0 + 4.3;
  strokePolylines(ctx, [[[1.0, pawY], [3.5, pawY - 0.5]], [[1.0, pawY], [3.3, pawY + 0.85]], [[1.0, pawY], [2.0, pawY + 1.9]]], isFront ? '#F4D88B' : 'rgba(202, 180, 118, 0.65)', 0.72, 'round');
  ctx.restore();
}

function fillSpineRibbon(ctx, startIdx, endIdx, fill, rMul, rAdd, uShift, yOff, useUpNormal) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let dir = 0; dir < 2; dir += 1) {
    const step = dir === 0 ? 1 : -1;
    for (let i = dir === 0 ? startIdx : endIdx; dir === 0 ? i <= endIdx : i >= startIdx; i += step) {
      const p = DRAGON_SPINE[i];
      const hw = (p.r * rMul + rAdd) * step;
      const ox = p.x + p.ux * p.r * uShift + (useUpNormal ? p.ux : p.px) * hw;
      const oy = p.y + p.uy * p.r * uShift + yOff + (useUpNormal ? p.uy : p.py) * hw;
      if (dir === 0 && i === startIdx) ctx.moveTo(ox, oy);
      else ctx.lineTo(ox, oy);
    }
  }
  ctx.closePath();
  ctx.fill();
}

function drawDragonBodyRun(ctx, startIdx, endIdx, isFront) {
  if (endIdx - startIdx < 1) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  fillSpineRibbon(ctx, startIdx, endIdx, isFront ? 'rgba(5, 44, 28, 0.22)' : 'rgba(14, 62, 44, 0.13)', 1.38, 0.45, 0, 0.4, false);
  fillSpineRibbon(ctx, startIdx, endIdx, isFront ? '#064D2E' : '#186648', 1, 0, 0, 0, false);
  fillSpineRibbon(ctx, startIdx, endIdx, isFront ? '#17BE6E' : '#31A174', 0.68, 0, 0.18, 0, false);
  if (!isFront) return;

  ctx.strokeStyle = 'rgba(154, 252, 206, 0.82)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  for (let i = startIdx; i <= endIdx; i += 1) {
    const p = DRAGON_SPINE[i];
    if (i === startIdx) ctx.moveTo(p.x + p.ux * p.r * 0.44, p.y + p.uy * p.r * 0.44);
    else ctx.lineTo(p.x + p.ux * p.r * 0.44, p.y + p.uy * p.r * 0.44);
  }
  ctx.stroke();

  fillSpineRibbon(ctx, startIdx, endIdx, 'rgba(232, 240, 218, 0.86)', 0.28, 0, -0.46, 0, true);

  const s0 = Math.max(startIdx, 2);
  const s1 = Math.min(endIdx, DRAGON_SAMPLES - 3);
  ctx.strokeStyle = 'rgba(5, 56, 33, 0.36)';
  ctx.lineWidth = 0.58;
  ctx.beginPath();
  for (let i = s0; i <= s1; i += 2) {
    const p = DRAGON_SPINE[i];
    ctx.moveTo(p.x + p.ux * p.r * 0.32 - p.tx * 0.65, p.y + p.uy * p.r * 0.32 - p.ty * 0.65);
    ctx.lineTo(p.x + p.tx * 0.55 - p.ux * p.r * 0.10, p.y + p.ty * 0.55 - p.uy * p.r * 0.10);
    ctx.lineTo(p.x - p.ux * p.r * 0.62 - p.tx * 0.55, p.y - p.uy * p.r * 0.62 - p.ty * 0.55);
  }
  ctx.stroke();

  ctx.strokeStyle = '#DFAD3D';
  ctx.lineWidth = 0.88;
  ctx.beginPath();
  for (let i = s0; i <= s1; i += 2) {
    const p = DRAGON_SPINE[i];
    const bx = p.x + p.ux * p.r * 0.78;
    const by = p.y + p.uy * p.r * 0.78;
    const sh = 1.2 + p.r * 0.42;
    const back = 1.5 + p.r * 0.25;
    ctx.moveTo(bx + p.tx * 0.65, by + p.ty * 0.65);
    ctx.lineTo(bx + p.ux * sh - p.tx * back, by + p.uy * sh - p.ty * back);
  }
  ctx.stroke();
}

function drawDragonHead(ctx, head, t, isFront) {
  const sc = isFront ? 1.02 : 0.82;
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(Math.atan2(head.ty, head.tx));
  ctx.scale(sc, sc * (head.tx < 0 ? -1 : 1));

  strokeCurves(ctx, [
    [-1.4, -2.7, -5.8, -5.6, -11.0, -6.2, -16.2, -4.4], [-6.8, -5.2, -9.2, -7.8, -12.4, -7.8],
    [-11.4, -5.5, -13.6, -7.1, -15.8, -6.6], [0.2, -2.3, -4.0, -4.6, -8.6, -4.8, -12.8, -3.3],
  ], isFront ? '#C99226' : 'rgba(166, 136, 76, 0.72)', 1.15, 'round', 'round');
  if (isFront) strokeCurves(ctx, [[-2.6, -3.4, -6.6, -5.8, -11.4, -6.3, -15.8, -4.6]], 'rgba(248, 224, 146, 0.76)', 0.55);

  strokeCurves(ctx, [
    [-2.8, -2.0, -8.0, -3.5, -13.0, -1.6], [-3.2, 0.2, -8.4, 0.7, -12.8, 1.4], [-2.6, 2.2, -7.4, 4.4, -11.6, 3.2],
  ], isFront ? '#0B7B4A' : '#2C8662', 1.15);
  if (isFront) strokeCurves(ctx, [[-3.4, -1.4, -8.2, -2.6, -12.2, -1.0]], 'rgba(104, 240, 178, 0.58)', 0.6);

  fillShape(ctx, linGrad(ctx, -4, -4, 10, 4, [
    [0, isFront ? '#075B36' : '#1E6B4D'], [0.50, isFront ? '#1AC272' : '#359B70'], [1, isFront ? '#76F6B8' : '#62BC96'],
  ]), [
    ['M', -5.0, -2.9], ['Q', 0.4, -4.7, 4.8, -2.6], ['L', 10.5, -2.5], ['Q', 12.0, -1.4, 10.0, 0.4],
    ['L', 4.0, 1.1], ['L', 8.3, 2.4], ['Q', 4.2, 4.1, -2.8, 3.2], ['Q', -5.5, 1.1, -5.0, -2.9],
  ], isFront ? 'rgba(4, 46, 27, 0.76)' : 'rgba(20, 66, 50, 0.45)', 0.6);

  fillEllipses(ctx, [[2.2, -1.35, 1.75, 1.05, -0.20]], isFront ? '#052D1B' : '#1E523E');
  fillEllipses(ctx, [[2.35, -1.30, 1.15, 0.68, -0.20]], isFront ? '#FFE67E' : '#D9C074');

  const w1 = Math.sin(t * 2.6) * 1.6;
  const w2 = Math.cos(t * 2.3 + 1.0) * 1.5;
  strokeCurves(ctx, [
    [9.2, -0.35, 13.8, 1.1 + w1 * 0.35, 7.0, 5.4 - w1 * 0.55, -5.8, 4.8 + w1 * 0.45],
    [8.1, 0.55, 12.0, 3.6 + w2 * 0.35, 4.8, 7.6 - w2 * 0.55, -7.6, 6.4 + w2 * 0.45],
  ], isFront ? '#D8A234' : 'rgba(176, 146, 78, 0.56)', 0.78);
  ctx.restore();
}

function drawDragonTailTuft(ctx, tail, isFront, t) {
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(Math.atan2(-tail.ty, -tail.tx) + Math.sin(t * 2.4) * 0.08);
  strokeCurves(ctx, [
    [0, 0, 3.6, -2.6, 7.6, -3.4, 11.4, -1.6], [0, 0, 4.4, -0.6, 8.6, 0.4, 13.0, -0.2], [0, 0, 3.4, 2.4, 7.2, 3.2, 10.6, 2.2],
  ], isFront ? '#097E49' : '#2C8662', 1.15, 'round');
  strokeCurves(ctx, [[0.8, 0, 4.2, -1.5, 8.0, -2.0, 11.2, -0.8]], isFront ? '#5EEBA8' : 'rgba(98, 196, 152, 0.60)', 0.65);
  strokeCurves(ctx, [[1.2, 0, 4.8, -1.1, 8.8, -1.1, 12.2, -0.4], [1.2, 0, 4.4, 1.3, 8.0, 1.9, 11.0, 1.4]], isFront ? '#E6B748' : 'rgba(184, 154, 84, 0.54)', 0.78);
  ctx.restore();
}

function drawDragonPass(ctx, isFront, t) {
  ctx.save();
  if (!isFront) ctx.globalAlpha = 0.86;
  let runStart = -1;
  for (let i = 0; i <= DRAGON_SAMPLES; i += 1) {
    const vis = isFront ? DRAGON_SPINE[i].z >= -0.04 : DRAGON_SPINE[i].z <= 0.14;
    if (vis && runStart < 0) runStart = i;
    else if (!vis && runStart >= 0) { drawDragonBodyRun(ctx, runStart, i - 1, isFront); runStart = -1; }
  }
  if (runStart >= 0) drawDragonBodyRun(ctx, runStart, DRAGON_SAMPLES, isFront);

  const onSide = (z, th = 0) => (isFront ? z > th : z <= -th);
  const forePt = DRAGON_SPINE[Math.round(DRAGON_SAMPLES * 0.17)];
  if (onSide(forePt.z, 0.10)) drawDragonLimb(ctx, forePt, isFront, true, t);
  const hindPt = DRAGON_SPINE[Math.round(DRAGON_SAMPLES * 0.55)];
  if (onSide(hindPt.z, 0.10)) drawDragonLimb(ctx, hindPt, isFront, false, t);
  if (onSide(DRAGON_SPINE[DRAGON_SAMPLES].z)) drawDragonTailTuft(ctx, DRAGON_SPINE[DRAGON_SAMPLES], isFront, t);
  if (onSide(DRAGON_SPINE[0].z)) drawDragonHead(ctx, DRAGON_SPINE[0], t, isFront);
  ctx.restore();
}

function drawDragonDynamic(ctx, w, h, t) {
  const cx = w * 0.52;
  const thetaHead = 0.78 + (t - 1.4) * 0.48;

  for (let i = 0; i <= DRAGON_SAMPLES; i += 1) {
    const s = i / DRAGON_SAMPLES;
    const theta = thetaHead - s * Math.PI * 2.85;
    const z = Math.sin(theta);
    const wave1 = Math.sin(s * 14.2 - t * 2.15);
    const wave2 = Math.sin(s * 6.8 - t * 1.25 + 0.85);
    const tailS = s > 0.66 ? (s - 0.66) / 0.34 : 0;
    const pt = DRAGON_SPINE[i];
    pt.x = cx + Math.cos(theta) * (39 + s * 27 + wave1 * 4.3 + wave2 * 2.2);
    pt.y = h * (0.19 + s * 0.54) + wave1 * 6.6 + wave2 * 2.6 + Math.cos(theta) * 2.2 + tailS * tailS * Math.sin(s * 19.5 - t * 2.55) * 6.2;
    pt.z = z;
    const taper = s < 0.12 ? 2.35 + (s / 0.12) * 1.65 : 4.0 * Math.pow(1 - (s - 0.12) / 0.88, 0.84) + 0.62;
    pt.r = taper * (0.86 + 0.14 * z);
  }
  for (let i = 0; i <= DRAGON_SAMPLES; i += 1) {
    const prev = DRAGON_SPINE[Math.max(0, i - 1)];
    const next = DRAGON_SPINE[Math.min(DRAGON_SAMPLES, i + 1)];
    const dx = prev.x - next.x;
    const dy = prev.y - next.y;
    const len = Math.hypot(dx, dy) || 1;
    const pt = DRAGON_SPINE[i];
    pt.tx = dx / len; pt.ty = dy / len; pt.px = -pt.ty; pt.py = pt.tx;
    const sgn = Math.tanh(-pt.tx * 3.5);
    const ux = -pt.ty * sgn;
    const uy = pt.tx * sgn - 0.32;
    const uLen = Math.hypot(ux, uy) || 1;
    pt.ux = ux / uLen; pt.uy = uy / uLen;
  }

  const md = Math.sin(t * 0.42) * 6.0;
  const sd = Math.cos(t * 0.34) * 5.2;

  drawDragonPass(ctx, false, t);
  drawCurlingMistBand(ctx, w * 0.16 + sd * 0.6, h * 0.21, w * 0.35 + sd, h * 0.12, w * 0.62 - sd * 0.5, h * 0.24, w * 0.84 + sd * 0.5, h * 0.16, 13, 0.66);
  drawCurlingMistBand(ctx, w * 0.26 - sd * 0.5, h * 0.32, w * 0.44, h * 0.26, w * 0.64, h * 0.35, w * 0.82 - sd * 0.4, h * 0.29, 12, 0.58);
  drawDragonMistRibbon(ctx, w * 0.28 - md * 0.45, h * 0.62, 42, 14, 0.58);
  drawDragonMistRibbon(ctx, w * 0.73 + md * 0.45, h * 0.72, 44, 15, 0.58);

  drawDragonPeak(ctx, w, h);
  drawMountainBridge(ctx, 49, 79, 82, 74, 5.6);
  drawMountainBridge(ctx, 143, 89, 173, 92, 5.2);

  drawCurlingMistBand(ctx, w * 0.04 + sd * 0.45, h * 0.35, w * 0.22 + sd * 0.6, h * 0.28, w * 0.38 + sd * 0.4, h * 0.36, w * 0.54 + sd * 0.6, h * 0.31, 9.5, 0.54);
  drawCurlingMistBand(ctx, w * 0.42 - sd * 0.5, h * 0.20, w * 0.56 - sd * 0.4, h * 0.14, w * 0.72 - sd * 0.5, h * 0.24, w * 0.94 - sd * 0.3, h * 0.29, 10.5, 0.52);
  for (const r of [[w * 0.26 + md, h * 0.82, 50, 14, 0.54], [w * 0.76 - md * 0.8, h * 0.83, 52, 14, 0.52], [w * 0.52 + md * 0.45, h * 0.91, 74, 15, 0.52]]) {
    drawDragonMistRibbon(ctx, ...r);
  }

  drawDragonPass(ctx, true, t);
  drawCurlingMistBand(ctx, w * 0.50 + sd * 0.4, h * 0.32, w * 0.65 + sd * 0.5, h * 0.27, w * 0.78 + sd * 0.3, h * 0.35, w * 0.95 + sd * 0.4, h * 0.31, 7.5, 0.34);

  const fgGrad = linGrad(ctx, 0, h * 0.84, 0, h, [[0, '#2B5349'], [1, '#58847A']]);
  fillPoly(ctx, [[0, h], [0, h * 0.86], [w * 0.10, h * 0.92], [w * 0.18, h]], fgGrad);
  fillPoly(ctx, [[w, h], [w, h * 0.90], [w * 0.91, h * 0.94], [w * 0.84, h]], fgGrad);
  for (const r of [[w * 0.23 - md * 0.65, h * 0.96, 76, 16, 0.78], [w * 0.77 + md * 0.55, h * 0.96, 76, 16, 0.76], [w * 0.50 - md * 0.45, h * 0.99, 98, 17, 0.84]]) {
    drawDragonMistRibbon(ctx, ...r);
  }
}

/* ---------- Scene 5: Kyoto Rain ---------- */

function drawKyotoShoji(ctx, x, y, w, h, cols, rows) {
  fillRectRad(ctx, x + w * 0.5, y + h * 0.58, 1, Math.max(w, h) * 0.75, [
    [0, '#FFE09E'], [0.55, '#E99B45'], [1, '#AE4D20'],
  ], x, y, w, h, x + w * 0.5, y + h * 0.52);
  const grid = [];
  for (let c = 1; c < cols; c += 1) grid.push([[x + (w * c) / cols, y], [x + (w * c) / cols, y + h]]);
  for (let r = 1; r < rows; r += 1) grid.push([[x, y + (h * r) / rows], [x + w, y + (h * r) / rows]]);
  strokePolylines(ctx, grid, '#1D130F', 1.0);
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x, y, w, h);
}

function drawKyotoNeonSign(ctx, x, y, sw, sh, hx, hy, hr, hRect, hRgb, hAlpha, bg, border, lw, glyphCol, gx, gYs, gw, gh) {
  fillRectRad(ctx, hx, hy, 2, hr, [[0, `rgba(${hRgb}, ${hAlpha})`], [1, `rgba(${hRgb}, 0)`]], ...hRect);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, sw, sh);
  ctx.strokeStyle = border;
  ctx.lineWidth = lw;
  ctx.strokeRect(x + 0.8, y + 0.8, sw - 1.6, sh - 1.6);
  ctx.fillStyle = glyphCol;
  for (const gy of gYs) ctx.fillRect(x + gx, y + gy, gw, gh);
}

function drawKyotoStatic(ctx, w, h) {
  const horizonY = h * 0.61;
  fillRectGrad(ctx, 0, 0, w, horizonY + 1, [[0, '#090A14'], [0.52, '#1A1621'], [1, '#3A231B']], 0, 0, 0, horizonY);
  fillRectRad(ctx, w * 0.58, h * 0.20, 2, 44, [[0, 'rgba(226, 224, 212, 0.28)'], [0.45, 'rgba(156, 158, 186, 0.10)'], [1, 'rgba(20, 18, 28, 0)']], 0, 0, w, horizonY);

  fillShape(ctx, '#191620', [['M', 0, horizonY], ['Q', w * 0.28, h * 0.34, w * 0.50, h * 0.44], ['Q', w * 0.76, h * 0.36, w, h * 0.47], ['L', w, horizonY]]);
  fillRectRad(ctx, w * 0.49, horizonY - 18, 2, 42, [[0, 'rgba(232, 134, 68, 0.34)'], [1, 'rgba(54, 30, 22, 0)']], w * 0.25, h * 0.14, w * 0.50, horizonY - h * 0.14);

  const pagX = w * 0.49;
  const pagBaseY = horizonY - 2;
  for (let tier = 0; tier < 5; tier += 1) {
    const ty = pagBaseY - 7 - tier * 8.4;
    const hw = 16.5 - tier * 2.0;
    const ry = ty - 4.6;
    ctx.fillStyle = '#181214';
    ctx.fillRect(pagX - hw * 0.52, ty - 5.5, hw * 1.04, 7.5);
    ctx.fillStyle = 'rgba(218, 196, 174, 0.45)';
    ctx.fillRect(pagX - hw * 0.48, ty - 4.8, hw * 0.96, 1.2);
    ctx.fillStyle = 'rgba(248, 180, 90, 0.78)';
    ctx.fillRect(pagX - 1.3, ty - 3.0, 2.6, 2.8);
    fillShape(ctx, '#231919', [
      ['M', pagX - hw, ry - 2.3], ['Q', pagX - hw * 0.45, ry - 1.848, pagX, ry - 4.4],
      ['Q', pagX + hw * 0.45, ry - 1.848, pagX + hw, ry - 2.3],
      ['Q', pagX + hw * 0.55, ry + 3.2, pagX, ry + 2.2], ['Q', pagX - hw * 0.55, ry + 3.2, pagX - hw, ry - 2.3],
    ], 'rgba(220, 162, 108, 0.26)', 0.85);
  }
  strokePolylines(ctx, [[[pagX, pagBaseY - 49], [pagX, pagBaseY - 62]]], '#382B28', 1.2);

  strokeCurves(ctx, [0, 1, 2].map((k) => {
    const wy = h * (0.14 + k * 0.08);
    return [w * 0.20, wy, w * 0.50, wy + 12 - k * 2, w * 0.80, wy + (k % 2 === 0 ? 3 : -2)];
  }), 'rgba(18, 14, 20, 0.80)', 0.8);

  fillPoly(ctx, [[0, h * 0.14], [w * 0.34, h * 0.34], [w * 0.34, horizonY], [0, horizonY]], '#15100F');
  fillPoly(ctx, [[w, h * 0.16], [w * 0.66, h * 0.34], [w * 0.66, horizonY], [w, horizonY]], '#15100F');
  for (const s of [[w * 0.03, h * 0.43, w * 0.22, h * 0.17, 4, 3], [w * 0.03, h * 0.23, w * 0.18, h * 0.11, 3, 2], [w * 0.74, h * 0.43, w * 0.23, h * 0.17, 4, 3], [w * 0.78, h * 0.25, w * 0.18, h * 0.10, 3, 2]]) {
    drawKyotoShoji(ctx, ...s);
  }

  ctx.fillStyle = '#1B283C';
  for (let flap = 0; flap < 3; flap += 1) ctx.fillRect(w * 0.05 + flap * 14, h * 0.43, 12, 10);
  fillPoly(ctx, [[0, h * 0.38], [w * 0.35, h * 0.44], [w * 0.33, h * 0.47], [0, h * 0.43]], '#241A19');
  fillPoly(ctx, [[w, h * 0.39], [w * 0.65, h * 0.44], [w * 0.67, h * 0.47], [w, h * 0.44]], '#241A19');

  drawKyotoNeonSign(ctx, w * 0.27, h * 0.23, 8.5, 22, w * 0.29, h * 0.33, 24, [w * 0.16, h * 0.16, 56, 52], '248, 68, 134', 0.52, '#160C12', '#FF4D8A', 1.3, '#FFD0E2', 3.0, [4.5, 10, 15.5], 2.5, 3);
  drawKyotoNeonSign(ctx, w * 0.68, h * 0.26, 7.8, 19, w * 0.70, h * 0.35, 22, [w * 0.58, h * 0.18, 54, 50], '42, 228, 242', 0.48, '#0A1519', '#2CE6F2', 1.25, '#C8FAFF', 2.7, [4, 9, 13.5], 2.4, 2.5);

  fillRectGrad(ctx, 0, horizonY, w, h - horizonY, [[0, '#1B1415'], [0.45, '#140F11'], [1, '#0D0A0B']]);
  strokePolylines(ctx, [[[w * 0.42, horizonY], [w * 0.16, h]], [[w * 0.58, horizonY], [w * 0.84, h]]], 'rgba(255, 214, 174, 0.10)', 0.8);
  strokePolylines(ctx, [1, 2, 3, 4, 5].map((r) => {
    const ry = horizonY + Math.pow(r / 5, 1.72) * (h - horizonY);
    return [[0, ry], [w, ry]];
  }), 'rgba(6, 4, 5, 0.55)', 0.8);
  fillPoly(ctx, [[0, 0], [w * 0.24, 0], [0, h * 0.13]], '#0D0908');
}

function drawKyotoDynamic(ctx, w, h, t) {
  const horizonY = h * 0.61;
  const lanterns = [
    [w * 0.26, h * 0.45, 4.0, 6.8, 0.4], [w * 0.35, h * 0.47, 2.8, 4.8, 1.9],
    [w * 0.74, h * 0.45, 4.0, 6.8, 3.2], [w * 0.65, h * 0.47, 2.8, 4.8, 4.7],
  ];

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY, w, h - horizonY);
  ctx.clip();

  const drawRefl = (tx0, tx1, bx1, bx0, stops) =>
    fillPoly(ctx, [[tx0, horizonY], [tx1, horizonY], [bx1, h], [bx0, h]], linGrad(ctx, 0, horizonY, 0, h, stops));

  const roseF = 0.90 + 0.10 * Math.sin(t * 2.4);
  drawRefl(w * 0.26, w * 0.34, w * 0.27, w * 0.11, [[0, `rgba(248, 66, 132, ${(0.38 * roseF).toFixed(3)})`], [0.65, `rgba(210, 42, 108, ${(0.18 * roseF).toFixed(3)})`], [1, 'rgba(180, 32, 92, 0)']]);
  const cyanF = 0.90 + 0.10 * Math.cos(t * 2.1);
  drawRefl(w * 0.66, w * 0.74, w * 0.88, w * 0.72, [[0, `rgba(40, 224, 240, ${(0.36 * cyanF).toFixed(3)})`], [0.65, `rgba(24, 168, 192, ${(0.16 * cyanF).toFixed(3)})`], [1, 'rgba(16, 120, 148, 0)']]);

  for (const [lx, , rx, , phase] of lanterns) {
    const cx = lx + Math.sin(t * 0.9 + phase) * 1.2;
    const fl = 0.86 + 0.14 * Math.sin(t * 3.1 + phase * 2.0);
    drawRefl(cx - rx * 1.1, cx + rx * 1.1, cx + rx * 2.8, cx - rx * 2.8, [
      [0, `rgba(250, 168, 76, ${(0.42 * fl).toFixed(3)})`], [0.55, `rgba(222, 114, 46, ${(0.22 * fl).toFixed(3)})`], [1, 'rgba(180, 78, 30, 0)'],
    ]);
  }

  for (let r = 0; r < 5; r += 1) {
    const life = (t * (0.45 + r * 0.08) + r * 0.23) % 1;
    const rx = (0.16 + ((r * 0.19 + Math.floor(t * 0.45 + r * 0.23) * 0.17) % 0.68)) * w;
    const rad = 2.5 + life * 12.5;
    const a = ((1 - life) * Math.min(1, life * 6) * 0.46).toFixed(3);
    ctx.strokeStyle = rx < w * 0.38 ? `rgba(255, 134, 178, ${a})` : rx > w * 0.62 ? `rgba(116, 236, 246, ${a})` : `rgba(248, 198, 132, ${a})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(rx, horizonY + 8 + ((r * 10) % 34), rad, rad * 0.34, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();

  for (const [ax, ay, rx, ry, phase] of lanterns) {
    const cx = ax + Math.sin(t * 0.9 + phase) * 1.3;
    const cy = ay + ry + 2.5;
    const fl = 0.93 + 0.07 * Math.sin(t * 3.2 + phase * 1.9);
    fillCircle(ctx, cx, cy, ry * 4.2, radGrad(ctx, cx, cy, 1, ry * 4.2, [
      [0, `rgba(255, 184, 92, ${(0.34 * fl).toFixed(3)})`], [0.45, `rgba(226, 108, 44, ${(0.13 * fl).toFixed(3)})`], [1, 'rgba(200, 84, 30, 0)'],
    ]));
    strokePolylines(ctx, [[[ax, ay], [cx, cy - ry]]], '#18110E', 0.75);
    fillEllipses(ctx, [[cx, cy, rx, ry, 0]], radGrad(ctx, cx, cy, 0.5, ry * 1.15, [[0, '#FFF0BE'], [0.5, '#F59B42'], [1, '#C84820']]));
    ctx.fillStyle = '#160F0D';
    ctx.fillRect(cx - rx * 0.58, cy - ry - 0.7, rx * 1.16, 1.8);
    ctx.fillRect(cx - rx * 0.52, cy + ry - 1.0, rx * 1.04, 1.6);
  }

  ctx.lineWidth = 0.85;
  for (const [bx, ySeed, len, speed, alpha] of KYOTO_RAIN_STREAKS) {
    const p = (ySeed + t * speed) % 1;
    const y0 = p * (h + 20) - 16;
    const x0 = ((bx - p * 24) % w + w) % w;
    ctx.strokeStyle = Math.hypot(x0 - w * 0.29, y0 - h * 0.34) < 34
      ? `rgba(255, 140, 186, ${(alpha * 0.78).toFixed(3)})`
      : Math.hypot(x0 - w * 0.70, y0 - h * 0.36) < 34
        ? `rgba(118, 240, 248, ${(alpha * 0.76).toFixed(3)})`
        : Math.hypot(x0 - w * 0.26, y0 - h * 0.52) < 36 || Math.hypot(x0 - w * 0.74, y0 - h * 0.52) < 36
          ? `rgba(255, 206, 134, ${(alpha * 0.80).toFixed(3)})`
          : `rgba(196, 186, 188, ${(alpha * 0.48).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 - len * 0.17, y0 + len);
    ctx.stroke();
  }
}

/* ---------- Scene 6: Enchanted Castle ---------- */

function drawCastlePine(ctx, x, baseY, ph, hw, fill, lit) {
  const tipY = baseY - ph;
  const dir = x < 50 ? 1 : -1;
  fillPoly(ctx, [
    [x, tipY],
    [x + hw * 0.34, tipY + ph * 0.24], [x + hw * 0.18, tipY + ph * 0.22],
    [x + hw * 0.62, tipY + ph * 0.50], [x + hw * 0.34, tipY + ph * 0.47],
    [x + hw * 0.86, tipY + ph * 0.76], [x + hw * 0.48, tipY + ph * 0.73],
    [x + hw, baseY], [x - hw, baseY],
    [x - hw * 0.48, tipY + ph * 0.73], [x - hw * 0.86, tipY + ph * 0.76],
    [x - hw * 0.34, tipY + ph * 0.47], [x - hw * 0.62, tipY + ph * 0.50],
    [x - hw * 0.18, tipY + ph * 0.22], [x - hw * 0.34, tipY + ph * 0.24],
  ], fill);
  if (lit) {
    strokePolylines(ctx, [
      [[x, tipY + 0.5], [x + dir * hw * 0.30, tipY + ph * 0.23]],
      [[x + dir * hw * 0.16, tipY + ph * 0.25], [x + dir * hw * 0.56, tipY + ph * 0.49]],
      [[x + dir * hw * 0.32, tipY + ph * 0.50], [x + dir * hw * 0.80, tipY + ph * 0.75]],
    ], lit, 0.75, 'round');
  }
}

function drawCastleSpire(ctx, cx, eaveY, tipY, hw, finialH = 2.6) {
  fillShape(ctx, linGrad(ctx, cx - hw, eaveY, cx + hw, eaveY, [
    [0, '#5A6E90'], [0.44, '#415170'], [1, '#26324A'],
  ]), [
    ['M', cx, tipY],
    ['Q', cx + hw * 0.55, eaveY - (eaveY - tipY) * 0.22, cx + hw * 1.12, eaveY],
    ['Q', cx, eaveY + 1.0, cx - hw * 1.12, eaveY],
    ['Q', cx - hw * 0.55, eaveY - (eaveY - tipY) * 0.22, cx, tipY],
  ]);
  strokePolylines(ctx, [
    [[cx, tipY], [cx, tipY - finialH]],
    [[cx, tipY + 0.5], [cx - hw * 0.92, eaveY - 0.3]],
  ], 'rgba(186, 198, 224, 0.44)', 0.6, 'round');
}

function drawCastleStoneTower(ctx, cx, topY, botY, hw, battlements = false) {
  fillRectGrad(ctx, cx - hw, topY, hw * 2, botY - topY, [
    [0, '#ABA3AC'], [0.44, '#7D7988'], [1, '#474657'],
  ], cx - hw, topY, cx + hw, topY);
  fillRectGrad(ctx, cx - hw - 0.8, topY - 1.4, (hw + 0.8) * 2, 2.0, [
    [0, '#BEB6BE'], [0.50, '#8A8594'], [1, '#525062'],
  ], cx - hw - 0.8, topY, cx + hw + 0.8, topY);
  if (battlements) {
    const count = Math.max(3, Math.round(hw * 1.15));
    const bw = ((hw + 0.8) * 2) / (count * 2 - 1);
    ctx.fillStyle = '#9B94A0';
    for (let i = 0; i < count; i += 1) {
      ctx.fillRect(cx - hw - 0.8 + i * bw * 2, topY - 3.1, bw, 1.9);
    }
  }
}

function drawCastleGothicWindow(ctx, x, y, ww, wh, coreColor) {
  const hw = ww * 0.5;
  const hh = wh * 0.5;
  fillShape(ctx, coreColor, [
    ['M', x, y - hh],
    ['Q', x + hw * 1.05, y - hh * 0.35, x + hw, y + hh],
    ['L', x - hw, y + hh],
    ['Q', x - hw * 1.05, y - hh * 0.35, x, y - hh],
  ]);
}

function drawCastleStatic(ctx, w, h) {
  const lakeY = h * 0.715;

  // Dreamy twilight sky: periwinkle-indigo -> dusty lavender -> peach-rose horizon
  fillRectGrad(ctx, 0, 0, w, lakeY + 4, [
    [0, '#333E68'], [0.28, '#56608E'], [0.52, '#8F85AA'], [0.74, '#D1A3A7'], [0.90, '#EFC6B6'], [1, '#F6D9C2'],
  ], 0, 0, 0, lakeY);
  fillRectRad(ctx, w * 0.40, h * 0.48, 4, 86, [
    [0, 'rgba(255, 224, 198, 0.50)'], [0.46, 'rgba(238, 186, 178, 0.22)'], [1, 'rgba(140, 128, 168, 0)'],
  ], 0, h * 0.12, w, h * 0.62);

  // Soft twilight clouds veiled across the sky
  for (const c of [
    [22, 27, 28, 10, 170, 158, 190, 0.48], [32, 34, 24, 8, 228, 204, 212, 0.34],
    [79, 22, 22, 6, 186, 172, 202, 0.36], [116, 36, 30, 8, 224, 194, 204, 0.34],
    [186, 32, 28, 9, 160, 152, 188, 0.38], [104, 52, 36, 9, 244, 212, 202, 0.34],
  ]) drawSoftCloudPuff(ctx, ...c);

  // Upper-left luminous crescent moon with pearly halo and veiled lower clouds
  const mx = w * 0.222;
  const my = h * 0.205;
  fillCircle(ctx, mx, my, 35, radGrad(ctx, mx, my, 4, 35, [
    [0, 'rgba(255, 250, 236, 0.46)'], [0.44, 'rgba(234, 224, 248, 0.18)'], [1, 'rgba(140, 136, 188, 0)'],
  ]));
  fillCircle(ctx, mx, my, 12.0, 'rgba(144, 144, 182, 0.20)');
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(-0.68);
  const rOut = 12.2;
  const rIn = 11.5;
  const dOff = 4.5;
  const ix = (rOut * rOut - rIn * rIn + dOff * dOff) / (2 * dOff);
  const iy = Math.sqrt(Math.max(0, rOut * rOut - ix * ix));
  ctx.fillStyle = radGrad(ctx, -6, 1, 1.5, 14, [
    [0, '#FFFDF6'], [0.68, '#F8F0E0'], [1, '#E4DCF0'],
  ]);
  ctx.beginPath();
  ctx.arc(0, 0, rOut, -Math.atan2(iy, ix), Math.atan2(iy, ix), true);
  ctx.arc(dOff, 0, rIn, Math.atan2(iy, ix - dOff), -Math.atan2(iy, ix - dOff), false);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawSoftCloudPuff(ctx, mx + 2, my + 7.2, 14, 4.4, 224, 208, 224, 0.56);
  drawSoftCloudPuff(ctx, mx - 7, my + 8.6, 12, 3.8, 244, 228, 224, 0.42);

  // Distant misty mountain range in center gap + right distant forest ridge
  fillShape(ctx, linGrad(ctx, 0, h * 0.43, 0, h * 0.72, [
    [0, '#968AA8'], [0.52, '#BAACB9'], [1, 'rgba(210, 200, 212, 0.35)'],
  ]), [
    ['M', 60, 96], ['Q', 78, 66, 90, 62], ['Q', 100, 66, 108, 72],
    ['Q', 118, 65, 128, 70], ['L', 140, 82], ['L', 140, 98], ['L', 60, 98],
  ]);
  fillShape(ctx, linGrad(ctx, 165, 40, 165, 96, [[0, '#536E75'], [0.60, '#3B585B'], [1, '#2D4849']]), [
    ['M', 162, 96], ['L', 168, 66], ['Q', 186, 52, 202, 43], ['Q', 214, 38, w, 36], ['L', w, 96],
  ]);

  // Layered left forested hills
  fillShape(ctx, linGrad(ctx, 0, 46, 0, 98, [[0, '#446159'], [0.52, '#2B4941'], [1, '#1F3A33']]), [
    ['M', 0, 98], ['L', 0, 48], ['Q', 20, 52, 40, 58], ['Q', 56, 54, 68, 62],
    ['Q', 88, 76, 114, 88], ['L', 118, 98],
  ]);
  fillShape(ctx, linGrad(ctx, 0, 60, 0, 104, [[0, '#2C4D3F'], [0.58, '#1B362E'], [1, '#142B24']]), [
    ['M', 0, 104], ['L', 0, 62], ['Q', 34, 64, 58, 78], ['Q', 78, 90, 98, 100], ['L', 0, 104],
  ]);
  for (const p of CASTLE_DISTANT_PINES) drawCastlePine(ctx, ...p);
  drawSoftCloudPuff(ctx, 92, 88, 34, 11, 202, 218, 228, 0.44);
  drawSoftCloudPuff(ctx, 118, 92, 28, 10, 198, 214, 224, 0.36);

  // Tranquil twilight mirror lake with reflected sky and castle silhouette
  fillRectGrad(ctx, 0, lakeY, w, h - lakeY, [
    [0, '#8596AB'], [0.22, '#A7A0B6'], [0.46, '#CFAAB2'], [0.74, '#64728D'], [1, '#314656'],
  ]);
  drawScaledGlow(ctx, w * 0.43, h * 0.85, 42, 16, [
    [0, 'rgba(246, 208, 198, 0.42)'], [0.55, 'rgba(214, 180, 196, 0.18)'], [1, 'rgba(98, 110, 138, 0)'],
  ]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, lakeY, w, h - lakeY);
  ctx.clip();
  // Reflected dark treeline edges and inverted fairytale castle spires
  fillEllipses(ctx, [
    [46, 110, 34, 10, 0], [186, 110, 34, 10, 0],
  ], 'rgba(26, 48, 46, 0.40)');
  fillPoly(ctx, [
    [118, 104], [125, 126], [131, 117], [139, 135], [145, 124], [150, 139],
    [155, 123], [161, 133], [168, 117], [174, 104],
  ], 'rgba(52, 60, 82, 0.36)');
  fillPoly(ctx, [
    [147, 107], [150, 139], [153, 107],
  ], 'rgba(44, 54, 78, 0.24)');
  drawScaledGlow(ctx, 141, 126, 17, 11, [
    [0, 'rgba(248, 194, 108, 0.28)'], [0.60, 'rgba(222, 152, 86, 0.12)'], [1, 'rgba(72, 78, 98, 0)'],
  ]);
  strokePolylines(ctx, [
    [[74, 106], [116, 106]], [[68, 112], [124, 112]], [[82, 119], [134, 119]],
    [[76, 127], [130, 127]], [[136, 115], [168, 115]], [[128, 124], [164, 124]],
  ], 'rgba(238, 224, 232, 0.17)', 0.7);
  ctx.restore();

  // Craggy mossy castle cliff & ravine backdrop
  fillPoly(ctx, [
    [111, 105], [118, 86], [123, 73], [156, 70], [178, 72], [190, 82],
    [186, 104], [146, 106], [126, 107],
  ], linGrad(ctx, 114, 72, 178, 106, [[0, '#8A7A70'], [0.42, '#6A5D58'], [0.76, '#403E46'], [1, '#262C34']]));
  // Crag facets and shadow crevices
  fillPoly(ctx, [[118, 86], [126, 75], [134, 77], [130, 97], [121, 102]], 'rgba(166, 146, 132, 0.26)');
  fillPoly(ctx, [[136, 75], [154, 74], [158, 90], [141, 95]], 'rgba(34, 34, 42, 0.34)');
  strokePolylines(ctx, [
    [[126, 76], [122, 98]], [[135, 76], [132, 96]], [[146, 76], [144, 92]],
  ], 'rgba(28, 26, 34, 0.44)', 0.8);
  // Moss cushions crowning the cliff ledges
  fillEllipses(ctx, [
    [125, 75, 8, 2.5, -0.15], [140, 75, 11, 2.8, 0.05], [155, 75, 8, 2.4, 0.12],
    [122, 92, 6, 2.2, -0.20], [135, 96, 8, 2.6, 0.10],
  ], '#3C643C');

  // 3-arch stone viaduct bridge stretching right + ravine mist
  fillRectGrad(ctx, 163, 68, 27, 22, [
    [0, '#222A38'], [0.65, '#344752'], [1, 'rgba(176, 198, 210, 0.45)'],
  ]);
  fillRectGrad(ctx, 162, 65.5, 29, 4.8, [[0, '#ACA4AC'], [0.45, '#7B7686'], [1, '#525060']]);
  for (let a = 0; a < 3; a += 1) {
    const ax = 167.2 + a * 8.2;
    fillShape(ctx, '#202836', [
      ['M', ax - 3.0, 90], ['L', ax - 3.0, 74.5],
      ['Q', ax - 3.0, 69.8, ax, 69.8], ['Q', ax + 3.0, 69.8, ax + 3.0, 74.5],
      ['L', ax + 3.0, 90],
    ]);
    strokeCurves(ctx, [[ax - 3.0, 74.5, ax - 3.0, 69.8, ax, 69.8], [ax, 69.8, ax + 3.0, 69.8, ax + 3.0, 74.5]], 'rgba(174, 166, 176, 0.50)', 0.7);
  }
  for (let p = 0; p < 4; p += 1) {
    const px = 163.2 + p * 8.2;
    fillRectGrad(ctx, px - 1.1, 69.2, 2.2, 21, [[0, '#8E8896'], [0.6, '#5D5B6B'], [1, '#3B3D4B']], px - 1.1, 70, px + 1.1, 70);
  }
  drawSoftCloudPuff(ctx, 174, 88, 16, 4.5, 188, 206, 218, 0.42);
  // Bridge lantern posts
  strokePolylines(ctx, CASTLE_BRIDGE_LANTERNS.map(([lx, ly]) => [[lx, ly + 0.3], [lx, 66.0]]), '#2A2A36', 0.65);

  // Right battlemented round watchtower anchoring the bridge
  drawCastleStoneTower(ctx, 188.8, 59.0, 82, 3.6, true);
  // Rear-right spire tower behind viaduct
  drawCastleStoneTower(ctx, 172.0, 48.0, 66, 2.5, false);
  drawCastleSpire(ctx, 172.0, 47.4, 37.5, 3.0, 2.0);
  strokeCurves(ctx, [[164.5, 53.5, 168.2, 51.4, 171.2, 53.5]], '#7E7A8A', 1.15);

  // Rear slender pencil spire + right gabled wing + gatehouse
  drawCastleStoneTower(ctx, 160.2, 34.0, 45, 1.3, false);
  drawCastleSpire(ctx, 160.2, 33.4, 22.0, 1.7, 2.2);
  fillRectGrad(ctx, 154.5, 43.0, 11.2, 24.0, [
    [0, '#9E96A0'], [0.50, '#726E7E'], [1, '#484758'],
  ], 154.5, 44, 165.7, 44);
  fillPoly(ctx, [[153.6, 44.0], [160.2, 36.2], [166.6, 44.0]], linGrad(ctx, 154, 36, 166, 44, [[0, '#556786'], [1, '#2D3A54']]));
  fillRectGrad(ctx, 157.5, 56.5, 9.2, 10.5, [[0, '#8D8692'], [1, '#4C4B5C']], 157.5, 57, 166.7, 57);
  // Gatehouse glowing arch surround
  drawCastleGothicWindow(ctx, 162.2, 62.8, 4.3, 5.6, '#282532');

  // Main central tall keep tower & tallest fairytale spire
  drawCastleStoneTower(ctx, 149.8, 25.0, 58, 3.4, false);
  fillRectGrad(ctx, 145.6, 22.8, 8.4, 4.6, [[0, '#B5ADB5'], [0.45, '#827E8E'], [1, '#4E4C5E']], 145.6, 23, 154.0, 23);
  drawCastleSpire(ctx, 149.8, 22.8, 9.5, 4.4, 3.0);
  drawCastleSpire(ctx, 146.3, 23.0, 17.5, 1.4, 1.2);
  drawCastleSpire(ctx, 153.1, 23.2, 18.0, 1.3, 1.1);

  // Left gabled Gothic chapel hall & flanking pinnacles
  fillRectGrad(ctx, 134.8, 41.5, 9.8, 33.5, [
    [0, '#B2AAB2'], [0.48, '#837E8E'], [1, '#4F4E60'],
  ], 134.8, 42, 144.6, 42);
  fillPoly(ctx, [[133.6, 42.6], [139.6, 31.8], [145.6, 42.6]], linGrad(ctx, 134, 32, 145, 43, [[0, '#5B6E8E'], [0.55, '#3E4F6D'], [1, '#26324B']]));
  fillPoly(ctx, [[135.4, 42.6], [139.6, 34.0], [143.8, 42.6]], '#9B949E');
  drawCastleStoneTower(ctx, 134.1, 41.0, 53, 1.4, false);
  drawCastleSpire(ctx, 134.1, 40.5, 33.8, 1.7, 1.6);
  drawCastleStoneTower(ctx, 145.0, 41.5, 53, 1.4, false);
  drawCastleSpire(ctx, 145.0, 41.0, 34.6, 1.7, 1.6);
  // Stone balcony rail below chapel rose/lancet window
  fillRectGrad(ctx, 133.4, 63.0, 11.6, 1.8, [[0, '#BDB5BD'], [1, '#6C6878']], 133.4, 63, 145.0, 63);

  // Far-left cylindrical watchtower & connecting stone arch
  strokeCurves(ctx, [[128.4, 59.5, 131.6, 56.4, 134.8, 59.5]], '#8F8996', 1.45);
  drawCastleStoneTower(ctx, 125.6, 48.8, 75, 3.1, false);
  drawCastleSpire(ctx, 125.6, 48.0, 37.5, 3.6, 2.2);

  // Foreground curtain wall & battlemented round turret
  fillRectGrad(ctx, 143.0, 61.0, 15.0, 14.5, [[0, '#9E96A0'], [0.55, '#726E7E'], [1, '#4C4B5C']], 143, 61, 158, 61);
  drawCastleStoneTower(ctx, 151.6, 57.8, 76, 3.2, true);

  // Warm Gothic windows (static frame + warm amber base; dynamic layer adds candlelight flicker)
  for (const [wx, wy, ww, wh] of CASTLE_WINDOWS) {
    drawCastleGothicWindow(ctx, wx, wy, ww + 0.6, wh + 0.6, 'rgba(34, 30, 40, 0.72)');
    drawCastleGothicWindow(ctx, wx, wy, ww, wh, '#F4B452');
  }
  strokePolylines(ctx, [[[139.5, 42.5], [139.5, 48.6]], [[137.8, 45.8], [141.2, 45.8]]], 'rgba(42, 34, 42, 0.48)', 0.5);

  // Creeping emerald ivy vines along castle masonry & cliff top
  fillEllipses(ctx, [
    [124, 71, 3.4, 4.5, 0.2], [132, 73, 4.0, 3.0, -0.1], [147, 66, 3.0, 5.2, 0.15],
    [154, 71, 3.6, 4.4, -0.2], [160, 69, 2.8, 3.2, 0.1], [190, 72, 3.0, 4.2, -0.15],
  ], '#365B3A');

  // Waterfall rocky ledge & calm water chute base
  fillPoly(ctx, [
    [136, 106], [140, 91], [151, 89], [150, 107],
  ], linGrad(ctx, 136, 89, 151, 107, [[0, '#4E4B4C'], [0.55, '#34363A'], [1, '#20262A']]));
  fillPoly(ctx, [
    [161, 89], [178, 86], [200, 92], [w, 96], [w, 108], [161, 107],
  ], linGrad(ctx, 161, 86, 200, 107, [[0, '#4C4A4B'], [0.50, '#2B3435'], [1, '#182A24']]));
  fillEllipses(ctx, [
    [144, 91, 6.5, 2.2, -0.15], [170, 88, 8.0, 2.6, -0.10], [182, 92, 9.5, 2.8, 0.14],
  ], '#3B603C');
  drawSoftCloudPuff(ctx, 174, 87, 17, 5.2, 188, 206, 218, 0.44);
  fillShape(ctx, linGrad(ctx, 155, 89, 155, 108, [
    [0, 'rgba(182, 206, 222, 0.82)'], [0.60, 'rgba(146, 178, 202, 0.76)'], [1, 'rgba(218, 236, 246, 0.90)'],
  ]), [
    ['M', 151.2, 90.5], ['Q', 156.5, 88.8, 161.8, 90.6], ['Q', 162.4, 99.0, 161.4, 107.6],
    ['L', 149.4, 107.6], ['Q', 150.2, 99.0, 151.2, 90.5],
  ]);
  drawSoftCloudPuff(ctx, 155, 107.5, 12, 3.6, 214, 232, 244, 0.56);

  // Framing dark emerald forest pines & leafy trees (left & right)
  for (const p of CASTLE_FRAME_PINES) drawCastlePine(ctx, ...p);
  // Subtle dark tree trunks under lakeside leafy trees
  strokePolylines(ctx, [
    [[41, 96], [41, 106]], [[71, 98], [71, 106]], [[113, 98], [113, 105]], [[205, 96], [205, 107]],
  ], '#1A2420', 1.4, 'round');
  fillEllipses(ctx, [
    [11, 90, 13, 9.5, 0], [22, 95, 12, 8.5, 0], [38, 90, 9.5, 8.2, 0], [45, 94, 9.0, 7.2, 0],
    [71, 95, 7.6, 6.2, 0], [113, 95, 6.5, 5.0, 0], [203, 90, 11, 8.2, 0], [214, 96, 12, 9.0, 0], [218, 105, 13, 9.0, 0],
  ], '#1C3B2F');
  fillEllipses(ctx, [
    [13, 86, 8.5, 5.8, -0.1], [24, 91, 7.5, 5.2, 0.1], [39, 86, 6.8, 5.2, 0.1], [46, 90, 6.0, 4.4, -0.1],
    [72, 92, 5.2, 4.0, 0], [201, 86, 7.8, 5.2, 0.1], [212, 91, 7.2, 4.8, -0.1],
  ], '#325A42');

  // Atmospheric overhanging leafy bough in upper-right corner (airy dappled clusters, spires clear)
  strokeCurves(ctx, [
    [w + 2, 39, 208, 25, 187, 13], [206, 25, 195, 15, 174, 7], [214, 33, 204, 28, 192, 23],
    [194, 16, 186, 20, 178, 17],
  ], '#1C1B1E', 1.9, 'round');
  fillEllipses(ctx, [
    [168, 6, 6.2, 3.2, -0.20], [178, 5, 7.5, 3.8, 0.10], [176, 11, 6.5, 3.2, -0.15],
    [188, 9, 8.2, 4.2, 0.14], [184, 16, 6.0, 3.0, -0.10], [198, 14, 8.5, 4.6, 0.22],
    [206, 8, 9.0, 5.0, -0.12], [214, 16, 9.5, 5.4, 0.18], [219, 6, 10.5, 5.8, -0.08],
    [206, 24, 7.5, 3.8, 0.24], [218, 28, 9.5, 4.8, 0.16], [194, 23, 6.0, 2.8, 0.08],
  ], '#1A3024');
  fillEllipses(ctx, [
    [167, 5, 4.0, 2.0, -0.20], [177, 4, 5.0, 2.4, 0.10], [187, 7.5, 5.6, 2.6, 0.14],
    [196, 12.5, 5.8, 2.8, 0.22], [205, 6.5, 6.2, 3.0, -0.12], [213, 14, 6.2, 3.2, 0.18],
    [204, 22, 4.6, 2.2, 0.24], [183, 14.5, 3.8, 1.8, -0.10],
  ], '#3C5E3E');

  // Foreground mossy banks, sculpted boulders, ferns & wildflower specks
  fillShape(ctx, linGrad(ctx, 0, 102, 0, h, [[0, '#224234'], [0.45, '#152B23'], [1, '#0C1A16']]), [
    ['M', 0, h], ['L', 0, 100], ['Q', 34, 104, 62, 110], ['Q', 48, 116, 66, 125], ['Q', 82, 132, 92, h],
  ]);
  fillShape(ctx, linGrad(ctx, 0, 104, 0, h, [[0, '#214032'], [0.48, '#132720'], [1, '#0B1814']]), [
    ['M', w, h], ['L', w, 104], ['Q', 194, 107, 174, 115], ['Q', 186, 122, 164, 132], ['L', 154, h],
  ]);
  // Sculpted mossy foreground boulders
  fillShape(ctx, linGrad(ctx, 18, 116, 48, 136, [[0, '#5A5C60'], [0.50, '#3C3F44'], [1, '#23282C']]), [
    ['M', 16, 134], ['Q', 18, 118, 33, 116], ['Q', 46, 116, 52, 127], ['Q', 50, 136, 32, 136],
  ]);
  fillShape(ctx, linGrad(ctx, 20, 115, 44, 125, [[0, '#628A4A'], [1, '#375A36']]), [
    ['M', 21, 123], ['Q', 24, 115, 35, 115], ['Q', 44, 116, 47, 122], ['Q', 35, 126, 21, 123],
  ]);
  fillShape(ctx, linGrad(ctx, 178, 116, 214, 136, [[0, '#585A5F'], [0.52, '#3A3E43'], [1, '#20262A']]), [
    ['M', 178, 129], ['Q', 184, 116, 198, 115], ['Q', 212, 117, 215, 132], ['Q', 198, 137, 178, 129],
  ]);
  fillShape(ctx, linGrad(ctx, 184, 115, 208, 124, [[0, '#608848'], [1, '#345834']]), [
    ['M', 183, 122], ['Q', 188, 114, 199, 114], ['Q', 209, 116, 211, 123], ['Q', 196, 126, 183, 122],
  ]);
  // Delicate fern fronds arching over the pond corners
  strokeCurves(ctx, [
    [68, h, 72, 129, 78, 122], [75, h, 83, 131, 92, 128], [62, h, 60, 128, 52, 122],
    [168, h, 165, 130, 158, 122], [176, h, 174, 128, 168, 120], [184, h, 188, 130, 196, 124],
    [16, h, 12, 129, 6, 122], [24, h, 28, 131, 34, 126],
  ], '#2F593D', 1.3, 'round');
  strokeCurves(ctx, [
    [70, h, 74, 130, 80, 124], [169, h, 166, 131, 160, 124], [175, h, 173, 129, 168, 122],
  ], '#52824E', 0.72, 'round');
  // Subtle wildflower specks nestled in foreground grass
  for (const [fx, fy, col] of [
    [54, 134, '#E8D88A'], [59, 131, '#DFC478'], [64, 135, '#E8D88A'], [182, 134, '#E4D084'], [205, 133, '#D8B6C4'],
  ]) fillCircle(ctx, fx, fy, 0.85, col);

  drawSubtleAsciiVeil(ctx, w, h, 0.032);
}

function drawCastleDynamic(ctx, w, h, t) {
  const mx = w * 0.222;
  const my = h * 0.205;

  // Gentle shimmering diagonal moonbeams / god-rays drifting from the crescent moon
  for (let i = 0; i < 3; i += 1) {
    const drift = Math.sin(t * 0.42 + i * 1.45) * 3.8;
    const pulse = 0.82 + 0.18 * Math.sin(t * 0.65 + i * 1.9);
    const x0 = mx + 2 + i * 4.5 + drift * 0.25;
    const y0 = my + 3 + i * 2.5;
    const x1 = x0 + 42 + i * 14 + drift;
    const y1 = y0 + 54 + i * 6;
    const wTop = 4.5 + i * 1.4;
    const wBot = 16 + i * 4.2;
    const aPeak = (i === 1 ? 0.13 : 0.085) * pulse;
    fillPoly(ctx, [
      [x0 - wTop * 0.5, y0], [x0 + wTop * 0.5, y0 - 2.0],
      [x1 + wBot * 0.5, y1 - 4.0], [x1 - wBot * 0.5, y1],
    ], linGrad(ctx, x0, y0, x1, y1, [
      [0, `rgba(255, 248, 228, ${aPeak.toFixed(3)})`],
      [0.52, `rgba(236, 224, 246, ${(aPeak * 0.48).toFixed(3)})`],
      [1, 'rgba(202, 198, 232, 0)'],
    ]));
  }

  // Soft drifting translucent mist ribbons along the forest valley and left shoreline
  const mistDrift = Math.sin(t * 0.34) * 5.2;
  drawSoftCloudPuff(ctx, 94 + mistDrift, 91, 30, 8.2, 206, 222, 232, 0.28);
  drawSoftCloudPuff(ctx, 126 - mistDrift * 0.75, 95, 26, 7.2, 202, 218, 228, 0.24);
  drawSoftCloudPuff(ctx, 40 + mistDrift * 0.55, 108, 24, 6.2, 194, 214, 224, 0.22);

  // Subtle warm candle flicker in castle windows & bridge lanterns
  for (const [wx, wy, ww, wh, haloR, phase] of CASTLE_WINDOWS) {
    const fl = 0.85 + 0.15 * Math.sin(t * 2.7 + phase) * Math.cos(t * 1.5 + phase * 0.7);
    fillCircle(ctx, wx, wy, haloR, radGrad(ctx, wx, wy, 0.4, haloR, [
      [0, `rgba(255, 214, 118, ${(0.36 * fl).toFixed(3)})`],
      [0.50, `rgba(242, 158, 66, ${(0.14 * fl).toFixed(3)})`],
      [1, 'rgba(230, 130, 50, 0)'],
    ]));
    drawCastleGothicWindow(ctx, wx, wy, ww, wh, `rgba(255, 236, 174, ${(0.88 * fl).toFixed(3)})`);
  }
  for (const [lx, ly, phase] of CASTLE_BRIDGE_LANTERNS) {
    const fl = 0.86 + 0.14 * Math.sin(t * 3.1 + phase * 1.8);
    drawAmberLantern(ctx, lx, ly, 5.2, [
      [0, `rgba(255, 224, 140, ${(0.72 * fl).toFixed(3)})`],
      [0.48, `rgba(244, 164, 68, ${(0.26 * fl).toFixed(3)})`],
      [1, 'rgba(232, 136, 52, 0)'],
    ], '#FFF2BF', 0.85);
  }

  // Animated sparkling waterfall cascade & soft mist pool beneath the cliff
  for (const [x0, x1, lw, speed, phase, alpha] of CASTLE_WATERFALL_STREAMS) {
    const u = (phase + t * speed) % 1;
    const yStart = 90.2 + u * 11.5;
    const yEnd = Math.min(107.6, yStart + 6.2);
    const frac0 = (yStart - 90.2) / 17.4;
    const frac1 = (yEnd - 90.2) / 17.4;
    const sx0 = x0 + (x1 - x0) * frac0;
    const sx1 = x0 + (x1 - x0) * frac1;
    strokeCurves(ctx, [[sx0, yStart, (sx0 + sx1) * 0.5 - 0.5, (yStart + yEnd) * 0.5, sx1, yEnd]],
      `rgba(240, 250, 255, ${(alpha * Math.sin(u * Math.PI)).toFixed(3)})`, lw, 'round');
  }
  const splashPulse = 0.78 + 0.22 * Math.sin(t * 2.4);
  drawSoftCloudPuff(ctx, 155 + Math.sin(t * 1.2) * 1.2, 107.6, 11.5 * splashPulse, 3.4, 232, 245, 252, 0.58);
  strokePolylines(ctx, [
    [[146 + Math.sin(t * 1.8) * 1.4, 109.4], [164 - Math.sin(t * 1.6) * 1.2, 109.4]],
    [[149 - Math.cos(t * 1.5) * 1.2, 111.2], [161 + Math.cos(t * 1.4) * 1.2, 111.2]],
    [[151 + Math.sin(t * 2.1) * 1.0, 113.2], [159 - Math.sin(t * 1.9) * 1.0, 113.2]],
  ], `rgba(226, 242, 252, ${(0.42 * splashPulse).toFixed(3)})`, 0.85, 'round');

  // Shimmering golden-amber castle window & twilight water reflections on the mirror pond
  for (let row = 0; row < 6; row += 1) {
    const ry = 113 + row * 4.2;
    const wave = Math.sin(t * 1.9 + row * 1.15) * 1.6;
    const fl = 0.86 + 0.14 * Math.sin(t * 2.8 + row * 0.9);
    const rw = (11.5 - row * 1.1) * fl;
    const aGold = Math.max(0.08, (0.42 - row * 0.052) * fl);
    ctx.fillStyle = `rgba(255, 206, 116, ${aGold.toFixed(3)})`;
    ctx.fillRect(140.5 - rw * 0.5 + wave, ry, rw, 1.25);
    if (row < 4) {
      ctx.fillStyle = `rgba(252, 188, 96, ${(aGold * 0.65).toFixed(3)})`;
      ctx.fillRect(156.5 - rw * 0.35 - wave * 0.7, ry + 1.0, rw * 0.68, 1.05);
    }
    const rTwilightW = 18 - row * 1.6 + Math.sin(t * 1.5 + row * 1.3) * 2.2;
    ctx.fillStyle = `rgba(248, 220, 212, ${(0.24 - row * 0.03).toFixed(3)})`;
    ctx.fillRect(96 - rTwilightW * 0.5 - wave * 0.8, 105 + row * 4.5, rTwilightW, 1.0);
  }

  // Lazily bobbing and twinkling warm golden fireflies above foreground foliage & pond
  for (const [x0, y0, ax, ay, fx, fy, r, phase] of CASTLE_FIREFLIES) {
    const fxPos = x0 + Math.sin(t * fx + phase) * ax;
    const fyPos = y0 + Math.cos(t * fy + phase * 1.3) * ay;
    const tw = 0.34 + 0.66 * (0.5 + 0.5 * Math.sin(t * 1.75 + phase * 2.1));
    fillCircle(ctx, fxPos, fyPos, r * 4.4, radGrad(ctx, fxPos, fyPos, 0.2, r * 4.4, [
      [0, `rgba(255, 236, 152, ${(0.64 * tw).toFixed(3)})`],
      [0.45, `rgba(244, 186, 76, ${(0.24 * tw).toFixed(3)})`],
      [1, 'rgba(232, 156, 48, 0)'],
    ]));
    fillCircle(ctx, fxPos, fyPos, r * (0.68 + 0.32 * tw), `rgba(255, 250, 212, ${(0.95 * tw).toFixed(3)})`);
  }
}

const SCENE_RENDERERS = Object.freeze({
  underwater: [drawUnderwaterStatic, drawUnderwaterDynamic],
  beach: [drawBeachStatic, drawBeachDynamic],
  dragon: [drawDragonStatic, drawDragonDynamic],
  kyoto: [drawKyotoStatic, drawKyotoDynamic],
  castle: [drawCastleStatic, drawCastleDynamic],
  milkyway: [drawMilkyWayStatic, drawMilkyWayDynamic],
});

function renderThumbCanvas(canvas, sceneId, timeSec, staticCanvas) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return;
  const [drawStatic, drawDynamic] = SCENE_RENDERERS[sceneId] || SCENE_RENDERERS.milkyway;
  const sx = canvas.width / THUMB_W;
  const sy = canvas.height / THUMB_H;
  const hasXform = typeof ctx.setTransform === 'function';
  ctx.save();
  if (staticCanvas && typeof ctx.drawImage === 'function') {
    if (hasXform) ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(staticCanvas, 0, 0);
    if (hasXform) ctx.setTransform(sx, 0, 0, sy, 0, 0);
  } else {
    if (hasXform) ctx.setTransform(sx, 0, 0, sy, 0, 0);
    drawStatic(ctx, THUMB_W, THUMB_H);
  }
  drawDynamic(ctx, THUMB_W, THUMB_H, timeSec);
  ctx.restore();
}

/** Mounts the settings trigger and macOS-style popover panel. */
export function createSettingsPopover({
  mountEl, config, sound, version, onOpen, onSceneHover, onConfigChange, onUninstall,
} = {}) {
  if (!mountEl || typeof mountEl.appendChild !== 'function') {
    throw new TypeError('createSettingsPopover requires a valid DOM mountEl');
  }

  const uid = `at-settings-${(instanceCounter += 1)}`;
  let currentConfig = sanitizeConfig(config || DEFAULT_CONFIG);
  let lastActiveScene = currentConfig.asciiScene !== 'off' ? currentConfig.asciiScene : DEFAULT_CONFIG.asciiScene;
  let popoverOpen = false;
  let destroyed = false;
  let rafId = 0;
  let lastThumbPaintAt = 0;
  let skipNextRafPaint = false;
  let simTime = 1.4;
  let activeThumbDpr = getTargetThumbDpr();
  let thumbsInitialized = false;

  const mediaReduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const staticThumbCaches = new Map();
  const cleanups = [];
  const syncers = [];

  const playSound = (method, ...args) => { if (sound && typeof sound[method] === 'function') sound[method](...args); };
  const listen = (target, type, fn, opts) => {
    if (target && typeof target.addEventListener === 'function') {
      target.addEventListener(type, fn, opts);
      cleanups.push(() => { if (typeof target.removeEventListener === 'function') target.removeEventListener(type, fn, opts); });
    }
  };
  const isMotionReduced = () => Boolean(currentConfig.reducedMotion || mediaReduce?.matches);

  function ensureStaticThumbCache(sceneId, dpr) {
    const pixelW = Math.round(THUMB_W * dpr);
    const pixelH = Math.round(THUMB_H * dpr);
    const entry = staticThumbCaches.get(sceneId);
    if (entry && entry.dpr === dpr && entry.canvas.width === pixelW && entry.canvas.height === pixelH) return entry.canvas;
    const offscreen = entry ? entry.canvas : document.createElement('canvas');
    offscreen.width = pixelW;
    offscreen.height = pixelH;
    const offCtx = offscreen.getContext?.('2d');
    if (!offCtx) return null;
    const [drawStatic] = SCENE_RENDERERS[sceneId] || SCENE_RENDERERS.milkyway;
    offCtx.save();
    offCtx.setTransform?.(pixelW / THUMB_W, 0, 0, pixelH / THUMB_H, 0, 0);
    drawStatic(offCtx, THUMB_W, THUMB_H);
    offCtx.restore();
    staticThumbCaches.set(sceneId, { canvas: offscreen, dpr });
    return offscreen;
  }

  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover') &&
    typeof document.createElement('div').showPopover === 'function';
  const supportsPositionArea =
    supportsNativePopover && typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('position-area: block-end');
  const needsPopoverPositionFallback = supportsNativePopover && !supportsPositionArea;
  const supportsInvokerCommands =
    supportsNativePopover && typeof HTMLButtonElement !== 'undefined' && 'commandForElement' in HTMLButtonElement.prototype;
  const anchorName = `--${uid}-anchor`;

  const trigger = el(
    'button',
    {
      type: 'button', class: 'at-settings-trigger', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
      'aria-controls': `${uid}-dialog`, 'aria-label': 'Atelier Settings',
      ...(supportsInvokerCommands ? { commandfor: `${uid}-dialog`, command: 'toggle-popover' } : {}),
    },
    createIcon('settings', { size: 15 }),
    el('span', { text: 'Settings' })
  );
  if (supportsPositionArea) trigger.style.setProperty('anchor-name', anchorName);

  const popover = el('div', {
    id: `${uid}-dialog`, class: 'at-popover', role: 'dialog',
    'aria-label': 'Antigravity Atelier Settings', 'aria-hidden': 'true', dataset: { open: 'false' },
    ...(supportsNativePopover ? { popover: 'auto' } : {}),
  });
  if (supportsPositionArea) popover.style.setProperty('position-anchor', anchorName);

  const rawVersion = typeof version === 'string' && version.trim().length > 0 ? version.trim() : '0.4.0';
  popover.appendChild(el(
    'div', { class: 'at-popover-header' },
    el('div', { class: 'at-popover-brand' }, createLogoMark({ size: 15, className: 'at-popover-logo' }), el('h3', { class: 'at-popover-title', text: 'Antigravity Atelier' })),
    el('span', { class: 'at-popover-meta', text: rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}` })
  ));

  // Section 1: Scene picker
  const sceneActiveName = el('span', { class: 'at-scene-active-name' });
  const sceneGrid = el('div', { class: 'at-scene-grid' });
  const sceneCards = new Map();
  const sceneCanvases = new Map();
  const initW = Math.round(THUMB_W * activeThumbDpr);
  const initH = Math.round(THUMB_H * activeThumbDpr);

  for (const cardSpec of SCENE_CARDS) {
    const thumbCanvas = el('canvas', { class: 'at-scene-thumb', width: initW, height: initH, 'aria-hidden': 'true' });
    const card = el(
      'button', { type: 'button', class: 'at-scene-card', dataset: { scene: cardSpec.id } },
      el('div', { class: 'at-scene-thumb-wrap' }, thumbCanvas),
      el('span', { class: 'at-scene-card-label', text: cardSpec.label })
    );
    const prewarmCard = () => { if (popoverOpen && !destroyed) onSceneHover?.(cardSpec.id); };
    card.addEventListener('pointerenter', prewarmCard);
    card.addEventListener('focus', prewarmCard);
    card.addEventListener('click', () => {
      lastActiveScene = cardSpec.id;
      playSound('playSceneSwitch', cardSpec.id);
      commitPatch({ asciiScene: cardSpec.id });
    });
    sceneCards.set(cardSpec.id, card);
    sceneCanvases.set(cardSpec.id, thumbCanvas);
    sceneGrid.appendChild(card);
  }
  popover.appendChild(el(
    'div', { class: 'at-scene-section' },
    el('div', { class: 'at-scene-head' }, el('span', { class: 'at-scene-title', text: 'Scene & Palette' }), sceneActiveName),
    sceneGrid
  ));

  // Section 2: Control rows via compact declarative factories
  const settingList = el('div', { class: 'at-setting-list' });

  function addSwitch({ label, labelId, ariaLabel, setting, isOn, isDisabled, onToggle }) {
    const sw = el(
      'button',
      {
        type: 'button', class: 'at-switch', role: 'switch',
        dataset: setting ? { setting } : undefined, 'aria-label': ariaLabel, 'aria-labelledby': labelId,
      },
      el('span', { class: 'at-switch-thumb', 'aria-hidden': 'true' })
    );
    sw.addEventListener('click', onToggle);
    const row = el('div', { class: 'at-setting-row' }, el('span', { id: labelId, class: 'at-setting-label', text: label }), el('div', { class: 'at-setting-control' }, sw));
    settingList.appendChild(row);
    syncers.push(() => {
      const checked = Boolean(isOn(currentConfig));
      sw.classList.toggle('is-on', checked);
      sw.setAttribute('aria-checked', checked ? 'true' : 'false');
      if (isDisabled) {
        const disabled = Boolean(isDisabled(currentConfig));
        sw.disabled = disabled;
        row.classList.toggle('is-disabled', disabled);
      }
    });
  }

  function addRange({ id, label, setting, key, isEnabled, onAfter }) {
    const range = el('input', {
      id, type: 'range', class: 'at-range', dataset: setting ? { setting } : undefined, min: '0', max: '100', step: '1',
    });
    const valEl = el('span', { class: 'at-setting-value' });
    range.addEventListener('input', () => {
      const pct = Number(range.value);
      syncRangeTrack(range, pct);
      commitPatch({ [key]: Math.min(1, Math.max(0, pct / 100)) });
      onAfter?.(pct);
    });
    const row = el('div', { class: 'at-setting-row' }, el('label', { class: 'at-setting-label', htmlFor: id, text: label }), el('div', { class: 'at-setting-control' }, range, valEl));
    settingList.appendChild(row);
    syncers.push(() => {
      const unitVal = currentConfig[key];
      const enabled = Boolean(isEnabled(currentConfig));
      syncRangeTrack(range, Math.round(unitVal * 100));
      range.disabled = !enabled;
      row.classList.toggle('is-disabled', !enabled);
      valEl.textContent = formatPercent(unitVal);
    });
  }

  addSwitch({
    label: 'Live background', ariaLabel: 'Toggle live background',
    isOn: (c) => c.asciiScene !== 'off',
    onToggle: () => {
      const next = currentConfig.asciiScene === 'off' ? lastActiveScene : 'off';
      playSound('playToggle', next !== 'off');
      commitPatch({ asciiScene: next });
    },
  });
  addRange({ id: `${uid}-ascii-opacity`, label: 'Background opacity', key: 'asciiOpacity', isEnabled: (c) => c.asciiScene !== 'off' });
  addSwitch({
    label: 'Still mode', labelId: `${uid}-still-mode-label`, setting: 'reducedMotion',
    isOn: (c) => c.reducedMotion, isDisabled: (c) => c.asciiScene === 'off',
    onToggle: () => {
      if (currentConfig.asciiScene === 'off') return;
      const next = !currentConfig.reducedMotion;
      playSound('playToggle', next);
      commitPatch({ reducedMotion: next });
    },
  });
  addSwitch({
    label: 'Message boxes', labelId: `${uid}-message-boxes-label`, setting: 'messageBoxes',
    isOn: (c) => c.messageBoxes,
    onToggle: () => { const next = !currentConfig.messageBoxes; playSound('playToggle', next); commitPatch({ messageBoxes: next }); },
  });
  addRange({ id: `${uid}-message-box-opacity`, label: 'Box opacity', setting: 'messageBoxOpacity', key: 'messageBoxOpacity', isEnabled: (c) => c.messageBoxes });
  addSwitch({
    label: 'Effort effects', ariaLabel: 'Toggle effort effects',
    isOn: (c) => c.effortSlider,
    onToggle: () => { const next = !currentConfig.effortSlider; playSound('playToggle', next); commitPatch({ effortSlider: next }); },
  });
  addRange({ id: `${uid}-effort-spill`, label: 'Effect intensity', key: 'effortSpill', isEnabled: (c) => c.effortSlider });

  // 3-way segmented Sound control (Off | Focused | Full)
  const soundGroup = el('div', { class: 'at-segmented', role: 'radiogroup', 'aria-label': 'Sound effects', dataset: { setting: 'soundMode' } });
  const soundModeButtons = new Map();
  const getActiveSoundMode = () => (!currentConfig.soundEffects ? 'off' : currentConfig.soundProfile === 'focused' ? 'focused' : 'full');

  function selectSoundMode(mode, { focusButton = false } = {}) {
    commitPatch(mode === 'off' ? { soundEffects: false } : { soundEffects: true, soundProfile: mode === 'focused' ? 'focused' : 'full' });
    if (mode !== 'off') playSound('playToggle', true);
    if (focusButton) soundModeButtons.get(mode)?.focus?.();
  }

  for (const modeSpec of SOUND_MODES) {
    const btn = el('button', { type: 'button', class: 'at-segment-btn', role: 'radio', 'aria-checked': 'false', dataset: { soundMode: modeSpec.id }, tabIndex: -1, text: modeSpec.label });
    btn.addEventListener('click', () => selectSoundMode(modeSpec.id));
    soundModeButtons.set(modeSpec.id, btn);
    soundGroup.appendChild(btn);
  }
  soundGroup.addEventListener('keydown', (event) => {
    const order = SOUND_MODES.map((m) => m.id);
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (delta === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const activeBtn = event.target?.closest?.('[data-sound-mode]');
    const idx = Math.max(0, order.indexOf(activeBtn ? activeBtn.dataset.soundMode : getActiveSoundMode()));
    const nextIdx = event.key === 'Home' ? 0 : event.key === 'End' ? order.length - 1 : (idx + delta + order.length) % order.length;
    selectSoundMode(order[nextIdx], { focusButton: true });
  });
  settingList.appendChild(el('div', { class: 'at-setting-row at-setting-row-segmented' }, el('span', { id: `${uid}-sound-label`, class: 'at-setting-label', text: 'Sound' }), el('div', { class: 'at-setting-control' }, soundGroup)));
  syncers.push(() => {
    const activeMode = getActiveSoundMode();
    for (const [modeId, btn] of soundModeButtons) {
      const checked = modeId === activeMode;
      btn.classList.toggle('is-active', checked);
      btn.setAttribute('aria-checked', checked ? 'true' : 'false');
      btn.tabIndex = checked ? 0 : -1;
    }
  });

  addRange({
    id: `${uid}-sound-volume`, label: 'Sound volume', setting: 'soundVolume', key: 'soundVolume',
    isEnabled: (c) => c.soundEffects,
    onAfter: (pct) => playSound('playSliderTick', pct / 100, { preview: true }),
  });
  addSwitch({
    label: 'Completion chime', labelId: `${uid}-completion-chime-label`, setting: 'completionChime',
    isOn: (c) => c.completionChime !== false, isDisabled: (c) => !c.soundEffects,
    onToggle: () => {
      if (!currentConfig.soundEffects) return;
      const next = !(currentConfig.completionChime !== false);
      commitPatch({ completionChime: next });
      playSound('playToggle', next);
    },
  });
  addSwitch({
    label: 'Thinking pulse', labelId: `${uid}-thinking-pulse-label`, setting: 'thinkingPulse',
    isOn: (c) => c.thinkingPulse !== false,
    onToggle: () => { const next = !(currentConfig.thinkingPulse !== false); playSound('playToggle', next); commitPatch({ thinkingPulse: next }); },
  });
  popover.appendChild(settingList);

  // Footer: 2-step inline confirm + shortcuts
  const dangerBtn = el('button', { type: 'button', class: 'at-danger-btn', dataset: { action: 'request-uninstall' } }, createIcon('revert', { size: 15 }), el('span', { text: 'Uninstall & restore stock' }));
  const confirmYesBtn = el('button', { type: 'button', class: 'at-btn-danger-solid', dataset: { action: 'confirm-uninstall' }, text: 'Yes, restore' });
  const confirmCancelBtn = el('button', { type: 'button', class: 'at-btn-ghost', dataset: { action: 'cancel-uninstall' }, text: 'Cancel' });
  const confirmBox = el('div', { class: 'at-confirm-box', hidden: true }, el('p', { class: 'at-confirm-text', text: 'Restore stock Antigravity UI?' }), el('div', { class: 'at-confirm-actions' }, confirmYesBtn, confirmCancelBtn));
  popover.appendChild(el('div', { class: 'at-popover-footer' }, dangerBtn, confirmBox, el('div', { class: 'at-popover-shortcuts', text: 'Alt+Shift+A Settings · Alt+Shift+Z Hide' })));

  const root = el('div', { class: 'at-settings-root', 'data-ag-atelier-owned': '1' }, trigger, popover);

  function positionFallbackPopover() {
    if (!needsPopoverPositionFallback || destroyed || typeof window === 'undefined' || typeof trigger.getBoundingClientRect !== 'function') return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement?.clientWidth || 1024;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 768;
    const margin = 12;
    const gap = 8;
    const popW = popover.offsetWidth || Math.min(304, Math.max(200, vw - margin * 2));
    const popH = popover.offsetHeight || 0;
    const right = Math.min(Math.max(margin, vw - rect.right), Math.max(margin, vw - popW - margin));
    const openUpward = popH > 0 && vh - rect.bottom - gap - margin < popH && rect.top - gap - margin > vh - rect.bottom - gap - margin;
    const top = openUpward
      ? Math.max(margin, rect.top - gap - popH)
      : Math.min(Math.max(margin, rect.bottom + gap), Math.max(margin, vh - Math.max(popH, 120) - margin));

    popover.dataset.positionFallback = 'true';
    Object.assign(popover.style, {
      top: `${Math.round(top)}px`, right: `${Math.round(right)}px`, left: 'auto', bottom: 'auto',
      transformOrigin: openUpward ? 'bottom right' : 'top right',
    });
  }

  function renderAllThumbs(timeSec) {
    const nextDpr = getTargetThumbDpr();
    if (nextDpr !== activeThumbDpr) {
      activeThumbDpr = nextDpr;
      const w = Math.round(THUMB_W * activeThumbDpr);
      const h = Math.round(THUMB_H * activeThumbDpr);
      for (const c of sceneCanvases.values()) { c.width = w; c.height = h; }
    }
    for (const [id, canvas] of sceneCanvases) renderThumbCanvas(canvas, id, timeSec, ensureStaticThumbCache(id, activeThumbDpr));
    thumbsInitialized = true;
  }

  function stopThumbLoop() {
    if (rafId && typeof window !== 'undefined') window.cancelAnimationFrame?.(rafId);
    rafId = 0;
    skipNextRafPaint = false;
  }

  function tickThumbs(now) {
    rafId = 0;
    if (destroyed || !popoverOpen || isMotionReduced() || document.hidden) return;
    if (skipNextRafPaint) {
      skipNextRafPaint = false;
      lastThumbPaintAt = now;
    } else if (!lastThumbPaintAt || now - lastThumbPaintAt >= THUMB_FRAME_MS) {
      simTime += lastThumbPaintAt ? Math.min(0.15, (now - lastThumbPaintAt) / 1000) : 0.083;
      lastThumbPaintAt = now;
      renderAllThumbs(simTime);
    }
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') rafId = window.requestAnimationFrame(tickThumbs);
  }

  function syncThumbLoop() {
    if (destroyed || !popoverOpen) return stopThumbLoop();
    const needsSyncPaint = !thumbsInitialized || getTargetThumbDpr() !== activeThumbDpr;
    if (needsSyncPaint) renderAllThumbs(simTime);
    if (!isMotionReduced() && !document.hidden && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (!rafId) {
        lastThumbPaintAt = 0;
        skipNextRafPaint = needsSyncPaint;
        rafId = window.requestAnimationFrame(tickThumbs);
      }
    } else {
      stopThumbLoop();
    }
  }

  const resetConfirm = () => { confirmBox.hidden = true; dangerBtn.hidden = false; };

  function renderConfig() {
    if (currentConfig.asciiScene !== 'off') lastActiveScene = currentConfig.asciiScene;
    sceneActiveName.textContent = sceneStatusLabel(currentConfig.asciiScene);
    for (const [id, card] of sceneCards) {
      const active = id === currentConfig.asciiScene;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    for (const sync of syncers) sync();
    syncThumbLoop();
  }

  function commitPatch(patch) {
    if (destroyed) return;
    currentConfig = sanitizeConfig({ ...currentConfig, ...patch });
    renderConfig();
    onConfigChange?.({ ...currentConfig }, { ...patch });
  }

  function syncOpenState(nextOpen) {
    const prevOpen = popoverOpen;
    popoverOpen = Boolean(nextOpen);
    popover.classList.toggle('is-open', popoverOpen);
    popover.dataset.open = popoverOpen ? 'true' : 'false';
    popover.setAttribute('aria-hidden', popoverOpen ? 'false' : 'true');
    trigger.setAttribute('aria-expanded', popoverOpen ? 'true' : 'false');
    if (popoverOpen && needsPopoverPositionFallback) positionFallbackPopover();
    if (!popoverOpen) resetConfirm();
    if (prevOpen !== popoverOpen) {
      if (popoverOpen) onOpen?.();
      playSound(popoverOpen ? 'playOpen' : 'playClose');
    }
    syncThumbLoop();
  }

  function setOpen(nextOpen) {
    if (destroyed) return;
    const wantOpen = Boolean(nextOpen);
    if (supportsNativePopover && popover.isConnected) {
      try {
        const isCurrentlyOpen = popover.matches(':popover-open');
        if (wantOpen && !isCurrentlyOpen) {
          if (needsPopoverPositionFallback) positionFallbackPopover();
          popover.showPopover();
        } else if (!wantOpen && isCurrentlyOpen) {
          popover.hidePopover();
        }
      } catch {}
    }
    syncOpenState(wantOpen);
  }

  if (!supportsInvokerCommands) listen(trigger, 'click', () => setOpen(!popoverOpen));
  if (supportsNativePopover) {
    if (needsPopoverPositionFallback) {
      listen(popover, 'beforetoggle', (e) => { if (!destroyed && e?.newState === 'open') positionFallbackPopover(); });
      if (typeof window !== 'undefined') listen(window, 'resize', () => { if (!destroyed && popoverOpen) positionFallbackPopover(); }, { passive: true });
    }
    listen(popover, 'toggle', (e) => { if (!destroyed) syncOpenState(e?.newState === 'open'); });
  } else {
    listen(document, 'pointerdown', (e) => { if (popoverOpen && !destroyed && !root.contains(e.target)) setOpen(false); });
    listen(document, 'keydown', (e) => {
      if (popoverOpen && !destroyed && e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.focus(); }
    });
  }

  listen(dangerBtn, 'click', () => { dangerBtn.hidden = true; confirmBox.hidden = false; confirmCancelBtn.focus(); });
  listen(confirmCancelBtn, 'click', () => { resetConfirm(); dangerBtn.focus(); });
  listen(confirmYesBtn, 'click', () => { if (destroyed) return; resetConfirm(); setOpen(false); onUninstall?.(); });
  listen(document, 'visibilitychange', syncThumbLoop);
  if (mediaReduce) listen(mediaReduce, 'change', syncThumbLoop);

  renderConfig();
  mountEl.appendChild(root);

  return {
    updateConfig(nextConfig) {
      if (destroyed) return;
      currentConfig = sanitizeConfig({ ...currentConfig, ...(nextConfig || {}) });
      renderConfig();
    },
    open() { setOpen(true); },
    close() { setOpen(false); },
    toggle() {
      const openNow = supportsNativePopover && popover.isConnected ? popover.matches(':popover-open') : popoverOpen;
      setOpen(!openNow);
    },
    isOpen() { return popoverOpen; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopThumbLoop();
      if (supportsNativePopover) {
        try { if (popover.isConnected && popover.matches(':popover-open')) popover.hidePopover(); } catch {}
      }
      while (cleanups.length > 0) cleanups.pop()();
      for (const entry of staticThumbCaches.values()) if (entry?.canvas) entry.canvas.width = entry.canvas.height = 0;
      staticThumbCaches.clear();
      for (const canvas of sceneCanvases.values()) canvas.width = canvas.height = 0;
      sceneCanvases.clear();
      root.remove();
    },
  };
}

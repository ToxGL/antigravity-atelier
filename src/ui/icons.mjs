/**
 * Antigravity Atelier v0.4 — Bespoke Vector Icon Set & Sculpted Logo Mark
 *
 * Pure browser-ready ESM, zero dependencies, zero innerHTML.
 * Every UI glyph is aligned on a 16x16 grid with a 1.38px optical stroke.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const PRIMITIVE_MAP = {
  p: ['path', ['d']],
  l: ['line', ['x1', 'y1', 'x2', 'y2']],
  r: ['rect', ['x', 'y', 'width', 'height', 'rx']],
  c: ['circle', ['cx', 'cy', 'r']],
};

const ICON_SPECS = Object.freeze({
  chat: [['p', 'M2.75 4.6c0-1.02.83-1.85 1.85-1.85h6.8c1.02 0 1.85.83 1.85 1.85v4.8c0 1.02-.83 1.85-1.85 1.85H6.65L3.5 13.45c-.32.22-.75-.01-.75-.4V4.6Z']],
  agent: [['r', 2.25, 2.75, 11.5, 10.5, 2.1], ['p', 'M5.15 6.15 7.25 8 5.15 9.85'], ['l', 8.65, 9.85, 10.85, 9.85]],
  settings: [
    ['l', 2.25, 5.25, 4, 5.25], ['l', 7.3, 5.25, 13.75, 5.25], ['c', 5.65, 5.25, 1.65],
    ['l', 2.25, 10.75, 8.7, 10.75], ['l', 12, 10.75, 13.75, 10.75], ['c', 10.35, 10.75, 1.65],
  ],
  plus: [['l', 8, 3.25, 8, 12.75], ['l', 3.25, 8, 12.75, 8]],
  send: [['l', 8, 12.5, 8, 3.75], ['p', 'M4.35 7.15 8 3.5l3.65 3.65']],
  'chevron-down': [['p', 'M4.25 6.25 8 10l3.75-3.75']],
  'chevron-right': [['p', 'M6.25 4.25 10 8l-3.75 3.75']],
  check: [['p', 'M3.25 8.35 6.35 11.4 12.75 4.75']],
  search: [['c', 7.15, 7.15, 4.4], ['l', 10.3, 10.3, 13.45, 13.45]],
  sidebar: [['r', 2.25, 2.75, 11.5, 10.5, 2.1], ['l', 6.15, 2.75, 6.15, 13.25]],
  revert: [['p', 'M3.25 6.45A5 5 0 1 1 4.25 11.3'], ['p', 'M3.25 3.35v3.1h3.1']],
  thread: [['l', 2.75, 4.75, 13.25, 4.75], ['l', 2.75, 8, 11, 8], ['l', 2.75, 11.25, 8.5, 11.25]],
  folder: [['p', 'M2.25 4.65c0-.86.69-1.55 1.55-1.55h2.55c.42 0 .82.17 1.11.47l.92.93h3.82c.86 0 1.55.69 1.55 1.55v5.3c0 .86-.69 1.55-1.55 1.55H3.8c-.86 0-1.55-.69-1.55-1.55V4.65Z']],
  code: [['p', 'M5.25 4.85 2.25 8l3 3.15'], ['p', 'M10.75 4.85 13.75 8l-3 3.15'], ['l', 9.15, 3.65, 6.85, 12.35]],
  'eye-off': [['p', 'M2.25 8s2.15-3.65 5.75-3.65S13.75 8 13.75 8s-2.15 3.65-5.75 3.65S2.25 8 2.25 8Z'], ['l', 2.75, 13.25, 13.25, 2.75]],
  close: [['l', 4.25, 4.25, 11.75, 11.75], ['l', 11.75, 4.25, 4.25, 11.75]],
  copy: [['r', 5.5, 5.5, 7.75, 7.75, 1.65], ['p', 'M3.9 10.5h-.1c-.86 0-1.55-.69-1.55-1.55V3.8c0-.86.69-1.55 1.55-1.55h5.15c.86 0 1.55.69 1.55 1.55v.1']],
});

export const ICON_NAMES = Object.freeze(Object.keys(ICON_SPECS));

function makeSvgElement(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function createIcon(name, { size = 16, className = 'at-icon', label } = {}) {
  const spec = Object.hasOwn(ICON_SPECS, name) ? ICON_SPECS[name] : ICON_SPECS.thread;
  const svg = makeSvgElement('svg', {
    class: className, width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.38', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': label ? 'false' : 'true', 'data-icon': name,
    ...(label ? { role: 'img', 'aria-label': label } : {}),
  });

  for (const [kind, ...vals] of spec) {
    const [tag, keys] = PRIMITIVE_MAP[kind];
    const attrs = {};
    for (let i = 0; i < keys.length; i += 1) attrs[keys[i]] = vals[i];
    svg.appendChild(makeSvgElement(tag, attrs));
  }
  return svg;
}

export function createLogoMark({ size = 20, className = 'at-logo-svg' } = {}) {
  const svg = makeSvgElement('svg', {
    class: className, width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    'aria-hidden': 'true', 'data-icon': 'antigravity-mark',
  });
  svg.appendChild(makeSvgElement('path', {
    d: 'M3.9 19.15C6.55 11.6 9.65 3.25 12 3.25s5.45 8.35 8.1 15.9c.28.8-.62 1.47-1.45 1-2.2-1.27-4.3-12.9-6.65-12.9s-4.45 11.63-6.65 12.9c-.83.47-1.73-.2-1.45-1Z',
    fill: 'currentColor',
  }));
  svg.appendChild(makeSvgElement('circle', {
    cx: '12', cy: '15.85', r: '2.05', fill: 'var(--at-accent, currentColor)', 'fill-opacity': '0.94',
  }));
  return svg;
}

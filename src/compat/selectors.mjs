/** Antigravity Atelier — Host DOM Selector Contract, Effort Inspector, Agent/PDF/Browser-Hole Helpers. */

const freezeMap = (obj) => {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = Array.isArray(v) ? Object.freeze(v) : v;
  return Object.freeze(out);
};

export const AGENT_LIFECYCLE_SELECTORS = freezeMap({
  stopGeneratingButton: [
    '[data-testid="input-cancel-button"]',
    '.agy-stop-button',
    '[data-testid="composer-stop-button"]',
    '[data-testid="stop-button"]',
    '[data-testid="stop-generating-button"]',
    '[data-testid="cancel-button"]',
    'button[aria-label*="Stop" i]:not([data-testid="subagent-stop"]):not([data-testid="side-question-tab-stop"]):not([aria-label*="Subagent" i]):not([aria-label*="Side Question" i])',
    'button[title*="Stop" i]:not([data-testid="subagent-stop"]):not([data-testid="side-question-tab-stop"]):not([title*="Subagent" i]):not([title*="Side Question" i])'
  ],
  workingIndicator: [
    '[data-testid="working-indicator"]',
    '[data-testid="agent-working"]',
    '[data-testid="thinking-indicator"]',
    '[aria-busy="true"]'
  ],
  approvalAction: [
    '[data-testid="confirm-command-button"]',
    '[data-testid="allow-button"]',
    '[data-testid="approve-button"]',
    '[data-testid="approve-action-button"]',
    '[data-testid="permission-allow-button"]',
    '[data-testid*="approval" i]:not([data-testid*="selector" i]):not([data-testid*="trigger" i]):not([data-testid*="preset" i]):not([aria-haspopup])',
    '[data-testid*="permission-prompt" i]',
    '[data-testid*="permission-request" i]'
  ]
});

export const PDF_VIEWER_SELECTORS = Object.freeze({
  root: '[data-testid="artifact-pdf-view"], .jetski-pdf-viewer-host, .pdf-sdk-root, .pdf-viewer-container',
  embedded: 'embed[type="application/pdf"], object[type="application/pdf"], iframe[src*=".pdf" i]'
});

export const BROWSER_HOLE_SELECTORS = freezeMap({
  holeLeaf: [
    '[data-browser-hole]:not([data-browser-hole="false"])',
    '[data-testid="builtin-browser-placeholder"]',
    '[data-testid="wcv-browser-proxy"]',
    '[data-wcv-proxy="true"]'
  ],
  holeContainer: '[data-side-panel-body], [data-main-content-body], [data-tiling-pane]',
  resizeTriggers: '[data-split-sash], [data-testid="tiling-splitter"]'
});

const CORE_HOST_SELECTORS = freezeMap({
  shell: ['.agy-shell', '[data-testid="agy-shell"]', '[data-testid="app-shell"]', '#root > .flex.h-screen', '#app > div'],
  sidebarSplit: ['[data-testid="sidebar-split"]', '[data-testid="left-sidebar"]', 'aside.agy-sidebar', '.agy-shell > aside'],
  mainContentBody: ['[data-main-content-body]', '[data-testid="main-content-body"]', '[data-testid="workspace-main"]', 'main.agy-main', '.agy-shell main'],
  conversationView: ['[data-testid="conversation-view"]', '[data-testid="cascade-conversation-view"]', '[data-testid="message-list"]', '.agy-conversation-stream'],
  composerBox: ['[data-testid="agent-input-box"]', '[data-testid="composer-box"]', '[data-testid="chat-input-box"]', 'form[data-composer]'],
  composerFooter: ['.agy-composer-footer', '[data-testid="composer-footer"]', '[data-testid="agent-input-footer"]', '[data-testid="agent-input-box"] footer', '.at-composer-footer'],
  modelSelectorTrigger: ['[data-testid="model-selector-trigger"]', '[data-testid="model-picker-trigger"]', 'button[aria-haspopup="listbox"][data-model-trigger]', '[data-testid="composer-footer"] button[aria-haspopup]'],
  modelSelectorPanel: ['[data-testid="model-selector-panel"]', '[data-testid="model-picker-panel"]', '[role="listbox"][data-model-panel]', '[data-radix-popper-content-wrapper] [role="menu"]'],
  effortGroupRow: ['[data-testid="model-selector-effort-group"]', '[data-testid="effort-group-row"]', '[data-effort-group]', '[data-testid="model-selector-panel"] [role="radiogroup"]', '.at-stock-effort-group'],
  effortOption: [
    '[data-testid="model-selector-effort-option"]',
    '[data-testid="effort-option"]',
    '[data-testid="model-selector-panel"] [data-effort-level]',
    '[data-testid="model-selector-effort-group"] button',
    '[data-testid="model-selector-panel"] [role="radio"]',
    '[data-testid="model-selector-panel"] [role="menuitemradio"]'
  ],
  overviewPanelHost: ['[data-testid="overview-panel-host"]', '[data-testid="workspace-overview-panel"]', '.at-overview-host'],
  conversationList: ['[data-testid="conversation-list-sidebar"]', '[data-testid="conversation-list"]', '.at-nav-list', '[data-testid="sidebar-split"] nav', '[data-testid="sidebar-split"] ul'],
  conversationItem: ['[data-testid="conversation-row-sidebar"]', '[data-testid="conversation-item"]', '[data-testid="sidebar-conversation-item"]', '[data-conversation-id]', '.at-nav-item'],
  conversationTitle: ['[data-testid="conversation-title"]', '[data-testid="conversation-row-sidebar"] span.truncate', '.at-nav-label', '.at-conv-title'],
  conversationTime: ['[data-testid="conversation-time"]', '.at-nav-time', '.at-nav-meta', 'time'],
  newChatButton: ['[data-testid="new-chat-button"]', '[data-testid="new-conversation-button"]', '[data-action="new-chat"]', '.at-new-chat-btn']
});

export const HOST_SELECTORS = Object.freeze({ ...CORE_HOST_SELECTORS, ...AGENT_LIFECYCLE_SELECTORS });
export const SELECTORS = HOST_SELECTORS;
export const REQUIRED_SELECTOR_KEYS = Object.freeze(Object.keys(CORE_HOST_SELECTORS));

const EMPTY_TIERS = Object.freeze([]);
const CANONICAL_EFFORT_ORDER = Object.freeze(['low', 'medium', 'high', 'xhigh']);
const INTERACTIVE_OPTION_SEL = '[role="menuitemradio"], [role="menuitem"], [role="radio"], [role="option"], button';
const AUX_TAB_SEL = `[data-testid="subagent-tab-content"], [data-testid="subagent-tab-composer"], [data-side-panel-body], ${PDF_VIEWER_SELECTORS.root}`;
const EFFORT_ATTR_MAP = Object.freeze({
  low: 'low', medium: 'medium', med: 'medium', high: 'high',
  xhigh: 'xhigh', 'extra-high': 'xhigh', extra_high: 'xhigh', extrahigh: 'xhigh', max: 'xhigh'
});
const EFFORT_LABEL_MATCHERS = Object.freeze([
  ['xhigh', /^(?:·\s*)?(?:extra\s*high|x-?high|max(?:imum)?)(?:\s*[✓✔])?$/i],
  ['low', /^(?:·\s*)?low(?:\s*[✓✔])?$/i],
  ['medium', /^(?:·\s*)?med(?:ium)?(?:\s*[✓✔])?$/i],
  ['high', /^(?:·\s*)?high(?:\s*[✓✔])?$/i]
]);
const MODEL_ROW_NOISE_RE = /\b(?:gemini|claude|gpt|opus|sonnet|neon|carbon|hydrogen|orchestrator|usage|upgrade|limit)\b/i;
const APPROVAL_NOISE_TESTID_RE = /(?:selector|trigger|preset|setting|dropdown|toggle)/i;
const APPROVAL_NOISE_LABEL_RE = /\b(?:selector|preset|settings?)\b/i;

const getDocRoot = (doc) => doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
const readAttr = (el, name) => {
  const v = typeof el?.getAttribute === 'function' ? el.getAttribute(name) : null;
  return typeof v === 'string' ? v : '';
};
const collapseText = (raw) => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '');
const hasClosest = (el, sel) => Boolean(typeof el?.closest === 'function' && el.closest(sel));
const isAtelierOwned = (el) => readAttr(el, 'data-ag-atelier-owned') === '1' || hasClosest(el, '[data-ag-atelier-owned="1"]');
const isHiddenByAtelier = (el) => readAttr(el, 'data-ag-atelier-hidden-native') === '1' || hasClosest(el, '[data-ag-atelier-hidden-native="1"]');
const parseCssPx = (raw) => { const n = Number.parseFloat(String(raw || '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const roundCoord = (v) => Math.round(v * 100) / 100;

function getCS(el) {
  if (typeof globalThis.getComputedStyle !== 'function' || typeof globalThis.Element !== 'function' || !(el instanceof globalThis.Element)) {
    return null;
  }
  try { return globalThis.getComputedStyle(el); } catch { return null; }
}

function isStyleHidden(s, computed) {
  if (!s) return false;
  if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return true;
  return computed ? Number.parseFloat(s.opacity) === 0 : (s.opacity === '0' || s.opacity === 0);
}

export function getSelectorTiers(key) {
  return typeof key === 'string' && Object.hasOwn(HOST_SELECTORS, key) ? HOST_SELECTORS[key] : EMPTY_TIERS;
}

export function queryHost(doc, key) {
  const root = getDocRoot(doc);
  if (typeof root?.querySelector !== 'function') return null;
  for (const sel of getSelectorTiers(key)) {
    try {
      const found = root.querySelector(sel);
      if (found) return found;
    } catch {}
  }
  return null;
}

export function queryHostAll(doc, key) {
  const root = getDocRoot(doc);
  if (typeof root?.querySelectorAll !== 'function') return [];
  for (const sel of getSelectorTiers(key)) {
    try {
      const list = root.querySelectorAll(sel);
      if (list && list.length > 0) return list.length === 1 ? [list[0]] : [...new Set(list)];
    } catch {}
  }
  return [];
}

function isElementUnavailable(el) {
  if (!el || el.hidden === true || el.disabled === true) return true;
  if (readAttr(el, 'aria-disabled') === 'true' || readAttr(el, 'aria-hidden') === 'true') return true;
  const dd = readAttr(el, 'data-disabled');
  if (dd !== '' && dd !== 'false') return true;
  if (readAttr(el, 'data-unavailable') === 'true') return true;
  return Boolean(el.style?.display === 'none' && !isHiddenByAtelier(el));
}

function isOptionSelected(el) {
  if (!el) return false;
  if (el.checked === true || el.hasAttribute?.('data-checked')) return true;
  if (['aria-pressed', 'aria-checked', 'aria-selected'].some((a) => readAttr(el, a) === 'true')) return true;
  const ds = readAttr(el, 'data-state');
  const da = readAttr(el, 'data-active');
  if (ds === 'checked' || ds === 'on' || da === 'true' || da === '1') return true;
  return Boolean(el.classList?.contains && ['is-active', 'active', 'is-selected'].some((c) => el.classList.contains(c)));
}

function resolveInteractiveOptionEl(el, panelEl) {
  const hostItem = typeof el?.closest === 'function' ? el.closest(INTERACTIVE_OPTION_SEL) : null;
  if (hostItem && hostItem !== panelEl && (typeof panelEl?.contains !== 'function' || panelEl.contains(hostItem))) {
    return hostItem;
  }
  return el;
}

export function normalizeEffortLevelFromElement(el) {
  if (!el) return null;
  const rawAttr = (readAttr(el, 'data-effort') || readAttr(el, 'data-effort-level') || readAttr(el, 'data-value')).trim().toLowerCase();
  if (Object.hasOwn(EFFORT_ATTR_MAP, rawAttr)) return EFFORT_ATTR_MAP[rawAttr];

  const textLabel = collapseText(el.textContent || '');
  const ariaLabel = collapseText(readAttr(el, 'aria-label'));
  // Never misclassify model picker rows (e.g. "Gemini 4 Neon Extra High") as effort options
  if (MODEL_ROW_NOISE_RE.test(`${ariaLabel} ${textLabel}`.trim())) return null;

  for (const candidate of [textLabel, ariaLabel]) {
    if (!candidate || candidate.length > 28) continue;
    for (const [level, re] of EFFORT_LABEL_MATCHERS) {
      if (re.test(candidate)) return level;
    }
  }
  return null;
}

export function inspectNativeEffortOptions(panelEl) {
  if (!panelEl) return { groupEl: null, options: [], levels: [], activeLevel: null };

  let groupEl = queryHost(panelEl, 'effortGroupRow');
  const rawList = groupEl && groupEl !== panelEl ? queryHostAll(groupEl, 'effortOption') : [];
  let candidates = rawList.length > 0 ? rawList : queryHostAll(panelEl, 'effortOption');
  if (candidates.length === 0 && typeof panelEl.querySelectorAll === 'function') {
    candidates = Array.from(panelEl.querySelectorAll(INTERACTIVE_OPTION_SEL));
  }

  const byLevel = new Map();
  let activeLevel = null;
  for (const rawEl of candidates) {
    const rowEl = resolveInteractiveOptionEl(rawEl, panelEl);
    if (isElementUnavailable(rawEl) || isElementUnavailable(rowEl) || isAtelierOwned(rawEl) || isAtelierOwned(rowEl)) continue;
    const level = normalizeEffortLevelFromElement(rawEl) || (rowEl !== rawEl ? normalizeEffortLevelFromElement(rowEl) : null);
    if (!level) continue;
    const selected = isOptionSelected(rawEl) || (rowEl !== rawEl && isOptionSelected(rowEl));
    if (!byLevel.has(level)) byLevel.set(level, { level, el: rowEl, selected });
    if (selected) activeLevel = level;
  }

  const options = CANONICAL_EFFORT_ORDER.map((lvl) => byLevel.get(lvl)).filter(Boolean);
  const levels = options.map((item) => item.level);

  if (!groupEl && options.length >= 2) {
    const candidateGroup = options[0].el?.closest?.('[role="group"], [role="radiogroup"]');
    if (
      candidateGroup &&
      candidateGroup !== panelEl &&
      (typeof panelEl.contains !== 'function' || panelEl.contains(candidateGroup)) &&
      options.every((opt) => typeof candidateGroup.contains === 'function' && candidateGroup.contains(opt.el))
    ) {
      groupEl = candidateGroup;
    }
  }

  if (activeLevel && !levels.includes(activeLevel)) {
    activeLevel = levels.length > 0 ? levels[levels.length - 1] : null;
  }
  return { groupEl, options, levels, activeLevel };
}

export function findNativeEffortPanel(doc) {
  const root = getDocRoot(doc);
  if (typeof root?.querySelectorAll !== 'function') return null;

  const excludeSel = `[data-ag-atelier-owned="1"], ${PDF_VIEWER_SELECTORS.root}`;
  const menus = root.querySelectorAll('[role="menu"], [role="listbox"], [data-testid="model-selector-panel"]');
  for (let i = menus.length - 1; i >= 0; i -= 1) {
    const m = menus[i];
    if (!m?.isConnected || isElementUnavailable(m) || readAttr(m, 'data-ag-atelier-owned') === '1' || hasClosest(m, excludeSel)) continue;

    const isOuterModelList = MODEL_ROW_NOISE_RE.test(collapseText(m.textContent || ''));
    const nativeInfo = inspectNativeEffortOptions(m);
    if (nativeInfo.levels.length < 2) continue;

    if (!isOuterModelList) return { panelEl: m, isSubmenu: true, nativeInfo };
    if (nativeInfo.groupEl && nativeInfo.groupEl !== m && !MODEL_ROW_NOISE_RE.test(collapseText(nativeInfo.groupEl.textContent || ''))) {
      return { panelEl: m, isSubmenu: false, nativeInfo };
    }
  }
  return null;
}

export function activateNativeEffortOption(level, panelEl) {
  if (!panelEl || typeof level !== 'string') return { activated: false, level: null };
  const { options } = inspectNativeEffortOptions(panelEl);
  const match = options.find((opt) => opt.level === level) || (level === 'xhigh' ? options[options.length - 1] : null);
  if (!match?.el) return { activated: false, level: null };

  const el = match.el;
  const fire = (pointerType, mouseType) => {
    if (typeof el.dispatchEvent !== 'function') return;
    const init = { bubbles: true, cancelable: true, button: 0 };
    if (typeof globalThis.PointerEvent === 'function') el.dispatchEvent(new globalThis.PointerEvent(pointerType, init));
    if (typeof globalThis.MouseEvent === 'function') el.dispatchEvent(new globalThis.MouseEvent(mouseType, init));
  };
  try {
    fire('pointerdown', 'mousedown');
    el.click?.();
    fire('pointerup', 'mouseup');
    return { activated: true, level: match.level };
  } catch {
    return { activated: false, level: null };
  }
}

function isStopButtonCandidate(el) {
  const testid = readAttr(el, 'data-testid').toLowerCase();
  if (testid === 'subagent-stop' || testid === 'side-question-tab-stop') return false;
  if (/\b(?:subagent|side\s*question)\b/i.test(`${readAttr(el, 'aria-label')} ${readAttr(el, 'title')}`)) return false;
  if (hasClosest(el, '[data-testid="subagent-node"]')) return false;
  if (hasClosest(el, '[data-testid="agent-response"]') && !hasClosest(el, '[data-testid="agent-input-box"], [data-testid="composer-box"]')) {
    return false;
  }
  return true;
}

function isApprovalCandidate(el) {
  const hasPopup = readAttr(el, 'aria-haspopup').trim().toLowerCase();
  if (hasPopup && hasPopup !== 'false') return false;
  const testid = readAttr(el, 'data-testid');
  if (testid && APPROVAL_NOISE_TESTID_RE.test(testid)) return false;
  const label = `${readAttr(el, 'aria-label')} ${readAttr(el, 'title')}`.trim();
  if (label && APPROVAL_NOISE_LABEL_RE.test(label)) return false;
  return !hasClosest(el, '.agy-composer-footer, [data-testid="composer-footer"]');
}

function isBrowserHoleElementVisible(el) {
  if (!el || el.isConnected === false || el.hidden === true || readAttr(el, 'aria-hidden') === 'true') return false;
  return !isStyleHidden(el.style, false) && !isStyleHidden(getCS(el), true);
}

function isVisibleLifecycleElement(el) {
  if (!el || el.isConnected === false || isAtelierOwned(el)) return false;
  if (el.hidden === true || el.disabled === true) return false;
  if (readAttr(el, 'aria-hidden') === 'true' || readAttr(el, 'aria-disabled') === 'true') return false;
  if (hasClosest(el, '[hidden], [aria-hidden="true"]') || isStyleHidden(el.style, false)) return false;

  let computedPosition = '';
  let cur = el;
  for (let depth = 0; depth < 4 && cur; depth += 1) {
    const cs = getCS(cur);
    if (!cs) break;
    if (isStyleHidden(cs, true)) return false;
    if (depth === 0) computedPosition = cs.position || '';
    cur = cur.parentElement;
  }

  let hasRect = false;
  let rectVisible = false;
  if (typeof el.getBoundingClientRect === 'function') {
    hasRect = true;
    try {
      const r = el.getBoundingClientRect();
      rectVisible = Boolean(r && r.width > 0 && r.height > 0);
    } catch {}
    if (!rectVisible) return false;
  }

  if ('offsetParent' in el) {
    if (el.offsetParent !== null) return true;
    return Boolean(((el.style?.position === 'fixed') || computedPosition === 'fixed') && rectVisible);
  }
  return hasRect && rectVisible;
}

function resolveActiveConversationScopes(doc) {
  const composers = queryHostAll(doc, 'composerBox');
  const mainComposer = composers.find((el) => !hasClosest(el, AUX_TAB_SEL)) || composers[0] || null;
  const scopes = [];

  for (const el of [queryHost(doc, 'mainContentBody'), queryHost(doc, 'conversationView'), mainComposer]) {
    if (typeof el?.querySelectorAll !== 'function' || hasClosest(el, AUX_TAB_SEL)) continue;
    if (scopes.some((s) => s === el || s.contains?.(el))) continue;
    scopes.push(el);
  }

  if (scopes.length === 0 && typeof doc.querySelectorAll === 'function' && !findVisiblePdfViewer(doc)) {
    scopes.push(doc);
  }
  return scopes;
}

function hasVisibleMatch(scopes, tiers, predicate = null) {
  const match = (node) => isVisibleLifecycleElement(node) && (!predicate || predicate(node));
  for (const scope of scopes) {
    if (!scope) continue;
    for (const sel of tiers) {
      try {
        if (scope.matches?.(sel) && match(scope)) return true;
        if (typeof scope.querySelectorAll === 'function') {
          for (const node of scope.querySelectorAll(sel) || []) {
            if (match(node)) return true;
          }
        }
      } catch {}
    }
  }
  return false;
}

export function detectAgentDomState(doc) {
  const root = getDocRoot(doc);
  if (!root || (typeof root.querySelectorAll !== 'function' && typeof root.querySelector !== 'function')) {
    return { busy: false, awaitingApproval: false };
  }
  const scopes = resolveActiveConversationScopes(root);
  return {
    busy:
      hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.stopGeneratingButton, isStopButtonCandidate) ||
      hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.workingIndicator),
    awaitingApproval: hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.approvalAction, isApprovalCandidate)
  };
}

export function hasActiveBrowserHoleFlag(doc) {
  const root = getDocRoot(doc);
  if (!root) return false;
  return [root.documentElement, root.body].some(
    (el) => el && (readAttr(el, 'data-has-browser-hole') === 'true' || readAttr(el, 'data-has-drawer-browser-hole') === 'true')
  );
}

function resolveHoleCornerRadii(el, holeRect, width, height) {
  const cs = getCS(el);
  let tl = parseCssPx(cs?.borderTopLeftRadius);
  let tr = parseCssPx(cs?.borderTopRightRadius);
  let br = parseCssPx(cs?.borderBottomRightRadius);
  let bl = parseCssPx(cs?.borderBottomLeftRadius);

  const card = cs && typeof el.closest === 'function' ? el.closest(BROWSER_HOLE_SELECTORS.holeContainer) : null;
  if (card && card !== el && typeof card.getBoundingClientRect === 'function') {
    try {
      const cr = card.getBoundingClientRect();
      const ccs = getCS(card);
      if (cr && ccs) {
        const t = Math.abs(holeRect.top - cr.top) <= 2;
        const r = Math.abs(holeRect.right - cr.right) <= 2;
        const b = Math.abs(holeRect.bottom - cr.bottom) <= 2;
        const l = Math.abs(holeRect.left - cr.left) <= 2;
        if (t && l) tl = Math.max(tl, parseCssPx(ccs.borderTopLeftRadius));
        if (t && r) tr = Math.max(tr, parseCssPx(ccs.borderTopRightRadius));
        if (b && r) br = Math.max(br, parseCssPx(ccs.borderBottomRightRadius));
        if (b && l) bl = Math.max(bl, parseCssPx(ccs.borderBottomLeftRadius));
      }
    } catch {}
  }

  const maxR = Math.max(0, Math.min(width / 2, height / 2));
  return {
    tl: roundCoord(Math.min(tl, maxR)),
    tr: roundCoord(Math.min(tr, maxR)),
    br: roundCoord(Math.min(br, maxR)),
    bl: roundCoord(Math.min(bl, maxR))
  };
}

export function findVisiblePdfViewer(doc) {
  const root = getDocRoot(doc);
  if (typeof root?.querySelectorAll !== 'function') return null;

  const vw = typeof globalThis.window !== 'undefined' && Number.isFinite(globalThis.window.innerWidth) && globalThis.window.innerWidth > 0 ? globalThis.window.innerWidth : 0;
  const vh = typeof globalThis.window !== 'undefined' && Number.isFinite(globalThis.window.innerHeight) && globalThis.window.innerHeight > 0 ? globalThis.window.innerHeight : 0;

  for (const sel of [PDF_VIEWER_SELECTORS.root, PDF_VIEWER_SELECTORS.embedded]) {
    let nodes;
    try { nodes = root.querySelectorAll(sel); } catch { continue; }
    for (const el of nodes) {
      if (!isBrowserHoleElementVisible(el)) continue;
      if (hasClosest(el, '[data-side-panel-open="false"], [hidden], [aria-hidden="true"]')) continue;
      if (hasClosest(el, '[data-side-panel-open="true"]')) return el;
      if (typeof el.getBoundingClientRect !== 'function') return el;
      try {
        const r = el.getBoundingClientRect();
        if (!r || r.width < 24 || r.height < 24) continue;
        if (vw > 0 && vh > 0) {
          const left = Number.isFinite(r.left) ? r.left : 0;
          const top = Number.isFinite(r.top) ? r.top : 0;
          const right = Number.isFinite(r.right) ? r.right : left + r.width;
          const bottom = Number.isFinite(r.bottom) ? r.bottom : top + r.height;
          if (right <= 0 || bottom <= 0 || left >= vw || top >= vh) continue;
        }
        return el;
      } catch {}
    }
  }
  return null;
}

export function collectBrowserHoleRects(doc, layerRect) {
  const root = getDocRoot(doc);
  if (typeof root?.querySelectorAll !== 'function') return { active: false, holes: [], elements: [] };

  const hasFlag = hasActiveBrowserHoleFlag(root);
  const layerL = Number.isFinite(layerRect?.left) ? layerRect.left : 0;
  const layerT = Number.isFinite(layerRect?.top) ? layerRect.top : 0;
  const layerW = Number.isFinite(layerRect?.width) ? layerRect.width : 0;
  const layerH = Number.isFinite(layerRect?.height) ? layerRect.height : 0;
  if (layerW < 2 || layerH < 2) return { active: hasFlag, holes: [], elements: [] };

  const seenNodes = new Set();
  const candidates = [];
  for (const sel of BROWSER_HOLE_SELECTORS.holeLeaf) {
    try {
      for (const el of root.querySelectorAll(sel)) {
        if (el && !seenNodes.has(el)) { seenNodes.add(el); candidates.push(el); }
      }
    } catch {}
  }

  const holes = [];
  const elements = [];
  const appendRectForEl = (el) => {
    if (!isBrowserHoleElementVisible(el) || typeof el.getBoundingClientRect !== 'function') return;
    let raw;
    try { raw = el.getBoundingClientRect(); } catch { return; }
    if (!raw || raw.width < 2 || raw.height < 2) return;

    const left = Math.max(0, Math.min(layerW, raw.left - layerL));
    const top = Math.max(0, Math.min(layerH, raw.top - layerT));
    const width = Math.max(0, Math.min(layerW, raw.right - layerL)) - left;
    const height = Math.max(0, Math.min(layerH, raw.bottom - layerT)) - top;
    if (width < 2 || height < 2) return;

    const next = { x: roundCoord(left), y: roundCoord(top), width: roundCoord(width), height: roundCoord(height), ...resolveHoleCornerRadii(el, raw, width, height) };
    elements.push(el);

    const dup = holes.find((c) => Math.abs(c.x - next.x) <= 1.5 && Math.abs(c.y - next.y) <= 1.5 && Math.abs(c.width - next.width) <= 1.5 && Math.abs(c.height - next.height) <= 1.5);
    if (dup) {
      dup.tl = Math.max(dup.tl, next.tl); dup.tr = Math.max(dup.tr, next.tr);
      dup.br = Math.max(dup.br, next.br); dup.bl = Math.max(dup.bl, next.bl);
      return;
    }
    holes.push(next);
  };

  for (const el of candidates) appendRectForEl(el);

  // Fallback: locate deepest [data-has-browser-hole="true"] leaf nodes inside panes if placeholder testids changed
  if (hasFlag && holes.length === 0) {
    try {
      for (const el of root.querySelectorAll('[data-has-browser-hole="true"]')) {
        if (!el || el === root.documentElement || el === root.body) continue;
        if (el.classList && ['agy-shell', 'agy-inset-shell', 'agy-sheet'].some((c) => el.classList.contains(c))) continue;
        if (el.querySelector?.('[data-has-browser-hole="true"]')) continue;
        appendRectForEl(el);
      }
    } catch {}
  }

  return { active: hasFlag || holes.length > 0, holes, elements };
}

export function buildRoundedRectPath(rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return '';
  const x = roundCoord(rect.x), y = roundCoord(rect.y);
  const x2 = roundCoord(rect.x + rect.width), y2 = roundCoord(rect.y + rect.height);
  const maxR = Math.max(0, Math.min(rect.width / 2, rect.height / 2));
  const clampR = (v) => roundCoord(Math.max(0, Math.min(v || 0, maxR)));
  const tl = clampR(rect.tl), tr = clampR(rect.tr), br = clampR(rect.br), bl = clampR(rect.bl);
  if (!tl && !tr && !br && !bl) return `M${x} ${y}H${x2}V${y2}H${x}Z`;

  return [
    `M${roundCoord(x + tl)} ${y}H${roundCoord(x2 - tr)}`,
    tr ? `A${tr} ${tr} 0 0 1 ${x2} ${roundCoord(y + tr)}` : '',
    `V${roundCoord(y2 - br)}`,
    br ? `A${br} ${br} 0 0 1 ${roundCoord(x2 - br)} ${y2}` : '',
    `H${roundCoord(x + bl)}`,
    bl ? `A${bl} ${bl} 0 0 1 ${x} ${roundCoord(y2 - bl)}` : '',
    `V${roundCoord(y + tl)}`,
    tl ? `A${tl} ${tl} 0 0 1 ${roundCoord(x + tl)} ${y}` : '',
    'Z'
  ].join('');
}

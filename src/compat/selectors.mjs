/**
 * Antigravity Atelier — Centralized Host DOM Selector Contract &
 * Native Effort Inspector/Activator
 *
 * Pure DOM selector definitions with primary + fallback tiers for both the
 * live Antigravity Desktop App renderer and the Interactive Visual Workbench.
 * Zero RPC, zero DB reads, zero React Fiber access, zero Node built-in imports.
 */

export const AGENT_LIFECYCLE_SELECTORS = Object.freeze({
  stopGeneratingButton: Object.freeze([
    '[data-testid="input-cancel-button"]',
    '.agy-stop-button',
    '[data-testid="composer-stop-button"]',
    '[data-testid="stop-button"]',
    '[data-testid="stop-generating-button"]',
    '[data-testid="cancel-button"]',
    'button[aria-label*="Stop" i]:not([data-testid="subagent-stop"]):not([data-testid="side-question-tab-stop"]):not([aria-label*="Subagent" i]):not([aria-label*="Side Question" i])',
    'button[title*="Stop" i]:not([data-testid="subagent-stop"]):not([data-testid="side-question-tab-stop"]):not([title*="Subagent" i]):not([title*="Side Question" i])'
  ]),
  workingIndicator: Object.freeze([
    '[data-testid="working-indicator"]',
    '[data-testid="agent-working"]',
    '[data-testid="thinking-indicator"]',
    '[aria-busy="true"]'
  ]),
  approvalAction: Object.freeze([
    '[data-testid="confirm-command-button"]',
    '[data-testid="allow-button"]',
    '[data-testid="approve-button"]',
    '[data-testid="approve-action-button"]',
    '[data-testid="permission-allow-button"]',
    '[data-testid*="approval" i]:not([data-testid*="selector" i]):not([data-testid*="trigger" i]):not([data-testid*="preset" i]):not([aria-haspopup])',
    '[data-testid*="permission-prompt" i]',
    '[data-testid*="permission-request" i]'
  ])
});

export const PDF_VIEWER_SELECTORS = Object.freeze({
  root: '[data-testid="artifact-pdf-view"], .jetski-pdf-viewer-host, .pdf-sdk-root, .pdf-viewer-container',
  embedded: 'embed[type="application/pdf"], object[type="application/pdf"], iframe[src*=".pdf" i]'
});

export const BROWSER_HOLE_SELECTORS = Object.freeze({
  holeLeaf: Object.freeze([
    '[data-browser-hole]:not([data-browser-hole="false"])',
    '[data-testid="builtin-browser-placeholder"]',
    '[data-testid="wcv-browser-proxy"]',
    '[data-wcv-proxy="true"]'
  ]),
  holeContainer: '[data-side-panel-body], [data-main-content-body], [data-tiling-pane]',
  resizeTriggers: '[data-split-sash], [data-testid="tiling-splitter"]'
});

export const HOST_SELECTORS = Object.freeze({
  shell: Object.freeze([
    '.agy-shell',
    '[data-testid="agy-shell"]',
    '[data-testid="app-shell"]',
    '#root > .flex.h-screen',
    '#app > div'
  ]),
  sidebarSplit: Object.freeze([
    '[data-testid="sidebar-split"]',
    '[data-testid="left-sidebar"]',
    'aside.agy-sidebar',
    '.agy-shell > aside'
  ]),
  mainContentBody: Object.freeze([
    '[data-main-content-body]',
    '[data-testid="main-content-body"]',
    '[data-testid="workspace-main"]',
    'main.agy-main',
    '.agy-shell main'
  ]),
  conversationView: Object.freeze([
    '[data-testid="conversation-view"]',
    '[data-testid="cascade-conversation-view"]',
    '[data-testid="message-list"]',
    '.agy-conversation-stream'
  ]),
  composerBox: Object.freeze([
    '[data-testid="agent-input-box"]',
    '[data-testid="composer-box"]',
    '[data-testid="chat-input-box"]',
    'form[data-composer]'
  ]),
  composerFooter: Object.freeze([
    '.agy-composer-footer',
    '[data-testid="composer-footer"]',
    '[data-testid="agent-input-footer"]',
    '[data-testid="agent-input-box"] footer',
    '.at-composer-footer'
  ]),
  modelSelectorTrigger: Object.freeze([
    '[data-testid="model-selector-trigger"]',
    '[data-testid="model-picker-trigger"]',
    'button[aria-haspopup="listbox"][data-model-trigger]',
    '[data-testid="composer-footer"] button[aria-haspopup]'
  ]),
  modelSelectorPanel: Object.freeze([
    '[data-testid="model-selector-panel"]',
    '[data-testid="model-picker-panel"]',
    '[role="listbox"][data-model-panel]',
    '[data-radix-popper-content-wrapper] [role="menu"]'
  ]),
  effortGroupRow: Object.freeze([
    '[data-testid="model-selector-effort-group"]',
    '[data-testid="effort-group-row"]',
    '[data-effort-group]',
    '[data-testid="model-selector-panel"] [role="radiogroup"]',
    '.at-stock-effort-group'
  ]),
  effortOption: Object.freeze([
    '[data-testid="model-selector-effort-option"]',
    '[data-testid="effort-option"]',
    '[data-testid="model-selector-panel"] [data-effort-level]',
    '[data-testid="model-selector-effort-group"] button',
    '[data-testid="model-selector-panel"] [role="radio"]',
    '[data-testid="model-selector-panel"] [role="menuitemradio"]'
  ]),
  overviewPanelHost: Object.freeze([
    '[data-testid="overview-panel-host"]',
    '[data-testid="workspace-overview-panel"]',
    '.at-overview-host'
  ]),
  conversationList: Object.freeze([
    '[data-testid="conversation-list-sidebar"]',
    '[data-testid="conversation-list"]',
    '.at-nav-list',
    '[data-testid="sidebar-split"] nav',
    '[data-testid="sidebar-split"] ul'
  ]),
  conversationItem: Object.freeze([
    '[data-testid="conversation-row-sidebar"]',
    '[data-testid="conversation-item"]',
    '[data-testid="sidebar-conversation-item"]',
    '[data-conversation-id]',
    '.at-nav-item'
  ]),
  conversationTitle: Object.freeze([
    '[data-testid="conversation-title"]',
    '[data-testid="conversation-row-sidebar"] span.truncate',
    '.at-nav-label',
    '.at-conv-title'
  ]),
  conversationTime: Object.freeze([
    '[data-testid="conversation-time"]',
    '.at-nav-time',
    '.at-nav-meta',
    'time'
  ]),
  newChatButton: Object.freeze([
    '[data-testid="new-chat-button"]',
    '[data-testid="new-conversation-button"]',
    '[data-action="new-chat"]',
    '.at-new-chat-btn'
  ]),
  stopGeneratingButton: AGENT_LIFECYCLE_SELECTORS.stopGeneratingButton,
  workingIndicator: AGENT_LIFECYCLE_SELECTORS.workingIndicator,
  approvalAction: AGENT_LIFECYCLE_SELECTORS.approvalAction
});

export const SELECTORS = HOST_SELECTORS;
export const REQUIRED_SELECTOR_KEYS = Object.freeze([
  'shell',
  'sidebarSplit',
  'mainContentBody',
  'conversationView',
  'composerBox',
  'composerFooter',
  'modelSelectorTrigger',
  'modelSelectorPanel',
  'effortGroupRow',
  'effortOption',
  'overviewPanelHost',
  'conversationList',
  'conversationItem',
  'conversationTitle',
  'conversationTime',
  'newChatButton'
]);

const CANONICAL_EFFORT_ORDER = Object.freeze(['low', 'medium', 'high', 'xhigh']);

const EFFORT_LABEL_MATCHERS = Object.freeze([
  ['xhigh', /^(?:·\s*)?(?:extra\s*high|x-?high|max(?:imum)?)(?:\s*[✓✔])?$/i],
  ['low', /^(?:·\s*)?low(?:\s*[✓✔])?$/i],
  ['medium', /^(?:·\s*)?med(?:ium)?(?:\s*[✓✔])?$/i],
  ['high', /^(?:·\s*)?high(?:\s*[✓✔])?$/i]
]);

const MODEL_ROW_NOISE_RE = /\b(?:gemini|claude|gpt|opus|sonnet|neon|carbon|hydrogen|orchestrator|usage|upgrade|limit)\b/i;

export function getSelectorTiers(key) {
  if (typeof key !== 'string' || !Object.hasOwn(HOST_SELECTORS, key)) {
    return Object.freeze([]);
  }
  return HOST_SELECTORS[key];
}

export function queryHost(doc, key) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || typeof root.querySelector !== 'function') {
    return null;
  }

  const tiers = getSelectorTiers(key);
  for (let i = 0; i < tiers.length; i += 1) {
    try {
      const found = root.querySelector(tiers[i]);
      if (found) {
        return found;
      }
    } catch {
      // Ignore unsupported CSS selector syntax in older host environments.
    }
  }
  return null;
}

export function queryHostAll(doc, key) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || typeof root.querySelectorAll !== 'function') {
    return [];
  }

  const tiers = getSelectorTiers(key);
  for (let i = 0; i < tiers.length; i += 1) {
    try {
      const nodeList = root.querySelectorAll(tiers[i]);
      if (nodeList && nodeList.length > 0) {
        if (nodeList.length === 1) {
          return [nodeList[0]];
        }
        const unique = [];
        const seen = new Set();
        for (let j = 0; j < nodeList.length; j += 1) {
          const item = nodeList[j];
          if (!seen.has(item)) {
            seen.add(item);
            unique.push(item);
          }
        }
        return unique;
      }
    } catch {
      // Ignore unsupported CSS selector syntax in older host environments.
    }
  }
  return [];
}

function readAttr(el, name) {
  if (!el || typeof el.getAttribute !== 'function') {
    return '';
  }
  const val = el.getAttribute(name);
  return typeof val === 'string' ? val : '';
}

function collapseText(raw) {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
}

function isHiddenByAtelier(el) {
  if (!el) return false;
  if (readAttr(el, 'data-ag-atelier-hidden-native') === '1') return true;
  if (typeof el.closest === 'function' && el.closest('[data-ag-atelier-hidden-native="1"]')) {
    return true;
  }
  return false;
}

function isElementUnavailable(el) {
  if (!el) return true;
  if (el.hidden === true || el.disabled === true) return true;
  if (readAttr(el, 'aria-disabled') === 'true' || readAttr(el, 'aria-hidden') === 'true') return true;
  if (readAttr(el, 'data-disabled') !== '' && readAttr(el, 'data-disabled') !== 'false') return true;
  if (readAttr(el, 'data-unavailable') === 'true') return true;
  if (el.style && el.style.display === 'none' && !isHiddenByAtelier(el)) {
    return true;
  }
  return false;
}

function isOptionSelected(el) {
  if (!el) return false;
  if (el.checked === true) return true;
  if (readAttr(el, 'aria-pressed') === 'true') return true;
  if (readAttr(el, 'aria-checked') === 'true') return true;
  if (readAttr(el, 'aria-selected') === 'true') return true;
  if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-checked')) return true;
  if (readAttr(el, 'data-state') === 'checked' || readAttr(el, 'data-state') === 'on') return true;
  if (readAttr(el, 'data-active') === 'true' || readAttr(el, 'data-active') === '1') return true;
  if (el.classList && typeof el.classList.contains === 'function') {
    if (el.classList.contains('is-active') || el.classList.contains('active') || el.classList.contains('is-selected')) {
      return true;
    }
  }
  return false;
}

function resolveInteractiveOptionEl(el, panelEl) {
  if (!el || typeof el.closest !== 'function') return el;
  const hostItem = el.closest('[role="menuitemradio"], [role="menuitem"], [role="radio"], [role="option"], button');
  if (hostItem && hostItem !== panelEl) {
    if (!panelEl || typeof panelEl.contains !== 'function' || panelEl.contains(hostItem)) {
      return hostItem;
    }
  }
  return el;
}

export function normalizeEffortLevelFromElement(el) {
  if (!el) return null;
  const rawAttr = (
    readAttr(el, 'data-effort') ||
    readAttr(el, 'data-effort-level') ||
    readAttr(el, 'data-value') ||
    ''
  ).trim().toLowerCase();

  if (rawAttr === 'low' || rawAttr === 'medium' || rawAttr === 'high' || rawAttr === 'xhigh') {
    return rawAttr;
  }
  if (rawAttr === 'extra-high' || rawAttr === 'extra_high' || rawAttr === 'extrahigh' || rawAttr === 'max') {
    return 'xhigh';
  }
  if (rawAttr === 'med') return 'medium';

  const textLabel = collapseText(el.textContent || '');
  const ariaLabel = collapseText(readAttr(el, 'aria-label'));
  const combined = `${ariaLabel} ${textLabel}`.trim();
  // Never misclassify a model picker row (e.g. "Gemini 4 Neon Extra High") as a standalone effort option
  if (MODEL_ROW_NOISE_RE.test(combined)) {
    return null;
  }

  for (const candidate of [textLabel, ariaLabel]) {
    if (!candidate || candidate.length > 28) continue;
    for (const [level, re] of EFFORT_LABEL_MATCHERS) {
      if (re.test(candidate)) return level;
    }
  }
  return null;
}

/**
 * Inspects a host model selector panel and returns the REAL, enabled native
 * effort options currently offered by the active model.
 *
 * @param {Element | Document | null | undefined} panelEl
 * @returns {{
 *   groupEl: Element | null,
 *   options: Array<{ level: string, el: Element, selected: boolean }>,
 *   levels: string[],
 *   activeLevel: string | null
 * }}
 */
export function inspectNativeEffortOptions(panelEl) {
  if (!panelEl) {
    return { groupEl: null, options: [], levels: [], activeLevel: null };
  }

  let groupEl = queryHost(panelEl, 'effortGroupRow');
  const rawList =
    (groupEl && groupEl !== panelEl ? queryHostAll(groupEl, 'effortOption') : []) || [];
  let candidates = rawList.length > 0 ? rawList : queryHostAll(panelEl, 'effortOption');

  if (candidates.length === 0 && typeof panelEl.querySelectorAll === 'function') {
    candidates = Array.from(
      panelEl.querySelectorAll('[role="menuitemradio"], [role="menuitem"], [role="radio"], [role="option"], button')
    );
  }

  const byLevel = new Map();
  let activeLevel = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const rawEl = candidates[i];
    const rowEl = resolveInteractiveOptionEl(rawEl, panelEl);
    if (isElementUnavailable(rawEl) || isElementUnavailable(rowEl)) continue;
    // Never inspect Atelier-owned slider buttons as native host controls
    if (readAttr(rawEl, 'data-ag-atelier-owned') === '1' || readAttr(rowEl, 'data-ag-atelier-owned') === '1') continue;
    if (typeof rawEl.closest === 'function' && rawEl.closest('[data-ag-atelier-owned="1"]')) continue;

    const level = normalizeEffortLevelFromElement(rawEl) || (rowEl !== rawEl ? normalizeEffortLevelFromElement(rowEl) : null);
    if (!level) continue;

    const selected = isOptionSelected(rawEl) || (rowEl !== rawEl && isOptionSelected(rowEl));
    if (!byLevel.has(level)) {
      byLevel.set(level, { level, el: rowEl, selected });
    }
    if (selected) {
      activeLevel = level;
    }
  }

  const options = [];
  for (const lvl of CANONICAL_EFFORT_ORDER) {
    const entry = byLevel.get(lvl);
    if (entry) options.push(entry);
  }
  const levels = options.map((item) => item.level);

  if (!groupEl && options.length >= 2 && typeof options[0].el?.closest === 'function') {
    const candidateGroup = options[0].el.closest('[role="group"], [role="radiogroup"]');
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

/**
 * Finds the active effort-bearing host panel: prefers a standalone native
 * "Thinking effort" submenu (as used in Live Antigravity) over the outer model
 * panel so model rows are never overlapped or replaced.
 *
 * @param {Document | null | undefined} doc
 * @returns {{
 *   panelEl: Element,
 *   isSubmenu: boolean,
 *   nativeInfo: ReturnType<typeof inspectNativeEffortOptions>
 * } | null}
 */
export function findNativeEffortPanel(doc) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || typeof root.querySelectorAll !== 'function') {
    return null;
  }

  const menus = root.querySelectorAll('[role="menu"], [role="listbox"], [data-testid="model-selector-panel"]');
  for (let i = menus.length - 1; i >= 0; i -= 1) {
    const m = menus[i];
    if (!m || !m.isConnected || isElementUnavailable(m)) continue;
    if (readAttr(m, 'data-ag-atelier-owned') === '1') continue;
    if (typeof m.closest === 'function' && m.closest('[data-ag-atelier-owned="1"], [data-testid="artifact-pdf-view"], .jetski-pdf-viewer-host, .pdf-sdk-root, .pdf-viewer-container')) continue;

    const menuText = collapseText(m.textContent || '');
    const isOuterModelList = MODEL_ROW_NOISE_RE.test(menuText);
    const nativeInfo = inspectNativeEffortOptions(m);
    if (nativeInfo.levels.length < 2) continue;

    if (!isOuterModelList) {
      return { panelEl: m, isSubmenu: true, nativeInfo };
    }
    if (
      nativeInfo.groupEl &&
      nativeInfo.groupEl !== m &&
      !MODEL_ROW_NOISE_RE.test(collapseText(nativeInfo.groupEl.textContent || ''))
    ) {
      return { panelEl: m, isSubmenu: false, nativeInfo };
    }
  }

  return null;
}

/**
 * Activates the real native host effort option matching `level` via genuine DOM
 * events + `.click()`, ensuring React, Radix UI, and vanilla controls respond.
 *
 * @param {string} level
 * @param {Element | Document | null | undefined} panelEl
 * @returns {{ activated: boolean, level: string | null }}
 */
export function activateNativeEffortOption(level, panelEl) {
  if (!panelEl || typeof level !== 'string') {
    return { activated: false, level: null };
  }
  const info = inspectNativeEffortOptions(panelEl);
  if (info.options.length === 0) {
    return { activated: false, level: null };
  }

  const match =
    info.options.find((opt) => opt.level === level) ||
    (level === 'xhigh' ? info.options[info.options.length - 1] : null);

  if (!match || !match.el) {
    return { activated: false, level: null };
  }

  const el = match.el;
  try {
    if (typeof el.dispatchEvent === 'function') {
      if (typeof globalThis.PointerEvent === 'function') {
        el.dispatchEvent(new globalThis.PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
      }
      if (typeof globalThis.MouseEvent === 'function') {
        el.dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
      }
    }
    if (typeof el.click === 'function') {
      el.click();
    }
    if (typeof el.dispatchEvent === 'function') {
      if (typeof globalThis.PointerEvent === 'function') {
        el.dispatchEvent(new globalThis.PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0 }));
      }
      if (typeof globalThis.MouseEvent === 'function') {
        el.dispatchEvent(new globalThis.MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
      }
    }
    return { activated: true, level: match.level };
  } catch {
    return { activated: false, level: null };
  }
}

const APPROVAL_NOISE_TESTID_RE = /(?:selector|trigger|preset|setting|dropdown|toggle)/i;
const APPROVAL_NOISE_LABEL_RE = /\b(?:selector|preset|settings?)\b/i;

function isStopButtonCandidate(el) {
  const testid = readAttr(el, 'data-testid').toLowerCase();
  if (testid === 'subagent-stop' || testid === 'side-question-tab-stop') return false;
  const label = `${readAttr(el, 'aria-label')} ${readAttr(el, 'title')}`;
  if (/\b(?:subagent|side\s*question)\b/i.test(label)) return false;
  if (typeof el.closest === 'function') {
    if (el.closest('[data-testid="subagent-node"]')) return false;
    if (
      el.closest('[data-testid="agent-response"]') &&
      !el.closest('[data-testid="agent-input-box"], [data-testid="composer-box"]')
    ) {
      return false;
    }
  }
  return true;
}

function isApprovalCandidate(el) {
  const hasPopup = readAttr(el, 'aria-haspopup').trim().toLowerCase();
  if (hasPopup && hasPopup !== 'false') return false;
  const testid = readAttr(el, 'data-testid');
  if (testid && APPROVAL_NOISE_TESTID_RE.test(testid)) return false;
  const label = `${readAttr(el, 'aria-label')} ${readAttr(el, 'title')}`;
  if (label.trim() && APPROVAL_NOISE_LABEL_RE.test(label)) return false;
  if (typeof el.closest === 'function' && el.closest('.agy-composer-footer, [data-testid="composer-footer"]')) {
    return false;
  }
  return true;
}

function isVisibleLifecycleElement(el) {
  if (!el) return false;
  if (el.isConnected === false) return false;
  if (readAttr(el, 'data-ag-atelier-owned') === '1') return false;
  if (typeof el.closest === 'function' && el.closest('[data-ag-atelier-owned="1"]')) return false;
  if (el.hidden === true || el.disabled === true) return false;
  if (readAttr(el, 'aria-hidden') === 'true' || readAttr(el, 'aria-disabled') === 'true') return false;
  if (typeof el.closest === 'function' && el.closest('[hidden], [aria-hidden="true"]')) return false;

  if (el.style) {
    if (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.visibility === 'collapse') {
      return false;
    }
    if (el.style.opacity === '0' || el.style.opacity === 0) {
      return false;
    }
  }

  let computedPosition = '';
  if (
    typeof globalThis.getComputedStyle === 'function' &&
    typeof globalThis.Element === 'function' &&
    el instanceof globalThis.Element
  ) {
    try {
      let cur = el;
      for (let depth = 0; depth < 4 && cur instanceof globalThis.Element; depth += 1) {
        const cs = globalThis.getComputedStyle(cur);
        if (cs) {
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') {
            return false;
          }
          if (Number.parseFloat(cs.opacity) === 0) {
            return false;
          }
          if (depth === 0) {
            computedPosition = cs.position || '';
          }
        }
        cur = cur.parentElement;
      }
    } catch {}
  }

  let hasRect = false;
  let rectVisible = false;
  if (typeof el.getBoundingClientRect === 'function') {
    hasRect = true;
    try {
      const rect = el.getBoundingClientRect();
      rectVisible = Boolean(rect && rect.width > 0 && rect.height > 0);
    } catch {
      rectVisible = false;
    }
    if (!rectVisible) return false;
  }

  if ('offsetParent' in el) {
    if (el.offsetParent !== null) return true;
    const isFixed =
      (el.style && el.style.position === 'fixed') ||
      computedPosition === 'fixed';
    return Boolean(isFixed && rectVisible);
  }

  return hasRect ? rectVisible : false;
}

function isInsideAuxiliaryTab(el) {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest('[data-testid="subagent-tab-content"], [data-testid="subagent-tab-composer"], [data-side-panel-body], [data-testid="artifact-pdf-view"], .jetski-pdf-viewer-host, .pdf-sdk-root, .pdf-viewer-container')
  );
}

function resolveActiveConversationScopes(doc) {
  const mainBody = queryHost(doc, 'mainContentBody');
  const convView = queryHost(doc, 'conversationView');
  const composers = queryHostAll(doc, 'composerBox');
  const mainComposer = composers.find((el) => !isInsideAuxiliaryTab(el)) || composers[0] || null;
  const scopes = [];

  const addUnique = (el) => {
    if (!el || typeof el.querySelectorAll !== 'function') return;
    if (isInsideAuxiliaryTab(el)) return;
    for (let i = 0; i < scopes.length; i += 1) {
      const existing = scopes[i];
      if (existing === el) return;
      if (typeof existing.contains === 'function' && existing.contains(el)) return;
    }
    scopes.push(el);
  };

  addUnique(mainBody);
  addUnique(convView);
  addUnique(mainComposer);

  if (scopes.length === 0 && typeof doc.querySelectorAll === 'function') {
    // Never fall back to scanning an entire document dominated by a PDF viewer text layer
    if (findVisiblePdfViewer(doc)) {
      return scopes;
    }
    scopes.push(doc);
  }
  return scopes;
}

function hasVisibleMatch(scopes, tiers, predicate = null) {
  for (let s = 0; s < scopes.length; s += 1) {
    const scope = scopes[s];
    if (!scope) continue;
    for (let i = 0; i < tiers.length; i += 1) {
      const sel = tiers[i];
      try {
        if (
          typeof scope.matches === 'function' &&
          scope.matches(sel) &&
          isVisibleLifecycleElement(scope) &&
          (!predicate || predicate(scope))
        ) {
          return true;
        }
        if (typeof scope.querySelectorAll === 'function') {
          const nodes = scope.querySelectorAll(sel);
          if (nodes && nodes.length > 0) {
            for (let j = 0; j < nodes.length; j += 1) {
              const node = nodes[j];
              if (isVisibleLifecycleElement(node) && (!predicate || predicate(node))) {
                return true;
              }
            }
          }
        }
      } catch {
        // Ignore unsupported CSS selector syntax in older host environments.
      }
    }
  }
  return false;
}

/**
 * Pure-DOM inspection of the active conversation area to detect whether the
 * host agent is currently generating/working or awaiting user approval.
 * Inspects only visible DOM elements (never hidden/detached/Atelier-owned nodes).
 *
 * @param {Document | Element | null | undefined} doc
 * @returns {{ busy: boolean, awaitingApproval: boolean }}
 */
export function detectAgentDomState(doc) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || (typeof root.querySelectorAll !== 'function' && typeof root.querySelector !== 'function')) {
    return { busy: false, awaitingApproval: false };
  }

  const scopes = resolveActiveConversationScopes(root);
  const awaitingApproval = hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.approvalAction, isApprovalCandidate);
  const busy =
    hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.stopGeneratingButton, isStopButtonCandidate) ||
    hasVisibleMatch(scopes, AGENT_LIFECYCLE_SELECTORS.workingIndicator);

  return { busy, awaitingApproval };
}

function parseCssPx(raw) {
  const n = Number.parseFloat(String(raw || ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function roundCoord(v) {
  return Math.round(v * 100) / 100;
}

function isBrowserHoleElementVisible(el) {
  if (!el || el.isConnected === false) return false;
  if (el.hidden === true) return false;
  if (readAttr(el, 'aria-hidden') === 'true') return false;
  if (el.style) {
    if (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.visibility === 'collapse') {
      return false;
    }
    if (el.style.opacity === '0' || el.style.opacity === 0) {
      return false;
    }
  }
  if (
    typeof globalThis.getComputedStyle === 'function' &&
    typeof globalThis.Element === 'function' &&
    el instanceof globalThis.Element
  ) {
    try {
      const cs = globalThis.getComputedStyle(el);
      if (cs) {
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') {
          return false;
        }
        if (Number.parseFloat(cs.opacity) === 0) {
          return false;
        }
      }
    } catch {}
  }
  return true;
}

/**
 * Returns true when the host Antigravity shell has flagged an active native
 * WebContentsView browser hole on <html> or <body>.
 *
 * @param {Document | null | undefined} doc
 * @returns {boolean}
 */
export function hasActiveBrowserHoleFlag(doc) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root) return false;
  const html = root.documentElement;
  const body = root.body;
  return Boolean(
    (html && (readAttr(html, 'data-has-browser-hole') === 'true' || readAttr(html, 'data-has-drawer-browser-hole') === 'true')) ||
    (body && (readAttr(body, 'data-has-browser-hole') === 'true' || readAttr(body, 'data-has-drawer-browser-hole') === 'true'))
  );
}

function resolveHoleCornerRadii(el, holeRect, width, height) {
  let tl = 0;
  let tr = 0;
  let br = 0;
  let bl = 0;

  if (
    typeof globalThis.getComputedStyle === 'function' &&
    typeof globalThis.Element === 'function' &&
    el instanceof globalThis.Element
  ) {
    try {
      const cs = globalThis.getComputedStyle(el);
      if (cs) {
        tl = parseCssPx(cs.borderTopLeftRadius);
        tr = parseCssPx(cs.borderTopRightRadius);
        br = parseCssPx(cs.borderBottomRightRadius);
        bl = parseCssPx(cs.borderBottomLeftRadius);
      }
      if (typeof el.closest === 'function') {
        const card = el.closest(BROWSER_HOLE_SELECTORS.holeContainer);
        if (card && card !== el && typeof card.getBoundingClientRect === 'function') {
          const cardRect = card.getBoundingClientRect();
          const cardCs = globalThis.getComputedStyle(card);
          if (cardRect && cardCs) {
            const touchesTop = Math.abs(holeRect.top - cardRect.top) <= 2;
            const touchesRight = Math.abs(holeRect.right - cardRect.right) <= 2;
            const touchesBottom = Math.abs(holeRect.bottom - cardRect.bottom) <= 2;
            const touchesLeft = Math.abs(holeRect.left - cardRect.left) <= 2;
            if (touchesTop && touchesLeft) tl = Math.max(tl, parseCssPx(cardCs.borderTopLeftRadius));
            if (touchesTop && touchesRight) tr = Math.max(tr, parseCssPx(cardCs.borderTopRightRadius));
            if (touchesBottom && touchesRight) br = Math.max(br, parseCssPx(cardCs.borderBottomRightRadius));
            if (touchesBottom && touchesLeft) bl = Math.max(bl, parseCssPx(cardCs.borderBottomLeftRadius));
          }
        }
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

/**
 * Returns the first visible inline PDF viewer root (.pdf-sdk-root / embedded PDF)
 * when present in the host document, or null when no PDF is actively displayed.
 *
 * @param {Document | null | undefined} doc
 * @returns {Element | null}
 */
export function findVisiblePdfViewer(doc) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || typeof root.querySelectorAll !== 'function') return null;

  const vw =
    typeof globalThis.window !== 'undefined' &&
    Number.isFinite(globalThis.window.innerWidth) &&
    globalThis.window.innerWidth > 0
      ? globalThis.window.innerWidth
      : 0;
  const vh =
    typeof globalThis.window !== 'undefined' &&
    Number.isFinite(globalThis.window.innerHeight) &&
    globalThis.window.innerHeight > 0
      ? globalThis.window.innerHeight
      : 0;

  const selectorList = [PDF_VIEWER_SELECTORS.root, PDF_VIEWER_SELECTORS.embedded];
  for (let s = 0; s < selectorList.length; s += 1) {
    let nodes;
    try {
      nodes = root.querySelectorAll(selectorList[s]);
    } catch {
      continue;
    }
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (!isBrowserHoleElementVisible(el)) continue;
      if (typeof el.closest === 'function') {
        if (el.closest('[data-side-panel-open="false"], [hidden], [aria-hidden="true"]')) {
          continue;
        }
        if (el.closest('[data-side-panel-open="true"]')) {
          return el;
        }
      }
      if (typeof el.getBoundingClientRect === 'function') {
        try {
          const r = el.getBoundingClientRect();
          if (r && r.width >= 24 && r.height >= 24) {
            if (vw > 0 && vh > 0) {
              const left = Number.isFinite(r.left) ? r.left : 0;
              const top = Number.isFinite(r.top) ? r.top : 0;
              const right = Number.isFinite(r.right) ? r.right : left + r.width;
              const bottom = Number.isFinite(r.bottom) ? r.bottom : top + r.height;
              if (right <= 0 || bottom <= 0 || left >= vw || top >= vh) {
                continue;
              }
            }
            return el;
          }
        } catch {}
      } else {
        return el;
      }
    }
  }
  return null;
}

/**
 * Collects deduplicated, layer-relative cutout rectangles (and inherited card
 * corner radii) for every visible built-in browser hole in the host document.
 *
 * @param {Document | null | undefined} doc
 * @param {{ left: number, top: number, width: number, height: number } | null | undefined} layerRect
 * @returns {{
 *   active: boolean,
 *   holes: Array<{ x: number, y: number, width: number, height: number, tl: number, tr: number, br: number, bl: number }>,
 *   elements: Element[]
 * }}
 */
export function collectBrowserHoleRects(doc, layerRect) {
  const root = doc ?? (typeof globalThis.document !== 'undefined' ? globalThis.document : null);
  if (!root || typeof root.querySelectorAll !== 'function') {
    return { active: false, holes: [], elements: [] };
  }

  const hasFlag = hasActiveBrowserHoleFlag(root);
  const layerL = layerRect && Number.isFinite(layerRect.left) ? layerRect.left : 0;
  const layerT = layerRect && Number.isFinite(layerRect.top) ? layerRect.top : 0;
  const layerW = layerRect && Number.isFinite(layerRect.width) ? layerRect.width : 0;
  const layerH = layerRect && Number.isFinite(layerRect.height) ? layerRect.height : 0;

  if (layerW < 2 || layerH < 2) {
    return { active: hasFlag, holes: [], elements: [] };
  }

  const candidates = [];
  const seenNodes = new Set();

  const pushQuery = (selector) => {
    try {
      const list = root.querySelectorAll(selector);
      for (let i = 0; i < list.length; i += 1) {
        const el = list[i];
        if (!el || seenNodes.has(el)) continue;
        seenNodes.add(el);
        candidates.push(el);
      }
    } catch {}
  };

  for (let i = 0; i < BROWSER_HOLE_SELECTORS.holeLeaf.length; i += 1) {
    pushQuery(BROWSER_HOLE_SELECTORS.holeLeaf[i]);
  }

  const holes = [];
  const elements = [];

  const appendRectForEl = (el) => {
    if (!isBrowserHoleElementVisible(el)) return;
    if (typeof el.getBoundingClientRect !== 'function') return;
    let raw;
    try {
      raw = el.getBoundingClientRect();
    } catch {
      return;
    }
    if (!raw || raw.width < 2 || raw.height < 2) return;

    const left = Math.max(0, Math.min(layerW, raw.left - layerL));
    const top = Math.max(0, Math.min(layerH, raw.top - layerT));
    const right = Math.max(0, Math.min(layerW, raw.right - layerL));
    const bottom = Math.max(0, Math.min(layerH, raw.bottom - layerT));
    const width = right - left;
    const height = bottom - top;
    if (width < 2 || height < 2) return;

    const radii = resolveHoleCornerRadii(el, raw, width, height);
    const nextRect = {
      x: roundCoord(left),
      y: roundCoord(top),
      width: roundCoord(width),
      height: roundCoord(height),
      tl: radii.tl,
      tr: radii.tr,
      br: radii.br,
      bl: radii.bl
    };

    elements.push(el);

    // Deduplicate identical/overlapping proxy + placeholder rects while preserving rounded corners
    for (let i = 0; i < holes.length; i += 1) {
      const cur = holes[i];
      const sameBox =
        Math.abs(cur.x - nextRect.x) <= 1.5 &&
        Math.abs(cur.y - nextRect.y) <= 1.5 &&
        Math.abs(cur.width - nextRect.width) <= 1.5 &&
        Math.abs(cur.height - nextRect.height) <= 1.5;
      if (sameBox) {
        cur.tl = Math.max(cur.tl, nextRect.tl);
        cur.tr = Math.max(cur.tr, nextRect.tr);
        cur.br = Math.max(cur.br, nextRect.br);
        cur.bl = Math.max(cur.bl, nextRect.bl);
        return;
      }
    }

    holes.push(nextRect);
  };

  for (let i = 0; i < candidates.length; i += 1) {
    appendRectForEl(candidates[i]);
  }

  // Resilient fallback: if the host flagged a browser hole but renamed the placeholder testid,
  // locate deepest [data-has-browser-hole="true"] leaf nodes inside panes (excluding shell wrappers).
  if (hasFlag && holes.length === 0) {
    try {
      const flagged = root.querySelectorAll('[data-has-browser-hole="true"]');
      for (let i = 0; i < flagged.length; i += 1) {
        const el = flagged[i];
        if (!el || el === root.documentElement || el === root.body) continue;
        if (el.classList && (el.classList.contains('agy-shell') || el.classList.contains('agy-inset-shell') || el.classList.contains('agy-sheet'))) {
          continue;
        }
        if (typeof el.querySelector === 'function' && el.querySelector('[data-has-browser-hole="true"]')) {
          continue;
        }
        appendRectForEl(el);
      }
    } catch {}
  }

  return {
    active: hasFlag || holes.length > 0,
    holes,
    elements
  };
}

/**
 * Builds a closed clockwise SVG path subpath for a rectangle with optional per-corner radii.
 *
 * @param {{ x: number, y: number, width: number, height: number, tl?: number, tr?: number, br?: number, bl?: number }} rect
 * @returns {string}
 */
export function buildRoundedRectPath(rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return '';
  const x = roundCoord(rect.x);
  const y = roundCoord(rect.y);
  const x2 = roundCoord(rect.x + rect.width);
  const y2 = roundCoord(rect.y + rect.height);
  const maxR = Math.max(0, Math.min(rect.width / 2, rect.height / 2));
  const tl = roundCoord(Math.max(0, Math.min(rect.tl || 0, maxR)));
  const tr = roundCoord(Math.max(0, Math.min(rect.tr || 0, maxR)));
  const br = roundCoord(Math.max(0, Math.min(rect.br || 0, maxR)));
  const bl = roundCoord(Math.max(0, Math.min(rect.bl || 0, maxR)));

  if (tl === 0 && tr === 0 && br === 0 && bl === 0) {
    return `M${x} ${y}H${x2}V${y2}H${x}Z`;
  }

  let d = `M${roundCoord(x + tl)} ${y}H${roundCoord(x2 - tr)}`;
  if (tr > 0) d += `A${tr} ${tr} 0 0 1 ${x2} ${roundCoord(y + tr)}`;
  d += `V${roundCoord(y2 - br)}`;
  if (br > 0) d += `A${br} ${br} 0 0 1 ${roundCoord(x2 - br)} ${y2}`;
  d += `H${roundCoord(x + bl)}`;
  if (bl > 0) d += `A${bl} ${bl} 0 0 1 ${x} ${roundCoord(y2 - bl)}`;
  d += `V${roundCoord(y + tl)}`;
  if (tl > 0) d += `A${tl} ${tl} 0 0 1 ${roundCoord(x + tl)} ${y}`;
  d += 'Z';
  return d;
}

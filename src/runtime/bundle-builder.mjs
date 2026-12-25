/** Antigravity Atelier — Browser Runtime Bundle Compiler (CSS + modular ESM -> single IIFE). */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, sanitizeConfig } from '../config/schema.mjs';

const DEFAULT_ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const ATELIER_VERSION = '0.4.0';
export const ATELIER_STYLE_ID = 'ag-atelier-styles';
export const ATELIER_BINDING_NAME = '__agAtelierControl';

const STYLE_REL_PATHS = Object.freeze(['src/styles/tokens.css', 'src/styles/enhancer.css', 'src/styles/motion.css']);
const MODULE_SPECS = Object.freeze([
  { id: 'schema', relPath: 'src/config/schema.mjs' },
  { id: 'selectors', relPath: 'src/compat/selectors.mjs' },
  { id: 'icons', relPath: 'src/ui/icons.mjs' },
  { id: 'soundEngine', relPath: 'src/effects/sound-engine.mjs' },
  { id: 'asciiCanvas', relPath: 'src/effects/ascii-canvas.mjs' },
  { id: 'effortSlider', relPath: 'src/effects/effort-slider.mjs' },
  { id: 'settingsPopover', relPath: 'src/ui/settings-popover.mjs' }
]);
const SOUND_BANK_IDS = Object.freeze([
  'astral-tap', 'astral-open', 'astral-close', 'astral-toggle-on', 'astral-toggle-off',
  'astral-portal', 'message-send', 'task-complete',
  'effort-1-frost', 'effort-2-liquid', 'effort-3-vapor', 'effort-4-cosmos-hit', 'cosmos-crystal-stream'
]);
const ROOT_ATTRS = Object.freeze([
  'data-ag-atelier', 'data-ag-scene', 'data-ag-mode', 'data-ag-effort',
  'data-ag-effort-enabled', 'data-ag-message-boxes', 'data-ag-reduced-motion',
  'data-ag-palette', 'data-ag-platform', 'data-ag-zen', 'data-ag-agent-busy',
  'data-ag-browser-hole', 'data-ag-pdf-active', 'data-ag-window-blurred'
]);
const DESTROY_OWNED_SELECTOR =
  '[data-ag-atelier-owned="1"], #ag-atelier-browser-hole-svg, .at-ascii-layer, .at-ascii-scrim, .at-effort-backdrop, .at-effort-section, .at-chat-rail, .at-chat-rail-toggle, .at-quick-backdrop, .at-mode-switcher, .at-settings-root, .at-zen-toast, .at-live-settings-slot';
const LEGACY_STORAGE_KEYS = Object.freeze([
  'ag-atelier:chat-thread-ids', 'ag-atelier:last-agent-id', 'ag-atelier:last-chat-id'
]);

export function loadBundledSoundBank(rootDir = DEFAULT_ROOT_DIR) {
  const bankDir = path.join(rootDir, 'assets', 'sounds');
  const map = Object.create(null);
  if (!fs.existsSync(bankDir)) return map;
  for (const id of SOUND_BANK_IDS) {
    const filePath = path.join(bankDir, `${id}.webm`);
    if (fs.existsSync(filePath)) map[id] = fs.readFileSync(filePath).toString('base64');
  }
  return map;
}

export const DESTROY_EXPRESSION = `(() => {
  try { if (typeof window !== 'undefined') window.__agAtelier?.destroy?.(); } catch {}
  try {
    if (typeof document !== 'undefined') {
      const qAll = (s) => document.querySelectorAll(s);
      document.getElementById(${JSON.stringify(ATELIER_STYLE_ID)})?.remove();
      for (const el of qAll(${JSON.stringify(DESTROY_OWNED_SELECTOR)})) el.remove();
      for (const el of qAll('[data-ag-zen-hidden="1"]')) {
        el.hidden = false;
        el.style.removeProperty('display');
        el.removeAttribute('data-ag-zen-hidden');
      }
      for (const el of qAll('[data-ag-atelier-hidden-native="1"]')) {
        const prev = el.getAttribute('data-ag-atelier-prev-display');
        if (prev !== null) { el.style.display = prev; el.removeAttribute('data-ag-atelier-prev-display'); }
        else el.style.removeProperty('display');
        el.removeAttribute('data-ag-atelier-hidden-native');
      }
      for (const el of qAll('.at-chat-only-thread')) el.classList.remove('at-chat-only-thread');
      for (const el of qAll('[data-ag-atelier-effort-submenu="1"]')) el.removeAttribute('data-ag-atelier-effort-submenu');
      for (const el of qAll('[data-ag-atelier-effort-badge="1"]')) {
        el.removeAttribute('data-ag-atelier-effort-badge');
        el.removeAttribute('data-effort');
      }
      try {
        if (typeof localStorage !== 'undefined') {
          for (const k of ${JSON.stringify(LEGACY_STORAGE_KEYS)}) localStorage.removeItem(k);
        }
      } catch {}
      const root = document.documentElement;
      if (root) {
        for (const a of ${JSON.stringify(ROOT_ATTRS)}) root.removeAttribute(a);
        root.style?.removeProperty?.('--at-msg-box-opacity');
      }
    }
    if (typeof window !== 'undefined') {
      delete window.__agAtelier;
      delete window.__agAtelierBootConfig;
      delete window.__agAtelierDocScriptIds;
    }
  } catch {}
  return { reverted: true };
})();`;

const AS_ALIAS_RE = /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/;

function resolveModuleVar(importerRelPath, specifier, relPathToVar) {
  const normalizedTarget = path.posix.normalize(
    path.posix.join(path.posix.dirname(importerRelPath.replaceAll('\\', '/')), specifier)
  );
  const targetVar = relPathToVar.get(normalizedTarget);
  if (!targetVar) {
    throw new Error(`Bundle compiler cannot resolve import "${specifier}" from "${importerRelPath}" (resolved "${normalizedTarget}")`);
  }
  return targetVar;
}

function compileModuleClosure(spec, relPathToVar) {
  const varName = `__mod_${spec.id}`;
  const exported = [];
  let src = spec.source;

  src = src.replace(/^[ \t]*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?[ \t]*$/gm, (_f, clauseRaw, specifier) => {
    const targetVar = resolveModuleVar(spec.relPath, specifier.trim(), relPathToVar);
    const clause = clauseRaw.trim();
    if (clause.startsWith('{') && clause.endsWith('}')) {
      const bindings = clause.slice(1, -1).split(',').map((p) => p.trim()).filter(Boolean)
        .map((p) => { const m = AS_ALIAS_RE.exec(p); return m ? `${m[1]}: ${m[2]}` : p; });
      return `const { ${bindings.join(', ')} } = ${targetVar};`;
    }
    const ns = /^\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(clause);
    if (ns) return `const ${ns[1]} = ${targetVar};`;
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(clause)) return `const ${clause} = ${targetVar}.default;`;
    throw new Error(`Unsupported import clause "${clause}" in ${spec.relPath}`);
  });

  src = src.replace(
    /^([ \t]*)export\s+((?:async\s+)?function|class|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    (_f, indent, kw, name) => { exported.push([name, name]); return `${indent}${kw} ${name}`; }
  );

  src = src.replace(/^[ \t]*export\s*\{([^}]*)\}\s*;?[ \t]*$/gm, (_f, body) => {
    for (const item of body.split(',').map((s) => s.trim()).filter(Boolean)) {
      const m = AS_ALIAS_RE.exec(item);
      exported.push(m ? [m[1], m[2]] : [item, item]);
    }
    return '';
  });

  src = src.replace(/^([ \t]*)export\s+default\s+/gm, (_f, indent) => {
    exported.push(['__default_export', 'default']);
    return `${indent}const __default_export = `;
  });

  const assignments = exported.map(([local, name]) => `  __exports[${JSON.stringify(name)}] = ${local};`).join('\n');
  return `const ${varName} = (() => {\n  const __exports = Object.create(null);\n${src}\n${assignments}\n  return Object.freeze(__exports);\n})();`;
}

const CSS_WS = ' \t\n\r\f';
const CSS_TRIM_AFTER = '{};,(>~';
const CSS_TRIM_BEFORE = '{};,)>~';

/** Safe CSS compactor preserving strings, calc(+/-), @media/@supports spacing, and descendant pseudo-selectors. */
export function compactCss(css) {
  if (typeof css !== 'string' || !css) return '';

  let norm = '';
  let inQuote = '';
  let pendingSpace = false;
  for (let i = 0, n = css.length; i < n; i += 1) {
    const ch = css[i];
    const next = i + 1 < n ? css[i + 1] : '';
    if (inQuote) {
      norm += ch;
      if (ch === '\\' && i + 1 < n) { norm += next; i += 1; continue; }
      if (ch === inQuote) inQuote = '';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(css[i] === '*' && css[i + 1] === '/')) i += 1;
      i += 1;
      if (norm.length > 0) pendingSpace = true;
      continue;
    }
    if (CSS_WS.includes(ch)) { if (norm.length > 0) pendingSpace = true; continue; }
    if (pendingSpace) { norm += ' '; pendingSpace = false; }
    if (ch === '"' || ch === "'") inQuote = ch;
    norm += ch;
  }

  let out = '';
  inQuote = '';
  for (let j = 0, m = norm.length; j < m; j += 1) {
    const ch = norm[j];
    const prev = out.length > 0 ? out[out.length - 1] : '';
    const next = j + 1 < m ? norm[j + 1] : '';
    if (inQuote) {
      out += ch;
      if (ch === '\\' && j + 1 < m) { out += next; j += 1; continue; }
      if (ch === inQuote) inQuote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { inQuote = ch; out += ch; continue; }
    if (ch === ' ' && (CSS_TRIM_AFTER.includes(prev) || (prev === ':' && next !== ';' && next !== '}') || CSS_TRIM_BEFORE.includes(next))) continue;
    if (ch === ';' && prev !== ':' && prev !== ' ' && (next === '}' || (next === ' ' && norm[j + 2] === '}'))) continue;
    out += ch;
  }
  return out.trim();
}

const GLSL_TIGHT_CHARS = '(){}[],;?:=<>!*/%&|^~+-';
const GLSL_NO_MERGE_PAIRS = new Set([
  '++', '--', '//', '/*', '*/', '<<', '>>', '&&', '||',
  '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
]);
const GLSL_KEEP_SPACE_AFTER_KEYWORDS = new Set([
  'return', 'case', 'else', 'in', 'out', 'inout', 'const', 'uniform',
  'struct', 'precision', 'lowp', 'mediump', 'highp', 'flat', 'smooth', 'centroid', 'invariant', 'layout'
]);

const isIdentChar = (ch) => {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c >= 128;
};

const isGlslWordChar = (ch) => {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
};

function readTrailingWord(str) {
  let end = str.length;
  let start = end;
  while (start > 0 && isGlslWordChar(str[start - 1])) start -= 1;
  return start < end ? str.slice(start, end) : '';
}

function compactGlslCodeLine(line) {
  const collapsed = line.replace(/[ \t]+/g, ' ').trim();
  if (!collapsed) return '';
  let out = '';
  for (let i = 0, n = collapsed.length; i < n; i += 1) {
    const ch = collapsed[i];
    if (ch === ' ') {
      const prev = out.length > 0 ? out[out.length - 1] : '';
      const next = i + 1 < n ? collapsed[i + 1] : '';
      if (!prev || !next) continue;
      const touchesTight = GLSL_TIGHT_CHARS.includes(prev) || GLSL_TIGHT_CHARS.includes(next);
      if (touchesTight && !GLSL_NO_MERGE_PAIRS.has(prev + next)) {
        if (isGlslWordChar(prev) && '+-!~('.includes(next) && GLSL_KEEP_SPACE_AFTER_KEYWORDS.has(readTrailingWord(out))) {
          out += ' ';
        }
        continue;
      }
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

/** Safe GLSL ES 3.00 compactor preserving all preprocessor directives on their own newline-terminated lines. */
export function compactGlsl(source) {
  if (typeof source !== 'string' || !source) return '';
  const normalized = source.replace(/\r\n?/g, '\n');
  const hadTrailingNewline = normalized.endsWith('\n');

  // Pass 1: strip // and /* ... */ comments without merging adjacent tokens or breaking line structure
  let stripped = '';
  for (let i = 0, n = normalized.length; i < n; i += 1) {
    const ch = normalized[i];
    const next = i + 1 < n ? normalized[i + 1] : '';
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && normalized[i] !== '\n') i += 1;
      if (i < n && normalized[i] === '\n') stripped += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      let sawNl = false;
      while (i < n && !(normalized[i] === '*' && normalized[i + 1] === '/')) {
        if (normalized[i] === '\n') sawNl = true;
        i += 1;
      }
      i += 1;
      stripped += sawNl ? '\n' : ' ';
      continue;
    }
    stripped += ch;
  }

  // Pass 2: compact lines while keeping #version / #define / #if* / #else / #endif directives isolated
  const rawLines = stripped.split('\n');
  const outLines = [];
  let inDirectiveCont = false;
  let lastWasDirective = false;

  for (let i = 0; i < rawLines.length; i += 1) {
    const trimmed = rawLines[i].replace(/^[ \t]+|[ \t]+$/g, '');
    if (!trimmed) {
      if (inDirectiveCont) inDirectiveCont = false;
      continue;
    }
    const isDirective = inDirectiveCont || trimmed.startsWith('#');
    if (isDirective) {
      const compactDir = trimmed.replace(/[ \t]+/g, ' ');
      outLines.push(compactDir);
      inDirectiveCont = compactDir.endsWith('\\');
      lastWasDirective = true;
    } else {
      const compactLine = compactGlslCodeLine(trimmed);
      if (compactLine) {
        outLines.push(compactLine);
        lastWasDirective = false;
      }
    }
  }

  if (outLines.length === 0) return '';
  const body = outLines.join('\n');
  return (hadTrailingNewline || lastWasDirective) ? `${body}\n` : body;
}

const JS_REGEX_AFTER_KEYWORDS = new Set([
  'return', 'case', 'throw', 'delete', 'void', 'typeof', 'yield',
  'await', 'in', 'instanceof', 'of', 'new', 'else', 'do', 'export', 'default'
]);
const JS_CONTROL_HEADER_KEYWORDS = new Set(['if', 'while', 'for', 'with']);
const JS_MULTI_OPS = [
  '>>>=', '===', '!==', '>>>', '<<=', '>>=', '**=', '&&=', '||=', '??=', '...',
  '=>', '<=', '>=', '==', '!=', '++', '--', '<<', '>>', '**', '&&', '||', '??', '?.',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
];
const JS_NO_MERGE_PAIRS = new Set([
  '++', '--', '**', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '??', '?.',
  '=>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '//', '/*', '*/', '<!', '->', '..'
]);
const GLSL_SIG_RE = /(?:^|\n)[ \t]*(?:#version\s+\d+|precision\s+(?:highp|mediump|lowp)\s+float;|layout\s*\(\s*location\s*=|(?:const\s+)?(?:float|vec[234]|mat[234]|int|void)\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)\s*\{)/;
const NON_GLSL_JS_HINT_RE = /(?:=>|\b(?:document|window|globalThis)\.[A-Za-z_$]|\b(?:import|export)\s+(?:const|let|function|default|\{))/;

function isGlslTemplateQuasis(quasis) {
  if (!Array.isArray(quasis) || quasis.length === 0) return false;
  for (let i = 0; i < quasis.length; i += 1) {
    if (quasis[i].includes('\\')) return false;
  }
  const joined = quasis.join('__AG_GLSL_SLOT__');
  if (!joined.includes('\n')) return false;
  if (NON_GLSL_JS_HINT_RE.test(joined)) return false;
  return GLSL_SIG_RE.test(joined);
}

function needsJsSpace(prevTok, nextTok) {
  if (!prevTok || !nextTok) return false;
  const p = prevTok.text;
  const q = nextTok.text;
  const pEnd = p[p.length - 1];
  const nStart = q[0];
  if (isIdentChar(pEnd) && isIdentChar(nStart)) return true;
  if (prevTok.kind === 'number' && nStart === '.') return true;
  if (prevTok.kind === 'word' && nextTok.kind === 'regex') return true;
  if (JS_NO_MERGE_PAIRS.has(pEnd + nStart)) return true;
  return false;
}

function scanJsRange(src, startIndex, stopOnCloseBrace, compactGlslTemplates) {
  const n = src.length;
  let i = startIndex;
  let out = '';
  let prevTok = null;
  let sawSpace = false;
  let sawNewline = false;
  let regexAllowed = true;
  let prevWasDot = false;
  let prevKeyword = '';
  const parenStack = [];
  let braceDepth = 0;

  const emitToken = (kind, text) => {
    if (prevTok) {
      if (sawNewline) out += '\n';
      else if (sawSpace && needsJsSpace(prevTok, { kind, text })) out += ' ';
    }
    out += text;
    prevTok = { kind, text };
    sawSpace = false;
    sawNewline = false;
  };

  while (i < n) {
    const ch = src[i];
    const next = i + 1 < n ? src[i + 1] : '';

    // Whitespace & line terminators
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      sawSpace = true;
      i += 1;
      continue;
    }
    if (ch === '\n' || ch === '\r' || ch === '\u2028' || ch === '\u2029') {
      sawNewline = true;
      if (ch === '\r' && next === '\n') i += 2;
      else i += 1;
      continue;
    }

    // Comments
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n' && src[i] !== '\r' && src[i] !== '\u2028' && src[i] !== '\u2029') i += 1;
      sawSpace = true;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      let commentHasNl = false;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n' || src[i] === '\r' || src[i] === '\u2028' || src[i] === '\u2029') commentHasNl = true;
        i += 1;
      }
      i += 2;
      if (commentHasNl) sawNewline = true;
      else sawSpace = true;
      continue;
    }

    // Single or double quoted string literal (verbatim)
    if (ch === "'" || ch === '"') {
      const start = i;
      i += 1;
      while (i < n) {
        const sc = src[i];
        if (sc === '\\') { i += 2; continue; }
        i += 1;
        if (sc === ch) break;
      }
      emitToken('string', src.slice(start, i));
      regexAllowed = false;
      prevWasDot = false;
      prevKeyword = '';
      continue;
    }

    // Template literal with recursive ${...} scanning & optional GLSL compaction
    if (ch === '`') {
      i += 1;
      const quasis = [];
      const exprs = [];
      let qStart = i;
      while (i < n) {
        const tc = src[i];
        if (tc === '\\') { i += 2; continue; }
        if (tc === '`') {
          quasis.push(src.slice(qStart, i));
          i += 1;
          break;
        }
        if (tc === '$' && src[i + 1] === '{') {
          quasis.push(src.slice(qStart, i));
          i += 2;
          const exprRes = scanJsRange(src, i, true, compactGlslTemplates);
          exprs.push(exprRes.code);
          i = exprRes.nextIndex;
          qStart = i;
          continue;
        }
        i += 1;
      }

      let tmplText;
      if (compactGlslTemplates && isGlslTemplateQuasis(quasis)) {
        let markerPrefix = '__AG_GI_';
        const rawAll = quasis.join('');
        while (rawAll.includes(markerPrefix)) markerPrefix += '_';
        let combined = quasis[0];
        for (let k = 0; k < exprs.length; k += 1) {
          combined += `${markerPrefix}${k}__${quasis[k + 1]}`;
        }
        let compactedGlsl = compactGlsl(combined);
        for (let k = 0; k < exprs.length; k += 1) {
          compactedGlsl = compactedGlsl.replace(`${markerPrefix}${k}__`, () => `\${${exprs[k]}}`);
        }
        tmplText = `\`${compactedGlsl}\``;
      } else {
        tmplText = `\`${quasis[0]}`;
        for (let k = 0; k < exprs.length; k += 1) {
          tmplText += `\${${exprs[k]}}${quasis[k + 1]}`;
        }
        tmplText += '`';
      }

      emitToken('template', tmplText);
      regexAllowed = false;
      prevWasDot = false;
      prevKeyword = '';
      continue;
    }

    // RegExp literal (only when allowed by preceding token grammar)
    if (ch === '/' && regexAllowed) {
      const start = i;
      i += 1;
      let inClass = false;
      while (i < n) {
        const rc = src[i];
        if (rc === '\\') { i += 2; continue; }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) { i += 1; break; }
        else if (rc === '\n' || rc === '\r') break;
        i += 1;
      }
      while (i < n && /[A-Za-z]/.test(src[i])) i += 1;
      emitToken('regex', src.slice(start, i));
      regexAllowed = false;
      prevWasDot = false;
      prevKeyword = '';
      continue;
    }

    // Number literal (hex/bin/oct/float/scientific/bigint)
    if ((ch >= '0' && ch <= '9') || (ch === '.' && next >= '0' && next <= '9')) {
      const start = i;
      if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B' || next === 'o' || next === 'O')) {
        i += 2;
        while (i < n && /[0-9A-Fa-f_]/.test(src[i])) i += 1;
      } else {
        while (i < n && ((src[i] >= '0' && src[i] <= '9') || src[i] === '_')) i += 1;
        if (i < n && src[i] === '.') {
          i += 1;
          while (i < n && ((src[i] >= '0' && src[i] <= '9') || src[i] === '_')) i += 1;
        }
        if (i < n && (src[i] === 'e' || src[i] === 'E')) {
          i += 1;
          if (i < n && (src[i] === '+' || src[i] === '-')) i += 1;
          while (i < n && ((src[i] >= '0' && src[i] <= '9') || src[i] === '_')) i += 1;
        }
      }
      if (i < n && src[i] === 'n') i += 1;
      emitToken('number', src.slice(start, i));
      regexAllowed = false;
      prevWasDot = false;
      prevKeyword = '';
      continue;
    }

    // Identifier / keyword / private field
    if (isIdentChar(ch) || (ch === '#' && isIdentChar(next))) {
      const start = i;
      i += 1;
      while (i < n && isIdentChar(src[i])) i += 1;
      const word = src.slice(start, i);
      emitToken('word', word);
      if (prevWasDot) {
        regexAllowed = false;
        prevKeyword = '';
      } else {
        regexAllowed = JS_REGEX_AFTER_KEYWORDS.has(word);
        prevKeyword = word;
      }
      prevWasDot = false;
      continue;
    }

    // Closing brace of a template ${...} expression
    if (stopOnCloseBrace && ch === '}' && braceDepth === 0) {
      return { code: out, nextIndex: i + 1 };
    }

    // Multi-character or single-character punctuator / operator
    let op = ch;
    for (let k = 0; k < JS_MULTI_OPS.length; k += 1) {
      const cand = JS_MULTI_OPS[k];
      if (src.startsWith(cand, i)) { op = cand; break; }
    }
    i += op.length;

    if (op === '(') {
      parenStack.push(JS_CONTROL_HEADER_KEYWORDS.has(prevKeyword));
      regexAllowed = true;
    } else if (op === ')') {
      regexAllowed = Boolean(parenStack.pop());
    } else if (op === '{') {
      braceDepth += 1;
      regexAllowed = true;
    } else if (op === '}') {
      if (braceDepth > 0) braceDepth -= 1;
      regexAllowed = true;
    } else if (op === ']' || op === '++' || op === '--' || op === '.' || op === '?.') {
      regexAllowed = false;
    } else {
      regexAllowed = true;
    }

    prevWasDot = op === '.' || op === '?.';
    prevKeyword = '';
    emitToken('op', op);
  }

  return { code: out, nextIndex: i };
}

/** Safe scanner-based JS module compactor preserving strings, regexes, templates, ASI newlines, and compacting GLSL shaders. */
export function compactJsModule(source, options = {}) {
  if (typeof source !== 'string' || !source) return '';
  const compactGlslTemplates = options.compactGlslTemplates !== false;
  return scanJsRange(source, 0, false, compactGlslTemplates).code;
}

const CONFIG_PLACEHOLDER = '__AG_ATELIER_INITIAL_CONFIG_JSON_SLOT__';
const MODULES_PLACEHOLDER = '__AG_ATELIER_COMPILED_MODULES_SLOT__';
const CSS_PLACEHOLDER = '__AG_ATELIER_BUNDLED_CSS_SLOT__';
const SOUNDS_PLACEHOLDER = '__AG_ATELIER_BUNDLED_SOUNDS_SLOT__';

export function createBundleTemplate(options = {}) {
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : DEFAULT_ROOT_DIR;
  const combinedCss = STYLE_REL_PATHS
    .map((rel) => compactCss(fs.readFileSync(path.join(rootDir, rel), 'utf8')))
    .filter(Boolean)
    .join('\n');

  const relPathToVar = new Map(MODULE_SPECS.map((s) => [s.relPath, `__mod_${s.id}`]));
  const compiledModules = MODULE_SPECS.map((spec) => {
    const source = fs.readFileSync(path.join(rootDir, spec.relPath), 'utf8');
    return compactJsModule(compileModuleClosure({ ...spec, source }, relPathToVar));
  }).join('\n');

  const rawRuntimeShell = `(() => {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined' || window !== window.top) return null;
  // Never mount Atelier inside PDF viewer documents, plugin sidecars, or external web pages
  try {
    if (String(document.contentType || '').toLowerCase() === 'application/pdf') return null;
    if (window.location) {
      const proto = String(window.location.protocol || '').toLowerCase();
      const host = String(window.location.hostname || '').toLowerCase();
      const pathname = String(window.location.pathname || '').toLowerCase();
      if (proto === 'plugin:' || pathname.endsWith('.pdf')) return null;
      if ((proto === 'http:' || proto === 'https:') && host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]' && host !== '::1') {
        return null;
      }
    }
  } catch {}

  try { window.__agAtelier?.destroy?.(); } catch {}

  ${MODULES_PLACEHOLDER}

  const { sanitizeConfig, mergeConfig } = __mod_schema;
  const {
    HOST_SELECTORS, BROWSER_HOLE_SELECTORS, PDF_VIEWER_SELECTORS,
    queryHost, queryHostAll, findNativeEffortPanel, activateNativeEffortOption,
    detectAgentDomState, findVisiblePdfViewer, hasActiveBrowserHoleFlag,
    collectBrowserHoleRects, buildRoundedRectPath
  } = __mod_selectors;
  const { createSoundEngine } = __mod_soundEngine;
  const { createAsciiBackground } = __mod_asciiCanvas;
  const { createEffortSlider } = __mod_effortSlider;
  const { createSettingsPopover } = __mod_settingsPopover;

  const VERSION = ${JSON.stringify(ATELIER_VERSION)};
  const STYLE_ID = ${JSON.stringify(ATELIER_STYLE_ID)};
  const BINDING_NAME = ${JSON.stringify(ATELIER_BINDING_NAME)};
  const BUNDLED_CSS = ${CSS_PLACEHOLDER};
  const BUNDLED_SOUNDS = ${SOUNDS_PLACEHOLDER};
  const ROOT_ATTRS = ${JSON.stringify(ROOT_ATTRS)};
  const HOLE_SVG_NS = 'http://www.w3.org/2000/svg';
  const HOLE_MASK_SVG_ID = 'ag-atelier-browser-hole-svg';
  const HOLE_MASK_ID = 'ag-atelier-browser-hole-mask';
  const HOLE_ATTRS = ['data-has-browser-hole', 'data-has-drawer-browser-hole'];
  const HOLE_MUT_ATTRS = [...HOLE_ATTRS, 'data-browser-hole'];
  const SUPPORTS_SVG_MASK = Boolean(
    typeof CSS !== 'undefined' && typeof CSS.supports === 'function' &&
    (CSS.supports('mask-image', 'url(#x)') || CSS.supports('-webkit-mask-image', 'url(#x)'))
  );
  const FAST_RECONCILE_MS = 40, ROUTINE_RECONCILE_MS = 140, PDF_RECONCILE_MS = 320, MAX_MUTATIONS_PER_SCAN = 48;
  const AGENT_STATE_DEBOUNCE_MS = 180, MIN_BUSY_FOR_CHIME_MS = 1500, CONVERSATION_SWITCH_SETTLE_MS = 1100;
  const ZEN_TOAST_DURATION_MS = 1800, NATIVE_CHIME_WINDOW_MS = 2800, SCROLL_YIELD_THROTTLE_MS = 80;
  const NATIVE_DONE_SOUND_RE = /(?:antigravity|jetski)CascadeDone\\.(?:mp3|wav|ogg|webm)/i;
  const NATIVE_APPROVAL_SOUND_RE = /(?:antigravity|jetski)ActionRequired\\.(?:mp3|wav|ogg|webm)/i;
  const CONVERSATION_NAV_SELECTOR =
    '[data-testid="conversation-row-sidebar"], [data-testid="conversation-item"], [data-testid="sidebar-conversation-item"], [data-testid="new-conversation-button"], [data-testid="new-chat-button"], [data-testid="project-header"], [data-testid="plugins-button"], [data-testid="automations-button"], a[href^="/c/"], a[href="/"], a[href^="/?project="], a[href^="/customizations"], a[href^="/settings"]';
  const ATELIER_OWNED_SELECTOR =
    '[data-ag-atelier-owned="1"], #ag-atelier-browser-hole-svg, .at-popover, .at-settings-root, .at-effort-section, .at-ascii-layer, .at-ascii-scrim, .at-effort-backdrop, .at-zen-toast, .at-live-settings-slot';
  const MODEL_PANEL_HINT_SELECTOR =
    '[data-testid="model-selector-panel"], [data-testid="model-picker-panel"], [role="listbox"][data-model-panel], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], [data-testid="model-selector-trigger"], [data-testid="model-picker-trigger"], [data-testid="model-selector-effort-group"], [data-testid="model-selector-effort-option"], [data-testid="effort-group-row"], [data-effort-group]';
  const MESSAGE_CONTENT_SELECTOR =
    '[data-testid="agent-response"], [data-testid="user-message-bubble"], [data-testid="cascade-system-message-toolbar"]';
  const HEADER_HINT_SELECTOR =
    '.at-topbar-right, [data-testid="pane-titlebar-toolbar"], [data-testid="title-menu-bar"]';
  const BADGE_HINT_SELECTOR =
    '[data-testid="model-selector-trigger"], [data-testid="model-picker-trigger"], .agy-composer-footer, [data-testid="composer-footer"], [data-testid="agent-input-footer"], [data-testid="agent-input-box"]';
  const HOLE_NODE_SELECTOR =
    '[data-browser-hole], [data-testid="builtin-browser-placeholder"], [data-testid="wcv-browser-proxy"], [data-wcv-proxy="true"], [data-side-panel-body]';
  const SHELL_ROOT_SELECTOR =
    '.agy-shell, [data-testid="agy-shell"], [data-testid="app-shell"], #root, #app';
  const HOST_PLATFORM = (() => {
    try {
      const p = (typeof navigator !== 'undefined' && (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)) || '';
      return /mac/i.test(p) ? 'macos' : /win/i.test(p) ? 'windows' : 'linux';
    } catch { return 'windows'; }
  })();
  const isPlainBootConfig = (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  };

  const embeddedConfig = sanitizeConfig(${CONFIG_PLACEHOLDER});
  let currentConfig = isPlainBootConfig(window.__agAtelierBootConfig)
    ? mergeConfig(embeddedConfig, window.__agAtelierBootConfig)
    : embeddedConfig;
  let destroyed = false, zenHidden = false, zenToastEl = null, zenToastTimer = 0, zenToastRemoveTimer = 0;
  let hasInitializedAgentState = false, agentBusy = false, agentBusySince = 0, agentAwaitingApproval = false;
  let agentCheckTimer = 0, activeConversationKey = '', lastConversationViewEl = null, conversationSwitchUntil = 0;
  let resolvedEffortLevel = currentConfig.effortLevel || 'high';

  let soundController = createSoundEngine({
    bankBase64: BUNDLED_SOUNDS,
    enabled: currentConfig.soundEffects,
    volume: currentConfig.soundVolume,
    profile: currentConfig.soundProfile,
    completionChime: currentConfig.completionChime,
    reducedMotion: currentConfig.reducedMotion
  });

  let asciiController = null, asciiLayerEl = null, asciiScrimEl = null;
  let holeMaskSvgEl = null, holeMaskEl = null, holeMaskBgRectEl = null, holeMaskCutoutPathEl = null;
  let holeAttrObserver = null, holeBodyObserved = false, holeResizeObserver = null;
  const observedHoleEls = new Set();
  let lastHoleSignature = '', lastHoleActive = false, lastHoleCount = 0;
  let holeTrackRafId = 0, holeTrackUntil = 0, holePointerDragging = false;
  let pdfViewerActive = false, activePdfRootEl = null;
  let windowBlurred = typeof document.hasFocus === 'function' ? !document.hasFocus() : false;

  let settingsPopoverController = null, cachedSettingsRootEl = null, injectedTopbarEl = null, cachedStyleEl = null;
  let effortSliderController = null, effortMountEl = null, mountedPanelEl = null;
  let mountedIsSubmenu = false, submenuDirty = false, pendingSubmenuLevel = null, submenuCommitted = false;
  let submenuGuardCleanup = null, hiddenNativeNodes = [];
  let cachedBadgeEl = null, lastSyncedBadgeText = '';
  let domObserver = null, reconcileTimer = 0, reconcileUrgent = false;
  let dirtyBackdrop = true, dirtyHeader = true, dirtyModelPanel = true, dirtyBadge = true, dirtyHole = true, dirtyPdf = true;
  let lastScrollYieldAt = -SCROLL_YIELD_THROTTLE_MS;

  let resourceObserver = null, lastNativeChimeKind = '', lastNativeChimeAt = 0;
  let lastAtelierChimeKind = '', lastAtelierChimeAt = 0;
  let origMediaPlay = null, wrappedMediaPlay = null;

  const nowPerfMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
  const clearTimer = (id) => { if (id) window.clearTimeout(id); return 0; };
  const safeDestroy = (ctrl) => { if (ctrl) { try { ctrl.destroy(); } catch {} } return null; };
  const removeEl = (el) => { el?.remove(); return null; };
  const setAttr = (el, k, v) => {
    if (!el) return;
    if (v == null || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); }
    else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, String(v));
  };
  const setAttrs = (el, map) => { if (el && map) for (const [k, v] of Object.entries(map)) setAttr(el, k, v); };
  const toggleListeners = (list, on) => {
    const m = on ? 'addEventListener' : 'removeEventListener';
    for (const [t, ev, fn, opt] of list) {
      try {
        if (opt === undefined) t?.[m]?.(ev, fn);
        else t?.[m]?.(ev, fn, on ? opt : (typeof opt === 'object' && opt !== null ? { capture: Boolean(opt.capture) } : opt));
      } catch {}
    }
  };
  const mkOwned = (tag, cls, attrs) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.setAttribute('data-ag-atelier-owned', '1');
    setAttrs(el, attrs);
    return el;
  };
  const mkSvg = (tag, attrs) => {
    const el = document.createElementNS(HOLE_SVG_NS, tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  const createPassCache = () => {
    const m = new Map();
    return { host: (k) => (m.has(k) ? m.get(k) : (m.set(k, queryHost(document, k)), m.get(k))) };
  };

  function sendHostControl(payload) {
    if (destroyed || window !== window.top) return;
    const fn = window[BINDING_NAME];
    if (typeof fn === 'function') { try { fn(JSON.stringify(payload)); } catch {} }
  }

  function ensureStylesheet() {
    if (cachedStyleEl?.isConnected) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = mkOwned('style');
      styleEl.id = STYLE_ID;
      parent.appendChild(styleEl);
    }
    if (styleEl.textContent !== BUNDLED_CSS) styleEl.textContent = BUNDLED_CSS;
    cachedStyleEl = styleEl;
  }

  function syncSoundController() {
    if (!soundController) return;
    soundController.setEnabled(Boolean(currentConfig.soundEffects) && !zenHidden);
    soundController.setVolume(currentConfig.soundVolume);
    soundController.setReducedMotion(currentConfig.reducedMotion);
    soundController.setProfile?.(currentConfig.soundProfile);
    soundController.setCompletionChime?.(Boolean(currentConfig.completionChime) && !zenHidden);
    if (zenHidden) soundController.setCosmosStream(false);
  }

  const syncWindowBlurredAttr = () => setAttr(document.documentElement, 'data-ag-window-blurred', !zenHidden && (windowBlurred || document.hidden) ? '1' : null);
  const syncThinkingPulseAttr = () => setAttr(document.documentElement, 'data-ag-agent-busy', agentBusy && currentConfig.thinkingPulse && !zenHidden ? '1' : null);

  function applyRootAttributes() {
    const root = document.documentElement;
    if (!root) return;
    if (zenHidden) {
      setAttrs(root, { 'data-ag-atelier': null, 'data-ag-agent-busy': null, 'data-ag-window-blurred': null, 'data-ag-zen': '1' });
      return;
    }
    setAttrs(root, {
      'data-ag-zen': null, 'data-ag-mode': null, 'data-ag-palette': null,
      'data-ag-atelier': '1',
      'data-ag-platform': HOST_PLATFORM,
      'data-ag-scene': currentConfig.asciiScene,
      'data-ag-effort': resolvedEffortLevel || currentConfig.effortLevel || 'high',
      'data-ag-effort-enabled': currentConfig.effortSlider ? '1' : '0',
      'data-ag-message-boxes': currentConfig.messageBoxes ? '1' : '0',
      'data-ag-reduced-motion': currentConfig.reducedMotion ? '1' : null
    });
    const boxOpacityStr = currentConfig.messageBoxOpacity.toFixed(3);
    if (root.style && root.style.getPropertyValue('--at-msg-box-opacity') !== boxOpacityStr) {
      root.style.setProperty('--at-msg-box-opacity', boxOpacityStr);
    }
    syncThinkingPulseAttr();
    syncWindowBlurredAttr();
  }

  function mountBackdropInto(host) {
    if (host.firstChild) {
      host.insertBefore(asciiScrimEl, host.firstChild);
      host.insertBefore(asciiLayerEl, asciiScrimEl);
    } else {
      host.appendChild(asciiLayerEl);
      host.appendChild(asciiScrimEl);
    }
    lastHoleSignature = '';
  }

  function ensureAsciiBackdrop(pass) {
    const resolvedShell = pass ? pass.host('shell') : queryHost(document, 'shell');
    if (asciiLayerEl?.isConnected && asciiScrimEl?.isConnected) {
      if (resolvedShell && asciiLayerEl.parentElement !== resolvedShell) {
        mountBackdropInto(resolvedShell);
        asciiController?.refresh?.();
      }
      return;
    }
    const hostShell = resolvedShell || document.body;
    if (!hostShell) return;

    syncSoundController();
    asciiController = safeDestroy(asciiController);
    asciiLayerEl = removeEl(asciiLayerEl);
    asciiScrimEl = removeEl(asciiScrimEl);
    asciiLayerEl = mkOwned('div', 'at-ascii-layer', { 'aria-hidden': 'true' });
    asciiScrimEl = mkOwned('div', 'at-ascii-scrim', { 'aria-hidden': 'true' });
    mountBackdropInto(hostShell);

    asciiController = createAsciiBackground({
      container: asciiLayerEl,
      scene: currentConfig.asciiScene,
      opacity: currentConfig.asciiOpacity,
      reducedMotion: currentConfig.reducedMotion
    });
    if (pdfViewerActive) asciiController?.setStaticHold?.(true);
  }

  function isInsidePdfViewer(node) {
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    if (!el) return false;
    if (activePdfRootEl?.isConnected && (activePdfRootEl === el || activePdfRootEl.contains?.(el))) return true;
    const pdfRoot = el.closest?.(PDF_VIEWER_SELECTORS.root);
    if (pdfRoot) { activePdfRootEl = pdfRoot; return true; }
    return false;
  }

  function syncPdfViewerSafeMode() {
    const root = document.documentElement;
    if (destroyed || zenHidden) {
      pdfViewerActive = false;
      activePdfRootEl = null;
      setAttr(root, 'data-ag-pdf-active', null);
      asciiController?.setStaticHold?.(false);
      return false;
    }
    const found = findVisiblePdfViewer(document);
    activePdfRootEl = found || null;
    const nextActive = Boolean(found);
    if (nextActive !== pdfViewerActive) {
      pdfViewerActive = nextActive;
      asciiController?.setStaticHold?.(pdfViewerActive);
    }
    setAttr(root, 'data-ag-pdf-active', pdfViewerActive ? '1' : null);
    return pdfViewerActive;
  }

  function ensureBrowserHoleMaskSvg() {
    if (holeMaskSvgEl?.isConnected && holeMaskEl && holeMaskBgRectEl && holeMaskCutoutPathEl) return true;
    const parent = document.body || document.documentElement;
    if (!parent || typeof document.createElementNS !== 'function') return false;
    const existing = document.getElementById(HOLE_MASK_SVG_ID);
    if (existing && existing !== holeMaskSvgEl) existing.remove();

    holeMaskSvgEl = mkSvg('svg', { id: HOLE_MASK_SVG_ID, width: '0', height: '0', 'aria-hidden': 'true', 'data-ag-atelier-owned': '1' });
    holeMaskSvgEl.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;overflow:hidden;';
    const defs = mkSvg('defs');
    holeMaskEl = mkSvg('mask', { id: HOLE_MASK_ID, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse', 'mask-type': 'luminance' });
    holeMaskBgRectEl = mkSvg('rect', { fill: 'white' });
    holeMaskCutoutPathEl = mkSvg('path', { fill: 'black' });

    holeMaskEl.appendChild(holeMaskBgRectEl);
    holeMaskEl.appendChild(holeMaskCutoutPathEl);
    defs.appendChild(holeMaskEl);
    holeMaskSvgEl.appendChild(defs);
    parent.appendChild(holeMaskSvgEl);
    return true;
  }

  const clearMaskStylesFromNode = (el) => {
    if (el?.style) for (const p of ['mask-image', '-webkit-mask-image', 'clip-path']) el.style.removeProperty(p);
  };

  function syncHoleResizeTargets(targetEls) {
    if (typeof ResizeObserver !== 'function') return;
    if (!targetEls?.length) {
      if (holeResizeObserver && observedHoleEls.size > 0) { holeResizeObserver.disconnect(); observedHoleEls.clear(); }
      return;
    }
    holeResizeObserver ||= new ResizeObserver(() => { if (!destroyed && !zenHidden) syncBrowserHoleCutout(); });
    const nextSet = new Set(targetEls);
    if (asciiLayerEl?.isConnected) nextSet.add(asciiLayerEl);
    for (const prev of [...observedHoleEls]) {
      if (!nextSet.has(prev) || !prev.isConnected) { try { holeResizeObserver.unobserve(prev); } catch {} observedHoleEls.delete(prev); }
    }
    for (const next of nextSet) {
      if (!observedHoleEls.has(next) && next.isConnected) { try { holeResizeObserver.observe(next); observedHoleEls.add(next); } catch {} }
    }
  }

  function stopHoleTrackingLoop() {
    if (holeTrackRafId) { window.cancelAnimationFrame(holeTrackRafId); holeTrackRafId = 0; }
    holeTrackUntil = 0;
  }

  function clearBrowserHoleCutout() {
    lastHoleSignature = ''; lastHoleActive = false; lastHoleCount = 0;
    clearMaskStylesFromNode(asciiLayerEl);
    clearMaskStylesFromNode(asciiScrimEl);
    syncHoleResizeTargets([]);
    stopHoleTrackingLoop();
    setAttr(document.documentElement, 'data-ag-browser-hole', null);
  }

  function syncBrowserHoleCutout() {
    if (destroyed || zenHidden) { clearBrowserHoleCutout(); return; }
    const root = document.documentElement;
    // Fast O(1) exit when no browser hole is flagged or active
    if (
      !hasActiveBrowserHoleFlag(document) && !lastHoleActive && lastHoleCount === 0 && !lastHoleSignature &&
      !(!pdfViewerActive && document.querySelector?.('[data-browser-hole]:not([data-browser-hole="false"])'))
    ) {
      setAttr(root, 'data-ag-browser-hole', null);
      return;
    }

    const layerRect = asciiLayerEl?.isConnected && typeof asciiLayerEl.getBoundingClientRect === 'function'
      ? asciiLayerEl.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth || 0, height: window.innerHeight || 0 };

    const { active, holes, elements } = collectBrowserHoleRects(document, layerRect);
    lastHoleActive = Boolean(active);
    lastHoleCount = holes.length;
    setAttr(root, 'data-ag-browser-hole', lastHoleActive ? '1' : null);

    if (holes.length === 0 || !asciiLayerEl?.isConnected) {
      if (lastHoleSignature) {
        lastHoleSignature = '';
        clearMaskStylesFromNode(asciiLayerEl);
        clearMaskStylesFromNode(asciiScrimEl);
      }
      syncHoleResizeTargets([]);
      return;
    }

    syncHoleResizeTargets(elements);
    const w = Math.max(1, Math.round(layerRect.width * 100) / 100);
    const h = Math.max(1, Math.round(layerRect.height * 100) / 100);
    const cutoutPathD = holes.map(buildRoundedRectPath).filter(Boolean).join(' ');
    if (!cutoutPathD) return;

    const sig = w + 'x' + h + '|' + cutoutPathD;
    const maskRef = 'url(#' + HOLE_MASK_ID + ')';
    const maskTargets = [asciiLayerEl, asciiScrimEl].filter((el) => el?.isConnected);
    const needsApply = sig !== lastHoleSignature || (SUPPORTS_SVG_MASK
      ? !holeMaskSvgEl?.isConnected || maskTargets.some((el) => el.style.maskImage !== maskRef)
      : !asciiLayerEl.style.clipPath);
    if (!needsApply) return;
    lastHoleSignature = sig;

    if (SUPPORTS_SVG_MASK && ensureBrowserHoleMaskSvg()) {
      setAttrs(holeMaskEl, { x: '0', y: '0', width: w, height: h });
      setAttrs(holeMaskBgRectEl, { x: '-2', y: '-2', width: w + 4, height: h + 4 });
      holeMaskCutoutPathEl.setAttribute('d', cutoutPathD);
      for (const el of maskTargets) {
        el.style.removeProperty('clip-path');
        el.style.webkitMaskImage = maskRef;
        el.style.maskImage = maskRef;
      }
      return;
    }

    const fallbackClip = "path(evenodd, 'M0 0H" + w + "V" + h + "H0Z " + cutoutPathD + "')";
    for (const el of maskTargets) {
      el.style.removeProperty('mask-image');
      el.style.removeProperty('-webkit-mask-image');
      el.style.clipPath = fallbackClip;
    }
  }

  function startHoleTrackingBurst(durationMs) {
    if (destroyed || zenHidden) return;
    if (durationMs > 0) holeTrackUntil = Math.max(holeTrackUntil, nowPerfMs() + durationMs);
    if (holeTrackRafId) return;
    const tick = () => {
      holeTrackRafId = 0;
      if (destroyed || zenHidden) return;
      syncBrowserHoleCutout();
      if (holePointerDragging || nowPerfMs() < holeTrackUntil) holeTrackRafId = window.requestAnimationFrame(tick);
    };
    holeTrackRafId = window.requestAnimationFrame(tick);
  }

  const holeActiveNow = () => lastHoleActive || hasActiveBrowserHoleFlag(document);
  const refreshHole = (burstMs = 0) => { syncBrowserHoleCutout(); if (burstMs && holeActiveNow()) startHoleTrackingBurst(burstMs); };
  const holeDragListeners = [
    [window, 'pointerup', handleBrowserHolePointerUp, true],
    [window, 'pointercancel', handleBrowserHolePointerUp, true],
    [window, 'blur', handleBrowserHolePointerUp]
  ];
  const holeBaseListeners = [
    [window, 'resize', handleBrowserHoleResize],
    [document, 'pointerdown', handleBrowserHolePointerDown, true],
    [document, 'transitionrun', handleBrowserHoleTransition, true],
    [document, 'transitionend', handleBrowserHoleTransition, true]
  ];

  function handleBrowserHoleResize() { if (!destroyed && !zenHidden && holeActiveNow()) refreshHole(220); }
  function handleBrowserHolePointerUp() {
    if (!holePointerDragging) return;
    holePointerDragging = false;
    toggleListeners(holeDragListeners, false);
    if (!destroyed && !zenHidden) { syncBrowserHoleCutout(); startHoleTrackingBurst(160); }
  }
  function handleBrowserHolePointerDown(ev) {
    if (destroyed || zenHidden || !holeActiveNow()) return;
    const target = ev?.target;
    const triggerSel = BROWSER_HOLE_SELECTORS?.resizeTriggers;
    if (target?.nodeType === 1 && triggerSel && target.closest?.(triggerSel)) {
      holePointerDragging = true;
      toggleListeners(holeDragListeners, true);
      startHoleTrackingBurst(0);
    }
  }
  function handleBrowserHoleTransition(ev) {
    if (destroyed || zenHidden || !holeActiveNow()) return;
    if (ev?.type === 'transitionrun') startHoleTrackingBurst(650);
    else syncBrowserHoleCutout();
  }

  function ensureHoleBodyObserved() {
    if (!holeBodyObserved && holeAttrObserver && document.body) {
      holeAttrObserver.observe(document.body, { attributes: true, attributeFilter: HOLE_ATTRS });
      holeBodyObserved = true;
    }
  }

  function installBrowserHoleTrackers() {
    toggleListeners(holeBaseListeners, true);
    if (typeof MutationObserver === 'function' && !holeAttrObserver) {
      holeAttrObserver = new MutationObserver(() => { if (!destroyed && !zenHidden) refreshHole(650); });
      if (document.documentElement) holeAttrObserver.observe(document.documentElement, { attributes: true, attributeFilter: HOLE_ATTRS });
      ensureHoleBodyObserved();
    }
  }

  function teardownBrowserHoleTrackers() {
    holePointerDragging = false;
    stopHoleTrackingLoop();
    toggleListeners(holeBaseListeners, false);
    toggleListeners(holeDragListeners, false);
    holeAttrObserver?.disconnect(); holeAttrObserver = null; holeBodyObserved = false;
    holeResizeObserver?.disconnect(); holeResizeObserver = null;
    observedHoleEls.clear();
    clearBrowserHoleCutout();
    holeMaskSvgEl = removeEl(holeMaskSvgEl);
    holeMaskEl = holeMaskBgRectEl = holeMaskCutoutPathEl = null;
  }

  function mountSlotIntoTarget(slotEl, paneToolbar, legacyTitleBar) {
    slotEl.className = paneToolbar
      ? 'at-live-settings-slot at-pane-toolbar-slot'
      : legacyTitleBar ? 'at-live-settings-slot' : 'at-live-settings-slot at-floating-settings-slot';
    if (paneToolbar) {
      if (slotEl.parentElement !== paneToolbar || slotEl !== paneToolbar.firstElementChild) {
        paneToolbar.insertBefore(slotEl, paneToolbar.firstChild);
      }
      return;
    }
    const target = legacyTitleBar || document.body;
    if (slotEl.parentElement !== target) target.appendChild(slotEl);
  }

  function ensureHeaderControls() {
    if (!document.body) return;
    const workbenchRight = document.querySelector('.at-topbar-right');
    const paneToolbar = !workbenchRight ? document.querySelector('[data-testid="pane-titlebar-toolbar"]') : null;
    const legacyTitleBar = !workbenchRight && !paneToolbar ? document.querySelector('[data-testid="title-menu-bar"]') : null;

    if (settingsPopoverController && cachedSettingsRootEl?.isConnected) {
      if (injectedTopbarEl?.isConnected) {
        if (paneToolbar && injectedTopbarEl.parentElement !== paneToolbar) mountSlotIntoTarget(injectedTopbarEl, paneToolbar, null);
        else if (!paneToolbar && legacyTitleBar && injectedTopbarEl.parentElement !== legacyTitleBar) mountSlotIntoTarget(injectedTopbarEl, null, legacyTitleBar);
      }
      return;
    }

    const existingRoot = document.querySelector('.at-settings-root');
    if (settingsPopoverController && existingRoot) { cachedSettingsRootEl = existingRoot; return; }

    settingsPopoverController = safeDestroy(settingsPopoverController);
    cachedSettingsRootEl = null;
    injectedTopbarEl = removeEl(injectedTopbarEl);

    let rightMount = workbenchRight;
    if (!rightMount) {
      injectedTopbarEl = mkOwned('div');
      mountSlotIntoTarget(injectedTopbarEl, paneToolbar, legacyTitleBar);
      rightMount = injectedTopbarEl;
    }
    if (!existingRoot) {
      settingsPopoverController = createSettingsPopover({
        mountEl: rightMount,
        config: currentConfig,
        sound: soundController,
        version: VERSION,
        onOpen() { if (!pdfViewerActive && !zenHidden) asciiController?.prewarm?.(); },
        onSceneHover(sceneId) { if (!pdfViewerActive && !zenHidden) asciiController?.prewarmScene?.(sceneId); },
        onConfigChange(_nextCfg, patch) { updateLocalConfig(patch, true); },
        onUninstall() { sendHostControl({ action: 'uninstall' }); destroyAtelier(); }
      });
      cachedSettingsRootEl = rightMount.querySelector('.at-settings-root');
    }
  }

  function clampLevelToList(level, levels) {
    if (!Array.isArray(levels) || levels.length === 0) return 'high';
    if (levels.includes(level)) return level;
    return level === 'xhigh' ? levels[levels.length - 1] : levels[Math.min(levels.length - 1, Math.max(0, levels.length - 2))];
  }

  function restoreHiddenNativeEffortNodes() {
    for (const node of hiddenNativeNodes) {
      if (!node) continue;
      const prev = node.getAttribute('data-ag-atelier-prev-display');
      if (prev !== null) { node.style.display = prev; node.removeAttribute('data-ag-atelier-prev-display'); }
      else node.style.removeProperty('display');
      node.removeAttribute('data-ag-atelier-hidden-native');
    }
    hiddenNativeNodes = [];
    mountedPanelEl?.removeAttribute('data-ag-atelier-effort-submenu');
  }

  function hideNativeNode(node) {
    if (!node || hiddenNativeNodes.includes(node)) return;
    node.setAttribute('data-ag-atelier-prev-display', node.style.display || '');
    node.setAttribute('data-ag-atelier-hidden-native', '1');
    node.style.display = 'none';
    hiddenNativeNodes.push(node);
  }

  function clearSubmenuGuards() {
    if (typeof submenuGuardCleanup === 'function') { try { submenuGuardCleanup(); } catch {} submenuGuardCleanup = null; }
    mountedIsSubmenu = false; submenuDirty = false; pendingSubmenuLevel = null; submenuCommitted = false;
  }

  function flushPendingSubmenuEffort() {
    if (!mountedIsSubmenu || !submenuDirty || submenuCommitted || !pendingSubmenuLevel || !mountedPanelEl?.isConnected) return false;
    submenuCommitted = true;
    const res = activateNativeEffortOption(pendingSubmenuLevel, mountedPanelEl);
    updateLocalConfig({ effortLevel: res.level || pendingSubmenuLevel }, true);
    return res.activated;
  }

  function attachSubmenuStayOpenGuards(panelEl, mountEl) {
    const stopInside = (ev) => ev.stopPropagation();
    const onWindowPointerDown = (ev) => {
      if (!mountedPanelEl?.isConnected) return;
      const target = ev.target;
      if (target && mountedPanelEl.contains(target)) return;
      const otherItem = target?.closest?.('[role="menuitem"]');
      if (otherItem && otherItem.getAttribute('aria-expanded') !== 'true') return;
      flushPendingSubmenuEffort();
    };
    const onWindowKeyDown = (ev) => {
      if (mountedPanelEl?.isConnected && (ev.key === 'Enter' || ev.key === 'Escape')) flushPendingSubmenuEffort();
    };
    const guards = [
      ...['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'].map((ev) => [mountEl, ev, stopInside]),
      [window, 'pointerdown', onWindowPointerDown, true],
      [window, 'keydown', onWindowKeyDown, true]
    ];
    toggleListeners(guards, true);
    submenuGuardCleanup = () => toggleListeners(guards, false);
  }

  function teardownEffortSlider() {
    clearSubmenuGuards();
    effortSliderController = safeDestroy(effortSliderController);
    soundController?.setCosmosStream(false);
    effortMountEl = removeEl(effortMountEl);
    restoreHiddenNativeEffortNodes();
    mountedPanelEl = null;
  }

  function reconcileModelSelectorPanel() {
    const found = currentConfig.effortSlider ? findNativeEffortPanel(document) : null;
    if (!found?.panelEl?.isConnected || found.nativeInfo.levels.length < 2) {
      if (effortSliderController) teardownEffortSlider();
      return;
    }

    const { panelEl, isSubmenu, nativeInfo } = found;
    const resolvedLevel = nativeInfo.activeLevel || clampLevelToList(currentConfig.effortLevel, nativeInfo.levels);

    if (effortSliderController && mountedPanelEl === panelEl && effortMountEl?.isConnected) {
      const displayLevel = mountedIsSubmenu && submenuDirty && pendingSubmenuLevel
        ? clampLevelToList(pendingSubmenuLevel, nativeInfo.levels)
        : resolvedLevel;
      if (typeof effortSliderController.setLevels === 'function') effortSliderController.setLevels(nativeInfo.levels, displayLevel);
      else effortSliderController.setLevel(displayLevel);
      return;
    }

    teardownEffortSlider();
    mountedPanelEl = panelEl;
    mountedIsSubmenu = Boolean(isSubmenu);
    effortMountEl = mkOwned('div', 'at-effort-mount');

    const nativeGroup = nativeInfo.groupEl && nativeInfo.groupEl !== panelEl ? nativeInfo.groupEl : null;
    if (nativeGroup) hideNativeNode(nativeGroup);
    if (isSubmenu) {
      panelEl.setAttribute('data-ag-atelier-effort-submenu', '1');
      if (!nativeGroup) for (const opt of nativeInfo.options) hideNativeNode(opt.el);
      panelEl.appendChild(effortMountEl);
      attachSubmenuStayOpenGuards(panelEl, effortMountEl);
    } else if (nativeGroup?.parentNode) {
      nativeGroup.parentNode.insertBefore(effortMountEl, nativeGroup.nextSibling);
    } else {
      panelEl.appendChild(effortMountEl);
    }

    effortSliderController = createEffortSlider({
      mountEl: effortMountEl,
      panelEl,
      levels: nativeInfo.levels,
      initialLevel: resolvedLevel,
      scene: currentConfig.asciiScene,
      spillIntensity: currentConfig.effortSpill,
      reducedMotion: currentConfig.reducedMotion,
      sound: soundController,
      onChange(nextLevel) {
        if (isSubmenu) {
          // Keep Base-UI submenu open while dragging/clicking; commit natively on dismiss
          submenuDirty = true; submenuCommitted = false; pendingSubmenuLevel = nextLevel;
          updateLocalConfig({ effortLevel: nextLevel }, true);
          return;
        }
        const res = activateNativeEffortOption(nextLevel, panelEl);
        updateLocalConfig({ effortLevel: res.level || nextLevel }, true);
      }
    });
  }

  function inferEffortFromText(raw) {
    const txt = String(raw || '').trim().toLowerCase();
    if (/extra\\s*high|\\bx-?high\\b|\\bmax\\b/.test(txt)) return 'xhigh';
    if (/\\blow\\b/.test(txt)) return 'low';
    if (/\\bmed(?:ium)?\\b/.test(txt)) return 'medium';
    if (/\\bhigh\\b/.test(txt)) return 'high';
    return null;
  }

  function syncTriggerEffortTheme(levelOverride, pass) {
    const triggerEl = pass ? pass.host('modelSelectorTrigger') : queryHost(document, 'modelSelectorTrigger');
    if (!triggerEl) {
      resolvedEffortLevel = levelOverride || currentConfig.effortLevel || 'high';
      if (!zenHidden) setAttr(document.documentElement, 'data-ag-effort', resolvedEffortLevel);
      return;
    }

    let badgeEl = cachedBadgeEl?.isConnected && triggerEl.contains(cachedBadgeEl)
      ? cachedBadgeEl
      : triggerEl.querySelector('.at-model-effort-text, .at-model-effort-pill');
    if (!badgeEl) {
      for (const sp of triggerEl.querySelectorAll('span')) {
        if (/^(?:·\\s*)?(?:low|medium|med|high|extra\\s*high|xhigh)$/.test((sp.textContent || '').trim().toLowerCase())) {
          badgeEl = sp; break;
        }
      }
    }
    cachedBadgeEl = badgeEl || null;

    const badgeText = badgeEl?.textContent || '';
    const nextLevel = inferEffortFromText(badgeText) || inferEffortFromText(triggerEl.getAttribute('aria-label') || '') || levelOverride || currentConfig.effortLevel || 'high';
    resolvedEffortLevel = nextLevel;
    if (!zenHidden) setAttr(document.documentElement, 'data-ag-effort', nextLevel);

    const isTagged = (el) => el.dataset.effort === nextLevel && el.getAttribute('data-ag-atelier-effort-badge') === '1';
    if (isTagged(triggerEl) && badgeEl && isTagged(badgeEl) && badgeText === lastSyncedBadgeText) return;

    for (const el of badgeEl ? [triggerEl, badgeEl] : [triggerEl]) {
      setAttrs(el, { 'data-effort': nextLevel, 'data-ag-atelier-effort-badge': '1' });
    }
    if (badgeEl) lastSyncedBadgeText = badgeText;
  }

  function clearZenToast() {
    zenToastTimer = clearTimer(zenToastTimer);
    zenToastRemoveTimer = clearTimer(zenToastRemoveTimer);
    if (zenToastEl) {
      try { if (zenToastEl.matches?.(':popover-open')) zenToastEl.hidePopover?.(); } catch {}
      zenToastEl = removeEl(zenToastEl);
    }
  }

  function showZenToast(message) {
    if (destroyed || !document.body) return;
    clearZenToast();
    const toast = mkOwned('div', 'at-zen-toast', { 'data-ag-zen-toast': '1', role: 'status', 'aria-live': 'polite' });
    toast.textContent = message;
    const usePopover = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover') && typeof toast.showPopover === 'function';
    if (usePopover) toast.setAttribute('popover', 'manual');
    document.body.appendChild(toast);
    zenToastEl = toast;
    if (usePopover) { try { toast.showPopover(); } catch {} }
    try { document.ariaNotify?.(message); } catch {}

    zenToastTimer = window.setTimeout(() => {
      zenToastTimer = 0;
      if (zenToastEl !== toast || (document.activeElement && toast.contains(document.activeElement))) return;
      toast.classList.add('is-leaving');
      zenToastRemoveTimer = window.setTimeout(() => {
        zenToastRemoveTimer = 0;
        if (zenToastEl === toast) clearZenToast();
      }, 180);
    }, Math.max(0, ZEN_TOAST_DURATION_MS - 180));
  }

  function setZenNodeHidden(node, hide) {
    if (!node) return;
    setAttr(node, 'data-ag-zen-hidden', hide ? '1' : null);
    node.hidden = hide;
    if (hide) node.style.display = 'none';
    else node.style.removeProperty('display');
  }

  function syncZenDomVisibility() {
    if (zenHidden) {
      try { settingsPopoverController?.close(); } catch {}
      if (effortSliderController) teardownEffortSlider();
      clearBrowserHoleCutout();
      syncPdfViewerSafeMode();
    }
    const sel = zenHidden
      ? '.at-ascii-layer, .at-ascii-scrim, .at-live-settings-slot, .at-settings-root, .at-effort-section, .at-effort-backdrop'
      : '[data-ag-zen-hidden="1"]';
    for (const n of new Set([asciiLayerEl, asciiScrimEl, injectedTopbarEl, cachedSettingsRootEl, ...document.querySelectorAll(sel)])) {
      setZenNodeHidden(n, zenHidden);
    }
    asciiController?.setPaused?.(zenHidden);
  }

  function setZen(nextHidden, options = {}) {
    if (destroyed) return false;
    const wantHidden = Boolean(nextHidden);
    if (wantHidden === zenHidden) return zenHidden;
    zenHidden = wantHidden;
    ensureStylesheet();
    applyRootAttributes();
    syncSoundController();
    syncZenDomVisibility();
    if (!zenHidden) reconcileDom(true);
    if (!options.silent) showZenToast(zenHidden ? 'Atelier hidden · Alt+Shift+Z to restore' : 'Atelier restored');
    return zenHidden;
  }

  const toggleZen = () => setZen(!zenHidden);

  function toggleSettingsPopover() {
    if (destroyed) return false;
    if (zenHidden) setZen(false, { silent: true });
    ensureHeaderControls();
    if (!settingsPopoverController) return false;
    if (typeof settingsPopoverController.toggle === 'function') { settingsPopoverController.toggle(); return true; }
    const pop = cachedSettingsRootEl?.querySelector?.('.at-popover') || document.querySelector('.at-popover');
    let open = Boolean(pop && (pop.dataset.open === 'true' || pop.classList.contains('is-open')));
    if (pop && !open) { try { open = Boolean(pop.matches?.(':popover-open')); } catch {} }
    if (open) settingsPopoverController.close(); else settingsPopoverController.open();
    return !open;
  }

  function classifyNativeSoundUrl(url) {
    if (typeof url !== 'string' || !url) return '';
    return NATIVE_DONE_SOUND_RE.test(url) ? 'done' : NATIVE_APPROVAL_SOUND_RE.test(url) ? 'approval' : '';
  }

  function playAtelierChime(kind) {
    const method = kind === 'approval' ? 'playApprovalNeeded' : 'playTaskComplete';
    if (typeof soundController?.[method] === 'function') {
      lastAtelierChimeKind = kind;
      lastAtelierChimeAt = nowPerfMs();
      soundController[method]();
    }
  }

  function detectRecentNativeChimeKind() {
    const now = nowPerfMs();
    if (lastNativeChimeKind && now - lastNativeChimeAt <= NATIVE_CHIME_WINDOW_MS) return lastNativeChimeKind;
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      try {
        const entries = performance.getEntriesByType('resource');
        for (let i = entries.length - 1, min = Math.max(0, entries.length - 16); i >= min; i -= 1) {
          const e = entries[i];
          const kind = classifyNativeSoundUrl(e?.name);
          if (!kind) continue;
          const finishedAt = Number.isFinite(e.responseEnd) && e.responseEnd > 0 ? e.responseEnd : (Number.isFinite(e.startTime) ? e.startTime : 0);
          if (now - finishedAt <= NATIVE_CHIME_WINDOW_MS) {
            lastNativeChimeKind = kind; lastNativeChimeAt = finishedAt;
            return kind;
          }
        }
      } catch {}
    }
    return lastAtelierChimeKind && now - lastAtelierChimeAt <= NATIVE_CHIME_WINDOW_MS ? lastAtelierChimeKind : '';
  }

  function installNativeChimeSuppressor() {
    if (typeof PerformanceObserver === 'function' && !resourceObserver) {
      try {
        resourceObserver = new PerformanceObserver((list) => {
          if (destroyed) return;
          for (const e of list.getEntries()) {
            const kind = classifyNativeSoundUrl(e?.name);
            if (kind) { lastNativeChimeKind = kind; lastNativeChimeAt = nowPerfMs(); }
          }
        });
        resourceObserver.observe({ type: 'resource', buffered: false });
      } catch { resourceObserver = null; }
    }

    if (typeof HTMLMediaElement === 'undefined' || !HTMLMediaElement.prototype || origMediaPlay) return;
    const nativePlay = HTMLMediaElement.prototype.play;
    if (typeof nativePlay !== 'function') return;

    origMediaPlay = nativePlay;
    wrappedMediaPlay = function atelierMediaPlayGuard() {
      const intercept = !destroyed && !zenHidden && currentConfig.soundEffects && currentConfig.completionChime;
      if (intercept && this?.isConnected === false && !this.srcObject) {
        const isAudio = (typeof HTMLAudioElement !== 'undefined' && this instanceof HTMLAudioElement) || String(this.tagName || '').toUpperCase() === 'AUDIO';
        if (isAudio) {
          const src = String(this.currentSrc || this.src || '');
          const kind = classifyNativeSoundUrl(src) || (src.startsWith('blob:') ? detectRecentNativeChimeKind() : '');
          if (kind) {
            // Dispatch 'ended' so host revokes its blob URL cleanly without leaking
            const audioEl = this;
            try { window.setTimeout(() => { try { if (typeof Event === 'function') audioEl.dispatchEvent?.(new Event('ended')); } catch {} }, 0); } catch {}
            playAtelierChime(kind);
            return Promise.resolve();
          }
        }
      }
      return origMediaPlay.apply(this, arguments);
    };

    try { HTMLMediaElement.prototype.play = wrappedMediaPlay; }
    catch { origMediaPlay = wrappedMediaPlay = null; }
  }

  function teardownNativeChimeSuppressor() {
    if (resourceObserver) { try { resourceObserver.disconnect(); } catch {} resourceObserver = null; }
    if (origMediaPlay && typeof HTMLMediaElement !== 'undefined' && HTMLMediaElement.prototype?.play === wrappedMediaPlay) {
      try { HTMLMediaElement.prototype.play = origMediaPlay; } catch {}
    }
    origMediaPlay = wrappedMediaPlay = null;
  }

  function getActiveConversationContext() {
    let convViewEl = null, domId = '', routeKey = '';
    try {
      convViewEl = queryHost(document, 'conversationView');
      if (typeof convViewEl?.getAttribute === 'function') {
        domId = (convViewEl.getAttribute('data-cascade-id') || convViewEl.getAttribute('data-conversation-id') || convViewEl.getAttribute('data-chat-drop-id') || convViewEl.getAttribute('data-thread-id') || '').trim();
      }
    } catch {}
    try {
      const loc = window.location;
      if (loc) {
        const pathname = typeof loc.pathname === 'string' ? loc.pathname : '';
        const search = typeof loc.search === 'string' ? loc.search : '';
        const hash = typeof loc.hash === 'string' ? loc.hash : '';
        routeKey = pathname + search + (pathname === '/' || !pathname ? hash : '');
      }
    } catch {}
    if (domId) return { key: routeKey ? routeKey + '|' + domId : domId, convViewEl };
    if (routeKey) return { key: routeKey, convViewEl };
    try {
      const row = document.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"], [data-testid="conversation-row-sidebar"][aria-current="page"], .at-nav-item.is-active');
      const rowKey = (row?.getAttribute('data-cascade-id') || row?.getAttribute('data-conversation-id') || row?.textContent || '').trim();
      if (rowKey) return { key: 'row:' + rowKey, convViewEl };
    } catch {}
    return { key: '', convViewEl };
  }

  function markConversationSwitch() {
    if (destroyed) return;
    conversationSwitchUntil = Math.max(conversationSwitchUntil, Date.now() + CONVERSATION_SWITCH_SETTLE_MS);
    agentBusySince = 0;
  }

  function handleConversationNavigation() {
    if (destroyed) return;
    markConversationSwitch();
    scheduleAgentStateCheck();
  }

  function evaluateAgentLifecycleState() {
    if (destroyed || typeof detectAgentDomState !== 'function') return;
    let nextState;
    try { nextState = detectAgentDomState(document) || { busy: false, awaitingApproval: false }; } catch { return; }

    const nextBusy = Boolean(nextState.busy), nextApproval = Boolean(nextState.awaitingApproval), now = Date.now();
    const { key: nextConvKey, convViewEl: nextConvViewEl } = getActiveConversationContext();
    const prevBusy = agentBusy, prevApproval = agentAwaitingApproval;
    const isInit = !hasInitializedAgentState;
    const conversationChanged = !isInit && (nextConvKey !== activeConversationKey || Boolean(lastConversationViewEl && nextConvViewEl && nextConvViewEl !== lastConversationViewEl));

    hasInitializedAgentState = true;
    if (isInit || conversationChanged) {
      activeConversationKey = nextConvKey;
      lastConversationViewEl = nextConvViewEl;
      if (conversationChanged) conversationSwitchUntil = Math.max(conversationSwitchUntil, now + CONVERSATION_SWITCH_SETTLE_MS);
    } else if (nextConvViewEl) {
      lastConversationViewEl = nextConvViewEl;
    }

    agentBusy = nextBusy;
    agentAwaitingApproval = nextApproval;
    syncThinkingPulseAttr();

    if (isInit || conversationChanged || now < conversationSwitchUntil) {
      agentBusySince = nextBusy ? now : 0;
      return;
    }
    if (!prevBusy && nextBusy) agentBusySince = now;

    if (!zenHidden && soundController) {
      if (prevBusy && !nextBusy) {
        const dur = agentBusySince > 0 ? now - agentBusySince : 0;
        agentBusySince = 0;
        if (dur >= MIN_BUSY_FOR_CHIME_MS) playAtelierChime('done');
      }
      if (!prevApproval && nextApproval) playAtelierChime('approval');
    } else if (!nextBusy) {
      agentBusySince = 0;
    }
  }

  function scheduleAgentStateCheck() {
    if (destroyed || agentCheckTimer) return;
    agentCheckTimer = window.setTimeout(() => { agentCheckTimer = 0; evaluateAgentLifecycleState(); }, AGENT_STATE_DEBOUNCE_MS);
  }

  function handleVisibilityChange() { if (!destroyed) { syncWindowBlurredAttr(); scheduleAgentStateCheck(); } }
  function handleWindowBlur() { if (!destroyed) { windowBlurred = true; syncWindowBlurredAttr(); } }
  function handleWindowFocus() { if (!destroyed) { windowBlurred = false; syncWindowBlurredAttr(); } }

  function markAllDirty() {
    dirtyBackdrop = dirtyHeader = dirtyModelPanel = dirtyBadge = dirtyHole = dirtyPdf = true;
  }

  function hasAnyDirtyFlag() {
    return dirtyBackdrop || dirtyHeader || dirtyModelPanel || dirtyBadge || dirtyHole || dirtyPdf;
  }

  function reconcileDom(full = false) {
    if (destroyed) return;
    if (full) markAllDirty();
    if (!cachedStyleEl?.isConnected) ensureStylesheet();
    if (full) applyRootAttributes();
    if (zenHidden) {
      if (full || hasAnyDirtyFlag()) {
        syncZenDomVisibility();
        dirtyBackdrop = dirtyHeader = dirtyModelPanel = dirtyBadge = dirtyHole = dirtyPdf = false;
      }
    } else {
      if (!asciiLayerEl?.isConnected || !asciiScrimEl?.isConnected) dirtyBackdrop = true;
      if (!cachedSettingsRootEl?.isConnected || (injectedTopbarEl && !injectedTopbarEl.isConnected)) dirtyHeader = true;
      if (mountedPanelEl && !mountedPanelEl.isConnected) dirtyModelPanel = true;
      if (cachedBadgeEl && !cachedBadgeEl.isConnected) dirtyBadge = true;

      const runBackdrop = dirtyBackdrop;
      const runPdf = dirtyPdf;
      const runHole = dirtyHole;
      const runHeader = dirtyHeader;
      const runModelPanel = dirtyModelPanel;
      const runBadge = dirtyBadge;
      dirtyBackdrop = dirtyPdf = dirtyHole = dirtyHeader = dirtyModelPanel = dirtyBadge = false;

      const pass = (runBackdrop || runBadge) ? createPassCache() : null;
      if (runBackdrop || runHole) ensureHoleBodyObserved();
      if (runBackdrop) ensureAsciiBackdrop(pass);
      if (runPdf) syncPdfViewerSafeMode();
      if (runHole) syncBrowserHoleCutout();
      if (runHeader) ensureHeaderControls();
      if (runModelPanel) reconcileModelSelectorPanel();
      if (runBadge) syncTriggerEffortTheme(undefined, pass);
    }
    if (!hasInitializedAgentState) evaluateAgentLifecycleState();
    else scheduleAgentStateCheck();
  }

  function reconcileDomFull() { reconcileDom(true); }

  function scheduleReconcile(urgent) {
    if (destroyed || (reconcileTimer && reconcileUrgent)) return;
    reconcileTimer = clearTimer(reconcileTimer);
    reconcileUrgent = Boolean(urgent);
    reconcileTimer = window.setTimeout(() => {
      reconcileTimer = 0;
      reconcileUrgent = false;
      reconcileDom(false);
    }, urgent ? FAST_RECONCILE_MS : (pdfViewerActive ? PDF_RECONCILE_MS : ROUTINE_RECONCILE_MS));
  }

  function handleScrollYield() {
    if (destroyed || zenHidden || pdfViewerActive || !asciiController?.notifyScroll) return;
    const now = nowPerfMs();
    if (now - lastScrollYieldAt < SCROLL_YIELD_THROTTLE_MS) return;
    lastScrollYieldAt = now;
    asciiController.notifyScroll();
  }

  function isAtelierOwnedNode(node) {
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    return Boolean(el && (el.hasAttribute?.('data-ag-atelier-owned') || el.matches?.(ATELIER_OWNED_SELECTOR) || el.closest?.(ATELIER_OWNED_SELECTOR)));
  }

  function isModelPanelRelated(node) {
    if (!node || node.nodeType !== 1) return false;
    if (mountedPanelEl && (node === mountedPanelEl || mountedPanelEl.contains?.(node))) return true;
    return Boolean(node.matches?.(MODEL_PANEL_HINT_SELECTOR) || node.closest?.(MODEL_PANEL_HINT_SELECTOR));
  }

  function isModelPanelMutation(mutation) {
    if (isModelPanelRelated(mutation.target)) return true;
    if (mutation.type !== 'childList') return false;
    const added = mutation.addedNodes;
    for (const n of added) {
      if (n.nodeType !== 1) continue;
      if (isModelPanelRelated(n)) return true;
      if (added.length <= 4 && n.firstElementChild && (n.childElementCount || 0) <= 8 && n.querySelector?.(MODEL_PANEL_HINT_SELECTOR)) return true;
    }
    for (const n of mutation.removedNodes) { if (n.nodeType === 1 && isModelPanelRelated(n)) return true; }
    return false;
  }

  function isMutationPurelyAtelierOwned(mutation) {
    if (isAtelierOwnedNode(mutation.target)) return true;
    if (mutation.type === 'childList' && mutation.addedNodes.length > 0 && mutation.removedNodes.length === 0) {
      for (const n of mutation.addedNodes) { if (!isAtelierOwnedNode(n)) return false; }
      return true;
    }
    return false;
  }

  function updateLocalConfig(patchOrFull, notifyHost) {
    if (destroyed) return currentConfig;
    currentConfig = mergeConfig(currentConfig, patchOrFull);
    applyRootAttributes();
    syncSoundController();
    if (asciiController) {
      asciiController.setScene(currentConfig.asciiScene);
      asciiController.setOpacity(currentConfig.asciiOpacity);
      asciiController.setReducedMotion(currentConfig.reducedMotion);
      asciiController.setPaused?.(zenHidden);
    }
    settingsPopoverController?.updateConfig(currentConfig);
    syncTriggerEffortTheme(currentConfig.effortLevel);
    syncThinkingPulseAttr();

    if (zenHidden) {
      if (effortSliderController) teardownEffortSlider();
    } else if (!currentConfig.effortSlider) {
      teardownEffortSlider();
    } else {
      const hadSlider = Boolean(effortSliderController);
      reconcileModelSelectorPanel();
      if (hadSlider && effortSliderController) {
        effortSliderController.setLevel(currentConfig.effortLevel);
        effortSliderController.setScene?.(currentConfig.asciiScene);
        effortSliderController.setSpillIntensity(currentConfig.effortSpill);
        effortSliderController.setReducedMotion(currentConfig.reducedMotion);
      }
    }

    if (notifyHost) sendHostControl({ action: 'setConfig', patch: patchOrFull, config: currentConfig });
    return { ...currentConfig };
  }

  function diagnose() {
    const selectors = {};
    for (const key of Object.keys(HOST_SELECTORS || {})) {
      try { selectors[key] = queryHostAll(document, key).length; } catch { selectors[key] = 0; }
    }
    return {
      version: VERSION,
      platform: HOST_PLATFORM,
      scene: currentConfig.asciiScene,
      zenHidden,
      agentBusy,
      awaitingApproval: agentAwaitingApproval,
      browserHole: { active: lastHoleActive, count: lastHoleCount },
      pdfSafeMode: pdfViewerActive,
      selectors,
      webgl: asciiController?.getDebugInfo?.() ?? null,
      sound: soundController ? soundController.getStats() : null,
      config: { ...currentConfig }
    };
  }

  // Global keyboard shortcuts (layout-independent via ev.code): Alt+Shift+A (Settings), Alt+Shift+Z (Zen)
  function handleAtelierShortcutKeydown(ev) {
    if (destroyed || ev.repeat || ev.isComposing || !ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.code === 'KeyA' || ev.code === 'KeyZ') {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.code === 'KeyA') toggleSettingsPopover(); else toggleZen();
    }
  }

  function handleAudioGestureUnlock() { if (!destroyed && !zenHidden) soundController?.unlock(); }

  function handleAudioKeydown(ev) {
    if (destroyed || zenHidden || !soundController || ev?.isTrusted === false) return;
    soundController.unlock();
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.isComposing && ev.keyCode !== 229) {
      const t = ev.target;
      const isComposer = t?.nodeType === 1 && (t.tagName === 'TEXTAREA' || t.isContentEditable || Boolean(t.closest?.('[contenteditable="true"], [data-testid="composer-input"]')));
      if (isComposer && String(t.value !== undefined ? t.value : t.textContent || '').trim().length > 0) {
        soundController.playMessageSend();
      }
    }
  }

  function handleGlobalAstralClick(ev) {
    if (destroyed || zenHidden || !soundController || ev?.isTrusted === false) return;
    const target = ev.target;
    if (!target || target.nodeType !== 1 || typeof target.closest !== 'function') return;
    if (target.closest('.at-settings-root, .at-popover, .at-effort-section')) return;

    const navTarget = target.closest(CONVERSATION_NAV_SELECTOR);
    if (navTarget && !target.closest('[data-testid="conversation-kebab"], [data-testid="conversation-archive-button"], [aria-haspopup="menu"], [aria-haspopup="listbox"]')) {
      if (navTarget.getAttribute('data-selected') !== 'true' && navTarget.getAttribute('aria-current') !== 'page') {
        markConversationSwitch();
      }
    }
    const sendBtn = target.closest('[data-testid="send-button"], [data-testid="composer-send-button"], .at-send-btn, button[aria-label*="Send" i], button[title*="Send" i]');
    if (sendBtn && !sendBtn.disabled) soundController.playMessageSend();
  }

  const globalListeners = [
    [document, 'pointerdown', handleAudioGestureUnlock, true],
    [document, 'keydown', handleAtelierShortcutKeydown, true],
    [document, 'keydown', handleAudioKeydown, true],
    [document, 'click', handleGlobalAstralClick, true],
    [document, 'visibilitychange', handleVisibilityChange],
    [window, 'scroll', handleScrollYield, { capture: true, passive: true }],
    [window, 'blur', handleWindowBlur],
    [window, 'focus', handleWindowFocus],
    [window, 'popstate', handleConversationNavigation],
    [window, 'hashchange', handleConversationNavigation],
    [window.navigation, 'currententrychange', handleConversationNavigation]
  ];

  function destroyAtelier() {
    if (destroyed) return;
    destroyed = true;
    reconcileTimer = clearTimer(reconcileTimer);
    agentCheckTimer = clearTimer(agentCheckTimer);
    clearZenToast();
    reconcileUrgent = zenHidden = hasInitializedAgentState = agentBusy = agentAwaitingApproval = pdfViewerActive = false;
    dirtyBackdrop = dirtyHeader = dirtyModelPanel = dirtyBadge = dirtyHole = dirtyPdf = false;
    agentBusySince = conversationSwitchUntil = 0;
    lastScrollYieldAt = -SCROLL_YIELD_THROTTLE_MS;
    activeConversationKey = lastSyncedBadgeText = '';
    lastConversationViewEl = cachedStyleEl = cachedSettingsRootEl = cachedBadgeEl = activePdfRootEl = null;

    domObserver?.disconnect(); domObserver = null;
    document.removeEventListener('DOMContentLoaded', reconcileDomFull);
    toggleListeners(globalListeners, false);
    teardownNativeChimeSuppressor();
    teardownBrowserHoleTrackers();
    teardownEffortSlider();

    soundController = safeDestroy(soundController);
    settingsPopoverController = safeDestroy(settingsPopoverController);
    injectedTopbarEl = removeEl(injectedTopbarEl);
    asciiController = safeDestroy(asciiController);
    asciiLayerEl = removeEl(asciiLayerEl);
    asciiScrimEl = removeEl(asciiScrimEl);
    document.getElementById(STYLE_ID)?.remove();

    for (const el of document.querySelectorAll('[data-ag-atelier-owned="1"], .at-zen-toast')) el.remove();
    for (const el of document.querySelectorAll('[data-ag-zen-hidden="1"]')) setZenNodeHidden(el, false);
    for (const el of document.querySelectorAll('[data-ag-atelier-effort-badge="1"]')) {
      el.removeAttribute('data-ag-atelier-effort-badge');
      el.removeAttribute('data-effort');
    }
    for (const el of document.querySelectorAll('.at-chat-only-thread')) el.classList.remove('at-chat-only-thread');

    const root = document.documentElement;
    if (root) {
      for (const a of ROOT_ATTRS) root.removeAttribute(a);
      root.style?.removeProperty?.('--at-msg-box-opacity');
    }
    if (window.__agAtelier === publicApi) delete window.__agAtelier;
    delete window.__agAtelierBootConfig;
  }

  const publicApi = Object.freeze({
    version: VERSION,
    applyConfig: (patchOrConfig) => updateLocalConfig(patchOrConfig, false),
    getConfig: () => ({ ...currentConfig }),
    getSoundStats: () => (soundController ? soundController.getStats() : null),
    diagnose,
    setZen,
    toggleZen,
    destroy: destroyAtelier
  });
  window.__agAtelier = publicApi;

  installNativeChimeSuppressor();
  installBrowserHoleTrackers();
  toggleListeners(globalListeners, true);
  ensureStylesheet();
  applyRootAttributes();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reconcileDomFull, { once: true });
  else reconcileDom(true);

  if (typeof MutationObserver === 'function') {
    const matchesSelectorOrSmallSubtree = (n, sel, maxChildren) =>
      n?.nodeType === 1 && (n.matches?.(sel) || ((n.childElementCount || 0) <= maxChildren && Boolean(n.querySelector?.(sel))));
    const matchesPdfRoot = (n) => matchesSelectorOrSmallSubtree(n, PDF_VIEWER_SELECTORS.root, 16);
    const isMessageContentNode = (el) => Boolean(el && (el.matches?.(MESSAGE_CONTENT_SELECTOR) || el.closest?.(MESSAGE_CONTENT_SELECTOR)));
    const isHeaderRelated = (el) => Boolean(el && (el.matches?.(HEADER_HINT_SELECTOR) || el.closest?.(HEADER_HINT_SELECTOR)));
    const isBadgeRelated = (el) => Boolean(
      el && (
        el.matches?.(BADGE_HINT_SELECTOR) || el.closest?.(BADGE_HINT_SELECTOR) ||
        (cachedBadgeEl && (el === cachedBadgeEl || el.contains?.(cachedBadgeEl)))
      )
    );
    const isHoleRelated = (el) => Boolean(el && (el.matches?.(HOLE_NODE_SELECTOR) || el.closest?.(HOLE_NODE_SELECTOR)));
    const isShellStructural = (el) => Boolean(
      el && (el === document.documentElement || el === document.body || el.matches?.(SHELL_ROOT_SELECTOR))
    );

    domObserver = new MutationObserver((mutations) => {
      if (destroyed) return;
      let needsAgentCheck = false, isUrgent = false, hasBrowserHoleChange = false, hasPdfChange = false, sawPdfMutation = false;

      for (let i = 0, limit = Math.min(mutations.length, MAX_MUTATIONS_PER_SCAN); i < limit; i += 1) {
        const m = mutations[i];
        if (isMutationPurelyAtelierOwned(m)) continue;
        if (isInsidePdfViewer(m.target)) {
          sawPdfMutation = true;
          if (!pdfViewerActive) { dirtyPdf = true; hasPdfChange = true; }
          continue;
        }
        needsAgentCheck = true;
        const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;

        // Fast path: pure agent/user message streaming never affects topbar, backdrop, hole, PDF, or model panel
        if (isMessageContentNode(targetEl)) continue;

        if (m.type === 'attributes') {
          if (HOLE_MUT_ATTRS.includes(m.attributeName)) {
            dirtyHole = true; hasBrowserHoleChange = true;
          } else if (m.attributeName === 'data-side-panel-open') {
            dirtyPdf = true; hasPdfChange = true; dirtyHole = true;
          } else if (isModelPanelRelated(targetEl)) {
            dirtyModelPanel = true; dirtyBadge = true; isUrgent = true;
          } else if (isBadgeRelated(targetEl)) {
            dirtyBadge = true;
          } else if (isHeaderRelated(targetEl)) {
            dirtyHeader = true;
          } else if (pdfViewerActive && (m.attributeName === 'hidden' || m.attributeName === 'class')) {
            dirtyPdf = true;
          } else if ((m.attributeName === 'data-state' || m.attributeName === 'data-open') && targetEl?.matches?.('[data-radix-popper-content-wrapper], [role="menu"], [role="listbox"]')) {
            dirtyModelPanel = true; isUrgent = true;
          }
          continue;
        }

        // childList mutation outside message content
        if (isModelPanelMutation(m)) {
          dirtyModelPanel = true; dirtyBadge = true; isUrgent = true;
        } else if (targetEl === document.body) {
          dirtyModelPanel = true;
        }

        if (isShellStructural(targetEl)) {
          dirtyBackdrop = true;
          dirtyHeader = true;
        } else if (isHeaderRelated(targetEl)) {
          dirtyHeader = true;
        }

        if (isBadgeRelated(targetEl)) dirtyBadge = true;
        if (lastHoleActive || isHoleRelated(targetEl)) dirtyHole = true;

        const added = m.addedNodes;
        for (let j = 0; j < added.length && j < 4; j += 1) {
          const n = added[j];
          if (n?.nodeType !== 1) continue;
          if (!hasPdfChange && matchesPdfRoot(n)) { dirtyPdf = true; hasPdfChange = true; }
          if (!dirtyHole && matchesSelectorOrSmallSubtree(n, HOLE_NODE_SELECTOR, 8)) { dirtyHole = true; hasBrowserHoleChange = true; }
          if (!dirtyHeader && matchesSelectorOrSmallSubtree(n, HEADER_HINT_SELECTOR, 8)) dirtyHeader = true;
          if (!dirtyBadge && matchesSelectorOrSmallSubtree(n, BADGE_HINT_SELECTOR, 8)) dirtyBadge = true;
        }

        const removed = m.removedNodes;
        if (!hasPdfChange && pdfViewerActive) {
          if (!activePdfRootEl?.isConnected) { dirtyPdf = true; hasPdfChange = true; }
          else {
            for (let j = 0; j < removed.length && j < 4; j += 1) {
              const n = removed[j];
              if (n?.nodeType === 1 && (n.matches?.(PDF_VIEWER_SELECTORS.root) || n.contains?.(activePdfRootEl))) {
                dirtyPdf = true; hasPdfChange = true; break;
              }
            }
          }
        }
        for (let j = 0; j < removed.length && j < 4; j += 1) {
          const n = removed[j];
          if (n?.nodeType !== 1) continue;
          if (!dirtyHole && n.matches?.(HOLE_NODE_SELECTOR)) { dirtyHole = true; hasBrowserHoleChange = true; }
          if (!dirtyHeader && n.matches?.(HEADER_HINT_SELECTOR)) dirtyHeader = true;
          if (!dirtyBadge && (n.matches?.(BADGE_HINT_SELECTOR) || (cachedBadgeEl && n.contains?.(cachedBadgeEl)))) dirtyBadge = true;
        }
      }

      if (mutations.length > MAX_MUTATIONS_PER_SCAN) {
        if (!sawPdfMutation) {
          markAllDirty();
          needsAgentCheck = true;
          if (!pdfViewerActive) hasPdfChange = true;
        } else if (!pdfViewerActive) {
          dirtyPdf = true;
          hasPdfChange = true;
        }
      }

      if (hasPdfChange && !zenHidden) { dirtyPdf = false; syncPdfViewerSafeMode(); }
      if (hasBrowserHoleChange && !zenHidden) { dirtyHole = false; refreshHole(650); }
      if (hasAnyDirtyFlag()) scheduleReconcile(isUrgent);
      if (needsAgentCheck) scheduleAgentStateCheck();
    });

    const observeTarget = document.documentElement || document;
    if (observeTarget) {
      domObserver.observe(observeTarget, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'class', 'hidden', 'aria-hidden', 'aria-busy', 'aria-label', 'aria-pressed', 'aria-checked',
          'aria-selected', 'data-state', 'data-open', 'data-side-panel-open', ...HOLE_MUT_ATTRS, 'disabled'
        ]
      });
    }
  }

  return { mounted: true, version: VERSION, config: { ...currentConfig } };
})();`;

  const compactedShell = compactJsModule(rawRuntimeShell, { compactGlslTemplates: false });
  const cssJson = JSON.stringify(combinedCss);
  const soundsJson = JSON.stringify(loadBundledSoundBank(rootDir));
  const templateSource = compactedShell
    .replace(MODULES_PLACEHOLDER, () => compiledModules)
    .replace(CSS_PLACEHOLDER, () => cssJson)
    .replace(SOUNDS_PLACEHOLDER, () => soundsJson);

  const placeholderIdx = templateSource.lastIndexOf(CONFIG_PLACEHOLDER);
  if (placeholderIdx === -1) throw new Error('Bundle template compiler could not locate initial config placeholder');
  const templatePrefix = templateSource.slice(0, placeholderIdx);
  const templateSuffix = templateSource.slice(placeholderIdx + CONFIG_PLACEHOLDER.length);

  return Object.freeze({
    rootDir,
    version: ATELIER_VERSION,
    render(config = DEFAULT_CONFIG) {
      return `${templatePrefix}${JSON.stringify(sanitizeConfig(config || DEFAULT_CONFIG))}${templateSuffix}`;
    }
  });
}

export function buildInjectBundle(options = {}) {
  return createBundleTemplate({ rootDir: options.rootDir }).render(options.config);
}

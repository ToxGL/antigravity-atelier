/** Antigravity Atelier — Zero-Dependency Loopback CDP Client (strict 127.0.0.1 + Page/Runtime/Target allowlist). */

import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const LOOPBACK_HOST = '127.0.0.1';
export const ALLOWED_CDP_DOMAINS = Object.freeze(['Page', 'Runtime', 'Target']);

const CDP_METHOD_RE = /^([A-Za-z]+)\.([A-Za-z0-9_]+)$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const BLOCKED_TARGET_PREFIXES = [
  'devtools://', 'chrome-devtools://', 'chrome-extension://', 'chrome://',
  'chrome-untrusted://', 'plugin://', 'view-source:', 'javascript:', 'data:', 'blob:'
];
const NON_HTML_FILE_EXT_RE = /\.(?:pdf|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mp3|wav|ogg|json|xml|txt|zip|wasm)$/i;
const INELIGIBLE_LOOPBACK_PATH_RE = /(?:^\/(?:workers|api|mcp|voice|plugin)(?:\/|$)|\.pdf$)/i;

export function isAllowedCdpMethod(method, options = {}) {
  if (typeof method !== 'string') return false;
  const match = CDP_METHOD_RE.exec(method);
  if (!match) return false;
  const [, domain, action] = match;
  return ALLOWED_CDP_DOMAINS.includes(domain) || (Boolean(options?.allowBrowserClose) && domain === 'Browser' && action === 'close');
}

export function assertAllowedCdpMethod(method, options = {}) {
  if (!isAllowedCdpMethod(method, options)) {
    const err = new Error(`Disallowed CDP method "${String(method)}". Only Page.*, Runtime.*, and Target.* are permitted.`);
    err.code = 'ERR_CDP_METHOD_DISALLOWED';
    throw err;
  }
}

export function normalizeLoopbackUrl(rawUrl, expectedKind = 'ws') {
  if (typeof rawUrl !== 'string' || !rawUrl) throw new Error('Expected a non-empty loopback URL');
  const parsed = new URL(rawUrl);
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    const err = new Error(`Refusing non-loopback CDP host "${parsed.hostname}"`);
    err.code = 'ERR_NON_LOOPBACK_CDP';
    throw err;
  }
  if ((expectedKind === 'ws' && parsed.protocol !== 'ws:') || (expectedKind === 'http' && parsed.protocol !== 'http:')) {
    throw new Error(`Expected ${expectedKind}: loopback protocol, received "${parsed.protocol}"`);
  }
  parsed.hostname = LOOPBACK_HOST;
  return parsed.toString();
}

export function parseDevToolsActivePort(rawText) {
  if (typeof rawText !== 'string') return null;
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const port = Number.parseInt(lines[0], 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || String(port) !== lines[0]) return null;
  const rawPath = lines[1] || '/devtools/browser';
  return { port, wsPath: rawPath.startsWith('/') ? rawPath : `/${rawPath}` };
}

export function getCandidateDevToolsPortFiles(options = {}) {
  const platform = options.platform || process.platform;
  const homeDir = options.homeDir || os.homedir();
  const env = options.env || process.env;
  const candidates = [];

  if (typeof env.AG_ATELIER_DEVTOOLS_PORT_FILE === 'string' && env.AG_ATELIER_DEVTOOLS_PORT_FILE.trim()) {
    candidates.push(env.AG_ATELIER_DEVTOOLS_PORT_FILE.trim());
  }

  let roots;
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    const localAppData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    roots = [[appData, 'Antigravity'], [localAppData, 'Antigravity'], [localAppData, 'antigravity']];
  } else if (platform === 'darwin') {
    const appSupport = path.join(homeDir, 'Library', 'Application Support');
    roots = [[appSupport, 'Antigravity'], [appSupport, 'antigravity'], [appSupport, 'Google', 'Antigravity']];
  } else {
    const xdg = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
    roots = [[xdg, 'Antigravity'], [xdg, 'antigravity']];
  }

  for (const parts of roots) candidates.push(path.join(...parts, 'DevToolsActivePort'));
  return [...new Set(candidates)];
}

export async function discoverCdpEndpoint(options = {}) {
  if (options.port !== undefined && options.port !== null && options.port !== '') {
    const port = Number.parseInt(String(options.port), 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid CDP port: ${String(options.port)}`);
    }
    return { host: LOOPBACK_HOST, port, wsPath: null, browserWsUrl: null, source: 'explicit-port' };
  }

  const files = options.portFile ? [options.portFile] : getCandidateDevToolsPortFiles(options);
  for (const filePath of files) {
    try {
      const parsed = parseDevToolsActivePort(await fs.readFile(filePath, 'utf8'));
      if (parsed) {
        const cleanPath = parsed.wsPath.replace(/^\/+/, '');
        return {
          host: LOOPBACK_HOST,
          port: parsed.port,
          wsPath: parsed.wsPath,
          browserWsUrl: `ws://127.0.0.1:${parsed.port}/${cleanPath}`,
          source: filePath
        };
      }
    } catch {}
  }
  return null;
}

function fetchLoopbackJson(port, pathname, timeoutMs = 2000) {
  const cleanPath = String(pathname || '').replace(/^\/+/, '');
  const url = normalizeLoopbackUrl(`http://127.0.0.1:${port}/${cleanPath}`, 'http');
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} from ${url}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch (err) { reject(err); }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`Timeout connecting to ${url}`)));
    req.on('error', reject);
  });
}

export function isEligiblePageTarget(target) {
  if (!target || typeof target !== 'object' || target.type !== 'page') return false;
  const url = typeof target.url === 'string' ? target.url.trim() : '';
  if (!url || url === 'about:blank' || BLOCKED_TARGET_PREFIXES.some((p) => url.startsWith(p))) return false;
  if (url.startsWith('file://')) {
    try { return !NON_HTML_FILE_EXT_RE.test(new URL(url).pathname); } catch { return false; }
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      const parsed = new URL(url);
      return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase()) && !INELIGIBLE_LOOPBACK_PATH_RE.test(parsed.pathname);
    } catch { return false; }
  }
  return false;
}

export class CdpSession {
  constructor(ws, options = {}) {
    this._ws = ws;
    this.allowBrowserClose = Boolean(options.allowBrowserClose);
    this.sessionId = options.sessionId || null;
    this._ownsSocket = options.ownsSocket !== false;
    this._parentSession = options.parentSession || null;
    this.targetId = options.targetId || null;
    this._nextId = 1;
    this._pending = new Map();
    this._listeners = new Map();
    this._closed = false;
    if (this._ownsSocket) this._bindSocketEvents();
  }

  static connect(wsUrl, options = {}) {
    const safeUrl = normalizeLoopbackUrl(wsUrl, 'ws');
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 4000;
    const WebSocketCtor = globalThis.WebSocket;
    if (typeof WebSocketCtor !== 'function') {
      return Promise.reject(new Error('Built-in WebSocket is unavailable in this Node runtime'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocketCtor(safeUrl);
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
        fn(arg);
      };
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        done(reject, new Error(`Timed out connecting to CDP WebSocket ${safeUrl}`));
      }, timeoutMs);
      const onOpen = () => done(resolve, new CdpSession(ws, { allowBrowserClose: options.allowBrowserClose }));
      const onError = (ev) => done(reject, new Error(`CDP WebSocket failed (${safeUrl}): ${ev?.error?.message || ev?.message || 'WebSocket connection error'}`));
      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError, { once: true });
    });
  }

  _bindSocketEvents() {
    this._childSessions = new Map();
    this._onMessage = (ev) => {
      let payload;
      try {
        payload = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      } catch { return; }
      const child = typeof payload?.sessionId === 'string' ? this._childSessions.get(payload.sessionId) : null;
      (child || this)._handleIncomingPayload(payload);
    };
    const closeAll = (reason, childReason) => {
      this._handleSocketClosed(reason);
      for (const child of this._childSessions.values()) child._handleSocketClosed(childReason);
      this._childSessions.clear();
    };
    this._onClose = () => closeAll('CDP WebSocket closed', 'Parent CDP WebSocket closed');
    this._onError = () => closeAll('CDP WebSocket error', 'Parent CDP WebSocket error');
    this._ws.addEventListener('message', this._onMessage);
    this._ws.addEventListener('close', this._onClose);
    this._ws.addEventListener('error', this._onError);
  }

  _allocateId() {
    return this._parentSession ? this._parentSession._allocateId() : this._nextId++;
  }

  _handleIncomingPayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.id === 'number') {
      const entry = this._pending.get(payload.id);
      if (!entry) return;
      this._pending.delete(payload.id);
      clearTimeout(entry.timer);
      if (payload.error) {
        const err = new Error(`CDP ${entry.method} error (${payload.error.code}): ${payload.error.message}`);
        err.cdpError = payload.error;
        entry.reject(err);
      } else {
        entry.resolve(payload.result ?? {});
      }
      return;
    }
    if (typeof payload.method === 'string') this._emit(payload.method, payload.params ?? {});
  }

  _handleSocketClosed(reason) {
    if (this._closed) return;
    this._closed = true;
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this._pending.clear();
    this._emit('close', { reason });
  }

  _emit(eventName, params) {
    const set = this._listeners.get(eventName);
    if (!set?.size) return;
    for (const handler of [...set]) {
      try { handler(params); } catch {}
    }
  }

  on(eventName, handler) {
    if (typeof eventName !== 'string' || typeof handler !== 'function') return () => {};
    let set = this._listeners.get(eventName);
    if (!set) this._listeners.set(eventName, (set = new Set()));
    set.add(handler);
    return () => this.off(eventName, handler);
  }

  off(eventName, handler) {
    const set = this._listeners.get(eventName);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) this._listeners.delete(eventName);
  }

  send(method, params = {}, options = {}) {
    assertAllowedCdpMethod(method, { allowBrowserClose: this.allowBrowserClose || Boolean(options.allowBrowserClose) });
    if (this._closed) return Promise.reject(new Error(`Cannot send "${method}" on a closed CDP session`));

    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 6000;
    const id = this._allocateId();
    const frame = this.sessionId ? { id, method, params, sessionId: this.sessionId } : { id, method, params };

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`CDP command "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this._pending.set(id, { method, resolve, reject, timer });
      try {
        this._ws.send(JSON.stringify(frame));
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }

  async evaluate(expression, options = {}) {
    const response = await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: options.returnByValue !== false,
        awaitPromise: options.awaitPromise !== false,
        userGesture: Boolean(options.userGesture)
      },
      { timeoutMs: options.timeoutMs }
    );
    if (response?.exceptionDetails) {
      const err = new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || 'Runtime.evaluate exception');
      err.exceptionDetails = response.exceptionDetails;
      throw err;
    }
    return options.raw ? response : response?.result?.value;
  }

  async attachToTarget(targetId) {
    const res = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = res?.sessionId;
    if (typeof sessionId !== 'string' || !sessionId) {
      throw new Error(`Target.attachToTarget did not return a sessionId for target ${targetId}`);
    }
    const child = new CdpSession(this._ws, {
      allowBrowserClose: this.allowBrowserClose,
      sessionId,
      ownsSocket: false,
      parentSession: this,
      targetId
    });
    this._childSessions.set(sessionId, child);
    return child;
  }

  async close() {
    if (this._closed) return;
    if (!this._ownsSocket && this._parentSession) {
      const parent = this._parentSession;
      const sid = this.sessionId;
      this._handleSocketClosed('CDP target session closed');
      if (sid) parent._childSessions?.delete(sid);
      if (!parent._closed && sid) await parent.send('Target.detachFromTarget', { sessionId: sid }).catch(() => {});
      if (this._closeParentWithChild) await parent.close();
      return;
    }
    this._handleSocketClosed('CDP session closed by client');
    try {
      this._ws.removeEventListener('message', this._onMessage);
      this._ws.removeEventListener('close', this._onClose);
      this._ws.removeEventListener('error', this._onError);
      this._ws.close();
    } catch {}
  }
}

function toTargetDescriptor(item, webSocketDebuggerUrl, browserWsUrl) {
  const id = String(item.id || item.targetId || '');
  return {
    id,
    targetId: id,
    type: String(item.type || 'page'),
    title: String(item.title || ''),
    url: String(item.url || ''),
    webSocketDebuggerUrl,
    browserWsUrl: browserWsUrl || null
  };
}

export async function listPageTargets(options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 2500;
  const endpoint = options.endpoint || (await discoverCdpEndpoint(options));
  if (!endpoint) return { endpoint: null, targets: [] };

  // Tier 1: loopback HTTP /json/list
  try {
    const rawList = await fetchLoopbackJson(endpoint.port, '/json/list', timeoutMs);
    if (Array.isArray(rawList)) {
      const targets = rawList.filter(isEligiblePageTarget).map((item) => {
        const id = String(item.id || item.targetId || '');
        let wsUrl = id ? `ws://127.0.0.1:${endpoint.port}/devtools/page/${id}` : null;
        if (typeof item.webSocketDebuggerUrl === 'string' && item.webSocketDebuggerUrl) {
          try { wsUrl = normalizeLoopbackUrl(item.webSocketDebuggerUrl, 'ws'); } catch { wsUrl = null; }
        }
        return toTargetDescriptor(item, wsUrl, endpoint.browserWsUrl);
      });
      return { endpoint, targets };
    }
  } catch {}

  // Tier 2: browser-level WebSocket Target.getTargets
  if (endpoint.browserWsUrl) {
    let browserSession = null;
    try {
      browserSession = await CdpSession.connect(endpoint.browserWsUrl, { timeoutMs });
      const res = await browserSession.send('Target.getTargets', {}, { timeoutMs });
      const infos = Array.isArray(res?.targetInfos) ? res.targetInfos : [];
      return {
        endpoint,
        targets: infos.filter(isEligiblePageTarget).map((info) => toTargetDescriptor(info, null, endpoint.browserWsUrl))
      };
    } finally {
      await browserSession?.close();
    }
  }

  return { endpoint, targets: [] };
}

export async function connectToPageTarget(target, options = {}) {
  if (!target || typeof target !== 'object') throw new Error('Invalid CDP page target descriptor');
  if (typeof target.webSocketDebuggerUrl === 'string' && target.webSocketDebuggerUrl) {
    return CdpSession.connect(target.webSocketDebuggerUrl, options);
  }
  const targetId = target.targetId || target.id;
  if (typeof target.browserWsUrl === 'string' && target.browserWsUrl && targetId) {
    const browserSession = await CdpSession.connect(target.browserWsUrl, options);
    try {
      const child = await browserSession.attachToTarget(targetId);
      child._closeParentWithChild = true;
      return child;
    } catch (err) {
      await browserSession.close();
      throw err;
    }
  }
  throw new Error(`No loopback WebSocket path available for target "${String(targetId || '')}"`);
}

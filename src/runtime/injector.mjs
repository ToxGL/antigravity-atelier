/** Antigravity Atelier — Loopback CDP Injector & Persistent Watch Daemon. */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeConfig } from '../config/schema.mjs';
import { getDefaultConfigPath, loadConfig, updateConfig } from '../config/store.mjs';
import { ATELIER_BINDING_NAME, buildInjectBundle, createBundleTemplate, DESTROY_EXPRESSION } from './bundle-builder.mjs';
import { connectToPageTarget, isEligiblePageTarget, listPageTargets } from './cdp-client.mjs';
import {
  getDefaultLockFilePath,
  getDefaultPluginDir,
  patchShortcutsWithDebugFlag,
  stopWatcherDaemon,
  uninstallAtelier
} from './uninstall.mjs';

const __filename = fileURLToPath(import.meta.url);
const DEFAULT_ROOT_DIR = path.resolve(path.dirname(__filename), '..', '..');
const MAX_BINDING_PAYLOAD_CHARS = 16384;

const VALUE_FLAG_MAP = {
  '--port=': 'port',
  '--port-file=': 'portFile',
  '--config=': 'configPath',
  '--home-dir=': 'homeDir',
  '--lock-file=': 'lockFilePath'
};

export function parseInjectorArgs(argv = process.argv.slice(2)) {
  const result = {
    watch: false,
    port: undefined,
    portFile: undefined,
    configPath: undefined,
    homeDir: undefined,
    lockFilePath: undefined,
    quiet: false,
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--watch' || arg === '-w') result.watch = true;
    else if (arg === '--quiet' || arg === '-q') result.quiet = true;
    else if (arg === '--help' || arg === '-h') result.help = true;
    else if (arg === '--port' && argv[i + 1]) { result.port = argv[++i]; }
    else {
      for (const [prefix, key] of Object.entries(VALUE_FLAG_MAP)) {
        if (arg.startsWith(prefix)) { result[key] = arg.slice(prefix.length); break; }
      }
    }
  }
  return result;
}

export function buildBootConfigScript(config) {
  const json = JSON.stringify(sanitizeConfig(config));
  return `window.__agAtelierBootConfig=${json};try{window.__agAtelier?.applyConfig?.(window.__agAtelierBootConfig);}catch{}`;
}

export async function injectOnce(options = {}) {
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : DEFAULT_ROOT_DIR;
  const config = options.config ? sanitizeConfig(options.config) : await loadConfig(options.configPath);
  const bundle = buildInjectBundle({ rootDir, config });
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 3500;

  let discovery;
  try {
    discovery = await listPageTargets({ port: options.port, portFile: options.portFile, timeoutMs });
  } catch (err) {
    return { ok: false, connected: false, injectedCount: 0, targets: [], error: err instanceof Error ? err.message : String(err) };
  }

  if (!discovery.endpoint || discovery.targets.length === 0) {
    return {
      ok: false,
      connected: Boolean(discovery.endpoint),
      port: discovery.endpoint?.port ?? null,
      injectedCount: 0,
      targets: [],
      reason: 'no-eligible-page-targets'
    };
  }

  const targetResults = [];
  for (const target of discovery.targets) {
    let session = null;
    try {
      session = await connectToPageTarget(target, { timeoutMs });
      await session.send('Page.enable', {}, { timeoutMs });
      await session.send('Runtime.enable', {}, { timeoutMs });
      const docRes = await session.send('Page.addScriptToEvaluateOnNewDocument', { source: bundle }, { timeoutMs });
      const scriptId = typeof docRes?.identifier === 'string' ? docRes.identifier : null;
      await session.evaluate(bundle, { timeoutMs });
      if (scriptId) {
        const sidJson = JSON.stringify(scriptId);
        await session.evaluate(
          `(() => { const l = Array.isArray(window.__agAtelierDocScriptIds) ? window.__agAtelierDocScriptIds : []; if (!l.includes(${sidJson})) l.push(${sidJson}); window.__agAtelierDocScriptIds = l; })()`,
          { timeoutMs }
        ).catch(() => {});
      }
      targetResults.push({ id: target.id, title: target.title, injected: true, scriptId });
    } catch (err) {
      targetResults.push({ id: target.id, title: target.title, injected: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      await session?.close();
    }
  }

  const injectedCount = targetResults.filter((t) => t.injected).length;
  return { ok: injectedCount > 0, connected: true, port: discovery.endpoint.port, injectedCount, targets: targetResults };
}

function safeTokenEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function shouldSelfHealShortcuts(rootDir) {
  try {
    return JSON.parse(await fs.readFile(path.join(rootDir, 'atelier-install.json'), 'utf8'))?.patchShortcuts === true;
  } catch { return false; }
}

export async function startWatchDaemon(options = {}) {
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : DEFAULT_ROOT_DIR;
  const configPath = options.configPath || getDefaultConfigPath();
  const pluginDir = options.pluginDir || getDefaultPluginDir(options);
  const lockFilePath = options.lockFilePath || getDefaultLockFilePath(options);
  const explicitPollMs = Number.isFinite(options.pollIntervalMs) ? Math.max(400, options.pollIntervalMs) : null;
  const idlePollMs = explicitPollMs ?? 1000;
  const activePollMs = explicitPollMs ?? 2500;
  const log = typeof options.onLog === 'function' ? options.onLog : () => {};

  await stopWatcherDaemon({ lockFilePath, skipCurrentPid: true }).catch(() => {});

  const secretToken = crypto.randomBytes(24).toString('hex');
  let stopping = false;
  let currentConfig = await loadConfig(configPath);
  let bundleTemplate = null;
  const renderDaemonBundle = (cfg) => (bundleTemplate ||= createBundleTemplate({ rootDir })).render(cfg);
  let lastKnownConfigJson = JSON.stringify(currentConfig);
  let currentCodeBundle = renderDaemonBundle(currentConfig);
  let codeBundleConfigJson = lastKnownConfigJson;
  const getCodeBundle = () => {
    if (codeBundleConfigJson !== lastKnownConfigJson || !currentCodeBundle) {
      currentCodeBundle = renderDaemonBundle(currentConfig);
      codeBundleConfigJson = lastKnownConfigJson;
    }
    return currentCodeBundle;
  };

  const managedTargets = new Map();
  const attachErrorCache = new Map();
  let configFlushTimer = null;
  let pendingConfigPatch = null;
  let pendingExcludeTargetId = null;
  let pollInFlight = false;
  let pollTimer = null;
  let hadAttachedWindows = false;
  let healedSinceDetach = false;
  let lastEndpointPort = null;

  const clearTimers = () => {
    if (configFlushTimer) { clearTimeout(configFlushTimer); configFlushTimer = null; }
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  };

  async function syncDocScriptIdsOnEntry(entry) {
    if (stopping || !entry?.session || entry.session._closed) return;
    const ids = [entry.codeDocScriptId, entry.configDocScriptId].filter(Boolean);
    await entry.session.evaluate(`window.__agAtelierDocScriptIds = ${JSON.stringify(ids)};`).catch(() => {});
  }

  async function refreshCodeDocumentScriptOnEntry(entry, codeSource, { syncIds = true } = {}) {
    if (stopping || !entry?.session) return;
    const prevId = entry.codeDocScriptId;
    const res = await entry.session.send('Page.addScriptToEvaluateOnNewDocument', { source: codeSource });
    entry.codeDocScriptId = typeof res?.identifier === 'string' ? res.identifier : null;
    if (prevId) {
      await entry.session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: prevId }).catch(() => {});
    }
    if (syncIds) await syncDocScriptIdsOnEntry(entry);
  }

  async function refreshConfigDocumentScriptOnEntry(entry, configSource = buildBootConfigScript(currentConfig), { syncIds = true } = {}) {
    if (stopping || !entry?.session) return;
    const prevId = entry.configDocScriptId;
    const res = await entry.session.send('Page.addScriptToEvaluateOnNewDocument', { source: configSource });
    entry.configDocScriptId = typeof res?.identifier === 'string' ? res.identifier : null;
    if (prevId) {
      await entry.session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: prevId }).catch(() => {});
    }
    if (syncIds) await syncDocScriptIdsOnEntry(entry);
  }

  async function broadcastConfigToTargets(excludeTargetId = null) {
    const configScript = buildBootConfigScript(currentConfig);
    for (const [targetId, entry] of managedTargets.entries()) {
      try {
        await refreshConfigDocumentScriptOnEntry(entry, configScript, { syncIds: true });
        if (targetId !== excludeTargetId) await entry.session.evaluate(configScript);
      } catch {}
    }
  }

  async function detachEntry(entry, revertUi) {
    try {
      const docIds = [entry.codeDocScriptId, entry.configDocScriptId].filter(Boolean);
      entry.codeDocScriptId = null;
      entry.configDocScriptId = null;
      for (const identifier of docIds) {
        await entry.session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
      }
      await entry.session.send('Runtime.removeBinding', { name: ATELIER_BINDING_NAME }).catch(() => {});
      if (revertUi) await entry.session.evaluate(DESTROY_EXPRESSION).catch(() => {});
    } finally {
      await entry.session.close().catch(() => {});
    }
  }

  async function detachAllSessions({ revertUi = false } = {}) {
    const entries = [...managedTargets.values()];
    managedTargets.clear();
    for (const entry of entries) await detachEntry(entry, revertUi);
  }

  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  async function reloadBundleAndReinject() {
    if (stopping) return { reloaded: false, attached: 0 };
    bundleTemplate = null;
    currentConfig = await loadConfig(configPath);
    lastKnownConfigJson = JSON.stringify(currentConfig);
    currentCodeBundle = renderDaemonBundle(currentConfig);
    codeBundleConfigJson = lastKnownConfigJson;
    const configScript = buildBootConfigScript(currentConfig);
    let reinjected = 0;
    for (const entry of managedTargets.values()) {
      try {
        await refreshCodeDocumentScriptOnEntry(entry, currentCodeBundle, { syncIds: false });
        await refreshConfigDocumentScriptOnEntry(entry, configScript, { syncIds: false });
        await entry.session.evaluate(currentCodeBundle);
        await syncDocScriptIdsOnEntry(entry);
        reinjected += 1;
      } catch {}
    }
    log(`Hot-reloaded Atelier bundle from disk (re-injected ${reinjected}/${managedTargets.size} window(s)).`);
    return { reloaded: true, attached: managedTargets.size, reinjected };
  }

  const controlServer = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !safeTokenEquals(String(req.headers['x-atelier-token'] || ''), secretToken)) {
      return sendJson(res, 403, { ok: false });
    }
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/reload') {
      try {
        const result = await reloadBundleAndReinject();
        sendJson(res, 200, { ok: true, pid: process.pid, ...result });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    if (reqUrl.pathname === '/shutdown') {
      sendJson(res, 200, { ok: true });
      await stop({ revertUi: reqUrl.searchParams.get('revert') === '1' });
      return;
    }
    sendJson(res, 404, { ok: false });
  });

  const controlPort = await new Promise((resolve, reject) => {
    controlServer.once('error', reject);
    controlServer.listen(0, '127.0.0.1', () => {
      const addr = controlServer.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });

  await fs.mkdir(path.dirname(lockFilePath), { recursive: true, mode: 0o700 });
  const lockPayload = {
    app: 'antigravity-atelier-watch',
    pid: process.pid,
    controlPort,
    token: secretToken,
    startedAt: new Date().toISOString()
  };
  await fs.writeFile(lockFilePath, `${JSON.stringify(lockPayload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });

  const closeControl = async () => {
    await fs.rm(lockFilePath, { force: true }).catch(() => {});
    await new Promise((resolve) => controlServer.close(() => resolve()));
  };

  async function handleOneClickUninstallFromUi() {
    if (stopping) return;
    stopping = true;
    clearTimers();
    log('1-click uninstall triggered from Antigravity UI; reverting to 100% stock...');
    await detachAllSessions({ revertUi: true });
    const report = await uninstallAtelier({
      homeDir: options.homeDir,
      configPath,
      pluginDir,
      lockFilePath,
      port: options.port,
      portFile: options.portFile,
      skipCurrentPid: true
    });
    await closeControl();
    options.onUninstalled?.(report);
  }

  async function flushPendingConfigUpdate() {
    if (stopping || !pendingConfigPatch) return;
    const patch = pendingConfigPatch;
    const excludeId = pendingExcludeTargetId;
    pendingConfigPatch = null;
    pendingExcludeTargetId = null;
    currentConfig = await updateConfig(patch, configPath);
    lastKnownConfigJson = JSON.stringify(currentConfig);
    await broadcastConfigToTargets(excludeId);
  }

  async function handleControlBindingMessage(entry, event) {
    if (stopping || event?.name !== ATELIER_BINDING_NAME) return;
    // Strict top-level main-world execution context verification
    const ctxMeta = entry.contexts.get(event.executionContextId);
    if (!ctxMeta?.isDefault) return;
    if (entry.mainFrameId && ctxMeta.frameId && ctxMeta.frameId !== entry.mainFrameId) return;
    if (typeof event.payload !== 'string' || event.payload.length > MAX_BINDING_PAYLOAD_CHARS) return;

    let message;
    try { message = JSON.parse(event.payload); } catch { return; }
    if (!message || typeof message !== 'object') return;

    if (message.action === 'setConfig') {
      const incoming = message.patch && typeof message.patch === 'object' ? message.patch : message.config;
      if (incoming && typeof incoming === 'object') {
        pendingConfigPatch = { ...(pendingConfigPatch || {}), ...incoming };
        pendingExcludeTargetId = entry.target.id;
        if (configFlushTimer) clearTimeout(configFlushTimer);
        configFlushTimer = setTimeout(() => {
          configFlushTimer = null;
          flushPendingConfigUpdate().catch(() => {});
        }, 120);
      }
    } else if (message.action === 'uninstall') {
      if (configFlushTimer) { clearTimeout(configFlushTimer); configFlushTimer = null; }
      pendingConfigPatch = null;
      await handleOneClickUninstallFromUi();
    }
  }

  async function attachTarget(target, endpointPort = null) {
    if (stopping || managedTargets.has(target.id)) return;
    const session = await connectToPageTarget(target, { timeoutMs: 4000 });
    const entry = {
      target, port: endpointPort, session, mainFrameId: null, contexts: new Map(),
      codeDocScriptId: null, configDocScriptId: null, reinjecting: false
    };
    managedTargets.set(target.id, entry);

    session.on('close', () => managedTargets.delete(target.id));
    session.on('Runtime.executionContextCreated', ({ context: ctx }) => {
      if (typeof ctx?.id !== 'number') return;
      const aux = ctx.auxData || {};
      entry.contexts.set(ctx.id, { frameId: typeof aux.frameId === 'string' ? aux.frameId : null, isDefault: aux.isDefault !== false });
    });
    session.on('Runtime.executionContextDestroyed', (p) => {
      if (typeof p?.executionContextId === 'number') entry.contexts.delete(p.executionContextId);
    });
    session.on('Runtime.executionContextsCleared', () => entry.contexts.clear());
    session.on('Page.frameNavigated', ({ frame }) => {
      if (frame && !frame.parentId && typeof frame.id === 'string') {
        entry.mainFrameId = frame.id;
        if (typeof frame.url === 'string' && !isEligiblePageTarget({ type: 'page', url: frame.url })) {
          managedTargets.delete(target.id);
          detachEntry(entry, true).catch(() => {});
        }
      }
    });
    session.on('Page.loadEventFired', () => {
      if (stopping || entry.reinjecting || entry.session._closed) return;
      entry.reinjecting = true;
      (async () => {
        const mounted = await entry.session.evaluate('Boolean(window.__agAtelier)', { timeoutMs: 2500 }).catch(() => true);
        if (!mounted && !stopping && !entry.session._closed) {
          const codeBundle = getCodeBundle();
          await refreshCodeDocumentScriptOnEntry(entry, codeBundle, { syncIds: false });
          await refreshConfigDocumentScriptOnEntry(entry, buildBootConfigScript(currentConfig), { syncIds: false });
          await entry.session.evaluate(codeBundle);
          await syncDocScriptIdsOnEntry(entry);
          log(`Re-attached Atelier runtime after page reload on "${target.title || target.id}"`);
        } else if (mounted && !stopping && !entry.session._closed) {
          await syncDocScriptIdsOnEntry(entry);
        }
      })().catch(() => {}).finally(() => { entry.reinjecting = false; });
    });
    session.on('Runtime.bindingCalled', (p) => handleControlBindingMessage(entry, p).catch(() => {}));

    try {
      await session.send('Page.enable');
      const rootFrame = (await session.send('Page.getFrameTree').catch(() => null))?.frameTree?.frame;
      if (typeof rootFrame?.id === 'string') entry.mainFrameId = rootFrame.id;
      if (typeof rootFrame?.url === 'string' && !isEligiblePageTarget({ type: 'page', url: rootFrame.url })) {
        managedTargets.delete(target.id);
        await session.close().catch(() => {});
        return;
      }
      await session.send('Runtime.enable');
      await session.send('Runtime.addBinding', { name: ATELIER_BINDING_NAME });
      const codeBundle = getCodeBundle();
      await refreshCodeDocumentScriptOnEntry(entry, codeBundle, { syncIds: false });
      await refreshConfigDocumentScriptOnEntry(entry, buildBootConfigScript(currentConfig), { syncIds: false });
      await session.evaluate(codeBundle);
      await syncDocScriptIdsOnEntry(entry);
      attachErrorCache.delete(target.id);
      log(`Attached Atelier runtime to target "${target.title || target.id}"`);
    } catch (err) {
      managedTargets.delete(target.id);
      await session.close().catch(() => {});
      throw err;
    }
  }

  function pruneClosedTargets() {
    for (const [id, entry] of managedTargets.entries()) {
      if (!entry?.session || entry.session._closed) managedTargets.delete(id);
    }
  }

  async function healShortcutsOnce() {
    if (stopping || !(await shouldSelfHealShortcuts(rootDir))) return;
    try {
      const res = await patchShortcutsWithDebugFlag({ homeDir: options.homeDir, backupDir: path.join(rootDir, 'backups') });
      if (res.patchedCount > 0) log(`Restored debug flag on ${res.patchedCount} Antigravity shortcut(s) after app update.`);
    } catch {}
  }

  async function maybeHealShortcutsAfterDetach() {
    if (stopping || healedSinceDetach || managedTargets.size > 0 || !hadAttachedWindows) return;
    healedSinceDetach = true;
    await healShortcutsOnce();
  }

  function scheduleNextPoll() {
    if (stopping) return;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      pollTick().catch(() => {}).finally(scheduleNextPoll);
    }, managedTargets.size > 0 ? activePollMs : idlePollMs);
  }

  async function pollTick() {
    if (stopping || pollInFlight) return;
    pollInFlight = true;
    try {
      pruneClosedTargets();
      const diskConfig = await loadConfig(configPath);
      const diskJson = JSON.stringify(diskConfig);
      if (diskJson !== lastKnownConfigJson) {
        currentConfig = diskConfig;
        lastKnownConfigJson = diskJson;
        await broadcastConfigToTargets(null);
      }

      const isIsolatedHome = Boolean(options.homeDir) && path.resolve(options.homeDir) !== path.resolve(os.homedir());
      const discovery = await listPageTargets({
        port: options.port,
        portFile: options.portFile,
        homeDir: options.homeDir,
        ...(isIsolatedHome && !options.port && !options.portFile ? { env: {} } : {}),
        timeoutMs: 2000
      });

      if (discovery.endpoint && discovery.targets.length > 0) {
        const endpointPort = discovery.endpoint.port ?? null;
        const portChanged = lastEndpointPort !== null && endpointPort !== null && endpointPort !== lastEndpointPort;
        lastEndpointPort = endpointPort;
        if (portChanged) {
          log(`Detected Antigravity restart on CDP port 127.0.0.1:${endpointPort}; refreshing attachments.`);
          healedSinceDetach = false;
          await healShortcutsOnce();
        }
        const liveIds = new Set(discovery.targets.map((t) => t.id));
        for (const [id, entry] of managedTargets.entries()) {
          if (!liveIds.has(id) || (entry.port && endpointPort && entry.port !== endpointPort)) {
            managedTargets.delete(id);
            await entry.session.close().catch(() => {});
          }
        }
        for (const target of discovery.targets) {
          if (!managedTargets.has(target.id)) {
            await attachTarget(target, endpointPort).catch((err) => {
              const msg = err instanceof Error ? err.message : String(err);
              if (attachErrorCache.get(target.id) !== msg) {
                attachErrorCache.set(target.id, msg);
                if (attachErrorCache.size > 32) attachErrorCache.clear();
                log(`Deferred attach to "${target.title || target.id}": ${msg}`);
              }
            });
          }
        }
        if (managedTargets.size > 0) { hadAttachedWindows = true; healedSinceDetach = false; }
      } else {
        if (managedTargets.size > 0) {
          const staleEntries = [...managedTargets.values()];
          managedTargets.clear();
          for (const entry of staleEntries) await entry.session.close().catch(() => {});
        }
        await maybeHealShortcutsAfterDetach();
      }
    } catch {
      pruneClosedTargets();
      await maybeHealShortcutsAfterDetach();
    } finally {
      pollInFlight = false;
    }
  }

  await pollTick();
  scheduleNextPoll();

  async function stop({ revertUi = false } = {}) {
    if (stopping) return;
    stopping = true;
    clearTimers();
    await detachAllSessions({ revertUi });
    await closeControl();
  }

  return { pid: process.pid, controlPort, lockFilePath, getAttachedCount: () => managedTargets.size, stop };
}

async function runCli() {
  const args = parseInjectorArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write([
      'Antigravity Atelier — Loopback CDP Injector',
      'Usage:',
      '  node src/runtime/injector.mjs [--port=N]           One-shot live injection',
      '  node src/runtime/injector.mjs --watch [--port=N]   Persistent watch daemon',
      ''
    ].join('\n'));
    return;
  }

  const log = (msg) => { if (!args.quiet) process.stdout.write(`[Atelier] ${msg}\n`); };

  if (args.watch) {
    log('Starting background watch daemon on 127.0.0.1...');
    const daemon = await startWatchDaemon({
      port: args.port,
      portFile: args.portFile,
      configPath: args.configPath,
      homeDir: args.homeDir,
      lockFilePath: args.lockFilePath,
      onLog: log,
      onUninstalled: () => {
        log('Uninstall complete: stock Antigravity UI has been restored.');
        process.exit(0);
      }
    });
    log(`Watch daemon active (PID ${daemon.pid}, attached windows: ${daemon.getAttachedCount()}). Press Ctrl+C to detach.`);
    let lastErrorLogAt = 0;
    const logRecoverable = (kind, err) => {
      const now = Date.now();
      if (now - lastErrorLogAt < 2000) return;
      lastErrorLogAt = now;
      log(`Watch daemon recovered from ${kind}: ${err instanceof Error ? err.message : String(err)}`);
    };
    process.on('unhandledRejection', (reason) => logRecoverable('unhandledRejection', reason));
    process.on('uncaughtException', (err) => logRecoverable('uncaughtException', err));
    const onSig = () => daemon.stop({ revertUi: false }).catch(() => {}).finally(() => process.exit(0));
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
    return;
  }

  const result = await injectOnce({ port: args.port, portFile: args.portFile, configPath: args.configPath });
  if (result.ok) {
    log(`Connected to Antigravity (127.0.0.1:${result.port}) — injected ${result.injectedCount} window(s).`);
  } else {
    log('No active Antigravity window found with a debug port. Run `node src/cli/install.mjs` or relaunch Antigravity via its shortcut.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runCli().catch((err) => {
    process.stderr.write(`[Atelier] Injector error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}

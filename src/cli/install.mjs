/**
 * Antigravity Atelier — Clean CLI Installer, Status Inspector & Doctor
 *
 * Usage:
 *   node src/cli/install.mjs [--install] [--start] [--dry-run] [--no-shortcuts] [--no-startup] [--json]
 *   node src/cli/install.mjs --status [--json]
 *   node src/cli/install.mjs --doctor [--json]
 */

import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeConfig } from '../config/schema.mjs';
import { loadConfig, saveConfig } from '../config/store.mjs';
import { ATELIER_VERSION } from '../runtime/bundle-builder.mjs';
import { connectToPageTarget, discoverCdpEndpoint, listPageTargets } from '../runtime/cdp-client.mjs';
import { injectOnce } from '../runtime/injector.mjs';
import { MAX_WATCH_LOG_BYTES, startAtelierWatcher } from './start.mjs';
import {
  buildPosixNodeScript,
  createMacLauncherScript,
  discoverAntigravityShortcuts,
  escapePosixSingleQuoted,
  formatError,
  getDefaultLockFilePath,
  getDefaultPluginDir,
  getDefaultWatchLogPath,
  getMacLauncherAppStatus,
  getStartupAutoStartStatus,
  installMacLauncherApp,
  installStartupAutoStart,
  isPidAlive,
  parseCliFlags,
  parseLnkBuffer,
  patchShortcutsWithDebugFlag,
  reloadWatcherDaemon,
  REMOTE_DEBUG_FLAG,
  removeMacLauncherApp,
  removeStartupAutoStart,
  resolveConfigPath,
  runCliIfMain
} from '../runtime/uninstall.mjs';

const DEFAULT_ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEPLOY_ENTRIES = Object.freeze(['package.json', 'src', 'assets']);
const EMPTY_CDP = { active: false, port: null, windowCount: 0, windows: [] };
export const CRITICAL_HOST_SELECTORS = Object.freeze([
  'shell',
  'mainContentBody',
  'conversationView',
  'composerBox',
  'composerFooter',
  'modelSelectorTrigger'
]);
const asObject = (v) => (v && typeof v === 'object' ? v : null);

async function writePosixExecutable(filePath, content) {
  await fs.writeFile(filePath, content, { encoding: 'utf8', mode: 0o755 });
  try { await fs.chmod(filePath, 0o755); } catch {}
}

async function readJsonSafe(filePath) {
  try { return { ok: true, data: JSON.parse(await fs.readFile(filePath, 'utf8')) }; }
  catch (err) { return { ok: false, error: formatError(err) }; }
}

export const parseInstallArgs = (argv) =>
  parseCliFlags(
    argv,
    { mode: 'install', dryRun: false, patchShortcuts: true, enableStartup: true, injectIfLive: true, startWatcher: false, port: undefined, json: false, help: false },
    {
      '--status': ['mode', 'status'], '-s': ['mode', 'status'], '--doctor': ['mode', 'doctor'],
      '--install': ['mode', 'install'], '-i': ['mode', 'install'],
      '--no-shortcuts': ['patchShortcuts', false], '--no-startup': ['enableStartup', false],
      '--no-inject': ['injectIfLive', false], '--start': ['startWatcher', true]
    }
  );

async function probeCdpTargets(options, homeDir, timeoutMs) {
  try {
    const endpoint = await discoverCdpEndpoint({
      port: options.port, portFile: options.portFile, platform: options.platform, homeDir, env: options.env
    });
    if (!endpoint) return { cdp: { ...EMPTY_CDP }, targets: [] };
    const { targets } = await listPageTargets({ endpoint, timeoutMs });
    return {
      cdp: { active: targets.length > 0, port: endpoint.port, source: endpoint.source, windowCount: targets.length, windows: targets.map((t) => ({ id: t.id, title: t.title })) },
      targets
    };
  } catch (err) {
    return { cdp: { ...EMPTY_CDP }, targets: [], error: formatError(err) };
  }
}

export async function getInstallStatus(options = {}) {
  const platform = options.platform || process.platform;
  const homeDir = options.homeDir || os.homedir();
  const configPath = resolveConfigPath({ ...options, homeDir });
  const pluginDir = options.pluginDir || getDefaultPluginDir({ homeDir });
  const lockFilePath = options.lockFilePath || getDefaultLockFilePath({ homeDir });

  const pluginInstalled = fsSync.existsSync(path.join(pluginDir, 'package.json'));
  const configExists = fsSync.existsSync(configPath);
  const config = await loadConfig(configPath);
  const lockRead = fsSync.existsSync(lockFilePath) ? await readJsonSafe(lockFilePath) : null;
  const watcherLock = lockRead ? (lockRead.ok ? lockRead.data : { corrupt: true }) : null;

  const shortcutFiles = Array.isArray(options.shortcutPaths)
    ? options.shortcutPaths
    : await discoverAntigravityShortcuts({ platform: options.platform, homeDir, env: options.env });

  const shortcuts = [];
  for (const lnkPath of shortcutFiles) {
    try {
      const parsed = parseLnkBuffer(await fs.readFile(lnkPath));
      const args = parsed.isValid && typeof parsed.arguments === 'string' ? parsed.arguments : '';
      shortcuts.push({ path: lnkPath, hasDebugFlag: /--remote-debugging-port(?:=\S+)?/i.test(args), arguments: args });
    } catch {
      shortcuts.push({ path: lnkPath, hasDebugFlag: false, arguments: '' });
    }
  }

  const cdp = options.skipCdp ? { ...EMPTY_CDP } : (await probeCdpTargets(options, homeDir, 1800)).cdp;
  const startupAutoStart = await getStartupAutoStartStatus({
    platform, homeDir, env: options.env, startupDir: options.startupDir, startupShortcutPath: options.startupShortcutPath
  });
  const macLauncherApp = await getMacLauncherAppStatus({
    platform, homeDir, macLauncherAppPath: options.macLauncherAppPath, antigravityAppPath: options.antigravityAppPath
  });

  const rawWatcherPid = Number(watcherLock?.pid);
  const watcherActive = Number.isInteger(rawWatcherPid) && rawWatcherPid > 0 && isPidAlive(rawWatcherPid);

  return {
    version: ATELIER_VERSION, platform, pluginInstalled, pluginDir, configExists, configPath, config,
    watcherActive, watcherPid: watcherActive ? rawWatcherPid : null, lockFilePath,
    shortcuts, startupAutoStart, macLauncherApp, cdp
  };
}

const DOCTOR_LIVE_EXPRESSION = `(() => {
  const api = typeof window !== 'undefined' ? window.__agAtelier : null;
  if (!api) return { attached: false };
  if (typeof api.diagnose === 'function') return { attached: true, hasDiagnose: true, diagnose: api.diagnose() };
  return {
    attached: true, hasDiagnose: false,
    diagnose: {
      version: api.version || null,
      config: typeof api.getConfig === 'function' ? api.getConfig() : null,
      sound: typeof api.getSoundStats === 'function' ? api.getSoundStats() : null
    }
  };
})()`;

const formatBytes = (bytes) => {
  const v = Number.isFinite(bytes) && bytes >= 0 ? bytes : 0;
  return v < 1024 ? `${v} B` : v < 1048576 ? `${(v / 1024).toFixed(1)} KB` : `${(v / 1048576).toFixed(2)} MB`;
};

function analyzeGpuHealth(webgl, fallbackScene = null) {
  const w = asObject(webgl);
  const scene = w?.scene || fallbackScene || 'unknown';
  const renderer = typeof w?.renderer === 'string' && w.renderer ? w.renderer : 'none';
  const hasGrid = Number.isFinite(w?.cols) && Number.isFinite(w?.rows) && w.cols > 0 && w.rows > 0;
  const cols = hasGrid ? w.cols : null;
  const rows = hasGrid ? w.rows : null;
  const targetFps = Number.isFinite(w?.targetFps) ? w.targetFps : null;
  const hasFbo = Number.isFinite(w?.fboW) && Number.isFinite(w?.fboH) && w.fboW > 0 && w.fboH > 0;
  const fboW = hasFbo ? w.fboW : null;
  const fboH = hasFbo ? w.fboH : null;
  const fboScale = Number.isFinite(w?.fboScale) ? w.fboScale : null;
  const avgFrameMs = Number.isFinite(w?.avgFrameMs) ? w.avgFrameMs : null;
  const qualityTier = w?.qualityTier !== undefined && w?.qualityTier !== null && w?.qualityTier !== '' ? String(w.qualityTier) : null;
  const softwareRenderer = typeof w?.softwareRenderer === 'boolean' ? w.softwareRenderer : null;

  const warnings = [];
  if (renderer !== 'webgl2') warnings.push(`renderer is "${renderer}" (expected webgl2)`);
  if (softwareRenderer === true) warnings.push('software renderer active');
  if (avgFrameMs !== null && avgFrameMs > 16) warnings.push(`avgFrameMs ${avgFrameMs.toFixed(1)} ms (>16 ms)`);

  return {
    ok: warnings.length === 0,
    renderer,
    scene,
    paused: Boolean(w?.paused),
    staticHold: Boolean(w?.staticHold),
    cols,
    rows,
    grid: hasGrid ? `${cols}x${rows}` : null,
    targetFps,
    fboW,
    fboH,
    fbo: hasFbo ? `${fboW}x${fboH}` : null,
    fboScale,
    avgFrameMs,
    qualityTier,
    softwareRenderer,
    warnings
  };
}

function formatGpuSummary(gpu) {
  if (!gpu) return 'n/a';
  const parts = [
    `renderer ${gpu.renderer}${gpu.paused ? ' (paused)' : ''}${gpu.staticHold ? ' (static-hold)' : ''}`,
    `scene ${gpu.scene}`
  ];
  if (gpu.grid) parts.push(`grid ${gpu.grid}`);
  if (gpu.targetFps !== null) parts.push(`targetFps ${gpu.targetFps}`);
  if (gpu.fbo) parts.push(`fbo ${gpu.fbo}${gpu.fboScale !== null ? ` (${gpu.fboScale.toFixed(2)}x)` : ''}`);
  else if (gpu.fboScale !== null) parts.push(`fboScale ${gpu.fboScale.toFixed(2)}`);
  if (gpu.avgFrameMs !== null) parts.push(`avgFrameMs ${gpu.avgFrameMs.toFixed(2)}ms`);
  if (gpu.qualityTier !== null) parts.push(`tier ${gpu.qualityTier}`);
  if (gpu.softwareRenderer !== null) parts.push(`softwareRenderer=${gpu.softwareRenderer}`);
  return parts.join(' · ');
}

function analyzeSelectorHealth(selectorCounts, matchedSelectors, missedSelectors) {
  const totalCount = matchedSelectors.length + missedSelectors.length;
  const activeCritical = [];
  const missingCritical = [];
  if (selectorCounts) {
    for (const key of CRITICAL_HOST_SELECTORS) {
      if (!Object.hasOwn(selectorCounts, key)) continue;
      const val = selectorCounts[key];
      const count = typeof val === 'number' ? val : typeof val?.count === 'number' ? val.count : val ? 1 : 0;
      (count > 0 ? activeCritical : missingCritical).push(key);
    }
  }
  const missedOptional = missedSelectors.filter((key) => !missingCritical.includes(key));
  return {
    available: totalCount > 0,
    matchedCount: matchedSelectors.length,
    totalCount,
    activeCritical,
    missingCritical,
    missedOptional,
    ok: totalCount > 0 && missingCritical.length === 0
  };
}

function summarizeLiveDiagnose(raw) {
  const matchedSelectors = [];
  const missedSelectors = [];
  const selectorCounts = asObject(raw?.selectors);
  if (selectorCounts) {
    for (const [key, val] of Object.entries(selectorCounts)) {
      const count = typeof val === 'number' ? val : typeof val?.count === 'number' ? val.count : val ? 1 : 0;
      (count > 0 ? matchedSelectors : missedSelectors).push(key);
    }
  }
  const webgl = asObject(raw?.webgl);
  const sound = asObject(raw?.sound);
  const config = asObject(raw?.config);
  const scene = raw?.scene || config?.asciiScene || null;
  const soundProfile = sound?.profile || config?.soundProfile || null;
  const soundEnabled = typeof config?.soundEffects === 'boolean'
    ? config.soundEffects : typeof sound?.enabled === 'boolean' ? sound.enabled : null;
  const gpuHealth = analyzeGpuHealth(webgl, scene);
  const selectorHealth = analyzeSelectorHealth(selectorCounts, matchedSelectors, missedSelectors);
  return {
    version: raw?.version || null, platform: raw?.platform || null,
    scene,
    soundMode: soundEnabled === false ? 'off' : soundProfile || 'full',
    soundProfile,
    zenHidden: Boolean(raw?.zenHidden), agentBusy: Boolean(raw?.agentBusy), awaitingApproval: Boolean(raw?.awaitingApproval),
    matchedSelectors, missedSelectors, selectorCounts, webgl, sound, config, gpuHealth, selectorHealth
  };
}

export async function runDoctorDiagnostics(options = {}) {
  const platform = options.platform || process.platform;
  const homeDir = options.homeDir || os.homedir();
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 2000;
  const watchLogPath = options.watchLogPath || getDefaultWatchLogPath({ homeDir });
  const baseStatus = await getInstallStatus({ ...options, platform, homeDir, skipCdp: true });
  const checks = [];
  const addCheck = (id, label, status, summary, detail = '') => checks.push({ id, label, status, summary, detail });

  // 1. Plugin install & version match
  let installedVersion = null;
  let pluginPackageValid = false;
  if (baseStatus.pluginInstalled) {
    const pkg = await readJsonSafe(path.join(baseStatus.pluginDir, 'package.json'));
    if (pkg.ok && asObject(pkg.data)) {
      pluginPackageValid = true;
      if (typeof pkg.data.version === 'string' && pkg.data.version.trim()) installedVersion = pkg.data.version.trim();
    }
    if (!installedVersion) {
      const man = await readJsonSafe(path.join(baseStatus.pluginDir, 'atelier-install.json'));
      if (man.ok && typeof man.data?.version === 'string' && man.data.version.trim()) installedVersion = man.data.version.trim();
    }
  }
  const versionMatch = baseStatus.pluginInstalled && pluginPackageValid && (!installedVersion || installedVersion === ATELIER_VERSION);
  const plugin = { installed: baseStatus.pluginInstalled, pluginDir: baseStatus.pluginDir, expectedVersion: ATELIER_VERSION, installedVersion, versionMatch };
  if (!baseStatus.pluginInstalled) addCheck('plugin', 'Plugin install', 'warn', 'Not installed', baseStatus.pluginDir);
  else if (!pluginPackageValid) addCheck('plugin', 'Plugin install', 'fail', 'Installed package.json is unreadable or invalid JSON', baseStatus.pluginDir);
  else if (!versionMatch) addCheck('plugin', 'Plugin install', 'warn', `Version mismatch (installed v${installedVersion}, current v${ATELIER_VERSION})`, 'Run reinstall/update to refresh plugin files');
  else addCheck('plugin', 'Plugin install', 'ok', `Installed v${installedVersion || ATELIER_VERSION} (matches current)`, baseStatus.pluginDir);

  // 2. Config file validity
  let configValid = true;
  let configError = null;
  let sanitizedConfig = baseStatus.config;
  if (baseStatus.configExists) {
    const cfg = await readJsonSafe(baseStatus.configPath);
    if (!cfg.ok) { configValid = false; configError = cfg.error; }
    else if (!asObject(cfg.data) || Array.isArray(cfg.data)) { configValid = false; configError = 'Config root must be a JSON object'; }
    else sanitizedConfig = sanitizeConfig(cfg.data);
  }
  const soundMode = sanitizedConfig.soundEffects === false ? 'off' : sanitizedConfig.soundProfile || 'full';
  const config = { exists: baseStatus.configExists, valid: configValid, path: baseStatus.configPath, config: sanitizedConfig, error: configError };
  addCheck(
    'config', 'Config file', configValid ? 'ok' : 'fail',
    configValid ? `${baseStatus.configExists ? 'Valid' : 'Default config active'} (scene: ${sanitizedConfig.asciiScene}, sound: ${soundMode})` : 'Invalid config JSON',
    configValid ? baseStatus.configPath : configError || baseStatus.configPath
  );

  // 3. Watcher PID & log size
  const staleLock = fsSync.existsSync(baseStatus.lockFilePath) && !baseStatus.watcherActive;
  let logExists = false;
  let logSizeBytes = 0;
  try {
    const st = await fs.stat(watchLogPath);
    if (st.isFile()) { logExists = true; logSizeBytes = st.size; }
  } catch {}
  const logOversized = logSizeBytes > MAX_WATCH_LOG_BYTES;
  const watcher = {
    active: baseStatus.watcherActive, pid: baseStatus.watcherPid, lockFilePath: baseStatus.lockFilePath,
    staleLock, logPath: watchLogPath, logExists, logSizeBytes, maxLogBytes: MAX_WATCH_LOG_BYTES, logOversized
  };
  const logLabel = logExists ? `log ${formatBytes(logSizeBytes)}${logOversized ? ' (>256 KB cap)' : ''}` : 'no log yet';
  if (baseStatus.watcherActive) addCheck('watcher', 'Watch daemon', logOversized ? 'warn' : 'ok', `Running (PID ${baseStatus.watcherPid}), ${logLabel}`, watchLogPath);
  else if (staleLock) addCheck('watcher', 'Watch daemon', 'warn', `Stopped (stale lock file), ${logLabel}`, baseStatus.lockFilePath);
  else addCheck('watcher', 'Watch daemon', baseStatus.pluginInstalled ? 'warn' : 'info', `Stopped, ${logLabel}`, watchLogPath);

  // 4. Platform integration
  const patchedShortcutsCount = baseStatus.shortcuts.filter((s) => s.hasDebugFlag).length;
  const integration = {
    platform, shortcuts: baseStatus.shortcuts, patchedShortcutsCount,
    startupAutoStart: baseStatus.startupAutoStart, macLauncherApp: baseStatus.macLauncherApp
  };
  if (platform === 'darwin') {
    const appReady = Boolean(baseStatus.macLauncherApp?.installed);
    const agentReady = Boolean(baseStatus.startupAutoStart?.enabled);
    addCheck(
      'integration', 'macOS integration',
      appReady && agentReady ? 'ok' : baseStatus.pluginInstalled || appReady || agentReady ? 'warn' : 'info',
      `Launcher app ${appReady ? 'ready' : 'not installed'}, LaunchAgent ${agentReady ? 'enabled' : 'disabled'}`,
      baseStatus.startupAutoStart?.path || baseStatus.macLauncherApp?.path || ''
    );
  } else if (platform === 'win32') {
    const total = baseStatus.shortcuts.length;
    const startupEnabled = Boolean(baseStatus.startupAutoStart?.enabled);
    addCheck(
      'integration', 'Shortcuts & auto-start',
      patchedShortcutsCount > 0 && startupEnabled ? 'ok' : baseStatus.pluginInstalled || total > 0 ? 'warn' : 'info',
      `${total > 0 ? `${patchedShortcutsCount} of ${total} shortcut(s) ready` : 'no Antigravity .lnk shortcuts found'}; Startup ${startupEnabled ? 'enabled' : 'disabled'}`,
      baseStatus.startupAutoStart?.path || ''
    );
  } else {
    addCheck('integration', 'Linux launch integration', 'info', 'Manual launch flag (--remote-debugging-port=0)', 'Start Antigravity with --remote-debugging-port=0 and run npm run start:atelier');
  }

  // 5. Loopback CDP & 6. Live window runtime diagnose()
  let cdp = { ...EMPTY_CDP, skipped: Boolean(options.skipCdp), source: null };
  const windows = [];
  if (options.skipCdp) {
    addCheck('cdp', 'Loopback CDP', 'info', 'Skipped', 'CDP probe skipped by option');
    addCheck('runtime', 'Live runtime', 'info', 'Skipped (CDP check skipped)');
  } else {
    const probe = await probeCdpTargets({ ...options, platform }, homeDir, timeoutMs);
    cdp = { ...probe.cdp, skipped: false, source: probe.cdp.source ?? null, ...(probe.error ? { error: probe.error } : {}) };
    if (cdp.active) {
      addCheck('cdp', 'Loopback CDP', 'ok', `Connected on 127.0.0.1:${cdp.port} (${cdp.windowCount} window(s))`, cdp.source || `127.0.0.1:${cdp.port}`);
      for (const target of probe.targets) {
        let session = null;
        try {
          session = await connectToPageTarget(target, { timeoutMs });
          const res = await session.evaluate(DOCTOR_LIVE_EXPRESSION, { timeoutMs });
          windows.push(
            res?.attached
              ? { id: target.id, title: target.title, attached: true, hasDiagnose: Boolean(res.hasDiagnose), ...summarizeLiveDiagnose(res.diagnose) }
              : { id: target.id, title: target.title, attached: false }
          );
        } catch (err) {
          windows.push({ id: target.id, title: target.title, attached: false, error: formatError(err) });
        } finally {
          if (session) await session.close().catch(() => {});
        }
      }
      const attached = windows.filter((w) => w.attached);
      if (attached.length === 0) {
        addCheck('runtime', 'Live runtime', 'warn', `Atelier not yet attached (${probe.targets.length} open window(s))`, 'Start the watch daemon or run `npm run inject` to attach');
      } else {
        const p = attached[0];
        const totalSel = p.matchedSelectors.length + p.missedSelectors.length;
        const selPart = totalSel > 0 ? `${p.matchedSelectors.length}/${totalSel} selectors active` : 'selectors n/a';
        const webglPart = p.webgl ? `renderer ${p.webgl.renderer || 'unknown'}${p.webgl.paused ? ' (paused)' : ''}` : 'renderer n/a';
        const soundPart = p.sound ? `sound ${p.soundMode} (${p.sound.decodedCount ?? 0} decoded)` : `sound ${p.soundMode || 'n/a'}`;
        const gpuWarnings = [...new Set(attached.flatMap((w) => w.gpuHealth?.warnings || []))];
        const missingCriticalAll = [...new Set(attached.flatMap((w) => w.selectorHealth?.missingCritical || []))];
        const runtimeWarn = gpuWarnings.length > 0 || missingCriticalAll.length > 0 || !p.selectorHealth?.available;
        addCheck(
          'runtime', 'Live runtime', runtimeWarn ? 'warn' : 'ok',
          `${attached.length}/${probe.targets.length} attached · scene ${p.scene || 'unknown'} · ${soundPart} · ${webglPart} · ${selPart}`,
          !p.selectorHealth?.available
            ? 'Re-inject or reload window to enable full selector & WebGL2 diagnostics'
            : missingCriticalAll.length > 0
              ? `Missing critical selectors (0 matches): ${missingCriticalAll.join(', ')}`
              : gpuWarnings.length > 0
                ? `GPU warnings: ${gpuWarnings.join('; ')}`
                : p.missedSelectors.length > 0
                  ? `Inactive optional selectors: ${p.missedSelectors.join(', ')}`
                  : 'All tracked host selectors matched'
        );

        const gpuDetailParts = [];
        if (gpuWarnings.length > 0) gpuDetailParts.push(`Warning: ${gpuWarnings.join('; ')}`);
        if (Number.isFinite(p.webgl?.width) && Number.isFinite(p.webgl?.height) && p.webgl.width > 0 && p.webgl.height > 0) {
          gpuDetailParts.push(`viewport ${p.webgl.width}x${p.webgl.height}`);
        }
        if (typeof p.webgl?.parallelCompile === 'boolean') gpuDetailParts.push(`parallelCompile=${p.webgl.parallelCompile}`);
        addCheck(
          'gpu', 'GPU / WebGL2', gpuWarnings.length > 0 ? 'warn' : 'ok',
          formatGpuSummary(p.gpuHealth),
          gpuDetailParts.join(' · ')
        );

        const selHealth = p.selectorHealth;
        const criticalTotal = selHealth.activeCritical.length + selHealth.missingCritical.length;
        const selSummary = !selHealth.available
          ? 'Selector telemetry unavailable'
          : missingCriticalAll.length > 0
            ? `${selHealth.matchedCount}/${selHealth.totalCount} selectors active · missing critical: ${missingCriticalAll.join(', ')}`
            : `${selHealth.matchedCount}/${selHealth.totalCount} selectors active (${selHealth.activeCritical.length}/${criticalTotal} critical matched)`;
        const selDetail = !selHealth.available
          ? 'Re-inject or reload window to enable host DOM selector telemetry'
          : missingCriticalAll.length > 0
            ? `Critical host selectors returned 0 (${missingCriticalAll.join(', ')}) — Antigravity DOM may have changed`
            : selHealth.missedOptional.length > 0
              ? `Inactive optional/transient selectors: ${selHealth.missedOptional.join(', ')}`
              : 'All tracked host selectors matched';
        addCheck('selectors', 'Host DOM selectors', !selHealth.available || missingCriticalAll.length > 0 ? 'warn' : 'ok', selSummary, selDetail);
      }
    } else {
      addCheck('cdp', 'Loopback CDP', baseStatus.pluginInstalled ? 'warn' : 'info', 'Not connected', cdp.error || 'Waiting for Antigravity with --remote-debugging-port=0');
      addCheck('runtime', 'Live runtime', 'info', 'Skipped (no open Antigravity CDP window)');
    }
  }

  return {
    ok: !checks.some((c) => c.status === 'fail'),
    healthy: checks.every((c) => c.status === 'ok' || c.status === 'info'),
    version: ATELIER_VERSION, platform, timestamp: new Date().toISOString(),
    checks, plugin, config, watcher, integration, cdp, windows
  };
}

export async function installAtelier(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const platform = options.platform || process.platform;
  const isWin = platform === 'win32';
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : DEFAULT_ROOT_DIR;
  const homeDir = options.homeDir || os.homedir();
  const pluginDir = path.resolve(options.pluginDir || getDefaultPluginDir({ homeDir }));
  const configPath = resolveConfigPath({ ...options, homeDir });

  const startScriptPath = path.join(pluginDir, 'src', 'cli', 'start.mjs');
  const setupScriptPath = path.join(pluginDir, 'src', 'cli', 'setup.mjs');
  const launcherExt = isWin ? '.cmd' : '.command';
  const launcherPath = path.join(pluginDir, `Start Antigravity Atelier${launcherExt}`);
  const setupLauncherPath = path.join(pluginDir, `Atelier Setup${launcherExt}`);
  const macAppLaunchCmdPath = path.join(pluginDir, 'Launch Antigravity with Atelier.command');
  const deployedFiles = [];

  if (!dryRun) {
    await fs.mkdir(pluginDir, { recursive: true, mode: 0o700 });
    for (const rel of DEPLOY_ENTRIES) {
      const src = path.join(rootDir, rel);
      const dest = path.join(pluginDir, rel);
      if (path.resolve(src) !== path.resolve(dest)) {
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.cp(src, dest, { recursive: true, force: true });
      }
      deployedFiles.push(dest);
    }

    const manifestPath = path.join(pluginDir, 'atelier-install.json');
    const manifest = {
      name: 'antigravity-atelier', version: ATELIER_VERSION, platform,
      installedAt: new Date().toISOString(), sourceDir: rootDir, debugFlag: REMOTE_DEBUG_FLAG,
      patchShortcuts: options.patchShortcuts !== false, enableStartup: options.enableStartup !== false
    };
    await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    deployedFiles.push(manifestPath);

    if (isWin) {
      await fs.writeFile(launcherPath, ['@echo off', 'setlocal', `node "${startScriptPath}" %*`, ''].join('\r\n'), 'utf8');
      await fs.writeFile(setupLauncherPath, ['@echo off', 'setlocal', 'title Antigravity Atelier Setup', `node "${setupScriptPath}" %*`, 'if errorlevel 1 pause', ''].join('\r\n'), 'utf8');
      deployedFiles.push(launcherPath, setupLauncherPath);
    } else {
      const nodePath = path.resolve(options.nodePath || process.execPath);
      const cmdScript = (script) => buildPosixNodeScript(nodePath, [`exec "$NODE_BIN" ${escapePosixSingleQuoted(script)} "$@"`]);
      await writePosixExecutable(launcherPath, cmdScript(startScriptPath));
      await writePosixExecutable(setupLauncherPath, cmdScript(setupScriptPath));
      deployedFiles.push(launcherPath, setupLauncherPath);
      if (platform === 'darwin') {
        await writePosixExecutable(macAppLaunchCmdPath, createMacLauncherScript({ nodePath, startScriptPath, antigravityAppPath: options.antigravityAppPath }));
        deployedFiles.push(macAppLaunchCmdPath);
      }
    }
  } else {
    deployedFiles.push(...DEPLOY_ENTRIES.map((rel) => path.join(pluginDir, rel)), launcherPath, setupLauncherPath);
    if (platform === 'darwin') deployedFiles.push(macAppLaunchCmdPath);
  }

  const configExisted = fsSync.existsSync(configPath);
  const activeConfig = await loadConfig(configPath);
  if (!configExisted && !dryRun) await saveConfig(activeConfig, configPath);

  const shared = { platform, homeDir, env: options.env, dryRun };
  const shortcuts = options.patchShortcuts !== false
    ? { ...(await patchShortcutsWithDebugFlag({ ...shared, shortcutPaths: options.shortcutPaths, backupDir: path.join(pluginDir, 'backups') })), skipped: false }
    : { scanned: 0, patchedCount: 0, skipped: true, items: [] };

  let macLauncherApp = { supported: false, installed: false, wouldInstall: false, skipped: true, path: null };
  if (platform === 'darwin' || options.macLauncherAppPath) {
    macLauncherApp = options.patchShortcuts !== false
      ? {
          ...(await installMacLauncherApp({
            pluginDir, startScriptPath, nodePath: options.nodePath, version: ATELIER_VERSION,
            platform, homeDir, macLauncherAppPath: options.macLauncherAppPath, antigravityAppPath: options.antigravityAppPath, dryRun
          })),
          skipped: false
        }
      : { ...(await removeMacLauncherApp({ platform, homeDir, macLauncherAppPath: options.macLauncherAppPath, dryRun })), installed: false, skipped: true };
  }

  const startupOpts = { ...shared, startupDir: options.startupDir, startupShortcutPath: options.startupShortcutPath };
  const startupAutoStart = options.enableStartup !== false
    ? await installStartupAutoStart({ ...startupOpts, pluginDir, startScriptPath, nodePath: options.nodePath })
    : { ...(await removeStartupAutoStart(startupOpts)), installed: false, skipped: true };

  const activeRoot = fsSync.existsSync(path.join(pluginDir, 'src')) ? pluginDir : rootDir;
  const liveInjection = !dryRun && options.injectIfLive !== false
    ? { attempted: true, ...(await injectOnce({ rootDir: activeRoot, config: activeConfig, port: options.port, portFile: options.portFile, timeoutMs: 2000 })) }
    : { attempted: false, ok: false, injectedCount: 0 };

  let watcherStart = { attempted: false, started: false, alreadyRunning: false, reloaded: false, restarted: false, pid: null };
  if (!dryRun) {
    const forceRestart = options.restartIfRunning === true;
    const reloadResult = !forceRestart
      ? await reloadWatcherDaemon({ homeDir, lockFilePath: options.lockFilePath }).catch(() => ({ ok: false, reloaded: false, pid: null }))
      : { ok: false, reloaded: false, pid: null };

    if (reloadResult.reloaded) {
      watcherStart = {
        attempted: true, ok: true, mode: 'background', started: false, alreadyRunning: true,
        reloaded: true, restarted: false, pid: reloadResult.pid
      };
    } else if (options.startWatcher) {
      watcherStart = {
        attempted: true, reloaded: false,
        ...(await startAtelierWatcher({
          rootDir: activeRoot, homeDir, lockFilePath: options.lockFilePath, watchLogPath: options.watchLogPath,
          configPath, port: options.port, mode: 'background', restartIfRunning: options.restartIfRunning !== false
        }))
      };
    }
  }

  return {
    ok: true, dryRun, platform, version: ATELIER_VERSION, pluginDir, launcherPath, setupLauncherPath,
    deployedFiles, configPath, configCreated: !configExisted && !dryRun,
    shortcuts, macLauncherApp, startupAutoStart, liveInjection, watcherStart
  };
}

function printHumanStatus(st) {
  const startup = st.startupAutoStart?.supported
    ? st.startupAutoStart.enabled ? `Enabled -> ${st.startupAutoStart.path}` : 'Disabled'
    : 'Not applicable on this platform';
  const lines = [
    `Antigravity Atelier v${st.version} — Status`,
    `  Plugin:       ${st.pluginInstalled ? 'Installed' : 'Not installed'} -> ${st.pluginDir}`,
    `  Config:       ${st.configExists ? 'Present' : 'Default'} -> ${st.configPath}`,
    `  Watch daemon: ${st.watcherActive ? `Running (PID ${st.watcherPid})` : 'Stopped'}`,
    `  Auto-start:   ${startup}`,
    `  Loopback CDP: ${st.cdp.active ? `Connected on 127.0.0.1:${st.cdp.port} (${st.cdp.windowCount} window(s))` : 'Waiting for Antigravity with remote debugging enabled'}`
  ];
  if (st.macLauncherApp?.supported) lines.push(`  macOS App:    ${st.macLauncherApp.installed ? `Ready -> ${st.macLauncherApp.path}` : 'Not installed'}`);
  if (st.shortcuts.length > 0) lines.push('  Shortcuts:', ...st.shortcuts.map((s) => `    - ${s.path} [${s.hasDebugFlag ? REMOTE_DEBUG_FLAG : 'stock'}]`));
  process.stdout.write(`${lines.join('\n')}\n`);
}

function printHumanInstall(rep) {
  const lines = [
    `Antigravity Atelier v${rep.version} — ${rep.dryRun ? 'Dry Run (--dry-run)' : 'Installed'}`,
    `  Plugin dir:   ${rep.pluginDir}`,
    `  Launcher:     ${rep.launcherPath}`,
    `  Config file:  ${rep.configPath}`
  ];
  if (!rep.shortcuts.skipped && rep.platform !== 'darwin') {
    lines.push(`  Shortcuts:    updated ${rep.shortcuts.patchedCount} of ${rep.shortcuts.scanned} (${REMOTE_DEBUG_FLAG})`);
  }
  if (rep.macLauncherApp?.supported) {
    const m = rep.macLauncherApp;
    const msg = m.installed ? `ready -> ${m.path}` : m.wouldInstall ? `would create -> ${m.path}` : m.removed ? 'removed' : null;
    if (msg) lines.push(`  macOS App:    ${msg}`);
  }
  if (rep.startupAutoStart?.supported) {
    const s = rep.startupAutoStart;
    const msg = s.installed ? `enabled -> ${s.path}` : s.wouldInstall ? `would enable -> ${s.path}` : s.removed ? 'disabled (auto-start entry removed)' : null;
    if (msg) lines.push(`  Auto-start:   ${msg}`);
  }
  if (rep.watcherStart?.attempted) {
    const w = rep.watcherStart;
    const label = w.reloaded ? 'reloaded live in background' : w.restarted ? 'restarted in background' : w.alreadyRunning ? 'already running' : 'started in background';
    lines.push(`  Watcher:      ${label} (PID ${w.pid})`);
  }
  if (rep.liveInjection.attempted && rep.liveInjection.ok) {
    lines.push(`  Live CDP:     active in ${rep.liveInjection.injectedCount} open window(s) (127.0.0.1:${rep.liveInjection.port})`);
  } else if (!rep.dryRun) {
    const nextStep = rep.platform === 'darwin'
      ? 'quit Antigravity (Cmd+Q) and open "Antigravity Atelier" from ~/Applications or Spotlight (or run `open -a "Antigravity" --args --remote-debugging-port=0`).'
      : rep.platform === 'linux'
        ? 'launch Antigravity with `--remote-debugging-port=0` and run `npm run start:atelier`.'
        : 'relaunch Antigravity via its shortcut and run `npm run start:atelier` (or open Start Antigravity Atelier.cmd).';
    lines.push(`  Next step:    ${nextStep}`);
  }
  lines.push('  Revert:       run `node src/cli/remove.mjs` or click "Uninstall & restore stock" in Settings.');
  process.stdout.write(`${lines.join('\n')}\n`);
}

function printHumanDoctor(rep) {
  const badges = { ok: 'OK  ', warn: 'WARN', fail: 'FAIL', info: 'INFO' };
  const lines = [`Antigravity Atelier v${rep.version} — Doctor Diagnostics (${rep.platform})`, ''];
  for (const check of rep.checks) {
    lines.push(`  [${badges[check.status] || 'INFO'}] ${check.label}: ${check.summary}`);
    if (check.detail) lines.push(`         ${check.detail}`);
  }
  if (Array.isArray(rep.windows) && rep.windows.length > 0) {
    lines.push('', '  Live windows:');
    for (const win of rep.windows) {
      const title = win.title || win.id || 'Antigravity';
      if (!win.attached) { lines.push(`    - ${title}: not attached${win.error ? ` (${win.error})` : ''}`); continue; }
      const totalSel = win.matchedSelectors.length + win.missedSelectors.length;
      const gpu = win.gpuHealth || analyzeGpuHealth(win.webgl, win.scene);
      const sel = win.selectorHealth || analyzeSelectorHealth(win.selectorCounts, win.matchedSelectors, win.missedSelectors);
      lines.push(`    - ${title}: scene=${win.scene || 'n/a'} sound=${win.soundMode || 'n/a'} (decoded=${win.sound?.decodedCount ?? 0})`);
      lines.push(`      gpu:       ${formatGpuSummary(gpu)}`);
      if (gpu.warnings.length > 0) lines.push(`      [WARN]     GPU: ${gpu.warnings.join('; ')}`);
      lines.push(`      selectors: ${totalSel > 0 ? `${sel.matchedCount}/${sel.totalCount} selectors active` : 'n/a'}`);
      if (sel.missingCritical.length > 0) lines.push(`      [WARN]     Missing critical selectors (0 matches): ${sel.missingCritical.join(', ')}`);
      if (sel.missedOptional.length > 0) lines.push(`      optional:  inactive (${sel.missedOptional.join(', ')})`);
    }
  }
  lines.push('', rep.ok ? (rep.healthy ? '  Summary: All diagnostic checks passed.' : '  Summary: Diagnostics completed with warnings (read-only).') : '  Summary: One or more diagnostic checks failed (read-only).');
  process.stdout.write(`${lines.join('\n')}\n`);
}

async function runCli() {
  const args = parseInstallArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write([
      'Antigravity Atelier — CLI Installer', 'Usage:',
      '  node src/cli/install.mjs [--install] [--start] [--dry-run] [--no-shortcuts] [--no-startup] [--json]',
      '  node src/cli/install.mjs --status [--json]', '  node src/cli/install.mjs --doctor [--json]', ''
    ].join('\n'));
    return;
  }
  const emit = (data, fn) => (args.json ? process.stdout.write(`${JSON.stringify(data, null, 2)}\n`) : fn(data));
  if (args.mode === 'doctor') {
    const report = await runDoctorDiagnostics({ port: args.port });
    emit(report, printHumanDoctor);
    if (!report.ok) process.exitCode = 1;
    return;
  }
  if (args.mode === 'status') return emit(await getInstallStatus({ port: args.port }), printHumanStatus);
  emit(await installAtelier({
    dryRun: args.dryRun, patchShortcuts: args.patchShortcuts, enableStartup: args.enableStartup,
    injectIfLive: args.injectIfLive, startWatcher: args.startWatcher, port: args.port
  }), printHumanInstall);
}

runCliIfMain(import.meta.url, runCli, '[Atelier] Install error');

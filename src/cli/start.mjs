/**
 * Antigravity Atelier — Transparent Set-and-Forget Watcher Launcher
 *
 * Usage:
 *   node src/cli/start.mjs [--background|--foreground] [--stop] [--dry-run] [--json] [--port=N]
 */

import { spawn } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATELIER_VERSION } from '../runtime/bundle-builder.mjs';
import { startWatchDaemon } from '../runtime/injector.mjs';
import {
  getDefaultLockFilePath,
  getDefaultWatchLogPath,
  isPidAlive,
  parseCliFlags,
  patchShortcutsWithDebugFlag,
  runCliIfMain,
  stopWatcherDaemon
} from '../runtime/uninstall.mjs';

const DEFAULT_ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MAX_WATCH_LOG_BYTES = 262144; // 256 KB
export const WATCH_LOG_KEEP_BYTES = 65536; // 64 KB
export { getDefaultWatchLogPath };

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function rotateWatchLogIfNeeded(watchLogPath, options = {}) {
  const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes > 0 ? Math.floor(options.maxBytes) : MAX_WATCH_LOG_BYTES;
  const keepBytes = Math.min(Number.isFinite(options.keepBytes) && options.keepBytes > 0 ? Math.floor(options.keepBytes) : WATCH_LOG_KEEP_BYTES, maxBytes);

  let stat;
  try { stat = await fs.stat(watchLogPath); }
  catch (err) {
    if (err && err.code === 'ENOENT') return { rotated: false, previousSize: 0, newSize: 0 };
    throw err;
  }
  if (!stat.isFile() || stat.size <= maxBytes) return { rotated: false, previousSize: stat.size, newSize: stat.size };

  const bytesToRead = Math.min(stat.size, keepBytes);
  const tailBuffer = Buffer.allocUnsafe(bytesToRead);
  let fh = null;
  let bytesRead = 0;
  try {
    fh = await fs.open(watchLogPath, 'r');
    ({ bytesRead } = await fh.read(tailBuffer, 0, bytesToRead, Math.max(0, stat.size - bytesToRead)));
  } finally {
    if (fh) await fh.close().catch(() => {});
  }

  let kept = tailBuffer.subarray(0, bytesRead);
  const searchLimit = Math.min(kept.length - 1, 4096);
  const nlIdx = searchLimit > 0 ? kept.indexOf(0x0a) : -1;
  if (nlIdx >= 0 && nlIdx < searchLimit) kept = kept.subarray(nlIdx + 1);
  await fs.writeFile(watchLogPath, kept);
  return { rotated: true, previousSize: stat.size, newSize: kept.length };
}

export const parseStartArgs = (argv) =>
  parseCliFlags(
    argv,
    { mode: 'background', stop: false, dryRun: false, json: false, port: undefined, help: false },
    { '--foreground': ['mode', 'foreground'], '-f': ['mode', 'foreground'], '--background': ['mode', 'background'], '-b': ['mode', 'background'], '--stop': ['stop', true] }
  );

async function readActiveLock(lockFilePath) {
  try {
    const data = JSON.parse(await fs.readFile(lockFilePath, 'utf8'));
    const pid = Number(data?.pid);
    return isPidAlive(pid) ? { active: true, pid, data } : { active: false, pid: null, data };
  } catch {
    return { active: false, pid: null, data: null };
  }
}

async function healShortcutsIfOptedIn(rootDir, homeDir) {
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(rootDir, 'atelier-install.json'), 'utf8'));
    if (manifest?.patchShortcuts === true) {
      await patchShortcutsWithDebugFlag({ homeDir, backupDir: path.join(rootDir, 'backups') });
    }
  } catch {}
}

export async function startAtelierWatcher(options = {}) {
  const rootDir = path.resolve(options.rootDir || DEFAULT_ROOT_DIR);
  const homeDir = options.homeDir || os.homedir();
  const lockFilePath = options.lockFilePath || getDefaultLockFilePath({ homeDir });
  const watchLogPath = options.watchLogPath || getDefaultWatchLogPath({ homeDir });
  const injectorPath = path.join(rootDir, 'src', 'runtime', 'injector.mjs');
  const mode = options.mode === 'foreground' ? 'foreground' : 'background';
  const dryRun = Boolean(options.dryRun);
  const base = { ok: true, version: ATELIER_VERSION, mode, dryRun, lockFilePath, watchLogPath };

  let restarted = false;
  let previousPid = null;
  const existing = await readActiveLock(lockFilePath);

  if (existing.active) {
    if (!options.restartIfRunning) {
      if (!dryRun) await healShortcutsIfOptedIn(rootDir, homeDir);
      return { ...base, started: false, alreadyRunning: true, restarted: false, pid: existing.pid };
    }
    if (dryRun) {
      return {
        ...base, dryRun: true, started: false, wouldStart: true, wouldRestart: true,
        alreadyRunning: true, restarted: false, previousPid: existing.pid, pid: existing.pid, injectorPath
      };
    }
    previousPid = existing.pid;
    await stopAtelierWatcher({ homeDir, lockFilePath });
    if (previousPid && previousPid !== process.pid) {
      const deadline = Date.now() + 800;
      while (Date.now() < deadline && isPidAlive(previousPid)) await delay(50);
    }
    restarted = true;
  }

  if (dryRun) {
    return { ...base, dryRun: true, started: false, wouldStart: true, alreadyRunning: false, restarted: false, pid: null, injectorPath };
  }

  await healShortcutsIfOptedIn(rootDir, homeDir);
  const prevPart = previousPid !== null ? { previousPid } : {};

  if (mode === 'foreground') {
    const daemon = await startWatchDaemon({
      rootDir, homeDir, lockFilePath, configPath: options.configPath, port: options.port,
      onLog: (msg) => process.stdout.write(`[Atelier] ${msg}\n`),
      onUninstalled: () => { process.stdout.write('[Atelier] Uninstall complete: stock Antigravity UI restored.\n'); process.exit(0); }
    });
    const stopSelf = () => daemon.stop({ revertUi: false }).catch(() => {}).finally(() => process.exit(0));
    process.once('SIGINT', stopSelf);
    process.once('SIGTERM', stopSelf);
    return { ...base, mode: 'foreground', dryRun: false, started: true, alreadyRunning: false, restarted, ...prevPart, pid: daemon.pid };
  }

  await fs.mkdir(path.dirname(watchLogPath), { recursive: true });
  await rotateWatchLogIfNeeded(watchLogPath).catch(() => {});
  const logFd = fsSync.openSync(watchLogPath, 'a');
  const childArgs = [
    injectorPath, '--watch',
    ...(options.port !== undefined && options.port !== '' ? [`--port=${options.port}`] : []),
    ...(options.configPath ? [`--config=${options.configPath}`] : []),
    ...(options.homeDir ? [`--home-dir=${homeDir}`] : []),
    ...(options.lockFilePath ? [`--lock-file=${lockFilePath}`] : [])
  ];

  let child;
  try {
    child = spawn(process.execPath, childArgs, { cwd: rootDir, detached: true, windowsHide: true, stdio: ['ignore', logFd, logFd] });
    child.unref();
  } finally {
    try { fsSync.closeSync(logFd); } catch {}
  }

  const childPid = child.pid || null;
  let lockReady = false;
  const deadline = Date.now() + 1400;
  while (Date.now() < deadline) {
    if ((await readActiveLock(lockFilePath)).active) { lockReady = true; break; }
    if (childPid && !isPidAlive(childPid)) break;
    await delay(90);
  }

  const started = lockReady || Boolean(childPid && isPidAlive(childPid));
  return { ...base, ok: started, mode: 'background', dryRun: false, started, alreadyRunning: false, restarted, ...prevPart, pid: childPid, lockReady };
}

export async function stopAtelierWatcher(options = {}) {
  const result = await stopWatcherDaemon({ homeDir: options.homeDir, lockFilePath: options.lockFilePath, dryRun: Boolean(options.dryRun) });
  return { ok: true, version: ATELIER_VERSION, ...result };
}

function printHumanStart(rep) {
  if (rep.dryRun) {
    const status = rep.alreadyRunning ? `already running (PID ${rep.pid})` : 'would launch background watch daemon';
    return process.stdout.write(`Antigravity Atelier v${rep.version} — Launcher Dry Run (--dry-run)\n  Mode:      ${rep.mode}\n  Status:    ${status}\n  Log file:  ${rep.watchLogPath}\n`);
  }
  if (rep.mode === 'foreground' && !rep.alreadyRunning) {
    return process.stdout.write(`[Atelier] Watch daemon active in foreground (PID ${rep.pid}). Press Ctrl+C to stop.\n`);
  }
  const heading = rep.alreadyRunning ? 'Watcher Already Active' : `Background Watcher ${rep.restarted ? 'Restarted' : 'Started'}`;
  const lines = [
    `Antigravity Atelier v${rep.version} — ${heading}`,
    `  PID:       ${rep.pid ?? 'unknown'}`,
    `  Log file:  ${rep.watchLogPath}`,
    '  Stop:      run `npm run stop:atelier` (or `node src/cli/start.mjs --stop`).',
    ...(rep.alreadyRunning ? [] : ['  Revert:    run `npm run remove` or click "Uninstall & restore stock" in Settings.'])
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function printHumanStop(rep) {
  const status = rep.dryRun
    ? (rep.foundLock ? `would stop watcher daemon (PID ${rep.pid})` : 'not running')
    : rep.stopped ? `stopped watcher daemon (PID ${rep.pid})` : rep.foundLock ? 'cleaned stale lock file' : 'not running';
  process.stdout.write(`Antigravity Atelier v${rep.version} — Watcher ${status}\n`);
}

export async function runStartCli(argv = process.argv.slice(2)) {
  const args = parseStartArgs(argv);
  if (args.help) {
    process.stdout.write([
      'Antigravity Atelier — Set-and-Forget Watcher Launcher', 'Usage:',
      '  npm run start:atelier', '  npm run stop:atelier',
      '  node src/cli/start.mjs [--background|--foreground] [--stop] [--dry-run] [--json] [--port=N]', ''
    ].join('\n'));
    return null;
  }
  const report = args.stop
    ? await stopAtelierWatcher({ dryRun: args.dryRun })
    : await startAtelierWatcher({ mode: args.mode, dryRun: args.dryRun, port: args.port });
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else (args.stop ? printHumanStop : printHumanStart)(report);
  if (!args.stop && !report.ok) process.exitCode = 1;
  return report;
}

runCliIfMain(import.meta.url, runStartCli, '[Atelier] Launcher error');

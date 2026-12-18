/**
 * Antigravity Atelier — 1-Click Lossless Uninstall & Revert Engine
 *
 * Pure-Node [MS-SHLLINK] binary .lnk parser/updater, macOS LaunchAgent &
 * Gatekeeper-safe launcher app lifecycle, watcher shutdown, live CDP revert,
 * and config/plugin cleanup.
 */

import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDefaultConfigPath, removeConfigFile } from '../config/store.mjs';
import { ATELIER_BINDING_NAME, DESTROY_EXPRESSION } from './bundle-builder.mjs';
import { connectToPageTarget, listPageTargets, normalizeLoopbackUrl } from './cdp-client.mjs';

export { DESTROY_EXPRESSION };

export const REMOTE_DEBUG_FLAG = '--remote-debugging-port=0';
export const STARTUP_SHORTCUT_NAME = 'Antigravity Atelier.lnk';
export const MACOS_LAUNCH_AGENT_LABEL = 'com.antigravity.atelier';
export const MACOS_LAUNCH_AGENT_NAME = 'com.antigravity.atelier.plist';
export const MACOS_LAUNCHER_APP_NAME = 'Antigravity Atelier.app';

const LNK_HEADER_SIZE = 0x4c;
const LNK_CLSID = Buffer.from([0x01, 0x14, 0x02, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46]);
const LNK_SW_SHOWMINNOACTIVE = 7;
const LNK_ENV_BLOCK_SIZE = 0x314;
const LNK_ENV_BLOCK_SIG = 0xa0000001;
const LNK = {
  TARGET_ID_LIST: 0x001, LINK_INFO: 0x002, NAME: 0x004, RELATIVE_PATH: 0x008,
  WORKING_DIR: 0x010, ARGUMENTS: 0x020, ICON_LOCATION: 0x040, IS_UNICODE: 0x080,
  FORCE_NO_LINK_TRACK: 0x100, HAS_EXP_STRING: 0x200
};

const XML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const XML_UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const escapeXml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => XML_ESC[c]);
const unescapeXml = (v) => String(v ?? '').replace(/&(?:amp|lt|gt|quot|apos);/g, (m) => XML_UNESC[m]);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const trimmed = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const geminiConfigPath = (opts, ...parts) => path.join(opts?.homeDir || os.homedir(), '.gemini', 'config', ...parts);

export const formatError = (err) => (err instanceof Error ? err.message : String(err));
export const escapePosixSingleQuoted = (v) => `'${String(v ?? '').replaceAll("'", "'\\''")}'`;
export const getDefaultPluginDir = (options = {}) => geminiConfigPath(options, 'plugins', 'antigravity-atelier');
export const getDefaultLockFilePath = (options = {}) => geminiConfigPath(options, 'antigravity-atelier-watch.lock.json');
export const getDefaultWatchLogPath = (options = {}) => geminiConfigPath(options, 'antigravity-atelier-watch.log');

export function resolveConfigPath(options = {}) {
  if (options.configPath) return options.configPath;
  return options.homeDir ? geminiConfigPath(options, 'antigravity-atelier.json') : getDefaultConfigPath();
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

export function parseCliFlags(argv = process.argv.slice(2), defaults = {}, map = {}, parsePort = (v) => v) {
  const out = { ...defaults };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--json' && 'json' in out) out.json = true;
    else if ((arg === '--dry-run' || arg === '-n') && 'dryRun' in out) out.dryRun = true;
    else if (arg.startsWith('--port=') && 'port' in out) {
      const val = parsePort(arg.slice(7));
      if (val !== undefined) out.port = val;
    } else if (Object.hasOwn(map, arg)) {
      const [key, val] = map[arg];
      out[key] = val;
    }
  }
  return out;
}

export function runCliIfMain(metaUrl, runFn, errorPrefix) {
  if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(metaUrl))) {
    runFn().catch((err) => {
      process.stderr.write(`${errorPrefix}: ${formatError(err)}\n`);
      process.exitCode = 1;
    });
  }
}

export function buildPosixNodeScript(nodePath, bodyLines, pathSuffix = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin') {
  const nodeDir = path.posix.dirname(String(nodePath).replaceAll('\\', '/'));
  return [
    '#!/bin/sh',
    'set -eu',
    `export PATH=${escapePosixSingleQuoted(`${nodeDir}:${pathSuffix}`)}:"$PATH"`,
    `NODE_BIN=${escapePosixSingleQuoted(nodePath)}`,
    'if [ ! -x "$NODE_BIN" ]; then',
    '  NODE_BIN="$(command -v node || true)"',
    'fi',
    ...bodyLines,
    ''
  ].join('\n');
}

async function unlinkIfExists(filePath) {
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

function writeU32s(buf, pairs) {
  for (const [offset, value] of pairs) buf.writeUInt32LE(value >>> 0, offset);
  return buf;
}

function resolveWindowsAppData(options, homeDir, env) {
  return options.homeDir && !options.env?.APPDATA
    ? path.join(homeDir, 'AppData', 'Roaming')
    : env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
}

function resolvePluginScriptPaths(options) {
  const pluginDir = path.resolve(options.pluginDir || getDefaultPluginDir(options));
  const startScriptPath = path.resolve(options.startScriptPath || path.join(pluginDir, 'src', 'cli', 'start.mjs'));
  const nodePath = path.resolve(options.nodePath || process.execPath);
  return { pluginDir, startScriptPath, nodePath };
}

function runLaunchctl(args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    try {
      execFile('/bin/launchctl', args, { timeout: timeoutMs }, (err) => resolve(!err));
    } catch {
      resolve(false);
    }
  });
}

async function syncMacLaunchd(options, platform, isMacPlist, dryRun, action, plistPath) {
  if (dryRun || !isMacPlist || process.platform !== 'darwin' || platform !== 'darwin') return;
  if (options.startupDir || options.startupShortcutPath || typeof process.getuid !== 'function') return;
  if (path.resolve(options.homeDir || os.homedir()) !== path.resolve(os.homedir())) return;
  const domain = `gui/${process.getuid()}`;
  const target = `${domain}/${MACOS_LAUNCH_AGENT_LABEL}`;
  if (action === 'install') {
    await runLaunchctl(['bootout', target]);
    await runLaunchctl(['bootstrap', domain, plistPath]);
  } else if (!(await runLaunchctl(['bootout', target]))) {
    await runLaunchctl(['bootout', domain, plistPath]);
  }
}

function renderPlistEntries(entries, indent = '  ') {
  const lines = [];
  for (const [key, val] of entries) {
    if (val == null || val === '') continue;
    lines.push(`${indent}<key>${key}</key>`);
    if (typeof val === 'boolean') lines.push(`${indent}<${val}/>`);
    else if (Array.isArray(val)) {
      lines.push(`${indent}<array>`, ...val.map((v) => `${indent}  <string>${escapeXml(v)}</string>`), `${indent}</array>`);
    } else if (typeof val === 'object') {
      lines.push(`${indent}<dict>`, ...renderPlistEntries(Object.entries(val), `${indent}  `), `${indent}</dict>`);
    } else {
      lines.push(`${indent}<string>${escapeXml(val)}</string>`);
    }
  }
  return lines;
}

const buildXmlPlist = (entries) =>
  ['<?xml version="1.0" encoding="UTF-8"?>', '<plist version="1.0">', '<dict>', ...renderPlistEntries(entries), '</dict>', '</plist>', ''].join('\n');

/* -------------------------------------------------------------------------- */
/* Debug-Flag Argument Helpers & Binary [MS-SHLLINK] .lnk Engine              */
/* -------------------------------------------------------------------------- */

export function addDebugFlagToArgs(rawArgs, flag = REMOTE_DEBUG_FLAG) {
  const current = typeof rawArgs === 'string' ? rawArgs.trim() : '';
  const targetFlag = trimmed(flag) || REMOTE_DEBUG_FLAG;
  const existingRe = /(?:^|\s)"?--remote-debugging-port(?:=\S+?)?"?(?=\s|$)/i;
  const exactRe = new RegExp(`(?:^|\\s)"?${escapeRegExp(targetFlag)}"?(?=\\s|$)`, 'i');
  if (exactRe.test(current) || existingRe.test(current)) return current;
  return current ? `${current} ${targetFlag}` : targetFlag;
}

export function stripDebugFlagFromArgs(rawArgs, flag = REMOTE_DEBUG_FLAG) {
  if (typeof rawArgs !== 'string' || !rawArgs) return '';
  const target = (trimmed(flag) || REMOTE_DEBUG_FLAG).toLowerCase();
  const quoted = `"${target}"`;
  return rawArgs.trim().split(/\s+/).filter((t) => t && t.toLowerCase() !== target && t.toLowerCase() !== quoted).join(' ');
}

function readNullTerminatedInSlice(slice, relOffset, unicode) {
  if (!Number.isInteger(relOffset) || relOffset < 0 || relOffset >= slice.length) return '';
  let end = relOffset;
  if (unicode) {
    while (end + 1 < slice.length && !(slice[end] === 0 && slice[end + 1] === 0)) end += 2;
    return slice.subarray(relOffset, end).toString('utf16le');
  }
  while (end < slice.length && slice[end] !== 0) end += 1;
  return slice.subarray(relOffset, end).toString('latin1');
}

function encodeCountedString(value, isUnicode) {
  const strBuf = Buffer.from(value, isUnicode ? 'utf16le' : 'latin1');
  const charCount = isUnicode ? strBuf.length / 2 : strBuf.length;
  if (charCount > 0xffff) throw new Error(`Shortcut string exceeds maximum 65535 characters (${charCount})`);
  const countBuf = Buffer.allocUnsafe(2);
  countBuf.writeUInt16LE(charCount, 0);
  return Buffer.concat([countBuf, strBuf]);
}

function buildLnkHeader(flags, showCommand) {
  const header = Buffer.alloc(LNK_HEADER_SIZE, 0);
  LNK_CLSID.copy(header, 4);
  return writeU32s(header, [[0, LNK_HEADER_SIZE], [20, flags], [60, showCommand]]);
}

function encodeLnkStringData(entries, baseFlags, isUnicode) {
  let flags = baseFlags;
  const chunks = [];
  for (const [bit, value] of entries) {
    if (typeof value === 'string' && value.length > 0) {
      flags |= bit;
      chunks.push(encodeCountedString(value, isUnicode));
    }
  }
  return { flags, chunks };
}

export function parseLnkBuffer(inputBuffer) {
  const fail = (reason) => ({ isValid: false, reason });
  if (!inputBuffer || !(inputBuffer instanceof Uint8Array)) return fail('Input is not a Buffer or Uint8Array');
  const buf = Buffer.isBuffer(inputBuffer) ? inputBuffer : Buffer.from(inputBuffer);
  if (buf.length < LNK_HEADER_SIZE) return fail('Buffer shorter than 76-byte ShellLinkHeader');

  const headerSize = buf.readUInt32LE(0);
  if (headerSize !== LNK_HEADER_SIZE) return fail(`Unexpected ShellLinkHeader size 0x${headerSize.toString(16)}`);
  if (Buffer.compare(buf.subarray(4, 20), LNK_CLSID) !== 0) return fail('Invalid ShellLink CLSID');

  const flags = buf.readUInt32LE(20);
  const isUnicode = (flags & LNK.IS_UNICODE) !== 0;
  let offset = LNK_HEADER_SIZE;

  if (flags & LNK.TARGET_ID_LIST) {
    if (offset + 2 > buf.length) return fail('Truncated LinkTargetIDList size');
    offset += 2 + buf.readUInt16LE(offset);
    if (offset > buf.length) return fail('Truncated LinkTargetIDList body');
  }

  let localBasePath = null;
  if (flags & LNK.LINK_INFO) {
    if (offset + 4 > buf.length) return fail('Truncated LinkInfoSize');
    const linkInfoSize = buf.readUInt32LE(offset);
    if (linkInfoSize < 4 || offset + linkInfoSize > buf.length) return fail('Invalid LinkInfoSize bounds');
    if (linkInfoSize >= 0x1c) {
      const slice = buf.subarray(offset, offset + linkInfoSize);
      if (slice.readUInt32LE(8) & 1) {
        if (slice.readUInt32LE(4) >= 0x24 && linkInfoSize >= 0x24) {
          const uniOff = slice.readUInt32LE(28);
          if (uniOff > 0 && uniOff < linkInfoSize) localBasePath = readNullTerminatedInSlice(slice, uniOff, true) || null;
        }
        if (!localBasePath) {
          const ansiOff = slice.readUInt32LE(16);
          if (ansiOff > 0 && ansiOff < linkInfoSize) localBasePath = readNullTerminatedInSlice(slice, ansiOff, false) || null;
        }
      }
    }
    offset += linkInfoSize;
  }

  const readCounted = (bit) => {
    if (!(flags & bit)) return null;
    if (offset + 2 > buf.length) throw new Error('Truncated StringData CountCharacters');
    const byteLength = buf.readUInt16LE(offset) * (isUnicode ? 2 : 1);
    offset += 2;
    if (offset + byteLength > buf.length) throw new Error('Truncated StringData payload');
    const value = buf.subarray(offset, offset + byteLength).toString(isUnicode ? 'utf16le' : 'latin1');
    offset += byteLength;
    return value;
  };

  try {
    const name = readCounted(LNK.NAME);
    const relativePath = readCounted(LNK.RELATIVE_PATH);
    const workingDir = readCounted(LNK.WORKING_DIR);
    const argsSlotOffset = offset;
    const args = readCounted(LNK.ARGUMENTS);
    const afterArgsSlotOffset = offset;
    const iconLocation = readCounted(LNK.ICON_LOCATION);
    return {
      isValid: true, flags, isUnicode, name, relativePath, workingDir,
      arguments: args, iconLocation, localBasePath, argsSlotOffset, afterArgsSlotOffset
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Malformed StringData');
  }
}

export function createMockLnkBuffer(options = {}) {
  const isUnicode = options.isUnicode !== false;
  const pick = (k, def) => (options[k] !== undefined ? options[k] : def);
  const { flags, chunks } = encodeLnkStringData(
    [
      [LNK.NAME, pick('name', 'Antigravity')],
      [LNK.RELATIVE_PATH, pick('relativePath', '..\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe')],
      [LNK.WORKING_DIR, pick('workingDir', 'C:\\Users\\User\\AppData\\Local\\Programs\\antigravity')],
      [LNK.ARGUMENTS, pick('arguments', null)],
      [LNK.ICON_LOCATION, pick('iconLocation', 'C:\\Users\\User\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe')]
    ],
    isUnicode ? LNK.IS_UNICODE : 0,
    isUnicode
  );
  const terminalBlock = Buffer.isBuffer(options.extraData) ? options.extraData : Buffer.alloc(4, 0);
  return Buffer.concat([buildLnkHeader(flags, 1), ...chunks, terminalBlock]);
}

export const buildLnkBuffer = createMockLnkBuffer;

export function updateLnkArguments(inputBuffer, transformOrNextArgs) {
  const original = Buffer.isBuffer(inputBuffer) ? inputBuffer : Buffer.from(inputBuffer);
  const parsed = parseLnkBuffer(original);
  if (!parsed.isValid) throw new Error(`Invalid Windows .lnk shortcut buffer: ${parsed.reason || 'unknown error'}`);

  const previousArgs = typeof parsed.arguments === 'string' ? parsed.arguments : '';
  const rawNext = typeof transformOrNextArgs === 'function' ? transformOrNextArgs(previousArgs) : transformOrNextArgs ?? '';
  const nextArgs = typeof rawNext === 'string' ? rawNext.trim() : '';
  const hadArgsFlag = (parsed.flags & LNK.ARGUMENTS) !== 0;
  const shouldHaveArgsFlag = nextArgs.length > 0;
  if (previousArgs === nextArgs && hadArgsFlag === shouldHaveArgsFlag) {
    return { buffer: Buffer.from(original), changed: false, previousArgs, nextArgs };
  }

  const prefix = Buffer.from(original.subarray(0, parsed.argsSlotOffset));
  const nextFlags = shouldHaveArgsFlag ? (parsed.flags | LNK.ARGUMENTS) >>> 0 : (parsed.flags & ~LNK.ARGUMENTS) >>> 0;
  prefix.writeUInt32LE(nextFlags, 20);
  const encodedArgs = shouldHaveArgsFlag ? encodeCountedString(nextArgs, parsed.isUnicode) : Buffer.alloc(0);
  return {
    buffer: Buffer.concat([prefix, encodedArgs, original.subarray(parsed.afterArgsSlotOffset)]),
    changed: true, previousArgs, nextArgs
  };
}

export const addDebugFlagToLnkBuffer = (inputBuffer, flag = REMOTE_DEBUG_FLAG) =>
  updateLnkArguments(inputBuffer, (curr) => addDebugFlagToArgs(curr, flag));

export const stripDebugFlagFromLnkBuffer = (inputBuffer, flag = REMOTE_DEBUG_FLAG) =>
  updateLnkArguments(inputBuffer, (curr) => stripDebugFlagFromArgs(curr, flag));

function buildLinkInfoBuffer(targetPath) {
  const volumeId = writeU32s(Buffer.alloc(17, 0), [[0, 17], [4, 3], [12, 16]]);
  const ansiPath = Buffer.concat([Buffer.from(targetPath, 'latin1'), Buffer.from([0])]);
  const ansiSuffix = Buffer.from([0]);
  const uniPath = Buffer.concat([Buffer.from(targetPath, 'utf16le'), Buffer.from([0, 0])]);
  const uniSuffix = Buffer.from([0, 0]);

  const hdrSize = 0x24;
  const localOff = hdrSize + volumeId.length;
  const suffixOff = localOff + ansiPath.length;
  const localOffUni = suffixOff + ansiSuffix.length;
  const suffixOffUni = localOffUni + uniPath.length;
  const header = writeU32s(Buffer.alloc(hdrSize, 0), [
    [0, suffixOffUni + uniSuffix.length], [4, hdrSize], [8, 1], [12, hdrSize],
    [16, localOff], [24, suffixOff], [28, localOffUni], [32, suffixOffUni]
  ]);
  return Buffer.concat([header, volumeId, ansiPath, ansiSuffix, uniPath, uniSuffix]);
}

function buildEnvVarDataBlock(targetPath) {
  const block = writeU32s(Buffer.alloc(LNK_ENV_BLOCK_SIZE, 0), [[0, LNK_ENV_BLOCK_SIZE], [4, LNK_ENV_BLOCK_SIG]]);
  Buffer.from(targetPath, 'latin1').copy(block, 8, 0, 259);
  Buffer.from(targetPath, 'utf16le').copy(block, 268, 0, 518);
  return block;
}

export function createStartupLnkBuffer(options) {
  const targetPath = trimmed(options?.targetPath);
  if (!targetPath) throw new Error('createStartupLnkBuffer requires a non-empty targetPath');
  const showCommand = Number.isInteger(options.showCommand) ? options.showCommand : LNK_SW_SHOWMINNOACTIVE;
  const baseFlags = LNK.LINK_INFO | LNK.IS_UNICODE | LNK.FORCE_NO_LINK_TRACK | LNK.HAS_EXP_STRING;
  const { flags, chunks } = encodeLnkStringData(
    [[LNK.NAME, options.description], [LNK.WORKING_DIR, options.workingDir], [LNK.ARGUMENTS, options.arguments], [LNK.ICON_LOCATION, options.iconLocation]],
    baseFlags,
    true
  );
  return Buffer.concat([
    buildLnkHeader(flags, showCommand), buildLinkInfoBuffer(targetPath), ...chunks, buildEnvVarDataBlock(targetPath), Buffer.alloc(4, 0)
  ]);
}

/* -------------------------------------------------------------------------- */
/* macOS LaunchAgent & Gatekeeper-Safe Launcher App                           */
/* -------------------------------------------------------------------------- */

export function getDefaultStartupShortcutPath(options = {}) {
  const platform = options.platform || process.platform;
  if (trimmed(options.startupShortcutPath)) return path.resolve(options.startupShortcutPath.trim());
  if (trimmed(options.startupDir)) {
    return path.join(path.resolve(options.startupDir.trim()), platform === 'darwin' ? MACOS_LAUNCH_AGENT_NAME : STARTUP_SHORTCUT_NAME);
  }
  const homeDir = options.homeDir || os.homedir();
  if (platform === 'darwin') return path.join(homeDir, 'Library', 'LaunchAgents', MACOS_LAUNCH_AGENT_NAME);
  if (platform !== 'win32') return null;
  const appData = resolveWindowsAppData(options, homeDir, options.env || process.env);
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', STARTUP_SHORTCUT_NAME);
}

export function createMacLaunchAgentPlist(options) {
  const label = trimmed(options?.label) || MACOS_LAUNCH_AGENT_LABEL;
  const nodePath = trimmed(options?.nodePath);
  const startScriptPath = trimmed(options?.startScriptPath);
  if (!nodePath || !startScriptPath) throw new Error('createMacLaunchAgentPlist requires non-empty nodePath and startScriptPath');
  const workingDir = String(options?.workingDir || path.dirname(startScriptPath));
  const logPath = String(options?.logPath || '');
  const nodeDir = path.posix.dirname(nodePath.replaceAll('\\', '/'));
  const pathParts = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
  if (nodeDir && nodeDir !== '.' && !pathParts.includes(nodeDir)) pathParts.unshift(nodeDir);

  return buildXmlPlist([
    ['Label', label],
    ['ProgramArguments', [nodePath, startScriptPath]],
    ['WorkingDirectory', workingDir],
    ['RunAtLoad', true],
    ['EnvironmentVariables', { PATH: String(options?.envPath || pathParts.join(':')) }],
    ['StandardOutPath', logPath],
    ['StandardErrorPath', logPath]
  ]);
}

export function parseMacLaunchAgentPlist(rawText) {
  if (typeof rawText !== 'string' || !rawText.includes('<plist')) {
    return { isValid: false, label: null, programArguments: [], targetPath: null, arguments: null, workingDir: null, runAtLoad: false };
  }
  const readKey = (k) => {
    const m = new RegExp(`<key>\\s*${k}\\s*</key>\\s*<string>([^<]+)</string>`, 'i').exec(rawText);
    return m ? unescapeXml(m[1]).trim() : null;
  };
  const label = readKey('Label');
  const workingDir = readKey('WorkingDirectory');
  const runAtLoad = /<key>\s*RunAtLoad\s*<\/key>\s*<true\s*\/>/i.test(rawText);
  const progBlock = /<key>\s*ProgramArguments\s*<\/key>\s*<array>([\s\S]*?)<\/array>/i.exec(rawText);
  const programArguments = progBlock ? [...progBlock[1].matchAll(/<string>([^<]*)<\/string>/gi)].map((m) => unescapeXml(m[1])) : [];
  const targetPath = programArguments[0] || null;
  return {
    isValid: Boolean(label && targetPath && programArguments.length >= 2),
    label, programArguments, targetPath,
    arguments: programArguments.length > 1 ? programArguments.slice(1).join(' ') : null,
    workingDir, runAtLoad
  };
}

export function getDefaultMacLauncherAppPath(options = {}) {
  if (trimmed(options.macLauncherAppPath)) return path.resolve(options.macLauncherAppPath.trim());
  if ((options.platform || process.platform) !== 'darwin') return null;
  return path.join(options.homeDir || os.homedir(), 'Applications', MACOS_LAUNCHER_APP_NAME);
}

export function discoverMacAntigravityApp(options = {}) {
  if (trimmed(options.antigravityAppPath)) {
    const resolved = path.resolve(options.antigravityAppPath.trim());
    return fsSync.existsSync(resolved) ? resolved : null;
  }
  if ((options.platform || process.platform) !== 'darwin') return null;
  const candidates = ['/Applications/Antigravity.app', path.join(options.homeDir || os.homedir(), 'Applications', 'Antigravity.app')];
  for (const candidate of candidates) {
    try { if (fsSync.existsSync(candidate) && fsSync.statSync(candidate).isDirectory()) return candidate; } catch {}
  }
  return null;
}

export function createMacLauncherInfoPlist(options = {}) {
  const version = String(options.version || '0.4.0');
  return buildXmlPlist([
    ['CFBundleName', 'Antigravity Atelier'],
    ['CFBundleDisplayName', 'Antigravity Atelier'],
    ['CFBundleIdentifier', 'com.antigravity.atelier.launcher'],
    ['CFBundleVersion', version],
    ['CFBundleShortVersionString', version],
    ['CFBundleExecutable', 'launch'],
    ['CFBundlePackageType', 'APPL'],
    ['LSMinimumSystemVersion', '12.0'],
    ['LSUIElement', true],
    ['CFBundleIconFile', trimmed(options.iconFile)]
  ]);
}

export function createMacLauncherScript(options) {
  const nodePath = String(options?.nodePath || '/usr/local/bin/node');
  const startScriptPath = String(options?.startScriptPath || '');
  const debugFlag = String(options?.debugFlag || REMOTE_DEBUG_FLAG);
  const preferredApp = trimmed(options?.antigravityAppPath);

  return buildPosixNodeScript(
    nodePath,
    [
      `START_SCRIPT=${escapePosixSingleQuoted(startScriptPath)}`,
      'if [ -n "$NODE_BIN" ] && [ -f "$START_SCRIPT" ]; then',
      '  "$NODE_BIN" "$START_SCRIPT" >/dev/null 2>&1 || true',
      'fi',
      '',
      ...(preferredApp
        ? [`TARGET_APP=${escapePosixSingleQuoted(preferredApp)}`, 'if [ ! -d "$TARGET_APP" ]; then', '  TARGET_APP=""', 'fi']
        : ['TARGET_APP=""']),
      'if [ -z "$TARGET_APP" ] && [ -d "/Applications/Antigravity.app" ]; then',
      '  TARGET_APP="/Applications/Antigravity.app"',
      'elif [ -z "$TARGET_APP" ] && [ -d "$HOME/Applications/Antigravity.app" ]; then',
      '  TARGET_APP="$HOME/Applications/Antigravity.app"',
      'elif [ -z "$TARGET_APP" ]; then',
      '  TARGET_APP="Antigravity"',
      'fi',
      `exec /usr/bin/open -a "$TARGET_APP" --args ${escapePosixSingleQuoted(debugFlag)}`
    ],
    '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'
  );
}

export async function getMacLauncherAppStatus(options = {}) {
  const appPath = getDefaultMacLauncherAppPath(options);
  if (!appPath) return { supported: false, installed: false, path: null, hasDebugFlag: false, antigravityAppPath: null };
  const antigravityAppPath = discoverMacAntigravityApp(options);
  try {
    const hasDebugFlag = (await fs.readFile(path.join(appPath, 'Contents', 'MacOS', 'launch'), 'utf8')).includes(REMOTE_DEBUG_FLAG);
    const hasPlist = fsSync.existsSync(path.join(appPath, 'Contents', 'Info.plist'));
    return { supported: true, installed: Boolean(hasPlist && hasDebugFlag), path: appPath, hasDebugFlag, antigravityAppPath };
  } catch {
    return { supported: true, installed: false, path: appPath, hasDebugFlag: false, antigravityAppPath };
  }
}

export async function installMacLauncherApp(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const appPath = getDefaultMacLauncherAppPath(options);
  if (!appPath) return { supported: false, installed: false, wouldInstall: false, dryRun, path: null, antigravityAppPath: null };

  const { startScriptPath, nodePath } = resolvePluginScriptPaths(options);
  const antigravityAppPath = discoverMacAntigravityApp(options);
  let iconFile = null;
  let sourceIconPath = null;
  if (antigravityAppPath) {
    try {
      const resDir = path.join(antigravityAppPath, 'Contents', 'Resources');
      const icns = (await fs.readdir(resDir)).find((name) => name.toLowerCase().endsWith('.icns'));
      if (icns) { iconFile = icns; sourceIconPath = path.join(resDir, icns); }
    } catch {}
  }

  if (!dryRun) {
    const macOsDir = path.join(appPath, 'Contents', 'MacOS');
    const resourcesDir = path.join(appPath, 'Contents', 'Resources');
    await Promise.all([fs.mkdir(macOsDir, { recursive: true, mode: 0o755 }), fs.mkdir(resourcesDir, { recursive: true, mode: 0o755 })]);
    if (sourceIconPath && iconFile) {
      try { await fs.copyFile(sourceIconPath, path.join(resourcesDir, iconFile)); } catch { iconFile = null; }
    }
    const launchPath = path.join(macOsDir, 'launch');
    await fs.writeFile(path.join(appPath, 'Contents', 'Info.plist'), createMacLauncherInfoPlist({ version: options.version, iconFile }), { encoding: 'utf8', mode: 0o644 });
    await fs.writeFile(launchPath, createMacLauncherScript({ nodePath, startScriptPath, antigravityAppPath }), { encoding: 'utf8', mode: 0o755 });
    try { await fs.chmod(launchPath, 0o755); } catch {}
  }

  return { supported: true, installed: !dryRun, wouldInstall: dryRun, dryRun, path: appPath, antigravityAppPath, copiedIcon: Boolean(iconFile) };
}

export async function removeMacLauncherApp(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const appPath = getDefaultMacLauncherAppPath(options);
  if (!appPath) return { supported: false, removed: false, wouldRemove: false, dryRun, path: null };
  const baseName = path.basename(appPath);
  if (baseName !== MACOS_LAUNCHER_APP_NAME && !options.allowCustomLauncherPath) {
    throw new Error(`Safety guard refused to remove unexpected macOS launcher app "${baseName}" (${appPath})`);
  }
  if (!fsSync.existsSync(appPath)) return { supported: true, removed: false, wouldRemove: false, dryRun, path: appPath };
  if (!dryRun) await fs.rm(appPath, { recursive: true, force: true });
  return { supported: true, removed: !dryRun, wouldRemove: dryRun, dryRun, path: appPath };
}

/* -------------------------------------------------------------------------- */
/* Sign-In Auto-Start (Windows Startup .lnk / macOS LaunchAgent .plist)       */
/* -------------------------------------------------------------------------- */

function resolveAutoStartTarget(options) {
  const platform = options.platform || process.platform;
  const shortcutPath = getDefaultStartupShortcutPath(options);
  const isMacPlist = Boolean(shortcutPath && (platform === 'darwin' || shortcutPath.toLowerCase().endsWith('.plist')));
  return { platform, shortcutPath, isMacPlist, kind: shortcutPath ? (isMacPlist ? 'macos-launchagent' : 'windows-startup') : null };
}

export async function getStartupAutoStartStatus(options = {}) {
  const { shortcutPath, isMacPlist, kind } = resolveAutoStartTarget(options);
  if (!shortcutPath) return { supported: false, kind: null, enabled: false, path: null, targetPath: null, arguments: null };
  const base = { supported: true, kind, enabled: false, path: shortcutPath, targetPath: null, arguments: null };

  try {
    if (isMacPlist) {
      const parsed = parseMacLaunchAgentPlist(await fs.readFile(shortcutPath, 'utf8'));
      return { ...base, enabled: Boolean(parsed.isValid), label: parsed.label, targetPath: parsed.targetPath, arguments: parsed.arguments };
    }
    const parsed = parseLnkBuffer(await fs.readFile(shortcutPath));
    return {
      ...base, enabled: Boolean(parsed.isValid),
      targetPath: parsed.isValid ? parsed.localBasePath || null : null,
      arguments: parsed.isValid ? parsed.arguments || null : null
    };
  } catch (err) {
    return err && err.code === 'ENOENT' ? base : { ...base, error: formatError(err) };
  }
}

export async function installStartupAutoStart(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const { platform, shortcutPath, isMacPlist, kind } = resolveAutoStartTarget(options);
  if (!shortcutPath) return { supported: false, kind: null, installed: false, wouldInstall: false, dryRun, path: null };

  const { pluginDir, startScriptPath, nodePath } = resolvePluginScriptPaths(options);
  const base = { supported: true, kind, installed: !dryRun, wouldInstall: dryRun, dryRun, path: shortcutPath, targetPath: nodePath };

  if (isMacPlist) {
    const logPath = options.watchLogPath || getDefaultWatchLogPath({ homeDir: options.homeDir });
    const plistText = createMacLaunchAgentPlist({ label: MACOS_LAUNCH_AGENT_LABEL, nodePath, startScriptPath, workingDir: pluginDir, logPath });
    if (!dryRun) {
      await fs.mkdir(path.dirname(shortcutPath), { recursive: true, mode: 0o755 });
      await writeBufferAtomically(shortcutPath, Buffer.from(plistText, 'utf8'));
      await syncMacLaunchd(options, platform, true, dryRun, 'install', shortcutPath);
    }
    return { ...base, label: MACOS_LAUNCH_AGENT_LABEL, arguments: startScriptPath };
  }

  const args = `"${startScriptPath}"`;
  const buf = createStartupLnkBuffer({
    targetPath: nodePath, arguments: args, workingDir: pluginDir,
    description: 'Antigravity Atelier background watcher', iconLocation: nodePath, showCommand: LNK_SW_SHOWMINNOACTIVE
  });
  if (!dryRun) {
    await fs.mkdir(path.dirname(shortcutPath), { recursive: true });
    await writeBufferAtomically(shortcutPath, buf);
  }
  return { ...base, arguments: args };
}

export async function removeStartupAutoStart(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const { platform, shortcutPath, isMacPlist, kind } = resolveAutoStartTarget(options);
  if (!shortcutPath) return { supported: false, kind: null, removed: false, wouldRemove: false, dryRun, path: null };
  if (!fsSync.existsSync(shortcutPath)) return { supported: true, kind, removed: false, wouldRemove: false, dryRun, path: shortcutPath };

  if (!dryRun) {
    await syncMacLaunchd(options, platform, isMacPlist, dryRun, 'remove', shortcutPath);
    await unlinkIfExists(shortcutPath);
  }
  return { supported: true, kind, removed: !dryRun, wouldRemove: dryRun, dryRun, path: shortcutPath };
}

/* -------------------------------------------------------------------------- */
/* Windows Shortcut Discovery, Patching & Lossless Reversion                  */
/* -------------------------------------------------------------------------- */

export function isAntigravityShortcutMeta(parsed, filePath = '') {
  if (!parsed || !parsed.isValid) return false;
  const baseName = path.basename(filePath || '');
  const targetPath = parsed.localBasePath || '';
  if (/atelier/i.test(baseName) || /(?:^|[\\/])node(?:\.exe)?$/i.test(targetPath) || /antigravity-atelier/i.test(parsed.arguments || '')) {
    return false;
  }
  return [baseName, parsed.name, parsed.relativePath, parsed.workingDir, parsed.iconLocation, targetPath]
    .some((field) => /antigravity(?:\.exe)?/i.test(field || ''));
}

async function getCanonicalPathKey(targetPath, isWin) {
  const canonical = await fs.realpath(targetPath).catch(() => path.resolve(targetPath));
  return isWin ? canonical.toLowerCase() : canonical;
}

export async function discoverAntigravityShortcuts(options = {}) {
  const isWin = (options.platform || process.platform) === 'win32';
  const homeDir = options.homeDir || os.homedir();
  const isRealHome = path.resolve(homeDir) === path.resolve(os.homedir());
  const env = options.env || (isRealHome ? process.env : {});
  const searchRoots = [];
  const addRoot = (dir, maxDepth = 1, matchAllSubdirs = false) => { if (dir) searchRoots.push({ dir, maxDepth, matchAllSubdirs }); };

  if (Array.isArray(options.extraDirs)) {
    for (const dir of options.extraDirs) addRoot(dir, 2, true);
  } else if (isWin) {
    const appData = resolveWindowsAppData(options, homeDir, env);
    const publicDir = env.PUBLIC || (isRealHome && !options.env ? 'C:\\Users\\Public' : null);
    addRoot(path.join(homeDir, 'Desktop'));
    for (const key of ['OneDrive', 'OneDriveCommercial']) {
      if (trimmed(env[key])) addRoot(path.join(env[key].trim(), 'Desktop'));
    }
    addRoot(path.join(homeDir, 'OneDrive', 'Desktop'));
    if (publicDir) addRoot(path.join(publicDir, 'Desktop'));
    addRoot(path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), 2, true);
    addRoot(path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'));
  }

  const found = [];
  const seenFiles = new Set();
  const seenDirs = new Set();

  async function scanDirectory(dirPath, depth, maxDepth, matchAllSubdirs) {
    let entries;
    try { entries = await fs.readdir(dirPath, { withFileTypes: true }); } catch { return; }
    const dirKey = await getCanonicalPathKey(dirPath, isWin);
    if (seenDirs.has(dirKey)) return;
    seenDirs.add(dirKey);

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
        const fileKey = await getCanonicalPathKey(fullPath, isWin);
        if (seenFiles.has(fileKey)) continue;
        try {
          if (isAntigravityShortcutMeta(parseLnkBuffer(await fs.readFile(fullPath)), fullPath)) {
            seenFiles.add(fileKey);
            found.push(fullPath);
          }
        } catch {}
      } else if (entry.isDirectory() && depth < maxDepth && (matchAllSubdirs || /antigravity/i.test(entry.name))) {
        await scanDirectory(fullPath, depth + 1, maxDepth, matchAllSubdirs);
      }
    }
  }

  for (const root of searchRoots) await scanDirectory(root.dir, 0, root.maxDepth, root.matchAllSubdirs);
  return found;
}

async function writeBufferAtomically(targetPath, buffer) {
  const tmpPath = path.join(path.dirname(targetPath), `.atelier-lnk.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, buffer);
    await fs.rename(tmpPath, targetPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function processShortcuts(options, isPatch) {
  const dryRun = Boolean(options.dryRun);
  const flag = options.flag || REMOTE_DEBUG_FLAG;
  const targets = Array.isArray(options.shortcutPaths) ? options.shortcutPaths : await discoverAntigravityShortcuts(options);
  const key = isPatch ? 'patched' : 'reverted';
  const items = [];

  for (const lnkPath of targets) {
    try {
      const original = await fs.readFile(lnkPath);
      const result = isPatch ? addDebugFlagToLnkBuffer(original, flag) : stripDebugFlagFromLnkBuffer(original, flag);
      let backupPath = null;
      if (result.changed && !dryRun) {
        if (isPatch && options.backupDir) {
          await fs.mkdir(options.backupDir, { recursive: true });
          const hash = crypto.createHash('sha256').update(lnkPath).digest('hex').slice(0, 12);
          backupPath = path.join(options.backupDir, `${path.basename(lnkPath)}.${hash}.bak`);
          if (!fsSync.existsSync(backupPath)) await fs.writeFile(backupPath, original);
        }
        await writeBufferAtomically(lnkPath, result.buffer);
      }
      items.push({
        path: lnkPath, [key]: result.changed, dryRun, previousArgs: result.previousArgs, nextArgs: result.nextArgs,
        ...(isPatch ? { backupPath } : {})
      });
    } catch (err) {
      items.push({ path: lnkPath, [key]: false, dryRun, error: formatError(err) });
    }
  }
  return { scanned: targets.length, [`${key}Count`]: items.filter((i) => i[key]).length, items };
}

export const patchShortcutsWithDebugFlag = (options = {}) => processShortcuts(options, true);
export const revertShortcutsDebugFlag = (options = {}) => processShortcuts(options, false);

/* -------------------------------------------------------------------------- */
/* Watcher Shutdown, Live CDP Revert & Full Uninstall                         */
/* -------------------------------------------------------------------------- */

function requestWatcherLoopbackControl(controlPort, token, pathname, timeoutMs = 1500) {
  if (!Number.isInteger(controlPort) || controlPort < 1 || controlPort > 65535) return Promise.resolve(false);
  const cleanPath = String(pathname || '').replace(/^\/+/, '');
  const url = normalizeLoopbackUrl(`http://127.0.0.1:${controlPort}/${cleanPath}`, 'http');
  return new Promise((resolve) => {
    const req = http.request(
      url,
      { method: 'POST', timeout: timeoutMs, headers: { 'x-atelier-token': String(token || ''), 'content-length': '0' } },
      (res) => { res.resume(); resolve(res.statusCode === 200); }
    );
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
    req.end();
  });
}

export async function reloadWatcherDaemon(options = {}) {
  const lockPath = options.lockFilePath || getDefaultLockFilePath(options);
  let rawText;
  try {
    rawText = await fs.readFile(lockPath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: false, foundLock: false, reloaded: false, pid: null };
    throw err;
  }

  let lockData = null;
  try { lockData = JSON.parse(rawText); } catch {}
  const pid = Number.isInteger(lockData?.pid) ? lockData.pid : null;
  if (!pid || !isPidAlive(pid)) return { ok: false, foundLock: true, reloaded: false, pid: null };

  const reloaded = Number.isInteger(lockData?.controlPort) && typeof lockData?.token === 'string'
    ? await requestWatcherLoopbackControl(lockData.controlPort, lockData.token, '/reload', options.timeoutMs ?? 2000)
    : false;
  return { ok: reloaded, foundLock: true, reloaded, pid };
}

export async function stopWatcherDaemon(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const lockPath = options.lockFilePath || getDefaultLockFilePath(options);
  let rawText;
  try {
    rawText = await fs.readFile(lockPath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { lockPath, foundLock: false, stopped: false, removedLock: false };
    throw err;
  }

  let lockData = null;
  try { lockData = JSON.parse(rawText); } catch {}
  const pid = Number.isInteger(lockData?.pid) ? lockData.pid : null;
  if (dryRun) return { lockPath, foundLock: true, pid, stopped: false, removedLock: false, dryRun: true };

  let stopped = false;
  if (pid && pid !== process.pid) {
    if (Number.isInteger(lockData?.controlPort) && typeof lockData?.token === 'string') {
      stopped = await requestWatcherLoopbackControl(lockData.controlPort, lockData.token, '/shutdown', options.timeoutMs ?? 1500);
    }
    if (!stopped && lockData?.app === 'antigravity-atelier-watch' && isPidAlive(pid)) {
      try { process.kill(pid, 'SIGTERM'); stopped = true; } catch { stopped = false; }
    }
    if (stopped) {
      const deadline = Date.now() + 600;
      while (Date.now() < deadline && isPidAlive(pid)) await new Promise((r) => setTimeout(r, 40));
    }
  }
  return { lockPath, foundLock: true, pid, stopped, removedLock: await unlinkIfExists(lockPath) };
}

export async function revertLiveAntigravityWindows(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 2000;

  let discovery;
  try {
    discovery = await listPageTargets({ port: options.port, portFile: options.portFile, endpoint: options.endpoint, timeoutMs });
  } catch (err) {
    return { connected: false, revertedTargets: 0, targets: [], note: formatError(err) };
  }

  if (!discovery.endpoint || discovery.targets.length === 0) return { connected: false, revertedTargets: 0, targets: [] };
  if (dryRun) {
    return { connected: true, dryRun: true, revertedTargets: 0, targets: discovery.targets.map((t) => ({ id: t.id, title: t.title, reverted: false })) };
  }

  const targetReports = [];
  for (const target of discovery.targets) {
    let session = null;
    try {
      session = await connectToPageTarget(target, { timeoutMs });
      await session.send('Page.enable', {}, { timeoutMs }).catch(() => {});
      await session.send('Runtime.enable', {}, { timeoutMs }).catch(() => {});
      const docScriptIds = await session
        .evaluate('Array.isArray(window.__agAtelierDocScriptIds) ? window.__agAtelierDocScriptIds : []', { timeoutMs })
        .catch(() => []);
      if (Array.isArray(docScriptIds)) {
        for (const identifier of docScriptIds) {
          if (typeof identifier === 'string' && identifier) {
            await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }, { timeoutMs }).catch(() => {});
          }
        }
      }
      await session.send('Runtime.removeBinding', { name: ATELIER_BINDING_NAME }, { timeoutMs }).catch(() => {});
      await session.evaluate(DESTROY_EXPRESSION, { timeoutMs });
      targetReports.push({ id: target.id, title: target.title, reverted: true });
    } catch (err) {
      targetReports.push({ id: target.id, title: target.title, reverted: false, error: formatError(err) });
    } finally {
      if (session) await session.close();
    }
  }
  return {
    connected: true, port: discovery.endpoint.port,
    revertedTargets: targetReports.filter((t) => t.reverted).length, targets: targetReports
  };
}

export async function removePluginDirectory(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const targetDir = path.resolve(options.pluginDir || getDefaultPluginDir(options));
  const baseName = path.basename(targetDir);
  if (baseName !== 'antigravity-atelier' && !options.allowCustomPluginDir) {
    throw new Error(`Safety guard refused to remove unexpected plugin directory name "${baseName}" (${targetDir})`);
  }
  let exists = false;
  try {
    const stat = await fs.stat(targetDir);
    exists = stat.isDirectory() || stat.isFile();
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  if (!exists) return { removed: false, path: targetDir, dryRun };
  if (!dryRun) await fs.rm(targetDir, { recursive: true, force: true });
  return { removed: !dryRun, wouldRemove: dryRun, path: targetDir, dryRun };
}

export async function uninstallAtelier(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const configPath = resolveConfigPath(options);
  const watchLogPath = options.watchLogPath || getDefaultWatchLogPath({ homeDir: options.homeDir });
  const shared = { platform: options.platform, homeDir: options.homeDir, env: options.env, dryRun };

  const watcher = await stopWatcherDaemon({
    lockFilePath: options.lockFilePath, homeDir: options.homeDir, skipCurrentPid: options.skipCurrentPid, dryRun
  });
  const liveWindows = options.skipCdp
    ? { connected: false, skipped: true, revertedTargets: 0, targets: [] }
    : await revertLiveAntigravityWindows({ ...shared, port: options.port, portFile: options.portFile });
  const shortcuts = await revertShortcutsDebugFlag({ ...shared, shortcutPaths: options.shortcutPaths });
  const startupAutoStart = await removeStartupAutoStart({
    ...shared, startupDir: options.startupDir, startupShortcutPath: options.startupShortcutPath
  });
  const macLauncherApp = await removeMacLauncherApp({
    platform: options.platform, homeDir: options.homeDir,
    macLauncherAppPath: options.macLauncherAppPath, allowCustomLauncherPath: options.allowCustomLauncherPath, dryRun
  });
  const configFile = dryRun
    ? { removed: false, wouldRemove: fsSync.existsSync(configPath), path: configPath, dryRun: true }
    : await removeConfigFile(configPath);
  const watchLog = dryRun
    ? { removed: false, wouldRemove: fsSync.existsSync(watchLogPath), path: watchLogPath, dryRun: true }
    : { removed: await unlinkIfExists(watchLogPath), wouldRemove: false, path: watchLogPath, dryRun: false };
  const pluginDir = await removePluginDirectory({
    pluginDir: options.pluginDir, homeDir: options.homeDir, allowCustomPluginDir: options.allowCustomPluginDir, dryRun
  });

  return {
    ok: true, dryRun, timestamp: new Date().toISOString(),
    watcher, liveWindows, shortcuts, startupAutoStart, macLauncherApp, configFile, watchLog, pluginDir
  };
}

export const runUninstall = uninstallAtelier;
export default uninstallAtelier;

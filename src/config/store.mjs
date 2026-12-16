/** Antigravity Atelier — Atomic Node Config Store (~/.gemini/config/antigravity-atelier.json, 0o600). */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_CONFIG, mergeConfig, sanitizeConfig } from './schema.mjs';

export function getDefaultConfigPath() {
  return path.join(os.homedir(), '.gemini', 'config', 'antigravity-atelier.json');
}

function resolveConfigPath(opt) {
  if (typeof opt === 'string' && opt) return opt;
  if (opt && typeof opt === 'object' && typeof opt.configPath === 'string' && opt.configPath) {
    return opt.configPath;
  }
  return getDefaultConfigPath();
}

const chmodPrivate = (p) => fs.chmod(p, 0o600).catch(() => {});

export async function loadConfig(pathOrOptions) {
  try {
    return sanitizeConfig(JSON.parse(await fs.readFile(resolveConfigPath(pathOrOptions), 'utf8')));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(config, pathOrOptions) {
  const targetPath = resolveConfigPath(pathOrOptions);
  const clean = sanitizeConfig(config);
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });

  const tmpPath = path.join(dir, `.antigravity-atelier.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, `${JSON.stringify(clean, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    await chmodPrivate(tmpPath);
    await fs.rename(tmpPath, targetPath);
    await chmodPrivate(targetPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
  return clean;
}

export async function updateConfig(patch, pathOrOptions) {
  const targetPath = resolveConfigPath(pathOrOptions);
  return saveConfig(mergeConfig(await loadConfig(targetPath), patch), targetPath);
}

export async function removeConfigFile(pathOrOptions) {
  const targetPath = resolveConfigPath(pathOrOptions);
  try {
    await fs.unlink(targetPath);
    return { removed: true, path: targetPath };
  } catch (err) {
    if (err?.code === 'ENOENT') return { removed: false, path: targetPath };
    throw err;
  }
}

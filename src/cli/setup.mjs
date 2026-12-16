/**
 * Antigravity Atelier — Local Loopback GUI Setup & Uninstall Server
 *
 * Strictly binds 127.0.0.1 only, protects every mutating endpoint with a
 * per-session random CSRF token and loopback Host/Origin checks.
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getInstallStatus, installAtelier, runDoctorDiagnostics } from './install.mjs';
import { startAtelierWatcher, stopAtelierWatcher } from './start.mjs';
import { formatError, parseCliFlags, runCliIfMain, uninstallAtelier } from '../runtime/uninstall.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..', '..');
const SETUP_HTML_PATH = path.join(__dirname, 'setup-ui.html');

export const SETUP_HOST = '127.0.0.1';
const MAX_BODY_BYTES = 8192;

export const parseSetupArgs = (argv) =>
  parseCliFlags(argv, { port: 0, openBrowser: true, help: false }, { '--no-open': ['openBrowser', false] }, (raw) => {
    const n = Number.parseInt(raw, 10);
    return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : undefined;
  });

const isLoopbackHeader = (value) =>
  !value || /^(?:https?:\/\/)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(String(value).trim());

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) { req.destroy(); return reject(new Error('Request payload too large')); }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function sendResponse(res, statusCode, contentType, body) {
  res.writeHead(statusCode, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

const sendJson = (res, statusCode, payload) =>
  sendResponse(res, statusCode, 'application/json; charset=utf-8', JSON.stringify(payload));

export function openInDefaultBrowser(url) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/?$/i.test(url)) return;
  try {
    const [cmd, args, opts] = process.platform === 'win32'
      ? ['cmd.exe', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true, windowsHide: true }]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true }];
    spawn(cmd, args, opts).unref();
  } catch {}
}

export async function startSetupServer(options = {}) {
  const port = Number.isInteger(options.port) ? options.port : 0;
  const rootDir = path.resolve(options.rootDir || DEFAULT_ROOT_DIR);
  const setupToken = crypto.randomBytes(16).toString('hex');
  const html = (await fs.readFile(SETUP_HTML_PATH, 'utf8')).replace('__ATELIER_SETUP_TOKEN__', setupToken);

  const sharedTargets = {
    platform: options.platform, homeDir: options.homeDir, shortcutPaths: options.shortcutPaths,
    startupDir: options.startupDir, startupShortcutPath: options.startupShortcutPath, macLauncherAppPath: options.macLauncherAppPath
  };
  const envOpts = {
    ...sharedTargets, rootDir, configPath: options.configPath, pluginDir: options.pluginDir,
    lockFilePath: options.lockFilePath, watchLogPath: options.watchLogPath,
    antigravityAppPath: options.antigravityAppPath, portFile: options.portFile,
    ...(options.cdpPort !== undefined ? { port: options.cdpPort } : {}),
    skipCdp: Boolean(options.skipCdp)
  };

  let closing = false;
  const postHandlers = {
    '/api/install': (body) => installAtelier({
      ...sharedTargets, rootDir, antigravityAppPath: options.antigravityAppPath,
      patchShortcuts: body.patchShortcuts !== false, enableStartup: body.enableStartup !== false,
      injectIfLive: !options.skipCdp, startWatcher: body.startWatcher !== false, restartIfRunning: true
    }),
    '/api/watcher/start': () => startAtelierWatcher({ rootDir, homeDir: options.homeDir, mode: 'background' }),
    '/api/watcher/stop': () => stopAtelierWatcher({ homeDir: options.homeDir }),
    '/api/uninstall': () => uninstallAtelier({ ...sharedTargets, skipCdp: Boolean(options.skipCdp), dryRun: false })
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (!isLoopbackHeader(req.headers.host) || !isLoopbackHeader(req.headers.origin)) {
        return sendJson(res, 403, { ok: false, error: 'Forbidden host or origin' });
      }
      const { pathname } = new URL(req.url || '/', `http://${SETUP_HOST}`);

      if (req.method === 'GET') {
        if (pathname === '/' || pathname === '/index.html') return sendResponse(res, 200, 'text/html; charset=utf-8', html);
        if (pathname === '/api/status') return sendJson(res, 200, { ok: true, status: await getInstallStatus(envOpts) });
        if (pathname === '/api/doctor') return sendJson(res, 200, { ok: true, doctor: await runDoctorDiagnostics(envOpts) });
      }

      if (req.method === 'POST' && pathname.startsWith('/api/')) {
        if (String(req.headers['x-atelier-setup-token'] || '') !== setupToken) {
          return sendJson(res, 403, { ok: false, error: 'Invalid setup session token' });
        }
        const body = await readJsonBody(req);
        if (Object.hasOwn(postHandlers, pathname)) {
          const report = await postHandlers[pathname](body);
          return sendJson(res, 200, { ok: true, report, status: await getInstallStatus(envOpts) });
        }
        if (pathname === '/api/shutdown') {
          sendJson(res, 200, { ok: true, closing: true });
          if (!closing) {
            closing = true;
            setTimeout(() => server.close(() => { if (typeof options.onShutdown === 'function') options.onShutdown(); }), 80);
          }
          return;
        }
      }

      sendJson(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: formatError(err) });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, SETUP_HOST, () => { server.off('error', reject); resolve(); });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${SETUP_HOST}:${actualPort}/`;
  if (options.openBrowser) openInDefaultBrowser(url);
  return { server, port: actualPort, url, token: setupToken };
}

async function runCli() {
  const args = parseSetupArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write([
      'Antigravity Atelier — Local GUI Setup Wizard', 'Usage:',
      '  Atelier Setup.cmd      (Windows)', '  Atelier Setup.command  (macOS)',
      '  npm run setup', '  node src/cli/setup.mjs [--port=N] [--no-open]', ''
    ].join('\n'));
    return;
  }

  const instance = await startSetupServer({
    port: args.port,
    openBrowser: args.openBrowser,
    onShutdown: () => { process.stdout.write('[Atelier Setup] Closed.\n'); process.exit(0); }
  });
  process.stdout.write(`ATELIER_SETUP_URL=${instance.url}\nOpening Antigravity Atelier Setup in your browser. Press Ctrl+C to close.\n`);
  const stop = () => instance.server.close(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

runCliIfMain(import.meta.url, runCli, '[Atelier Setup] Error');

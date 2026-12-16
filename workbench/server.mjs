import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, mergeConfig, sanitizeConfig, isValidPatchKey } from '../src/config/schema.mjs';
import { ATELIER_VERSION, loadBundledSoundBank } from '../src/runtime/bundle-builder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.resolve(PROJECT_ROOT, 'src');
const WORKBENCH_INDEX = path.resolve(__dirname, 'index.html');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const MAX_BODY_BYTES = 32 * 1024;
const MAX_PORT_RETRIES = 20;

const BASE_HEADERS = Object.freeze({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
const INDEX_PATHS = new Set(['/', '/index.html', '/workbench', '/workbench/', '/workbench/index.html']);
const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
});

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isWithin = (target, root) => target === root || target.startsWith(root + path.sep);
const httpErr = (msg, statusCode) => Object.assign(new Error(msg), { statusCode });

function parsePort(argv = process.argv.slice(2), env = process.env) {
  let raw = env.PORT;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--port=')) raw = argv[i].slice(7);
    else if (argv[i] === '--port' && i + 1 < argv.length) raw = argv[(i += 1)];
  }
  const parsed = raw === undefined || raw === '' ? DEFAULT_PORT : Number.parseInt(String(raw), 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : DEFAULT_PORT;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', ...BASE_HEADERS });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const fail = (err) => { if (!settled) { settled = true; reject(err); } };

    req.on('data', (chunk) => {
      if (settled) return;
      if ((totalBytes += chunk.length) > MAX_BODY_BYTES) {
        fail(httpErr('Payload too large', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!isPlainObject(parsed)) return reject(httpErr('JSON body must be an object', 400));
        resolve(parsed);
      } catch {
        reject(httpErr('Malformed JSON body', 400));
      }
    });
    req.on('error', (err) => fail(Object.assign(err, { statusCode: 400 })));
  });
}

function resolveStaticFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { status: 400, error: 'Invalid URL encoding' };
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return { status: 403, error: 'Forbidden path' };
  if (INDEX_PATHS.has(decoded)) return { status: 200, filePath: WORKBENCH_INDEX, allowedRoot: __dirname };
  if (!decoded.startsWith('/src/')) return { status: 404, error: 'Not found' };

  const candidate = path.resolve(PROJECT_ROOT, decoded.slice(1));
  if (!isWithin(candidate, SRC_ROOT) || !candidate.startsWith(PROJECT_ROOT + path.sep)) {
    return { status: 403, error: 'Path traversal blocked' };
  }
  return { status: 200, filePath: candidate, allowedRoot: SRC_ROOT };
}

async function serveFile(res, method, resolved) {
  try {
    const [realRoot, realFile] = await Promise.all([fs.realpath(resolved.allowedRoot), fs.realpath(resolved.filePath)]);
    if (!isWithin(realFile, realRoot)) return sendJson(res, 403, { error: 'Path containment violation' });
    if (!(await fs.stat(realFile)).isFile()) return sendJson(res, 404, { error: 'Not found' });
    const contentType = MIME_TYPES[path.extname(realFile).toLowerCase()];
    if (!contentType) return sendJson(res, 403, { error: 'Unsupported file type' });

    const data = await fs.readFile(realFile);
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': data.length, ...BASE_HEADERS });
    res.end(method === 'HEAD' ? undefined : data);
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return sendJson(res, 404, { error: 'Not found' });
    sendJson(res, 500, { error: 'Internal server error' });
  }
}

export function createWorkbenchServer(initialConfig = DEFAULT_CONFIG) {
  const state = { installed: true, config: sanitizeConfig(initialConfig) };
  const configPayload = () => ({ ok: true, version: ATELIER_VERSION, installed: state.installed, config: state.config });
  const denyMethod = (res, withOk = true) =>
    sendJson(res, 405, withOk ? { ok: false, error: 'Method not allowed' } : { error: 'Method not allowed' });

  return http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const hostHeader = req.headers.host || `${HOST}:${DEFAULT_PORT}`;
    let reqUrl;
    try {
      reqUrl = new URL(req.url || '/', `http://${hostHeader}`);
    } catch {
      return sendJson(res, 400, { error: 'Malformed request URL' });
    }

    const { pathname } = reqUrl;
    if (pathname === '/api/config') {
      if (method === 'GET') return sendJson(res, 200, configPayload());
      if (method !== 'POST') return denyMethod(res);
      try {
        const body = await readJsonBody(req);
        const candidate = isPlainObject(body.config) ? body.config : body;
        const patch = Object.fromEntries(Object.entries(candidate).filter(([k]) => isValidPatchKey(k)));
        state.config = mergeConfig(state.config, patch);
        state.installed = true;
        return sendJson(res, 200, configPayload());
      } catch (err) {
        return sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'Invalid request' });
      }
    }
    if (pathname === '/api/sound-bank') {
      return method === 'GET'
        ? sendJson(res, 200, { ok: true, bank: loadBundledSoundBank(PROJECT_ROOT) })
        : denyMethod(res);
    }
    if (pathname === '/api/demo-uninstall') {
      if (method !== 'POST') return denyMethod(res);
      state.installed = false;
      return sendJson(res, 200, { ok: true, installed: false, uninstalled: true, config: state.config });
    }
    if (pathname === '/api/demo-restore') {
      if (method !== 'POST') return denyMethod(res);
      try {
        if ((await readJsonBody(req)).reset === true) state.config = sanitizeConfig(DEFAULT_CONFIG);
      } catch {}
      state.installed = true;
      return sendJson(res, 200, configPayload());
    }

    if (method !== 'GET' && method !== 'HEAD') return denyMethod(res, false);
    const resolved = resolveStaticFile(pathname);
    if (resolved.status !== 200) return sendJson(res, resolved.status, { error: resolved.error });
    await serveFile(res, method, resolved);
  });
}

function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => { server.off('listening', onListening); reject(err); };
    const onListening = () => { server.off('error', onError); resolve(server.address()); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

export async function startWorkbenchServer({ port = parsePort() } = {}) {
  const server = createWorkbenchServer();
  const portsToTry = port === 0
    ? [0]
    : [...Array.from({ length: MAX_PORT_RETRIES + 1 }, (_, i) => port + i).filter((p) => p <= 65535), 0];

  let address = null;
  let lastError = null;
  for (const candidatePort of portsToTry) {
    try {
      address = await listenOnPort(server, candidatePort);
      break;
    } catch (err) {
      lastError = err;
      if (err?.code !== 'EADDRINUSE') throw err;
    }
  }
  if (!address) throw lastError || new Error('Failed to bind workbench HTTP server');

  const url = `http://${HOST}:${address.port}`;
  console.log(`WORKBENCH_URL=${url}`);
  return { server, port: address.port, url };
}

const isEntrypoint = Boolean(process.argv[1]) && (
  process.platform === 'win32'
    ? path.resolve(process.argv[1]).toLowerCase() === path.resolve(__filename).toLowerCase()
    : path.resolve(process.argv[1]) === path.resolve(__filename)
);

if (isEntrypoint) {
  startWorkbenchServer().catch((err) => {
    console.error('Failed to start workbench server:', err);
    process.exitCode = 1;
  });
}

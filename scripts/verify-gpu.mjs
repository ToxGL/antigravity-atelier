/**
 * Antigravity Atelier — Headless WebGL2 GPU & Performance Smoke Suite
 *
 * Zero-dependency ESM script that boots the loopback workbench server (127.0.0.1),
 * launches an installed Chromium-family browser in headless GPU mode, connects via
 * our allowlisted CDP client (Page.*, Runtime.*, Target.* only), and benchmarks all
 * 6 WebGL2 ASCII scenes plus scene-switch stress, context loss/restore, and destroy().
 *
 * Usage:
 *   node scripts/verify-gpu.mjs [--browser=<path>] [--budget] [--json] [--help]
 */

import { spawn } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectToPageTarget, listPageTargets, parseDevToolsActivePort } from '../src/runtime/cdp-client.mjs';
import { startWorkbenchServer } from '../workbench/server.mjs';

const SCENES = Object.freeze(['underwater', 'beach', 'milkyway', 'dragon', 'kyoto', 'castle']);
const STEADY_STATE_FRAMES = 20;
const BUDGET_AVG_FRAME_MS = 8;
const BUDGET_FIRST_DRAW_PSO_MS = 2500;
const DEVTOOLS_LISTEN_RE = /DevTools listening on (ws:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)(\/\S+))/i;
const SOFTWARE_RENDERER_RE = /SwiftShader|llvmpipe|Microsoft Basic Render|Software Adapter|WARP|Softpipe/i;

function parseArgs(argv) {
  const opts = { browser: null, budget: false, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--budget') opts.budget = true;
    else if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--browser=')) opts.browser = arg.slice('--browser='.length).trim() || null;
    else if (arg === '--browser' && i + 1 < argv.length) opts.browser = String(argv[(i += 1)]).trim() || null;
  }
  return opts;
}

function isExecutableFile(filePath) {
  if (!filePath) return false;
  try {
    const st = fsSync.statSync(filePath);
    if (!st.isFile()) return false;
    if (process.platform !== 'win32') fsSync.accessSync(filePath, fsSync.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findInPath(names) {
  const rawPath = process.env.PATH || '';
  const dirs = rawPath.split(path.delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of dirs) {
      const candidate = path.join(dir, name);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

export function findChromiumBinary(explicitPath = null) {
  if (explicitPath) {
    return isExecutableFile(explicitPath) ? { path: path.resolve(explicitPath), explicit: true } : { path: null, explicit: true };
  }

  const envPath = typeof process.env.ATELIER_BROWSER === 'string' ? process.env.ATELIER_BROWSER.trim() : '';
  if (envPath && isExecutableFile(envPath)) return { path: path.resolve(envPath), explicit: false };

  const platform = process.platform;
  const homeDir = os.homedir();
  const candidates = [];

  if (platform === 'win32') {
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const suffixes = [
      path.join('Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join('Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join('BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join('Chromium', 'Application', 'chrome.exe')
    ];
    for (const suffix of suffixes) {
      for (const root of roots) candidates.push(path.join(root, suffix));
    }
    const found = candidates.find(isExecutableFile) || findInPath(['chrome.exe', 'msedge.exe', 'brave.exe', 'chromium.exe']);
    return { path: found || null, explicit: false };
  }

  if (platform === 'darwin') {
    const appNames = [
      ['Google Chrome.app', 'Google Chrome'],
      ['Microsoft Edge.app', 'Microsoft Edge'],
      ['Brave Browser.app', 'Brave Browser'],
      ['Chromium.app', 'Chromium']
    ];
    for (const [app, bin] of appNames) {
      candidates.push(path.join('/Applications', app, 'Contents', 'MacOS', bin));
      candidates.push(path.join(homeDir, 'Applications', app, 'Contents', 'MacOS', bin));
    }
    const found = candidates.find(isExecutableFile);
    return { path: found || null, explicit: false };
  }

  candidates.push(
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
    '/usr/bin/brave-browser',
    '/snap/bin/chromium'
  );
  const found = candidates.find(isExecutableFile) || findInPath(['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']);
  return { path: found || null, explicit: false };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function discoverBrowserEndpoint(child, userDataDir, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stderrBuf = '';
    const portFile = path.join(userDataDir, 'DevToolsActivePort');

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poller);
      child.stderr?.off('data', onStderr);
      child.off('exit', onExit);
      child.off('error', onError);
      fn(value);
    };

    const onStderr = (chunk) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 16384) stderrBuf = stderrBuf.slice(-16384);
      const match = DEVTOOLS_LISTEN_RE.exec(stderrBuf);
      if (match) {
        const port = Number.parseInt(match[2], 10);
        const wsPath = match[3];
        finish(resolve, {
          host: '127.0.0.1',
          port,
          wsPath,
          browserWsUrl: `ws://127.0.0.1:${port}${wsPath}`,
          source: 'stderr'
        });
      }
    };

    const onExit = (code, signal) => {
      finish(reject, new Error(`Chromium exited prematurely (code=${code}, signal=${signal}): ${stderrBuf.trim().slice(-400)}`));
    };
    const onError = (err) => finish(reject, err);

    const poller = setInterval(async () => {
      if (settled) return;
      try {
        const parsed = parseDevToolsActivePort(await fs.readFile(portFile, 'utf8'));
        if (parsed) {
          const cleanPath = parsed.wsPath.replace(/^\/+/, '');
          finish(resolve, {
            host: '127.0.0.1',
            port: parsed.port,
            wsPath: parsed.wsPath,
            browserWsUrl: `ws://127.0.0.1:${parsed.port}/${cleanPath}`,
            source: portFile
          });
        }
      } catch {}
    }, 100);

    const timer = setTimeout(() => {
      finish(reject, new Error(`Timed out waiting for headless Chromium DevTools port (${timeoutMs}ms)`));
    }, timeoutMs);

    child.stderr?.on('data', onStderr);
    child.once('exit', onExit);
    child.once('error', onError);
  });
}

async function waitForWorkbenchTarget(endpoint, wbPort, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  const expectedOrigin = `http://127.0.0.1:${wbPort}`;
  while (Date.now() < deadline) {
    try {
      const { targets } = await listPageTargets({ endpoint, timeoutMs: 2000 });
      const match = targets.find((t) => typeof t.url === 'string' && t.url.startsWith(expectedOrigin));
      if (match) return match;
    } catch {}
    await delay(120);
  }
  throw new Error(`Timed out waiting for workbench page target at ${expectedOrigin}`);
}

async function waitForPageReady(session, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const ready = await session.evaluate(
        'document.readyState === "complete" && typeof window.__agWorkbench === "object" && window.__agWorkbench !== null',
        { awaitPromise: false, timeoutMs: 2500 }
      );
      if (ready) return;
    } catch {}
    await delay(100);
  }
  throw new Error(`Timed out waiting for workbench page to finish loading (${timeoutMs}ms)`);
}

async function terminateChildProcess(child, timeoutMs = 3000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', () => resolve()));
  try { child.kill('SIGTERM'); } catch {}
  await Promise.race([exited, delay(timeoutMs)]);
  if (child.exitCode === null && child.signalCode === null) {
    try { child.kill('SIGKILL'); } catch {}
    await Promise.race([exited, delay(1500)]);
  }
}

async function removeDirWithRetries(dirPath, attempts = 8) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      await fs.rm(dirPath, { recursive: true, force: true });
      return;
    } catch {
      await delay(120 * (i + 1));
    }
  }
}

const BENCHMARK_EXPRESSION = `(async () => {
  const SCENES = ${JSON.stringify(SCENES)};
  const FRAMES = ${STEADY_STATE_FRAMES};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextRaf = () => new Promise((r) => requestAnimationFrame(() => r()));
  const waitRafs = async (n) => { for (let i = 0; i < n; i += 1) await nextRaf(); };
  const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

  if (document.readyState !== 'complete') {
    await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
  }
  await waitRafs(2);

  const pageErrors = [];
  const onError = (ev) => pageErrors.push(String(ev?.error?.stack || ev?.message || 'window error'));
  const onRejection = (ev) => pageErrors.push(String(ev?.reason?.stack || ev?.reason || 'unhandledrejection'));
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:1440px;height:900px;z-index:99999;pointer-events:none;overflow:hidden;';
  document.body.appendChild(host);

  let benchGl = null;
  let benchCanvas = null;
  let origReadPixels = null;
  let origDrawArrays = null;
  let origBindFramebuffer = null;
  let origUseProgram = null;
  let origViewport = null;
  let origUniform1f = null;
  let origGetError = null;
  let origGetProgramParameter = null;

  const shaderMeta = new Map();
  const programMeta = new Map();
  const linkedOrder = [];
  let curFbo = null;
  let curProg = null;
  let curVp = [0, 0, 1440, 900];
  let targetSceneProg = null;
  let activeFirstDraw = null;
  const completedFirstDraws = new Map();
  const readbackPx = new Uint8Array(4);

  function drainGlErrors(gl) {
    let firstErr = 0;
    for (let i = 0; i < 16; i += 1) {
      const e = origGetError.call(gl);
      if (e === 0) break;
      if (firstErr === 0) firstErr = e;
    }
    return firstErr;
  }

  HTMLCanvasElement.prototype.getContext = function wrappedGetContext(type, attrs) {
    const ctx = origGetContext.call(this, type, attrs);
    if (type === 'webgl2' && ctx && host.contains(this) && !benchGl) {
      benchGl = ctx;
      benchCanvas = this;

      const oShaderSource = ctx.shaderSource.bind(ctx);
      const oAttachShader = ctx.attachShader.bind(ctx);
      const oLinkProgram = ctx.linkProgram.bind(ctx);
      const oGetUniformLocation = ctx.getUniformLocation.bind(ctx);
      origBindFramebuffer = ctx.bindFramebuffer;
      origUseProgram = ctx.useProgram;
      origViewport = ctx.viewport;
      origDrawArrays = ctx.drawArrays;
      origReadPixels = ctx.readPixels;
      origUniform1f = ctx.uniform1f;
      origGetError = ctx.getError;
      origGetProgramParameter = ctx.getProgramParameter;

      ctx.shaderSource = (shader, src) => {
        const shaderType = ctx.getShaderParameter(shader, ctx.SHADER_TYPE);
        shaderMeta.set(shader, { type: shaderType, src: String(src || '') });
        return oShaderSource(shader, src);
      };
      ctx.attachShader = (prog, shader) => {
        let info = programMeta.get(prog);
        if (!info) {
          info = { vertSrc: '', fragSrc: '', linkStartMs: 0, uTimeLoc: null };
          programMeta.set(prog, info);
        }
        const sm = shaderMeta.get(shader);
        if (sm) {
          if (sm.type === ctx.FRAGMENT_SHADER) info.fragSrc = sm.src;
          else if (sm.type === ctx.VERTEX_SHADER) info.vertSrc = sm.src;
        }
        return oAttachShader(prog, shader);
      };
      ctx.linkProgram = (prog) => {
        let info = programMeta.get(prog);
        if (!info) {
          info = { vertSrc: '', fragSrc: '', linkStartMs: 0, uTimeLoc: null };
          programMeta.set(prog, info);
        }
        info.linkStartMs = performance.now();
        linkedOrder.push(prog);
        return oLinkProgram(prog);
      };
      ctx.getUniformLocation = (prog, name) => {
        const loc = oGetUniformLocation(prog, name);
        if (name === 'uTime') {
          const info = programMeta.get(prog);
          if (info) info.uTimeLoc = loc;
        }
        return loc;
      };
      ctx.bindFramebuffer = (target, fb) => {
        if (target === ctx.FRAMEBUFFER) curFbo = fb;
        return origBindFramebuffer.call(ctx, target, fb);
      };
      ctx.useProgram = (prog) => {
        curProg = prog;
        return origUseProgram.call(ctx, prog);
      };
      ctx.viewport = (x, y, w, h) => {
        curVp = [x, y, w, h];
        return origViewport.call(ctx, x, y, w, h);
      };
      ctx.drawArrays = (mode, first, count) => {
        if (targetSceneProg && curProg === targetSceneProg && curFbo !== null && !completedFirstDraws.has(curProg) && !activeFirstDraw) {
          activeFirstDraw = {
            prog: curProg,
            tStart: performance.now(),
            scenePass: { prog: curProg, fbo: curFbo, vp: [...curVp] },
            postPass: null
          };
          return origDrawArrays.call(ctx, mode, first, count);
        }
        if (activeFirstDraw && curFbo === null) {
          activeFirstDraw.postPass = { prog: curProg, fbo: null, vp: [...curVp] };
          const res = origDrawArrays.call(ctx, mode, first, count);
          origReadPixels.call(ctx, 0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, readbackPx);
          const firstDrawPsoMs = performance.now() - activeFirstDraw.tStart;
          completedFirstDraws.set(activeFirstDraw.prog, {
            firstDrawPsoMs,
            scenePass: activeFirstDraw.scenePass,
            postPass: activeFirstDraw.postPass
          });
          activeFirstDraw = null;
          targetSceneProg = null;
          return res;
        }
        return origDrawArrays.call(ctx, mode, first, count);
      };
    }
    return ctx;
  };

  let ctrl = null;
  try {
    const { createAsciiBackground } = await import('/src/effects/ascii-canvas.mjs');
    ctrl = createAsciiBackground({ container: host, scene: 'off', opacity: 1, reducedMotion: false });
    await waitRafs(2);

    if (!benchGl) {
      return {
        ok: false,
        error: 'Failed to create WebGL2 context in headless Chromium',
        pageErrors
      };
    }

    const dbgExt = benchGl.getExtension('WEBGL_debug_renderer_info');
    const unmaskedRenderer = dbgExt ? String(benchGl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) || '') : '';
    const unmaskedVendor = dbgExt ? String(benchGl.getParameter(dbgExt.UNMASKED_VENDOR_WEBGL) || '') : '';
    const glRenderer = String(benchGl.getParameter(benchGl.RENDERER) || '');
    const glVersion = String(benchGl.getParameter(benchGl.VERSION) || '');
    const parallelExt = benchGl.getExtension('KHR_parallel_shader_compile');

    const sceneResults = [];
    for (const scene of SCENES) {
      const prevLen = linkedOrder.length;
      drainGlErrors(benchGl);
      ctrl.setScene(scene);

      // Locate the newly linked scene program and arm first-draw PSO sync watcher immediately
      const prog = linkedOrder.length > prevLen ? linkedOrder[linkedOrder.length - 1] : null;
      const meta = prog ? programMeta.get(prog) : null;
      const glslChars = meta?.fragSrc ? meta.fragSrc.length : 0;
      targetSceneProg = prog;
      activeFirstDraw = null;

      if (!prog || !meta) {
        sceneResults.push({
          scene, ok: false, error: 'Scene program did not initiate link',
          glslChars, asyncLinkMs: null, firstDrawPsoMs: null, avgFrameMs: null,
          glError: drainGlErrors(benchGl), debugInfo: ctrl.getDebugInfo()
        });
        continue;
      }

      // Poll async compile+link completion
      const compileDeadline = performance.now() + 30000;
      let asyncLinkMs = null;
      while (performance.now() < compileDeadline) {
        const done = !parallelExt || Boolean(origGetProgramParameter.call(benchGl, prog, parallelExt.COMPLETION_STATUS_KHR));
        if (done) {
          asyncLinkMs = performance.now() - meta.linkStartMs;
          break;
        }
        await sleep(2);
      }

      if (asyncLinkMs === null) {
        sceneResults.push({
          scene, ok: false, error: 'Timed out waiting for async shader link',
          glslChars, asyncLinkMs: null, firstDrawPsoMs: null, avgFrameMs: null,
          glError: drainGlErrors(benchGl), debugInfo: ctrl.getDebugInfo()
        });
        continue;
      }

      const linkOk = Boolean(origGetProgramParameter.call(benchGl, prog, benchGl.LINK_STATUS));
      if (!linkOk) {
        const infoLog = String(benchGl.getProgramInfoLog(prog) || 'Link failed');
        sceneResults.push({
          scene, ok: false, error: infoLog.slice(0, 300),
          glslChars, asyncLinkMs: round2(asyncLinkMs), firstDrawPsoMs: null, avgFrameMs: null,
          glError: drainGlErrors(benchGl), debugInfo: ctrl.getDebugInfo()
        });
        continue;
      }

      // Wait for createAsciiBackground() to execute the first scene+post draw (with GPU readback sync)
      const drawDeadline = performance.now() + 20000;
      while (!completedFirstDraws.has(prog) && performance.now() < drawDeadline) {
        await nextRaf();
      }

      const firstDraw = completedFirstDraws.get(prog);
      if (!firstDraw || !firstDraw.scenePass || !firstDraw.postPass) {
        sceneResults.push({
          scene, ok: false, error: 'Timed out waiting for first GPU scene draw',
          glslChars, asyncLinkMs: round2(asyncLinkMs), firstDrawPsoMs: null, avgFrameMs: null,
          glError: drainGlErrors(benchGl), debugInfo: ctrl.getDebugInfo()
        });
        continue;
      }

      // Steady-state GPU frame benchmark over FRAMES full scene+post passes with real GPU sync
      ctrl.setPaused(true);
      await waitRafs(2);
      const savedFbo = curFbo;
      const savedProg = curProg;
      const savedVp = [...curVp];
      const sp = firstDraw.scenePass;
      const pp = firstDraw.postPass;
      const uTimeLoc = meta.uTimeLoc;

      const drawOnce = (tVal) => {
        origBindFramebuffer.call(benchGl, benchGl.FRAMEBUFFER, sp.fbo);
        origViewport.call(benchGl, sp.vp[0], sp.vp[1], sp.vp[2], sp.vp[3]);
        origUseProgram.call(benchGl, sp.prog);
        if (uTimeLoc) origUniform1f.call(benchGl, uTimeLoc, tVal);
        origDrawArrays.call(benchGl, benchGl.TRIANGLES, 0, 3);

        origBindFramebuffer.call(benchGl, benchGl.FRAMEBUFFER, null);
        origViewport.call(benchGl, pp.vp[0], pp.vp[1], pp.vp[2], pp.vp[3]);
        origUseProgram.call(benchGl, pp.prog);
        origDrawArrays.call(benchGl, benchGl.TRIANGLES, 0, 3);
      };

      // Warm up 2 frames and sync pipeline before timing
      drawOnce(10.0);
      drawOnce(10.04);
      origReadPixels.call(benchGl, 0, 0, 1, 1, benchGl.RGBA, benchGl.UNSIGNED_BYTE, readbackPx);
      const warmupErr = drainGlErrors(benchGl);

      const tStart = performance.now();
      for (let i = 0; i < FRAMES; i += 1) {
        drawOnce(10.08 + i * 0.04);
      }
      origReadPixels.call(benchGl, 0, 0, 1, 1, benchGl.RGBA, benchGl.UNSIGNED_BYTE, readbackPx);
      const avgFrameMs = (performance.now() - tStart) / FRAMES;
      const steadyErr = drainGlErrors(benchGl);
      const glError = warmupErr || steadyErr;

      // Restore exact GL bindings expected by createAsciiBackground's internal glState cache
      origBindFramebuffer.call(benchGl, benchGl.FRAMEBUFFER, savedFbo);
      origUseProgram.call(benchGl, savedProg);
      origViewport.call(benchGl, savedVp[0], savedVp[1], savedVp[2], savedVp[3]);

      ctrl.setPaused(false);
      await waitRafs(4);

      sceneResults.push({
        scene,
        ok: glError === 0,
        glslChars,
        asyncLinkMs: round2(asyncLinkMs),
        firstDrawPsoMs: round2(firstDraw.firstDrawPsoMs),
        avgFrameMs: round2(avgFrameMs),
        glError,
        fboSize: String(sp.vp[2]) + 'x' + String(sp.vp[3]),
        debugInfo: ctrl.getDebugInfo()
      });
    }

    // Clear first-draw watcher for lifecycle stress tests
    targetSceneProg = null;
    activeFirstDraw = null;

    // Lifecycle 1: Rapid scene-switch stress (all 6 scenes + off)
    const stressSequence = [...SCENES, 'off', 'milkyway', 'dragon', 'castle', 'off', 'castle'];
    for (const s of stressSequence) {
      ctrl.setScene(s);
      await sleep(25);
    }
    await sleep(220);
    await waitRafs(4);
    const stressInfo = ctrl.getDebugInfo();
    const stressGlError = drainGlErrors(benchGl);
    const stressResult = {
      ok: stressInfo.scene === 'castle' && stressInfo.renderer === 'webgl2' && stressGlError === 0,
      cycles: stressSequence.length,
      finalScene: stressInfo.scene,
      renderer: stressInfo.renderer,
      glError: stressGlError
    };

    // Lifecycle 2: Synthetic webglcontextlost / webglcontextrestored via WEBGL_lose_context
    let contextLossResult = { ok: true, supported: false, defaultPrevented: false, lostRenderer: null, restoredRenderer: null, glError: 0 };
    const loseExt = benchGl.getExtension('WEBGL_lose_context');
    if (loseExt && benchCanvas) {
      contextLossResult.supported = true;
      let defaultPrevented = false;
      const lostPromise = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 4000);
        benchCanvas.addEventListener('webglcontextlost', (ev) => {
          clearTimeout(timer);
          defaultPrevented = Boolean(ev.defaultPrevented);
          resolve(true);
        }, { once: true });
      });
      const restoredPromise = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 6000);
        benchCanvas.addEventListener('webglcontextrestored', () => {
          clearTimeout(timer);
          resolve(true);
        }, { once: true });
      });

      loseExt.loseContext();
      const gotLost = await lostPromise;
      await sleep(30);
      const lostRenderer = ctrl.getDebugInfo().renderer;

      loseExt.restoreContext();
      const gotRestored = await restoredPromise;
      const restoreHandlerGlError = drainGlErrors(benchGl);
      const restoreDeadline = performance.now() + 8000;
      while (ctrl.getDebugInfo().renderer !== 'webgl2' && performance.now() < restoreDeadline) {
        await nextRaf();
      }
      await waitRafs(6);
      origReadPixels.call(benchGl, 0, 0, 1, 1, benchGl.RGBA, benchGl.UNSIGNED_BYTE, readbackPx);
      const restoredRenderer = ctrl.getDebugInfo().renderer;
      const postRestoreGlError = drainGlErrors(benchGl);
      const restoreGlError = restoreHandlerGlError || postRestoreGlError;
      contextLossResult = {
        ok: gotLost && defaultPrevented && lostRenderer === 'none' && gotRestored && restoredRenderer === 'webgl2' && restoreGlError === 0,
        supported: true,
        gotLost,
        defaultPrevented,
        lostRenderer,
        gotRestored,
        restoredRenderer,
        restoreHandlerGlError,
        postRestoreGlError,
        glError: restoreGlError
      };
    }

    // Lifecycle 3: destroy() cleanup verification
    const canvasesBeforeDestroy = host.querySelectorAll('canvas').length;
    const finalDebugBeforeDestroy = ctrl.getDebugInfo();
    ctrl.destroy();
    const canvasesAfterDestroy = host.querySelectorAll('canvas').length;
    const rendererAfterDestroy = ctrl.getDebugInfo().renderer;
    // Post-destroy calls must be inert and throw zero errors
    ctrl.setScene('milkyway');
    ctrl.refresh();
    ctrl.destroy();
    const destroyResult = {
      ok: canvasesBeforeDestroy === 1 && canvasesAfterDestroy === 0 && rendererAfterDestroy === 'none',
      canvasesBeforeDestroy,
      canvasesAfterDestroy,
      rendererAfterDestroy
    };

    return {
      ok: true,
      environment: {
        rendererString: unmaskedRenderer || glRenderer || 'unknown',
        unmaskedVendor,
        glRenderer,
        glVersion,
        parallelCompile: Boolean(parallelExt),
        steadyStateFrames: FRAMES
      },
      scenes: sceneResults,
      governor: finalDebugBeforeDestroy,
      lifecycle: {
        stress: stressResult,
        contextLoss: contextLossResult,
        destroy: destroyResult
      },
      pageErrors
    };
  } finally {
    try { ctrl?.destroy?.(); } catch {}
    HTMLCanvasElement.prototype.getContext = origGetContext;
    host.remove();
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  }
})()`;

function formatAsciiTable(rows) {
  const headers = ['Scene', 'GLSL chars', 'asyncLinkMs', 'firstDrawPsoMs', 'avgFrameMs', 'glError', 'Status'];
  const body = rows.map((r) => [
    r.scene,
    String(r.glslChars ?? 'n/a'),
    r.asyncLinkMs !== null ? `${r.asyncLinkMs.toFixed(1)} ms` : 'n/a',
    r.firstDrawPsoMs !== null ? `${r.firstDrawPsoMs.toFixed(1)} ms` : 'n/a',
    r.avgFrameMs !== null ? `${r.avgFrameMs.toFixed(2)} ms` : 'n/a',
    String(r.glError ?? 'n/a'),
    r.ok ? (r.budgetWarn ? 'OVER' : 'OK') : 'FAIL'
  ]);
  const widths = headers.map((h, i) => Math.max(h.length, ...body.map((row) => row[i].length)));
  const sep = `+${widths.map((w) => '-'.repeat(w + 2)).join('+')}+`;
  const fmtRow = (cols) => `| ${cols.map((c, i) => (i === 0 || i === 6 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join(' | ')} |`;
  return [sep, fmtRow(headers), sep, ...body.map(fmtRow), sep].join('\n');
}

function formatGovernorLine(gov, fallbackFboSize = null) {
  if (!gov || typeof gov !== 'object') return 'n/a';
  const parts = [
    `renderer=${gov.renderer || 'unknown'}`,
    `grid=${gov.cols ?? 0}x${gov.rows ?? 0}`,
    `targetFps=${gov.targetFps ?? 0}`,
    `parallelCompile=${Boolean(gov.parallelCompile)}`
  ];
  if (Number.isFinite(gov.fboW) && Number.isFinite(gov.fboH)) parts.push(`fbo=${gov.fboW}x${gov.fboH}`);
  else if (fallbackFboSize) parts.push(`fbo=${fallbackFboSize}`);
  if (Number.isFinite(gov.fboScale)) parts.push(`fboScale=${gov.fboScale.toFixed(2)}`);
  if (Number.isFinite(gov.avgFrameMs)) parts.push(`governorAvgMs=${gov.avgFrameMs.toFixed(2)}`);
  if (gov.qualityTier !== undefined && gov.qualityTier !== null && gov.qualityTier !== '') parts.push(`qualityTier=${gov.qualityTier}`);
  if (typeof gov.softwareRenderer === 'boolean') parts.push(`softwareRenderer=${gov.softwareRenderer}`);
  if (typeof gov.scrollThrottled === 'boolean') parts.push(`scrollThrottled=${gov.scrollThrottled}`);
  return parts.join(' · ');
}

function evaluateReport(result, cdpExceptions, budgetMode) {
  const rendererString = result?.environment?.rendererString || 'unknown';
  const isSoftwareRenderer = SOFTWARE_RENDERER_RE.test(rendererString) || result?.governor?.softwareRenderer === true;
  const uncaughtErrors = [...(Array.isArray(result?.pageErrors) ? result.pageErrors : []), ...cdpExceptions];

  const functionalFailures = [];
  const budgetViolations = [];

  if (!result?.ok) functionalFailures.push(result?.error || 'Benchmark evaluation failed');
  if (uncaughtErrors.length > 0) functionalFailures.push(`${uncaughtErrors.length} uncaught page error(s)`);

  const scenes = (Array.isArray(result?.scenes) ? result.scenes : []).map((row) => {
    const overAvg = Number.isFinite(row.avgFrameMs) && row.avgFrameMs > BUDGET_AVG_FRAME_MS;
    const overPso = Number.isFinite(row.firstDrawPsoMs) && row.firstDrawPsoMs > BUDGET_FIRST_DRAW_PSO_MS;
    if (!row.ok) functionalFailures.push(`scene "${row.scene}": ${row.error || `glError=${row.glError}`}`);
    else if (row.glError !== 0) functionalFailures.push(`scene "${row.scene}": glError=${row.glError}`);
    if (!isSoftwareRenderer) {
      if (overAvg) budgetViolations.push(`scene "${row.scene}": avgFrameMs ${row.avgFrameMs.toFixed(2)} ms > ${BUDGET_AVG_FRAME_MS} ms`);
      if (overPso) budgetViolations.push(`scene "${row.scene}": firstDrawPsoMs ${row.firstDrawPsoMs.toFixed(1)} ms > ${BUDGET_FIRST_DRAW_PSO_MS} ms`);
    }
    return { ...row, budgetWarn: !isSoftwareRenderer && (overAvg || overPso) };
  });

  if (scenes.length !== SCENES.length) functionalFailures.push(`expected ${SCENES.length} scenes, measured ${scenes.length}`);

  const lc = result?.lifecycle || {};
  if (!lc.stress?.ok) functionalFailures.push(`rapid scene-switch stress failed (finalScene=${lc.stress?.finalScene}, renderer=${lc.stress?.renderer}, glError=${lc.stress?.glError})`);
  if (lc.contextLoss?.supported && !lc.contextLoss?.ok) {
    functionalFailures.push(`webglcontextlost/restored failed (lost=${lc.contextLoss?.gotLost}, restored=${lc.contextLoss?.gotRestored}, renderer=${lc.contextLoss?.restoredRenderer}, glError=${lc.contextLoss?.glError})`);
  }
  if (!lc.destroy?.ok) {
    functionalFailures.push(`destroy() cleanup failed (canvasesAfter=${lc.destroy?.canvasesAfterDestroy}, rendererAfter=${lc.destroy?.rendererAfterDestroy})`);
  }

  const passed = functionalFailures.length === 0 && (!budgetMode || budgetViolations.length === 0);
  return {
    passed,
    budgetMode,
    isSoftwareRenderer,
    rendererString,
    scenes,
    uncaughtErrors,
    functionalFailures,
    budgetViolations
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write([
      'Antigravity Atelier — Headless WebGL2 GPU & Performance Smoke Suite',
      'Usage:',
      '  node scripts/verify-gpu.mjs [--browser=<path>] [--budget] [--json] [--help]',
      '',
      'Options:',
      '  --browser=<path>  Explicit Chromium/Chrome/Edge/Brave binary path',
      `  --budget          Fail (exit 1) if hardware GPU exceeds avgFrameMs > ${BUDGET_AVG_FRAME_MS} ms or firstDrawPsoMs > ${BUDGET_FIRST_DRAW_PSO_MS} ms`,
      '  --json            Emit machine-readable JSON report',
      ''
    ].join('\n'));
    return;
  }

  const browser = findChromiumBinary(opts.browser);
  if (!browser.path) {
    if (browser.explicit) {
      process.stderr.write(`[verify:gpu] Browser binary not found or not executable: ${opts.browser}\n`);
      process.exitCode = 1;
      return;
    }
    const msg = 'No Chromium-family browser found (searched Chrome, Edge, Chromium, Brave). Pass --browser=<path> to specify one. Skipping headless GPU verification.';
    if (opts.json) process.stdout.write(`${JSON.stringify({ skipped: true, reason: msg }, null, 2)}\n`);
    else process.stdout.write(`[verify:gpu] ${msg}\n`);
    return;
  }

  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ag-atelier-verify-gpu-'));
  let wb = null;
  let child = null;
  let session = null;

  try {
    const origLog = console.log;
    if (opts.json) console.log = () => {};
    try {
      wb = await startWorkbenchServer({ port: 0 });
    } finally {
      console.log = origLog;
    }

    const launchUrl = `${wb.url}/?scene=off&reducedMotion=0`;
    const chromeArgs = [
      '--headless=new',
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      '--use-gl=angle',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--mute-audio',
      launchUrl
    ];

    child = spawn(browser.path, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    const endpoint = await discoverBrowserEndpoint(child, userDataDir, 15000);
    const target = await waitForWorkbenchTarget(endpoint, wb.port, 12000);

    session = await connectToPageTarget(target, { timeoutMs: 6000 });
    const cdpExceptions = [];
    session.on('Runtime.exceptionThrown', (params) => {
      const details = params?.exceptionDetails;
      cdpExceptions.push(String(details?.exception?.description || details?.text || 'Runtime.exceptionThrown'));
    });
    await session.send('Runtime.enable', {}, { timeoutMs: 4000 });
    await session.send('Page.enable', {}, { timeoutMs: 4000 });
    await waitForPageReady(session, 15000);

    const rawResult = await session.evaluate(BENCHMARK_EXPRESSION, { awaitPromise: true, timeoutMs: 120000 });
    const summary = evaluateReport(rawResult, cdpExceptions, opts.budget);

    if (opts.json) {
      process.stdout.write(`${JSON.stringify({
        browser: browser.path,
        workbenchUrl: wb.url,
        ...summary,
        environment: rawResult?.environment || null,
        governor: rawResult?.governor || null,
        lifecycle: rawResult?.lifecycle || null
      }, null, 2)}\n`);
    } else {
      const lc = rawResult?.lifecycle || {};
      const fallbackFbo = summary.scenes.find((s) => s.fboSize)?.fboSize || null;
      const ctxDetail = lc.contextLoss?.supported
        ? `prevented=${lc.contextLoss.defaultPrevented}, lost->${lc.contextLoss.lostRenderer}, restored->${lc.contextLoss.restoredRenderer}, restoreGlErr=${lc.contextLoss.restoreHandlerGlError ?? lc.contextLoss.glError}, postRenderGlErr=${lc.contextLoss.postRestoreGlError ?? 0}`
        : 'WEBGL_lose_context unavailable';
      const lines = [
        '',
        'Antigravity Atelier — Headless WebGL2 GPU Verification',
        `  Browser:  ${browser.path}`,
        `  Renderer: ${summary.rendererString}${summary.isSoftwareRenderer ? ' [SOFTWARE RENDERER]' : ' [HARDWARE GPU]'}`,
        `  Governor: ${formatGovernorLine(rawResult?.governor, fallbackFbo)}`,
        '',
        formatAsciiTable(summary.scenes),
        '',
        'Lifecycle checks:',
        `  [${lc.stress?.ok ? 'PASS' : 'FAIL'}] Rapid scene-switch stress (${lc.stress?.cycles ?? 0} switches -> scene=${lc.stress?.finalScene ?? 'n/a'}, glError=${lc.stress?.glError ?? 'n/a'})`,
        `  [${!lc.contextLoss?.supported ? 'SKIP' : lc.contextLoss?.ok ? 'PASS' : 'FAIL'}] WebGL context lost/restored (${ctxDetail})`,
        `  [${lc.destroy?.ok ? 'PASS' : 'FAIL'}] destroy() cleanup (canvases ${lc.destroy?.canvasesBeforeDestroy ?? '?'} -> ${lc.destroy?.canvasesAfterDestroy ?? '?'}, renderer=${lc.destroy?.rendererAfterDestroy ?? 'n/a'})`,
        `  [${summary.uncaughtErrors.length === 0 ? 'PASS' : 'FAIL'}] Uncaught page errors (${summary.uncaughtErrors.length})`
      ];

      if (summary.uncaughtErrors.length > 0) {
        for (const err of summary.uncaughtErrors) lines.push(`         - ${err}`);
      }
      if (summary.isSoftwareRenderer) {
        lines.push('', `  Note: Software renderer detected (${summary.rendererString}); hardware timing budgets (avgFrameMs <= ${BUDGET_AVG_FRAME_MS} ms, firstDrawPsoMs <= ${BUDGET_FIRST_DRAW_PSO_MS} ms) not enforced.`);
      } else if (summary.budgetViolations.length > 0) {
        lines.push('', `  ${opts.budget ? 'Budget violations (failing due to --budget):' : 'Timing budget notices (pass --budget to fail CI):'}`);
        for (const v of summary.budgetViolations) lines.push(`    - ${v}`);
      } else {
        lines.push('', `  Budget: PASS (all ${SCENES.length} scenes <= ${BUDGET_AVG_FRAME_MS} ms/frame and <= ${BUDGET_FIRST_DRAW_PSO_MS} ms PSO).`);
      }

      if (summary.functionalFailures.length > 0) {
        lines.push('', '  Functional failures:');
        for (const f of summary.functionalFailures) lines.push(`    - ${f}`);
      }
      lines.push('');
      process.stdout.write(`${lines.join('\n')}\n`);
    }

    if (!summary.passed) process.exitCode = 1;
  } finally {
    if (session) {
      await session.send('Page.close', {}, { timeoutMs: 1500 }).catch(() => {});
      await session.close().catch(() => {});
    }
    await terminateChildProcess(child);
    if (wb?.server) {
      await new Promise((resolve) => wb.server.close(() => resolve()));
    }
    await removeDirWithRetries(userDataDir);
  }
}

const isEntrypoint = Boolean(process.argv[1]) && (
  process.platform === 'win32'
    ? path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase()
    : path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[verify:gpu] Fatal error: ${err?.stack || err?.message || String(err)}\n`);
    process.exitCode = 1;
  });
}

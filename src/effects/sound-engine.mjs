/**
 * Antigravity Atelier — Offline Astral & Crystalline Web Audio Sound Bank Engine
 * Pure browser ESM, zero external dependencies, zero network calls or remote assets.
 */

export const SOUND_IDS = Object.freeze([
  'astral-tap', 'astral-open', 'astral-close', 'astral-toggle-on', 'astral-toggle-off',
  'astral-portal', 'message-send', 'task-complete', 'effort-1-frost', 'effort-2-liquid',
  'effort-3-vapor', 'effort-4-cosmos-hit', 'cosmos-crystal-stream'
]);

// [rank, clipId, gain]
const EFFORT_CUES = Object.freeze({
  low: [0, 'effort-1-frost', 0.56],
  medium: [1, 'effort-2-liquid', 0.72],
  high: [2, 'effort-3-vapor', 0.88],
  xhigh: [3, 'effort-4-cosmos-hit', 1.0]
});

// [rate, gain, lowpassHz]
const SCENE_PORTAL_TUNING = Object.freeze({
  underwater: [0.84, 0.62, 6200],
  beach: [1.08, 0.56, 14000],
  milkyway: [1.0, 0.64, 13500],
  dragon: [0.94, 0.62, 11200],
  kyoto: [0.88, 0.6, 7800],
  castle: [1.04, 0.62, 12800]
});

const MASTER_HEADROOM = 0.56;
const STREAM_CROSSFADE_S = 0.48;
const STREAM_TRIM_HEAD_S = 0.03;
const STREAM_TRIM_TAIL_S = 0.05;
const CHIME_GUARD = Object.freeze({ allowHidden: true, requireCompletionChime: true });
const COMPRESSOR_PARAMS = Object.freeze([
  ['threshold', -10], ['knee', 16], ['ratio', 4], ['attack', 0.004], ['release', 0.14]
]);

const noop = () => {};
const clamp = (v, lo, hi) => (!Number.isFinite(v) ? lo : v < lo ? lo : v > hi ? hi : v);
const getAudioContextCtor = () => (typeof window === 'undefined' ? null : (window.AudioContext || window.webkitAudioContext || null));
const ignoreReject = (p) => { if (p && typeof p.catch === 'function') p.catch(noop); };

function safeDisconnect(node, stopFirst = false) {
  if (!node) return;
  if (stopFirst) { try { node.stop(); } catch {} }
  try { node.disconnect(); } catch {}
}

function decodeBase64ToArrayBuffer(b64) {
  if (typeof b64 !== 'string' || !b64.length || typeof atob !== 'function') return null;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  } catch {
    return null;
  }
}

const NOOP_METHODS = [
  'unlock', 'setEnabled', 'setVolume', 'setProfile', 'setCompletionChime', 'setReducedMotion',
  'playTap', 'playOpen', 'playClose', 'playToggle', 'playSceneSwitch', 'playMessageSend',
  'playSliderTick', 'playEffortStep', 'playEffortScrub', 'playTaskComplete', 'playApprovalNeeded',
  'setCosmosStream', 'destroy'
];

export const NOOP_SOUND_ENGINE = Object.freeze({
  ...Object.fromEntries(NOOP_METHODS.map((k) => [k, noop])),
  getStats: () => ({
    ready: false,
    decodedCount: 0,
    cosmosStreaming: false,
    enabled: false,
    volume: 0,
    profile: 'focused',
    completionChime: false
  })
});

export function createSoundEngine(options = {}) {
  const bankBase64 = options.bankBase64 && typeof options.bankBase64 === 'object'
    ? options.bankBase64
    : Object.create(null);

  let enabled = options.enabled !== false;
  let volume = clamp(typeof options.volume === 'number' ? options.volume : 0.65, 0, 1);
  let profile = options.profile === 'full' ? 'full' : 'focused';
  let completionChime = options.completionChime !== false;
  let reducedMotion = Boolean(options.reducedMotion);
  let destroyed = false;

  let ctx = null;
  let masterGain = null;
  let compressor = null;
  const decodedBuffers = new Map();
  const decodingPromises = new Map();
  const activeOneShots = new Set();
  const lastPlayed = Object.create(null);

  // Dual-voice overlap crossfade state for the seamless Crystalline Cosmic Stream
  let cosmosDesired = false;
  let cosmosIntensity = 1;
  let cosmosRunning = false;
  let cosmosBusGain = null;
  let cosmosFilter = null;
  let cosmosLfo = null;
  let cosmosLfoGain = null;
  const cosmosVoices = new Set();
  let cosmosNextTimer = 0;
  let cosmosStopTimer = 0;

  const canPlay = (opts = {}) =>
    !destroyed && enabled && volume > 0.001 &&
    (!opts.requireCompletionChime || completionChime) &&
    (Boolean(opts.allowHidden) || typeof document === 'undefined' || !document.hidden);

  function allowCue(key, gapMs) {
    const nowMs = Date.now();
    if (nowMs - (lastPlayed[key] || 0) < gapMs) return false;
    lastPlayed[key] = nowMs;
    return true;
  }

  function ensureContext() {
    const Ctor = destroyed ? null : getAudioContextCtor();
    if (!Ctor) return null;
    if (ctx) {
      if (ctx.state === 'suspended') {
        try { ignoreReject(ctx.resume()); } catch {}
      }
      return ctx;
    }
    try {
      ctx = new Ctor();
      const now = ctx.currentTime;
      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(enabled ? volume * MASTER_HEADROOM : 0, now);
      if (typeof ctx.createDynamicsCompressor === 'function') {
        compressor = ctx.createDynamicsCompressor();
        for (const [param, val] of COMPRESSOR_PARAMS) compressor[param].setValueAtTime(val, now);
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);
      } else {
        masterGain.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ignoreReject(ctx.resume());
      return ctx;
    } catch {
      ctx = masterGain = compressor = null;
      return null;
    }
  }

  function syncMasterGain(immediate = false) {
    if (!ctx || !masterGain) return;
    const target = enabled ? volume * MASTER_HEADROOM : 0;
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      if (immediate) masterGain.gain.setValueAtTime(target, now);
      else masterGain.gain.setTargetAtTime(target, now, 0.028);
    } catch {}
  }

  function loadBuffer(id) {
    if (destroyed) return Promise.resolve(null);
    if (decodedBuffers.has(id)) return Promise.resolve(decodedBuffers.get(id));
    if (decodingPromises.has(id)) return decodingPromises.get(id);
    const b64 = Object.hasOwn(bankBase64, id) ? bankBase64[id] : null;
    const audioCtx = b64 ? ensureContext() : null;
    const ab = audioCtx ? decodeBase64ToArrayBuffer(b64) : null;
    if (!ab) return Promise.resolve(null);

    const promise = Promise.resolve()
      .then(() => audioCtx.decodeAudioData(ab.slice(0)))
      .then((buf) => {
        if (!destroyed && buf) decodedBuffers.set(id, buf);
        decodingPromises.delete(id);
        return buf || null;
      })
      .catch(() => {
        decodingPromises.delete(id);
        return null;
      });
    decodingPromises.set(id, promise);
    return promise;
  }

  function playBufferNow(buffer, opts = {}) {
    if (destroyed || !enabled || volume <= 0.001 || !buffer) return;
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) return;

    const nodes = [];
    const cleanup = () => { for (const n of nodes) safeDisconnect(n); };
    let shot = null;
    try {
      const now = audioCtx.currentTime;
      const src = audioCtx.createBufferSource();
      nodes.push(src);
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(clamp(typeof opts.rate === 'number' ? opts.rate : 1.0, 0.5, 2.0), now);

      const gNode = audioCtx.createGain();
      gNode.gain.setValueAtTime(clamp(typeof opts.gain === 'number' ? opts.gain : 0.7, 0.01, 1.5), now);

      let lastNode = src;
      if (typeof opts.lowpassHz === 'number' && opts.lowpassHz > 200 && typeof audioCtx.createBiquadFilter === 'function') {
        const filter = audioCtx.createBiquadFilter();
        nodes.push(filter);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(opts.lowpassHz, now);
        filter.Q.setValueAtTime(0.65, now);
        lastNode.connect(filter);
        lastNode = filter;
      }
      if (typeof opts.pan === 'number' && Math.abs(opts.pan) > 0.01 && typeof audioCtx.createStereoPanner === 'function') {
        const panner = audioCtx.createStereoPanner();
        nodes.push(panner);
        panner.pan.setValueAtTime(clamp(opts.pan, -1, 1), now);
        lastNode.connect(panner);
        lastNode = panner;
      }
      nodes.push(gNode);
      lastNode.connect(gNode);
      gNode.connect(masterGain);

      shot = { src, cleanup };
      activeOneShots.add(shot);
      src.onended = () => { activeOneShots.delete(shot); cleanup(); };

      const startAt = now + Math.max(0, opts.delay || 0);
      const offset = Math.max(0, opts.offset || 0);
      if (typeof opts.duration === 'number' && opts.duration > 0.02) src.start(startAt, offset, opts.duration);
      else src.start(startAt, offset);
    } catch {
      if (shot) activeOneShots.delete(shot);
      cleanup();
    }
  }

  function playClip(id, opts = {}) {
    if (!canPlay(opts)) return;
    const cached = decodedBuffers.get(id);
    if (cached) { playBufferNow(cached, opts); return; }
    void loadBuffer(id).then((buf) => { if (buf && canPlay(opts)) playBufferNow(buf, opts); });
  }

  function clearCosmosTimers() {
    if (cosmosNextTimer) { window.clearTimeout(cosmosNextTimer); cosmosNextTimer = 0; }
    if (cosmosStopTimer) { window.clearTimeout(cosmosStopTimer); cosmosStopTimer = 0; }
  }

  function teardownCosmosNodes() {
    clearCosmosTimers();
    cosmosRunning = false;
    for (const voice of cosmosVoices) {
      safeDisconnect(voice.src, true);
      safeDisconnect(voice.gain);
    }
    cosmosVoices.clear();
    safeDisconnect(cosmosLfo, true);
    safeDisconnect(cosmosLfoGain);
    safeDisconnect(cosmosFilter);
    safeDisconnect(cosmosBusGain);
    cosmosLfo = cosmosLfoGain = cosmosFilter = cosmosBusGain = null;
  }

  function scheduleCosmosVoice(buffer, isFirst) {
    if (destroyed || !cosmosDesired || !cosmosRunning || !ctx || !cosmosFilter || !buffer) return;
    try {
      const now = ctx.currentTime;
      const trimStart = Math.min(STREAM_TRIM_HEAD_S, buffer.duration * 0.05);
      const usableDur = Math.max(0.9, buffer.duration - trimStart - STREAM_TRIM_TAIL_S);
      const xfade = Math.min(STREAM_CROSSFADE_S, usableDur * 0.25);
      const stride = Math.max(0.45, usableDur - xfade);
      const fadeIn = isFirst ? 0.06 : xfade;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(1.0, now);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(0.0001, now);
      vGain.gain.linearRampToValueAtTime(1.0, now + fadeIn);
      vGain.gain.setValueAtTime(1.0, now + Math.max(fadeIn, usableDur - xfade));
      vGain.gain.linearRampToValueAtTime(0.0001, now + usableDur);
      src.connect(vGain);
      vGain.connect(cosmosFilter);

      const voice = { src, gain: vGain };
      cosmosVoices.add(voice);
      src.onended = () => {
        cosmosVoices.delete(voice);
        safeDisconnect(src);
        safeDisconnect(vGain);
      };
      src.start(now, trimStart, usableDur + 0.02);
      cosmosNextTimer = window.setTimeout(() => {
        cosmosNextTimer = 0;
        if (cosmosDesired && cosmosRunning && !destroyed) scheduleCosmosVoice(buffer, false);
      }, Math.max(120, Math.round(stride * 1000)));
    } catch {}
  }

  function startCosmosStreamNow(buffer) {
    if (!cosmosDesired || !buffer || !canPlay()) return;
    const audioCtx = ensureContext();
    if (!audioCtx || !masterGain) return;
    if (cosmosStopTimer) { window.clearTimeout(cosmosStopTimer); cosmosStopTimer = 0; }

    const targetGain = clamp(0.16 + cosmosIntensity * 0.44, 0.14, 0.62);
    const now = audioCtx.currentTime;
    if (cosmosRunning && cosmosBusGain) {
      try {
        cosmosBusGain.gain.cancelScheduledValues(now);
        cosmosBusGain.gain.setTargetAtTime(targetGain, now, 0.12);
      } catch {}
      return;
    }

    teardownCosmosNodes();
    cosmosRunning = true;
    try {
      cosmosBusGain = audioCtx.createGain();
      cosmosBusGain.gain.setValueAtTime(0.0001, now);
      cosmosBusGain.gain.linearRampToValueAtTime(targetGain, now + 0.42);

      cosmosFilter = audioCtx.createBiquadFilter();
      cosmosFilter.type = 'lowpass';
      cosmosFilter.frequency.setValueAtTime(8600, now);
      cosmosFilter.Q.setValueAtTime(0.55, now);

      if (!reducedMotion && typeof audioCtx.createOscillator === 'function') {
        cosmosLfo = audioCtx.createOscillator();
        cosmosLfo.type = 'sine';
        cosmosLfo.frequency.setValueAtTime(0.24, now);
        cosmosLfoGain = audioCtx.createGain();
        cosmosLfoGain.gain.setValueAtTime(2200, now);
        cosmosLfo.connect(cosmosLfoGain);
        cosmosLfoGain.connect(cosmosFilter.frequency);
        cosmosLfo.start(now);
      }

      cosmosFilter.connect(cosmosBusGain);
      cosmosBusGain.connect(masterGain);
      scheduleCosmosVoice(buffer, true);
    } catch {
      teardownCosmosNodes();
    }
  }

  function fadeOutCosmosStream(releaseSec = 0.28) {
    clearCosmosTimers();
    if (!cosmosRunning || !ctx || !cosmosBusGain) { teardownCosmosNodes(); return; }
    const now = ctx.currentTime;
    try {
      cosmosBusGain.gain.cancelScheduledValues(now);
      cosmosBusGain.gain.setValueAtTime(Math.max(0.0001, cosmosBusGain.gain.value), now);
      cosmosBusGain.gain.exponentialRampToValueAtTime(0.0001, now + releaseSec);
    } catch {}
    cosmosStopTimer = window.setTimeout(() => {
      cosmosStopTimer = 0;
      if (!cosmosDesired) teardownCosmosNodes();
    }, Math.round((releaseSec + 0.06) * 1000));
  }

  function setCosmosStream(active, intensity = 1) {
    cosmosIntensity = clamp(typeof intensity === 'number' ? intensity : 1, 0, 1);
    cosmosDesired = Boolean(active) && enabled && volume > 0.001 && !destroyed;
    if (!cosmosDesired) { fadeOutCosmosStream(0.28); return; }
    const cached = decodedBuffers.get('cosmos-crystal-stream');
    if (cached) { startCosmosStreamNow(cached); return; }
    void loadBuffer('cosmos-crystal-stream').then((buf) => {
      if (buf && cosmosDesired && !destroyed) startCosmosStreamNow(buf);
    });
  }

  const playFullCue = (key, gapMs, id, opts) => {
    if (profile === 'full' && allowCue(key, gapMs)) playClip(id, opts);
  };

  const playChime = (key, id, opts) => {
    if (canPlay(CHIME_GUARD) && allowCue(key, 2400)) playClip(id, { ...opts, ...CHIME_GUARD });
  };

  return {
    unlock() {
      if (destroyed || !enabled || !ensureContext()) return;
      for (const id of SOUND_IDS) void loadBuffer(id);
    },
    setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      syncMasterGain(false);
      if (!enabled) { cosmosDesired = false; fadeOutCosmosStream(0.16); }
    },
    setVolume(nextVolume) {
      volume = clamp(typeof nextVolume === 'number' ? nextVolume : volume, 0, 1);
      syncMasterGain(false);
      if (volume <= 0.001) { cosmosDesired = false; fadeOutCosmosStream(0.14); }
    },
    setProfile(nextProfile) {
      if (nextProfile === 'focused' || nextProfile === 'full') profile = nextProfile;
    },
    setCompletionChime(nextEnabled) { completionChime = Boolean(nextEnabled); },
    setReducedMotion(nextReduced) { reducedMotion = Boolean(nextReduced); },
    playTap() { playFullCue('tap', 150, 'astral-tap', { gain: 0.28, rate: 0.965 + Math.random() * 0.07 }); },
    playOpen() { playFullCue('open', 160, 'astral-open', { gain: 0.44, rate: 1.0 }); },
    playClose() { playFullCue('close', 160, 'astral-close', { gain: 0.38, rate: 1.0 }); },
    playToggle(isOn) {
      playFullCue('toggle', 110, isOn ? 'astral-toggle-on' : 'astral-toggle-off', { gain: isOn ? 0.42 : 0.36, rate: 1.0 });
    },
    playSceneSwitch(sceneId) {
      if (sceneId === 'off') { playClip('astral-close', { gain: 0.4, rate: 0.92 }); return; }
      const [rate, gain, lowpassHz] = Object.hasOwn(SCENE_PORTAL_TUNING, sceneId)
        ? SCENE_PORTAL_TUNING[sceneId]
        : SCENE_PORTAL_TUNING.milkyway;
      playClip('astral-portal', { gain, rate, lowpassHz });
    },
    playMessageSend() {
      if (allowCue('send', 180)) playClip('message-send', { gain: 0.78, rate: 1.0 });
    },
    playSliderTick(norm01, opts = null) {
      const isPreview = Boolean(opts && opts.preview);
      if ((!isPreview && profile !== 'full') || !allowCue('tick', isPreview ? 160 : 120)) return;
      const n = clamp(norm01, 0, 1);
      playClip('astral-tap', { gain: isPreview ? 0.2 + n * 0.14 : 0.16 + n * 0.12, rate: 0.88 + n * 0.4 });
    },
    playEffortStep(levelId, prevLevelId) {
      const [nextRank, id, gain] = Object.hasOwn(EFFORT_CUES, levelId) ? EFFORT_CUES[levelId] : EFFORT_CUES.high;
      const prevRank = Object.hasOwn(EFFORT_CUES, prevLevelId) ? EFFORT_CUES[prevLevelId][0] : nextRank;
      const descending = prevRank > nextRank;
      playClip(id, { gain: descending ? gain * 0.74 : gain, rate: descending ? 0.96 : 1.0 });
    },
    playEffortScrub(norm01) {
      if (profile !== 'full' || !allowCue('scrub', 120)) return;
      const n = clamp(norm01, 0, 1);
      playClip('astral-tap', { gain: 0.12 + n * 0.14, rate: 0.84 + n * 0.56 });
    },
    playTaskComplete() { playChime('complete', 'task-complete', { gain: 0.84, rate: 1.0 }); },
    playApprovalNeeded() {
      playChime('approval', 'effort-2-liquid', { gain: 0.44, rate: 1.08, duration: 0.9, lowpassHz: 6800 });
    },
    setCosmosStream,
    getStats() {
      return {
        ready: Boolean(ctx),
        decodedCount: decodedBuffers.size,
        cosmosStreaming: cosmosRunning,
        enabled,
        volume,
        profile,
        completionChime
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cosmosDesired = false;
      teardownCosmosNodes();
      for (const shot of activeOneShots) {
        try { shot.src.stop(); } catch {}
        shot.cleanup();
      }
      activeOneShots.clear();
      decodedBuffers.clear();
      decodingPromises.clear();
      safeDisconnect(masterGain);
      safeDisconnect(compressor);
      masterGain = compressor = null;
      if (ctx) { try { ignoreReject(ctx.close()); } catch {} ctx = null; }
    }
  };
}

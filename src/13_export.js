/* 13_export.js — MP4 書き出し（WebCodecs。すべてブラウザの中で処理） */

const EXPORT_QUALITY = {
  light: { label: '軽め', bpp: 0.05 },
  normal: { label: '標準', bpp: 0.09 },
  high: { label: '高画質', bpp: 0.16 },
};

function exportSupported() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

async function pickVideoConfig(W, H, fps, bitrate) {
  const big = W * H > 1920 * 1088;
  const codecs = big ? ['avc1.640033', 'avc1.4d0033', 'avc1.420033'] : ['avc1.640028', 'avc1.4d0028', 'avc1.42002a', 'avc1.42001f'];
  for (const codec of codecs) {
    for (const hw of ['no-preference', 'prefer-software', 'prefer-hardware']) {
      const cfg = { codec, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' }, hardwareAcceleration: hw, latencyMode: 'quality' };
      try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported) return cfg; } catch (_) { /* 次 */ }
    }
  }
  return null;
}

async function pickAudioConfig(sampleRate) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const c of [
    { kind: 'aac', cfg: { codec: 'mp4a.40.2', sampleRate, numberOfChannels: 2, bitrate: 192000 } },
    { kind: 'opus', cfg: { codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 } },
  ]) {
    try { const r = await AudioEncoder.isConfigSupported(c.cfg); if (r.supported) return c; } catch (_) { /* 次 */ }
  }
  return null;
}

/** 映像クリップの音と音声トラックを混ぜて、1本の AudioBuffer にする */
async function mixProjectAudio(p, sampleRate, onStep) {
  const dur = projectDuration(p);
  const len = Math.max(1, Math.ceil(dur * sampleRate));
  const ctx = new OfflineAudioContext(2, len, sampleRate);
  let any = false;
  for (const l of layoutClips(p)) {
    const m = p.media.find(x => x.id === l.clip.media);
    if (!m || m.kind !== 'video' || l.clip.volume <= 0) continue;
    onStep && onStep(`音声を読み込み中: ${m.name}`);
    const buf = await decodeMediaAudio(m.id, sampleRate);
    if (!buf) continue;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = l.clip.volume;
    src.connect(g).connect(ctx.destination);
    src.start(l.start, Math.min(l.clip.in, buf.duration), Math.max(0, l.end - l.start));
    any = true;
  }
  for (const a of p.audio) {
    const m = p.media.find(x => x.id === a.media);
    if (!m || a.start >= dur || a.volume <= 0) continue;
    onStep && onStep(`音声を読み込み中: ${m.name}`);
    const buf = await decodeMediaAudio(m.id, sampleRate);
    if (!buf) continue;
    const len2 = clipLength(a), end = a.start + len2;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain();
    const v = a.volume;
    g.gain.setValueAtTime(a.fadeIn > 0 ? 0 : v, a.start);
    if (a.fadeIn > 0) g.gain.linearRampToValueAtTime(v, a.start + Math.min(a.fadeIn, len2 / 2));
    if (a.fadeOut > 0) { g.gain.setValueAtTime(v, Math.max(a.start, end - a.fadeOut)); g.gain.linearRampToValueAtTime(0, end); }
    src.connect(g).connect(ctx.destination);
    src.start(a.start, a.in, len2);
    any = true;
  }
  for (const ev of sfxEvents(p)) {
    if (ev.t >= dur) continue;
    const src = ctx.createBufferSource(); src.buffer = sfxBuffer(ctx, ev.name);
    const g = ctx.createGain(); g.gain.value = SFX_GAIN * ev.gain;
    src.connect(g).connect(ctx.destination);
    src.start(ev.t);
    any = true;
  }
  if (!any) return null;
  onStep && onStep('音声を合成中…');
  return ctx.startRendering();
}

function seekVideoTo(v, time) {
  return new Promise((res, rej) => {
    if (Math.abs(v.currentTime - time) < 1e-4 && v.readyState >= 2) return res();
    const ok = () => { clean(); res(); }, ng = () => { clean(); rej(new Error('動画のシークに失敗しました')); };
    const tm = setTimeout(() => { clean(); res(); }, 8000);
    const clean = () => { clearTimeout(tm); v.removeEventListener('seeked', ok); v.removeEventListener('error', ng); };
    v.addEventListener('seeked', ok); v.addEventListener('error', ng);
    v.currentTime = time;
  });
}

function waitQueue(enc, max) {
  if (enc.encodeQueueSize <= max) return Promise.resolve();
  return new Promise(res => {
    const done = () => { clearTimeout(tm); enc.removeEventListener && enc.removeEventListener('dequeue', done); res(); };
    const tm = setTimeout(done, 15);
    enc.addEventListener && enc.addEventListener('dequeue', done, { once: true });
  }).then(() => waitQueue(enc, max));
}

/**
 * 書き出し本体。job = { cancelled: false }。onProgress({ phase, done, total, text })
 * 戻り値: Blob（video/mp4）
 */
async function exportMp4(p, quality, job, onProgress) {
  if (!exportSupported()) throw new Error('このブラウザは動画の書き出し（WebCodecs）に対応していません。Chrome か Edge を使ってください。');
  const W = p.canvas.width, H = p.canvas.height, fps = p.canvas.fps;
  const dur = projectDuration(p);
  if (!(dur > 0)) throw new Error('タイムラインが空です');
  const missing = p.media.filter(m => isMissing(m) && (p.clips.some(c => c.media === m.id) || p.audio.some(a => a.media === m.id)));
  if (missing.length) throw new Error('見つからない素材があります: ' + missing.map(m => m.name).join('、'));

  const q = EXPORT_QUALITY[quality] || EXPORT_QUALITY.normal;
  const bitrate = Math.round(clamp(W * H * fps * q.bpp, 1e6, 80e6));
  const vcfg = await pickVideoConfig(W, H, fps, bitrate);
  if (!vcfg) throw new Error(`この画面サイズ（${W}×${H}）の H.264 書き出しに対応していません`);
  const acfg = await pickAudioConfig(48000);

  onProgress({ phase: 'audio', done: 0, total: 1, text: '音声を準備中…' });
  const audioBuf = acfg ? await mixProjectAudio(p, acfg.cfg.sampleRate, text => onProgress({ phase: 'audio', done: 0, total: 1, text })) : null;
  if (job.cancelled) throw new Error('中止しました');

  const mux = new Mp4Muxer({
    video: { width: W, height: H },
    audio: audioBuf ? { codec: acfg.kind, sampleRate: acfg.cfg.sampleRate, channels: 2, bitrate: acfg.cfg.bitrate } : null,
  });
  let encErr = null;
  const venc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => { encErr = e; } });
  venc.configure(vcfg);

  // 書き出し専用の要素（プレビューとは別）
  const els = new Map();
  const getEl = async m => {
    if (els.has(m.id)) return els.get(m.id);
    const rt = MediaRT.get(m.id);
    let el;
    if (m.kind === 'video') {
      el = document.createElement('video'); el.muted = true; el.preload = 'auto'; el.playsInline = true; el.src = rt.url;
      await waitEvent(el, 'loadeddata', 'error', 30000);
    } else { el = new Image(); el.src = rt.url; await el.decode(); }
    els.set(m.id, el);
    return el;
  };
  // 挿絵の画像を先に読んでおく
  const overlay = new Map();
  for (const tl of p.telops) {
    const m = tl.media && p.media.find(x => x.id === tl.media && x.kind === 'image');
    if (m && MediaRT.get(m.id) && !overlay.has(m.id)) { const el = await getEl(m); overlay.set(m.id, { el, w: el.naturalWidth, h: el.naturalHeight }); }
  }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false });
  const tmp = document.createElement('canvas');
  const total = Math.max(1, Math.round(dur * fps));
  const gop = Math.max(1, Math.round(fps * 2));
  const t0 = performance.now();
  try {
    for (let i = 0; i < total; i++) {
      if (job.cancelled) throw new Error('中止しました');
      if (encErr) throw encErr;
      const t = i / fps;
      const L = clipAtTime(p, t);
      let visual = null;
      if (L) {
        const m = p.media.find(x => x.id === L.clip.media);
        const el = await getEl(m);
        if (m.kind === 'video') {
          await seekVideoTo(el, Math.min(L.clip.in + (t - L.start) + 0.001, Math.max(0, m.duration - 0.01)));
          visual = { el, w: el.videoWidth, h: el.videoHeight };
        } else visual = { el, w: el.naturalWidth, h: el.naturalHeight };
      }
      drawFrame(ctx, p, t, () => visual, 1, tmp, { imageFor: id => overlay.get(id) || null });
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      venc.encode(frame, { keyFrame: i % gop === 0 });
      frame.close();
      await waitQueue(venc, 6);
      if (i % 5 === 0 || i === total - 1) {
        const el = (performance.now() - t0) / 1000;
        const rate = (i + 1) / Math.max(0.001, el);
        onProgress({ phase: 'video', done: i + 1, total, text: `映像 ${i + 1} / ${total} コマ（${rate.toFixed(1)} コマ/秒・残り約 ${fmtTime((total - i - 1) / rate, 0)}）` });
      }
    }
    await venc.flush();
    if (encErr) throw encErr;
    venc.close();

    if (audioBuf) {
      onProgress({ phase: 'audio', done: 0, total: 1, text: '音声を圧縮中…' });
      let aerr = null;
      const aenc = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => { aerr = e; } });
      aenc.configure(acfg.cfg);
      const sr = audioBuf.sampleRate, n = audioBuf.length, step = 4096;
      const L0 = audioBuf.getChannelData(0), R0 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : L0;
      for (let off = 0; off < n; off += step) {
        if (job.cancelled) throw new Error('中止しました');
        if (aerr) throw aerr;
        const len = Math.min(step, n - off);
        const data = new Float32Array(len * 2);
        data.set(L0.subarray(off, off + len), 0);
        data.set(R0.subarray(off, off + len), len);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(off / sr * 1e6), data });
        aenc.encode(ad); ad.close();
        await waitQueue(aenc, 20);
      }
      await aenc.flush();
      if (aerr) throw aerr;
      aenc.close();
    }
    onProgress({ phase: 'mux', done: 1, total: 1, text: 'ファイルにまとめています…' });
    return mux.finalize();
  } finally {
    if (venc.state !== 'closed') try { venc.close(); } catch (_) {}
    for (const el of els.values()) if (el.tagName === 'VIDEO') { el.removeAttribute('src'); el.load(); }
  }
}

/* 21_player.js — プレビューの再生と、プレビュー上の操作（テロップを動かす・モザイクの範囲を描く） */

const previewTmp = document.createElement('canvas');
let previewBoxes = [];

function previewScale() {
  const { width: W, height: H } = S.p.canvas;
  return Math.min(1, 1280 / Math.max(W, H));
}

const previewVisual = (clip, m) => {
  if (!m) return null;
  if (isMissing(m)) return { missing: true };
  if (m.kind === 'image') { const img = imageEl(m.id); return img && img.complete && img.naturalWidth ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : null; }
  if (m.kind === 'video') { const v = videoEl(m.id); return v && v.readyState >= 2 ? { el: v, w: v.videoWidth, h: v.videoHeight } : null; }
  return null;
};

/** 挿絵の画像（読み込めていれば） */
const previewImage = id => {
  const m = getMedia(id);
  if (!m || m.kind !== 'image' || isMissing(m)) return null;
  const img = imageEl(id);
  return img && img.complete && img.naturalWidth ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : null;
};

function drawPreview() {
  const c = $('view'), p = S.p, sc = previewScale();
  const w = Math.round(p.canvas.width * sc), hh = Math.round(p.canvas.height * sc);
  if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
  const ctx = c.getContext('2d');
  const d = projectDuration(p);
  const t = d > 0 ? Math.min(S.t, d - 1e-3) : 0;
  previewBoxes = drawFrame(ctx, p, t, previewVisual, sc, previewTmp, { collectBoxes: true, imageFor: previewImage });
  if (S.showSafe) drawSafeOverlay(ctx, p, sc, previewBoxes);
  // 選んでいるもの（テロップ・範囲エフェクト）の枠
  const f = S.sel && findItem(p, S.sel);
  if (f && !Player.playing) {
    ctx.save(); ctx.setTransform(sc, 0, 0, sc, 0, 0);
    ctx.setLineDash([8 / sc, 6 / sc]); ctx.lineWidth = 2 / sc;
    if (f.kind === 'telop') {
      const b = previewBoxes.find(x => x.id === f.item.id);
      if (b) { ctx.setLineDash([]); ctx.lineWidth = 4 / sc; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeRect(b.cx - b.w / 2 - 6, b.cy - b.h / 2 - 6, b.w + 12, b.h + 12); ctx.setLineDash([8 / sc, 6 / sc]); ctx.lineWidth = 2 / sc; ctx.strokeStyle = '#ffb020'; ctx.strokeRect(b.cx - b.w / 2 - 6, b.cy - b.h / 2 - 6, b.w + 12, b.h + 12); }
    } else if (f.kind === 'effect' && EFFECTS[f.item.type].region && hasRegion(f.item)) {
      const e = f.item, W = p.canvas.width, H = p.canvas.height;
      ctx.strokeStyle = 'rgba(181,107,255,0.95)'; ctx.strokeRect(e.x * W, e.y * H, e.w * W, e.h * H);
    }
    ctx.restore();
  }
}
/** セーフゾーンの確認枠（プレビューだけ。書き出しには描かない）
 *  赤 = アプリの表示に隠れる所（YouTube ショートは理由ごとに色分け）、水色 = テンプレートの境界、緑の破線 = 字幕を置く範囲。はみ出したテロップは赤枠 */
function drawSafeOverlay(ctx, p, sc, boxes) {
  const a = SAFE_AREAS[p.canvas.safeArea];
  if (!a || !a.shape || !isPortrait916(p)) return;
  const W = p.canvas.width, H = p.canvas.height;
  const poly = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)); ctx.closePath(); };
  ctx.save(); ctx.setTransform(sc, 0, 0, sc, 0, 0);
  if (a.zones) {
    // 避ける理由ごとに色分け（赤=見切れる・紺=一覧で見切れる・薄緑=ボタン・灰=キャプション）
    for (const z of a.zones) { ctx.fillStyle = ZONE_KINDS[z.kind].color; ctx.fillRect(z.r[0] * W, z.r[1] * H, (z.r[2] - z.r[0]) * W, (z.r[3] - z.r[1]) * H); }
  } else {
    ctx.beginPath(); ctx.rect(0, 0, W, H);
    a.shape.forEach(([x, y], i) => i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)); ctx.closePath();
    ctx.fillStyle = 'rgba(255,40,40,0.22)'; ctx.fill('evenodd');
  }
  poly(a.shape); ctx.lineWidth = 3 / sc; ctx.strokeStyle = 'rgba(60,220,255,0.9)'; ctx.stroke();
  const [rx0, ry0, rx1, ry1] = a.rect;
  ctx.setLineDash([10 / sc, 7 / sc]); ctx.lineWidth = 2 / sc; ctx.strokeStyle = 'rgba(80,255,120,0.9)';
  ctx.strokeRect(rx0 * W, ry0 * H, (rx1 - rx0) * W, (ry1 - ry0) * H);
  ctx.setLineDash([]); ctx.lineWidth = 4 / sc; ctx.strokeStyle = '#ff3030';
  for (const b of boxes) {
    if (b.flowing || b.free) continue;
    if (b.keep) {
      // 挿絵の大事な部分（ここだけは内側に置く）を黄色の点線で
      ctx.save(); ctx.setLineDash([8 / sc, 6 / sc]); ctx.lineWidth = 3 / sc; ctx.strokeStyle = '#ffd84a';
      ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.restore();
    }
    if (b.x0 < rx0 * W - 1 || b.y0 < ry0 * H - 1 || b.x1 > rx1 * W + 1 || b.y1 > ry1 * H + 1) ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  }
  ctx.restore();
}
function onMediaFrame() { if (!Player.playing) drawPreview(); }

function updateTimecode() {
  $('tc').textContent = `${fmtTime(S.t)} / ${fmtTime(projectDuration(S.p))}`;
}

const Player = {
  playing: false, t0: 0, n0: 0, raf: 0,
  toggle() { this.playing ? this.pause() : this.play(); },
  play() {
    const d = projectDuration(S.p);
    if (this.playing || d <= 0) return;
    if (S.t >= d - 0.02) S.t = 0;
    this.playing = true; this.t0 = S.t; this.n0 = performance.now();
    $('bPlay').textContent = '❚❚';
    this.sync(true);
    SfxPlayer.start(S.p, S.t);
    const loop = () => {
      if (!this.playing) return;
      const dd = projectDuration(S.p);
      S.t = this.t0 + (performance.now() - this.n0) / 1000;
      if (S.t >= dd) { S.t = dd; this.pause(); return; }
      this.sync(false);
      SfxPlayer.tick(S.p, S.t);
      drawPreview(); updatePlayhead(true); updateTimecode();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  },
  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    pauseAllMedia();
    SfxPlayer.stop();
    $('bPlay').textContent = '▶';
    this.refresh();
  },
  seek(t) {
    S.t = clamp(t, 0, projectDuration(S.p));
    if (this.playing) { this.t0 = S.t; this.n0 = performance.now(); this.sync(true); SfxPlayer.last = S.t; }
    this.refresh();
  },
  step(frames) { this.pause(); this.seek(Math.round(S.t * S.p.canvas.fps + frames) / S.p.canvas.fps); },
  /** 止まっているとき: 映像を今の位置に合わせて描き直す */
  refresh() {
    if (!this.playing) {
      const L = clipAtTime(S.p, Math.min(S.t, projectDuration(S.p) - 1e-3));
      if (L) {
        const m = getMedia(L.clip.media);
        if (m && m.kind === 'video' && !isMissing(m)) {
          const v = videoEl(m.id), st = L.clip.in + (S.t - L.start);
          if (Math.abs(v.currentTime - st) > 0.002) v.currentTime = st;
        }
      }
    }
    drawPreview(); updatePlayhead(); updateTimecode();
  },
  /** 再生中: 映像と音声の要素を、今の時刻に合わせて再生・停止する */
  sync(force) {
    const t = S.t, p = S.p;
    const L = clipAtTime(p, t);
    const activeVideo = L && getMedia(L.clip.media);
    for (const [id, rt] of MediaRT) {
      if (rt.video && !(activeVideo && activeVideo.id === id && activeVideo.kind === 'video') && !rt.video.paused) rt.video.pause();
    }
    if (activeVideo && activeVideo.kind === 'video' && !isMissing(activeVideo)) {
      const v = videoEl(activeVideo.id), st = L.clip.in + (t - L.start);
      v.volume = clamp(L.clip.volume, 0, 1); v.muted = L.clip.volume <= 0;
      if (v.paused) { v.currentTime = st; v.play().catch(() => {}); }
      else if (force || Math.abs(v.currentTime - st) > 0.25) v.currentTime = st;
    }
    for (const a of p.audio) {
      const m = getMedia(a.media);
      if (!m || isMissing(m)) continue;
      const el = audioElFor(m.id, a.id), end = a.start + clipLength(a);
      if (t >= a.start && t < end) {
        const lt = t - a.start, len = clipLength(a);
        let g = a.volume;
        if (a.fadeIn > 0) g *= clamp(lt / a.fadeIn, 0, 1);
        if (a.fadeOut > 0) g *= clamp((len - lt) / a.fadeOut, 0, 1);
        el.volume = clamp(g, 0, 1);
        const st = a.in + lt;
        if (el.paused) { el.currentTime = st; el.play().catch(() => {}); }
        else if (force || Math.abs(el.currentTime - st) > 0.25) el.currentTime = st;
      } else if (!el.paused) el.pause();
    }
  },
};

/* ---------- プレビュー上のドラッグ ---------- */
function previewPoint(e) {
  const c = $('view'), r = c.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * S.p.canvas.width, y: (e.clientY - r.top) / r.height * S.p.canvas.height };
}
function setupPreviewInteraction() {
  const c = $('view');
  c.addEventListener('pointermove', e => {
    if (e.buttons) return;
    const pt = previewPoint(e);
    const f = S.sel && findItem(S.p, S.sel);
    const regionMode = f && f.kind === 'effect' && (EFFECTS[f.item.type].region || EFFECTS[f.item.type].focus);
    const overTelop = previewBoxes.some(b => Math.abs(pt.x - b.cx) < b.w / 2 && Math.abs(pt.y - b.cy) < b.h / 2);
    c.classList.toggle('can-region', !!regionMode);
    c.classList.toggle('can-drag', !regionMode && overTelop);
  });
  c.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    Player.pause();
    const pt = previewPoint(e), W = S.p.canvas.width, H = S.p.canvas.height;
    const f = S.sel && findItem(S.p, S.sel);
    const before = snapshot();
    if (f && f.kind === 'effect' && EFFECTS[f.item.type].focus) {
      // 寄る先（顔など）をクリックで決める
      editSel(x => { x.x = r3(clamp(pt.x / W, 0, 1)); x.y = r3(clamp(pt.y / H, 0, 1)); });
      return;
    }
    if (f && f.kind === 'effect' && EFFECTS[f.item.type].region) {
      // 範囲を描く
      const id = f.item.id;
      const move = ev => {
        const q = previewPoint(ev);
        const x0 = clamp(Math.min(pt.x, q.x) / W, 0, 1), y0 = clamp(Math.min(pt.y, q.y) / H, 0, 1);
        const x1 = clamp(Math.max(pt.x, q.x) / W, 0, 1), y1 = clamp(Math.max(pt.y, q.y) / H, 0, 1);
        const it = findItem(S.p, id).item;
        Object.assign(it, { x: r3(x0), y: r3(y0), w: r3(Math.max(0.01, x1 - x0)), h: r3(Math.max(0.01, y1 - y0)) });
        drawPreview();
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); endGesture(before); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      return;
    }
    // テロップをつかむ（上にあるものから）
    const hit = [...previewBoxes].reverse().find(b => Math.abs(pt.x - b.cx) < b.w / 2 && Math.abs(pt.y - b.cy) < b.h / 2);
    if (!hit) { if (S.sel) select(null); return; }
    if (S.sel !== hit.id) select(hit.id);
    const tl = findItem(S.p, hit.id).item;
    const st = resolveTelop(S.p, tl), pos = POSITIONS[st.position] || POSITIONS.bottom;
    const ox = isNum(tl.x) ? tl.x : pos.x, oy = isNum(tl.y) ? tl.y : hit.cy / H;
    let moved = false;
    const move = ev => {
      const q = previewPoint(ev);
      if (!moved && Math.hypot(q.x - pt.x, q.y - pt.y) < 4) return;
      moved = true;
      let nx = ox + (q.x - pt.x) / W, ny = oy + (q.y - pt.y) / H;
      if (!ev.shiftKey) { if (Math.abs(nx - 0.5) < 0.015) nx = 0.5; if (Math.abs(ny - 0.5) < 0.015) ny = 0.5; }
      const it = findItem(S.p, hit.id).item;
      it.x = r3(nx); it.y = r3(ny);
      drawPreview();
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); if (moved) endGesture(before); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });
}

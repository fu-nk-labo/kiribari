/* 11_render.js — ある時刻の1コマを描く（プレビューと書き出しで同じ関数を使う）
 *
 * 順番: 背景 → 映像（カメラの動き・フィルター付き）→ 範囲ブラー/モザイク → テロップ（カメラの動き付き）→ 重ねる演出
 * getVisual(clip, media) は { el, w, h } か { missing: true } か null を返す関数
 */

function applyCamera(ctx, p, cam) {
  const W = p.canvas.width, H = p.canvas.height;
  ctx.translate(W / 2 + cam.dx, H / 2 + cam.dy);
  if (cam.rot) ctx.rotate(cam.rot * Math.PI / 180);
  if (cam.scale !== 1) ctx.scale(cam.scale, cam.scale);
  ctx.translate(-W / 2, -H / 2);
}

/** 映像を画面に置く。clip.fit / zoom（拡大）/ panX・panY（-1〜1、はみ出した分のどこを見せるか） */
function drawFit(ctx, v, W, H, clip, baseFilter, sr) {
  if (!v.w || !v.h) return;
  const k = Math.min(W, H) / 1080;
  if (clip.fit === 'split') {
    // 上下に分ける: 上 = 映像全体（拡大・位置を使う）、下 = 顔（ワイプ）の部分を大きく
    const th = Math.round(H * clamp(clip.splitRatio || 0.58, 0.3, 0.8)), bh = H - th;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, th); ctx.clip();
    drawFit(ctx, v, W, th, { fit: 'cover', zoom: clip.zoom, panX: clip.panX, panY: clip.panY }, baseFilter, null);
    ctx.restore();
    const R = camRect(clip), sx = R[0] * v.w, sy = R[1] * v.h, sw = Math.max(1, R[2] * v.w), sh = Math.max(1, R[3] * v.h);
    const s = Math.max(W / sw, bh / sh), dw = sw * s, dh = sh * s;
    ctx.save(); ctx.beginPath(); ctx.rect(0, th, W, bh); ctx.clip();
    ctx.drawImage(v.el, sx, sy, sw, sh, (W - dw) / 2, th + (bh - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = '#000'; ctx.fillRect(0, th - 4 * k, W, 8 * k);   // 境目の線
    return;
  }
  if (clip.fit === 'safe') {
    // 大事な画面: セーフゾーン（なければ画面）の中に全体を収め、周りはぼかした同じ映像で埋める
    const A = sr ? { x: sr[0] * W, y: sr[1] * H, w: (sr[2] - sr[0]) * W, h: (sr[3] - sr[1]) * H } : { x: 0, y: 0, w: W, h: H };
    ctx.save();
    ctx.filter = `${baseFilter || ''} blur(${Math.round(36 * k)}px) brightness(0.6)`.trim();
    drawFit(ctx, v, W, H, { fit: 'cover' }, baseFilter, null);
    ctx.restore();
    const s = Math.min(A.w / v.w, A.h / v.h);
    ctx.drawImage(v.el, A.x + (A.w - v.w * s) / 2, A.y + (A.h - v.h * s) / 2, v.w * s, v.h * s);
    return;
  }
  if (clip.fit === 'blur') {
    const bs = Math.max(W / v.w, H / v.h) * 1.08, bw = v.w * bs, bh = v.h * bs;
    ctx.save();
    ctx.filter = `${baseFilter || ''} blur(${Math.round(36 * k)}px) brightness(0.65)`.trim();
    ctx.drawImage(v.el, (W - bw) / 2, (H - bh) / 2, bw, bh);
    ctx.restore();
  }
  const s = (clip.fit === 'cover' ? Math.max(W / v.w, H / v.h) : Math.min(W / v.w, H / v.h)) * (clip.zoom || 1);
  const dw = v.w * s, dh = v.h * s;
  const x = (W - dw) / 2 * (1 + (clip.panX || 0)), y = (H - dh) / 2 * (1 + (clip.panY || 0));
  ctx.drawImage(v.el, x, y, dw, dh);
}

function drawFrame(ctx, p, t, getVisual, scale, tmpCanvas, opts = {}) {
  const W = p.canvas.width, H = p.canvas.height;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = p.canvas.background || '#000';
  ctx.fillRect(0, 0, W, H);
  const cam = cameraAt(p, t);

  const L = clipAtTime(p, t);
  if (L) {
    const m = p.media.find(x => x.id === L.clip.media);
    const v = getVisual(L.clip, m);
    ctx.save();
    applyCamera(ctx, p, cam);
    const f = contentFilterAt(p, t);
    if (f) ctx.filter = f;
    if (v && v.el) drawFit(ctx, v, W, H, L.clip, f, safeRect(p));
    else if (v && v.missing) {
      ctx.fillStyle = '#26262c'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ff8a8a'; ctx.font = `700 ${Math.round(Math.min(W, H) / 22)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('素材が見つかりません: ' + (m ? m.name : ''), W / 2, H / 2);
    }
    ctx.restore();
  }
  if (tmpCanvas) drawRegionEffects(ctx, p, t, scale, tmpCanvas);

  const boxes = [];
  ctx.save();
  applyCamera(ctx, p, cam);
  // 挿絵を先に、文字を後に描く（字幕・注釈が挿絵の下に隠れないように）。固定タイトル（pinned）はカメラの外で最後に
  const pinned = [];
  for (const tl of [...p.telops.filter(x => x.media), ...p.telops.filter(x => !x.media)]) {
    if (t >= tl.start && t < tl.end) {
      if (resolveTelop(p, tl).pinned) { pinned.push(tl); continue; }
      const tf = telopFilterAt(p, t, tl);
      if (tf) { ctx.save(); ctx.filter = tf; }
      const b = drawTelop(ctx, p, tl, t, undefined, cam, opts.imageFor);
      if (tf) ctx.restore();
      if (b && opts.collectBoxes) boxes.push(Object.assign({ id: tl.id }, b));
    }
  }
  ctx.restore();
  drawOverlayEffects(ctx, p, t);
  for (const tl of pinned) {
    const b = drawTelop(ctx, p, tl, t, undefined, null, opts.imageFor);
    if (b && opts.collectBoxes) boxes.push(Object.assign({ id: tl.id }, b));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return boxes;
}

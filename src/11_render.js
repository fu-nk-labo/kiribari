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

function drawFit(ctx, v, W, H, fit) {
  if (!v.w || !v.h) return;
  const s = fit === 'cover' ? Math.max(W / v.w, H / v.h) : Math.min(W / v.w, H / v.h);
  const dw = v.w * s, dh = v.h * s;
  ctx.drawImage(v.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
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
    if (v && v.el) drawFit(ctx, v, W, H, L.clip.fit);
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
  for (const tl of p.telops) {
    if (t >= tl.start && t < tl.end) {
      const b = drawTelop(ctx, p, tl, t);
      if (b && opts.collectBoxes) boxes.push(Object.assign({ id: tl.id }, b));
    }
  }
  ctx.restore();
  drawOverlayEffects(ctx, p, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return boxes;
}

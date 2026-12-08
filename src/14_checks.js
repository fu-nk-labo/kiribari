/* 14_checks.js — ショート動画の確認（長さの目安・テロップがセーフゾーンからはみ出していないか）
 *
 * はみ出しは「実際に描いた範囲」（フチ・影・帯・吹き出しのしっぽ込み）で、登場・退場・動き・
 * 手ブレなどのカメラの動きも含めて、表示中のコマを順に描いて確かめます。
 */

/** テロップを確かめる時刻。登場・退場の前後は1コマずつ、間は最大300か所 */
function telopSampleTimes(tl, fps) {
  const out = [], f = 1 / Math.max(1, fps), len = tl.end - tl.start;
  const edge = Math.min(0.7, len / 2);
  for (let t = tl.start; t < tl.start + edge; t += f) out.push(t);
  const midLen = len - edge * 2;
  if (midLen > 0) { const st = Math.max(0.1, midLen / 300); for (let t = tl.start + edge; t < tl.end - edge; t += st) out.push(t); }
  for (let t = Math.max(tl.start, tl.end - edge); t < tl.end - 1e-4; t += f) out.push(t);
  return out;
}

/** カメラの動き（手ブレ・ズームなど）をかけた後の外接範囲 */
function cameraBounds(p, cam, b) {
  const W = p.canvas.width, H = p.canvas.height;
  const rad = (cam.rot || 0) * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad), k = cam.scale || 1;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
    const ux = (x - W / 2) * k, uy = (y - H / 2) * k;
    const X = W / 2 + cam.dx + ux * cs - uy * sn, Y = H / 2 + cam.dy + ux * sn + uy * cs;
    x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
  }
  return { x0, y0, x1, y1 };
}

/** 範囲 b（px）が重なる「避ける理由」の一覧（理由の分かれていないセーフゾーンでは空） */
function zonesHit(p, b) {
  const a = SAFE_AREAS[p.canvas.safeArea], W = p.canvas.width, H = p.canvas.height, out = [];
  for (const z of (a && a.zones) || []) {
    if (b.x0 < z.r[2] * W && b.x1 > z.r[0] * W && b.y0 < z.r[3] * H && b.y1 > z.r[1] * H && !out.includes(z.kind)) out.push(z.kind);
  }
  return out;
}

/**
 * セーフゾーンからはみ出すテロップの一覧。ctx は測るための 2D コンテキスト（描いた絵は使いません）
 * 戻り値: [{ id, text, t, px, side, zones }]（px = いちばんはみ出したときの量、side = どちら側か、zones = 重なる理由 ZONE_KINDS のキー）
 */
function safeZoneIssues(p, ctx) {
  const sr = safeRect(p);
  if (!sr) return [];
  const W = p.canvas.width, H = p.canvas.height;
  const R = { x0: sr[0] * W, y0: sr[1] * H, x1: sr[2] * W, y1: sr[3] * H };
  const issues = [];
  for (const tl of p.telops) {
    let worst = null;
    for (const t of telopSampleTimes(tl, p.canvas.fps)) {
      ctx.save();
      let b;
      const cam = resolveTelop(p, tl).pinned ? { dx: 0, dy: 0, rot: 0, scale: 1 } : cameraAt(p, t);
      try { b = drawTelop(ctx, p, tl, t, undefined, cam); } finally { ctx.restore(); }
      if (!b) continue;
      if (b.flowing || b.free) { worst = null; break; }   // 流れるコメントと、飾りにした挿絵は対象外
      const c = cameraBounds(p, cam, b);
      const sides = { 左: R.x0 - c.x0, 右: c.x1 - R.x1, 上: R.y0 - c.y0, 下: c.y1 - R.y1 };
      for (const [side, px] of Object.entries(sides)) {
        if (px > 1 && (!worst || px > worst.px)) worst = { t, px, side, zones: zonesHit(p, c) };
      }
    }
    if (worst) issues.push({ id: tl.id, text: tl.text.replace(/\n/g, ' '), t: r3(worst.t), px: Math.round(worst.px), side: worst.side, zones: worst.zones });
  }
  return issues;
}

/** 長さについての一言（問題がなければ空文字） */
function lengthNote(p) {
  const d = projectDuration(p);
  if (!isPortrait916(p)) return '';
  if (d > 180) return `長さ ${fmtTime(d, 1)}：YouTube ショートの上限（3分）を超えています。`;
  if (d > 60) return `長さ ${fmtTime(d, 1)}：60秒を超えています（TikTok・リールは投稿できますが、短いほど最後まで見られやすくなります）。`;
  return '';
}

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
      const cam = cameraAt(p, t);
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

/** 画面いっぱいに置いた画像クリップ（注釈・図・商品などが写っていると、端がアプリの表示に隠れる） */
function deadZoneNotes(p) {
  if (!safeRect(p)) return [];
  const out = [];
  for (const l of layoutClips(p)) {
    const m = p.media.find(x => x.id === l.clip.media);
    if (m && m.kind === 'image' && l.clip.fit !== 'safe') {
      out.push({ id: l.clip.id, t: r3(l.start), text: `画像「${m.name}」（${fmtTime(l.start, 1)}〜）は画面いっぱいに置かれています。文字や大事な絵が写っていれば、合わせ方を「大事な画面」にしてください。` });
    }
  }
  return out;
}

/**
 * 文字（字幕・注釈）が、後から描く大事な挿絵の下に隠れていないか。テロップは並び順に描くので、後ろのものが上に来る
 * 戻り値: [{ id, t, text }]
 */
function hiddenTextIssues(p, ctx) {
  const out = [];
  const L = p.telops;
  for (let i = 0; i < L.length; i++) {
    const a = L[i];
    if (a.media) continue;
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j];
      if (!b.media || b.important === false) continue;
      const s = Math.max(a.start, b.start), e = Math.min(a.end, b.end);
      if (e - s < 0.1) continue;
      const t = s + Math.min(0.8, (e - s) / 2);
      const draw = tl => { ctx.save(); try { return drawTelop(ctx, p, tl, t, undefined, cameraAt(p, t)); } finally { ctx.restore(); } };
      const ba = draw(a), b0 = draw(b);
      if (!ba || !b0) continue;
      const bb = b0.vis || b0;   // 挿絵は見える範囲全体で比べる
      const ix = Math.min(ba.x1, bb.x1) - Math.max(ba.x0, bb.x0), iy = Math.min(ba.y1, bb.y1) - Math.max(ba.y0, bb.y0);
      if (ix > 0 && iy > 0 && ix * iy > 0.2 * (ba.x1 - ba.x0) * (ba.y1 - ba.y0)) {
        out.push({ id: a.id, t: r3(t), text: `${fmtTime(t, 1)}「${a.text.replace(/\s+/g, ' ').slice(0, 14)}」が挿絵「${b.text.slice(0, 12)}」の下に隠れています（位置を変えるか、テロップを後ろに並べてください）` });
        break;
      }
    }
  }
  return out;
}

/** 長さについての一言（問題がなければ空文字） */
function lengthNote(p) {
  const d = projectDuration(p);
  if (!isPortrait916(p)) return '';
  if (d > 180) return `長さ ${fmtTime(d, 1)}：YouTube ショートの上限（3分）を超えています。`;
  if (d > 60) return `長さ ${fmtTime(d, 1)}：60秒を超えています（TikTok・リールは投稿できますが、短いほど最後まで見られやすくなります）。`;
  return '';
}

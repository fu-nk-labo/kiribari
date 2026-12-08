/* 04_telop.js — テロップを1枚描く（文字・フチ・発光・立体・吹き出しの形・飾り・アニメーション） */

const NO_LINE_START = '、。，．,.!?！？）」』】〉》〕ーぁぃぅぇぉっゃゅょァィゥェォッャュョ…';

/** 幅 maxW に収まるように折り返す。日本語は1文字単位、英語はなるべく空白で */
function wrapText(ctx, text, maxW) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    if (ctx.measureText(raw).width <= maxW) { out.push(raw); continue; }
    let line = '';
    for (const ch of Array.from(raw)) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW && !NO_LINE_START.includes(ch)) {
        const sp = line.lastIndexOf(' ');
        if (sp > 0 && /[A-Za-z0-9]/.test(ch)) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; }
        else { out.push(line); line = ch; }
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/* ---------- 縦書き ---------- */
const V_ROTATE = 'ー－―—〜～…‥（）()「」『』【】〔〕［］[]〈〉《》<>＝=→←-~';   // 横に寝かせて書く文字
const V_SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';                    // 右上に寄せる小さい字
const V_PUNCT = '、。，．,.';                                                   // 右上に置く句読点

/** 縦書きの行（列）に分ける。1列は maxChars 文字まで。行頭に来ない文字は前の列にぶら下げる */
function wrapVertical(text, maxChars) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const a = Array.from(raw);
    if (!a.length) { out.push(''); continue; }
    let col = [];
    for (const ch of a) {
      if (col.length >= maxChars && !NO_LINE_START.includes(ch)) { out.push(col.join('')); col = []; }
      col.push(ch);
    }
    out.push(col.join(''));
  }
  return out;
}

/**
 * 文字の中の {言葉} は強調（スタイルの hiColor で塗る）。例: "まずは{玉ねぎ}を"
 * 戻り値 { plain: 印を取った文字, hi: 1文字ずつ強調するかどうか }
 */
function parseMarks(text) {
  const hi = [];
  let plain = '', on = false;
  for (const ch of Array.from(String(text))) {
    if (ch === '{') { on = true; continue; }
    if (ch === '}') { on = false; continue; }
    plain += ch; hi.push(on);
  }
  return { plain, hi };
}
const stripMarks = text => String(text).replace(/[{}]/g, '');
/** 折り返した各行が、印を取った文字の何文字目から始まるか（改行・折り返しで消えた空白は飛ばす） */
function lineStarts(plain, lines) {
  const a = Array.from(plain);
  let i = 0;
  return lines.map(l => {
    const c = Array.from(l);
    while (i < a.length && c.length && a[i] !== c[0]) i++;
    const st = i; i += c.length; return st;
  });
}

/** 縦書きで1列を書く。x = 列の中心、y0 = 列の上端、op = 'fillText' か 'strokeText' */
function drawVerticalRun(ctx, op, line, x, y0, charH, size) {
  Array.from(line).forEach((ch, i) => {
    const cy = y0 + charH * (i + 0.5);
    if (V_ROTATE.includes(ch)) { ctx.save(); ctx.translate(x, cy); ctx.rotate(Math.PI / 2); ctx[op](ch, 0, 0); ctx.restore(); }
    else if (V_PUNCT.includes(ch)) ctx[op](ch, x + size * 0.55, cy - size * 0.55);
    else if (V_SMALL.includes(ch)) ctx[op](ch, x + size * 0.1, cy - size * 0.1);
    else ctx[op](ch, x, cy);
  });
}

/** 形が文字のかたまりよりどれだけ大きく描かれるか（[横の倍率, 縦の倍率]）。セーフゾーンの計算に使う */
const SHAPE_SPREAD = { oval: [1.24, 1.36], cloud: [1.36, 1.58], thought: [1.36, 1.58], shout: [1.86, 2.25] };

/** テロップの時刻 t での動きの状態 */
function telopMotion(telop, st, t) {
  const s = { alpha: 1, scale: 1, sx: 1, sy: 1, dx: 0, dy: 0, dxPx: 0, dyPx: 0, rot: 0, reveal: 1, wipe: 1, blur: 0, shake: 0, hue: null, flow: null, karaoke: null };
  const len = telop.end - telop.start;
  const lt = t - telop.start;
  const aIn = ANIMATIONS[st.animIn] || ANIMATIONS.none;
  const aOut = ANIMATIONS[st.animOut] || ANIMATIONS.none;
  const base = isNum(telop.animDuration) ? telop.animDuration : 0.35;
  const dIn = Math.min(aIn.slow ? Math.max(base, Math.min(len * 0.6, Array.from(stripMarks(telop.text)).length * 0.06)) : base, len / 2);
  const dOut = Math.min(base, len / 2);
  if (dIn > 0 && lt < dIn) aIn.apply(s, clamp(lt / dIn, 0, 1));
  if (dOut > 0 && len - lt < dOut) aOut.apply(s, clamp((len - lt) / dOut, 0, 1));
  const seed = strSeed(telop.id || telop.text);
  (LOOPS[st.loop] || LOOPS.none).apply(s, lt, seed % 1000, len);
  if (s.shake > 0) { s.dxPx += noise1(lt * 40, seed) * 22 * s.shake; s.dyPx += noise1(lt * 40, seed + 5) * 22 * s.shake; }
  return s;
}

function textFill(ctx, st, s, x0, y0, w, h) {
  if (s.hue != null) {
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(s.hue + i * 60) % 360},100%,60%)`);
    return g;
  }
  if (st.gradient && st.gradient.length >= 2) {
    const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
    st.gradient.forEach((c, i) => g.addColorStop(i / (st.gradient.length - 1), c));
    return g;
  }
  return st.color;
}

/**
 * テロップを描く。ctx はプロジェクトの座標（幅 W × 高さ H）で描ける状態にしておく。
 * 戻り値: 描いた範囲（エディタで選択枠を出すため）
 */
function drawTelop(ctx, p, telop, t, kOverride, cam, imageFor) {
  const W = p.canvas.width, H = p.canvas.height, k = kOverride || Math.min(W, H) / 1080;
  const st = resolveTelop(p, telop);
  if (st.pinned) cam = null;   // 固定タイトルなど: 画面の揺れ・ズームを受けない
  const s = telopMotion(telop, st, t);
  if (s.alpha <= 0.003) return null;

  const size = st.size * k;
  ctx.save();
  ctx.font = `${st.italic ? 'italic ' : ''}${st.weight} ${size}px ${st.font}`;
  const flowing = s.flow != null;
  const vert = !!st.vertical && !flowing;
  if ('letterSpacing' in ctx) ctx.letterSpacing = vert ? '0px' : (st.letterSpacing * k) + 'px';
  ctx.textBaseline = 'middle';
  const pad = st.shape === 'none' ? 0 : st.padding * k;
  // 挿絵（画像を重ねる）: telop.media に画像素材。important が false のもの（飾り）だけはセーフゾーンの外に出してよい
  const isImg = !!telop.media;
  const imgMedia = isImg ? p.media.find(m => m.id === telop.media) : null;
  // セーフゾーンは目安。決まった位置（position）で置くものだけその中に収め、自分で動かした位置（x・y）はそのまま使う
  const custom = isNum(telop.x) && isNum(telop.y);
  const guarded = (!isImg || telop.important !== false) && !custom;
  const sr = guarded ? safeRect(p) : null;
  const A = sr ? { x0: sr[0] * W, y0: sr[1] * H, x1: sr[2] * W, y1: sr[3] * H } : { x0: 0, y0: 0, x1: W, y1: H };
  const A0 = Object.assign({}, A);   // 折り返しはカメラの動きに関係なく決める（ズーム中に改行が変わらないように）
  if (sr && cam && (cam.dx || cam.dy || cam.rot || cam.scale !== 1)) {
    // 手ブレ・ズームなどで画面ごと動くときも、動いた後にセーフゾーンへ収まるよう範囲を内側へ
    const sk = Math.max(1e-3, cam.scale), r = Math.abs(Math.sin((cam.rot || 0) * Math.PI / 180));
    // 回転で横（縦）にずれる分。画面ごとのずれ（dx・dy）の分も足し、少し余裕を持たせる
    const mx = r * (Math.max(Math.abs(A.y0 - H / 2), Math.abs(A.y1 - H / 2)) + Math.abs(cam.dy)) * 1.05 + 1;
    const my = r * (Math.max(Math.abs(A.x0 - W / 2), Math.abs(A.x1 - W / 2)) + Math.abs(cam.dx)) * 1.05 + 1;
    A.x0 = W / 2 + (A.x0 - W / 2 - cam.dx + mx) / sk; A.x1 = W / 2 + (A.x1 - W / 2 - cam.dx - mx) / sk;
    A.y0 = H / 2 + (A.y0 - H / 2 - cam.dy + my) / sk; A.y1 = H / 2 + (A.y1 - H / 2 - cam.dy - my) / sk;
    if (A.x1 - A.x0 < 40) A.x0 = A.x1 = (A.x0 + A.x1) / 2;
    if (A.y1 - A.y0 < 40) A.y0 = A.y1 = (A.y0 + A.y1) / 2;
  }
  const bold = st.bold || 0;   // 文字を太く見せる（文字と同じ色の線で縁取る）
  const edge = (Math.max((st.strokeWidth + bold) / 2, 0) + st.outerStrokeWidth + (st.borderWidth || 0) + (st.glow ? st.glowSize * 0.3 : 0)) * k;
  const spread = SHAPE_SPREAD[st.shape] || [1, 1];
  const tailH = st.tail !== 'none' && st.shape !== 'none' ? size * 0.9 : 0;
  const tailSide = (st.tail === 'left' || st.tail === 'right') && st.shape !== 'none' ? 34 * k : 0;
  const marks = parseMarks(telop.text), plain = marks.plain;
  const total = Array.from(plain.replace(/\r?\n/g, '')).length;
  const lh = size * st.lineHeight;          // 横書き: 行の高さ ／ 縦書き: 列の幅
  const charH = size * 1.04 + st.letterSpacing * k;   // 縦書きの1文字の高さ
  let full;
  if (isImg) full = [];
  else if (vert) {
    const maxH = ((sr ? (A0.y1 - A0.y0) : H * 0.9) - tailH) / spread[1] - pad * 2 - edge * 2;
    full = wrapVertical(plain, Math.max(1, Math.floor(maxH / charH)));
  } else {
    const maxW = flowing ? 1e9 : ((sr ? (A0.x1 - A0.x0) : W * 0.9) - tailSide * 2) / spread[0] - pad * 2 - edge * 2;
    // 固定タイトルは書いた改行だけで分け、入らなければ縮める（「る」だけの行ができないように）
    full = st.pinned ? plain.split(/\r?\n/) : wrapText(ctx, plain, maxW);
  }
  const starts = lineStarts(plain, full);
  let lines = full;
  if (s.reveal < 1) {
    let left = Math.floor(total * s.reveal + 1e-6);
    lines = lines.map(l => { const a = Array.from(l); const take = a.slice(0, Math.max(0, left)); left -= a.length; return take.join(''); });
  }
  const widths = vert ? full.map(() => lh) : full.map(l => ctx.measureText(l).width);
  // 挿絵の大きさ: 幅 = 画面の幅 × imgW、高さは画像の縦横比から
  const imgRatio = imgMedia && imgMedia.width && imgMedia.height ? imgMedia.height / imgMedia.width : 1;
  const bw = isImg ? W * (isNum(telop.imgW) ? telop.imgW : 0.5) : vert ? lh * full.length : Math.max(1, ...widths);
  const bh = isImg ? bw * imgRatio : vert ? charH * Math.max(1, ...full.map(l => Array.from(l).length)) : lh * full.length;

  const pos = POSITIONS[st.position] || POSITIONS.bottom;
  const align = st.align || pos.align || 'center';
  // 決まった位置は、セーフゾーンがあればその中の割合として置く
  const ax = custom ? telop.x * W : sr ? lerp(A.x0, A.x1, pos.x) : pos.x * W;
  const ay = custom ? telop.y * H : sr ? lerp(A.y0, A.y1, pos.y) : pos.y * H;
  // かたまりの中心
  let cx = align === 'left' ? ax + bw / 2 + pad : align === 'right' ? ax - bw / 2 - pad : ax;
  let cy = ay;
  // 見える範囲の半分（形の広がり・フチ・横向きのしっぽ込み）
  const halfW = (bw / 2 + pad) * spread[0] + edge + tailSide + (st.shape === 'tag' ? 20 * k : st.shape === 'ribbon' ? (bh + pad * 2) * 0.72 : st.shape === 'frame' ? 9 * k : 0);
  const halfH = (bh / 2 + pad) * spread[1] + edge + (st.shape === 'frame' ? 9 * k : 0);
  if (!sr && !custom) cy = clamp(cy, H * 0.03 + halfH + tailH / 2, H * 0.97 - halfH - tailH / 2);
  if (flowing) cx = lerp(A.x1 + halfW + 20 * k, A.x0 - halfW - 20 * k, s.flow);
  cx += s.dx * W + s.dxPx * k; cy += s.dy * H + s.dyPx * k;
  // 実際に見える範囲（拡大・回転・しっぽ込み）の半分の大きさ
  const rad = ((st.rotate || 0) + s.rot) * Math.PI / 180, ca = Math.abs(Math.cos(rad)), sa = Math.abs(Math.sin(rad));
  const extent = () => {
    const hw = halfW * s.scale * s.sx, hh = halfH * s.scale * s.sy;
    return { ex: ca * hw + sa * hh, ey: sa * hw + ca * hh,
      tb: (st.tail.startsWith('bottom') ? tailH : 0) * s.scale * s.sy, tt: (st.tail.startsWith('top') ? tailH : 0) * s.scale * s.sy };
  };
  let E = extent();
  // 挿絵の「大事な部分」（顔など）だけを内側に収める。体や背景は端・ボタンの下にかかってもよい
  const kr = isImg && sr ? keepRect(telop) : null;
  let KB = null;
  if (kr) {
    // 大事な部分を、拡大・回転したあとの画面上の範囲（中心からのずれ）で測る。画像の縁に接する側はフチや形の広がりも含める
    const lx0 = kr[0] <= 0 ? -halfW : -bw / 2 + kr[0] * bw, lx1 = kr[2] >= 1 ? halfW : -bw / 2 + kr[2] * bw;
    const ly0 = kr[1] <= 0 ? -halfH - (st.tail.startsWith('top') ? tailH : 0) : -bh / 2 + kr[1] * bh;
    const ly1 = kr[3] >= 1 ? halfH + (st.tail.startsWith('bottom') ? tailH : 0) : -bh / 2 + kr[3] * bh;
    const cs = Math.cos(rad), sn = Math.sin(rad);
    const measure = () => {
      const gx = s.scale * s.sx, gy = s.scale * s.sy;
      const o = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const [x, y] of [[lx0, ly0], [lx1, ly0], [lx0, ly1], [lx1, ly1]]) {
        const X = x * gx * cs - y * gy * sn, Y = x * gx * sn + y * gy * cs;
        o.x0 = Math.min(o.x0, X); o.x1 = Math.max(o.x1, X); o.y0 = Math.min(o.y0, Y); o.y1 = Math.max(o.y1, Y);
      }
      return o;
    };
    let o = measure();
    const fit = Math.min(1, (A.x1 - A.x0) / Math.max(1e-6, o.x1 - o.x0), (A.y1 - A.y0) / Math.max(1e-6, o.y1 - o.y0));
    if (fit < 1) { s.scale *= fit * 0.999; o = measure(); E = extent(); }
    cx = clamp(cx, A.x0 - o.x0, A.x1 - o.x1);
    cy = clamp(cy, A.y0 - o.y0, A.y1 - o.y1);
    KB = { x0: cx + o.x0, y0: cy + o.y0, x1: cx + o.x1, y1: cy + o.y1 };
  } else if (sr && !flowing) {
    // セーフゾーンの中に、登場・退場・動きのどのコマでも収める（入りきらないときだけ少し縮める）
    const fit = Math.min(1, (A.x1 - A.x0) / (2 * E.ex), (A.y1 - A.y0) / (2 * E.ey + E.tb + E.tt));
    if (fit < 1) { s.scale *= fit * 0.999; E = extent(); }
    cx = clamp(cx, A.x0 + E.ex, A.x1 - E.ex);
    cy = clamp(cy, A.y0 + E.ey + E.tt, A.y1 - E.ey - E.tb);
  } else if (sr) cy = clamp(cy, A.y0 + E.ey + E.tt, A.y1 - E.ey - E.tb);
  if (sr && flowing) { ctx.beginPath(); ctx.rect(A.x0, A.y0, A.x1 - A.x0, A.y1 - A.y0); ctx.clip(); }

  ctx.globalAlpha *= s.alpha;
  ctx.translate(cx, cy);
  ctx.rotate(((st.rotate || 0) + s.rot) * Math.PI / 180);
  ctx.scale(s.scale * s.sx, s.scale * s.sy);
  if (s.blur > 0.5) ctx.filter = `${ctx.filter && ctx.filter !== 'none' ? ctx.filter + ' ' : ''}blur(${s.blur * k}px)`;

  const box = { x: -bw / 2 - pad, y: -bh / 2 - pad, w: bw + pad * 2, h: bh + pad * 2 };
  const seed = strSeed(telop.id || telop.text);
  const lt = t - telop.start;

  if (st.deco !== 'none') drawDeco(ctx, st, box, lt, k, seed, 'back');
  // 横帯は画面の端から端まで（セーフゾーンがあればその幅まで）。ローカル座標に直して渡す
  const bsx = s.scale * s.sx || 1;
  const band = sr ? [(A.x0 - cx) / bsx, (A.x1 - cx) / bsx] : [(-10 - cx) / bsx, (W + 10 - cx) / bsx];
  if (st.shape !== 'none') drawShape(ctx, st, box, k, band);

  if (s.wipe < 1) { ctx.beginPath(); ctx.rect(box.x - 200 * k, box.y - 400 * k, (box.w + 200 * k) * s.wipe + 200 * k, box.h + 800 * k); ctx.clip(); }

  if (isImg) {
    const v = imageFor ? imageFor(telop.media) : null;
    ctx.save();
    if (st.shadow && st.shadowBlur > 0) { ctx.shadowColor = st.shadow; ctx.shadowBlur = st.shadowBlur * k; ctx.shadowOffsetX = st.shadowX * k; ctx.shadowOffsetY = st.shadowY * k; }
    if (v && v.el) ctx.drawImage(v.el, -bw / 2, -bh / 2, bw, bh);
    else { ctx.fillStyle = 'rgba(120,120,130,0.6)'; ctx.fillRect(-bw / 2, -bh / 2, bw, bh); }
    ctx.restore();
    if (st.shape === 'none' && st.border && st.borderWidth) { ctx.lineWidth = st.borderWidth * k; ctx.strokeStyle = st.border; ctx.strokeRect(-bw / 2, -bh / 2, bw, bh); }
  }
  // 横書き: 行の左端 ／ 縦書き: 列の中心（右の列から書く）
  const lineX = (i) => vert ? bw / 2 - lh * (i + 0.5) : align === 'left' ? -bw / 2 : align === 'right' ? bw / 2 - widths[i] : -widths[i] / 2;
  const T = (op, str, x, y) => vert ? drawVerticalRun(ctx, op, str, x, y, charH, size) : ctx[op](str, x, y);
  ctx.textAlign = vert ? 'center' : 'left';
  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  const fill = textFill(ctx, st, s, -bw / 2, -bh / 2, bw, bh);
  const passes = [];
  if (st.glitch) {
    const g = noise1(lt * 12, seed) * 6 * k + 3 * k;
    passes.push({ dx: -g, color: 'rgba(0,255,255,0.85)' }, { dx: g, color: 'rgba(255,0,80,0.85)' });
  }
  let karaLeft = s.karaoke != null ? Math.floor(total * s.karaoke + 1e-6) : 0;
  lines.forEach((line, i) => {
    const karaHere = Math.min(Array.from(line).length, Math.max(0, karaLeft));
    karaLeft -= Array.from(line).length;
    if (!line) return;
    const x = lineX(i), y = vert ? -bh / 2 : -bh / 2 + lh * (i + 0.5);
    if (st.depth) {
      ctx.fillStyle = st.depth;
      const n = Math.max(1, Math.round(st.depthSize * k));
      for (let d = n; d >= 1; d--) { T('fillText', line, x + d * 0.7, y + d); if (st.stroke && st.strokeWidth) { ctx.lineWidth = (st.strokeWidth + bold) * k; ctx.strokeStyle = st.depth; T('strokeText', line, x + d * 0.7, y + d); } }
    }
    if (st.shadow && st.shadowBlur === 0 && (st.shadowX || st.shadowY)) {
      ctx.fillStyle = st.shadow; ctx.strokeStyle = st.shadow; ctx.lineWidth = (st.strokeWidth + st.outerStrokeWidth * 2 + bold) * k;
      const sx = st.shadowX * k, sy = st.shadowY * k;
      if (ctx.lineWidth > 0) T('strokeText', line, x + sx, y + sy);
      T('fillText', line, x + sx, y + sy);
    }
    if (st.outerStroke && st.outerStrokeWidth) {
      ctx.lineWidth = (st.strokeWidth + st.outerStrokeWidth * 2 + bold) * k; ctx.strokeStyle = st.outerStroke; T('strokeText', line, x, y);
    }
    if (st.glow) {
      ctx.save(); ctx.shadowColor = st.glow; ctx.shadowBlur = st.glowSize * k;
      ctx.fillStyle = st.glow; T('fillText', line, x, y); T('fillText', line, x, y); ctx.restore();
    }
    if (st.stroke && st.strokeWidth) { ctx.lineWidth = (st.strokeWidth + bold) * k; ctx.strokeStyle = st.stroke; T('strokeText', line, x, y); }
    for (const ps of passes) { ctx.fillStyle = ps.color; T('fillText', line, x + ps.dx, y); }
    // 強調する文字（{言葉}）のまとまり [始め, 終わり)（この行の中の位置）
    const chars = Array.from(line), runs = [];
    for (let j = 0; j < chars.length; j++) {
      if (!marks.hi[starts[i] + j]) continue;
      if (runs.length && runs[runs.length - 1][1] === j) runs[runs.length - 1][1] = j + 1; else runs.push([j, j + 1]);
    }
    const paint = (color, str, px, py) => {
      // 太くする線 → 塗り。影は最初の1回（太くする線か塗り）だけに付ける
      if (bold) { ctx.lineWidth = bold * k; ctx.strokeStyle = color; T('strokeText', str, px, py); ctx.shadowColor = 'rgba(0,0,0,0)'; }
      ctx.fillStyle = color; T('fillText', str, px, py);
    };
    ctx.save();
    if (st.shadow && st.shadowBlur > 0) { ctx.shadowColor = st.shadow; ctx.shadowBlur = st.shadowBlur * k; ctx.shadowOffsetX = st.shadowX * k; ctx.shadowOffsetY = st.shadowY * k; }
    paint(fill, line, x, y);
    ctx.restore();
    for (const [a, b] of runs) {
      const seg = chars.slice(a, b).join('');
      if (vert) paint(st.hiColor || '#ffe500', seg, x, y + charH * a);
      else paint(st.hiColor || '#ffe500', seg, x + ctx.measureText(chars.slice(0, a).join('')).width, y);
    }
    if (s.karaoke != null && karaHere > 0) {
      // カラオケ: 読み上げ済みの部分を差し色で塗る
      ctx.save(); ctx.beginPath();
      if (vert) ctx.rect(x - lh, y - 20 * k, lh * 2, charH * karaHere + 20 * k);
      else ctx.rect(x - 20 * k, y - lh, ctx.measureText(Array.from(line).slice(0, karaHere).join('')).width + 20 * k, lh * 2);
      ctx.clip();
      if (st.stroke && st.strokeWidth) { ctx.lineWidth = st.strokeWidth * k; ctx.strokeStyle = st.stroke; T('strokeText', line, x, y); }
      ctx.fillStyle = st.accent || '#ffe500'; T('fillText', line, x, y); ctx.restore();
    }
    if (st.glitch && !vert && hash01(Math.floor(lt * 10), seed) < 0.3) {
      const sliceY = y + (hash01(Math.floor(lt * 10), seed + 1) - 0.5) * lh * 0.6, sh = lh * 0.15;
      ctx.save(); ctx.beginPath(); ctx.rect(x - 50 * k, sliceY, widths[i] + 100 * k, sh); ctx.clip();
      ctx.fillStyle = fill; T('fillText', line, x + 14 * k, y); ctx.restore();
    }
  });
  if (st.deco !== 'none') drawDeco(ctx, st, box, lt, k, seed, 'front');
  ctx.restore();
  const isBand = st.shape === 'band' && !flowing;
  const vis = { x0: isBand ? Math.min(cx - E.ex, cx + band[0] * bsx) : cx - E.ex, y0: cy - E.ey - E.tt,
    x1: isBand ? Math.max(cx + E.ex, cx + band[1] * bsx) : cx + E.ex, y1: cy + E.ey + E.tb };
  // x0〜y1 はセーフゾーンに収める範囲（大事な部分を決めた挿絵ではその部分）、vis は実際に見える範囲全体
  return Object.assign({ cx, cy, w: box.w, h: box.h, flowing, free: !guarded, keep: !!KB, vis }, KB || vis);
}

/* ---------- 形（箱・帯・吹き出しなど） ---------- */

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** しっぽの先の点と、付け根の2点 */
function tailPoints(b, tail, k, len = 1) {
  const L = 46 * k * len, Wd = Math.min(36 * k, b.w * 0.2);
  const cxl = b.x + b.w * 0.22, cxr = b.x + b.w * 0.78, cxm = b.x + b.w / 2;
  switch (tail) {
    case 'bottom-left': return [[cxl - Wd / 2, b.y + b.h - 1], [cxl - Wd * 1.6, b.y + b.h + L], [cxl + Wd / 2, b.y + b.h - 1]];
    case 'bottom': return [[cxm - Wd / 2, b.y + b.h - 1], [cxm, b.y + b.h + L], [cxm + Wd / 2, b.y + b.h - 1]];
    case 'bottom-right': return [[cxr - Wd / 2, b.y + b.h - 1], [cxr + Wd * 1.6, b.y + b.h + L], [cxr + Wd / 2, b.y + b.h - 1]];
    case 'top-left': return [[cxl - Wd / 2, b.y + 1], [cxl - Wd * 1.6, b.y - L], [cxl + Wd / 2, b.y + 1]];
    case 'top': return [[cxm - Wd / 2, b.y + 1], [cxm, b.y - L], [cxm + Wd / 2, b.y + 1]];
    case 'top-right': return [[cxr - Wd / 2, b.y + 1], [cxr + Wd * 1.6, b.y - L], [cxr + Wd / 2, b.y + 1]];
    case 'left': { const cy = b.y + b.h * 0.6; return [[b.x + 1, cy - Wd / 2], [b.x - L * 0.7, cy + Wd * 0.3], [b.x + 1, cy + Wd / 2]]; }
    case 'right': { const cy = b.y + b.h * 0.6; return [[b.x + b.w - 1, cy - Wd / 2], [b.x + b.w + L * 0.7, cy + Wd * 0.3], [b.x + b.w - 1, cy + Wd / 2]]; }
  }
  return null;
}

function finishShape(ctx, st, k) {
  if (st.fill) { ctx.fillStyle = st.fill; ctx.fill(); }
  if (st.border && st.borderWidth) {
    ctx.lineWidth = st.borderWidth * k; ctx.strokeStyle = st.border; ctx.lineJoin = 'round';
    if (st.dashed) ctx.setLineDash([12 * k, 9 * k]);
    ctx.stroke(); ctx.setLineDash([]);
  }
}

function drawShape(ctx, st, b, k, band) {
  ctx.save();
  const r = st.radius * k;
  switch (st.shape) {
    case 'box': ctx.beginPath(); roundRectPath(ctx, b.x, b.y, b.w, b.h, r); finishShape(ctx, st, k); break;
    case 'pill': ctx.beginPath(); roundRectPath(ctx, b.x, b.y, b.w, b.h, b.h / 2); finishShape(ctx, st, k); break;
    case 'band': {
      ctx.beginPath(); ctx.rect(band[0], b.y, band[1] - band[0], b.h); finishShape(ctx, st, k);
      if (st.accent) { ctx.fillStyle = st.accent; ctx.fillRect(band[0], b.y, band[1] - band[0], 5 * k); }
      break;
    }
    case 'tag': {
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + b.w + 20 * k, b.y); ctx.lineTo(b.x + b.w, b.y + b.h); ctx.lineTo(b.x, b.y + b.h); ctx.closePath();
      finishShape(ctx, st, k);
      if (st.accent) { ctx.fillStyle = st.accent; ctx.fillRect(b.x - 12 * k, b.y, 10 * k, b.h); }
      break;
    }
    case 'frame': {
      ctx.lineWidth = st.borderWidth * k; ctx.strokeStyle = st.border || '#fff';
      if (st.fill) { ctx.fillStyle = st.fill; ctx.fillRect(b.x, b.y, b.w, b.h); }
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      const g = 9 * k; ctx.lineWidth = Math.max(1, st.borderWidth * k * 0.5);
      ctx.strokeRect(b.x - g, b.y - g, b.w + g * 2, b.h + g * 2);
      break;
    }
    case 'marker': {
      ctx.beginPath(); const mh = b.h * 0.42;
      ctx.moveTo(b.x - 6 * k, b.y + b.h - mh * 0.9); ctx.lineTo(b.x + b.w + 6 * k, b.y + b.h - mh); ctx.lineTo(b.x + b.w + 2 * k, b.y + b.h - 2 * k); ctx.lineTo(b.x - 2 * k, b.y + b.h); ctx.closePath();
      ctx.fillStyle = st.fill || 'rgba(255,236,0,0.9)'; ctx.fill();
      break;
    }
    case 'ribbon': {
      const e = b.h * 0.45, d = b.h * 0.18;
      ctx.fillStyle = shade(st.fill || '#d6264f', -0.35);
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? b.x : b.x + b.w;
        ctx.beginPath(); ctx.moveTo(x0, b.y + d); ctx.lineTo(x0 + side * e * 1.6, b.y + d); ctx.lineTo(x0 + side * e, b.y + d + b.h / 2); ctx.lineTo(x0 + side * e * 1.6, b.y + d + b.h); ctx.lineTo(x0, b.y + d + b.h); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); finishShape(ctx, st, k);
      break;
    }
    case 'sticky': {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 14 * k; ctx.shadowOffsetY = 6 * k;
      ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.fillStyle = st.fill || '#fff59d'; ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(b.x + b.w * 0.35, b.y - 12 * k, b.w * 0.3, 24 * k);
      break;
    }
    case 'stripes': {
      ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.fillStyle = st.fill || '#ffd400'; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = '#111';
      const sw = 22 * k, bh = 12 * k;
      for (const yy of [b.y, b.y + b.h - bh]) for (let x = b.x - b.h; x < b.x + b.w + sw; x += sw * 2) {
        ctx.beginPath(); ctx.moveTo(x, yy + bh); ctx.lineTo(x + sw, yy + bh); ctx.lineTo(x + sw + bh, yy); ctx.lineTo(x + bh, yy); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'bubble': case 'chat': {
      const tp = tailPoints(b, st.tail, k, st.shape === 'chat' ? 0.45 : 1);
      ctx.beginPath(); roundRectPath(ctx, b.x, b.y, b.w, b.h, st.shape === 'chat' ? Math.min(b.h / 2, 30 * k) : Math.max(r, 24 * k));
      if (tp) { ctx.moveTo(tp[0][0], tp[0][1]); ctx.lineTo(tp[1][0], tp[1][1]); ctx.lineTo(tp[2][0], tp[2][1]); }
      finishWithTail(ctx, st, k, () => { ctx.beginPath(); roundRectPath(ctx, b.x, b.y, b.w, b.h, st.shape === 'chat' ? Math.min(b.h / 2, 30 * k) : Math.max(r, 24 * k)); }, tp);
      break;
    }
    case 'oval': {
      const tp = tailPoints({ x: b.x + b.w * 0.1, y: b.y + b.h * 0.05, w: b.w * 0.8, h: b.h * 0.9 }, st.tail, k);
      const path = () => { ctx.beginPath(); ctx.ellipse(0, 0, b.w * 0.62, b.h * 0.68, 0, 0, Math.PI * 2); };
      finishWithTail(ctx, st, k, path, tp);
      break;
    }
    case 'cloud': case 'thought': {
      const rx = b.w * 0.6, ry = b.h * 0.7, n = Math.max(8, Math.round((rx + ry) / (34 * k)));
      const path = () => {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
          const x0 = Math.cos(a0) * rx, y0 = Math.sin(a0) * ry, x1 = Math.cos(a1) * rx, y1 = Math.sin(a1) * ry;
          if (i === 0) ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(Math.cos(am) * rx * 1.25, Math.sin(am) * ry * 1.25, x1, y1);
        }
        ctx.closePath();
      };
      path(); finishShape(ctx, st, k);
      if (st.shape === 'thought' && st.tail !== 'none') {
        const tp = tailPoints(b, st.tail, k, 1.6);
        if (tp) {
          const [bx, by] = [(tp[0][0] + tp[2][0]) / 2, (tp[0][1] + tp[2][1]) / 2];
          [[0.45, 13], [0.75, 9], [1.0, 6]].forEach(([f, rr]) => {
            ctx.beginPath(); ctx.arc(lerp(bx, tp[1][0], f), lerp(by, tp[1][1], f) + (by > 0 ? 18 * k : -18 * k), rr * k, 0, Math.PI * 2); finishShape(ctx, st, k);
          });
        }
      }
      break;
    }
    case 'shout': {
      const rx = b.w * 0.62, ry = b.h * 0.75, n = 22;
      ctx.beginPath();
      for (let i = 0; i <= n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2, o = i % 2 ? 1 : 1.28 + hash01(i, 77) * 0.22;
        const x = Math.cos(a) * rx * o, y = Math.sin(a) * ry * o;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath(); finishShape(ctx, st, k);
      break;
    }
  }
  ctx.restore();
}

/** しっぽ付きの形: 枠線がしっぽとの境目に出ないように描く */
function finishWithTail(ctx, st, k, bodyPath, tp) {
  const tailPath = () => { ctx.beginPath(); ctx.moveTo(tp[0][0], tp[0][1]); ctx.lineTo(tp[1][0], tp[1][1]); ctx.lineTo(tp[2][0], tp[2][1]); ctx.closePath(); };
  if (st.border && st.borderWidth) {
    ctx.lineWidth = st.borderWidth * k * 2; ctx.strokeStyle = st.border; ctx.lineJoin = 'round';
    if (st.dashed) ctx.setLineDash([12 * k, 9 * k]);
    bodyPath(); ctx.stroke(); if (tp) { tailPath(); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  ctx.fillStyle = st.fill || '#fff';
  bodyPath(); ctx.fill(); if (tp) { tailPath(); ctx.fill(); }
}

/** 色を明るく(+)・暗く(-)する（#rrggbb のときだけ。ほかはそのまま） */
function shade(color, f) {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  const ch = v => clamp(Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f), 0, 255);
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/* ---------- 飾り（キラキラ・炎・ハートなど） ---------- */

function starPath(ctx, x, y, r, inner = 0.28, points = 4) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * inner : r;
    i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}
function heartPath(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.35);
  ctx.bezierCurveTo(x - r * 1.2, y - r * 0.4, x - r * 0.5, y - r * 1.2, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.5, y - r * 1.2, x + r * 1.2, y - r * 0.4, x, y + r * 0.35);
  ctx.closePath();
}

function drawDeco(ctx, st, b, lt, k, seed, layer) {
  const col = st.decoColor || '#ffffff';
  ctx.save();
  ctx.filter = 'none';
  switch (st.deco) {
    case 'sparkle': {
      if (layer !== 'front') break;
      for (let i = 0; i < 14; i++) {
        const ph = hash01(i, seed) * 10, per = 0.9 + hash01(i, seed + 1) * 0.8;
        const life = ((lt + ph) % per) / per;
        const tw = Math.sin(life * Math.PI);
        const x = b.x + hash01(i, seed + 2, Math.floor((lt + ph) / per)) * b.w;
        const y = b.y + hash01(i, seed + 3, Math.floor((lt + ph) / per)) * b.h;
        ctx.globalAlpha = tw; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 12 * k;
        starPath(ctx, x, y, (8 + hash01(i, seed + 4) * 16) * k * tw); ctx.fill();
      }
      break;
    }
    case 'fire': {
      if (layer !== 'back') break;
      ctx.globalCompositeOperation = 'lighter';
      const n = 46;
      for (let i = 0; i < n; i++) {
        const per = 0.6 + hash01(i, seed) * 0.6, ph = hash01(i, seed + 1) * per;
        const life = ((lt + ph) % per) / per;
        const x = b.x + hash01(i, seed + 2, Math.floor((lt + ph) / per)) * b.w + Math.sin(lt * 8 + i) * 6 * k;
        const y = b.y + b.h * 0.9 - life * (b.h * 1.3 + 60 * k);
        const r = (24 + hash01(i, seed + 3) * 26) * k * (1 - life * 0.7);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,${Math.round(230 - life * 180)},80,${0.55 * (1 - life)})`);
        g.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'hearts': case 'notes': {
      if (layer !== 'front') break;
      for (let i = 0; i < 10; i++) {
        const per = 1.6 + hash01(i, seed) * 1.2, ph = hash01(i, seed + 1) * per;
        const life = ((lt + ph) % per) / per, cyc = Math.floor((lt + ph) / per);
        const side = hash01(i, seed + 2, cyc) < 0.5 ? -1 : 1;
        const x = (side < 0 ? b.x - 20 * k : b.x + b.w + 20 * k) + side * hash01(i, seed + 3, cyc) * 60 * k + Math.sin(life * 6 + i) * 10 * k;
        const y = b.y + b.h - life * (b.h + 120 * k);
        const r = (14 + hash01(i, seed + 4) * 12) * k;
        ctx.globalAlpha = Math.sin(life * Math.PI);
        if (st.deco === 'hearts') { ctx.fillStyle = st.decoColor || ['#ff4fa3', '#ff86c2', '#ff2d6f'][i % 3]; heartPath(ctx, x, y, r); ctx.fill(); }
        else { ctx.fillStyle = st.decoColor || ['#ffe500', '#7ae0ff', '#ff86c2'][i % 3]; ctx.font = `900 ${r * 2.4}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(i % 2 ? '♪' : '♫', x, y); }
      }
      break;
    }
    case 'burst': {
      if (layer !== 'back') break;
      const n = 36, R = Math.max(b.w, b.h) * 0.75, pulse = 1 + 0.06 * Math.sin(lt * 30);
      ctx.fillStyle = st.decoColor || 'rgba(255,255,255,0.92)';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hash01(i, seed) * 0.1, wd = 0.025 + hash01(i, seed + 1) * 0.04;
        const r0 = R * (0.62 + hash01(i, seed + 2, Math.floor(lt * 12)) * 0.12) * pulse;
        const r1 = R * (1.05 + hash01(i, seed + 3) * 0.35) * pulse;
        ctx.beginPath(); ctx.moveTo(Math.cos(a - wd) * r1, Math.sin(a - wd) * r1 * 0.75); ctx.lineTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.75); ctx.lineTo(Math.cos(a + wd) * r1, Math.sin(a + wd) * r1 * 0.75); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'speed': {
      if (layer !== 'back') break;
      ctx.strokeStyle = st.decoColor || 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 16; i++) {
        const y = b.y + hash01(i, seed) * b.h, len = (80 + hash01(i, seed + 1) * 200) * k;
        const x = b.x + b.w + 40 * k - ((lt * 1400 * k + hash01(i, seed + 2) * 900 * k) % (b.w + 600 * k));
        ctx.lineWidth = (2 + hash01(i, seed + 3) * 5) * k; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
      }
      break;
    }
    case 'confetti': {
      if (layer !== 'front') break;
      const colors = ['#ff4f7b', '#ffe500', '#38d1ff', '#7cff6b', '#b56bff', '#ff9d2e'];
      for (let i = 0; i < 40; i++) {
        const per = 2 + hash01(i, seed) * 1.5, ph = hash01(i, seed + 1) * per;
        const life = ((lt + ph) % per) / per, cyc = Math.floor((lt + ph) / per);
        const x = b.x - 120 * k + hash01(i, seed + 2, cyc) * (b.w + 240 * k) + Math.sin(life * 9 + i) * 20 * k;
        const y = b.y - 160 * k + life * (b.h + 320 * k);
        ctx.save(); ctx.translate(x, y); ctx.rotate(life * 12 + i); ctx.scale(1, Math.cos(life * 14 + i));
        ctx.fillStyle = colors[i % colors.length]; ctx.globalAlpha = Math.min(1, (1 - life) * 3);
        ctx.fillRect(-6 * k, -3.5 * k, 12 * k, 7 * k); ctx.restore();
      }
      break;
    }
    case 'rays': {
      if (layer !== 'back') break;
      const n = 18, R = Math.max(b.w, b.h) * 1.3;
      ctx.rotate(lt * 0.4);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, st.decoColor || 'rgba(255,230,128,0.9)'); g.addColorStop(1, 'rgba(255,230,128,0)');
      ctx.fillStyle = g; ctx.globalAlpha = 0.8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - 0.08) * R, Math.sin(a - 0.08) * R); ctx.lineTo(Math.cos(a + 0.08) * R, Math.sin(a + 0.08) * R); ctx.closePath(); ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

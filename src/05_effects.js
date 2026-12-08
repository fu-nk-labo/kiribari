/* 05_effects.js — 画面全体の演出（エフェクト）
 *
 * エフェクトは「エフェクト」レーンに置く項目です: { id, type, start, end, strength, x, y, w, h, color, sync }
 *  ・strength … 強さ（0〜3、ふつうは 1）
 *  ・x, y, w, h … ブラー・モザイクをかける範囲（画面に対する割合 0〜1）。省くと画面全体
 *  ・sync … 拍に合わせるエフェクトで、どの拍に合わせるか（beat=表拍 / offbeat=裏拍 / both=両方）
 * 新しいエフェクトは EFFECTS に足し、camera / filter / overlay のどれかを書きます。
 */

const EFFECTS = {
  shake: { label: '手ブレ', cat: 'カメラ', desc: '手持ちカメラのような揺れ' },
  impact: { label: '衝撃（カーン）', cat: 'カメラ', focus: true, desc: '最初に強く揺れて止まる。白いフラッシュ付き' },
  'zoom-in': { label: 'ゆっくりズームイン', cat: 'カメラ', focus: true, desc: 'だんだん寄る' },
  'zoom-out': { label: 'ゆっくりズームアウト', cat: 'カメラ', focus: true, desc: 'だんだん引く' },
  punch: { label: 'パンチズーム', cat: 'カメラ', focus: true, desc: '最初にグッと寄る' },
  'snap-zoom': { label: '顔アップ（一瞬で寄る）', cat: 'カメラ', focus: true, desc: '一瞬で大きく寄って止まる。寄る先（顔など）をプレビューでクリック' },
  'zoom-trans': { label: 'ズームで場面転換', cat: 'カメラ', desc: '勢いよく寄って切り替わる。カットの切れ目をまたいで置く' },
  pulse: { label: '拍でズーム', cat: '拍', beat: true, desc: 'BGMの拍ごとに画面が弾む' },
  'beat-shake': { label: '拍で揺れる', cat: '拍', beat: true, desc: 'BGMの拍ごとに画面が揺れる' },
  'beat-flash': { label: '拍でフラッシュ', cat: '拍', beat: true, desc: 'BGMの拍ごとに光る' },
  blur: { label: 'ブラー', cat: '画面', region: true, desc: 'ぼかす。範囲を指定すると、その部分だけ' },
  mosaic: { label: 'モザイク', cat: '画面', region: true, desc: '範囲を指定すると、その部分だけ' },
  flash: { label: 'フラッシュ', cat: '画面', desc: '白く光って消える' },
  'fade-black': { label: '暗転', cat: '画面', desc: '黒くなって戻る' },
  mono: { label: 'モノクロ', cat: '画面' },
  grayout: { label: '灰色に沈める（ブロック・ツッコミ）', cat: '画面', desc: '映像と、この演出より前に出ていたテロップを暗い灰色にする。後から出すテロップ（スタンプ）だけが目立つ' },
  sepia: { label: 'セピア', cat: '画面' },
  vignette: { label: '周辺を暗く', cat: '画面' },
  'rgb-shift': { label: '色ズレ（グリッチ）', cat: '画面' },
  invert: { label: 'ネガ反転（ショック）', cat: '画面', desc: '一瞬だけ色が反転してチカッとする' },
  bars: { label: '映画の黒帯', cat: '画面', desc: '上下に黒い帯が入る（冒頭のフックや決め場面に）' },
  sparkle: { label: 'キラキラ', cat: '粒子' },
  fire: { label: '炎', cat: '粒子', desc: '画面の下から炎' },
  confetti: { label: '紙吹雪', cat: '粒子' },
  snow: { label: '雪', cat: '粒子' },
  petals: { label: '桜の花びら', cat: '粒子' },
  hearts: { label: 'ハート', cat: '粒子' },
  lines: { label: '集中線', cat: '粒子', focus: true, desc: 'マンガの集中線。集まる先をプレビューでクリック' },
  speed: { label: 'スピード線', cat: '粒子', desc: '横に流れる線。勢い・焦り' },
};

function normalizeEffect(raw, w, where) {
  if (!raw || typeof raw !== 'object') { w.push(`${where}: 形式が違うので飛ばしました`); return null; }
  if (!EFFECTS[raw.type]) { w.push(`${where}: type "${raw.type}" はないので飛ばしました`); return null; }
  const start = parseTime(raw.start);
  let end = parseTime(raw.end);
  if (!isFinite(start)) { w.push(`${where}: start が読めないので飛ばしました`); return null; }
  if (!isFinite(end) && isFinite(num(raw.duration, NaN))) end = start + num(raw.duration, 1);
  if (!(end > start)) end = start + 1;
  const e = { id: typeof raw.id === 'string' ? raw.id : '', type: raw.type, start: r3(Math.max(0, start)), end: r3(Math.max(start + MIN_LEN, end)), strength: clamp(num(raw.strength, 1), 0, 3) };
  if (EFFECTS[raw.type].region && ['x', 'y', 'w', 'h'].every(k => isNum(num(raw[k], NaN)))) {
    e.x = r3(clamp(num(raw.x), 0, 1)); e.y = r3(clamp(num(raw.y), 0, 1));
    e.w = r3(clamp(num(raw.w), 0.01, 1 - e.x)); e.h = r3(clamp(num(raw.h), 0.01, 1 - e.y));
  }
  const color = validColor(raw.color);
  if (color) e.color = color;
  if (EFFECTS[raw.type].beat) e.sync = ['beat', 'offbeat', 'both'].includes(raw.sync) ? raw.sync : 'beat';
  // 寄る先（顔など）: x, y は画面に対する割合。ズーム系のエフェクトだけ
  if (EFFECTS[raw.type].focus && isNum(num(raw.x, NaN)) && isNum(num(raw.y, NaN))) { e.x = r3(clamp(num(raw.x), 0, 1)); e.y = r3(clamp(num(raw.y), 0, 1)); }
  normalizeSe(raw, e, w, where);
  return e;
}

const hasRegion = e => isNum(e.w) && isNum(e.h) && (e.w < 0.999 || e.h < 0.999);
/** 出入りを少しなめらかにする係数（0〜1） */
function effEnv(e, t, edge = 0.15) {
  const a = Math.min(edge, (e.end - e.start) / 2);
  if (a <= 0) return 1;
  return clamp(Math.min((t - e.start) / a, (e.end - t) / a), 0, 1);
}
const activeEffects = (p, t) => p.effects.filter(e => t >= e.start && t < e.end);

/** 拍の時刻（タイムライン上）。BGMに拍の情報があるときだけ */
let _beatCache = { key: '', v: null };
function beatTimes(p) {
  const key = JSON.stringify([p.audio.map(a => [a.media, a.start, a.in, a.out]), p.media.map(m => m.beats || 0)]);
  if (_beatCache.key === key) return _beatCache.v;
  const beats = [], offbeats = [];
  for (const a of p.audio) {
    const m = p.media.find(x => x.id === a.media);
    if (!m || !m.beats) continue;
    const per = 60 / m.beats.bpm;
    let b = m.beats.offset + Math.ceil((a.in - m.beats.offset) / per - 1e-6) * per;
    for (; b < a.out; b += per) {
      const tl = a.start + (b - a.in);
      beats.push(r3(tl));
      if (b + per / 2 < a.out) offbeats.push(r3(tl + per / 2));
    }
  }
  beats.sort((x, y) => x - y); offbeats.sort((x, y) => x - y);
  _beatCache = { key, v: { beats, offbeats } };
  return _beatCache.v;
}
/** t 以前で一番近い拍からの経過秒（なければ Infinity） */
function sinceBeat(list, t) {
  let lo = 0, hi = list.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans < 0 ? Infinity : t - list[ans];
}
function beatHit(p, e, t, decay) {
  const bt = beatTimes(p);
  const lists = e.sync === 'offbeat' ? [bt.offbeats] : e.sync === 'both' ? [bt.beats, bt.offbeats] : [bt.beats];
  let best = Infinity;
  for (const l of lists) best = Math.min(best, sinceBeat(l, t));
  if (!isFinite(best) || t - best < e.start) return 0;
  return Math.exp(-best * decay);
}

/** カメラの動き（揺れ・ズーム）。映像とテロップにまとめてかかる */
function cameraAt(p, t) {
  const cam = { dx: 0, dy: 0, rot: 0, scale: 1 };
  const W = p.canvas.width, H = p.canvas.height, k = Math.min(W, H) / 1080;
  // 寄る先（e.x, e.y）があれば、その点が動かないように寄る（真ん中で拡大して、ずれた分を戻す）
  const zoomAt = (z, e) => {
    cam.scale *= z;
    if (isNum(e.x) && isNum(e.y)) { cam.dx += (e.x * W - W / 2) * (1 - z); cam.dy += (e.y * H - H / 2) * (1 - z); }
  };
  for (const e of activeEffects(p, t)) {
    const lt = t - e.start, len = e.end - e.start, s = e.strength, env = effEnv(e, t, 0.3);
    const seed = strSeed(e.id || e.type);
    switch (e.type) {
      case 'shake':
        cam.dx += noise1(lt * 2.2, seed) * 14 * k * s * env + noise1(lt * 9, seed + 1) * 3 * k * s * env;
        cam.dy += noise1(lt * 2.0, seed + 2) * 10 * k * s * env + noise1(lt * 9, seed + 3) * 3 * k * s * env;
        cam.rot += noise1(lt * 1.5, seed + 4) * 0.6 * s * env;
        cam.scale *= 1 + 0.03 * s * env;
        break;
      case 'impact': {
        const d = Math.exp(-lt * 7) * s;
        cam.dx += noise1(lt * 45, seed) * 40 * k * d; cam.dy += noise1(lt * 45, seed + 1) * 40 * k * d;
        cam.rot += noise1(lt * 30, seed + 2) * 2 * d; zoomAt(1 + 0.06 * d, e);
        break;
      }
      case 'zoom-in': zoomAt(1 + 0.15 * s * ease.inOut(clamp(lt / len, 0, 1)), e); break;
      case 'zoom-out': zoomAt(1 + 0.15 * s * (1 - ease.inOut(clamp(lt / len, 0, 1))), e); break;
      case 'punch': zoomAt(1 + 0.2 * s * (lt < 0.12 ? ease.outCubic(lt / 0.12) : 1) * env, e); break;
      case 'snap-zoom': zoomAt(1 + 0.45 * s * (lt < 0.05 ? ease.outCubic(lt / 0.05) : 1) * (len - lt < 0.03 ? 0 : 1), e); break;
      case 'zoom-trans': { const u = clamp(lt / len, 0, 1); cam.scale *= 1 + 0.7 * s * (u < 0.5 ? ease.inCubic(u * 2) : 1 - ease.outCubic((u - 0.5) * 2)); break; }
      case 'pulse': cam.scale *= 1 + 0.06 * s * beatHit(p, e, t, 9); break;
      case 'beat-shake': { const h = beatHit(p, e, t, 10) * s; cam.dx += noise1(t * 40, seed) * 22 * k * h; cam.dy += noise1(t * 40, seed + 1) * 22 * k * h; break; }
    }
  }
  return cam;
}

/** 映像にかける CSS フィルター（全体ブラー・モノクロ・セピア） */
function grayoutFilter(e, env) {
  return `grayscale(${(env).toFixed(3)}) brightness(${(1 - 0.5 * Math.min(1.6, e.strength) * env).toFixed(3)})`;
}
/** 灰色に沈める演出で、テロップにかけるフィルター（演出より前から出ているテロップだけ） */
function telopFilterAt(p, t, tl) {
  const f = [];
  const es = activeEffects(p, t).filter(e => e.type === 'grayout' && tl.start < e.start - 1e-3);
  if (!es.length || resolveTelop(p, tl).keepColor) return '';   // 固定タイトルなど keepColor のものは沈めない
  for (const e of es) f.push(grayoutFilter(e, effEnv(e, t)));
  return f.join(' ');
}

function contentFilterAt(p, t) {
  const k = Math.min(p.canvas.width, p.canvas.height) / 1080;
  const f = [];
  for (const e of activeEffects(p, t)) {
    const env = effEnv(e, t);
    if (e.type === 'blur' && !hasRegion(e)) f.push(`blur(${(12 * e.strength * env * k).toFixed(2)}px)`);
    if (e.type === 'mono') f.push(`grayscale(${Math.min(1, e.strength) * env})`);
    if (e.type === 'grayout') f.push(grayoutFilter(e, env));
    if (e.type === 'sepia') f.push(`sepia(${Math.min(1, e.strength) * env})`);
    if (e.type === 'invert') { const lt = t - e.start; if (lt < 0.07 || (lt > 0.14 && lt < 0.2)) f.push('invert(1)'); }
    if (e.type === 'zoom-trans') { const u = clamp((t - e.start) / (e.end - e.start), 0, 1); f.push(`blur(${(16 * k * e.strength * Math.pow(Math.sin(Math.PI * u), 4)).toFixed(2)}px)`); }
  }
  return f.join(' ');
}

/** 範囲指定のブラー・モザイク。いま描いた画面の一部を写して加工する。scale は ctx の拡大率 */
function drawRegionEffects(ctx, p, t, scale, tmp) {
  const list = activeEffects(p, t).filter(e => (e.type === 'blur' || e.type === 'mosaic') && (hasRegion(e) || e.type === 'mosaic'));
  if (!list.length) return;
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  for (const e of list) {
    const rx = Math.floor((e.x || 0) * cw), ry = Math.floor((e.y || 0) * ch);
    const rw = Math.max(1, Math.ceil((isNum(e.w) ? e.w : 1) * cw)), rh = Math.max(1, Math.ceil((isNum(e.h) ? e.h : 1) * ch));
    const env = effEnv(e, t);
    tmp.width = rw; tmp.height = rh;
    const tc = tmp.getContext('2d');
    tc.drawImage(ctx.canvas, rx, ry, rw, rh, 0, 0, rw, rh);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = env;
    if (e.type === 'blur') {
      ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();
      ctx.filter = `blur(${(14 * e.strength * scale * Math.min(p.canvas.width, p.canvas.height) / 1080).toFixed(2)}px)`;
      ctx.drawImage(tmp, rx - 2, ry - 2, rw + 4, rh + 4);
    } else {
      const cell = Math.max(2, Math.round(Math.min(p.canvas.width, p.canvas.height) / 1080 * 24 * Math.max(0.3, e.strength) * scale));
      const sw = Math.max(1, Math.ceil(rw / cell)), sh = Math.max(1, Math.ceil(rh / cell));
      const small = document.createElement('canvas'); small.width = sw; small.height = sh;
      small.getContext('2d').drawImage(tmp, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, sw, sh, rx, ry, sw * cell, sh * cell);
    }
    ctx.restore();
  }
}

/** 画面の上に重ねる演出（粒子・フラッシュ・暗転・周辺減光など）。ctx はプロジェクト座標 */
function drawOverlayEffects(ctx, p, t) {
  const W = p.canvas.width, H = p.canvas.height, k = Math.min(W, H) / 1080;
  for (const e of activeEffects(p, t)) {
    const lt = t - e.start, s = e.strength, env = effEnv(e, t, 0.4);
    const seed = strSeed(e.id || e.type);
    ctx.save();
    switch (e.type) {
      case 'flash': { const len = e.end - e.start; ctx.globalAlpha = clamp(1 - lt / len, 0, 1) * Math.min(1, s); ctx.fillStyle = e.color || '#fff'; ctx.fillRect(0, 0, W, H); break; }
      case 'impact': { ctx.globalAlpha = clamp(Math.exp(-lt * 12) * 0.85 * Math.min(1, s), 0, 1); ctx.fillStyle = e.color || '#fff'; ctx.fillRect(0, 0, W, H); break; }
      case 'beat-flash': { ctx.globalAlpha = beatHit(p, e, t, 10) * 0.6 * Math.min(1.5, s); ctx.fillStyle = e.color || '#fff'; ctx.fillRect(0, 0, W, H); break; }
      case 'fade-black': { const len = e.end - e.start; ctx.globalAlpha = Math.sin(clamp(lt / len, 0, 1) * Math.PI) * Math.min(1, s); ctx.fillStyle = e.color || '#000'; ctx.fillRect(0, 0, W, H); break; }
      case 'vignette': {
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.75 * Math.min(1.3, s) * env})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); break;
      }
      case 'rgb-shift': {
        const amt = (4 + Math.abs(noise1(lt * 8, seed)) * 14) * k * s * env;
        ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = 'screen';
        try { ctx.filter = 'none'; ctx.drawImage(ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height, amt, 0, W, H); } catch (_) { /* 描けない環境では省略 */ }
        if (hash01(Math.floor(lt * 12), seed) < 0.35) {
          ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          const y = hash01(Math.floor(lt * 12), seed + 1) * H, h = (10 + hash01(Math.floor(lt * 12), seed + 2) * 60) * k;
          try { ctx.drawImage(ctx.canvas, 0, y / H * ctx.canvas.height, ctx.canvas.width, h / H * ctx.canvas.height, 30 * k * s, y, W, h); } catch (_) {}
        }
        break;
      }
      case 'sparkle': {
        const n = Math.round(40 * Math.min(3, s));
        for (let i = 0; i < n; i++) {
          const per = 0.8 + hash01(i, seed) * 1.2, ph = hash01(i, seed + 1) * per;
          const life = ((lt + ph) % per) / per, cyc = Math.floor((lt + ph) / per);
          const tw = Math.sin(life * Math.PI) * env;
          const x = hash01(i, seed + 2, cyc) * W, y = hash01(i, seed + 3, cyc) * H;
          ctx.globalAlpha = tw; ctx.fillStyle = e.color || '#fff'; ctx.shadowColor = e.color || '#fff'; ctx.shadowBlur = 16 * k;
          starPath(ctx, x, y, (10 + hash01(i, seed + 4) * 22) * k * tw); ctx.fill();
        }
        break;
      }
      case 'fire': {
        ctx.globalCompositeOperation = 'lighter';
        const n = Math.round(90 * Math.min(3, s));
        for (let i = 0; i < n; i++) {
          const per = 0.7 + hash01(i, seed) * 0.8, ph = hash01(i, seed + 1) * per;
          const life = ((lt + ph) % per) / per, cyc = Math.floor((lt + ph) / per);
          const x = hash01(i, seed + 2, cyc) * W + Math.sin(lt * 6 + i) * 10 * k;
          const y = H + 40 * k - life * H * (0.25 + 0.2 * Math.min(2, s));
          const r = (40 + hash01(i, seed + 3) * 50) * k * (1 - life * 0.6);
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(255,${Math.round(220 - life * 170)},60,${0.5 * (1 - life) * env})`);
          g.addColorStop(1, 'rgba(255,30,0,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'confetti': case 'snow': case 'petals': case 'hearts': {
        const n = Math.round((e.type === 'snow' ? 90 : 60) * Math.min(3, s));
        const colors = { confetti: ['#ff4f7b', '#ffe500', '#38d1ff', '#7cff6b', '#b56bff', '#ff9d2e'], snow: ['#ffffff'], petals: ['#ffc4d8', '#ffb0cb', '#ffd9e5'], hearts: ['#ff4fa3', '#ff86c2', '#ff2d6f'] }[e.type];
        const rising = e.type === 'hearts';
        for (let i = 0; i < n; i++) {
          const per = (e.type === 'snow' ? 5 : 3.2) + hash01(i, seed) * 2.5, ph = hash01(i, seed + 1) * per;
          const life = ((lt + ph) % per) / per, cyc = Math.floor((lt + ph) / per);
          let x = hash01(i, seed + 2, cyc) * W + Math.sin(life * 7 + i) * 30 * k;
          let y = rising ? H + 40 * k - life * (H + 80 * k) : -40 * k + life * (H + 80 * k);
          if (e.type === 'petals') x += life * 200 * k;
          ctx.globalAlpha = env * (rising ? Math.sin(life * Math.PI) : 1);
          ctx.fillStyle = e.color || colors[i % colors.length];
          ctx.save(); ctx.translate(x, y);
          if (e.type === 'snow') { ctx.beginPath(); ctx.arc(0, 0, (3 + hash01(i, seed + 3) * 6) * k, 0, Math.PI * 2); ctx.fill(); }
          else if (e.type === 'hearts') heartPath(ctx, 0, 0, (14 + hash01(i, seed + 3) * 16) * k), ctx.fill();
          else if (e.type === 'petals') { ctx.rotate(life * 8 + i); ctx.scale(1, Math.cos(life * 10 + i) * 0.6 + 0.4); ctx.beginPath(); ctx.ellipse(0, 0, 12 * k, 7 * k, 0, 0, Math.PI * 2); ctx.fill(); }
          else { ctx.rotate(life * 12 + i); ctx.scale(1, Math.cos(life * 14 + i)); ctx.fillRect(-8 * k, -4.5 * k, 16 * k, 9 * k); }
          ctx.restore();
        }
        break;
      }
      case 'lines': {
        const cx = isNum(e.x) ? e.x * W : W / 2, cy = isNum(e.y) ? e.y * H : H / 2;
        const n = 90, R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
        ctx.fillStyle = e.color || 'rgba(0,0,0,0.85)'; ctx.globalAlpha = env;
        const fr = Math.floor(lt * 15);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + hash01(i, seed, fr) * 0.05, wd = 0.004 + hash01(i, seed + 1, fr) * 0.012;
          const r0 = Math.hypot(W, H) / 2 * (0.55 + hash01(i, seed + 2, fr) * 0.25) / Math.max(0.5, Math.min(1.5, s));
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(a - wd) * R * 1.2, cy + Math.sin(a - wd) * R * 1.2); ctx.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a + wd) * R * 1.2, cy + Math.sin(a + wd) * R * 1.2); ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'speed': {
        // 横に流れる線（右から左へ）。太さ・長さ・速さはそれぞれ決まった値
        ctx.fillStyle = e.color || 'rgba(255,255,255,0.85)';
        const n = Math.round(46 * Math.min(2.5, s));
        for (let i = 0; i < n; i++) {
          const sp = (2.2 + hash01(i, seed) * 2.5) * W, len = (0.25 + hash01(i, seed + 1) * 0.5) * W;
          const per = (W + len) / sp, ph = hash01(i, seed + 2) * per, cyc = Math.floor((lt + ph) / per);
          const x = W - ((lt + ph) % per) * sp, y = hash01(i, seed + 3, cyc) * H, th = (2 + hash01(i, seed + 4) * 7) * k;
          ctx.globalAlpha = env * (0.4 + 0.6 * hash01(i, seed + 5));
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y - th / 2); ctx.lineTo(x + len, y + th / 2); ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'bars': {
        const len = e.end - e.start, a = Math.min(0.35, len / 3);
        const u = Math.min(ease.outCubic(clamp(lt / a, 0, 1)), ease.outCubic(clamp((len - lt) / a, 0, 1)));
        const bh = H * 0.12 * Math.min(1.6, s) * u;
        ctx.fillStyle = e.color || '#000';
        ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
        break;
      }
    }
    ctx.restore();
  }
}

/* 15_sfx.js — 効果音（SE）。音のファイルは使わず、その場で音を合成する（通信なし・著作権の心配なし）
 *
 * テロップとエフェクトに se: "don" のように書くと、その項目の始まりで鳴る。seVolume（0〜2、既定 1）で大きさ。
 * synthSfx(name, sampleRate) は決まった音（毎回同じ波形）を Float32Array で返す。乱数は自前の決まった列を使う。
 */

const SFX = {
  don: { label: 'ドン（重い衝撃）', dur: 0.9 },
  kaan: { label: 'カーン（金属）', dur: 1.6 },
  boom: { label: 'ドカーン（爆発）', dur: 1.8 },
  dedon: { label: 'デデン（発表）', dur: 1.1 },
  chan: { label: 'ジャン！（決め）', dur: 0.9 },
  whoosh: { label: 'シュッ（場面転換）', dur: 0.5 },
  hyun: { label: 'ヒュン（素早く）', dur: 0.25 },
  pop: { label: 'ポン（出てくる）', dur: 0.18 },
  pico: { label: 'ピコン（ひらめき・通知）', dur: 0.3 },
  kira: { label: 'キラーン（光る）', dur: 1.2 },
  pinpon: { label: 'ピンポン（正解）', dur: 1.0 },
  bubu: { label: 'ブブー（不正解）', dur: 0.75 },
  zun: { label: 'ズーン（落ち込む）', dur: 1.5 },
  boyon: { label: 'ボヨヨン（とぼけ）', dur: 0.8 },
  glitch: { label: 'ザザッ（ノイズ）', dur: 0.35 },
  shutter: { label: 'カシャ（シャッター）', dur: 0.22 },
};
const SFX_NAMES = Object.keys(SFX);

/** 決まった乱数の列（-1〜1）。同じ seed なら同じ列 */
function sfxNoise(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}

/** 2次のフィルター（ローパス・ハイパス・バンドパス）。f は毎サンプル変えてよい */
function sfxFilter(type, sr) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x, f, q = 0.8) => {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** 効果音を合成する。戻り値: Float32Array（モノラル、-1〜1） */
function synthSfx(name, sr = 48000) {
  const def = SFX[name];
  if (!def) return new Float32Array(0);
  const n = Math.ceil(def.dur * sr), out = new Float32Array(n);
  const rnd = sfxNoise(strSeed(name));
  const TAU = Math.PI * 2;
  const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
  // ピッチが変わるサイン波（位相をためる）
  const osc = () => { let ph = 0; return (f, shape = 'sin') => { ph += f / sr; ph -= Math.floor(ph); if (shape === 'sq') return ph < 0.5 ? 1 : -1; if (shape === 'saw') return ph * 2 - 1; if (shape === 'tri') return 1 - 4 * Math.abs(ph - 0.5); return Math.sin(ph * TAU); }; };
  const hit = (o, f0, f1, k, t) => o(f1 + (f0 - f1) * Math.exp(-t * k));   // 高い音から低い音へすっと下がる
  switch (name) {
    case 'don': {
      const o = osc(), lp = sfxFilter('lp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const body = hit(o, 150, 42, 14, t) * env(t, 0.003, 0.28);
        const click = lp(rnd(), 1800) * env(t, 0.0005, 0.012);
        out[i] = Math.tanh((body * 1.6 + click * 0.8) * 1.4) * 0.9;
      }
      break;
    }
    case 'kaan': {
      const fs = [523, 1291, 2083, 2917, 3712], ds = [1.1, 0.7, 0.5, 0.35, 0.25], os = fs.map(osc);
      const hp = sfxFilter('hp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = 0;
        for (let j = 0; j < fs.length; j++) s += os[j](fs[j] * (1 + 0.002 * Math.sin(t * 30))) * Math.exp(-t / ds[j]) / (j + 1.4);
        s += hp(rnd(), 3000) * env(t, 0.0005, 0.02) * 0.6;
        out[i] = Math.tanh(s * 1.3) * 0.75;
      }
      break;
    }
    case 'boom': {
      const o = osc(), lp = sfxFilter('lp', sr), lp2 = sfxFilter('lp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const rumble = lp(rnd(), 2400 * Math.exp(-t * 3) + 120) * env(t, 0.004, 0.55);
        const sub = hit(o, 90, 28, 4, t) * env(t, 0.01, 0.6);
        const crack = lp2(rnd(), 6000) * env(t, 0.0005, 0.03);
        out[i] = Math.tanh(rumble * 2.2 + sub * 1.4 + crack * 0.7) * 0.9;
      }
      break;
    }
    case 'dedon': {
      // 「デ」「デン」の2打。低いドラム＋和音のスタブ
      const hits = [[0, 0.16], [0.26, 0.6]];
      const notes = [65.4, 98, 130.8, 155.6];
      const os = notes.map(osc), ods = hits.map(() => osc()), lp = sfxFilter('lp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = 0;
        for (let k = 0; k < hits.length; k++) {
          const [h, d] = hits[k];
          if (t < h) continue;
          const u = t - h;
          s += hit(ods[k], 140, 45, 16, u) * env(u, 0.003, d * 0.6) * 1.2;
        }
        let chord = 0;
        for (let j = 0; j < notes.length; j++) chord += os[j](notes[j] * 2, 'saw');
        const g = (t >= 0.26 ? env(t - 0.26, 0.005, 0.35) : env(t, 0.005, 0.1)) * 0.22;
        s += lp(chord, 1400) * g;
        out[i] = Math.tanh(s * 1.3) * 0.85;
      }
      break;
    }
    case 'chan': {
      const notes = [261.6, 329.6, 392, 523.3], os = notes.map(osc), lp = sfxFilter('lp', sr), hp = sfxFilter('hp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let c = 0;
        for (let j = 0; j < notes.length; j++) c += os[j](notes[j] * (1 + 0.003 * j), 'saw');
        const crash = hp(rnd(), 5000) * env(t, 0.001, 0.25);
        out[i] = Math.tanh(lp(c, 3200 * Math.exp(-t * 2) + 500) * env(t, 0.004, 0.3) * 0.5 + crash * 0.5) * 0.85;
      }
      break;
    }
    case 'whoosh':
    case 'hyun': {
      const bp = sfxFilter('bp', sr), bp2 = sfxFilter('bp', sr), L = def.dur;
      const hiF = name === 'hyun' ? 4200 : 2600;
      for (let i = 0; i < n; i++) {
        const t = i / sr, u = t / L;
        const bell = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.1)), 2);
        const f = 350 + hiF * Math.pow(Math.sin(Math.PI * u), 1.5);
        const x = rnd();
        out[i] = (bp(x, f, 1.2) * 1.8 + bp2(x, f * 1.9, 2) * 0.7) * bell * 0.9;
      }
      break;
    }
    case 'pop': {
      const o = osc();
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        out[i] = o(420 + 900 * (1 - Math.exp(-t * 60))) * env(t, 0.002, 0.04) * 0.8;
      }
      break;
    }
    case 'pico': {
      const o = osc();
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = t < 0.075 ? 1318.5 : 1975.5, u = t < 0.075 ? t : t - 0.075;
        out[i] = (o(f, 'tri') * 0.8 + o(f) * 0.2) * env(u, 0.002, t < 0.075 ? 0.05 : 0.08) * 0.55;
      }
      break;
    }
    case 'kira': {
      const fs = [2093, 2637, 3136, 4186, 5274], os = fs.map(osc);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = 0;
        for (let j = 0; j < fs.length; j++) { const u = t - j * 0.055; if (u > 0) s += os[j](fs[j]) * env(u, 0.002, 0.35) * (1 + 0.3 * Math.sin(u * 45)); }
        out[i] = s * 0.22;
      }
      break;
    }
    case 'pinpon': {
      const o1 = osc(), o2 = osc();
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = o1(1318.5) * env(t, 0.002, 0.22) + (t > 0.22 ? o2(1046.5) * env(t - 0.22, 0.002, 0.35) : 0);
        out[i] = s * 0.45;
      }
      break;
    }
    case 'bubu': {
      const o = osc(), lp = sfxFilter('lp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const on = t < 0.22 || (t > 0.3 && t < 0.7) ? 1 : 0;
        out[i] = lp(o(155, 'sq') + 0.5 * Math.sin(t * TAU * 310), 2200) * on * Math.min(1, (0.7 - t) * 30) * 0.4;
      }
      break;
    }
    case 'zun': {
      const o = osc(), o2 = osc(), lp = sfxFilter('lp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = 110 * Math.pow(0.5, t / 1.2);
        out[i] = Math.tanh(lp(o(f, 'saw') + o2(f * 1.01, 'saw'), 600) * env(t, 0.01, 0.7) * 1.6) * 0.7;
      }
      break;
    }
    case 'boyon': {
      const o = osc();
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = 190 + 110 * Math.sin(t * TAU * 11) * Math.exp(-t * 2.5) + 60 * Math.exp(-t * 6);
        out[i] = o(f) * env(t, 0.004, 0.3) * 0.8;
      }
      break;
    }
    case 'glitch': {
      const hp = sfxFilter('hp', sr);
      let hold = 0, v = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const block = Math.floor(t * 40);
        const gate = ((block * 2654435761) >>> 0) % 7 < 4 ? 1 : 0.1;   // 決まった並びで途切れる
        if (hold-- <= 0) { v = rnd(); hold = 6 + (block % 5) * 4; }   // ビットクラッシュ風
        out[i] = hp(v, 400) * gate * env(t, 0.002, 0.18) * 0.6;
      }
      break;
    }
    case 'shutter': {
      const hp = sfxFilter('hp', sr), bp = sfxFilter('bp', sr);
      for (let i = 0; i < n; i++) {
        const t = i / sr, x = rnd();
        const a = hp(x, 2500) * env(t, 0.0005, 0.012), b = t > 0.07 ? bp(x, 1800, 1.5) * env(t - 0.07, 0.0005, 0.03) * 1.5 : 0;
        out[i] = (a + b) * 0.7;
      }
      break;
    }
  }
  // 大きさをそろえる（一番大きい所を 0.85 に）
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(out[i]));
  if (pk > 1e-6) { const g = Math.min(2, 0.85 / pk); for (let i = 0; i < n; i++) out[i] *= g; }
  // 頭と終わりのプツッという音を防ぐ
  const fadeN = Math.min(n, Math.round(sr * 0.006));
  for (let i = 0; i < fadeN; i++) out[n - 1 - i] *= i / fadeN;
  return out;
}

/** 鳴らす効果音の一覧（タイムラインの秒）: [{ t, name, gain }] */
function sfxEvents(p) {
  const ev = [];
  for (const list of [p.telops, p.effects]) for (const it of list) if (it.se && SFX[it.se]) ev.push({ t: it.start, name: it.se, gain: isNum(it.seVolume) ? it.seVolume : 1, id: it.id });
  return ev.sort((a, b) => a.t - b.t);
}

/** 効果音の項目を読むとき（normalize から呼ぶ）。正しくない名前は消して知らせる */
function normalizeSe(raw, item, w, where) {
  if (raw.se === undefined || raw.se === '' || raw.se === null || raw.se === 'none') return;
  if (SFX[raw.se]) item.se = raw.se;
  else { w.push(`${where}: 効果音 "${raw.se}" はないので外しました`); return; }
  if (raw.seVolume !== undefined) item.seVolume = clamp(num(raw.seVolume, 1), 0, 2);
}

/** 効果音の AudioBuffer（同じ音・同じサンプルレートは作り直さない） */
const _sfxBufs = new Map();
function sfxBuffer(ac, name) {
  const key = name + '@' + ac.sampleRate;
  if (_sfxBufs.has(key)) return _sfxBufs.get(key);
  const data = synthSfx(name, ac.sampleRate);
  const b = ac.createBuffer(1, Math.max(1, data.length), ac.sampleRate);
  b.getChannelData(0).set(data);
  _sfxBufs.set(key, b);
  return b;
}
/** 効果音の大きさの基準（映像の声やBGMに負けず、うるさすぎない） */
const SFX_GAIN = 0.7;

/* ---------- プレビューで鳴らす ---------- */
const SfxPlayer = {
  ac: null,
  last: -1,
  ensure() {
    if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return null; } }
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    return this.ac;
  },
  /** 名前の音を今すぐ鳴らす（試し聞き） */
  play(name, gain = 1, offset = 0) {
    const ac = this.ensure();
    if (!ac || !SFX[name]) return;
    const src = ac.createBufferSource(); src.buffer = sfxBuffer(ac, name);
    const g = ac.createGain(); g.gain.value = SFX_GAIN * gain;
    src.connect(g).connect(ac.destination);
    src.start(0, Math.max(0, offset));
  },
  /** 再生中、前に呼んだ時刻から t までに始まる効果音を鳴らす */
  tick(p, t) {
    if (this.last < 0 || t < this.last || t - this.last > 0.5) { this.last = t; return; }
    for (const ev of sfxEvents(p)) if (ev.t > this.last && ev.t <= t) this.play(ev.name, ev.gain, t - ev.t);
    this.last = t;
  },
  /** 再生を始めたとき: 始めた位置の少し前に始まった効果音は途中から鳴らす */
  start(p, t) {
    this.ensure();
    for (const ev of sfxEvents(p)) if (ev.t <= t && t - ev.t < 0.15) this.play(ev.name, ev.gain, t - ev.t);
    this.last = t;
  },
  stop() { this.last = -1; },
};

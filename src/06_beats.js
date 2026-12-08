/* 06_beats.js — BGM の拍（BPM と1拍目の位置）を見つける。テンポは一定とみなします
 *
 * detectBeats(audioBuffer) → { bpm, offset, confidence }
 *   offset は素材の頭から最初の拍までの秒。裏拍は「拍 + 半拍」。
 */

function detectBeats(buf) {
  const sr = buf.sampleRate, hop = Math.round(sr / 94), n = buf.length; // 約10.6ms ごと
  const chs = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
  const frames = Math.floor(n / hop);
  if (frames < 300) return null; // 3秒未満は判定しない
  const low = new Float32Array(frames), full = new Float32Array(frames);
  let lp = 0, prev = 0;
  const a = Math.exp(-2 * Math.PI * 150 / sr); // 150Hz 以下（キック）
  for (let f = 0; f < frames; f++) {
    let el = 0, ef = 0;
    for (let i = f * hop, e = i + hop; i < e; i++) {
      let x = 0;
      for (const ch of chs) x += ch[i];
      x /= chs.length;
      lp = a * lp + (1 - a) * x;
      el += lp * lp;
      const d = x - prev; prev = x; // 高い音ほど強く出る（アタック）
      ef += d * d;
    }
    low[f] = Math.log(1 + 1000 * el / hop);
    full[f] = Math.log(1 + 1000 * ef / hop);
  }
  // 立ち上がりの強さ
  const on = new Float32Array(frames);
  for (let f = 1; f < frames; f++) on[f] = Math.max(0, low[f] - low[f - 1]) * 1.0 + Math.max(0, full[f] - full[f - 1]) * 0.6;
  // ゆっくりした変化を引いて、とがったところだけ残す
  const win = 24, out = new Float32Array(frames);
  let sum = 0;
  for (let f = 0; f < frames; f++) {
    sum += on[f]; if (f >= win) sum -= on[f - win];
    out[f] = Math.max(0, on[f] - sum / Math.min(f + 1, win));
  }
  const fps = sr / hop;
  // 自己相関でテンポを探す（60〜200 BPM、120 付近を少し優先）
  const minLag = Math.floor(fps * 60 / 200), maxLag = Math.ceil(fps * 60 / 60);
  const ac = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let f = lag; f < frames; f++) s += out[f] * out[f - lag];
    ac[lag] = s;
  }
  let best = -1, bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = 60 * fps / lag;
    const wgt = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const score = ac[lag] * wgt;
    if (score > best) { best = score; bestLag = lag; }
  }
  // 放物線で細かく
  const y0 = ac[bestLag - 1], y1 = ac[bestLag], y2 = ac[bestLag + 1];
  const den = y0 - 2 * y1 + y2;
  const lag = bestLag + (den !== 0 ? clamp(0.5 * (y0 - y2) / den, -0.5, 0.5) : 0);
  const period = lag; // フレーム単位
  // 位相: 拍の位置の立ち上がりの合計が一番大きいところ
  let bestPh = 0, bestPhScore = -1;
  const steps = Math.ceil(period);
  for (let ph = 0; ph < steps; ph++) {
    let s = 0;
    for (let f = ph; f < frames - 1; f += period) {
      const i = Math.floor(f), fr = f - i;
      s += out[i] * (1 - fr) + out[i + 1] * fr;
    }
    if (s > bestPhScore) { bestPhScore = s; bestPh = ph; }
  }
  let mean = 0;
  for (let f = 0; f < frames; f++) mean += out[f];
  mean /= frames;
  const beatsCount = Math.max(1, Math.floor((frames - bestPh) / period));
  const confidence = mean > 0 ? clamp((bestPhScore / beatsCount) / mean / 4, 0, 1) : 0;
  return { bpm: r3(60 * fps / period), offset: r3(bestPh / fps), confidence: r3(confidence) };
}

/** 時刻 t に一番近い値（list は昇順） */
function nearestIn(list, t) {
  let lo = 0, hi = list.length - 1;
  if (hi < 0) return t;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < t) lo = mid + 1; else hi = mid; }
  const c = list[lo], b = lo > 0 ? list[lo - 1] : c;
  return Math.abs(b - t) <= Math.abs(c - t) ? b : c;
}

/** テロップの出だし（と終わり）を拍に合わせる。which: 'beat' | 'offbeat' | 'both'。戻り値は動かした数 */
function quantizeTelops(p, which, ids) {
  const bt = beatTimes(p);
  const list = which === 'beat' ? bt.beats : which === 'offbeat' ? bt.offbeats : [...bt.beats, ...bt.offbeats].sort((x, y) => x - y);
  if (!list.length) return 0;
  let n = 0;
  for (const t of p.telops) {
    if (ids && !ids.includes(t.id)) continue;
    const len = t.end - t.start;
    const ns = nearestIn(list, t.start);
    const ne = nearestIn(list, t.end);
    const newStart = r3(ns), newEnd = r3(ne > ns + MIN_LEN ? ne : ns + len);
    if (newStart !== t.start || newEnd !== t.end) { t.start = newStart; t.end = newEnd; n++; }
  }
  return n;
}

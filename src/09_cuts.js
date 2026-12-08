/* 09_cuts.js — ジェットカット（無音のところを自動で切って詰める） */

const JETCUT_DEFAULT = { threshold: -38, minSilence: 0.35, pad: 0.08, minKeep: 0.15 };

/**
 * AudioBuffer の from〜to 秒のうち、声や音がある範囲を返す: [[start, end], ...]（素材の秒）
 * threshold: これより小さい音（dBFS）は無音、minSilence: これより短い無音は切らない、pad: 切り口に残す余白
 */
function findSoundRanges(buf, from, to, opt = {}) {
  const o = Object.assign({}, JETCUT_DEFAULT, opt);
  const sr = buf.sampleRate, hop = Math.round(sr * 0.01);
  const chs = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
  const i0 = Math.max(0, Math.floor(from * sr)), i1 = Math.min(buf.length, Math.floor(to * sr));
  const n = Math.max(0, Math.floor((i1 - i0) / hop));
  const loud = new Uint8Array(n);
  const th = Math.pow(10, o.threshold / 20);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = i0 + f * hop, e = i + hop; i < e; i++) { let x = 0; for (const ch of chs) x += ch[i]; x /= chs.length; sum += x * x; }
    loud[f] = Math.sqrt(sum / hop) >= th ? 1 : 0;
  }
  // 無音の区間（minSilence 以上）を探す
  const minF = Math.round(o.minSilence / 0.01);
  const silences = [];
  for (let f = 0; f < n;) {
    if (loud[f]) { f++; continue; }
    let g = f;
    while (g < n && !loud[g]) g++;
    if (g - f >= minF) silences.push([f, g]);
    f = g;
  }
  // 残す範囲 = 無音のすき間（前後に pad を足す）
  const keep = [];
  let cur = 0;
  for (const [a, b] of silences) { if (a > cur) keep.push([cur, a]); cur = b; }
  if (cur < n) keep.push([cur, n]);
  const out = [];
  for (const [a, b] of keep) {
    const s = Math.max(from, from + a * 0.01 - o.pad), e = Math.min(to, from + b * 0.01 + o.pad);
    if (e - s < o.minKeep) continue;
    const last = out[out.length - 1];
    if (last && s <= last[1] + 0.02) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out.map(([s, e]) => [r3(s), r3(e)]);
}

/**
 * クリップを「音がある範囲」だけに分けて詰める。後ろのテロップ・エフェクトも一緒に前へ寄せる。
 * 戻り値: { removed: 削った秒, pieces: 分けた数 }
 */
function applyJetCut(p, clipId, ranges) {
  const idx = p.clips.findIndex(c => c.id === clipId);
  if (idx < 0 || !ranges.length) return { removed: 0, pieces: 0 };
  const clip = p.clips[idx];
  const Ls = layoutClips(p)[idx].start;
  // タイムライン上で消える区間
  const gone = [];
  let cur = clip.in;
  for (const [s, e] of ranges) { if (s > cur + 1e-4) gone.push([Ls + cur - clip.in, Ls + s - clip.in]); cur = e; }
  if (clip.out > cur + 1e-4) gone.push([Ls + cur - clip.in, Ls + clip.out - clip.in]);
  const removed = gone.reduce((a, [s, e]) => a + (e - s), 0);
  if (removed < 0.01) return { removed: 0, pieces: 1 };
  const map = t => {
    let d = 0;
    for (const [s, e] of gone) { if (t >= e) d += e - s; else if (t > s) d += t - s; }
    return r3(t - d);
  };
  const pieces = ranges.map((r, i) => Object.assign({}, clip, { id: i === 0 ? clip.id : nextId('c', p.clips, [{ id: clip.id }]), in: r[0], out: r[1] }));
  // id がかぶらないように順に付け直す
  for (let i = 1; i < pieces.length; i++) pieces[i].id = nextId('c', p.clips, pieces.slice(0, i));
  p.clips.splice(idx, 1, ...pieces);
  for (const list of [p.telops, p.effects]) {
    for (const it of list) {
      const len = it.end - it.start;
      it.start = map(it.start); it.end = map(it.end);
      if (it.end - it.start < MIN_LEN) it.end = r3(it.start + Math.min(len, 0.5));
    }
  }
  return { removed: r3(removed), pieces: pieces.length };
}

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

/* ---------- 話している区間（字幕のタイミング合わせ） ---------- */

/** 声を区切る設定: ジェットカットより短い間（息つぎ）でも区切る */
const SPEECH_OPT = { minSilence: 0.18, pad: 0.03, minKeep: 0.12 };

/**
 * クリップごとの「音がある範囲」（素材の秒）を、タイムラインの秒にする
 * perClip: { [clipId]: [[s, e], ...] } → 戻り値 [[s, e], ...]（タイムラインの秒、早い順）
 */
function speechOnTimeline(p, perClip) {
  const out = [];
  for (const l of layoutClips(p)) {
    for (const [s, e] of perClip[l.clip.id] || []) {
      const a = Math.max(l.start, l.start + s - l.clip.in), b = Math.min(l.end, l.start + e - l.clip.in);
      if (b - a >= 0.05) out.push([r3(a), r3(b)]);
    }
  }
  return out.sort((x, y) => x[0] - y[0]);
}

const isHiragana = ch => !!ch && ch >= 'ぁ' && ch <= 'ゖ';
/** a[i-1] と a[i] の間で切ったときの切りやすさ（-1 は切らない） */
function cutScore(a, i) {
  const p = a[i - 1], n = a[i];
  if (!n || NO_LINE_START.includes(n)) return -1;   // 行の頭に来てはいけない字の前では切らない
  if ('、。，．,.！？!? 　'.includes(p)) return 3;
  if (['まで', 'から', 'ので', 'けど', 'ても', 'では', 'には', 'とは', 'のは'].includes((a[i - 2] || '') + p)) return 2;
  if (p === 'を') return 2;
  if ('はがにでともへや'.includes(p) && !isHiragana(n)) return 2;
  if (isHiragana(p) && !isHiragana(n)) return 1;
  return 0;
}

/**
 * 文字起こし（台本）を字幕に分ける。改行で分け、長い文は句読点・助詞の後ろなど、言葉の切れ目で分ける
 * 戻り値: 文字の配列（1枚ずつ）
 */
function splitTranscript(text, maxChars = 18) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    let rest = raw.trim();
    if (!rest) continue;
    while (Array.from(rest).length > maxChars) {
      const a = Array.from(rest);
      // 切りやすい所ほど高い点: 句読点の後ろ 3 ＞ 助詞の後ろ 2 ＞ ひらがな→漢字・カタカナの境目 1。同じ点なら真ん中に近い所
      const target = a.length / Math.ceil(a.length / maxChars);
      let cut = -1, best = -1;
      for (let i = Math.max(2, Math.floor(maxChars * 0.35)); i <= Math.min(maxChars, a.length - 1); i++) {
        const sc = cutScore(a, i);
        if (sc > best || (sc === best && Math.abs(i - target) < Math.abs(cut - target))) { best = sc; cut = i; }
      }
      if (cut < 0) cut = maxChars;
      out.push(a.slice(0, cut).join('').trim());
      rest = a.slice(cut).join('').trim();
    }
    if (rest) out.push(rest);
  }
  return out.map(s => s.replace(/[。．.]+$/, '')).filter(Boolean);   // 字幕の文末の「。」は付けないのが普通
}

/**
 * 字幕を声の区間に割り当てる。文字数に応じて「話している時間」を分け、区間の切れ目の近くなら切れ目にそろえる
 * chunks: 文字の配列、ranges: 話している区間 [[s, e], ...] → 戻り値 [{ start, end, text }]
 */
function timeCaptions(chunks, ranges) {
  if (!chunks.length || !ranges.length) return [];
  const talk = ranges.reduce((a, [s, e]) => a + (e - s), 0);
  const weight = c => Math.max(1, Array.from(c.replace(/\s/g, '')).length);
  const totalW = chunks.reduce((a, c) => a + weight(c), 0);
  // 話している時間の中の位置 u（0〜talk）→ タイムラインの秒
  const at = (u, preferEnd) => {
    let acc = 0;
    for (const [s, e] of ranges) {
      const d = e - s;
      if (u < acc + d || (preferEnd && u <= acc + d + 1e-9)) return s + (u - acc);
      acc += d;
    }
    return ranges[ranges.length - 1][1];
  };
  // 字幕の切れ目（話している時間の中の位置）。文字数の割合で決めたあと、近い「間（ま）」があればそこへ寄せる
  const bounds = [];
  let u = 0;
  for (let i = 0; i < chunks.length - 1; i++) { u += talk * weight(chunks[i]) / totalW; bounds.push(u); }
  const pauses = [];   // 間 j は ranges[j] と ranges[j+1] のあいだ。その位置（話している時間の中）
  let acc = 0;
  for (let j = 0; j < ranges.length - 1; j++) { acc += ranges[j][1] - ranges[j][0]; pauses.push(acc); }
  const tol = Math.max(0.4, 0.45 * talk / chunks.length);
  const cutAt = bounds.map(() => -1);   // 寄せた間の番号（-1 は寄せない）
  let from = 0;
  for (let i = 0; i < bounds.length; i++) {
    let best = -1, bd = tol;
    for (let j = from; j < pauses.length; j++) { const d = Math.abs(pauses[j] - bounds[i]); if (d < bd) { bd = d; best = j; } }
    if (best >= 0) { cutAt[i] = best; bounds[i] = pauses[best]; from = best + 1; }
  }
  const out = [];
  for (let i = 0; i < chunks.length; i++) {
    const start = i === 0 ? ranges[0][0] : cutAt[i - 1] >= 0 ? ranges[cutAt[i - 1] + 1][0] : at(bounds[i - 1], false);
    const end = i === chunks.length - 1 ? ranges[ranges.length - 1][1] : cutAt[i] >= 0 ? ranges[cutAt[i]][1] : at(bounds[i], true);
    out.push({ start: r3(start), end: r3(Math.max(start + 0.3, end)), text: chunks[i] });
  }
  // 前の字幕は次の字幕の直前まで出しておく（1秒以上の間だけ字幕を消す）。重なりはなくす
  for (let i = 0; i < out.length - 1; i++) {
    const gap = out[i + 1].start - out[i].end;
    if (gap < 1) out[i].end = out[i + 1].start;
  }
  return out;
}

/** 今の字幕の始まり・終わりを、近い声の区間の切れ目（tol 秒以内）にそろえる。戻り値: 動かした数 */
function snapTelopsToSpeech(p, ranges, tol = 0.35, ids) {
  const starts = ranges.map(r => r[0]), ends = ranges.map(r => r[1]);
  const near = (list, t) => { let best = null, bd = tol; for (const x of list) { const d = Math.abs(x - t); if (d <= bd) { bd = d; best = x; } } return best; };
  let n = 0;
  for (const t of p.telops) {
    if (ids && !ids.includes(t.id)) continue;
    if (t.media) continue;
    const s = near(starts, t.start), e = near(ends, t.end);
    const ns = s != null ? s : t.start, ne = e != null ? Math.max(ns + MIN_LEN, e) : t.end;
    if (ns !== t.start || ne !== t.end) { t.start = r3(ns); t.end = r3(Math.max(ns + MIN_LEN, ne)); n++; }
  }
  return n;
}

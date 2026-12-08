/* ============================================================
   KIRIBARI — エディタ（ここから下はブラウザの画面）
   20_app.js: 状態・元に戻す・自動保存・素材とクリップの操作
   ============================================================ */

const $ = id => document.getElementById(id);
const S = { p: newProject(), sel: null, t: 0, zoom: 80, undo: [], redo: [], merge: null, snap: 'edges', showSafe: false, jet: { threshold: -38, minSilence: 0.35 } };
const LS_KEY = 'kiribari:project';
const getMedia = id => S.p.media.find(m => m.id === id);

/** 要素を作る小さな関数: h('div', { class: 'x', onclick: fn }, '文字', 子要素…) */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : String(kid));
  return e;
}

function toast(msg, kind = '', ms = 4000) {
  const t = h('div', { class: 'toast ' + kind }, msg);
  $('toasts').append(t);
  setTimeout(() => t.remove(), ms);
}

/* ---------- 元に戻す / やり直す ---------- */
const snapshot = () => JSON.stringify(S.p);
/** 編集を1回分として記録して実行する。merge に同じ文字列を渡すと、続けての入力を1回にまとめる */
function commit(fn, opts = {}) {
  const now = Date.now();
  const same = opts.merge && S.merge && S.merge.key === opts.merge && now - S.merge.at < 1500;
  if (!same) { S.undo.push(snapshot()); if (S.undo.length > 200) S.undo.shift(); }
  S.redo = [];
  S.merge = opts.merge ? { key: opts.merge, at: now } : null;
  fn(S.p);
  changed(opts);
}
/** ドラッグなどの途中経過は記録せず、終わったときにまとめて1回分にする */
function endGesture(before) {
  if (before !== snapshot()) { S.undo.push(before); S.redo = []; }
  S.merge = null;
  changed();
}
function undo() {
  if (!S.undo.length) return;
  S.redo.push(snapshot()); S.p = JSON.parse(S.undo.pop()); S.merge = null; changed();
}
function redo() {
  if (!S.redo.length) return;
  S.undo.push(snapshot()); S.p = JSON.parse(S.redo.pop()); S.merge = null; changed();
}

/** 何か変わったら呼ぶ: 画面を描き直して自動保存 */
function changed(opts = {}) {
  if (S.sel && !findItem(S.p, S.sel)) S.sel = null;
  const d = projectDuration(S.p);
  if (S.t > d) S.t = d;
  renderMedia();
  renderTimeline();
  if (!opts.keepInspector) renderInspector();
  $('projTitle').value = S.p.title;
  $('bUndo').disabled = !S.undo.length;
  $('bRedo').disabled = !S.redo.length;
  Player.refresh();
  scheduleSave();
}

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(S.p)); } catch (_) { /* 容量不足など */ } }, 400);
}

function select(id, opts = {}) {
  S.sel = id;
  renderTimeline();
  if (!opts.keepInspector) renderInspector();
  Player.refresh();
}

/* ---------- 素材 ---------- */
async function importFiles(files, opts = {}) {
  const list = [...files];
  const proj = list.find(f => fileExt(f.name) === 'json');
  if (proj) { await openProjectFile(proj); return; }
  const subs = list.filter(f => ['srt', 'vtt'].includes(fileExt(f.name)));
  const medias = list.filter(f => mediaKindOf(f));
  for (const f of list) if (!subs.includes(f) && !medias.includes(f)) toast(`${f.name} は読み込めない形式です`, 'warn');
  const added = [];
  let relinked = 0;
  for (const f of medias) {
    const lost = S.p.media.find(m => isMissing(m) && m.name === f.name);
    if (lost) { attachRuntime(lost, f); IDB.put(mediaKey(lost), f); relinked++; continue; }
    try { added.push(await createMediaEntry(f, [...S.p.media, ...added])); }
    catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
  }
  if (relinked) toast(`${relinked} 個の素材をつなぎ直しました`, 'ok');
  const place = opts.place !== undefined ? opts.place : $('cAutoPlace').checked;
  const wasEmpty = !S.p.clips.length && !S.p.audio.length;
  if (added.length) {
    commit(p => {
      for (const m of added) { p.media.push(m); if (place) addMediaToTimeline(p, m, opts); }
    });
    if (wasEmpty && place) zoomFit();
    for (const m of added) if (m.kind === 'audio') detectBeatsFor(m.id, true);
  } else if (relinked) changed();
  for (const f of subs) await importSubtitleFile(f);
}

/** 素材をタイムラインに置く（映像・画像はメインの列の最後、音声は音声トラック） */
function addMediaToTimeline(p, m, opt = {}) {
  if (m.kind === 'audio' || opt.lane === 'audio') {
    const start = isNum(opt.start) ? opt.start : p.audio.length ? Math.max(...p.audio.map(a => a.start + clipLength(a))) : 0;
    const a = { id: nextId('a', p.audio), media: m.id, start: r3(Math.max(0, start)), in: 0, out: r3(m.duration), volume: m.kind === 'audio' ? 0.7 : 1, fadeIn: 0, fadeOut: m.kind === 'audio' ? 1 : 0 };
    p.audio.push(a);
    return a.id;
  }
  // 画面と素材の縦横比が大きく違う（縦の画面に横の動画など）ときは、ぼかし背景で全体を見せる
  const ra = m.width && m.height ? (m.width / m.height) / (p.canvas.width / p.canvas.height) : 1;
  // 画像は注釈・図・商品などの情報が写っていることが多いので、セーフゾーンの中に全体を収める
  // ボタンも避ける設定のときだけ、画像は全体を避けた範囲に収める（ふつうは画面に合わせる）
  const fit = m.kind === 'image' && safeRect(p) && p.canvas.safeArea !== 'natural' ? 'safe' : ra > 1.15 || ra < 1 / 1.15 ? 'blur' : 'cover';
  const c = { id: nextId('c', p.clips), media: m.id, in: 0, out: r3(m.kind === 'image' ? IMAGE_DEFAULT : m.duration), volume: 1, fit, panX: 0, panY: 0, zoom: 1 };
  const idx = isNum(opt.index) ? clamp(opt.index, 0, p.clips.length) : p.clips.length;
  p.clips.splice(idx, 0, c);
  return c.id;
}

function removeMedia(id) {
  const m = getMedia(id);
  if (!m) return;
  const used = S.p.clips.filter(c => c.media === id).length + S.p.audio.filter(a => a.media === id).length + S.p.telops.filter(t => t.media === id).length;
  if (used && !confirm(`「${m.name}」はタイムラインで ${used} か所使われています。素材ごと削除しますか？`)) return;
  commit(p => {
    p.media = p.media.filter(x => x.id !== id);
    p.clips = p.clips.filter(c => c.media !== id);
    p.audio = p.audio.filter(a => a.media !== id);
    p.telops = p.telops.filter(t => t.media !== id);
  });
  if (!S.p.media.some(x => mediaKey(x) === mediaKey(m))) IDB.del(mediaKey(m));
  releaseRuntime(id);
  changed();
}

async function detectBeatsFor(mediaId, quiet) {
  const m = getMedia(mediaId);
  if (!m) return;
  if (!quiet) toast(`「${m.name}」の拍を調べています…`);
  const buf = await decodeMediaAudio(mediaId, 22050);
  const r = buf ? detectBeats(buf) : null;
  if (!r) { if (!quiet) toast('拍が見つかりませんでした', 'warn'); return; }
  commit(p => { const mm = p.media.find(x => x.id === mediaId); if (mm) mm.beats = { bpm: r.bpm, offset: r.offset }; }, { keepInspector: false });
  toast(`「${m.name}」BPM ${r.bpm.toFixed(1)} を検出しました${r.confidence < 0.3 ? '（自信は低め。拍の位置は手で直せます）' : ''}`, 'ok');
}

/** ジェットカット: 映像クリップの無音を切って詰める（1回の「元に戻す」で全部戻る） */
/** 話している区間（タイムラインの秒）。映像の並びが変わらない間は覚えておく */
async function detectSpeech() {
  const key = JSON.stringify([S.p.clips.map(c => [c.media, c.in, c.out]), S.jet.threshold]);
  if (S.speech && S.speech.key === key) return S.speech.ranges;
  const perClip = {};
  for (const c of S.p.clips) {
    const m = getMedia(c.media);
    if (!m || m.kind !== 'video' || isMissing(m)) continue;
    const buf = await decodeMediaAudio(m.id, 22050);
    if (buf) perClip[c.id] = findSoundRanges(buf, c.in, c.out, Object.assign({}, S.jet, SPEECH_OPT));
  }
  const ranges = speechOnTimeline(S.p, perClip);
  S.speech = { key, ranges };
  return ranges;
}

async function jetCut(ids) {
  if (!ids.length) return;
  Player.pause();
  toast('音を調べています…');
  const plan = [];
  for (const id of ids) {
    const c = S.p.clips.find(x => x.id === id);
    const m = c && getMedia(c.media);
    if (!m || m.kind !== 'video' || isMissing(m)) continue;
    const buf = await decodeMediaAudio(m.id, 22050);
    if (!buf) { toast(`「${m.name}」は音声が読めないので飛ばしました`, 'warn'); continue; }
    plan.push({ id, ranges: findSoundRanges(buf, c.in, c.out, S.jet) });
  }
  if (!plan.length) return;
  let removed = 0, pieces = 0, emptied = 0;
  commit(p => {
    for (const { id, ranges } of plan) {
      if (!ranges.length) { emptied++; continue; }
      const r = applyJetCut(p, id, ranges);
      removed += r.removed; pieces += r.pieces;
    }
  });
  if (emptied) toast(`${emptied} 個のクリップは全部が無音と判定されたので、そのままにしました（「無音とみなす音」を弱めてください）`, 'warn');
  if (removed > 0) toast(`無音を ${removed.toFixed(1)} 秒切りました（${pieces} 個に分けました）。長さ ${fmtTime(projectDuration(S.p))}`, 'ok');
  else if (!emptied) toast('切る無音は見つかりませんでした');
}

/** 画像を挿絵として重ねる（テロップの列に置く）。大事なものとして扱い、セーフゾーンの中に収める */
function addOverlayAt(t, m) {
  const d = projectDuration(S.p);
  const start = r3(clamp(t, 0, Math.max(0, d - 0.1)));
  let id;
  commit(p => {
    const tl = { id: nextId('t', p.telops), start, end: r3(Math.max(start + 0.5, d > 0 ? Math.min(d, start + 3) : start + 3)), text: m.name.replace(/\.[^.]+$/, ''), style: 'img', media: m.id, imgW: 0.5 };
    p.telops.push(tl); id = tl.id;
  });
  select(id);
}

/* ---------- テロップ・エフェクト・クリップの操作 ---------- */
function addTelopAt(t, opts = {}) {
  const d = projectDuration(S.p);
  const start = r3(clamp(t, 0, Math.max(0, d - 0.1)));
  const end = r3(d > 0 ? Math.min(d, start + 2) : start + 2);
  let id;
  commit(p => {
    const prev = S.sel && findItem(p, S.sel);
    const style = opts.style || (prev && prev.kind === 'telop' ? prev.item.style : (safeRect(p) ? 'short' : 'default'));
    const tl = { id: nextId('t', p.telops), start, end: Math.max(end, start + 0.5), text: opts.text || 'テキスト', style };
    p.telops.push(tl); id = tl.id;
  });
  select(id);
  setTimeout(() => { const ta = document.querySelector('#inspector textarea'); if (ta) { ta.focus(); ta.select(); } }, 0);
}

function addEffectAt(type, t) {
  const d = projectDuration(S.p);
  const start = r3(clamp(t, 0, Math.max(0, d - 0.1)));
  const len = type === 'impact' || type === 'flash' || type === 'punch' ? 0.8 : EFFECTS[type].beat ? 8 : 2;
  let id;
  commit(p => {
    const e = { id: nextId('e', p.effects), type, start, end: r3(d > 0 ? Math.min(d, start + len) : start + len), strength: 1 };
    if (EFFECTS[type].beat) e.sync = 'offbeat';
    if (type === 'mosaic' || type === 'blur') Object.assign(e, type === 'mosaic' ? { x: 0.35, y: 0.3, w: 0.3, h: 0.35 } : {});
    if (e.end - e.start < MIN_LEN) e.end = e.start + len;
    p.effects.push(e); id = e.id;
  });
  select(id);
  if (!EFFECTS[type].beat || beatTimes(S.p).beats.length) return;
  toast('拍に合わせるエフェクトは、BGM の拍が分かっているときに動きます（BGM を音声トラックに入れると自動で検出します）', 'warn', 6000);
}

/** 再生位置で分割（選んでいるテロップ・エフェクト・音声があればそれ、なければ映像） */
function splitAtPlayhead() {
  const t = S.t;
  const f = S.sel && findItem(S.p, S.sel);
  if (f && (f.kind === 'telop' || f.kind === 'effect') && t > f.item.start + MIN_LEN && t < f.item.end - MIN_LEN) {
    commit(p => {
      const g = findItem(p, S.sel);
      const b = deepCopy(g.item);
      b.id = nextId(g.kind === 'telop' ? 't' : 'e', g.list);
      g.item.end = r3(t); b.start = r3(t);
      g.list.splice(g.index + 1, 0, b);
    });
    return;
  }
  if (f && f.kind === 'audio' && t > f.item.start + MIN_LEN && t < f.item.start + clipLength(f.item) - MIN_LEN) {
    commit(p => {
      const g = findItem(p, S.sel);
      const b = deepCopy(g.item);
      b.id = nextId('a', g.list);
      const cut = r3(g.item.in + (t - g.item.start));
      g.item.out = cut; g.item.fadeOut = 0; b.in = cut; b.start = r3(t); b.fadeIn = 0;
      g.list.splice(g.index + 1, 0, b);
    });
    return;
  }
  const L = clipAtTime(S.p, t);
  if (!L || t - L.start < MIN_LEN || L.end - t < MIN_LEN) { toast('ここでは分割できません'); return; }
  let newId;
  commit(p => {
    const i = p.clips.findIndex(c => c.id === L.clip.id);
    const a = p.clips[i], b = deepCopy(a);
    b.id = nextId('c', p.clips); newId = b.id;
    const cut = r3(a.in + (t - L.start));
    a.out = cut; b.in = cut;
    if (getMedia(a.media).kind === 'image') { b.in = 0; b.out = r3(L.end - t); a.in = 0; a.out = r3(t - L.start); }
    p.clips.splice(i + 1, 0, b);
  });
  select(newId);
}

function deleteSelected() {
  const f = S.sel && findItem(S.p, S.sel);
  if (!f) return;
  commit(p => { const g = findItem(p, S.sel); g.list.splice(g.index, 1); });
  S.sel = null; changed();
}

function duplicateSelected() {
  const f = S.sel && findItem(S.p, S.sel);
  if (!f) return;
  let id;
  commit(p => {
    const g = findItem(p, S.sel);
    const b = deepCopy(g.item);
    b.id = nextId({ clip: 'c', audio: 'a', telop: 't', effect: 'e' }[g.kind], g.list);
    if (g.kind === 'telop' || g.kind === 'effect') { const len = b.end - b.start; b.start = r3(g.item.end); b.end = r3(b.start + len); }
    if (g.kind === 'audio') b.start = r3(g.item.start + clipLength(g.item));
    g.list.splice(g.index + 1, 0, b); id = b.id;
  });
  select(id);
}

/* ---------- プロジェクトの保存・読み込み ---------- */
function saveProjectFile() {
  const name = (S.p.title || 'project').replace(/[\\/:*?"<>|]+/g, '_') + '.kiribari.json';
  downloadBlob(new Blob([JSON.stringify(S.p, null, 1)], { type: 'application/json' }), name);
  toast('プロジェクトを保存しました。素材ファイルは入っていないので、別の環境で開くときは同じファイルを読み込み直してください。', 'ok', 6000);
}

async function openProjectFile(file) {
  let raw;
  try { raw = JSON.parse(await file.text()); } catch (_) { toast('JSON として読めませんでした', 'err'); return; }
  await loadProject(raw, true);
}

async function loadProject(raw, record) {
  let res;
  try { res = normalizeProject(raw); } catch (e) { toast(e.message, 'err'); return; }
  Player.pause();
  if (record) { S.undo.push(snapshot()); S.redo = []; }
  for (const id of [...MediaRT.keys()]) if (!res.project.media.some(m => m.id === id)) releaseRuntime(id);
  S.p = res.project; S.sel = null; S.t = 0;
  // id が同じでも中身が違う素材は付け替える
  for (const m of S.p.media) { const rt = MediaRT.get(m.id); if (rt && (rt.file.name !== m.name || rt.file.size !== m.size)) releaseRuntime(m.id); }
  await restoreStoredMedia(S.p);
  changed();
  zoomFit();
  if (res.warnings.length) toast('読み込みの注意:\n' + res.warnings.slice(0, 6).join('\n') + (res.warnings.length > 6 ? `\n…ほか ${res.warnings.length - 6} 件` : ''), 'warn', 8000);
  const missing = S.p.media.filter(isMissing);
  if (missing.length) toast(`見つからない素材が ${missing.length} 個あります。左の素材一覧の「選ぶ」か、同じ名前のファイルをドロップしてつなぎ直してください。`, 'warn', 8000);
}

function newProjectAction() {
  if ((S.p.clips.length || S.p.telops.length) && !confirm('今のプロジェクトを閉じて、新しく始めますか？（「元に戻す」で戻せます）')) return;
  Player.pause();
  S.undo.push(snapshot()); S.redo = [];
  for (const id of [...MediaRT.keys()]) releaseRuntime(id);
  S.p = newProject(); S.sel = null; S.t = 0;
  pruneStoredMedia(S.p);
  changed();
}

async function importSubtitleFile(file) {
  const subs = parseSubtitles(await file.text());
  if (!subs.length) { toast(`${file.name} に字幕が見つかりませんでした`, 'warn'); return; }
  commit(p => {
    for (const s of subs) p.telops.push({ id: nextId('t', p.telops), start: s.start, end: s.end, text: s.text, style: 'subtitle' });
    p.telops.sort((a, b) => a.start - b.start);
  });
  toast(`${subs.length} 件の字幕をテロップにしました`, 'ok');
}

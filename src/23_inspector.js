/* 23_inspector.js — 右のパネル（選んだものの設定。何も選んでいないときはプロジェクトの設定） */

let galleryCat = '基本', galleryFor = null;
const thumbCache = new Map();

function styleThumb(name) {
  const custom = S.p.styles[name];
  const key = name + '|' + (custom ? JSON.stringify(custom) : '');
  if (thumbCache.has(key)) return thumbCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 144;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 144);
  g.addColorStop(0, '#3a4256'); g.addColorStop(1, '#1b1e27');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.arc(128, 70, 26, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(128, 150, 60, 45, 0, 0, Math.PI * 2); ctx.fill();
  const st = getStyle(S.p, name);
  const fake = { canvas: { width: 768, height: 432 }, styles: S.p.styles };
  const tl = { id: 'thumb-' + name, start: 0, end: 2.4, text: st.label || name, style: name, x: 0.5, y: st.shape === 'band' ? 0.5 : 0.48 };
  ctx.save(); ctx.scale(256 / 768, 144 / 432);
  try { drawTelop(ctx, fake, tl, 1.2, 0.85); } catch (_) { /* 描けないスタイルは空 */ }
  ctx.restore();
  const url = c.toDataURL('image/png');
  thumbCache.set(key, url);
  return url;
}

/* ---------- 入力部品 ---------- */
function row(label, ...ctl) { return h('div', { class: 'row' }, h('span', { class: 'lab' }, label), h('div', { class: 'ctl' }, ...ctl)); }
function timeBox(value, onSet) {
  return h('input', { type: 'text', class: 'time', value: value.toFixed(2), title: '秒（1:23.45 の形でも入力できます）',
    onchange: e => { const v = parseTime(e.target.value); if (isFinite(v)) onSet(v); else e.target.value = value.toFixed(2); } });
}
function rangeBox(value, min, max, step, onSet, fmt = v => v.toFixed(2)) {
  const val = h('span', { class: 'val' }, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value, style: 'flex:1',
    oninput: e => { val.textContent = fmt(+e.target.value); onSet(+e.target.value, true); },
    onchange: e => onSet(+e.target.value, false) });
  return [inp, val];
}
function selectBox(options, value, onSet) {
  const s = h('select', { onchange: e => onSet(e.target.value) });
  for (const o of options) s.append(h('option', { value: o.value, selected: o.value === value }, o.label));
  return s;
}
/* パソコンに入っている書体（極太の見出し用フォントなど）を使う。一覧は Chrome・Edge だけ（許可を求められます）。名前を書いてもよい */
let localFonts = null;
async function loadLocalFonts() {
  if (localFonts) return localFonts;
  if (!window.queryLocalFonts) { toast('このブラウザでは書体の一覧を読めません（Chrome・Edge で使えます）。書体の名前を直接書くこともできます', 'warn'); return []; }
  try { localFonts = [...new Set((await window.queryLocalFonts()).map(f => f.family))].sort((a, b) => a.localeCompare(b, 'ja')); }
  catch (e) { toast('書体の一覧を読めませんでした（許可されなかったなど）', 'warn'); return []; }
  return localFonts;
}
const fontValue = fam => `"${String(fam).replace(/["\\]/g, '').trim()}",${FONT_GOTHIC}`;
const fontFamilyOf = v => { const m = /^"([^"]+)"/.exec(v || ''); return m && !FONT_CHOICES.some(f => f.value === v) ? m[1] : ''; };
function fontPicker(cur, onPick) {
  const list = h('datalist', { id: 'localFontList' }, ...(localFonts || []).map(f => h('option', { value: f })));
  const inp = h('input', { type: 'text', list: 'localFontList', placeholder: '書体の名前（例: Noto Sans JP）', value: fontFamilyOf(cur),
    onchange: e => { const v = e.target.value.trim(); if (v) onPick(v); } });
  const btn = h('button', { class: 'small', title: 'パソコンに入っている書体の一覧を読む', onclick: async () => {
    const fams = await loadLocalFonts();
    list.replaceChildren(...fams.map(f => h('option', { value: f })));
    if (fams.length) { toast(`${fams.length} 個の書体を読みました。欄に名前の一部を入れると候補が出ます`, 'ok'); inp.focus(); }
  } }, '一覧');
  return [inp, list, btn];
}
const opts = obj => Object.entries(obj).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v.label }));
/** 選んでいる項目を編集する（記録付き） */
function editSel(fn, merge, keepInspector) {
  const id = S.sel;
  commit(p => { const f = findItem(p, id); if (f) fn(f.item, p); }, { merge: merge ? merge + id : null, keepInspector });
}
/** スライダーを動かしている途中は記録をまとめる */
const live = (key, fn) => (v, dragging) => editSel(it => fn(it, v), key, dragging);

function renderInspector() {
  const box = $('inspector');
  const keepScroll = box.scrollTop;
  box.innerHTML = '';
  const f = S.sel && findItem(S.p, S.sel);
  if (!f) renderSettings(box);
  else if (f.kind === 'telop') renderTelopPanel(box, f.item);
  else if (f.kind === 'effect') renderEffectPanel(box, f.item);
  else if (f.kind === 'clip') renderClipPanel(box, f.item);
  else if (f.kind === 'audio') renderAudioPanel(box, f.item);
  box.scrollTop = keepScroll;
}

function head(kind, label, id) {
  return h('div', { class: 'insp-title' }, h('span', { class: 'tag ' + kind }, label), h('span', { class: 'muted' }, id),
    h('span', { class: 'grow' }), h('button', { class: 'small', title: '複製（Ctrl+D）', onclick: duplicateSelected }, '複製'),
    h('button', { class: 'small danger', title: '削除（Delete）', onclick: deleteSelected }, '削除'));
}

function timingRows(it) {
  return [
    row('開始', timeBox(it.start, v => editSel(x => { x.start = r3(clamp(v, 0, x.end - MIN_LEN)); })),
      h('button', { class: 'small', title: '再生位置を開始にする', onclick: () => editSel(x => { x.start = r3(clamp(S.t, 0, x.end - MIN_LEN)); }) }, '◀ 再生位置')),
    row('終了', timeBox(it.end, v => editSel(x => { x.end = r3(Math.max(x.start + MIN_LEN, v)); })),
      h('button', { class: 'small', title: '再生位置を終了にする', onclick: () => editSel(x => { x.end = r3(Math.max(x.start + MIN_LEN, S.t)); }) }, '再生位置 ▶')),
    row('長さ', h('span', { class: 'muted' }, `${(it.end - it.start).toFixed(2)} 秒`),
      h('button', { class: 'small', title: '最初から最後まで出す（固定のタイトルなど）', onclick: () => editSel((x, p) => { const d = projectDuration(p); if (d > MIN_LEN) { x.start = 0; x.end = r3(d); } }) }, '動画全体に')),
  ];
}

/** 効果音を選ぶ行（テロップ・エフェクト共通）。始まりで鳴る */
function seRow(it) {
  const opts = [{ value: '', label: 'なし' }, ...SFX_NAMES.map(n => ({ value: n, label: SFX[n].label }))];
  const sel = selectBox(opts, it.se || '', v => { editSel(x => { if (v) x.se = v; else { delete x.se; delete x.seVolume; } }); if (v) SfxPlayer.play(v, isNum(it.seVolume) ? it.seVolume : 1); });
  const rows = [row('効果音', sel, h('button', { class: 'small', title: '試しに鳴らす', disabled: !it.se || null, onclick: () => SfxPlayer.play(it.se, isNum(it.seVolume) ? it.seVolume : 1) }, '▶'))];
  if (it.se) rows.push(row('音の大きさ', ...rangeBox(isNum(it.seVolume) ? it.seVolume : 1, 0, 2, 0.05, live('sev', (x, v) => { x.seVolume = r3(v); }), v => Math.round(v * 100) + '%')));
  return rows;
}

/* ---------- テロップ ---------- */
function renderTelopPanel(box, t) {
  const st = resolveTelop(S.p, t);
  const im = t.media ? getMedia(t.media) : null;
  box.append(head('telop', t.media ? '挿絵' : 'テロップ', t.id));
  if (t.media) {
    box.append(row('画像', h('span', {}, im ? im.name : '（素材がありません）')));
    box.append(row('名前', h('input', { type: 'text', value: t.text, oninput: e => editSel(x => { x.text = e.target.value || '挿絵'; }, 'text', true) })));
    box.append(row('大きさ', ...rangeBox(isNum(t.imgW) ? t.imgW : 0.5, 0.05, 1, 0.01, live('imgW', (x, v) => { x.imgW = r3(v); }), v => '画面の幅の ' + Math.round(v * 100) + '%')));
    const adv = h('details', { class: 'more', open: t.important === false || t.keep ? true : null }, h('summary', {}, '端にかかってよいか（ふつうは変えなくてよい）'));
    adv.append(row('扱い', selectBox([
      { value: 'important', label: '大事なもの（図・注釈・商品など）：隠れない所に置く（ふつう）' },
      { value: 'deco', label: '飾り：画面の端やボタンの下にかかってもよい' }], t.important === false ? 'deco' : 'important',
      v => editSel(x => { if (v === 'deco') { x.important = false; delete x.keep; } else delete x.important; }))));
    if (t.important !== false) {
      // 人物・キャラの挿絵: 顔など大事な部分だけ内側に置き、体は画面の端やボタンの下にかかってもよい
      const custom = Array.isArray(t.keep);
      const kopts = Object.entries(KEEP_AREAS).map(([value, a]) => ({ value, label: a.label }));
      if (custom) kopts.push({ value: 'custom', label: `指定した範囲（${t.keep.map(v => Math.round(v * 100)).join(', ')}%）` });
      adv.append(row('大事な部分', selectBox(kopts, custom ? 'custom' : t.keep || 'all',
        v => editSel(x => { if (v === 'all') delete x.keep; else if (v !== 'custom') x.keep = v; }))));
      adv.append(h('p', { class: 'small' }, '人物やキャラを大きく見せたいときは「顔のあたり」に。顔だけは隠れない所に置き、体は画面の端にかかってもよくなります。'));
    }
    box.append(adv);
  } else {
    const ta = h('textarea', { rows: 3, placeholder: '文字（改行できます）', oninput: e => editSel(x => { x.text = e.target.value || ' '; }, 'text', true) }, t.text);
    box.append(ta);
    // 大事な言葉だけ色を変える: 文字を選んで押すと {　} で囲む
    box.append(h('div', { class: 'row-btns' },
      h('button', { class: 'small', title: '選んだ言葉を {　} で囲み、強調の色にします', onmousedown: e => e.preventDefault(), onclick: () => {
        const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
        if (a === b) { toast('色を変えたい言葉を選んでから押してください', 'warn'); return; }
        editSel(x => { x.text = v.slice(0, a) + '{' + v.slice(a, b) + '}' + v.slice(b); });
      } }, '選んだ言葉を強調'),
      h('span', { class: 'muted small' }, '{　} で囲んだ言葉は強調の色になります')));
  }
  box.append(...timingRows(t));
  box.append(...seRow(t));

  box.append(h('h3', {}, 'スタイル'));
  const cats = [...new Set(allStyleNames(S.p).map(n => (S.p.styles[n] && !STYLE_PRESETS[n]) ? '独自' : getStyle(S.p, n).cat || 'その他'))];
  const curCat = (S.p.styles[t.style] && !STYLE_PRESETS[t.style]) ? '独自' : getStyle(S.p, t.style).cat;
  if (galleryFor !== t.id || !cats.includes(galleryCat)) { galleryCat = curCat || cats[0]; galleryFor = t.id; }
  const tabs = h('div', { class: 'gallery-tabs' });
  for (const c of cats) tabs.append(h('button', { class: c === galleryCat ? 'on' : '', onclick: () => { galleryCat = c; renderInspector(); } }, c));
  const grid = h('div', { class: 'gallery' });
  for (const name of allStyleNames(S.p)) {
    const cat = (S.p.styles[name] && !STYLE_PRESETS[name]) ? '独自' : getStyle(S.p, name).cat || 'その他';
    if (cat !== galleryCat) continue;
    grid.append(h('div', { class: 'sw' + (name === t.style ? ' cur' : ''), title: name, onclick: () => editSel(x => {
      x.style = name;
      // スタイルを替えたら、そのスタイル既定の動き・位置が出るように個別指定を外す
      for (const k of ['animIn', 'animOut', 'loop', 'position']) delete x[k];
    }) }, h('img', { src: styleThumb(name), alt: '' }), h('span', {}, getStyle(S.p, name).label || name)));
  }
  box.append(tabs, grid);

  box.append(h('h3', {}, '位置と動き'));
  const posSel = selectBox([{ value: '', label: `スタイルのまま（${(POSITIONS[getStyle(S.p, t.style).position] || POSITIONS.bottom).label}）` }, ...opts(POSITIONS)], t.position || '', v => editSel(x => { if (v) x.position = v; else delete x.position; delete x.x; delete x.y; }));
  if (!t.media) box.append(row('書き方', selectBox([{ value: 'h', label: '横書き' }, { value: 'v', label: '縦書き（右の列から）' }], st.vertical ? 'v' : 'h',
    v => editSel(x => { if ((v === 'v') === !!getStyle(S.p, x.style).vertical) delete x.vertical; else x.vertical = v === 'v'; }))));
  box.append(row('位置', posSel));
  if (isNum(t.x)) box.append(row('', h('span', { class: 'muted' }, `自由な位置（${t.x.toFixed(2)}, ${t.y.toFixed(2)}）`), h('button', { class: 'small', onclick: () => editSel(x => { delete x.x; delete x.y; }) }, '戻す')));
  else box.append(row('', h('span', { class: 'muted' }, 'プレビューのテロップをドラッグして動かせます')));
  const animSel = (key, table) => selectBox([{ value: '', label: `スタイルのまま（${table[getStyle(S.p, t.style)[key]].label}）` }, ...opts(table)], t[key] || '', v => editSel(x => { if (v) x[key] = v; else delete x[key]; }));
  box.append(row('登場', animSel('animIn', ANIMATIONS)), row('退場', animSel('animOut', ANIMATIONS)), row('表示中', animSel('loop', LOOPS)));
  box.append(row('動きの速さ', ...rangeBox(isNum(t.animDuration) ? t.animDuration : 0.35, 0.05, 1.5, 0.05, live('ad', (x, v) => { x.animDuration = v; }), v => v.toFixed(2) + '秒')));

  const more = h('details', { class: 'more', open: !!localStorage.getItem('kiribari:moreOpen') || null, ontoggle: e => e.target.open ? localStorage.setItem('kiribari:moreOpen', '1') : localStorage.removeItem('kiribari:moreOpen') }, h('summary', {}, 'このテロップだけ見た目を変える'));
  const ov = (label, key, ctl) => row(label, ...[].concat(ctl), t[key] !== undefined ? h('button', { class: 'reset', title: 'スタイルの値に戻す', onclick: () => editSel(x => { delete x[key]; }) }, '戻す') : null);
  const color = key => h('input', { type: 'color', value: toHex(st[key]), oninput: e => editSel(x => { x[key] = e.target.value; }, 'c' + key, true), onchange: () => renderInspector() });
  more.append(...[
    ov('書体', 'font', selectBox([...FONT_CHOICES, ...(FONT_CHOICES.some(f => f.value === st.font) ? [] : [{ label: fontFamilyOf(st.font) || 'その他', value: st.font }])], st.font, v => editSel(x => { x.font = v; }))),
    row('パソコンの書体', fontPicker(st.font, fam => editSel(x => { x.font = fontValue(fam); }))),
    ov('大きさ', 'size', rangeBox(st.size, 12, 240, 1, live('size', (x, v) => { x.size = v; }), v => String(Math.round(v)))),
    ov('文字の色', 'color', [color('color'), st.gradient ? h('span', { class: 'muted' }, 'グラデ') : null]),
    ov('強調の色', 'hiColor', [color('hiColor'), h('span', { class: 'muted' }, '文字を {　} で囲んだ所')]),
    ov('文字の太さ', 'bold', rangeBox(st.bold || 0, 0, 12, 0.5, live('bold', (x, v) => { x.bold = v; }), v => v ? '+' + v : 'ふつう')),
    ov('フチの色', 'stroke', color('stroke')),
    ov('フチの太さ', 'strokeWidth', rangeBox(st.strokeWidth, 0, 40, 1, live('sw', (x, v) => { x.strokeWidth = v; }), v => String(Math.round(v)))),
    ov('形', 'shape', selectBox(opts(SHAPES), st.shape, v => editSel(x => { x.shape = v; if (v !== 'none' && !st.fill) x.fill = '#ffffff'; }))),
    st.shape !== 'none' ? ov('形の色', 'fill', color('fill')) : null,
    ['bubble', 'oval', 'thought', 'chat'].includes(st.shape) ? ov('しっぽ', 'tail', selectBox(opts(TAILS), st.tail, v => editSel(x => { x.tail = v; }))) : null,
    ov('飾り', 'deco', selectBox(opts(DECOS), st.deco, v => editSel(x => { x.deco = v; }))),
    ov('灰色に沈めない', 'keepColor', h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.keepColor || null, onchange: e => editSel(x => { x.keepColor = e.target.checked; }) }), '「灰色に沈める」演出でも色を残す')),
    ov('傾き', 'rotate', rangeBox(st.rotate, -45, 45, 1, live('rot', (x, v) => { x.rotate = v; }), v => Math.round(v) + '°')),
  ].filter(Boolean));
  box.append(more);

  const bt = beatTimes(S.p);
  if (bt.beats.length) {
    box.append(h('div', { class: 'row-btns' }, h('span', { class: 'muted' }, 'このテロップを'),
      h('button', { class: 'small', onclick: () => editSel((x, p) => quantizeTelops(p, 'beat', [x.id])) }, '表拍に合わせる'),
      h('button', { class: 'small', onclick: () => editSel((x, p) => quantizeTelops(p, 'offbeat', [x.id])) }, '裏拍に合わせる')));
  }
}

function toHex(c) {
  if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) return c;
  if (typeof c === 'string' && /^#[0-9a-f]{3}$/i.test(c)) return '#' + [...c.slice(1)].map(x => x + x).join('');
  const m = /rgba?\((\d+)\D+(\d+)\D+(\d+)/.exec(c || '');
  if (m) return '#' + [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('');
  return '#ffffff';
}

/* ---------- エフェクト ---------- */
function renderEffectPanel(box, e) {
  const ef = EFFECTS[e.type];
  box.append(head('effect', 'エフェクト', e.id));
  box.append(h('p', { class: 'muted' }, ef.desc || ''));
  box.append(...timingRows(e));
  box.append(row('強さ', ...rangeBox(e.strength, 0, 3, 0.05, live('str', (x, v) => { x.strength = v; }))));
  box.append(...seRow(e));
  if (ef.focus) {
    box.append(row('寄る先', h('span', { class: 'muted' }, isNum(e.x) ? `x ${Math.round(e.x * 100)}% / y ${Math.round(e.y * 100)}%` : '画面の真ん中'),
      isNum(e.x) ? h('button', { class: 'small', onclick: () => editSel(x => { delete x.x; delete x.y; }) }, '真ん中に戻す') : null));
    box.append(h('p', { class: 'muted' }, 'プレビューをクリックすると、そこ（顔など）に向かって寄ります。'));
  }
  if (ef.beat) box.append(row('合わせる拍', selectBox([{ value: 'beat', label: '表拍' }, { value: 'offbeat', label: '裏拍' }, { value: 'both', label: '表拍と裏拍' }], e.sync || 'beat', v => editSel(x => { x.sync = v; }))));
  if (['flash', 'beat-flash', 'fade-black', 'sparkle', 'lines', 'snow', 'confetti', 'hearts', 'petals', 'impact'].includes(e.type)) {
    box.append(row('色', h('input', { type: 'color', value: toHex(e.color || (e.type === 'fade-black' || e.type === 'lines' ? '#000000' : '#ffffff')), onchange: ev => editSel(x => { x.color = ev.target.value; }) }),
      e.color ? h('button', { class: 'reset', onclick: () => editSel(x => { delete x.color; }) }, '戻す') : null));
  }
  if (ef.region) {
    box.append(h('h3', {}, '範囲'));
    box.append(h('p', { class: 'muted' }, hasRegion(e) ? `x ${e.x.toFixed(2)} / y ${e.y.toFixed(2)} / 幅 ${e.w.toFixed(2)} / 高さ ${e.h.toFixed(2)}` : '画面全体'));
    box.append(h('p', { class: 'muted' }, 'プレビューをドラッグすると、その範囲だけにかかります（顔や看板を隠すときに）。'));
    if (hasRegion(e)) box.append(h('button', { class: 'small', onclick: () => editSel(x => { delete x.x; delete x.y; delete x.w; delete x.h; }) }, '画面全体にする'));
  }
  box.append(h('h3', {}, '種類を変える'));
  const grid = h('div', { class: 'eff-grid' });
  for (const [k, v] of Object.entries(EFFECTS)) grid.append(h('button', { class: k === e.type ? 'cur' : '', title: v.desc || '', onclick: () => editSel(x => { x.type = k; if (v.beat && !x.sync) x.sync = 'beat'; if (!v.beat) delete x.sync; if (!v.focus && !v.region) { delete x.x; delete x.y; } if (!v.region) { delete x.w; delete x.h; } }) }, `${v.label}`));
  box.append(grid);
}

/* ---------- 映像クリップ ---------- */
function renderClipPanel(box, c) {
  const m = getMedia(c.media);
  const L = layoutClips(S.p).find(l => l.clip.id === c.id);
  box.append(head('clip', m && m.kind === 'image' ? '画像' : '映像', c.id));
  box.append(row('素材', h('span', {}, m ? m.name : '?')));
  box.append(row('置き場所', h('span', { class: 'muted' }, `${fmtTime(L.start)} 〜 ${fmtTime(L.end)}`)));
  if (m && m.kind === 'image') {
    box.append(row('表示時間', timeBox(clipLength(c), v => editSel(x => { x.in = 0; x.out = r3(clamp(v, MIN_LEN, IMAGE_MAX)); }))));
  } else {
    box.append(row('使う範囲', timeBox(c.in, v => editSel(x => { x.in = r3(clamp(v, 0, x.out - MIN_LEN)); })), h('span', {}, '〜'),
      timeBox(c.out, v => editSel(x => { x.out = r3(clamp(v, x.in + MIN_LEN, m ? m.duration : v)); }))));
    box.append(row('', h('span', { class: 'muted' }, `元の長さ ${fmtTime(m ? m.duration : 0)}・使う長さ ${fmtTime(clipLength(c))}`)));
    box.append(row('音量', ...rangeBox(c.volume, 0, 2, 0.05, live('vol', (x, v) => { x.volume = v; }), v => Math.round(v * 100) + '%')));
  }
  box.append(h('h3', {}, '画面への合わせ方'));
  box.append(row('合わせ方', selectBox(opts(FIT_MODES), c.fit, v => editSel(x => { x.fit = v; if (v === 'split') { if (!x.cam) x.cam = 'br'; if (!x.splitRatio) x.splitRatio = 0.58; } }))));
  box.append(row('拡大', ...rangeBox(c.zoom || 1, 1, 4, 0.01, live('zoom', (x, v) => { x.zoom = r3(v); }), v => Math.round(v * 100) + '%')));
  box.append(row('横の位置', ...rangeBox(c.panX || 0, -1, 1, 0.01, live('panX', (x, v) => { x.panX = r3(v); }), v => v === 0 ? '中央' : (v < 0 ? '左 ' : '右 ') + Math.round(Math.abs(v) * 100))));
  box.append(row('縦の位置', ...rangeBox(c.panY || 0, -1, 1, 0.01, live('panY', (x, v) => { x.panY = r3(v); }), v => v === 0 ? '中央' : (v < 0 ? '上 ' : '下 ') + Math.round(Math.abs(v) * 100))));
  if (c.fit === 'split') {
    const custom = Array.isArray(c.cam);
    const spots = Object.entries(CAM_SPOTS).map(([value, s]) => ({ value, label: s.label }));
    if (custom) spots.push({ value: 'custom', label: '指定した範囲' });
    box.append(row('顔の場所', selectBox(spots, custom ? 'custom' : c.cam || 'br', v => editSel(x => { if (v !== 'custom') x.cam = v; }))));
    box.append(row('上の大きさ', ...rangeBox(c.splitRatio || 0.58, 0.3, 0.8, 0.01, live('splitR', (x, v) => { x.splitRatio = r3(v); }), v => '画面の ' + Math.round(v * 100) + '%')));
    box.append(h('p', { class: 'muted small' }, '元の映像のワイプ（配信者の顔）がある場所を選ぶと、下に大きく出ます。上の映像は「拡大」「横の位置」で見せる所を決めます。'));
  }
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', title: '上にゲーム画面、下に配信者の顔（ワイプ）を大きく。切り抜き動画の定番', onclick: () => editSel(x => { x.fit = 'split'; if (!x.cam) x.cam = 'br'; if (!x.splitRatio) x.splitRatio = 0.58; x.zoom = 1; x.panX = 0; x.panY = 0; }) }, '上下に分ける（ゲーム＋顔）'),
    h('button', { class: 'small', title: '縦の画面に横の動画を置くとき、人物を大きく見せる', onclick: () => editSel(x => { x.fit = 'cover'; x.zoom = 1; x.panX = 0; x.panY = 0; }) }, '縦に切り抜く'),
    h('button', { class: 'small', onclick: () => editSel(x => { x.fit = 'blur'; x.zoom = 1; x.panX = 0; x.panY = 0; }) }, 'ぼかし背景'),
    h('button', { class: 'small', onclick: () => editSel(x => { x.zoom = 1; x.panX = 0; x.panY = 0; }) }, '位置を戻す')));
  if (m && m.kind === 'video') {
    box.append(h('h3', {}, 'ジェットカット（無音を詰める）'));
    box.append(h('p', { class: 'muted small' }, 'しゃべっていない所を自動で切って、テンポよく詰めます。テロップとエフェクトも一緒に前へ寄せます。'));
    box.append(row('無音とみなす音', selectBox([
      { value: '-48', label: 'とても小さい音だけ（切りすぎない）' }, { value: '-38', label: '小さい音（ふつう）' }, { value: '-30', label: 'やや小さい音（よく切る）' }, { value: '-24', label: '環境音も無音扱い（強め）' }],
      String(S.jet.threshold), v => { S.jet.threshold = +v; })));
    box.append(row('切る無音の長さ', selectBox([
      { value: '0.2', label: '0.2秒以上（かなり詰める）' }, { value: '0.35', label: '0.35秒以上（ふつう）' }, { value: '0.6', label: '0.6秒以上（間を残す）' }, { value: '1', label: '1秒以上（長い間だけ）' }],
      String(S.jet.minSilence), v => { S.jet.minSilence = +v; })));
    box.append(h('div', { class: 'row-btns' },
      h('button', { class: 'accent', onclick: () => jetCut([c.id]) }, '✂ このクリップを詰める'),
      h('button', { class: 'small', onclick: () => jetCut(S.p.clips.filter(x => { const mm = getMedia(x.media); return mm && mm.kind === 'video'; }).map(x => x.id)) }, '全部の動画を詰める')));
  }
  const i = S.p.clips.findIndex(x => x.id === c.id);
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', disabled: i <= 0 || null, onclick: () => editSel((x, p) => { const k = p.clips.indexOf(x); p.clips.splice(k, 1); p.clips.splice(k - 1, 0, x); }) }, '◀ 前へ'),
    h('button', { class: 'small', disabled: i >= S.p.clips.length - 1 || null, onclick: () => editSel((x, p) => { const k = p.clips.indexOf(x); p.clips.splice(k, 1); p.clips.splice(k + 1, 0, x); }) }, '後ろへ ▶'),
    h('button', { class: 'small', onclick: splitAtPlayhead }, '✂ 再生位置で分割')));
}

/* ---------- 音声クリップ ---------- */
function renderAudioPanel(box, a) {
  const m = getMedia(a.media);
  box.append(head('audio', '音声', a.id));
  box.append(row('素材', h('span', {}, m ? m.name : '?')));
  box.append(row('置く位置', timeBox(a.start, v => editSel(x => { x.start = r3(Math.max(0, v)); })),
    h('button', { class: 'small', onclick: () => editSel(x => { x.start = r3(S.t); }) }, '再生位置へ')));
  box.append(row('使う範囲', timeBox(a.in, v => editSel(x => { x.in = r3(clamp(v, 0, x.out - MIN_LEN)); })), h('span', {}, '〜'),
    timeBox(a.out, v => editSel(x => { x.out = r3(clamp(v, x.in + MIN_LEN, m ? m.duration : v)); }))));
  box.append(row('音量', ...rangeBox(a.volume, 0, 2, 0.05, live('vol', (x, v) => { x.volume = v; }), v => Math.round(v * 100) + '%')));
  box.append(row('フェードイン', ...rangeBox(a.fadeIn, 0, 10, 0.1, live('fi', (x, v) => { x.fadeIn = v; }), v => v.toFixed(1) + '秒')));
  box.append(row('フェードアウト', ...rangeBox(a.fadeOut, 0, 10, 0.1, live('fo', (x, v) => { x.fadeOut = v; }), v => v.toFixed(1) + '秒')));
  box.append(h('h3', {}, '拍（BPM）'));
  if (m && m.beats) {
    const editBeats = fn => commit(p => { const mm = p.media.find(x => x.id === m.id); fn(mm.beats); });
    box.append(row('BPM', h('input', { type: 'number', step: '0.1', min: 40, max: 300, value: m.beats.bpm, onchange: e => { const v = num(e.target.value, NaN); if (v >= 40 && v <= 300) editBeats(b => { b.bpm = r3(v); }); } }),
      h('button', { class: 'small', title: '倍にする', onclick: () => editBeats(b => { b.bpm = r3(Math.min(300, b.bpm * 2)); }) }, '×2'),
      h('button', { class: 'small', title: '半分にする', onclick: () => editBeats(b => { b.bpm = r3(Math.max(40, b.bpm / 2)); }) }, '÷2')));
    box.append(row('最初の拍', timeBox(m.beats.offset, v => editBeats(b => { b.offset = r3(Math.max(0, v)); })),
      h('button', { class: 'small', title: '表拍と裏拍を入れ替える', onclick: () => editBeats(b => { b.offset = r3(b.offset + 30 / b.bpm); }) }, '半拍ずらす')));
    box.append(h('p', { class: 'muted' }, 'タイムラインの緑の線が表拍、橙の線が裏拍です。ずれているときは「最初の拍」を直すか「半拍ずらす」で表裏を入れ替えます。'));
  } else box.append(h('p', { class: 'muted' }, 'まだ拍を調べていません。'));
  box.append(h('div', { class: 'row-btns' }, h('button', { class: 'small', onclick: () => detectBeatsFor(a.media) }, m && m.beats ? '拍を調べ直す' : '拍を調べる'),
    h('button', { class: 'small', onclick: splitAtPlayhead }, '✂ 再生位置で分割')));
}

/* ---------- 何も選んでいないとき ---------- */
function renderSettings(box) {
  const p = S.p, c = p.canvas;
  box.append(h('h3', {}, 'プロジェクト'));
  const cur = CANVAS_PRESETS.findIndex(x => x.w === c.width && x.h === c.height);
  box.append(row('画面', selectBox([...CANVAS_PRESETS.map((x, i) => ({ value: String(i), label: x.label })), { value: 'custom', label: '自由なサイズ' }], cur >= 0 ? String(cur) : 'custom',
    v => { if (v !== 'custom') commit(pp => { pp.canvas.width = CANVAS_PRESETS[+v].w; pp.canvas.height = CANVAS_PRESETS[+v].h; }); })));
  box.append(row('幅×高さ', h('input', { type: 'number', min: 16, max: 4096, step: 2, value: c.width, onchange: e => commit(pp => { pp.canvas.width = evenDim(e.target.value); }) }), h('span', {}, '×'),
    h('input', { type: 'number', min: 16, max: 4096, step: 2, value: c.height, onchange: e => commit(pp => { pp.canvas.height = evenDim(e.target.value); }) })));
  box.append(row('フレーム', selectBox(FPS_CHOICES.map(f => ({ value: String(f), label: f + ' fps' })), String(c.fps), v => commit(pp => { pp.canvas.fps = +v; }))));
  box.append(row('背景色', h('input', { type: 'color', value: toHex(c.background), onchange: e => commit(pp => { pp.canvas.background = e.target.value; }) })));

  box.append(h('h3', {}, 'ショート動画'));
  // 画面の端・ボタンの下（デッドゾーン）は目安。使う人はふつう気にしなくてよいので、選ぶところは奥にしまう
  const sz = h('details', { class: 'more' }, h('summary', {}, '画面の端・ボタンの下（目安）'));
  sz.append(row('避ける範囲', selectBox(opts(SAFE_AREAS), c.safeArea, v => commit(pp => { pp.canvas.safeArea = v; }))));
  if (c.safeArea !== 'none' && !isPortrait916(p)) sz.append(h('p', { class: 'muted small' }, '縦 9:16 の画面のときだけ使われます。'));
  else if (c.safeArea !== 'none' && SAFE_AREAS[c.safeArea].zones) {
    const used = [...new Set(SAFE_AREAS[c.safeArea].zones.map(z => z.kind))];
    sz.append(h('ul', { class: 'zone-legend' }, ...used.map(k => h('li', {}, h('i', { style: `background:${ZONE_KINDS[k].swatch}` }), ZONE_KINDS[k].label))));
  }
  sz.append(h('p', { class: 'muted small' }, 'デッドゾーンは目安で、必ず守るものではありません。「ふつう」は真ん中そろえで端だけ少し空けます。ボタンまで避けたいときだけ変えてください（真ん中が左に寄ります）。ドラッグで動かした位置はそのまま使います。「▣ 安全枠」で見られます（書き出しには入りません）。'));
  box.append(sz);
  const d = projectDuration(p);
  const lim = SHORT_LIMITS.find(x => d <= x.sec);
  box.append(row('長さ', h('span', {}, fmtTime(d, 1)), h('span', { class: 'muted' }, lim ? `（${lim.label}以内）` : '（3分を超えています）')));
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', disabled: !p.clips.some(x => { const m = getMedia(x.media); return m && m.kind === 'video'; }) || null,
      onclick: () => jetCut(S.p.clips.filter(x => { const m = getMedia(x.media); return m && m.kind === 'video'; }).map(x => x.id)) }, '✂ 全部の動画の無音を詰める')));

  // 迫力を足す: リアクション演出・切れ目の場面転換・効果音
  box.append(h('h3', {}, '迫力を足す'));
  const hasAny = p.clips.length || p.telops.length;
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small accent', disabled: !hasAny || null, title: 'カットの切れ目にズームとシュッ、目立つテロップにパンチズーム、演出に合う効果音をまとめて付けます', onclick: () => {
      let r; commit(pp => { r = hypeUp(pp); });
      toast(r.trans + r.zooms + r.se ? `場面転換 ${r.trans}・ズーム ${r.zooms}・効果音 ${r.se} を足しました（Ctrl+Z で戻せます）` : '足せる所がありませんでした', r.trans + r.zooms + r.se ? 'ok' : '');
    } }, '⚡ おまかせで迫力を足す')));
  const rx = h('div', { class: 'react-grid' });
  for (const [k, r] of Object.entries(REACTIONS)) rx.append(h('button', { class: 'small', title: '再生位置に、テロップ・画面の演出・効果音をまとめて置きます', onclick: () => {
    let id; commit(pp => { id = addReaction(pp, S.t, k); });
    if (id) select(id);
    const e = REACTIONS[k].telop; if (e && e.se) SfxPlayer.play(e.se);
  } }, r.label));
  box.append(h('p', { class: 'muted small' }, '再生位置にリアクションを置く（文字はあとで変えられます）'), rx);
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', disabled: p.clips.length < 2 || null, onclick: () => { let n = 0; commit(pp => { n = addCutTransitions(pp, 'zoom'); }); toast(n ? `${n} か所の切れ目にズームを付けました` : '付ける切れ目がありませんでした', n ? 'ok' : ''); } }, '✂ 切れ目にズーム'),
    h('button', { class: 'small', disabled: p.clips.length < 2 || null, onclick: () => { let n = 0; commit(pp => { n = addCutTransitions(pp, 'flash'); }); toast(n ? `${n} か所の切れ目にフラッシュを付けました` : '付ける切れ目がありませんでした', n ? 'ok' : ''); } }, '切れ目にフラッシュ'),
    h('button', { class: 'small', disabled: !hasAny || null, onclick: () => { let n = 0; commit(pp => { n = autoSfx(pp); }); toast(n ? `${n} か所に効果音を付けました` : '付ける所がありませんでした', n ? 'ok' : ''); } }, '🔊 効果音をおまかせ')));

  box.append(h('h3', {}, 'テロップ'));
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', onclick: () => $('fSubs').click() }, '字幕(SRT/VTT)を読み込む'),
    h('button', { class: 'small', disabled: !p.telops.length || null, onclick: () => downloadBlob(new Blob([toSrt(p.telops)], { type: 'text/plain' }), (p.title || 'telops') + '.srt') }, 'SRT で保存')));
  // 声に合わせる: 動画の音から話している区間を探し、字幕の出入りをそろえる
  const hasVoice = p.clips.some(x => { const m = getMedia(x.media); return m && m.kind === 'video' && !isMissing(m); });
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small', disabled: !hasVoice || !p.telops.length || null, title: '字幕の出始め・終わりを、近くの「話し始め・話し終わり」にそろえます', onclick: async () => {
      const ranges = await detectSpeech();
      if (!ranges.length) { toast('話している所が見つかりませんでした', 'warn'); return; }
      let n = 0; commit(pp => { n = snapTelopsToSpeech(pp, ranges); });
      toast(n ? `${n} 枚の字幕を声に合わせました（Ctrl+Z で戻せます）` : '合わせる字幕はありませんでした（もう合っているか、離れすぎています）', n ? 'ok' : '');
    } }, '🎤 字幕を声に合わせる')));
  const tr = h('details', { class: 'more' }, h('summary', {}, '文字起こし・台本から字幕を作る（AI なし）'));
  const trText = h('textarea', { rows: 5, placeholder: '話している言葉を貼ってください（改行や「、」「。」で区切ります）\n例）今日は家にある物だけで本格カレーを作ります。まずは玉ねぎをあめ色になるまで炒めます' });
  const trStyle = selectBox(allStyleNames(p).map(n => ({ value: n, label: getStyle(p, n).label || n })), isPortrait916(p) ? 'short' : 'default', () => {});
  tr.append(trText, row('スタイル', trStyle), h('div', { class: 'row-btns' },
    h('button', { class: 'small', disabled: !hasVoice || null, onclick: async () => {
      const chunks = splitTranscript(trText.value, isPortrait916(p) ? 18 : 30);
      if (!chunks.length) { toast('文字を貼ってください', 'warn'); return; }
      const ranges = await detectSpeech();
      if (!ranges.length) { toast('話している所が見つかりませんでした', 'warn'); return; }
      const caps = timeCaptions(chunks, ranges);
      commit(pp => { for (const c of caps) pp.telops.push({ id: nextId('t', pp.telops), start: c.start, end: c.end, text: c.text, style: trStyle.value }); pp.telops.sort((a, b) => a.start - b.start); });
      toast(`${caps.length} 枚の字幕を、話している所に合わせて置きました（Ctrl+Z で戻せます）`, 'ok');
    } }, '字幕を作る'),
    h('span', { class: 'muted small' }, hasVoice ? '声の大きさから話している所を探して、文字数に合わせて時間を分けます' : '音のある動画をタイムラインに置くと使えます')));
  box.append(tr);
  const bt = beatTimes(p);
  box.append(h('div', { class: 'row-btns' },
    h('span', { class: 'muted' }, '全テロップを'),
    h('button', { class: 'small', disabled: !bt.beats.length || !p.telops.length || null, onclick: () => { let n = 0; commit(pp => { n = quantizeTelops(pp, 'beat'); }); toast(`${n} 枚を表拍に合わせました`, 'ok'); } }, '表拍に合わせる'),
    h('button', { class: 'small', disabled: !bt.beats.length || !p.telops.length || null, onclick: () => { let n = 0; commit(pp => { n = quantizeTelops(pp, 'offbeat'); }); toast(`${n} 枚を裏拍に合わせました`, 'ok'); } }, '裏拍に合わせる')));
  if (!bt.beats.length) box.append(h('p', { class: 'muted' }, 'BGM を音声トラックに入れると拍を自動で調べ、テロップや演出を表拍・裏拍に合わせられます。'));
  box.append(h('div', { class: 'row-btns' },
    h('button', { class: 'small danger', disabled: !p.telops.length || null, onclick: () => { if (confirm('テロップをすべて削除しますか？（元に戻せます）')) commit(pp => { pp.telops = []; }); } }, 'テロップを全部消す'),
    h('button', { class: 'small danger', disabled: !p.effects.length || null, onclick: () => { if (confirm('エフェクトをすべて削除しますか？（元に戻せます）')) commit(pp => { pp.effects = []; }); } }, 'エフェクトを全部消す')));

  box.append(h('h3', {}, '情報'));
  const tbl = h('table', { class: 'info-table' });
  for (const [k, v] of [['長さ', fmtTime(projectDuration(p))], ['映像クリップ', p.clips.length], ['音声クリップ', p.audio.length], ['テロップ', p.telops.length], ['エフェクト', p.effects.length], ['スタイル', `${allStyleNames(p).length} 種`]]) tbl.append(h('tr', {}, h('td', {}, k), h('td', {}, String(v))));
  box.append(tbl);
  box.append(h('p', { class: 'muted' }, 'タイムラインやプレビューのテロップをクリックすると、ここで編集できます。'));
}

/* 02_project.js — プロジェクト（編集内容）のデータの形と、時間の計算
 *
 * プロジェクトはただの JSON です（docs/PROJECT_FORMAT.md）。AI や人が手で書き換えてもよいように、
 * 読み込むときは必ず normalizeProject() を通して、足りない値を補い、おかしな値を直します。
 */

const PROJECT_FORMAT = 'kiribari-project';
const PROJECT_VERSION = 1;
const MIN_LEN = 0.05;          // クリップ・テロップの最短の長さ（秒）
const IMAGE_DEFAULT = 5;       // 画像を置いたときの長さ（秒）
const IMAGE_MAX = 3600;

const CANVAS_PRESETS = [
  { label: '縦 1080×1920（9:16・ショート/リール/TikTok）', w: 1080, h: 1920 },
  { label: '縦 720×1280（9:16・軽め）', w: 720, h: 1280 },
  { label: '4:5 1080×1350（フィード）', w: 1080, h: 1350 },
  { label: '正方形 1080×1080', w: 1080, h: 1080 },
  { label: '横 1920×1080（16:9）', w: 1920, h: 1080 },
  { label: '横 1280×720（16:9）', w: 1280, h: 720 },
  { label: '横 3840×2160（4K）', w: 3840, h: 2160 },
];

/* セーフゾーン: 縦動画（9:16）で、アプリのボタン・説明文などに隠れない範囲（画面に対する割合 [左, 上, 右, 下]）
 * どれも 1080×1920 の画面テンプレートを測った目安です（端末・アプリの版によって変わります。公式の数値ではありません）。
 *  rect  … 字幕・タイトル・顔など大事なものを置く範囲（テンプレートの境界から 32px 以上内側）
 *  shape … 確認用の枠（テンプレートの境界）
 * tiktok  … 右下はいいね・コメントのボタン列。上の段だけは右へ広い
 * youtube … YouTube ショート。境界は 左48・上373・右880・下1414。その下の帯（〜1553）と右のボタン列（高く評価・コメント…）は避ける
 * natural … 既定。画面の真ん中を中心に、左右5%・上下10%だけ空ける（ボタンは避けず、見た目の自然さを優先）
 * both    … 両方に同じ動画を出すときの共通の範囲（右のボタンを避けるぶん、真ん中が左に寄る）
 * zones   … 避ける理由ごとの範囲 [左, 上, 右, 下]（1080×1920 の px）。確認用の枠をこの色分けで描く */
const ZONE_KINDS = {
  title: { label: 'タイトルセーフの外：動画の再生時に見切れる（左右5%・上下3%前後）', color: 'rgba(200,0,0,0.45)', swatch: '#9a0000' },
  preview: { label: 'プレビューセーフの外：一覧・ホーム表示のときに見切れる（上下）', color: 'rgba(40,70,130,0.45)', swatch: '#5f7d8f' },
  ui: { label: 'UI 干渉：右側・下側のボタンや情報と被る', color: 'rgba(150,255,200,0.30)', swatch: '#dbffec' },
  caption: { label: 'キャプション干渉：プレビュー再生時に白い文字が乗る', color: 'rgba(225,225,225,0.45)', swatch: '#ebebeb' },
};
const SAFE_AREAS = {
  natural: {
    label: 'ふつう（真ん中そろえ。画面の端だけ少し空ける）',
    rect: [54 / 1080, 192 / 1920, 1026 / 1080, 1728 / 1920],
    shape: [[54, 192], [1026, 192], [1026, 1728], [54, 1728]].map(([x, y]) => [x / 1080, y / 1920]),
  },
  both: {
    label: 'ボタンも避ける：TikTok・YouTube ショートの両方（真ん中が左に寄る）',
    rect: [84 / 1080, 405 / 1920, 808 / 1080, 1382 / 1920],
    shape: [[51, 373], [880, 373], [880, 802], [843, 802], [843, 1414], [51, 1414]].map(([x, y]) => [x / 1080, y / 1920]),
  },
  tiktok: {
    label: 'ボタンも避ける：TikTok（目安）',
    rect: [84 / 1080, 304 / 1920, 808 / 1080, 1536 / 1920],
    shape: [[51, 269], [1029, 269], [1029, 802], [843, 802], [843, 1572], [51, 1572]].map(([x, y]) => [x / 1080, y / 1920]),
    inner: [[84, 304], [992, 304], [992, 768], [808, 768], [808, 1536], [84, 1536]].map(([x, y]) => [x / 1080, y / 1920]),
  },
  youtube: {
    label: 'ボタンも避ける：YouTube ショート（目安）',
    rect: [80 / 1080, 405 / 1920, 848 / 1080, 1382 / 1920],
    shape: [[48, 373], [880, 373], [880, 1414], [48, 1414]].map(([x, y]) => [x / 1080, y / 1920]),
    zones: [
      ['title', 0, 0, 1080, 59], ['title', 0, 1845, 1080, 1920], ['title', 0, 59, 48, 1845], ['title', 1033, 59, 1080, 1845],
      ['preview', 48, 59, 1033, 151], ['preview', 48, 1758, 1033, 1845],
      ['ui', 48, 151, 1033, 373], ['ui', 880, 373, 1033, 1758], ['ui', 48, 1553, 880, 1758],
      ['caption', 48, 1414, 880, 1553],
    ].map(([kind, x0, y0, x1, y1]) => ({ kind, r: [x0 / 1080, y0 / 1920, x1 / 1080, y1 / 1920] })),
  },
  none: { label: '使わない（画面いっぱい）' },
};
const isPortrait916 = p => { const r = p.canvas.height / p.canvas.width; return r > 1.7 && r < 1.85; };
/** テロップを収める範囲（割合）。縦 9:16 でセーフゾーンを使うときだけ。それ以外は null */
function safeRect(p) {
  const a = p && p.canvas && SAFE_AREAS[p.canvas.safeArea];
  return a && a.rect && isPortrait916(p) ? a.rect : null;
}
/** ショート動画の長さの目安（秒） */
const SHORT_LIMITS = [
  { sec: 15, label: '15秒' }, { sec: 30, label: '30秒' }, { sec: 60, label: '60秒' }, { sec: 180, label: '3分（YouTube ショートの上限）' },
];
const FPS_CHOICES = [24, 25, 30, 50, 60];

function newProject() {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    title: '無題のプロジェクト',
    canvas: { width: 1080, height: 1920, fps: 30, background: '#000000', safeArea: 'natural' },
    media: [],
    clips: [],
    audio: [],
    telops: [],
    effects: [],
    styles: {},
  };
}

const clipLength = c => Math.max(0, c.out - c.in);

/** メイン映像トラック: クリップは隙間なく順番に並ぶ */
function layoutClips(p) {
  let t = 0;
  return p.clips.map(c => { const start = t; t += clipLength(c); return { clip: c, start, end: t }; });
}
const mainLength = p => p.clips.reduce((a, c) => a + clipLength(c), 0);

/** 書き出す長さ: 映像があれば映像の長さ。なければテロップ・音声・エフェクトの終わりまで */
function projectDuration(p) {
  const m = mainLength(p);
  if (m > 0) return m;
  let d = 0;
  for (const a of p.audio) d = Math.max(d, a.start + clipLength(a));
  for (const t of p.telops) d = Math.max(d, t.end);
  for (const e of p.effects) d = Math.max(d, e.end);
  return d;
}

function clipAtTime(p, t) {
  let s = 0;
  for (const c of p.clips) {
    const e = s + clipLength(c);
    if (t >= s && t < e) return { clip: c, start: s, end: e };
    s = e;
  }
  return null;
}

/** id から項目を探す。kind は 'clip' | 'audio' | 'telop' | 'effect' */
function findItem(p, id) {
  for (const [kind, list] of [['clip', p.clips], ['audio', p.audio], ['telop', p.telops], ['effect', p.effects]]) {
    const i = list.findIndex(x => x.id === id);
    if (i >= 0) return { kind, item: list[i], list, index: i };
  }
  return null;
}

/** 映像を画面に合わせる方法。縦の画面に横の動画を置くときは blur（ぼかし背景）が定番 */
const FIT_MODES = {
  contain: '全体を表示（黒い余白）',
  blur: '全体を表示＋ぼかし背景',
  cover: '画面を埋める（はみ出しを切る）',
  safe: '大事な画面：セーフゾーンの中に全体を収める（周りはぼかし）',
  split: '上下に分ける：上にゲーム画面、下に顔（切り抜き向け）',
};
/** 上下に分けるとき、下に大きく出す「顔（ワイプ）」の場所。元の映像に対する割合 [x, y, 幅, 高さ] */
const CAM_SPOTS = {
  br: { label: '右下', r: [0.68, 0.56, 0.32, 0.44] },
  bl: { label: '左下', r: [0, 0.56, 0.32, 0.44] },
  tr: { label: '右上', r: [0.68, 0, 0.32, 0.44] },
  tl: { label: '左上', r: [0, 0, 0.32, 0.44] },
  center: { label: '真ん中（人物が真ん中にいる）', r: [0.25, 0.05, 0.5, 0.9] },
};
const camRect = c => Array.isArray(c.cam) ? c.cam : (CAM_SPOTS[c.cam] || CAM_SPOTS.br).r;

const evenDim = v => clamp(Math.round(num(v, 1920) / 2) * 2, 16, 4096);

/** 読み込んだ JSON を、安全に使える形に直す。戻り値 { project, warnings } */
function normalizeProject(raw) {
  const w = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('プロジェクトの形式ではありません');
  if (raw.format && raw.format !== PROJECT_FORMAT) w.push(`format が "${raw.format}" です（"${PROJECT_FORMAT}" として読みました）`);
  const p = newProject();
  if (typeof raw.title === 'string' && raw.title.trim()) p.title = raw.title.trim().slice(0, 200);
  const c = raw.canvas || {};
  p.canvas.width = evenDim(num(c.width, 1080));
  p.canvas.height = evenDim(num(c.height, 1920));
  p.canvas.fps = clamp(Math.round(num(c.fps, 30)), 1, 120);
  p.canvas.background = validColor(c.background) || '#000000';
  p.canvas.safeArea = c.safeArea in SAFE_AREAS ? c.safeArea : (c.safeArea === undefined && isPortrait916(p) ? 'natural' : 'none');

  if (raw.styles && typeof raw.styles === 'object') p.styles = normalizeStyles(raw.styles, w);

  const ids = new Set();
  const uniq = (id, prefix, list) => {
    let s = typeof id === 'string' && /^[\w-]{1,40}$/.test(id) ? id : '';
    if (!s || ids.has(s)) s = nextId(prefix, list, [...ids].map(x => ({ id: x })));
    ids.add(s);
    return s;
  };

  for (const m of Array.isArray(raw.media) ? raw.media : []) {
    if (!m || typeof m !== 'object') continue;
    const kind = ['video', 'audio', 'image'].includes(m.kind) ? m.kind : null;
    if (!kind) { w.push(`素材 ${m.name || m.id} の種類が分からないので飛ばしました`); continue; }
    const oldId = m.id;
    const e = {
      id: uniq(m.id, 'm', p.media),
      name: String(m.name || '素材').slice(0, 300),
      size: Math.max(0, Math.round(num(m.size, 0))),
      kind,
      duration: kind === 'image' ? 0 : Math.max(0, num(m.duration, 0)),
      width: Math.max(0, Math.round(num(m.width, 0))),
      height: Math.max(0, Math.round(num(m.height, 0))),
    };
    if (m.beats && isNum(m.beats.bpm) && m.beats.bpm >= 40 && m.beats.bpm <= 300) {
      e.beats = { bpm: r3(m.beats.bpm), offset: r3(Math.max(0, num(m.beats.offset, 0))) };
    }
    if (oldId !== e.id) w.push(`素材の id "${oldId}" を "${e.id}" に変えました`);
    p.media.push(e);
  }
  const mediaById = id => p.media.find(m => m.id === id);

  for (const c0 of Array.isArray(raw.clips) ? raw.clips : []) {
    const m = c0 && mediaById(c0.media);
    if (!m || m.kind === 'audio') { w.push(`映像クリップ ${c0 && c0.id} の素材が見つからないので飛ばしました`); continue; }
    const maxOut = m.kind === 'image' ? IMAGE_MAX : (m.duration || IMAGE_MAX);
    const inT = clamp(num(c0.in, 0), 0, maxOut - MIN_LEN);
    const outT = clamp(num(c0.out, m.kind === 'image' ? IMAGE_DEFAULT : maxOut), inT + MIN_LEN, maxOut);
    p.clips.push({
      id: uniq(c0.id, 'c', p.clips), media: m.id, in: r3(inT), out: r3(outT),
      volume: clamp(num(c0.volume, 1), 0, 2),
      fit: FIT_MODES[c0.fit] ? c0.fit : 'contain',
      panX: r3(clamp(num(c0.panX, 0), -1, 1)), panY: r3(clamp(num(c0.panY, 0), -1, 1)),
      zoom: r3(clamp(num(c0.zoom, 1), 1, 4)),
    });
    const cl = p.clips[p.clips.length - 1];
    if (cl.fit === 'split') {
      const cr = Array.isArray(c0.cam) && c0.cam.length === 4 && c0.cam.every(v => isNum(num(v, NaN))) ? c0.cam.map(v => r3(clamp(num(v), 0, 1))) : null;
      if (cr) { cr[2] = r3(clamp(cr[2], 0.05, 1 - cr[0])); cr[3] = r3(clamp(cr[3], 0.05, 1 - cr[1])); }
      cl.cam = cr || (CAM_SPOTS[c0.cam] ? c0.cam : 'br');
      cl.splitRatio = r3(clamp(num(c0.splitRatio, 0.58), 0.3, 0.8));
    }
  }
  for (const a0 of Array.isArray(raw.audio) ? raw.audio : []) {
    const m = a0 && mediaById(a0.media);
    if (!m || m.kind === 'image') { w.push(`音声クリップ ${a0 && a0.id} の素材が見つからないので飛ばしました`); continue; }
    const maxOut = m.duration || IMAGE_MAX;
    const inT = clamp(num(a0.in, 0), 0, maxOut - MIN_LEN);
    const outT = clamp(num(a0.out, maxOut), inT + MIN_LEN, maxOut);
    p.audio.push({
      id: uniq(a0.id, 'a', p.audio), media: m.id,
      start: r3(Math.max(0, num(a0.start, 0))), in: r3(inT), out: r3(outT),
      volume: clamp(num(a0.volume, 1), 0, 2),
      fadeIn: clamp(num(a0.fadeIn, 0), 0, 30), fadeOut: clamp(num(a0.fadeOut, 0), 0, 30),
    });
  }
  (Array.isArray(raw.telops) ? raw.telops : []).forEach((t0, i) => {
    const t = normalizeTelop(t0, p, w, `テロップ${i + 1}`);
    if (t) { t.id = uniq(t.id, 't', p.telops); p.telops.push(t); }
  });
  (Array.isArray(raw.effects) ? raw.effects : []).forEach((e0, i) => {
    const e = normalizeEffect(e0, w, `エフェクト${i + 1}`);
    if (e) { e.id = uniq(e.id, 'e', p.effects); p.effects.push(e); }
  });
  return { project: p, warnings: w };
}

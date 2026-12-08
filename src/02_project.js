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
  { label: '横 1920×1080（16:9）', w: 1920, h: 1080 },
  { label: '横 1280×720（16:9）', w: 1280, h: 720 },
  { label: '横 3840×2160（4K）', w: 3840, h: 2160 },
  { label: '縦 1080×1920（9:16・ショート）', w: 1080, h: 1920 },
  { label: '縦 720×1280（9:16）', w: 720, h: 1280 },
  { label: '正方形 1080×1080', w: 1080, h: 1080 },
  { label: '4:5 1080×1350', w: 1080, h: 1350 },
];
const FPS_CHOICES = [24, 25, 30, 50, 60];

function newProject() {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    title: '無題のプロジェクト',
    canvas: { width: 1920, height: 1080, fps: 30, background: '#000000' },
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

const evenDim = v => clamp(Math.round(num(v, 1920) / 2) * 2, 16, 4096);

/** 読み込んだ JSON を、安全に使える形に直す。戻り値 { project, warnings } */
function normalizeProject(raw) {
  const w = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('プロジェクトの形式ではありません');
  if (raw.format && raw.format !== PROJECT_FORMAT) w.push(`format が "${raw.format}" です（"${PROJECT_FORMAT}" として読みました）`);
  const p = newProject();
  if (typeof raw.title === 'string' && raw.title.trim()) p.title = raw.title.trim().slice(0, 200);
  const c = raw.canvas || {};
  p.canvas.width = evenDim(c.width);
  p.canvas.height = evenDim(num(c.height, 1080));
  p.canvas.fps = clamp(Math.round(num(c.fps, 30)), 1, 120);
  p.canvas.background = validColor(c.background) || '#000000';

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
      fit: ['contain', 'cover'].includes(c0.fit) ? c0.fit : 'contain',
    });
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

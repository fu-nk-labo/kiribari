/* 03_styles.js — テロップのスタイル（見た目）・位置・アニメーションの一覧
 *
 * ・STYLE_PRESETS に組み込みのスタイルが約60種あります。新しいスタイルはここに1行足すだけで増やせます。
 * ・プロジェクトの "styles" に書いたスタイルは、組み込みに追加（同じ名前なら上書き）されます。
 *   "base": "yellow" のように書くと、組み込みスタイルを元にして一部だけ変えられます。
 * ・テロップ1枚ごとに、スタイルの項目（color, size など）を直接書いて上書きできます。
 */

const FONT_GOTHIC = '"Hiragino Sans","Hiragino Kaku Gothic StdN","Noto Sans JP","Yu Gothic","YuGothic","Meiryo",sans-serif';
const FONT_MINCHO = '"Hiragino Mincho ProN","Yu Mincho","YuMincho","BIZ UDPMincho","Noto Serif JP",serif';
const FONT_ROUND = '"Hiragino Maru Gothic ProN","M PLUS Rounded 1c","Kosugi Maru","BIZ UDPGothic","Meiryo",sans-serif';
const FONT_HAND = '"UD Digi Kyokasho NK-R","UD デジタル 教科書体 NK-R","Klee One","YuKyokasho","Hiragino Maru Gothic ProN",cursive';
const FONT_MONO = '"BIZ UDGothic","Osaka-Mono","MS Gothic","Consolas",monospace';
const FONT_CHOICES = [
  { label: 'ゴシック', value: FONT_GOTHIC }, { label: '明朝', value: FONT_MINCHO }, { label: '丸ゴシック', value: FONT_ROUND },
  { label: '手書き風（教科書体）', value: FONT_HAND }, { label: '等幅', value: FONT_MONO },
];

/** スタイルの全項目と既定値。size などの長さは「画面の短い辺が 1080px のとき」の px */
const BASE_STYLE = {
  label: '', cat: '',
  font: FONT_GOTHIC, size: 64, weight: 800, italic: false, bold: 0,
  color: '#ffffff', gradient: null, hiColor: '#ffe500',
  stroke: '', strokeWidth: 0, outerStroke: '', outerStrokeWidth: 0,
  glow: '', glowSize: 20,
  shadow: '', shadowX: 0, shadowY: 0, shadowBlur: 10,
  depth: '', depthSize: 8, glitch: false,
  lineHeight: 1.25, letterSpacing: 0, rotate: 0, align: '', vertical: false, keepColor: false, pinned: false,
  shape: 'none', fill: '', border: '', borderWidth: 0, dashed: false, radius: 14, padding: 18, tail: 'none', accent: '',
  deco: 'none', decoColor: '',
  animIn: 'fade', animOut: 'fade', loop: 'none', position: 'bottom',
};

/** 項目ごとの型。AI や JSON から来た値はこの型でチェックします */
const STYLE_FIELDS = {
  label: 'text', cat: 'text', base: 'text', font: 'text',
  size: [8, 400], weight: [100, 900], italic: 'bool', bold: [0, 30],
  color: 'color', gradient: 'colors', hiColor: 'color',
  stroke: 'color', strokeWidth: [0, 80], outerStroke: 'color', outerStrokeWidth: [0, 60],
  glow: 'color', glowSize: [0, 120],
  shadow: 'color', shadowX: [-80, 80], shadowY: [-80, 80], shadowBlur: [0, 120],
  depth: 'color', depthSize: [0, 60], glitch: 'bool',
  lineHeight: [0.6, 3], letterSpacing: [-40, 200], rotate: [-180, 180], align: ['', 'left', 'center', 'right'], vertical: 'bool', keepColor: 'bool', pinned: 'bool',
  shape: 'shape', fill: 'color', border: 'color', borderWidth: [0, 40], dashed: 'bool', radius: [0, 400], padding: [0, 200],
  tail: 'tail', accent: 'color', deco: 'deco', decoColor: 'color',
  animIn: 'anim', animOut: 'anim', loop: 'loop', position: 'position',
};

const SHAPES = {
  none: 'なし', box: '箱', pill: 'カプセル', band: '横帯', tag: '名前タグ', frame: '二重枠', marker: '蛍光ペン',
  ribbon: 'リボン', sticky: '付箋', stripes: '警告しま', bubble: '吹き出し', oval: '丸吹き出し', thought: '考え中（もくもく）',
  shout: '叫び（ギザギザ）', cloud: '雲', chat: 'チャット',
};
const TAILS = {
  none: 'なし', 'bottom-left': '左下', bottom: '下', 'bottom-right': '右下', 'top-left': '左上', top: '上', 'top-right': '右上', left: '左', right: '右',
};
const DECOS = {
  none: 'なし', sparkle: 'キラキラ', fire: '炎', hearts: 'ハート', notes: '音符', burst: '集中線（衝撃）', speed: 'スピード線',
  confetti: '紙吹雪', rays: '後光',
};

/** 位置。x, y は画面に対する割合（0〜1）で、テロップのかたまりの中心（left/right は端）を置く場所 */
const POSITIONS = {
  bottom: { label: '下', x: 0.5, y: 0.86 },
  lower: { label: 'やや下', x: 0.5, y: 0.72 },
  center: { label: '中央', x: 0.5, y: 0.5 },
  upper: { label: 'やや上', x: 0.5, y: 0.28 },
  top: { label: '上', x: 0.5, y: 0.12 },
  'top-left': { label: '左上', x: 0.05, y: 0.12, align: 'left' },
  'top-right': { label: '右上', x: 0.95, y: 0.12, align: 'right' },
  left: { label: '左', x: 0.05, y: 0.5, align: 'left' },
  right: { label: '右', x: 0.95, y: 0.5, align: 'right' },
  'bottom-left': { label: '左下', x: 0.05, y: 0.84, align: 'left' },
  'bottom-right': { label: '右下', x: 0.95, y: 0.84, align: 'right' },
};

/* 登場・退場のアニメーション。p は 0→1（退場は 1→0 で同じ関数を使う）。
 * s を書き換える: alpha（不透明度）, scale, sx/sy（横・縦の伸び）, dx/dy（画面に対する割合のずれ）, rot（度）,
 *                 reveal（表示する文字の割合）, wipe（左から見せる割合）, blur（px） */
const ANIMATIONS = {
  none: { label: 'なし', apply() {} },
  fade: { label: 'フェード', apply(s, p) { s.alpha *= p; } },
  pop: { label: 'ポップ', apply(s, p) { s.alpha *= Math.min(1, p * 3); s.scale *= 0.3 + 0.7 * ease.outBack(p); } },
  zoom: { label: 'ズーム', apply(s, p) { s.alpha *= p; s.scale *= 1.8 - 0.8 * ease.outCubic(p); } },
  impact: { label: 'ドン！（衝撃）', apply(s, p) { s.alpha *= Math.min(1, p * 4); s.scale *= 1 + 2.2 * Math.pow(1 - ease.outCubic(p), 2); s.shake = Math.max(s.shake, (1 - p) * 1.4); } },
  bounce: { label: '弾む', apply(s, p) { s.alpha *= Math.min(1, p * 4); s.dy -= (1 - ease.outBounce(p)) * 0.25; } },
  'slide-up': { label: '下から', apply(s, p) { s.alpha *= p; s.dy += (1 - ease.outCubic(p)) * 0.08; } },
  'slide-down': { label: '上から', apply(s, p) { s.alpha *= p; s.dy -= (1 - ease.outCubic(p)) * 0.08; } },
  'slide-left': { label: '右から', apply(s, p) { s.alpha *= p; s.dx += (1 - ease.outCubic(p)) * 0.15; } },
  'slide-right': { label: '左から', apply(s, p) { s.alpha *= p; s.dx -= (1 - ease.outCubic(p)) * 0.15; } },
  typewriter: { label: 'タイプライター', apply(s, p) { s.reveal = Math.min(s.reveal, p); }, slow: true },
  wipe: { label: 'ワイプ', apply(s, p) { s.wipe = Math.min(s.wipe, ease.outCubic(p)); } },
  spin: { label: '回転', apply(s, p) { s.alpha *= p; s.rot += (1 - ease.outBack(p)) * 200; s.scale *= 0.4 + 0.6 * ease.outCubic(p); } },
  blur: { label: 'ぼかし', apply(s, p) { s.alpha *= p; s.blur += (1 - p) * 24; } },
  stretch: { label: 'びよーん', apply(s, p) { s.alpha *= Math.min(1, p * 3); s.sx *= 0.2 + 0.8 * ease.outElastic(p); s.sy *= 1.6 - 0.6 * ease.outElastic(p); } },
  flip: { label: 'めくり', apply(s, p) { s.sy *= Math.max(0.01, ease.outBack(p)); s.alpha *= Math.min(1, p * 2); } },
  slam: { label: '叩きつけ', apply(s, p) { s.alpha *= Math.min(1, p * 6); const q = Math.min(1, p / 0.55); s.scale *= p < 0.55 ? 2.4 - 1.5 * ease.inCubic(q) : 0.9 + 0.1 * ease.outBack((p - 0.55) / 0.45); s.shake = Math.max(s.shake, p > 0.55 ? (1 - p) * 2.4 : 0); } },
  drop: { label: '上から落ちる', apply(s, p) { s.alpha *= Math.min(1, p * 4); s.dy -= (1 - ease.outBounce(p)) * 0.35; s.rot += (1 - p) * -8; } },
};

/* 表示中ずっと続く動き。lt は表示開始からの秒、s は上と同じ */
const LOOPS = {
  none: { label: 'なし', apply() {} },
  float: { label: 'ふわふわ', apply(s, lt) { s.dy += Math.sin(lt * 2.4) * 0.008; } },
  pulse: { label: 'どくどく', apply(s, lt) { const b = Math.pow(Math.max(0, Math.sin(lt * 6)), 6); s.scale *= 1 + b * 0.08; } },
  shake: { label: 'ぷるぷる', apply(s, lt, seed) { s.dxPx += noise1(lt * 18, seed) * 3; s.dyPx += noise1(lt * 18, seed + 7) * 3; } },
  tremble: { label: 'ガタガタ', apply(s, lt, seed) { s.dxPx += noise1(lt * 30, seed) * 9; s.dyPx += noise1(lt * 30, seed + 7) * 9; s.rot += noise1(lt * 20, seed + 3) * 2.5; } },
  wobble: { label: 'ゆらゆら', apply(s, lt) { s.rot += Math.sin(lt * 3) * 4; } },
  swing: { label: 'ぶらぶら', apply(s, lt) { s.rot += Math.sin(lt * 5) * 7; s.dy += Math.abs(Math.sin(lt * 5)) * -0.006; } },
  blink: { label: '点滅', apply(s, lt) { if (Math.floor(lt * 4) % 2) s.alpha *= 0.25; } },
  flicker: { label: 'ネオンのちらつき', apply(s, lt, seed) { if (hash01(Math.floor(lt * 14), seed) < 0.08) s.alpha *= 0.35; } },
  rainbow: { label: '虹色に変わる', apply(s, lt) { s.hue = (lt * 120) % 360; } },
  flow: { label: '右から左へ流れる（コメント）', apply(s, lt, seed, len) { s.flow = len > 0 ? lt / len : 0; } },
  karaoke: { label: 'カラオケ（読む所に色が付く）', apply(s, lt, seed, len) { s.karaoke = clamp(lt / Math.max(0.1, len * 0.9), 0, 1); } },
};

const P = (cat, label, o) => Object.assign({ cat, label }, o);
const STYLE_PRESETS = {
  // ── ショート（縦動画向け。太く大きく、1行10文字前後） ──
  short: P('ショート', 'ショート標準', { size: 96, weight: 900, bold: 4, lineHeight: 1.32, color: '#ffffff', stroke: '#000000', strokeWidth: 20, shadow: 'rgba(0,0,0,0.35)', shadowY: 6, shadowBlur: 8, position: 'lower', animIn: 'pop', animOut: 'none' }),
  'short-yellow': P('ショート', 'ショート強調・黄', { size: 104, weight: 900, bold: 4, lineHeight: 1.32, color: '#ffe500', hiColor: '#ff3b3b', stroke: '#000000', strokeWidth: 22, shadow: 'rgba(0,0,0,0.35)', shadowY: 6, shadowBlur: 8, position: 'lower', animIn: 'pop', animOut: 'none' }),
  karaoke: P('ショート', 'カラオケ字幕', { size: 90, weight: 900, bold: 4, lineHeight: 1.32, color: '#ffffff', stroke: '#000000', strokeWidth: 20, accent: '#ffe500', position: 'lower', animIn: 'none', animOut: 'none', loop: 'karaoke' }),
  'karaoke-pink': P('ショート', 'カラオケ・ピンク', { size: 90, weight: 900, bold: 4, lineHeight: 1.32, color: '#ffffff', stroke: '#2a0018', strokeWidth: 20, accent: '#ff4fa3', position: 'lower', animIn: 'none', animOut: 'none', loop: 'karaoke' }),
  hook: P('ショート', '冒頭フック', { size: 100, weight: 900, bold: 1.5, color: '#111111', hiColor: '#e60033', shape: 'box', fill: '#ffe500', radius: 10, padding: 22, position: 'upper', animIn: 'impact', rotate: -2 }),
  'hook-red': P('ショート', 'フック・赤', { size: 100, weight: 900, bold: 1.5, color: '#ffffff', shape: 'box', fill: '#e60033', radius: 10, padding: 22, position: 'upper', animIn: 'impact', loop: 'pulse' }),
  'word-pop': P('ショート', '一言ドン', { size: 170, weight: 900, bold: 7, color: '#ffffff', stroke: '#000000', strokeWidth: 26, shadow: 'rgba(0,0,0,0.5)', shadowY: 8, shadowBlur: 10, position: 'center', animIn: 'pop', animOut: 'none' }),
  'short-band': P('ショート', '字幕帯', { size: 66, weight: 900, color: '#ffffff', shape: 'box', fill: 'rgba(0,0,0,0.62)', radius: 12, padding: 18, position: 'lower', animIn: 'fade' }),
  'comment-reply': P('ショート', 'コメント返信', { size: 52, weight: 900, color: '#111111', shape: 'chat', fill: '#ffffff', tail: 'bottom-left', padding: 22, position: 'upper', animIn: 'pop' }),
  'tate-bubble': P('ショート', '縦書き吹き出し・赤', { vertical: true, size: 110, weight: 900, bold: 3, color: '#ff1a1a', stroke: '#111111', strokeWidth: 16, shape: 'oval', fill: '#ffffff', tail: 'left', padding: 20, lineHeight: 1.1, position: 'right', animIn: 'pop' }),
  'tate-bubble-black': P('ショート', '縦書き吹き出し・黒', { vertical: true, size: 100, weight: 900, bold: 2, color: '#111111', shape: 'oval', fill: '#ffffff', tail: 'right', padding: 20, lineHeight: 1.1, position: 'left', animIn: 'pop' }),
  tate: P('ショート', '縦書き・白フチ', { vertical: true, size: 104, weight: 900, bold: 4, color: '#ffffff', stroke: '#000000', strokeWidth: 20, lineHeight: 1.15, position: 'right', animIn: 'slide-down' }),
  'stamp-red': P('ショート', 'スタンプ・赤箱', { size: 160, weight: 900, bold: 4, color: '#111111', shape: 'box', fill: '#ff1010', border: '#111111', borderWidth: 10, radius: 0, padding: 24, rotate: 3, position: 'center', animIn: 'impact', animOut: 'none' }),
  'header-title': P('ショート', '固定タイトル', { keepColor: true, pinned: true, size: 68, weight: 900, bold: 2, color: '#ffffff', stroke: '#000000', strokeWidth: 12, shape: 'band', fill: '#000000', padding: 18, position: 'top', animIn: 'none', animOut: 'none' }),
  'kirinuki-title': P('ショート', '切り抜きタイトル（上の黒帯）', { keepColor: true, pinned: true, size: 88, weight: 900, bold: 3, lineHeight: 1.22, color: '#ffffff', hiColor: '#ff2a2a', stroke: '#000000', strokeWidth: 12, shape: 'band', fill: '#000000', padding: 24, position: 'top', animIn: 'none', animOut: 'none' }),
  'react-red': P('ショート', 'リアクション・赤', { size: 124, weight: 900, bold: 5, lineHeight: 1.2, color: '#ff2020', hiColor: '#ffe500', stroke: '#ffffff', strokeWidth: 18, outerStroke: '#2a0505', outerStrokeWidth: 9, rotate: -4, position: 'center', animIn: 'slam', animOut: 'none' }),
  scream: P('ショート', '叫び（オレンジ）', { size: 134, weight: 900, bold: 5, lineHeight: 1.18, gradient: ['#fff15a', '#ff7a00'], color: '#ffb000', stroke: '#ffffff', strokeWidth: 16, outerStroke: '#5a2600', outerStrokeWidth: 10, rotate: -3, position: 'center', animIn: 'slam', animOut: 'none', loop: 'shake' }),
  tsukkomi: P('ショート', 'ツッコミ（青）', { size: 112, weight: 900, bold: 5, lineHeight: 1.2, color: '#1f6bff', hiColor: '#ff2a2a', stroke: '#ffffff', strokeWidth: 16, outerStroke: '#06122e', outerStrokeWidth: 8, rotate: 5, position: 'center', animIn: 'slam', animOut: 'none' }),
  'step-num': P('ショート', '手順・番号', { size: 74, weight: 900, bold: 1, color: '#ffffff', shape: 'pill', fill: '#1a5cff', padding: 20, position: 'upper', animIn: 'slide-right' }),
  note: P('ショート', '注釈（※）', { size: 40, weight: 800, color: '#ffffff', stroke: '#000000', strokeWidth: 7, position: 'bottom-left', animIn: 'fade' }),
  // ── 挿絵（画像を重ねるとき。テロップの「media」に画像素材を指定） ──
  img: P('挿絵', '挿絵', { shadow: 'rgba(0,0,0,0.45)', shadowBlur: 18, shadowY: 6, position: 'center', animIn: 'pop' }),
  'img-card': P('挿絵', '挿絵・白い台紙', { shape: 'box', fill: '#ffffff', radius: 16, padding: 14, position: 'center', animIn: 'pop' }),
  'img-sticker': P('挿絵', '挿絵・シール', { shape: 'box', fill: '#ffffff', radius: 28, padding: 10, rotate: -4, position: 'center', animIn: 'bounce', loop: 'float' }),
  'img-frame': P('挿絵', '挿絵・黒枠', { border: '#111111', borderWidth: 8, position: 'center', animIn: 'zoom' }),
  // ── 基本 ──
  default: P('基本', '標準', { color: '#ffffff', stroke: '#000000', strokeWidth: 10 }),
  yellow: P('基本', '強調・黄', { size: 72, weight: 900, color: '#ffe500', stroke: '#000000', strokeWidth: 12 }),
  'red-edge': P('基本', '赤フチ', { size: 70, weight: 900, color: '#ffffff', stroke: '#e60033', strokeWidth: 12, outerStroke: '#ffffff', outerStrokeWidth: 6 }),
  'blue-edge': P('基本', '青フチ', { size: 70, weight: 900, color: '#ffffff', stroke: '#1a5cff', strokeWidth: 12, outerStroke: '#ffffff', outerStrokeWidth: 6 }),
  'pink-edge': P('基本', 'ピンクフチ', { size: 70, weight: 900, color: '#ffffff', stroke: '#ff4fa3', strokeWidth: 12, outerStroke: '#ffffff', outerStrokeWidth: 6 }),
  'green-edge': P('基本', '緑フチ', { size: 70, weight: 900, color: '#ffffff', stroke: '#13a34a', strokeWidth: 12, outerStroke: '#ffffff', outerStrokeWidth: 6 }),
  subtitle: P('基本', '字幕', { size: 46, weight: 700, color: '#ffffff', stroke: '#000000', strokeWidth: 6 }),
  cinema: P('基本', 'シネマ字幕', { font: FONT_MINCHO, size: 42, weight: 500, color: '#f4f4f4', shadow: 'rgba(0,0,0,0.9)', shadowBlur: 8, shadowY: 2 }),
  title: P('基本', '大見出し', { size: 160, weight: 900, bold: 6, color: '#ffffff', stroke: '#000000', strokeWidth: 24, shadow: 'rgba(0,0,0,0.5)', shadowY: 8, shadowBlur: 14, position: 'center', animIn: 'zoom' }),
  mincho: P('基本', '明朝', { font: FONT_MINCHO, size: 76, weight: 700, color: '#ffffff', shadow: 'rgba(0,0,0,0.85)', shadowBlur: 16 }),
  outline: P('基本', '白抜き', { size: 84, weight: 900, color: 'rgba(0,0,0,0)', stroke: '#ffffff', strokeWidth: 5 }),
  hand: P('基本', '手書き風', { font: FONT_HAND, size: 66, weight: 700, color: '#222222', stroke: '#ffffff', strokeWidth: 12, rotate: -3 }),
  // ── 帯・枠 ──
  band: P('帯・枠', '黒帯', { size: 52, weight: 700, color: '#ffffff', shape: 'band', fill: 'rgba(0,0,0,0.65)', padding: 18 }),
  news: P('帯・枠', 'ニュース帯', { size: 48, weight: 700, color: '#ffffff', shape: 'band', fill: '#1546b8', accent: '#ffcc00', padding: 16, animIn: 'wipe' }),
  name: P('帯・枠', '名前テロップ', { size: 46, weight: 800, color: '#ffffff', shape: 'tag', fill: 'rgba(20,20,20,0.85)', accent: '#ff3b3b', padding: 18, position: 'bottom-left', animIn: 'slide-right' }),
  pill: P('帯・枠', 'カプセル', { size: 52, weight: 800, color: '#111111', shape: 'pill', fill: '#ffffff', padding: 20 }),
  'box-yellow': P('帯・枠', '黄色い箱', { size: 56, weight: 900, color: '#111111', shape: 'box', fill: '#ffe500', radius: 6, padding: 18, animIn: 'pop' }),
  'box-red': P('帯・枠', '赤い箱', { size: 56, weight: 900, color: '#ffffff', shape: 'box', fill: '#e60033', radius: 6, padding: 18, animIn: 'pop' }),
  frame: P('帯・枠', '二重枠', { size: 60, weight: 800, color: '#ffffff', stroke: '#000000', strokeWidth: 6, shape: 'frame', border: '#ffffff', borderWidth: 4, padding: 26 }),
  marker: P('帯・枠', '蛍光ペン', { size: 62, weight: 900, color: '#111111', stroke: '#ffffff', strokeWidth: 8, shape: 'marker', fill: 'rgba(255,236,0,0.9)', animIn: 'wipe' }),
  ribbon: P('帯・枠', 'リボン', { size: 54, weight: 800, color: '#ffffff', shape: 'ribbon', fill: '#d6264f', padding: 22 }),
  sticky: P('帯・枠', '付箋', { font: FONT_HAND, size: 52, weight: 700, color: '#333333', shape: 'sticky', fill: '#fff59d', rotate: -2, padding: 26 }),
  board: P('帯・枠', '黒板', { font: FONT_HAND, size: 56, weight: 700, color: '#f5f5ee', shape: 'box', fill: '#1f4d36', border: '#8b5a2b', borderWidth: 10, radius: 4, padding: 30 }),
  warning: P('帯・枠', '警告', { size: 56, weight: 900, color: '#111111', shape: 'stripes', fill: '#ffd400', padding: 24, loop: 'pulse' }),
  // ── 吹き出し ──
  bubble: P('吹き出し', '吹き出し・左', { size: 52, weight: 800, color: '#111111', shape: 'bubble', fill: '#ffffff', border: '#111111', borderWidth: 5, tail: 'bottom-left', padding: 26, animIn: 'pop' }),
  'bubble-r': P('吹き出し', '吹き出し・右', { size: 52, weight: 800, color: '#111111', shape: 'bubble', fill: '#ffffff', border: '#111111', borderWidth: 5, tail: 'bottom-right', padding: 26, animIn: 'pop' }),
  'bubble-dark': P('吹き出し', '黒い吹き出し', { size: 50, weight: 800, color: '#ffffff', shape: 'bubble', fill: '#222222', border: '#ffffff', borderWidth: 4, tail: 'bottom-left', padding: 26, animIn: 'pop' }),
  oval: P('吹き出し', '丸吹き出し', { size: 50, weight: 800, color: '#111111', shape: 'oval', fill: '#ffffff', border: '#111111', borderWidth: 5, tail: 'bottom', padding: 30, animIn: 'pop' }),
  thought: P('吹き出し', '考え中', { size: 48, weight: 700, color: '#333333', shape: 'thought', fill: '#ffffff', border: '#666666', borderWidth: 4, tail: 'bottom-left', padding: 34, loop: 'float' }),
  shout: P('吹き出し', '叫び', { size: 66, weight: 900, color: '#e60033', stroke: '#ffffff', strokeWidth: 8, shape: 'shout', fill: '#ffffff', border: '#111111', borderWidth: 6, padding: 46, animIn: 'impact', loop: 'tremble' }),
  cloud: P('吹き出し', '雲', { size: 50, weight: 800, color: '#1d4e7a', shape: 'cloud', fill: '#eaf6ff', border: '#5aa9e6', borderWidth: 4, padding: 36, loop: 'float' }),
  'chat-green': P('吹き出し', 'チャット・緑', { size: 44, weight: 600, color: '#ffffff', shape: 'chat', fill: '#06c755', tail: 'right', padding: 20, position: 'right', animIn: 'pop' }),
  'chat-gray': P('吹き出し', 'チャット・灰', { size: 44, weight: 600, color: '#111111', shape: 'chat', fill: '#e9e9eb', tail: 'left', padding: 20, position: 'left', animIn: 'pop' }),
  comment: P('吹き出し', '流れるコメント', { size: 54, weight: 800, color: '#ffffff', stroke: 'rgba(0,0,0,0.75)', strokeWidth: 6, loop: 'flow', animIn: 'none', animOut: 'none', position: 'top' }),
  whisper: P('吹き出し', 'ひそひそ', { size: 40, weight: 600, color: '#444444', shape: 'bubble', fill: 'rgba(255,255,255,0.92)', border: '#777777', borderWidth: 3, dashed: true, tail: 'bottom-left', padding: 22 }),
  question: P('吹き出し', 'はてな', { size: 52, weight: 800, color: '#7a4a00', shape: 'oval', fill: '#fff8d6', border: '#f0a500', borderWidth: 5, tail: 'bottom-right', padding: 30, loop: 'swing' }),
  // ── 演出 ──
  'neon-pink': P('演出', 'ネオン・ピンク', { size: 76, weight: 700, color: '#ffffff', stroke: '#ff7ae6', strokeWidth: 3, glow: '#ff2bd6', glowSize: 34, loop: 'flicker' }),
  'neon-blue': P('演出', 'ネオン・青', { size: 76, weight: 700, color: '#ffffff', stroke: '#7ae0ff', strokeWidth: 3, glow: '#18b4ff', glowSize: 34, loop: 'flicker' }),
  gold: P('演出', 'ゴールド', { size: 86, weight: 900, gradient: ['#fff6c4', '#ffcf3d', '#b8860b'], stroke: '#4a2f00', strokeWidth: 10, deco: 'sparkle', decoColor: '#fff3a0', animIn: 'zoom' }),
  fire: P('演出', '炎', { size: 86, weight: 900, gradient: ['#fff200', '#ff8a00', '#e60000'], stroke: '#2a0000', strokeWidth: 10, deco: 'fire', loop: 'shake', animIn: 'slide-up' }),
  ice: P('演出', '氷', { size: 86, weight: 900, gradient: ['#ffffff', '#9be7ff', '#2f8bd8'], stroke: '#0b2a4a', strokeWidth: 10, deco: 'sparkle', decoColor: '#dff8ff' }),
  rainbow: P('演出', '虹色', { size: 80, weight: 900, color: '#ffffff', stroke: '#000000', strokeWidth: 12, loop: 'rainbow' }),
  kaan: P('演出', 'カーン！', { size: 140, weight: 900, bold: 5, italic: true, color: '#ffffff', stroke: '#000000', strokeWidth: 20, outerStroke: '#ffe500', outerStrokeWidth: 8, rotate: -6, deco: 'burst', animIn: 'impact', position: 'center' }),
  dokan: P('演出', 'ドカン', { size: 104, weight: 900, color: '#e60000', stroke: '#ffffff', strokeWidth: 10, shape: 'shout', fill: '#ffcf00', border: '#e60000', borderWidth: 8, padding: 50, animIn: 'impact', loop: 'tremble', position: 'center' }),
  kirakira: P('演出', 'キラキラ', { size: 78, weight: 900, color: '#ffffff', stroke: '#ff5fb0', strokeWidth: 10, outerStroke: '#ffffff', outerStrokeWidth: 5, deco: 'sparkle', decoColor: '#ffffff', loop: 'float', animIn: 'pop' }),
  love: P('演出', 'ラブ', { size: 80, weight: 900, gradient: ['#ffe0f0', '#ff4fa3'], stroke: '#ffffff', strokeWidth: 10, deco: 'hearts', loop: 'pulse', animIn: 'pop' }),
  music: P('演出', '音符', { size: 72, weight: 900, color: '#ffffff', stroke: '#3a2bd6', strokeWidth: 10, deco: 'notes', loop: 'swing' }),
  horror: P('演出', 'ホラー', { font: FONT_MINCHO, size: 84, weight: 900, color: '#c00000', shadow: 'rgba(255,0,0,0.7)', shadowBlur: 24, loop: 'tremble', animIn: 'blur' }),
  glitch: P('演出', 'グリッチ', { font: FONT_MONO, size: 78, weight: 900, color: '#ffffff', glitch: true, loop: 'shake' }),
  cyber: P('演出', 'サイバー', { font: FONT_MONO, size: 56, weight: 700, color: '#39ff88', glow: '#00ff66', glowSize: 16, animIn: 'typewriter' }),
  pop3d: P('演出', '立体', { size: 92, weight: 900, color: '#ffe500', stroke: '#000000', strokeWidth: 8, depth: '#e65c00', depthSize: 12, animIn: 'bounce' }),
  popshadow: P('演出', 'ポップ影', { size: 82, weight: 900, color: '#ffffff', stroke: '#111111', strokeWidth: 8, shadow: '#ff3b7a', shadowX: 9, shadowY: 9, shadowBlur: 0, animIn: 'pop' }),
  retro: P('演出', 'レトロ', { font: FONT_ROUND, size: 80, weight: 900, color: '#fff3d6', stroke: '#7a3b00', strokeWidth: 10, shadow: '#e86f00', shadowX: 7, shadowY: 7, shadowBlur: 0 }),
  cute: P('演出', 'ゆるかわ', { font: FONT_ROUND, size: 70, weight: 900, color: '#ff7eb3', stroke: '#ffffff', strokeWidth: 12, outerStroke: '#ffc2dc', outerStrokeWidth: 6, loop: 'float', animIn: 'bounce' }),
  manga: P('演出', 'マンガ', { size: 84, weight: 900, italic: true, color: '#ffffff', stroke: '#000000', strokeWidth: 12, rotate: -4, deco: 'speed', animIn: 'slide-left' }),
  celebrate: P('演出', 'お祝い', { size: 96, weight: 900, gradient: ['#ffffff', '#ffe36e'], stroke: '#d1006a', strokeWidth: 12, deco: 'confetti', animIn: 'pop', position: 'center' }),
  halo: P('演出', '後光', { size: 90, weight: 900, color: '#ffffff', stroke: '#c47a00', strokeWidth: 10, deco: 'rays', decoColor: '#ffe680', animIn: 'zoom', position: 'center' }),
  sad: P('演出', 'しょんぼり', { font: FONT_ROUND, size: 60, weight: 800, color: '#9fb7d9', stroke: '#22324a', strokeWidth: 8, loop: 'float', animIn: 'slide-down' }),
};

/* ---------- 値のチェック ---------- */

function checkStyleValue(key, v) {
  const type = STYLE_FIELDS[key];
  if (type === undefined || v === undefined || v === null) return undefined;
  if (Array.isArray(type)) {
    if (typeof type[0] === 'string') return type.includes(v) ? v : undefined;
    const n = num(v, NaN);
    return isFinite(n) ? clamp(n, type[0], type[1]) : undefined;
  }
  switch (type) {
    case 'text': return typeof v === 'string' ? v.slice(0, 300) : undefined;
    case 'bool': return typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : undefined;
    case 'color': return v === '' ? '' : (validColor(v) || undefined);
    case 'colors': {
      if (v === null || v === '') return null;
      const arr = Array.isArray(v) ? v : String(v).split(/[,>]/);
      const ok = arr.map(validColor).filter(Boolean).slice(0, 5);
      return ok.length >= 2 ? ok : undefined;
    }
    case 'shape': return v in SHAPES ? v : undefined;
    case 'tail': return v in TAILS ? v : undefined;
    case 'deco': return v in DECOS ? v : undefined;
    case 'anim': return v in ANIMATIONS ? v : undefined;
    case 'loop': return v in LOOPS ? v : undefined;
    case 'position': return v in POSITIONS ? v : undefined;
  }
  return undefined;
}

/** スタイルの項目だけを取り出してチェックした新しいオブジェクトを返す */
function cleanStyleProps(obj, w, where) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (!(k in STYLE_FIELDS)) continue;
    const c = checkStyleValue(k, v);
    if (c === undefined) { if (w) w.push(`${where}: ${k} の値 ${JSON.stringify(v)} は使えないので無視しました`); continue; }
    out[k] = c;
  }
  return out;
}

function normalizeStyles(raw, w) {
  const out = {};
  for (const [name, def] of Object.entries(raw || {})) {
    if (!/^[\w-]{1,40}$/.test(name) || !def || typeof def !== 'object') { w.push(`スタイル名 "${name}" は使えないので飛ばしました（英数字と - _ だけ）`); continue; }
    const s = cleanStyleProps(def, w, `スタイル ${name}`);
    if (s.base && !STYLE_PRESETS[s.base]) { w.push(`スタイル ${name}: base "${s.base}" はないので default にしました`); s.base = 'default'; }
    out[name] = s;
  }
  return out;
}

/** スタイル名 → 全項目がそろったスタイル */
function getStyle(p, name) {
  const custom = p && p.styles && p.styles[name];
  const preset = STYLE_PRESETS[name];
  if (custom) return Object.assign({}, BASE_STYLE, STYLE_PRESETS[custom.base] || (preset ? preset : STYLE_PRESETS.default), custom);
  return Object.assign({}, BASE_STYLE, preset || STYLE_PRESETS.default);
}
const styleExists = (p, name) => !!(STYLE_PRESETS[name] || (p && p.styles && p.styles[name]));
function allStyleNames(p) {
  return [...Object.keys(STYLE_PRESETS), ...Object.keys((p && p.styles) || {}).filter(k => !STYLE_PRESETS[k])];
}

/**
 * 挿絵の「大事な部分」。ここだけは必ずセーフゾーンの中に置き、残り（体・背景）は画面の端やボタンの下にかかってもよい
 * 値は画像の中の割合 [左, 上, 右, 下]。telop.keep には名前か、この形の配列を書く
 */
const KEEP_AREAS = {
  all: { label: '全体（図・注釈・商品など）', r: [0, 0, 1, 1] },
  face: { label: '顔のあたり（上の真ん中）', r: [0.2, 0, 0.8, 0.45] },
  top: { label: '上半分（頭・上半身）', r: [0, 0, 1, 0.5] },
  center: { label: '真ん中', r: [0.2, 0.2, 0.8, 0.8] },
  bottom: { label: '下半分', r: [0, 0.5, 1, 1] },
};
/** 挿絵の大事な部分 [左, 上, 右, 下]（全体なら null） */
function keepRect(telop) {
  const k = telop && telop.keep;
  const r = Array.isArray(k) ? k : k && KEEP_AREAS[k] ? KEEP_AREAS[k].r : null;
  return r && !(r[0] <= 0 && r[1] <= 0 && r[2] >= 1 && r[3] >= 1) ? r : null;
}
function cleanKeep(v, w, where) {
  if (v == null || v === 'all') return undefined;
  if (typeof v === 'string') {
    if (KEEP_AREAS[v]) return v;
    w.push(`${where}: keep "${v}" はないので全体にしました`); return undefined;
  }
  if (Array.isArray(v) && v.length === 4 && v.every(x => isNum(num(x, NaN)))) {
    let [x0, y0, x1, y1] = v.map(x => clamp(num(x), 0, 1));
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (x1 - x0 < 0.05 || y1 - y0 < 0.05) { w.push(`${where}: keep が小さすぎるので全体にしました`); return undefined; }
    return [x0, y0, x1, y1].map(r3);
  }
  w.push(`${where}: keep は名前か [左, 上, 右, 下] で書いてください（全体にしました）`);
  return undefined;
}

/** テロップ1枚を正しい形に直す。だめなら null */
function normalizeTelop(raw, p, w, where) {
  if (!raw || typeof raw !== 'object') { w.push(`${where}: 形式が違うので飛ばしました`); return null; }
  // 挿絵（画像を重ねる）: media に画像素材の id
  const media = typeof raw.media === 'string' && p.media.some(m => m.id === raw.media && m.kind === 'image') ? raw.media : null;
  if (raw.media != null && !media) w.push(`${where}: 画像素材 "${raw.media}" がないので文字のテロップとして読みました`);
  let text = raw.text == null ? '' : String(raw.text).replace(/\\n/g, '\n');
  if (!text.trim() && media) text = '挿絵';
  if (!text.trim()) { w.push(`${where}: 文字が空なので飛ばしました`); return null; }
  const start = parseTime(raw.start);
  let end = parseTime(raw.end);
  if (!isFinite(start)) { w.push(`${where}「${text.slice(0, 12)}」: start が読めないので飛ばしました`); return null; }
  if (!isFinite(end) && isFinite(num(raw.duration, NaN))) end = start + num(raw.duration, 2);
  if (!(end > start)) { if (isFinite(end)) w.push(`${where}: end が start より前なので2秒にしました`); end = start + 2; }
  const t = {
    id: typeof raw.id === 'string' ? raw.id : '',
    start: r3(Math.max(0, start)), end: r3(Math.max(start + MIN_LEN, end)),
    text: text.slice(0, 2000),
    style: 'default',
  };
  if (raw.style != null) {
    if (styleExists(p, raw.style)) t.style = raw.style;
    else w.push(`${where}: スタイル "${raw.style}" はないので default にしました`);
  }
  if (isNum(num(raw.x, NaN)) && isNum(num(raw.y, NaN))) { t.x = r3(clamp(num(raw.x), -0.5, 1.5)); t.y = r3(clamp(num(raw.y), -0.5, 1.5)); }
  if (isNum(num(raw.animDuration, NaN))) t.animDuration = clamp(num(raw.animDuration), 0, 5);
  if (media) {
    t.media = media;
    t.imgW = r3(clamp(num(raw.imgW, 0.5), 0.05, 1));
    if (raw.important === false) t.important = false;   // 飾り（セーフゾーンの外に出してよい）
    else { const k = cleanKeep(raw.keep, w, where); if (k !== undefined) t.keep = k; }   // 大事な部分だけ内側に
  }
  normalizeSe(raw, t, w, where);
  Object.assign(t, cleanStyleProps(raw, w, where));
  delete t.label; delete t.cat; delete t.base;
  return t;
}

/** テロップの最終的な見た目（スタイル + テロップごとの上書き） */
function resolveTelop(p, telop) {
  const st = getStyle(p, telop.style);
  for (const k of Object.keys(STYLE_FIELDS)) if (telop[k] !== undefined && k !== 'label' && k !== 'cat' && k !== 'base') st[k] = telop[k];
  return st;
}

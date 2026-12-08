/* 08_ai.js — AI（ChatGPT・Claude など）にテロップと演出を作ってもらうための文章づくりと、返事の読み込み
 *
 * KIRIBARI 自身は AI と通信しません。
 *  1. buildAiPrompt() で「動画の情報 + 書き方のルール + 依頼」をまとめた文章を作る → 利用者がコピーして AI に貼る
 *  2. AI の返事（JSON）を利用者が貼る → extractAiJson() で取り出し、applyAiReply() で取り込む（元に戻せる）
 */

function aiStyleCatalog(p) {
  const byCat = {};
  for (const name of allStyleNames(p)) {
    const st = getStyle(p, name);
    const cat = (p.styles[name] && !STYLE_PRESETS[name]) ? 'このプロジェクト独自' : st.cat || 'その他';
    const notes = [];
    if (st.shape !== 'none') notes.push(SHAPES[st.shape]);
    if (st.deco !== 'none') notes.push(DECOS[st.deco]);
    if (st.loop !== 'none') notes.push(LOOPS[st.loop].label);
    (byCat[cat] = byCat[cat] || []).push(`"${name}"（${st.label || name}${notes.length ? '・' + notes.join('・') : ''}）`);
  }
  return Object.entries(byCat).map(([cat, list]) => `- ${cat}: ${list.join(', ')}`).join('\n');
}

const listKeys = obj => Object.entries(obj).map(([k, v]) => `"${k}"=${typeof v === 'string' ? v : v.label}`).join(', ');

function buildAiPrompt(p, request, opts = {}) {
  const dur = projectDuration(p);
  const L = [];
  const mode = opts.mode === 'add' ? 'add' : 'replace';
  L.push('あなたは動画編集のアシスタントです。動画編集ツール「KIRIBARI」に読み込ませる、テロップ（字幕・強調文字・吹き出し）と演出（エフェクト）の JSON を作ってください。');
  L.push('');
  L.push('## 返事の形');
  L.push('- ```json で始まるコードブロックを1つだけ返してください。');
  L.push('- 形: {"telops": [ ... ], "effects": [ ... ], "styles": { ... }}（effects と styles は必要なときだけ）');
  if (mode === 'replace') L.push('- この返事で、今あるテロップとエフェクトはすべて置き換わります。必要なものは全部入れてください。');
  else L.push('- この返事は、今あるテロップとエフェクトに追加されます。新しく足すものだけを書いてください。');
  L.push(`- 時間は秒（小数OK）。動画の長さは ${dur.toFixed(2)} 秒なので、0〜${dur.toFixed(2)} の中に収めてください。`);
  const vertical = isPortrait916(p);
  if (vertical) L.push('- 縦のショート動画です。1枚のテロップは 1行10〜12文字・2行まで。長い文は意味の切れ目で分けて、時間を区切ってください（小さくして詰め込まない）。改行は \\n。');
  else L.push('- 1枚のテロップは読める長さに（目安: 1行16〜20文字、2行まで）。長い文は分けて、時間を区切ってください。改行は \\n。');
  L.push('- 表示時間は 1秒あたり 6〜8文字 が読める速さです。短くても 0.8秒 以上にしてください。');
  L.push('- 同じ時間に2枚以上出すときは position を変えて重ならないようにしてください。');
  L.push('- 話し言葉の字幕の作り方: 話した言葉をそのまま使い、「えー」「あの」などの言いよどみは省く。文末の「。」は付けない（「！」「？」は残してよい）。1枚は話の1息ぶん。区切りと改行は意味のまとまりで入れ、「玉ねぎ／を」のように言葉の途中や助詞の前で切らない。');
  L.push('- 字幕と字幕の間は空けない（次の字幕が出るまで前の字幕を出しておく。ただし1秒以上話していない所は空けてよい）。');
  L.push('- 大事な言葉（数字・結論・名詞）は {　} で囲むと強調の色になります（例: "まずは{玉ねぎ}を"）。1枚に1か所まで。');
  L.push('- 強調・ツッコミ・効果音（例: カーン！ ドーン キラーン）には、演出系のスタイルやエフェクトを使うと効果的です。使いすぎず、ここぞという所に。');
  L.push('');
  L.push('## 迫力の出し方（大事）');
  L.push('- 盛り上がる所（驚き・叫び・ツッコミ・オチ・結果発表）には、3つを同じ start で重ねる: ①目立つテロップ（"react-red" / "scream" / "tsukkomi" / "word-pop" / "kaan" / "stamp-red"）②カメラの演出（"snap-zoom" 顔アップ、"punch"、"impact"）③効果音（"se"）。さらに "lines"（集中線）や "speed"（スピード線）、"invert"（ネガ反転）を足すと強くなる。');
  L.push('- 顔に寄るとき: "snap-zoom" / "punch" / "zoom-in" / "impact" / "lines" に "x", "y"（顔の位置。画面に対する割合 0〜1）を書くと、そこへ向かって寄る（集中線はそこへ集まる）。分からなければ省く（画面の真ん中）。');
  L.push('- カットの切れ目（下の「映像の並び」の境目）には "zoom-trans"（切れ目の 0.15秒前〜0.15秒後）と "se": "whoosh" を付けるとテンポが出る。');
  L.push('- 効果音: テロップにもエフェクトにも "se" を書くと、その start で鳴る。"seVolume"（0〜2、ふつう 1）。' + listKeys(SFX));
  L.push('- 効果音の目安: 驚き・強調 "don"、ツッコミ・オチ "kaan"、爆発・大騒ぎ "boom"、発表 "dedon"、決め "chan"、場面転換 "whoosh" / "hyun"、テロップが出る "pop"、ひらめき "pico" / "kira"、正解 "pinpon"、不正解 "bubu"、落ち込み "zun"、とぼけ "boyon"。0.35秒以内に2つ重ねない。普通の字幕すべてには付けない（多すぎるとうるさい）。2〜4秒に1回くらいが目安。');
  L.push('- 配信・ゲームの切り抜きでは、動画全体に出すタイトルを "kirinuki-title"（上の黒帯・2行。2行目の大事な言葉を {　} で赤に）にすると、それらしく見える。');
  if (vertical) {
    L.push('- ショート動画のコツ: 最初の1〜2秒に、続きを見たくなる一言（"hook" / "hook-red" スタイル）を置く。話し言葉の字幕は "short" か "karaoke"（読む所に色が付く）、大事な一語は "word-pop"。');
    L.push('- 会話は縦書きの吹き出し（"tate-bubble" / "tate-bubble-black"）、オチや拒否は "stamp-red" と effects の "grayout"（同じ start）で前の場面を灰色に沈めると効果的。動画全体に出すタイトルは "header-title"（start 0、end は動画の長さ）。');
    if (safeRect(p)) L.push('- 画面の端やアプリのボタン（デッドゾーン）は目安なので、気にしなくてかまいません。位置は "position" で大まかに決めれば、画面の真ん中を中心に自然に置かれます。');
  }
  L.push('');
  L.push('## telops の項目');
  L.push('- "start", "end": 表示する時間（秒） ／ "text": 文字（必須。{言葉} で強調の色）');
  L.push('- "style": スタイル名（下の一覧から。省くと "default"）');
  L.push(`- "position": 置く場所。${listKeys(POSITIONS)}（省くとスタイルの既定）`);
  L.push('- "x", "y": 自由な位置（画面に対する割合 0〜1、テロップの中心）。position より優先');
  L.push('- "se": 出るときに鳴らす効果音の名前（下の「迫力の出し方」）、"seVolume": 大きさ 0〜2');
  L.push(`- "animIn" / "animOut": 登場・退場の動き。${listKeys(ANIMATIONS)}`);
  L.push(`- "loop": 表示中ずっと続く動き。${listKeys(LOOPS)}`);
  L.push('- 見た目をその1枚だけ変えたいときは、下の「スタイルの項目」をテロップに直接書けます（例: "color": "#ff0000", "size": 90）');
  L.push('- 挿絵（画像を重ねる）: "media" に下の「画像素材」の id、"imgW" に幅（画面の幅に対する割合 0.05〜1）、"style" は "img" / "img-card" / "img-sticker" / "img-frame"。"text" は名前でよい');
  L.push('- "important": false は飾り（画面の端やボタンの下にかかってもよいもの）。図・注釈・商品・説明に必要な挿絵は省いて（＝大事なもの）');
  L.push(`- "keep"（なくてよい）: 人物・キャラを大きく見せたいとき "face" にすると、顔だけ隠れない所に置き、体は画面の端にかかってよくなる。ほかに ${listKeys(KEEP_AREAS)}`);
  if (safeRect(p)) L.push('- 1枚に詰め込みすぎると、隠れない範囲に収めるため小さくなります。長い文は分けてください');
  L.push('');
  L.push('## 使えるスタイル（"style" に書く名前）');
  L.push(aiStyleCatalog(p));
  L.push('');
  L.push('## スタイルの項目（新しいスタイルを "styles" に作るときや、テロップごとの上書きに使う）');
  L.push('- "base": 元にするスタイル名（例 "yellow"。書いた項目だけ変わる）');
  L.push('- 文字: "font"（"gothic" ではなくCSSのフォント指定）, "size"（短い辺1080pxのときのpx。縦ショートの字幕90〜100、強調100〜170、見出し140〜170。横動画の字幕は50〜60）, "bold"（文字を太く見せる 0〜12）, "hiColor"（{言葉} の色）, "weight"（100〜900）, "italic", "color", "gradient"（["#上の色","#下の色"]）');
  L.push('- フチ・光: "stroke", "strokeWidth", "outerStroke", "outerStrokeWidth", "glow", "glowSize", "shadow", "shadowX", "shadowY", "shadowBlur", "depth"（立体の色）, "depthSize", "glitch"（true/false）, "rotate"（度）');
  L.push('- 縦書き: "vertical": true（縦の吹き出しのセリフなどに。右の列から書く）。"keepColor": true は「灰色に沈める」演出のときも色を残す（固定タイトルなど）');
  L.push(`- 形: "shape" = ${listKeys(SHAPES)}`);
  L.push('  "fill"（形の色）, "border", "borderWidth", "dashed", "radius", "padding", "accent"（帯・タグの差し色）');
  L.push(`  "tail"（吹き出しのしっぽ）= ${listKeys(TAILS)}`);
  L.push(`- 飾り: "deco" = ${listKeys(DECOS)}、"decoColor"`);
  L.push('- 既定の動き: "animIn", "animOut", "loop", "position"');
  L.push('');
  L.push('## effects（画面全体の演出）の項目');
  L.push('- "type", "start", "end", "strength"（強さ 0〜3、ふつう 1）');
  L.push('- ブラー・モザイクを一部だけにかけるとき: "x", "y", "w", "h"（画面に対する割合 0〜1。左上が x,y）');
  L.push('- 拍に合わせるもの（拍で〜）: "sync" = "beat"（表拍） / "offbeat"（裏拍） / "both"');
  L.push('- "color": フラッシュなどの色（省略可）');
  L.push('- 顔などに寄るもの（"snap-zoom" "punch" "zoom-in" "zoom-out" "impact" "lines"）: "x", "y" = 寄る先（画面に対する割合 0〜1）');
  L.push('- "se": 効果音の名前（start で鳴る）、"seVolume": 大きさ');
  L.push('- type の一覧: ' + Object.entries(EFFECTS).map(([k, v]) => `"${k}"=${v.label}${v.desc ? '（' + v.desc + '）' : ''}`).join(', '));
  L.push('');
  L.push('## この動画の情報');
  L.push(`- 画面: ${p.canvas.width}×${p.canvas.height}、${p.canvas.fps}fps、長さ ${dur.toFixed(2)} 秒`);
  const lay = layoutClips(p);
  if (lay.length) {
    L.push('- 映像の並び:');
    for (const l of lay) {
      const m = p.media.find(x => x.id === l.clip.media);
      L.push(`  - ${l.start.toFixed(2)}〜${l.end.toFixed(2)}秒: ${m ? (m.kind === 'image' ? '画像' : '動画') + '「' + m.name + '」' : '素材'}${m && m.kind === 'video' ? `（元の ${l.clip.in.toFixed(2)}〜${l.clip.out.toFixed(2)}秒）` : ''}`);
    }
  }
  const imgs = p.media.filter(m => m.kind === 'image');
  if (imgs.length) L.push('- 画像素材（挿絵に使える）: ' + imgs.map(m => `"${m.id}"=「${m.name}」${m.width ? `（${m.width}×${m.height}）` : ''}`).join('、'));
  for (const a of p.audio) {
    const m = p.media.find(x => x.id === a.media);
    L.push(`- 音声「${m ? m.name : a.media}」: ${a.start.toFixed(2)}〜${(a.start + clipLength(a)).toFixed(2)}秒${m && m.beats ? `、BPM ${m.beats.bpm}` : ''}`);
  }
  const bt = beatTimes(p);
  if (bt.beats.length) {
    const cut = list => list.filter(x => x <= dur).slice(0, 160).map(x => x.toFixed(2)).join(', ');
    L.push(`- BGMの拍（表拍）の時刻: ${cut(bt.beats)}${bt.beats.length > 160 ? ' …' : ''}`);
    L.push(`- 裏拍の時刻: ${cut(bt.offbeats)}${bt.offbeats.length > 160 ? ' …' : ''}`);
    L.push('- テロップの出だしや演出を拍・裏拍に合わせると、テンポよく見えます。');
  }
  if (opts.speech && opts.speech.length) {
    const sp = opts.speech.filter(r => r[0] < dur);
    L.push(`- 話している区間（声がある所の秒。字幕の start・end はこれに合わせる。長い区間は意味で分ける）: ${sp.slice(0, 300).map(([a, b]) => a.toFixed(2) + '〜' + b.toFixed(2)).join(', ')}${sp.length > 300 ? ' …' : ''}`);
  }
  if (opts.includeCurrent && (p.telops.length || p.effects.length)) {
    L.push('- 今のテロップとエフェクト:');
    L.push('```json');
    L.push(JSON.stringify({ telops: p.telops.map(t => { const o = Object.assign({}, t); delete o.id; return o; }), effects: p.effects.map(e => { const o = Object.assign({}, e); delete o.id; return o; }) }));
    L.push('```');
  }
  L.push('');
  L.push('## 返事の例');
  L.push('```json');
  L.push(JSON.stringify({
    telops: [
      { start: 0.5, end: 3.0, text: '今日は\nカレーを作ります', style: 'title', position: 'center' },
      { start: 3.2, end: 5.0, text: 'まずは玉ねぎ', style: 'default' },
      { start: 5.0, end: 6.2, text: 'カーン！', style: 'kaan', position: 'upper', se: 'kaan' },
      { start: 6.5, end: 8.0, text: 'え、多くない？', style: 'react-red', se: 'don' },
    ],
    effects: [{ type: 'impact', start: 5.0, end: 5.8 }, { type: 'snap-zoom', start: 6.5, end: 7.6, x: 0.5, y: 0.35 }, { type: 'lines', start: 6.5, end: 7.6, x: 0.5, y: 0.35 }, { type: 'zoom-trans', start: 2.85, end: 3.15, se: 'whoosh' }],
  }, null, 1));
  L.push('```');
  L.push('');
  L.push('## 依頼');
  L.push(request && request.trim() ? request.trim() : '（依頼文なし）この動画に合う見出しと強調テロップを考えてください。');
  return L.join('\n');
}

/** 返事の文章から JSON を取り出す（```json ブロック → 文中の {…} / […] の順に探す。SRT でも可） */
function extractAiJson(text) {
  const s = String(text || '');
  const tries = [];
  for (const m of s.matchAll(/```[a-zA-Z]*\s*\n?([\s\S]*?)```/g)) tries.push(m[1]);
  tries.push(s);
  for (const c of tries) {
    for (const cand of [c.trim(), balancedJson(c)]) {
      if (!cand) continue;
      for (const v of [cand, cand.replace(/,\s*([}\]])/g, '$1')]) {
        try { return JSON.parse(v); } catch (_) { /* 次を試す */ }
      }
    }
  }
  const subs = parseSubtitles(s);
  if (subs.length) return { telops: subs };
  throw new Error('返事の中に JSON が見つかりませんでした。```json のブロックをそのまま貼ってください。');
}

/** 最初の { か [ から、対応する閉じかっこまでを切り出す */
function balancedJson(s) {
  const i = s.search(/[{[]/);
  if (i < 0) return '';
  const stack = [];
  let inStr = false, esc = false;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') { stack.pop(); if (!stack.length) return s.slice(i, j + 1); }
  }
  return '';
}

/** 取り出した JSON をプロジェクトに入れた「新しいプロジェクト」を返す（元のものは変えない） */
function applyAiReply(p, data, mode) {
  const w = [];
  let telops, effects, styles;
  if (Array.isArray(data)) telops = data;
  else if (data && typeof data === 'object') {
    telops = data.telops || data.subtitles || data.captions;
    effects = data.effects;
    styles = data.styles;
    if (data.format === PROJECT_FORMAT) w.push('プロジェクト全体の JSON でしたが、テロップ・エフェクト・スタイルだけを取り込みました');
  }
  if (!Array.isArray(telops) && !Array.isArray(effects)) throw new Error('"telops"（または "effects"）の配列が見つかりませんでした');
  const np = deepCopy(p);
  if (styles && typeof styles === 'object') Object.assign(np.styles, normalizeStyles(styles, w));
  const dur = projectDuration(np);
  const fit = (item, label) => {
    if (dur > 0 && item.start >= dur) { w.push(`${label}: 動画の長さ（${dur.toFixed(2)}秒）より後なので飛ばしました`); return false; }
    if (dur > 0 && item.end > dur) { item.end = r3(dur); }
    return true;
  };
  const newT = [], newE = [];
  (telops || []).forEach((r, i) => { const t = normalizeTelop(r, np, w, `テロップ${i + 1}`); if (t && fit(t, `テロップ${i + 1}「${t.text.slice(0, 10)}」`)) newT.push(t); });
  (effects || []).forEach((r, i) => { const e = normalizeEffect(r, w, `エフェクト${i + 1}`); if (e && fit(e, `エフェクト${i + 1}`)) newE.push(e); });
  if (mode !== 'add') { if (Array.isArray(telops)) np.telops = []; if (Array.isArray(effects)) np.effects = []; }
  for (const t of newT) { t.id = nextId('t', np.telops); np.telops.push(t); }
  for (const e of newE) { e.id = nextId('e', np.effects); np.effects.push(e); }
  np.telops.sort((a, b) => a.start - b.start);
  np.effects.sort((a, b) => a.start - b.start);
  return { project: np, telops: newT.length, effects: newE.length, warnings: w };
}

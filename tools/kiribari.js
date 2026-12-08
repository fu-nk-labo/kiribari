#!/usr/bin/env node
// KIRIBARI のコマンド。AI エージェント（Claude Code・Codex など）や人が、プロジェクト JSON を書いたあと
// ブラウザを開かずに確かめる・直す・AI の返事を取り込むためのもの。通信せず、追加の部品もいりません（Node.js 18 以上）。
//
//   node tools/kiribari.js check   動画.kiribari.json [--json]        問題の一覧（直すべきものがあれば終了コード 1）
//   node tools/kiribari.js summary 動画.kiribari.json [--json]        長さ・素材・テロップとエフェクトの時間割・拍
//   node tools/kiribari.js fix     動画.kiribari.json [-o 出力 | --write]  正しい形に直す（既定は画面に出すだけ）
//   node tools/kiribari.js apply   動画.kiribari.json 返事.txt [--add] [-o 出力 | --write]  AI の返事を取り込む（- で標準入力）
//   node tools/kiribari.js styles  [動画.kiribari.json] [--json]      使えるスタイル名・エフェクト・効果音
//   node tools/kiribari.js prompt  [動画.kiribari.json] [依頼文…] [--add]  AI に渡す文章（書き方のルールとスタイル一覧込み）
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

/** src の中から、画面（DOM）を使わない部分だけを読み込む */
function loadCore() {
  const files = fs.readdirSync(path.join(root, 'src')).filter(f => /^(0\d|1[12456])_.*\.js$/.test(f)).sort();
  const src = files.map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');
  const names = ['APP_VERSION', 'fmtTime', 'normalizeProject', 'newProject', 'projectDuration', 'layoutClips', 'resolveTelop', 'drawTelop',
    'safeZoneIssues', 'lengthNote', 'safeRect', 'beatTimes', 'allStyleNames', 'getStyle', 'STYLE_PRESETS', 'POSITIONS',
    'buildAiPrompt', 'extractAiJson', 'applyAiReply', 'SAFE_AREAS', 'ZONE_KINDS', 'EFFECTS', 'SFX', 'sfxEvents', 'cutPoints'];
  const K = new Function(src + '\nreturn {' + names.join(',') + '};')();
  K.APP_VERSION = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();   // src では @VERSION@ のまま（build.py が入れる）
  return K;
}

/** 文字の幅をおおまかに測る 2D コンテキストの代わり（全角 = 1文字分、半角 = 0.55文字分） */
function measureCtx() {
  const store = { font: '10px sans-serif' };
  const size = () => { const m = /(\d+(?:\.\d+)?)px/.exec(store.font); return m ? parseFloat(m[1]) : 10; };
  return new Proxy(store, {
    get(t, k) {
      if (k === 'measureText') return s => ({ width: Array.from(String(s)).reduce((a, ch) => a + (/[\u0000-ÿ｡-ﾟ]/.test(ch) ? 0.55 : 1), 0) * size() });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

function parseArgs(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o' || a === '--out') flags.out = argv[++i];
    else if (a.startsWith('--')) flags[a.slice(2)] = true;
    else pos.push(a);
  }
  return { pos, flags };
}

function readText(file) {
  const s = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8');
  return s.replace(/^﻿/, '');
}

function loadProjectFile(K, file) {
  let raw;
  try { raw = JSON.parse(readText(file)); } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`ファイルがありません: ${file}`);
    throw new Error(`JSON として読めません（${file}）: ${e.message}`);
  }
  return K.normalizeProject(raw);
}

function writeOut(text, flags, inFile) {
  const out = flags.write ? inFile : flags.out;
  if (out) { fs.writeFileSync(out, text); console.error(`保存しました: ${out}`); } else process.stdout.write(text);
}

const short = (s, n = 16) => { const a = Array.from(String(s).replace(/\s+/g, ' ')); return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };
const visibleChars = s => Array.from(String(s).replace(/[\s{}]+/g, '')).length;   // {言葉} の印は数えない

/**
 * プロジェクトの問題を集める。level: error（直さないと出ない・壊れる）/ warn（見る人が困る）/ note（目安）
 * 戻り値 { duration, items: [{ level, kind, id, t, message }] }
 */
function checkProject(K, p, loadWarnings) {
  const items = [];
  const add = (level, kind, message, id, t) => items.push({ level, kind, id: id || null, t: t != null ? Math.round(t * 1000) / 1000 : null, message });
  for (const w of loadWarnings) add('warn', 'load', `読み込みで直した値: ${w}`);
  const dur = K.projectDuration(p);
  if (dur <= 0) add('error', 'empty', '動画の長さが 0 秒です（clips・audio・telops のどれもありません）');
  const ctx = measureCtx();
  const W = p.canvas.width, H = p.canvas.height, k = Math.min(W, H) / 1080;
  const at = (tl, t) => K.drawTelop(ctx, p, tl, t);

  for (const tl of p.telops) {
    const label = tl.media ? `挿絵 ${tl.id}「${short(tl.text)}」` : `テロップ ${tl.id}「${short(tl.text)}」`;
    const len = tl.end - tl.start;
    if (dur > 0 && tl.start >= dur) { add('error', 'range', `${label}: 動画の長さ（${K.fmtTime(dur)}）より後に始まるので表示されません`, tl.id, tl.start); continue; }
    if (dur > 0 && tl.end > dur + 0.001) add('warn', 'range', `${label}: 動画の終わり（${K.fmtTime(dur)}）を過ぎています（end を ${dur.toFixed(2)} 以下に）`, tl.id, tl.start);
    if (tl.media) continue;
    const st = K.resolveTelop(p, tl);
    if (st.loop === 'flow') continue;   // 流れるコメントは読む速さ・行数の対象外
    const n = visibleChars(tl.text);
    const cps = n / Math.max(0.01, len);
    if (n > 3 && cps > 8) add('warn', 'speed', `${label}: ${n}文字を ${len.toFixed(2)}秒（1秒に${cps.toFixed(1)}文字）。読み切れません（1秒に6〜8文字まで。長くするか分ける）`, tl.id, tl.start);
    else if (len < 0.4 && n > 1) add('warn', 'speed', `${label}: 表示が ${len.toFixed(2)}秒と短すぎます`, tl.id, tl.start);
    // 行数（縦書きは列数）: 3行以上は分けたほうが読みやすい
    const b = at(tl, Math.min(tl.end - 0.01, tl.start + Math.min(1, len / 2)));
    // 画面の外に切れる（自分で決めた位置 x・y でも、文字が画面から出ると読めない）
    for (const t of [tl.start + Math.min(0.6, len / 2), Math.max(tl.start, Math.min(tl.end, dur || tl.end) - 0.05)]) {
      const c = at(tl, t);
      if (!c || c.flowing) continue;
      const v = c.vis || c, out = Math.max(-v.x0, v.x1 - W, -v.y0, v.y1 - H);
      if (out > 2) { add('warn', 'offscreen', `${label}: 文字が画面の外に ${Math.round(out)}px 切れます（位置を内側へ）`, tl.id, t); break; }
    }
    if (b) {
      const pad = st.shape === 'none' ? 0 : st.padding * k;
      const lh = st.size * k * st.lineHeight;
      const lines = Math.round(((st.vertical ? b.w : b.h) - pad * 2) / lh);
      if (lines >= 3) add('warn', 'lines', `${label}: ${lines}${st.vertical ? '列' : '行'}になります。1枚は2${st.vertical ? '列' : '行'}までにし、意味で分けてください`, tl.id, tl.start);
    }
  }
  for (const e of p.effects) {
    if (dur > 0 && e.start >= dur) add('error', 'range', `エフェクト ${e.id}（${e.type}）: 動画の長さより後に始まるので出ません`, e.id, e.start);
    else if (dur > 0 && e.end > dur + 0.001) add('warn', 'range', `エフェクト ${e.id}（${e.type}）: 動画の終わりを過ぎています`, e.id, e.start);
  }

  // 同じ時間に出るテロップどうし（挿絵どうし）が重なっていないか。字幕は挿絵より上に描くので、文字と挿絵の組は見ない
  const L = p.telops;
  for (let i = 0; i < L.length; i++) {
    for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (!!a.media !== !!b.media) continue;
      const s = Math.max(a.start, b.start), e = Math.min(a.end, b.end, dur > 0 ? dur : Infinity);
      if (e - s < 0.2) continue;
      const t = s + Math.min(1, (e - s) / 2);
      const ba = at(a, t), bb = at(b, t);
      if (!ba || !bb || ba.flowing || bb.flowing || ba.free || bb.free) continue;
      const A = ba.vis || ba, B = bb.vis || bb;
      const ix = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), iy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      const small = Math.min((A.x1 - A.x0) * (A.y1 - A.y0), (B.x1 - B.x0) * (B.y1 - B.y0));
      if (ix > 0 && iy > 0 && ix * iy > 0.05 * small) {
        add('warn', 'overlap', `${K.fmtTime(t, 1)} ${a.id}「${short(a.text, 10)}」と ${b.id}「${short(b.text, 10)}」が重なっています（どちらかの position か時間を変える）`, b.id, t);
      }
    }
  }

  // セーフゾーンは目安（必ず守るものではない）なので note
  for (const it of K.safeZoneIssues(p, ctx)) {
    const why = it.zones && it.zones.length ? it.zones.map(z => K.ZONE_KINDS[z].label.split('：')[0]).join('・') : '画面の端・アプリのボタン';
    add('note', 'safe', `${K.fmtTime(it.t, 1)} ${it.id}「${short(it.text)}」が目安の範囲から${it.side}に ${it.px}px 出ます（${why}）`, it.id, it.t);
  }
  // 効果音: 近すぎる（同時に鳴って聞き分けられない）、多すぎる（うるさい）
  const ses = K.sfxEvents(p).filter(e => e.t < dur);
  for (let i = 1; i < ses.length; i++) if (ses[i].t - ses[i - 1].t < 0.35) add('note', 'sfx', `${K.fmtTime(ses[i].t, 1)} 効果音「${ses[i].name}」が前の効果音と ${(ses[i].t - ses[i - 1].t).toFixed(2)} 秒しか離れていません（0.35秒以上あける）`, ses[i].id, ses[i].t);
  for (let i = 0; i + 4 < ses.length; i++) if (ses[i + 4].t - ses[i].t < 3) { add('note', 'sfx', `${K.fmtTime(ses[i].t, 1)}〜 3秒の中に効果音が5つ以上あり、うるさく聞こえます`, null, ses[i].t); break; }
  // 迫力: 10秒を超えるのに、カメラの演出も効果音もない
  const cams = p.effects.filter(e => K.EFFECTS[e.type] && K.EFFECTS[e.type].cat === 'カメラ');
  if (dur > 10 && !cams.length && !ses.length) add('note', 'flat', '画面の動き（カメラの演出）も効果音もないので、平たんに見えます。盛り上がる所に snap-zoom / punch / impact と se を足してください');
  const ln = K.lengthNote(p);
  if (ln) add('note', 'length', ln);
  items.sort((a, b) => (a.t == null ? -1 : a.t) - (b.t == null ? -1 : b.t));
  return { duration: dur, items };
}

function cmdCheck(K, args) {
  const file = args.pos[0];
  if (!file) throw new Error('使い方: node tools/kiribari.js check 動画.kiribari.json [--json]');
  const { project: p, warnings } = loadProjectFile(K, file);
  const r = checkProject(K, p, warnings);
  const count = lv => r.items.filter(x => x.level === lv).length;
  const ok = !count('error') && !count('warn');
  if (args.flags.json) {
    process.stdout.write(JSON.stringify({ ok, duration: r.duration, errors: count('error'), warnings: count('warn'), notes: count('note'), items: r.items }, null, 1) + '\n');
  } else {
    const mark = { error: '✗ エラー', warn: '! 注意', note: '・目安' };
    for (const it of r.items) console.log(`${mark[it.level]}  ${it.message}`);
    console.log(`${r.items.length ? '\n' : ''}${ok ? 'OK' : 'NG'}: 長さ ${K.fmtTime(r.duration)}・テロップ ${p.telops.length}・エフェクト ${p.effects.length} ／ エラー ${count('error')}・注意 ${count('warn')}・目安 ${count('note')}`);
  }
  return ok ? 0 : 1;
}

function cmdSummary(K, args) {
  const file = args.pos[0];
  if (!file) throw new Error('使い方: node tools/kiribari.js summary 動画.kiribari.json [--json]');
  const { project: p } = loadProjectFile(K, file);
  const dur = K.projectDuration(p), bt = K.beatTimes(p);
  const clips = K.layoutClips(p).map(l => ({ id: l.clip.id, start: l.start, end: l.end, media: (p.media.find(m => m.id === l.clip.media) || {}).name || l.clip.media }));
  const data = {
    title: p.title, version: K.APP_VERSION, canvas: p.canvas, duration: dur,
    media: p.media.map(m => ({ id: m.id, name: m.name, kind: m.kind, duration: m.duration, width: m.width, height: m.height, beats: m.beats })),
    clips, audio: p.audio.map(a => ({ id: a.id, media: a.media, start: a.start, end: a.start + a.out - a.in })),
    beats: bt.beats.filter(x => x <= dur), offbeats: bt.offbeats.filter(x => x <= dur),
    telops: [...p.telops].sort((a, b) => a.start - b.start).map(t => ({ id: t.id, start: t.start, end: t.end, style: t.style, position: t.position, media: t.media, text: t.text })),
    effects: p.effects.map(e => ({ id: e.id, type: e.type, start: e.start, end: e.end })),
  };
  if (args.flags.json) { process.stdout.write(JSON.stringify(data, null, 1) + '\n'); return 0; }
  const T = x => K.fmtTime(x);
  const out = [];
  out.push(`${p.title}（KIRIBARI ${K.APP_VERSION}）`);
  out.push(`画面 ${p.canvas.width}×${p.canvas.height}・${p.canvas.fps}fps・長さ ${T(dur)}・範囲の目安 ${p.canvas.safeArea}`);
  out.push('', `素材 ${p.media.length}`);
  for (const m of data.media) out.push(`  ${m.id}  ${m.kind}  ${m.name}${m.duration ? `  ${T(m.duration)}` : ''}${m.width ? `  ${m.width}×${m.height}` : ''}${m.beats ? `  BPM ${m.beats.bpm}` : ''}`);
  out.push('', `映像クリップ ${clips.length}`);
  for (const c of clips) out.push(`  ${T(c.start)}〜${T(c.end)}  ${c.id}  ${c.media}`);
  if (data.audio.length) { out.push('', `音声 ${data.audio.length}`); for (const a of data.audio) out.push(`  ${T(a.start)}〜${T(a.end)}  ${a.id}  ${a.media}`); }
  if (data.beats.length) out.push('', `拍（表拍）: ${data.beats.slice(0, 40).join(', ')}${data.beats.length > 40 ? ' …' : ''}`, `裏拍: ${data.offbeats.slice(0, 40).join(', ')}${data.offbeats.length > 40 ? ' …' : ''}`);
  out.push('', `テロップ ${p.telops.length}`);
  for (const t of data.telops) out.push(`  ${T(t.start)}〜${T(t.end)}  ${t.id}  [${t.style}${t.position ? '・' + t.position : ''}]  ${t.media ? '🖼 ' : ''}${short(t.text, 30)}`);
  out.push('', `エフェクト ${p.effects.length}`);
  for (const e of data.effects) out.push(`  ${T(e.start)}〜${T(e.end)}  ${e.id}  ${e.type}`);
  console.log(out.join('\n'));
  return 0;
}

function cmdFix(K, args) {
  const file = args.pos[0];
  if (!file) throw new Error('使い方: node tools/kiribari.js fix 動画.kiribari.json [-o 出力 | --write]');
  const { project: p, warnings } = loadProjectFile(K, file);
  for (const w of warnings) console.error('直した: ' + w);
  writeOut(JSON.stringify(p, null, 1) + '\n', args.flags, file);
  return 0;
}

function cmdApply(K, args) {
  const [file, reply] = args.pos;
  if (!file || !reply) throw new Error('使い方: node tools/kiribari.js apply 動画.kiribari.json 返事.txt [--add] [-o 出力 | --write]');
  const { project: p } = loadProjectFile(K, file);
  const data = K.extractAiJson(readText(reply));
  const r = K.applyAiReply(p, data, args.flags.add ? 'add' : 'replace');
  for (const w of r.warnings) console.error('直した: ' + w);
  console.error(`テロップ ${r.telops}・エフェクト ${r.effects} を取り込みました`);
  writeOut(JSON.stringify(r.project, null, 1) + '\n', args.flags, file);
  return 0;
}

function cmdStyles(K, args) {
  const p = args.pos[0] ? loadProjectFile(K, args.pos[0]).project : K.newProject();
  const list = K.allStyleNames(p).map(n => { const st = K.getStyle(p, n); return { name: n, label: st.label || n, category: st.cat || '独自' }; });
  if (args.flags.json) { process.stdout.write(JSON.stringify(list, null, 1) + '\n'); return 0; }
  let cat = '';
  for (const s of list) { if (s.category !== cat) { cat = s.category; console.log(`\n[${cat}]`); } console.log(`  ${s.name.padEnd(20)} ${s.label}`); }
  console.log('\n[エフェクト（effects の type）]');
  for (const [k, v] of Object.entries(K.EFFECTS)) console.log(`  ${k.padEnd(20)} ${v.label}${v.focus ? '（x, y で寄る先）' : ''}`);
  console.log('\n[効果音（telops・effects の se）]');
  for (const [k, v] of Object.entries(K.SFX)) console.log(`  ${k.padEnd(20)} ${v.label}`);
  return 0;
}

function cmdPrompt(K, args) {
  let p = K.newProject(), rest = args.pos;
  if (rest[0] && /\.json$/i.test(rest[0])) { p = loadProjectFile(K, rest[0]).project; rest = rest.slice(1); }
  process.stdout.write(K.buildAiPrompt(p, rest.join(' '), { mode: args.flags.add ? 'add' : 'replace', includeCurrent: !!args.flags.add }) + '\n');
  return 0;
}

const HELP = `KIRIBARI のコマンド（通信しません）
  check   動画.kiribari.json [--json]              問題の一覧（エラー・注意があれば終了コード 1）
  summary 動画.kiribari.json [--json]              長さ・素材・テロップとエフェクトの時間割・拍
  fix     動画.kiribari.json [-o 出力 | --write]   正しい形に直す（既定は画面に出すだけ）
  apply   動画.kiribari.json 返事.txt [--add] [-o 出力 | --write]   AI の返事を取り込む（返事に - で標準入力）
  styles  [動画.kiribari.json] [--json]            使えるスタイル名・エフェクト・効果音
  prompt  [動画.kiribari.json] [依頼文…] [--add]   AI に渡す文章`;

function main(argv) {
  const [cmd, ...rest] = argv;
  const cmds = { check: cmdCheck, summary: cmdSummary, fix: cmdFix, apply: cmdApply, styles: cmdStyles, prompt: cmdPrompt };
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') { console.log(HELP); return cmd ? 0 : 2; }
  if (!cmds[cmd]) { console.error(`知らないコマンドです: ${cmd}\n\n${HELP}`); return 2; }
  try { return cmds[cmd](loadCore(), parseArgs(rest)); } catch (e) { console.error('エラー: ' + e.message); return 2; }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main, loadCore, checkProject, measureCtx };

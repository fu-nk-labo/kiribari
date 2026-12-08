// 画面を使わない部分（データの形・AI の返事の読み込み・字幕・拍の検出・MP4 の組み立て）のテスト
// 使い方: node tools/test_core.js
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const files = fs.readdirSync(path.join(root, 'src')).filter(f => /^(0\d|1[12456])_.*\.js$/.test(f)).sort();
const src = files.map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');
const names = ['parseTime', 'fmtTime', 'newProject', 'normalizeProject', 'projectDuration', 'clipAtTime', 'layoutClips', 'STYLE_PRESETS', 'getStyle',
  'normalizeTelop', 'resolveTelop', 'EFFECTS', 'normalizeEffect', 'beatTimes', 'detectBeats', 'quantizeTelops', 'parseSubtitles', 'toSrt',
  'buildAiPrompt', 'extractAiJson', 'applyAiReply', 'Mp4Muxer', 'cameraAt', 'nextId', 'ANIMATIONS', 'LOOPS', 'SHAPES', 'DECOS',
  'safeRect', 'isPortrait916', 'findSoundRanges', 'applyJetCut', 'safeZoneIssues', 'lengthNote', 'cameraBounds', 'SAFE_AREAS', 'ZONE_KINDS', 'zonesHit', 'wrapVertical', 'telopFilterAt', 'contentFilterAt', 'drawTelop', 'drawFrame', 'keepRect', 'parseMarks', 'lineStarts', 'splitTranscript', 'timeCaptions', 'speechOnTimeline', 'snapTelopsToSpeech', 'KEEP_AREAS', 'SFX', 'SFX_NAMES', 'synthSfx', 'sfxEvents', 'REACTIONS', 'addReaction', 'addCutTransitions', 'autoSfx', 'hypeUp', 'cutPoints'];
const K = new Function(src + '\nreturn {' + names.join(',') + '};')();

let n = 0;
const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };

test('時間の読み書き', () => {
  assert.strictEqual(K.parseTime('1:23.5'), 83.5);
  assert.strictEqual(K.parseTime('00:01:02,250'), 62.25);
  assert.strictEqual(K.parseTime('12.5s'), 12.5);
  assert.ok(isNaN(K.parseTime('abc')));
  assert.strictEqual(K.fmtTime(83.456), '1:23.46');
  assert.strictEqual(K.fmtTime(3725), '1:02:05.00');
});

test('スタイルは50種以上あり、すべて正しい値', () => {
  const keys = Object.keys(K.STYLE_PRESETS);
  assert.ok(keys.length >= 50, 'スタイルの数: ' + keys.length);
  for (const k of keys) {
    const st = K.getStyle(K.newProject(), k);
    assert.ok(st.label, k + ' に label がない');
    assert.ok(st.shape in K.SHAPES, k + ' shape');
    assert.ok(st.deco in K.DECOS, k + ' deco');
    assert.ok(st.animIn in K.ANIMATIONS && st.animOut in K.ANIMATIONS, k + ' anim');
    assert.ok(st.loop in K.LOOPS, k + ' loop');
  }
});

const sampleProject = () => ({
  format: 'kiribari-project', title: 'テスト', canvas: { width: 1921, height: 1080, fps: 30 },
  media: [{ id: 'm1', name: 'a.mp4', size: 10, kind: 'video', duration: 10 }, { id: 'm2', name: 'bgm.mp3', size: 5, kind: 'audio', duration: 60, beats: { bpm: 120, offset: 0.1 } }],
  clips: [{ id: 'c1', media: 'm1', in: 2, out: 6 }, { id: 'c2', media: 'm1', in: 0, out: 3 }, { id: 'cx', media: 'nope', in: 0, out: 1 }],
  audio: [{ id: 'a1', media: 'm2', start: 0, in: 0, out: 60, volume: 0.5 }],
  telops: [{ start: 1, end: 2, text: 'こんにちは', style: 'yellow' }, { start: 3, end: 1, text: 'x', style: 'ない' }, { start: 'abc', text: 'y' }],
  effects: [{ type: 'shake', start: 0, end: 2 }, { type: 'mosaic', start: 1, end: 2, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, { type: 'nope', start: 0, end: 1 }],
});

test('プロジェクトの読み込みと修正', () => {
  const { project: p, warnings } = K.normalizeProject(sampleProject());
  assert.strictEqual(p.canvas.width, 1922, '幅は偶数に');
  assert.strictEqual(p.clips.length, 2);
  assert.strictEqual(K.projectDuration(p), 7);
  assert.strictEqual(K.clipAtTime(p, 4.5).clip.id, 'c2');
  assert.strictEqual(p.telops.length, 2);
  assert.strictEqual(p.telops[1].style, 'default');
  assert.strictEqual(p.telops[1].end, 5, 'end < start は2秒に');
  assert.strictEqual(p.effects.length, 2);
  assert.ok(p.effects[1].w === 0.2);
  assert.ok(warnings.length >= 4);
  assert.ok(new Set([...p.telops, ...p.effects, ...p.clips].map(x => x.id)).size === 6, 'id は重ならない');
});

test('拍の時刻と、テロップの拍合わせ', () => {
  const { project: p } = K.normalizeProject(sampleProject());
  const bt = K.beatTimes(p);
  assert.strictEqual(bt.beats[0], 0.1);
  assert.strictEqual(bt.offbeats[0], 0.35);
  p.telops = [{ id: 't1', start: 1.0, end: 2.0, text: 'a', style: 'default' }];
  K.quantizeTelops(p, 'offbeat');
  assert.strictEqual(p.telops[0].start, 0.85);
  assert.strictEqual(p.telops[0].end, 1.85);
});

test('拍の検出（120 BPM のクリック音）', () => {
  const sr = 22050, secs = 12, bpm = 120, off = 0.3;
  const data = new Float32Array(sr * secs);
  for (let b = off; b < secs; b += 60 / bpm) {
    const i0 = Math.round(b * sr);
    for (let i = 0; i < 800 && i0 + i < data.length; i++) data[i0 + i] += Math.sin(i * 2 * Math.PI * 60 / sr) * Math.exp(-i / 200) + (Math.random() - 0.5) * 0.3 * Math.exp(-i / 60);
  }
  const buf = { sampleRate: sr, length: data.length, numberOfChannels: 1, getChannelData: () => data };
  const r = K.detectBeats(buf);
  assert.ok(Math.abs(r.bpm - 120) < 1.5, 'BPM ' + r.bpm);
  const per = 60 / r.bpm;
  const ph = ((r.offset - off) % per + per) % per;
  assert.ok(Math.min(ph, per - ph) < 0.04, '拍の位置 ' + r.offset);
});

test('AI の返事を読む', () => {
  const { project: p } = K.normalizeProject(sampleProject());
  const reply = 'はい、こちらです！\n```json\n{"telops":[{"start":0.5,"end":2,"text":"やあ\\nどうも","style":"kaan","animIn":"impact"},{"start":6.5,"end":9,"text":"はみ出し"},{"start":8,"end":9,"text":"外"}],\n"effects":[{"type":"pulse","start":0,"end":7,"sync":"offbeat"}],\n"styles":{"mine":{"base":"yellow","color":"#ff0000","shape":"bubble"}},}\n```';
  const data = K.extractAiJson(reply);
  const r = K.applyAiReply(p, data, 'replace');
  assert.strictEqual(r.telops, 2);
  assert.strictEqual(r.effects, 1);
  assert.strictEqual(r.project.telops[0].text, 'やあ\nどうも');
  assert.strictEqual(r.project.telops[1].end, 7, '動画の長さで切る');
  assert.strictEqual(r.project.effects[0].sync, 'offbeat');
  assert.strictEqual(K.getStyle(r.project, 'mine').color, '#ff0000');
  assert.strictEqual(K.getStyle(r.project, 'mine').size, 72, 'base の値を受け継ぐ');
  assert.strictEqual(p.telops.length, 2, '元のプロジェクトは変わらない');
  const add = K.applyAiReply(r.project, { telops: [{ start: 1, end: 2, text: '追加' }] }, 'add');
  assert.strictEqual(add.project.telops.length, 3);
  assert.throws(() => K.extractAiJson('JSON はありません'));
  assert.strictEqual(K.extractAiJson('1\n00:00:01,000 --> 00:00:02,500\nこんにちは\n').telops[0].end, 2.5);
});

test('AI 向けの文章にスタイル・拍・エフェクトが入る', () => {
  const { project: p } = K.normalizeProject(sampleProject());
  const txt = K.buildAiPrompt(p, '要点を強調して', { mode: 'replace', includeCurrent: true });
  for (const s of ['"kaan"', '"bubble"', '裏拍の時刻', '"sparkle"', '要点を強調して', '7.00 秒']) assert.ok(txt.includes(s), s + ' がない');
});

test('字幕ファイル', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nひとつめ\n\n2\n00:00:03,500 --> 00:00:05,000\n<i>ふたつ</i>め\n2行目\n';
  const s = K.parseSubtitles(srt);
  assert.strictEqual(s.length, 2);
  assert.strictEqual(s[1].text, 'ふたつめ\n2行目');
  assert.ok(K.toSrt([{ start: 1, end: 2, text: 'a' }]).includes('00:00:01,000 --> 00:00:02,000'));
  const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\nvtt です\n';
  assert.strictEqual(K.parseSubtitles(vtt)[0].text, 'vtt です');
});

test('カメラの動き（手ブレ・衝撃）は決まった値', () => {
  const { project: p } = K.normalizeProject(sampleProject());
  const a = K.cameraAt(p, 0.5), b = K.cameraAt(p, 0.5);
  assert.deepStrictEqual(a, b);
  assert.ok(a.dx !== 0 || a.dy !== 0);
});

test('縦 9:16 が既定で、セーフゾーンは縦のときだけ', () => {
  const p = K.newProject();
  assert.deepStrictEqual([p.canvas.width, p.canvas.height, p.canvas.safeArea], [1080, 1920, 'natural'], '既定は真ん中そろえ');
  assert.ok(K.safeRect(p));
  const { project: q } = K.normalizeProject(sampleProject());
  assert.strictEqual(q.canvas.safeArea, 'none', '横の古いプロジェクトはセーフゾーンなし');
  assert.strictEqual(K.safeRect(q), null);
  const { project: r } = K.normalizeProject({ canvas: { width: 1080, height: 1920 }, clips: [] });
  assert.strictEqual(r.canvas.safeArea, 'natural');
  assert.strictEqual(K.normalizeProject({ canvas: { width: 1080, height: 1920, safeArea: 'tiktok' } }).project.canvas.safeArea, 'tiktok', '選んだものは残す');
  r.canvas.width = 1080; r.canvas.height = 1080;
  assert.strictEqual(K.safeRect(r), null, '正方形には使わない');
  assert.ok('karaoke' in K.LOOPS && K.STYLE_PRESETS.karaoke && K.STYLE_PRESETS.short && K.STYLE_PRESETS.hook);
});

test('ジェットカット（無音を詰める）', () => {
  // 0〜1秒 音あり、1〜2秒 無音、2〜3秒 音あり（1000Hz の作り物）
  const sr = 1000, data = new Float32Array(3000);
  for (let i = 0; i < 3000; i++) if (i < 1000 || i >= 2000) data[i] = (i % 2 ? 0.3 : -0.3);
  const buf = { sampleRate: sr, length: 3000, numberOfChannels: 1, getChannelData: () => data };
  const ranges = K.findSoundRanges(buf, 0, 3, { threshold: -38, minSilence: 0.35, pad: 0.08, minKeep: 0.15 });
  assert.deepStrictEqual(ranges, [[0, 1.08], [1.92, 3]]);
  assert.deepStrictEqual(K.findSoundRanges(buf, 0, 3, { minSilence: 1.5 }), [[0, 3]], '短い無音は切らない');
  const { project: p } = K.normalizeProject({
    canvas: { width: 1080, height: 1920 }, media: [{ id: 'm1', name: 'v.mp4', size: 1, kind: 'video', duration: 3 }],
    clips: [{ id: 'c1', media: 'm1', in: 0, out: 3 }], telops: [{ start: 2.5, end: 2.9, text: 'あと' }, { start: 0.2, end: 0.8, text: 'まえ' }],
  });
  const r = K.applyJetCut(p, 'c1', ranges);
  assert.strictEqual(r.pieces, 2);
  assert.strictEqual(r.removed, 0.84);
  assert.strictEqual(K.projectDuration(p), 2.16);
  assert.deepStrictEqual(p.clips.map(c => [c.in, c.out]), [[0, 1.08], [1.92, 3]]);
  assert.strictEqual(new Set(p.clips.map(c => c.id)).size, 2, 'id がかぶらない');
  assert.deepStrictEqual([p.telops[0].start, p.telops[0].end], [1.66, 2.06], '後ろのテロップも前へ');
  assert.deepStrictEqual([p.telops[1].start, p.telops[1].end], [0.2, 0.8]);
});

/** 計測だけする 2D コンテキストの代わり（文字幅 = 文字数 × 文字の大きさ） */
function fakeCtx() {
  const store = { font: '10px sans-serif' };
  return new Proxy(store, {
    get(t, k) {
      if (k === 'measureText') return s => ({ width: Array.from(String(s)).length * parseFloat(/(\d+(?:\.\d+)?)px/.exec(t.font)[1]) });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

test('テロップは動き・手ブレ込みでセーフゾーンに収まる', () => {
  const { project: p } = K.normalizeProject({
    canvas: { width: 1080, height: 1920, fps: 30 },
    telops: [
      { start: 0, end: 2, text: 'ふつうの字幕です', style: 'short' },
      { start: 0, end: 2, text: '右下に置いた長い字幕', style: 'short', position: 'bottom-right' },
      { start: 0, end: 2, text: 'とても長い一行の字幕をそのまま入れてみるとどうなるか', style: 'karaoke' },
      { start: 2, end: 4, text: '自由な位置', style: 'yellow', x: 0.97, y: 0.97, animIn: 'slide-left' },
      { start: 2, end: 4, text: 'ドン！', style: 'word-pop', loop: 'tremble', rotate: 20 },
      { start: 2, end: 4, text: '吹き出し', style: 'comment-reply', position: 'top-right' },
      { start: 4, end: 6, text: 'チケット譲って。', style: 'tate-bubble' },
      { start: 4, end: 6, text: 'ダメです。とても長い縦書きの文はちゃんと次の列に折り返されるかどうか', style: 'tate-bubble-black' },
      { start: 6, end: 8, text: 'ブロック', style: 'stamp-red' },
      { start: 0, end: 8, text: '『譲れ』と言ってくる古参', style: 'header-title' },
      { start: 6, end: 8, text: 'ドーン！！大きな叫び', style: 'oval', shape: 'shout', size: 120 },
      { start: 6, end: 8, text: 'もくもく考え中の長いテキスト', style: 'oval', shape: 'cloud', size: 100, tail: 'right' },
    ],
    effects: [{ type: 'shake', start: 2, end: 4, strength: 3 }, { type: 'impact', start: 2.5, end: 3, strength: 3 }, { type: 'zoom-in', start: 0, end: 2, strength: 3 }, { type: 'punch', start: 6, end: 6.5, strength: 3 }],
  });
  for (const area of ['natural', 'tiktok', 'youtube', 'both']) {
    p.canvas.safeArea = area;
    assert.deepStrictEqual(K.safeZoneIssues(p, fakeCtx()), [], area);
  }
  // セーフゾーンは目安: 自分で動かした位置（x・y）は押し戻さない
  const own = K.drawTelop(fakeCtx(), p, { id: 'o', start: 0, end: 2, text: '端に置いた', style: 'short', x: 0.9, y: 0.95 }, 1);
  assert.ok(Math.abs(own.cx - 972) < 1 && Math.abs(own.cy - 1824) < 1 && own.free, JSON.stringify(own));
  // 既定（ふつう）は左右対称: 真ん中のテロップは画面の真ん中に来る（左に寄らない）
  p.canvas.safeArea = 'natural';
  for (const style of ['short', 'hook', 'stamp-red', 'header-title']) {
    const b = K.drawTelop(fakeCtx(), p, { id: 'c', start: 0, end: 2, text: '真ん中にくる', style, position: 'center' }, 1);
    assert.ok(Math.abs(b.cx - 540) < 1 && Math.abs(b.cy - 960) < 1, style + ': ' + JSON.stringify(b));
  }
  // 「両方」は TikTok と YouTube ショートのどちらの範囲にも入っている
  const A = K.SAFE_AREAS, inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
  assert.ok(inside(A.both.rect, A.tiktok.rect) && inside(A.both.rect, A.youtube.rect));
  assert.deepStrictEqual(A.youtube.rect.map((v, i) => Math.round(v * (i % 2 ? 1920 : 1080))), [80, 405, 848, 1382]);
  // YouTube ショートの色分け: 理由ごとの範囲は重ならず、残り（白い所）がちょうど枠の中
  const area = r => (r[2] - r[0]) * 1080 * (r[3] - r[1]) * 1920;
  const zs = A.youtube.zones;
  assert.ok(zs.every(z => z.kind in K.ZONE_KINDS));
  const sh = A.youtube.shape;
  assert.ok(Math.abs(zs.reduce((a, z) => a + area(z.r), 0) + area([sh[0][0], sh[0][1], sh[2][0], sh[2][1]]) - 1080 * 1920) < 1);
  p.canvas.safeArea = 'youtube';
  assert.deepStrictEqual(K.zonesHit(p, { x0: 300, y0: 1450, x1: 950, y1: 1500 }), ['ui', 'caption']);
  assert.deepStrictEqual(K.zonesHit(p, { x0: 100, y0: 500, x1: 800, y1: 900 }), []);
  // はみ出しの判定そのもの（カメラの動きを足した外接範囲）
  const c = K.cameraBounds(p, { dx: 10, dy: 0, rot: 0, scale: 2 }, { x0: 540, y0: 960, x1: 640, y1: 1060 });
  assert.deepStrictEqual([c.x0, c.y0, c.x1, c.y1], [550, 960, 750, 1160]);
  p.canvas.safeArea = 'none';
  assert.deepStrictEqual(K.safeZoneIssues(p, fakeCtx()), []);
  assert.strictEqual(K.lengthNote(p), '');
});

test('縦書きと、灰色に沈める演出', () => {
  assert.deepStrictEqual(K.wrapVertical('チケット譲って。', 4), ['チケット', '譲って。']);
  assert.deepStrictEqual(K.wrapVertical('あいう。\nえ', 3), ['あいう。', 'え'], '句読点は列の頭に来ない');
  const { project: p } = K.normalizeProject({
    canvas: { width: 1080, height: 1920 },
    telops: [{ id: 'a', start: 0, end: 3, text: 'チケット譲って。', style: 'tate-bubble' }, { id: 'b', start: 1, end: 3, text: 'ブロック', style: 'stamp-red' }],
    effects: [{ type: 'grayout', start: 1, end: 3 }],
  });
  const b = K.drawTelop(fakeCtx(), p, p.telops[0], 0.5);
  assert.ok(b.y1 - b.y0 > b.x1 - b.x0, '縦書きは縦長: ' + JSON.stringify(b));
  assert.ok(/grayscale/.test(K.telopFilterAt(p, 2, p.telops[0])), '前から出ているテロップは灰色');
  assert.strictEqual(K.telopFilterAt(p, 2, p.telops[1]), '', '演出と同時に出すスタンプはそのまま');
  assert.ok(/brightness/.test(K.contentFilterAt(p, 2)));
  assert.strictEqual(K.telopFilterAt(p, 0.5, p.telops[0]), '');
  p.telops[0].style = 'header-title';
  assert.strictEqual(K.telopFilterAt(p, 2, p.telops[0]), '', '固定タイトルは沈めない');
});

test('挿絵・画像はデッドゾーンに置かない（飾りは別）', () => {
  const { project: p, warnings } = K.normalizeProject({
    canvas: { width: 1080, height: 1920, fps: 30, safeArea: 'youtube' },
    media: [{ id: 'm1', name: 'zu.png', size: 1, kind: 'image', width: 1600, height: 900 }, { id: 'm2', name: 'v.mp4', size: 1, kind: 'video', duration: 9, width: 1280, height: 720 }],
    clips: [{ id: 'c1', media: 'm2', in: 0, out: 4, fit: 'blur' }, { id: 'c2', media: 'm1', in: 0, out: 3, fit: 'cover' }, { id: 'c3', media: 'm1', in: 0, out: 2, fit: 'safe' }],
    telops: [
      { start: 0, end: 3, media: 'm1', imgW: 1, style: 'img-sticker', position: 'top-right' },
      { start: 0, end: 3, media: 'm1', imgW: 0.6, style: 'img', x: 0.95, y: 0.1, text: '大事な図' },
      { start: 0, end: 3, media: 'm1', imgW: 0.4, style: 'img', x: 0.95, y: 0.05, important: false, text: '飾り' },
      { start: 0, end: 3, media: 'nope', text: 'x' },
      { start: 3, end: 6, text: '※個人の感想です', style: 'note' },
    ],
    effects: [{ type: 'shake', start: 0, end: 3, strength: 2 }],
  });
  assert.strictEqual(p.telops[0].text, '挿絵', '文字が空の挿絵には名前を付ける');
  assert.strictEqual(p.telops[3].media, undefined);
  assert.ok(warnings.some(x => x.includes('nope')));
  assert.deepStrictEqual(K.safeZoneIssues(p, fakeCtx()), [], '大事な挿絵・注釈ははみ出さない');
  const deco = K.drawTelop(fakeCtx(), p, p.telops[2], 1);
  assert.ok(deco.free && deco.y0 < 373, '飾りは端に置ける: ' + JSON.stringify(deco));
  const big = K.drawTelop(fakeCtx(), p, p.telops[0], 1.5);
  assert.ok(big.x0 >= 80 - 0.5 && big.x1 <= 848 + 0.5 && big.y0 >= 405 - 0.5, '画面幅いっぱいの挿絵も縮めて収める: ' + JSON.stringify(big));
  // 字幕・注釈は並び順に関係なく挿絵の上に描く（挿絵の下に隠れない）
  const { project: q } = K.normalizeProject({
    canvas: { width: 1080, height: 1920 }, media: [{ id: 'm1', name: 'zu.png', size: 1, kind: 'image', width: 800, height: 450 }],
    telops: [{ id: 'n', start: 0, end: 3, text: '※注釈', style: 'note', position: 'center' }, { id: 'i', start: 0, end: 3, media: 'm1', imgW: 0.8, style: 'img' }],
  });
  const order = K.drawFrame(fakeCtx(), q, 1, () => null, 1, null, { collectBoxes: true }).map(b => b.id);
  assert.deepStrictEqual(order, ['i', 'n']);
});

test('人物の挿絵は顔だけ内側（体は見切れてよい）', () => {
  for (const area of ['youtube', 'tiktok']) {
    const { project: p, warnings } = K.normalizeProject({
      canvas: { width: 1080, height: 1920, fps: 30, safeArea: area },
      media: [{ id: 'm1', name: 'chara.png', size: 1, kind: 'image', width: 600, height: 1200 }],
      telops: [
        { id: 'a', start: 0, end: 3, media: 'm1', imgW: 0.9, style: 'img', keep: 'face', position: 'bottom-right', animIn: 'pop', loop: 'shake' },
        { id: 'b', start: 0, end: 3, media: 'm1', imgW: 0.7, style: 'img-sticker', keep: [0.1, 0, 0.9, 0.3], position: 'bottom-left' },
        { id: 'c', start: 0, end: 3, media: 'm1', imgW: 0.5, style: 'img', keep: 'nope' },
        { id: 'd', start: 0, end: 3, media: 'm1', imgW: 0.5, style: 'img', keep: 'face', important: false },
      ],
      effects: [{ type: 'shake', start: 0, end: 3, strength: 2 }],
    });
    assert.strictEqual(p.telops[0].keep, 'face');
    assert.deepStrictEqual(p.telops[1].keep, [0.1, 0, 0.9, 0.3]);
    assert.strictEqual(p.telops[2].keep, undefined);
    assert.ok(warnings.some(x => x.includes('nope')));
    assert.strictEqual(p.telops[3].keep, undefined, '飾りには大事な部分はない');
    assert.deepStrictEqual(K.keepRect(p.telops[0]), K.KEEP_AREAS.face.r);
    assert.deepStrictEqual(K.safeZoneIssues(p, fakeCtx()), [], area + ': 顔はどのコマでもセーフゾーンの中');
    const b = K.drawTelop(fakeCtx(), p, p.telops[0], 1.5);
    const sr = K.safeRect(p), W = 1080, H = 1920;
    assert.ok(b.keep && b.x0 >= sr[0] * W - 0.5 && b.x1 <= sr[2] * W + 0.5 && b.y0 >= sr[1] * H - 0.5 && b.y1 <= sr[3] * H + 0.5, '顔の範囲: ' + JSON.stringify(b));
    assert.ok(b.vis.y1 > sr[3] * H + 100 || b.vis.x1 > sr[2] * W + 100, '体は外へ出てよい: ' + JSON.stringify(b.vis));
    assert.ok(b.vis.x1 - b.vis.x0 > 0.85 * W, '小さくしない: ' + JSON.stringify(b.vis));
  }
});

test('確認コマンド（tools/kiribari.js check）', () => {
  const C = require('./kiribari.js'), CK = C.loadCore();
  const { project: p, warnings } = CK.normalizeProject({
    canvas: { width: 1080, height: 1920 }, media: [{ id: 'm1', name: 'v.mp4', size: 1, kind: 'video', duration: 10, width: 1080, height: 1920 }],
    clips: [{ id: 'c1', media: 'm1', in: 0, out: 10 }],
    telops: [{ start: 0, end: 1, text: 'これはとても長い文章なので一秒ではとても読み切れないと思います', style: 'short' },
      { start: 3, end: 6, text: 'A', style: 'short', position: 'center' }, { start: 3, end: 6, text: 'B', style: 'short', position: 'center' },
      { start: 6, end: 8, text: '端に置いた', style: 'short', x: 0.95, y: 0.5 }, { start: 11, end: 12, text: '出ない' }],
  });
  const kinds = C.checkProject(CK, p, warnings).items.map(x => x.level + ':' + x.kind);
  for (const k of ['warn:speed', 'warn:lines', 'warn:overlap', 'warn:offscreen', 'error:range']) assert.ok(kinds.includes(k), k + ' ' + kinds);
  const { project: q } = CK.normalizeProject({ canvas: { width: 1080, height: 1920 }, telops: [{ start: 0, end: 2, text: '今日は', style: 'hook' }, { start: 2, end: 4, text: 'まずは玉ねぎ', style: 'short' }] });
  assert.deepStrictEqual(C.checkProject(CK, q, []).items.filter(x => x.level !== 'note'), []);
});

test('強調 {言葉} と、声に合わせた字幕', () => {
  const m = K.parseMarks('まずは{玉ねぎ}を\nいためる');
  assert.strictEqual(m.plain, 'まずは玉ねぎを\nいためる');
  assert.deepStrictEqual(m.hi.slice(0, 7), [false, false, false, true, true, true, false]);
  assert.deepStrictEqual(K.lineStarts(m.plain, ['まずは玉ねぎを', 'いためる']), [0, 8]);
  assert.ok(!K.toSrt([{ start: 0, end: 1, text: 'a{b}c' }]).includes('{'), 'SRT には印を入れない');
  const p = K.newProject();
  p.telops = [{ id: 't', start: 0, end: 2, text: '{9割}が知らない{裏ワザ}', style: 'short' }];
  assert.ok(K.drawTelop(fakeCtx(), p, p.telops[0], 1), '強調付きでも描ける');
  // 文字起こしを分ける: 句読点で切り、文末の「。」は取る
  assert.deepStrictEqual(K.splitTranscript('今日はカレーを作ります。まずは玉ねぎをあめ色になるまでじっくり炒めていきます。', 18),
    ['今日はカレーを作ります', 'まずは玉ねぎをあめ色になるまで', 'じっくり炒めていきます']);
  // 話している区間に、文字数に合わせて割り当てる（重ならない・区間の切れ目にそろう）
  const ranges = [[0.5, 2.5], [3.0, 6.0]];
  const caps = K.timeCaptions(['あいうえお', 'かきくけこさしすせそ'], ranges);
  assert.strictEqual(caps.length, 2);
  assert.strictEqual(caps[0].start, 0.5);
  assert.ok(caps[0].end <= caps[1].start + 1e-9 && caps[1].end <= 6.0 + 1e-9, JSON.stringify(caps));
  // 声の間（ま）があれば、字幕の切れ目はそこへ寄る。2枚目は無音の途中からではなく、次の声から始まる
  const talk = [[0, 1.54], [2.98, 4.23], [4.97, 6]];
  const c3 = K.timeCaptions(['今日はカレーを作ります', '隠し味にコーヒーを入れます', 'コクが出ておいしい'], talk);
  assert.deepStrictEqual(c3.map(c => [c.start, c.end]), [[0, 1.54], [2.98, 4.97], [4.97, 6]], JSON.stringify(c3));
  // クリップの中の秒 → タイムラインの秒（カット済みの2つ目のクリップは前のクリップの後ろ）
  const q = { clips: [{ id: 'a', media: 'm', in: 10, out: 14 }, { id: 'b', media: 'm', in: 0, out: 3 }] };
  assert.deepStrictEqual(K.speechOnTimeline(q, { a: [[11, 13]], b: [[0.5, 2]] }), [[1, 3], [4.5, 6]]);
  // 今の字幕の出入りを近い切れ目へ
  const r = { telops: [{ id: 'x', start: 0.7, end: 2.3, text: 'a' }, { id: 'y', start: 4, end: 5, text: 'b' }] };
  assert.strictEqual(K.snapTelopsToSpeech(r, ranges, 0.35), 1);
  assert.deepStrictEqual([r.telops[0].start, r.telops[0].end, r.telops[1].start], [0.5, 2.5, 4]);
});

test('効果音・リアクション・迫力のおまかせ', () => {
  // 効果音は毎回同じ波形で、音割れしない
  for (const nm of K.SFX_NAMES) {
    const a = K.synthSfx(nm, 8000), b = K.synthSfx(nm, 8000);
    assert.ok(a.length > 100, nm);
    let pk = 0, same = true;
    for (let i = 0; i < a.length; i++) { assert.ok(isFinite(a[i]), nm); pk = Math.max(pk, Math.abs(a[i])); if (a[i] !== b[i]) same = false; }
    assert.ok(same, nm + ' は決まった音'); assert.ok(pk <= 0.86 && pk > 0.1, nm + ' の大きさ ' + pk);
  }
  // 読み込み: 正しい名前は残し、ない名前は外して知らせる
  const raw = { canvas: { width: 1080, height: 1920 }, media: [{ id: 'm1', name: 'a.mp4', size: 1, kind: 'video', duration: 10 }], clips: [{ id: 'c1', media: 'm1', in: 0, out: 4 }, { id: 'c2', media: 'm1', in: 5, out: 9 }],
    telops: [{ start: 1, end: 2, text: 'ドン', style: 'word-pop', se: 'don', seVolume: 5 }, { start: 2, end: 3, text: 'x', se: 'ないおと' }],
    effects: [{ type: 'snap-zoom', start: 0.5, end: 1, x: 0.3, y: 0.25 }, { type: 'shake', start: 0, end: 1, x: 0.5, y: 0.5 }] };
  const { project: p, warnings } = K.normalizeProject(raw);
  assert.strictEqual(p.telops[0].se, 'don'); assert.strictEqual(p.telops[0].seVolume, 2);
  assert.strictEqual(p.telops[1].se, undefined); assert.ok(warnings.some(w => w.includes('ないおと')));
  const sz = p.effects.find(e => e.type === 'snap-zoom'), sh = p.effects.find(e => e.type === 'shake');
  assert.deepStrictEqual([sz.x, sz.y], [0.3, 0.25]); assert.strictEqual(sh.x, undefined, '揺れには寄る先がない');
  // 寄る先は動かない（顔に向かって寄る）
  const cam = K.cameraAt({ ...p, effects: [sz] }, 0.8), W = 1080, H = 1920, fx = 0.3 * W, fy = 0.25 * H;
  assert.ok(cam.scale > 1.3);
  assert.ok(Math.abs(W / 2 + cam.dx + cam.scale * (fx - W / 2) - fx) < 1e-6 && Math.abs(H / 2 + cam.dy + cam.scale * (fy - H / 2) - fy) < 1e-6);
  // リアクション: テロップ・エフェクト・効果音がまとめて入る
  const id = K.addReaction(p, 2.5, 'surprise', { x: 0.5, y: 0.3 });
  const tl = p.telops.find(x => x.id === id);
  assert.ok(tl && tl.style === 'react-red' && tl.se === 'don' && tl.start === 2.5);
  assert.ok(p.effects.some(e => e.type === 'snap-zoom' && e.start === 2.5 && e.y === 0.3));
  for (const k of Object.keys(K.REACTIONS)) { const r = K.REACTIONS[k]; if (r.telop) assert.ok(K.STYLE_PRESETS[r.telop.style], k); for (const f of r.fx) assert.ok(K.EFFECTS[f.type], k + ' ' + f.type); }
  // 切れ目（4秒）にズーム＋シュッ。2回押しても増えない
  assert.deepStrictEqual(K.cutPoints(p), [4]);
  assert.strictEqual(K.addCutTransitions(p), 1); assert.strictEqual(K.addCutTransitions(p), 0);
  const zt = p.effects.find(e => e.type === 'zoom-trans');
  assert.ok(zt.start < 4 && zt.end > 4 && zt.se === 'whoosh');
  // おまかせの効果音は近すぎる所に重ねない
  const q = K.normalizeProject(raw).project;
  q.telops.push({ id: 't9', start: 1.1, end: 2, text: 'カーン', style: 'kaan' });
  const r = K.hypeUp(q);
  assert.ok(r.trans === 1 && r.zooms >= 1);
  const ts = K.sfxEvents(q).map(e => e.t);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 0.35 - 1e-9, JSON.stringify(ts));
  // 上下に分ける（ゲーム＋顔）: 顔の場所と上の大きさを読む。おかしな値は直す
  const sp = K.normalizeProject({ media: [{ id: 'm1', name: 'g.mp4', size: 1, kind: 'video', duration: 5 }],
    clips: [{ media: 'm1', in: 0, out: 5, fit: 'split', cam: 'tl', splitRatio: 2 }, { media: 'm1', in: 0, out: 5, fit: 'split', cam: [0.9, 0.5, 0.5, 0.9] }, { media: 'm1', in: 0, out: 5, fit: 'cover', cam: 'tl' }] }).project;
  assert.deepStrictEqual([sp.clips[0].cam, sp.clips[0].splitRatio], ['tl', 0.8]);
  assert.deepStrictEqual(sp.clips[1].cam, [0.9, 0.5, 0.1, 0.5]);
  assert.strictEqual(sp.clips[2].cam, undefined);
  // 固定タイトルは書いた改行だけで分ける（自動で折り返さない）・カメラの動きを受けない
  const fake = new Proxy({}, { get: (o, k) => k === 'measureText' ? s => ({ width: Array.from(s).length * 88 }) : k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } });
  const tp = K.normalizeProject({ canvas: { width: 1080, height: 1920 }, telops: [{ start: 0, end: 5, text: '何もいないと油断した\n瞬間の{不意打ち}にビビる', style: 'kirinuki-title' }], effects: [{ type: 'snap-zoom', start: 0, end: 5 }] }).project;
  const b1 = K.drawTelop(fake, tp, tp.telops[0], 1, undefined, K.cameraAt(tp, 1));
  const b0 = K.drawTelop(fake, tp, tp.telops[0], 1, undefined, null);
  assert.ok(b1 && Math.abs(b1.h - b0.h) < 1e-6 && Math.abs(b1.cx - b0.cx) < 1e-6, '固定タイトルはズームで変わらない');
  // 新しいスタイル・動き・エフェクトの値が正しい
  for (const st of ['kirinuki-title', 'react-red', 'scream', 'tsukkomi']) assert.ok(K.STYLE_PRESETS[st] && K.STYLE_PRESETS[st].label, st);
  for (const a of ['slam', 'drop']) { const s0 = { alpha: 1, scale: 1, dx: 0, dy: 0, rot: 0, shake: 0, sx: 1, sy: 1 }; K.ANIMATIONS[a].apply(s0, 1); assert.ok(Math.abs(s0.scale - 1) < 1e-9 && Math.abs(s0.dy) < 1e-9, a); }
});

test('MP4 の組み立て（箱の構造）', () => {
  const chunk = (bytes, ts, key) => ({ byteLength: bytes.length, timestamp: ts, duration: 33333, type: key ? 'key' : 'delta', copyTo: d => d.set(bytes) });
  const mux = new K.Mp4Muxer({ video: { width: 320, height: 240 }, audio: { codec: 'aac', sampleRate: 48000, channels: 2, bitrate: 128000 } });
  mux.addVideoChunk(chunk(new Uint8Array([1, 2, 3]), 0, true), { decoderConfig: { description: new Uint8Array([1, 0x64, 0, 0x1f, 0xff]) } });
  mux.addVideoChunk(chunk(new Uint8Array([4, 5]), 33333, false));
  mux.addAudioChunk(chunk(new Uint8Array([9, 9]), 0, true), { decoderConfig: { description: new Uint8Array([0x11, 0x90]) } });
  const blob = mux.finalize();
  assert.strictEqual(blob.type, 'video/mp4');
  return blob.arrayBuffer().then(ab => {
    const b = new Uint8Array(ab), dv = new DataView(ab);
    const top = [];
    for (let o = 0; o < b.length;) {
      let size = dv.getUint32(o); const type = String.fromCharCode(...b.slice(o + 4, o + 8));
      if (size === 1) size = Number(dv.getBigUint64(o + 8));
      top.push(type); o += size;
      assert.ok(size >= 8);
    }
    assert.deepStrictEqual(top, ['ftyp', 'moov', 'mdat']);
    const s = Buffer.from(b).toString('latin1');
    for (const t of ['mvhd', 'trak', 'avc1', 'avcC', 'mp4a', 'esds', 'stss', 'co64']) assert.ok(s.includes(t), t);
    // 最初のサンプル（時刻 0 の映像）が mdat の先頭にある
    const co = s.indexOf('co64');
    const first = Number(dv.getBigUint64(co + 12));
    assert.deepStrictEqual([...b.slice(first, first + 3)], [1, 2, 3]);
    console.log(`OK ${n} 件のテスト（+MP4）`);
  });
});

process.on('unhandledRejection', e => { console.error(e); process.exit(1); });

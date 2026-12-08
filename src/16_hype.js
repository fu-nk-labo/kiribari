/* 16_hype.js — 迫力を足す（リアクション演出・カットの切れ目・効果音のおまかせ）
 *
 * どれもプロジェクト p を書き換える純粋な処理（画面は触らない）。元に戻すは呼ぶ側の commit() に任せる。
 */

/** ワンタッチのリアクション。telop … 出すテロップ、fx … 一緒に置くエフェクト（len は長さ秒） */
const REACTIONS = {
  surprise: { label: '😲 驚き', len: 1.2, telop: { text: 'えっ！？', style: 'react-red', se: 'don' }, fx: [{ type: 'snap-zoom', len: 0.9 }, { type: 'lines', len: 0.9 }] },
  shout: { label: '😱 叫び・大騒ぎ', len: 1.3, telop: { text: 'うわああ！', style: 'scream', se: 'boom' }, fx: [{ type: 'impact', len: 0.8 }, { type: 'speed', len: 1.2 }] },
  tsukkomi: { label: '🤚 ツッコミ', len: 1.1, telop: { text: 'なんでやねん！', style: 'tsukkomi', se: 'kaan' }, fx: [{ type: 'punch', len: 0.7 }] },
  idea: { label: '💡 ひらめき・発見', len: 1.4, telop: { text: 'そういうこと！', style: 'short-yellow', se: 'kira' }, fx: [{ type: 'sparkle', len: 1.4 }, { type: 'zoom-in', len: 1.4 }] },
  reveal: { label: '🎉 発表・結果', len: 1.6, telop: { text: '結果は…！', style: 'kaan', se: 'dedon' }, fx: [{ type: 'bars', len: 1.6 }, { type: 'flash', len: 0.35 }] },
  fail: { label: '😞 がっかり・オチ', len: 1.6, telop: { text: 'ズーン…', style: 'stamp-red', se: 'zun' }, fx: [{ type: 'grayout', len: 1.6 }, { type: 'zoom-out', len: 1.6 }] },
  correct: { label: '⭕ 正解', len: 1.2, telop: { text: '正解！', style: 'word-pop', se: 'pinpon' }, fx: [{ type: 'confetti', len: 1.5 }] },
  wrong: { label: '❌ 不正解', len: 1.2, telop: { text: '残念！', style: 'stamp-red', se: 'bubu' }, fx: [{ type: 'mono', len: 1.2 }, { type: 'shake', len: 0.6 }] },
  glitch: { label: '📺 ノイズ・バグ', len: 0.8, telop: null, fx: [{ type: 'rgb-shift', len: 0.6, se: 'glitch' }, { type: 'invert', len: 0.25 }] },
};

/**
 * 時刻 t にリアクションを置く。戻り値: 置いたテロップの id（テロップがないものはエフェクトの id）
 * opt.text … テロップの文字を変える。opt.x, opt.y … 寄る先（顔など。0〜1）
 */
function addReaction(p, t, kind, opt = {}) {
  const r = REACTIONS[kind];
  if (!r) return null;
  const d = projectDuration(p);
  const start = r3(clamp(t, 0, Math.max(0, d - MIN_LEN)));
  const endOf = len => r3(Math.max(start + MIN_LEN, d > 0 ? Math.min(d, start + len) : start + len));
  let firstId = null;
  for (const f of r.fx) {
    if (!f.len) continue;
    const e = { id: nextId('e', p.effects), type: f.type, start, end: endOf(f.len), strength: 1 };
    if (EFFECTS[f.type].focus && isNum(opt.x) && isNum(opt.y)) { e.x = r3(opt.x); e.y = r3(opt.y); }
    if (f.se) e.se = f.se;
    p.effects.push(e);
    firstId = firstId || e.id;
  }
  if (r.telop) {
    const tl = { id: nextId('t', p.telops), start, end: endOf(r.len), text: opt.text || r.telop.text, style: r.telop.style };
    if (r.telop.se) tl.se = r.telop.se;
    p.telops.push(tl);
    p.telops.sort((a, b) => a.start - b.start);
    return tl.id;
  }
  return firstId;
}

/** カットの切れ目（クリップのつなぎ目）の時刻 */
function cutPoints(p) {
  const L = layoutClips(p);
  return L.slice(1).map(l => l.start).filter(t => t > 0.05);
}

/**
 * カットの切れ目に場面転換の演出（ズーム＋シュッ）を付ける。すでに切れ目に演出があるところは飛ばす。
 * style: 'zoom'（ズームで場面転換）/ 'flash'（白く光る）/ 'glitch'（ノイズ）。戻り値: 付けた数
 */
function addCutTransitions(p, style = 'zoom') {
  const near = t => p.effects.some(e => ['zoom-trans', 'flash', 'rgb-shift', 'impact'].includes(e.type) && Math.abs(e.start - t) < 0.4 + (e.end - e.start));
  let n = 0;
  const times = sfxEvents(p).map(e => e.t);
  for (const c of cutPoints(p)) {
    if (near(c)) continue;
    const before = p.effects.length;
    if (style === 'flash') p.effects.push({ id: nextId('e', p.effects), type: 'flash', start: r3(c), end: r3(c + 0.3), strength: 0.8, se: 'hyun' });
    else if (style === 'glitch') p.effects.push({ id: nextId('e', p.effects), type: 'rgb-shift', start: r3(Math.max(0, c - 0.12)), end: r3(c + 0.18), strength: 1.2, se: 'glitch' });
    else p.effects.push({ id: nextId('e', p.effects), type: 'zoom-trans', start: r3(Math.max(0, c - 0.16)), end: r3(c + 0.16), strength: 1, se: 'whoosh' });
    // 近くでほかの効果音が鳴るなら、音は付けない（重なると聞き分けられない）
    const e = p.effects[before];
    if (times.some(x => Math.abs(x - e.start) < 0.35)) delete e.se; else times.push(e.start);
    n++;
  }
  p.effects.sort((a, b) => a.start - b.start);
  return n;
}

/** スタイル・エフェクトに合う効果音（おまかせで付けるとき） */
const AUTO_SE = {
  style: { kaan: 'kaan', 'word-pop': 'don', 'stamp-red': 'don', 'react-red': 'don', scream: 'boom', tsukkomi: 'kaan', hook: 'chan', 'short-yellow': 'pop', 'kirinuki-title': null },
  effect: { impact: 'don', 'snap-zoom': 'don', 'zoom-trans': 'whoosh', sparkle: 'kira', grayout: 'zun', invert: 'glitch', 'rgb-shift': 'glitch', flash: 'hyun', confetti: 'pinpon' },
};

/**
 * 効果音が付いていない演出に、合う効果音を付ける。近すぎる所（0.35秒以内に別の効果音）は付けない。戻り値: 付けた数
 */
function autoSfx(p) {
  const times = sfxEvents(p).map(e => e.t);
  const busy = t => times.some(x => Math.abs(x - t) < 0.35);
  const cand = [];
  for (const tl of p.telops) {
    if (tl.se || tl.media) continue;
    const name = AUTO_SE.style[tl.style];
    if (name) cand.push({ it: tl, name, pri: 1 });
  }
  for (const e of p.effects) {
    if (e.se) continue;
    const name = AUTO_SE.effect[e.type];
    if (name) cand.push({ it: e, name, pri: 0 });
  }
  // テロップの音を先に（言葉に合う音のほうが大事）、同じなら早い順
  cand.sort((a, b) => b.pri - a.pri || a.it.start - b.it.start);
  let n = 0;
  for (const c of cand) {
    if (busy(c.it.start)) continue;
    c.it.se = c.name; times.push(c.it.start); n++;
  }
  return n;
}

/**
 * おまかせで迫力を足す: 切れ目の場面転換、目立つテロップへのズーム、効果音。
 * 戻り値: { trans, zooms, se }
 */
function hypeUp(p) {
  const trans = addCutTransitions(p, 'zoom');
  let zooms = 0;
  const loud = ['word-pop', 'kaan', 'stamp-red', 'react-red', 'scream', 'tsukkomi'];
  for (const tl of p.telops) {
    if (!loud.includes(tl.style)) continue;
    const has = p.effects.some(e => EFFECTS[e.type].cat === 'カメラ' && e.start < tl.start + 0.2 && e.end > tl.start);
    if (has) continue;
    p.effects.push({ id: nextId('e', p.effects), type: 'punch', start: tl.start, end: r3(Math.min(tl.end, tl.start + 0.8)), strength: 1 });
    zooms++;
  }
  p.effects.sort((a, b) => a.start - b.start);
  const se = autoSfx(p);
  return { trans, zooms, se };
}

/* 22_timeline.js — タイムライン（目盛り・4つのレーン・ドラッグ操作） */

const ROW_H = 30;

/** 重なる項目を段に分ける */
function assignRows(items, getStart, getEnd) {
  const rows = [], out = new Map();
  for (const it of [...items].sort((a, b) => getStart(a) - getStart(b))) {
    let r = rows.findIndex(end => end <= getStart(it) + 1e-6);
    if (r < 0) { r = rows.length; rows.push(0); }
    rows[r] = getEnd(it);
    out.set(it.id, r);
  }
  return { rows: Math.max(1, rows.length), of: out };
}

function timelineLength() {
  const p = S.p;
  let d = projectDuration(p);
  for (const a of p.audio) d = Math.max(d, a.start + clipLength(a));
  for (const t of p.telops) d = Math.max(d, t.end);
  for (const e of p.effects) d = Math.max(d, e.end);
  return d;
}

function tlItem(kind, id, left, width, top, label, extra = '') {
  return h('div', {
    class: `item ${kind}${S.sel === id ? ' sel' : ''} ${extra}`,
    style: `left:${left}px;width:${Math.max(6, width)}px;top:${top}px`,
    'data-id': id, 'data-kind': kind, title: label,
  }, h('i', { class: 'h l' }), h('span', { class: 'txt' }, label), h('i', { class: 'h r' }));
}

function renderTimeline() {
  const p = S.p, z = S.zoom;
  const dur = projectDuration(p);
  const scroll = $('tlScroll');
  const width = Math.max(scroll.clientWidth, (timelineLength() + 8) * z);
  $('tlInner').style.width = width + 'px';

  // 目盛り
  const ruler = $('ruler');
  ruler.innerHTML = '';
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find(s => s * z >= 70) || 600;
  const minor = step / (step >= 10 && step % 5 === 0 ? 5 : 2);
  for (let t = 0; t * z < width; t += minor) {
    const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    ruler.append(h('div', { class: 'tk' + (major ? '' : ' minor'), style: `left:${t * z}px` }, major ? fmtTime(t, step < 1 ? 1 : 0) : ''));
  }

  const lanes = { telop: $('laneTelop'), effect: $('laneEffect'), video: $('laneVideo'), audio: $('laneAudio') };
  for (const l of Object.values(lanes)) l.innerHTML = '';

  // テロップ
  const tr = assignRows(p.telops, x => x.start, x => x.end);
  for (const t of p.telops) {
    const st = getStyle(p, t.style);
    lanes.telop.append(tlItem('telop', t.id, t.start * z, (t.end - t.start) * z, 4 + tr.of.get(t.id) * ROW_H, `${t.se ? '🔊 ' : ''}${t.media ? '🖼 ' : ''}${stripMarks(t.text).replace(/\n/g, ' ')}　[${st.label}]`));
  }
  // エフェクト
  const er = assignRows(p.effects, x => x.start, x => x.end);
  for (const e of p.effects) {
    const ef = EFFECTS[e.type];
    lanes.effect.append(tlItem('effect', e.id, e.start * z, (e.end - e.start) * z, 4 + er.of.get(e.id) * ROW_H, (e.se ? '🔊 ' : '') + (ef ? ef.label : e.type) +(e.sync ? `（${{ beat: '表拍', offbeat: '裏拍', both: '表裏' }[e.sync]}）` : '')));
  }
  // 映像
  for (const l of layoutClips(p)) {
    const m = getMedia(l.clip.media);
    const miss = !m || isMissing(m);
    lanes.video.append(tlItem('clip', l.clip.id, l.start * z, (l.end - l.start) * z, 2, (m ? m.name : '?') + `　${fmtTime(l.end - l.start, 1)}`, (m && m.kind === 'image' ? 'image' : '') + (miss ? ' missing' : '')));
  }
  // 音声
  const ar = assignRows(p.audio, x => x.start, x => x.start + clipLength(x));
  for (const a of p.audio) {
    const m = getMedia(a.media);
    lanes.audio.append(tlItem('audio', a.id, a.start * z, clipLength(a) * z, 4 + ar.of.get(a.id) * ROW_H, (m ? m.name : '?') + (m && m.beats ? `　♩${Math.round(m.beats.bpm)}` : ''), !m || isMissing(m) ? 'missing' : ''));
  }
  // 拍の線（拍が分かっているとき）
  const bt = beatTimes(p);
  if (bt.beats.length && bt.beats.length * 2 < width / 3) {
    for (const lane of [lanes.telop, lanes.effect]) {
      for (const b of bt.beats) lane.append(h('div', { class: 'beat', style: `left:${b * z}px` }));
      for (const b of bt.offbeats) lane.append(h('div', { class: 'beat off', style: `left:${b * z}px` }));
    }
  }
  const bpms = p.audio.map(a => getMedia(a.media)).filter(m => m && m.beats).map(m => Math.round(m.beats.bpm));
  $('bpmInfo').textContent = bpms.length ? `BGM ♩=${[...new Set(bpms)].join(' / ')}（緑=表拍・橙=裏拍）` : '';
  // ショート動画の長さの目安（15秒・30秒・60秒・3分）
  for (const L of SHORT_LIMITS) {
    if (L.sec * z >= width) continue;
    ruler.append(h('div', { class: 'lim' + (dur > L.sec ? ' over' : ''), style: `left:${L.sec * z}px`, title: `ショートの目安: ${L.label}` }, L.sec < 60 ? L.sec + '秒' : L.sec / 60 + '分'));
    for (const lane of Object.values(lanes)) lane.append(h('div', { class: 'limline', style: `left:${L.sec * z}px` }));
  }
  // 書き出し範囲の外
  for (const lane of Object.values(lanes)) if (dur > 0) lane.append(h('div', { class: 'beyond', style: `left:${dur * z}px;right:0` }));

  const heights = { telop: tr.rows, effect: er.rows, audio: ar.rows };
  for (const [k, rows] of Object.entries(heights)) {
    const hh = Math.max(34, rows * ROW_H + 6) + 'px';
    lanes[k].style.height = hh;
    $({ telop: 'lblTelop', effect: 'lblEffect', audio: 'lblAudio' }[k]).style.height = hh;
  }
  updatePlayhead();
}

function updatePlayhead(follow) {
  const x = S.t * S.zoom;
  $('playhead').style.left = x + 'px';
  if (follow) {
    const sc = $('tlScroll');
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = x - 60;
  }
}

function setZoom(z, anchorTime) {
  const sc = $('tlScroll');
  const at = isNum(anchorTime) ? anchorTime : S.t;
  const offset = at * S.zoom - sc.scrollLeft;
  S.zoom = clamp(z, 4, 800);
  renderTimeline();
  sc.scrollLeft = at * S.zoom - offset;
}
function zoomFit() {
  const len = Math.max(5, timelineLength());
  S.zoom = clamp(($('tlScroll').clientWidth - 40) / len, 4, 800);
  renderTimeline();
  $('tlScroll').scrollLeft = 0;
}

const timeAtX = clientX => (clientX - $('tlInner').getBoundingClientRect().left) / S.zoom;

/** 吸着先の時刻の一覧 */
function snapTargets(excludeId) {
  const p = S.p, out = [0, S.t];
  for (const l of layoutClips(p)) out.push(l.start, l.end);
  for (const t of p.telops) if (t.id !== excludeId) out.push(t.start, t.end);
  for (const e of p.effects) if (e.id !== excludeId) out.push(e.start, e.end);
  for (const a of p.audio) if (a.id !== excludeId) out.push(a.start, a.start + clipLength(a));
  const bt = beatTimes(p);
  if (S.snap === 'beat' || S.snap === 'both') out.push(...bt.beats);
  if (S.snap === 'offbeat' || S.snap === 'both') out.push(...bt.offbeats);
  return out;
}
function snapTime(t, targets, ev) {
  if (S.snap === 'off' || ev.shiftKey) return t;
  const th = 8 / S.zoom;
  let best = t, bd = th;
  for (const x of targets) { const d = Math.abs(x - t); if (d < bd) { bd = d; best = x; } }
  return best;
}

function setupTimeline() {
  // 目盛り: クリック・ドラッグで再生位置
  $('ruler').addEventListener('pointerdown', e => {
    Player.seek(timeAtX(e.clientX));
    const move = ev => Player.seek(timeAtX(ev.clientX));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });
  for (const lane of document.querySelectorAll('.lane')) {
    lane.addEventListener('pointerdown', onLaneDown);
    lane.addEventListener('dblclick', e => {
      if (e.target.closest('.item')) return;
      const t = timeAtX(e.clientX);
      if (lane.dataset.lane === 'telop') { Player.seek(t); addTelopAt(t); }
      else if (lane.dataset.lane === 'effect') { Player.seek(t); addEffectAt($('selAddEffect').dataset.last || 'shake', t); }
    });
    // 素材一覧からのドラッグ
    lane.addEventListener('dragover', e => {
      if (![...e.dataTransfer.types].includes('application/x-kiribari-media')) return;
      e.preventDefault(); lane.classList.add('over');
    });
    lane.addEventListener('dragleave', () => lane.classList.remove('over'));
    lane.addEventListener('drop', e => {
      const id = e.dataTransfer.getData('application/x-kiribari-media');
      lane.classList.remove('over');
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      const m = getMedia(id); if (!m) return;
      const t = timeAtX(e.clientX);
      const kind = lane.dataset.lane;
      if (kind === 'telop') { if (m.kind !== 'image') { toast('テロップの列には画像（挿絵）だけ置けます', 'warn'); return; } addOverlayAt(t, m); }
      else if (kind === 'audio') { if (m.kind === 'image') { toast('画像は音声トラックに置けません', 'warn'); return; } let nid; commit(p => { nid = addMediaToTimeline(p, m, { lane: 'audio', start: t }); }); select(nid); if (!m.beats) detectBeatsFor(m.id, true); }
      else if (kind === 'video') {
        if (m.kind === 'audio') { toast('音声は「音声」レーンに置いてください', 'warn'); return; }
        const lay = layoutClips(S.p);
        let idx = lay.findIndex(l => t < (l.start + l.end) / 2);
        if (idx < 0) idx = lay.length;
        let nid; commit(p => { nid = addMediaToTimeline(p, m, { index: idx, keepCanvas: true }); }); select(nid);
      }
    });
  }
  $('tlScroll').addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), timeAtX(e.clientX)); }
    else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { /* 横スクロールはそのまま */ }
  }, { passive: false });
}

function onLaneDown(e) {
  if (e.button !== 0) return;
  const el = e.target.closest('.item');
  if (!el) {
    Player.seek(timeAtX(e.clientX));
    if (S.sel) select(null);
    return;
  }
  e.preventDefault();
  Player.pause();
  const id = el.dataset.id, kind = el.dataset.kind;
  const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'move';
  if (S.sel !== id) select(id);
  const f = findItem(S.p, id);
  if (!f) return;
  const orig = deepCopy(f.item);
  const before = snapshot();
  const x0 = e.clientX, t0 = timeAtX(e.clientX);
  const targets = snapTargets(id);
  let moved = false;
  const move = ev => {
    if (!moved && Math.abs(ev.clientX - x0) < 3) return;
    moved = true;
    const dt = timeAtX(ev.clientX) - t0;
    const g = findItem(S.p, id);
    if (!g) return;
    dragItem(g, kind, mode, orig, dt, ev, targets);
    renderTimeline();
    const it = g.item;
    if (kind === 'telop' || kind === 'effect') S.t = clamp(mode === 'r' ? it.end - 0.001 : it.start, 0, projectDuration(S.p));
    Player.refresh();
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    if (moved) endGesture(before);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}

function dragItem(g, kind, mode, o, dt, ev, targets) {
  const it = g.item, p = S.p;
  if (kind === 'telop' || kind === 'effect') {
    const len = o.end - o.start;
    if (mode === 'move') {
      let s = Math.max(0, o.start + dt);
      const s1 = snapTime(s, targets, ev), s2 = snapTime(s + len, targets, ev) - len;
      s = Math.abs(s1 - s) <= Math.abs(s2 - s) ? s1 : s2;
      it.start = r3(Math.max(0, s)); it.end = r3(it.start + len);
    } else if (mode === 'l') it.start = r3(clamp(snapTime(o.start + dt, targets, ev), 0, o.end - MIN_LEN));
    else it.end = r3(Math.max(o.start + MIN_LEN, snapTime(o.end + dt, targets, ev)));
  } else if (kind === 'audio') {
    const m = getMedia(it.media), maxOut = m ? m.duration : o.out;
    if (mode === 'move') {
      let s = Math.max(0, o.start + dt);
      const len = clipLength(o);
      const s1 = snapTime(s, targets, ev), s2 = snapTime(s + len, targets, ev) - len;
      s = Math.abs(s1 - s) <= Math.abs(s2 - s) ? s1 : s2;
      it.start = r3(Math.max(0, s));
    } else if (mode === 'l') {
      let d = snapTime(o.start + dt, targets, ev) - o.start;
      d = clamp(d, Math.max(-o.in, -o.start), clipLength(o) - MIN_LEN);
      it.in = r3(o.in + d); it.start = r3(o.start + d);
    } else {
      const end = snapTime(o.start + clipLength(o) + dt, targets, ev);
      it.out = r3(clamp(o.in + (end - o.start), o.in + MIN_LEN, maxOut));
    }
  } else if (kind === 'clip') {
    const m = getMedia(it.media);
    const image = m && m.kind === 'image';
    const maxOut = image ? IMAGE_MAX : (m ? m.duration : o.out);
    if (mode === 'move') {
      // 並べ替え
      const t = timeAtX(ev.clientX);
      const others = p.clips.filter(c => c.id !== it.id);
      let acc = 0, idx = others.length;
      for (let i = 0; i < others.length; i++) { const len = clipLength(others[i]); if (t < acc + len / 2) { idx = i; break; } acc += len; }
      const cur = p.clips.findIndex(c => c.id === it.id);
      if (cur !== idx) { p.clips.splice(cur, 1); p.clips.splice(idx, 0, it); }
    } else if (mode === 'l') {
      if (image) it.out = r3(clamp(o.out - dt, MIN_LEN, IMAGE_MAX));
      else it.in = r3(clamp(o.in + dt, 0, o.out - MIN_LEN));
    } else {
      // 右端は吸着: このクリップの始まりからの位置で
      const startTl = layoutClips(p).find(l => l.clip.id === it.id).start;
      const end = snapTime(startTl + clipLength(o) + dt, targets.filter(x => x > startTl + MIN_LEN), ev);
      it.out = r3(clamp(o.in + (end - startTl), o.in + MIN_LEN, maxOut));
    }
  }
}

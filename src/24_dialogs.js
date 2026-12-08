/* 24_dialogs.js — 素材一覧・AI 連携・書き出しのダイアログ */

function renderMedia() {
  const list = $('mediaList');
  list.innerHTML = '';
  for (const m of S.p.media) {
    const miss = isMissing(m);
    const icon = { video: '🎬', audio: '🎵', image: '🖼' }[m.kind];
    const sub = miss ? '見つかりません' : m.kind === 'image' ? `${m.width}×${m.height}` : `${fmtTime(m.duration, 1)}${m.width ? `・${m.width}×${m.height}` : ''}${m.beats ? `・♩${Math.round(m.beats.bpm)}` : ''}`;
    const item = h('div', { class: 'media' + (miss ? ' missing' : ''), draggable: 'true', title: m.name + '\nダブルクリックでタイムラインに追加・ドラッグでレーンに置く',
      ondragstart: e => { e.dataTransfer.setData('application/x-kiribari-media', m.id); e.dataTransfer.effectAllowed = 'copy'; },
      ondblclick: () => { if (!miss) { let id; commit(p => { id = addMediaToTimeline(p, m, { keepCanvas: true }); }); select(id); if (m.kind === 'audio' && !m.beats) detectBeatsFor(m.id, true); } } },
      h('span', { class: 'ic' }, icon),
      h('div', { style: 'min-width:0' }, h('div', { class: 'nm' }, m.name), h('div', { class: 'sub' }, sub)),
      h('div', { class: 'btns' },
        miss ? h('button', { title: 'ファイルを選んでつなぎ直す', onclick: () => relink(m.id) }, '選ぶ')
          : h('button', { title: 'タイムラインに追加', onclick: () => { let id; commit(p => { id = addMediaToTimeline(p, m, { keepCanvas: true }); }); select(id); } }, '＋'),
        m.kind === 'image' && !miss ? h('button', { title: '再生位置に挿絵として重ねる（セーフゾーンの中に置かれます）', onclick: () => addOverlayAt(S.t, m) }, '挿絵') : null,
        h('button', { title: '素材を削除', onclick: () => removeMedia(m.id) }, '✕')));
    list.append(item);
  }
}

function relink(mediaId) {
  const inp = $('fRelink');
  inp.onchange = async () => {
    const f = inp.files[0];
    inp.value = '';
    if (!f) return;
    const m = getMedia(mediaId);
    const kind = mediaKindOf(f);
    if (kind !== m.kind) { toast('種類が違うファイルです', 'err'); return; }
    if (f.name !== m.name && !confirm(`「${f.name}」を「${m.name}」の代わりに使いますか？`)) return;
    try {
      const info = await probeFile(f, kind);
      attachRuntime(m, f);
      commit(p => { const mm = p.media.find(x => x.id === mediaId); mm.name = f.name; mm.size = f.size; if (info.duration) mm.duration = info.duration; mm.width = info.width; mm.height = info.height; });
      IDB.put(mediaKey(getMedia(mediaId)), f);
      toast('つなぎ直しました', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  inp.accept = { video: 'video/*', audio: 'audio/*', image: 'image/*' }[getMedia(mediaId).kind];
  inp.click();
}

/* ---------- AI ---------- */
function aiCurrentPrompt() {
  const mode = document.querySelector('input[name=aiMode]:checked').value;
  return buildAiPrompt(S.p, $('aiRequest').value, { mode, includeCurrent: $('aiIncludeCurrent').checked });
}
function setupAiDialog() {
  $('bAi').onclick = () => {
    $('aiRequest').value = localStorage.getItem('kiribari:aiRequest') || '';
    $('aiResult').textContent = ''; $('aiWarnings').innerHTML = '';
    $('dlgAi').showModal();
  };
  $('aiRequest').oninput = e => localStorage.setItem('kiribari:aiRequest', e.target.value);
  $('bAiShow').onclick = () => { const ta = $('aiPrompt'); ta.hidden = !ta.hidden; ta.value = aiCurrentPrompt(); };
  $('bAiCopy').onclick = async () => {
    const text = aiCurrentPrompt();
    $('aiPrompt').value = text;
    try { await navigator.clipboard.writeText(text); toast('コピーしました。AI のチャットに貼り付けてください', 'ok'); }
    catch (_) { const ta = $('aiPrompt'); ta.hidden = false; ta.focus(); ta.select(); document.execCommand('copy'); toast('コピーしました（できていなければ下の欄から手でコピーしてください）'); }
  };
  $('bAiApply').onclick = () => {
    const mode = document.querySelector('input[name=aiMode]:checked').value;
    $('aiWarnings').innerHTML = '';
    try {
      const data = extractAiJson($('aiReply').value);
      const res = applyAiReply(S.p, data, mode);
      commit(p => { Object.assign(p, res.project); });
      S.sel = null; changed();
      $('aiResult').textContent = `テロップ ${res.telops} 枚・エフェクト ${res.effects} 個を読み込みました（Ctrl+Z で元に戻せます）`;
      for (const w of res.warnings.slice(0, 40)) $('aiWarnings').append(h('li', {}, w));
    } catch (e) { $('aiResult').textContent = ''; $('aiWarnings').append(h('li', {}, e.message)); }
  };
}

/* ---------- 書き出し ---------- */
let exportJob = null;
/** ショートの確認結果を並べる。項目を押すとそのテロップを選んで、はみ出す時刻へ移動 */
const measureCtx = (() => { let c = null; return () => (c || (c = document.createElement('canvas'))).getContext('2d'); })();
function shortCheckList(ul, p, onPick) {
  ul.innerHTML = '';
  const note = lengthNote(p);
  if (note) ul.append(h('li', {}, note));
  const hidden = hiddenTextIssues(p, measureCtx());
  for (const n of [...deadZoneNotes(p), ...hidden]) ul.append(h('li', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); if (onPick) onPick(); select(n.id); Player.seek(n.t); } }, n.text)));
  const issues = safeZoneIssues(p, measureCtx());
  for (const it of issues) {
    ul.append(h('li', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); if (onPick) onPick(); select(it.id); Player.seek(it.t); } },
      `${fmtTime(it.t, 1)}「${it.text.slice(0, 16)}${it.text.length > 16 ? '…' : ''}」が${it.side}に ${it.px}px はみ出し（${it.zones && it.zones.length ? it.zones.map(k => ZONE_KINDS[k].label.split('：')[0]).join('・') : 'アプリのボタンや説明文に隠れます'}）`)));
  }
  return { note, issues, more: deadZoneNotes(p).length + hidden.length };
}

function setupExportDialog() {
  $('bExport').onclick = () => {
    const p = S.p, d = projectDuration(p);
    $('exInfo').textContent = `${p.canvas.width}×${p.canvas.height}・${p.canvas.fps}fps・長さ ${fmtTime(d)}`;
    Player.pause();
    shortCheckList($('exWarn'), p, () => $('dlgExport').close());
    $('exName').value = (p.title || 'video').replace(/[\\/:*?"<>|]+/g, '_') + '.mp4';
    $('exError').textContent = exportSupported() ? '' : 'このブラウザは書き出し（WebCodecs）に対応していません。Chrome か Edge の新しい版を使ってください。';
    $('exProgress').hidden = true;
    $('bExStart').disabled = !exportSupported() || d <= 0;
    $('bExCancel').textContent = '閉じる';
    $('dlgExport').showModal();
  };
  $('bExCancel').onclick = () => { if (exportJob) exportJob.cancelled = true; else $('dlgExport').close(); };
  $('dlgExport').addEventListener('cancel', e => { if (exportJob) e.preventDefault(); });
  $('bExStart').onclick = async () => {
    Player.pause();
    exportJob = { cancelled: false };
    $('bExStart').disabled = true; $('bExCancel').textContent = '中止';
    $('exError').textContent = ''; $('exProgress').hidden = false;
    const name = ($('exName').value.trim() || 'video.mp4').replace(/(\.mp4)?$/i, '.mp4');
    const t0 = performance.now();
    try {
      const blob = await exportMp4(S.p, $('exQuality').value, exportJob, pr => {
        $('exBar').value = pr.total ? pr.done / pr.total : 0;
        $('exText').textContent = pr.text;
      });
      downloadBlob(blob, name);
      $('exBar').value = 1;
      $('exText').textContent = `完成しました（${(blob.size / 1048576).toFixed(1)} MB・${fmtTime((performance.now() - t0) / 1000, 0)}）。ダウンロードを確認してください。`;
      toast('書き出しが終わりました', 'ok');
    } catch (e) {
      $('exError').textContent = e.message || String(e);
    } finally {
      exportJob = null;
      $('bExStart').disabled = false; $('bExCancel').textContent = '閉じる';
    }
  };
}

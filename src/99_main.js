/* 99_main.js — 起動とボタン・キー・ドラッグ＆ドロップの結び付け */

function setupEffectMenu() {
  const sel = $('selAddEffect');
  sel.append(h('option', { value: '' }, '＋ エフェクト…'));
  const cats = {};
  for (const [k, v] of Object.entries(EFFECTS)) (cats[v.cat] = cats[v.cat] || []).push([k, v]);
  for (const [cat, list] of Object.entries(cats)) {
    const g = h('optgroup', { label: cat });
    for (const [k, v] of list) g.append(h('option', { value: k }, v.label));
    sel.append(g);
  }
  sel.onchange = () => {
    const v = sel.value;
    sel.value = '';
    if (!v) return;
    sel.dataset.last = v;
    addEffectAt(v, S.t);
  };
}

function setupKeys() {
  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (document.querySelector('dialog[open]')) return;
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if (mod && k === 's') { e.preventDefault(); saveProjectFile(); }
    else if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); }
    else if (mod) return;
    else if (e.key === ' ') { e.preventDefault(); Player.toggle(); }
    else if (k === 's') { e.preventDefault(); splitAtPlayhead(); }
    else if (k === 't') { e.preventDefault(); addTelopAt(S.t); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? (Player.pause(), Player.seek(S.t - 1)) : Player.step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? (Player.pause(), Player.seek(S.t + 1)) : Player.step(1); }
    else if (e.key === 'Home') { e.preventDefault(); Player.seek(0); }
    else if (e.key === 'End') { e.preventDefault(); Player.seek(projectDuration(S.p)); }
    else if (e.key === 'Escape') { if (S.sel) select(null); }
    else if (k === '+' || k === '=') setZoom(S.zoom * 1.25);
    else if (k === '-') setZoom(S.zoom / 1.25);
  });
}

function setupDrop() {
  let depth = 0;
  const hasFiles = e => [...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; document.body.classList.add('dragging'); } });
  window.addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => {
    depth = 0; document.body.classList.remove('dragging');
    if (!hasFiles(e)) return;
    e.preventDefault();
    const lane = e.target.closest && e.target.closest('.lane');
    const opt = {};
    if (lane && lane.dataset.lane === 'audio') Object.assign(opt, { place: true, lane: 'audio', start: timeAtX(e.clientX) });
    importFiles(e.dataTransfer.files, opt);
  });
}

async function boot() {
  $('bNew').onclick = newProjectAction;
  $('bOpen').onclick = () => $('fProject').click();
  $('bSave').onclick = saveProjectFile;
  $('bUndo').onclick = undo;
  $('bRedo').onclick = redo;
  $('bHelp').onclick = () => $('dlgHelp').showModal();
  $('bAddMedia').onclick = () => $('fMedia').click();
  $('fMedia').onchange = e => { importFiles(e.target.files); e.target.value = ''; };
  $('fProject').onchange = e => { if (e.target.files[0]) openProjectFile(e.target.files[0]); e.target.value = ''; };
  $('fSubs').onchange = e => { if (e.target.files[0]) importSubtitleFile(e.target.files[0]); e.target.value = ''; };
  $('bPlay').onclick = () => Player.toggle();
  $('bHome').onclick = () => Player.seek(0);
  $('bPrev').onclick = () => Player.step(-1);
  $('bNext').onclick = () => Player.step(1);
  $('bSplit').onclick = splitAtPlayhead;
  S.showSafe = localStorage.getItem('kiribari:safe') === '1';   // 確認用の枠はふだん隠す（自動で避けるので）
  $('bSafe').classList.toggle('on', S.showSafe);
  $('bSafe').onclick = () => {
    S.showSafe = !S.showSafe;
    localStorage.setItem('kiribari:safe', S.showSafe ? '1' : '0');
    $('bSafe').classList.toggle('on', S.showSafe);
    drawPreview();
  };
  $('bAddTelop').onclick = () => addTelopAt(S.t);
  $('bZoomIn').onclick = () => setZoom(S.zoom * 1.4);
  $('bZoomOut').onclick = () => setZoom(S.zoom / 1.4);
  $('bZoomFit').onclick = zoomFit;
  $('projTitle').onchange = e => commit(p => { p.title = e.target.value.trim().slice(0, 200) || '無題のプロジェクト'; });
  const snapSel = $('selSnap');
  snapSel.value = localStorage.getItem('kiribari:snap') || 'edges';
  S.snap = snapSel.value;
  snapSel.onchange = () => { S.snap = snapSel.value; localStorage.setItem('kiribari:snap', S.snap); };
  const auto = $('cAutoPlace');
  auto.checked = localStorage.getItem('kiribari:autoPlace') !== '0';
  auto.onchange = () => localStorage.setItem('kiribari:autoPlace', auto.checked ? '1' : '0');

  setupEffectMenu();
  setupKeys();
  setupDrop();
  setupTimeline();
  setupPreviewInteraction();
  setupAiDialog();
  setupExportDialog();
  window.addEventListener('resize', () => { renderTimeline(); drawPreview(); });
  window.addEventListener('beforeunload', () => { try { localStorage.setItem(LS_KEY, JSON.stringify(S.p)); } catch (_) {} });

  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    try { await loadProject(JSON.parse(saved), false); }
    catch (_) { changed(); }
  } else { changed(); zoomFit(); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { thumbCache.clear(); drawPreview(); });
}

if (typeof document !== 'undefined' && document.getElementById('view')) boot();

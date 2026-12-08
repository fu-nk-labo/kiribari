/* 10_media.js — 素材ファイルの読み込み・保管（このブラウザの IndexedDB）・再生用の要素
 * 素材はブラウザの外に送られません。
 */

const MediaRT = new Map(); // media.id → { file, url, video, image, audios: Map, audioBuffer: Promise }

const VIDEO_EXT = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv'];
const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus', 'weba'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'];

function mediaKindOf(file) {
  const t = file.type || '', e = fileExt(file.name);
  if (t.startsWith('video/') || VIDEO_EXT.includes(e)) return 'video';
  if (t.startsWith('audio/') || AUDIO_EXT.includes(e)) return 'audio';
  if (t.startsWith('image/') || IMAGE_EXT.includes(e)) return 'image';
  return null;
}
const mediaKey = m => `${m.name}:${m.size}`;

/* ---------- IndexedDB（素材ファイルをこのブラウザに保管。ページを開き直しても使えるように） ---------- */
const IDB = {
  _db: null,
  open() {
    if (this._db) return this._db;
    this._db = new Promise((res, rej) => {
      if (!('indexedDB' in window)) return rej(new Error('IndexedDB なし'));
      const r = indexedDB.open('kiribari', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('media');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('media', mode);
      const req = fn(tx.objectStore('media'));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  },
  put(key, file) { return this.run('readwrite', s => s.put(file, key)).catch(() => {}); },
  get(key) { return this.run('readonly', s => s.get(key)).catch(() => null); },
  keys() { return this.run('readonly', s => s.getAllKeys()).catch(() => []); },
  del(key) { return this.run('readwrite', s => s.delete(key)).catch(() => {}); },
};

/** 今のプロジェクトで使っていない保管ファイルを消す */
async function pruneStoredMedia(p) {
  const keep = new Set(p.media.map(mediaKey));
  for (const k of await IDB.keys()) if (!keep.has(k)) await IDB.del(k);
}

function waitEvent(el, ok, ng = 'error', ms = 20000) {
  return new Promise((res, rej) => {
    const done = (fn, v) => { clearTimeout(tm); el.removeEventListener(ok, a); el.removeEventListener(ng, b); fn(v); };
    const a = () => done(res), b = () => done(rej, new Error('読み込めませんでした'));
    const tm = setTimeout(() => done(rej, new Error('時間切れ')), ms);
    el.addEventListener(ok, a); el.addEventListener(ng, b);
  });
}

/** ファイルの長さ・大きさを調べる */
async function probeFile(file, kind) {
  const url = URL.createObjectURL(file);
  try {
    if (kind === 'image') {
      const img = new Image(); img.src = url;
      await img.decode();
      return { duration: 0, width: img.naturalWidth, height: img.naturalHeight };
    }
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'metadata'; el.muted = true; el.src = url;
    await waitEvent(el, 'loadedmetadata');
    let d = el.duration;
    if (!isFinite(d)) { // 長さが入っていない WebM など
      el.currentTime = 1e7;
      await waitEvent(el, 'durationchange', 'error', 8000).catch(() => {});
      d = isFinite(el.duration) ? el.duration : 0;
    }
    const out = { duration: r3(d || 0), width: el.videoWidth || 0, height: el.videoHeight || 0 };
    el.removeAttribute('src'); el.load();
    return out;
  } finally { URL.revokeObjectURL(url); }
}

function attachRuntime(m, file) {
  const old = MediaRT.get(m.id);
  if (old) releaseRuntime(m.id);
  MediaRT.set(m.id, { file, url: URL.createObjectURL(file), video: null, image: null, audios: new Map(), audioBuffer: null });
}
function releaseRuntime(id) {
  const rt = MediaRT.get(id);
  if (!rt) return;
  if (rt.video) { rt.video.pause(); rt.video.removeAttribute('src'); rt.video.load(); }
  for (const a of rt.audios.values()) { a.pause(); a.removeAttribute('src'); }
  URL.revokeObjectURL(rt.url);
  MediaRT.delete(id);
}
const isMissing = m => !MediaRT.has(m.id);

/** 新しいファイルを素材にする（プロジェクトにはまだ入れない） */
async function createMediaEntry(file, takenIds) {
  const kind = mediaKindOf(file);
  if (!kind) throw new Error('読み込めない形式です');
  const info = await probeFile(file, kind);
  if (kind !== 'image' && !(info.duration > 0)) throw new Error('長さが分かりませんでした');
  const m = { id: nextId('m', takenIds), name: file.name, size: file.size, kind, duration: info.duration, width: info.width, height: info.height };
  attachRuntime(m, file);
  IDB.put(mediaKey(m), file);
  return m;
}

/** 保管しておいたファイルを結び付け直す */
async function restoreStoredMedia(p) {
  let n = 0;
  for (const m of p.media) {
    if (MediaRT.has(m.id)) continue;
    const f = await IDB.get(mediaKey(m));
    if (f) { attachRuntime(m, f); n++; }
  }
  return n;
}

/* ---------- 再生用の要素 ---------- */
function videoEl(id) {
  const rt = MediaRT.get(id);
  if (!rt) return null;
  if (!rt.video) {
    const v = document.createElement('video');
    v.preload = 'auto'; v.playsInline = true; v.src = rt.url;
    v.addEventListener('seeked', () => { if (typeof onMediaFrame === 'function') onMediaFrame(); });
    v.addEventListener('loadeddata', () => { if (typeof onMediaFrame === 'function') onMediaFrame(); });
    rt.video = v;
  }
  return rt.video;
}
function imageEl(id) {
  const rt = MediaRT.get(id);
  if (!rt) return null;
  if (!rt.image) {
    const img = new Image();
    img.onload = () => { if (typeof onMediaFrame === 'function') onMediaFrame(); };
    img.src = rt.url;
    rt.image = img;
  }
  return rt.image;
}
/** 音声トラックのクリップごとの <audio>（同じ素材を重ねて使えるように clip id ごと） */
function audioElFor(mediaId, clipId) {
  const rt = MediaRT.get(mediaId);
  if (!rt) return null;
  let a = rt.audios.get(clipId);
  if (!a) { a = new Audio(); a.preload = 'auto'; a.src = rt.url; rt.audios.set(clipId, a); }
  return a;
}
function pauseAllMedia() {
  for (const rt of MediaRT.values()) {
    if (rt.video && !rt.video.paused) rt.video.pause();
    for (const a of rt.audios.values()) if (!a.paused) a.pause();
  }
}

/** 素材の音を AudioBuffer にする（書き出し・拍の検出に使う）。音がなければ null */
function decodeMediaAudio(id, sampleRate = 48000) {
  const rt = MediaRT.get(id);
  if (!rt) return Promise.resolve(null);
  if (!rt.audioBuffer) {
    rt.audioBuffer = (async () => {
      try {
        const ab = await rt.file.arrayBuffer();
        const ctx = new OfflineAudioContext(2, 1, sampleRate);
        return await ctx.decodeAudioData(ab);
      } catch (_) { return null; }
    })();
  }
  return rt.audioBuffer;
}

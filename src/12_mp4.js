/* 12_mp4.js — WebCodecs で作った H.264 映像と AAC / Opus 音声を MP4 ファイルにまとめる（外部ライブラリなし）
 *
 * 使い方:
 *   const mux = new Mp4Muxer({ video: { width, height }, audio: { codec: 'aac'|'opus', sampleRate, channels, bitrate } });
 *   encoder の output で mux.addVideoChunk(chunk, meta) / mux.addAudioChunk(chunk, meta)
 *   最後に const blob = mux.finalize();
 * moov を先頭に置く（ファストスタート）ので、ダウンロード途中からでも再生できます。
 */

const MP4 = {
  u8: n => new Uint8Array([n & 255]),
  u16: n => new Uint8Array([(n >> 8) & 255, n & 255]),
  u24: n => new Uint8Array([(n >> 16) & 255, (n >> 8) & 255, n & 255]),
  u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; },
  u64(n) { const b = new Uint8Array(8); const dv = new DataView(b.buffer); dv.setUint32(0, Math.floor(n / 4294967296)); dv.setUint32(4, n >>> 0); return b; },
  str: s => new Uint8Array([...s].map(c => c.charCodeAt(0))),
  zeros: n => new Uint8Array(n),
  cat(...parts) {
    const flat = parts.flat(Infinity).filter(Boolean);
    let len = 0;
    for (const p of flat) len += p.length;
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of flat) { out.set(p, o); o += p.length; }
    return out;
  },
  box(type, ...kids) { const body = MP4.cat(kids); return MP4.cat(MP4.u32(body.length + 8), MP4.str(type), body); },
  full(type, version, flags, ...kids) { return MP4.box(type, MP4.u8(version), MP4.u24(flags), ...kids); },
  table32(values) { const b = new Uint8Array(values.length * 4); const dv = new DataView(b.buffer); values.forEach((v, i) => dv.setUint32(i * 4, v >>> 0)); return b; },
  table64(values) { const b = new Uint8Array(values.length * 8); const dv = new DataView(b.buffer); values.forEach((v, i) => { dv.setUint32(i * 8, Math.floor(v / 4294967296)); dv.setUint32(i * 8 + 4, v >>> 0); }); return b; },
  MATRIX: null,
};
MP4.MATRIX = MP4.table32([0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000]);

function mp4Bytes(d) {
  if (!d) return null;
  if (d instanceof ArrayBuffer) return new Uint8Array(d.slice(0));
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
  return null;
}

/** MPEG-4 の記述子（esds の中身） */
function mp4Descr(tag, body) {
  const n = body.length;
  return MP4.cat(MP4.u8(tag), new Uint8Array([0x80 | ((n >> 21) & 127), 0x80 | ((n >> 14) & 127), 0x80 | ((n >> 7) & 127), n & 127]), body);
}

class Mp4Muxer {
  constructor(opts) {
    this.video = opts.video ? Object.assign({ description: null }, opts.video) : null;
    this.audio = opts.audio ? Object.assign({ description: null }, opts.audio) : null;
    this.vs = []; this.as = [];
  }
  _push(list, track, chunk, meta) {
    if (meta && meta.decoderConfig && meta.decoderConfig.description && !track.description) track.description = mp4Bytes(meta.decoderConfig.description);
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    list.push({ data, ts: chunk.timestamp, dur: chunk.duration || 0, key: chunk.type === 'key' });
  }
  addVideoChunk(chunk, meta) { this._push(this.vs, this.video, chunk, meta); }
  addAudioChunk(chunk, meta) { this._push(this.as, this.audio, chunk, meta); }

  _deltas(samples, timescale, fallbackDur) {
    const t = samples.map(s => Math.round(s.ts * timescale / 1e6));
    return samples.map((s, i) => {
      const d = i + 1 < samples.length ? t[i + 1] - t[i] : Math.round((s.dur || fallbackDur) * timescale / 1e6);
      return Math.max(1, d);
    });
  }

  _videoEntry() {
    const v = this.video;
    if (!v.description) throw new Error('映像の設定情報（avcC）がありません');
    return MP4.box('avc1', MP4.zeros(6), MP4.u16(1), MP4.zeros(16), MP4.u16(v.width), MP4.u16(v.height),
      MP4.u32(0x00480000), MP4.u32(0x00480000), MP4.u32(0), MP4.u16(1), MP4.zeros(32), MP4.u16(0x0018), MP4.u16(0xffff),
      MP4.box('avcC', v.description));
  }

  _audioEntry(trackId) {
    const a = this.audio;
    const head = [MP4.zeros(6), MP4.u16(1), MP4.zeros(8), MP4.u16(a.channels), MP4.u16(16), MP4.u16(0), MP4.u16(0), MP4.u32(a.sampleRate * 65536)];
    if (a.codec === 'opus') {
      let preSkip = 312;
      const d = a.description;
      if (d && d.length >= 12 && String.fromCharCode(...d.slice(0, 8)) === 'OpusHead') preSkip = d[10] | (d[11] << 8);
      return MP4.box('Opus', ...head, MP4.box('dOps', MP4.u8(0), MP4.u8(a.channels), MP4.u16(preSkip), MP4.u32(a.sampleRate), MP4.u16(0), MP4.u8(0)));
    }
    let asc = a.description;
    if (!asc || !asc.length) { // AAC-LC の設定を自分で作る
      const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
      const fi = Math.max(0, rates.indexOf(a.sampleRate));
      asc = new Uint8Array([(2 << 3) | (fi >> 1), ((fi & 1) << 7) | (a.channels << 3)]);
    }
    const br = a.bitrate || 128000;
    const dcd = mp4Descr(0x04, MP4.cat(MP4.u8(0x40), MP4.u8(0x15), MP4.u24(0), MP4.u32(br), MP4.u32(br), mp4Descr(0x05, asc)));
    const es = mp4Descr(0x03, MP4.cat(MP4.u16(trackId), MP4.u8(0), dcd, mp4Descr(0x06, MP4.u8(0x02))));
    return MP4.box('mp4a', ...head, MP4.full('esds', 0, 0, es));
  }

  _trak(tr, offsets) {
    const n = tr.samples.length;
    const durTs = tr.deltas.reduce((a, b) => a + b, 0);
    const durMovie = Math.round(durTs / tr.timescale * 1000);
    const isV = tr.kind === 'video';
    const tkhd = MP4.full('tkhd', 0, 3, MP4.u32(0), MP4.u32(0), MP4.u32(tr.id), MP4.u32(0), MP4.u32(durMovie), MP4.zeros(8),
      MP4.u16(0), MP4.u16(0), MP4.u16(isV ? 0 : 0x0100), MP4.u16(0), MP4.MATRIX,
      MP4.u32(isV ? this.video.width * 65536 : 0), MP4.u32(isV ? this.video.height * 65536 : 0));
    const mdhd = MP4.full('mdhd', 0, 0, MP4.u32(0), MP4.u32(0), MP4.u32(tr.timescale), MP4.u32(durTs), MP4.u16(0x55c4), MP4.u16(0));
    const hdlr = MP4.full('hdlr', 0, 0, MP4.u32(0), MP4.str(isV ? 'vide' : 'soun'), MP4.zeros(12), MP4.str(isV ? 'VideoHandler' : 'SoundHandler'), MP4.u8(0));
    const xmhd = isV ? MP4.full('vmhd', 0, 1, MP4.zeros(8)) : MP4.full('smhd', 0, 0, MP4.u16(0), MP4.u16(0));
    const dinf = MP4.box('dinf', MP4.full('dref', 0, 0, MP4.u32(1), MP4.full('url ', 0, 1)));
    // stts（同じ長さが続くところはまとめる）
    const runs = [];
    for (const d of tr.deltas) { const last = runs[runs.length - 1]; if (last && last[1] === d) last[0]++; else runs.push([1, d]); }
    const stts = MP4.full('stts', 0, 0, MP4.u32(runs.length), MP4.table32(runs.flat()));
    const stsd = MP4.full('stsd', 0, 0, MP4.u32(1), tr.entry);
    const keys = isV ? tr.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean) : null;
    const stss = isV ? MP4.full('stss', 0, 0, MP4.u32(keys.length), MP4.table32(keys)) : null;
    const stsc = MP4.full('stsc', 0, 0, MP4.u32(1), MP4.u32(1), MP4.u32(1), MP4.u32(1));
    const stsz = MP4.full('stsz', 0, 0, MP4.u32(0), MP4.u32(n), MP4.table32(tr.samples.map(s => s.data.length)));
    const co64 = MP4.full('co64', 0, 0, MP4.u32(n), MP4.table64(offsets));
    const stbl = MP4.box('stbl', stsd, stts, stss, stsc, stsz, co64);
    return { box: MP4.box('trak', tkhd, MP4.box('mdia', mdhd, hdlr, MP4.box('minf', xmhd, dinf, stbl))), durMovie };
  }

  finalize() {
    const tracks = [];
    if (this.video && this.vs.length) {
      tracks.push({ id: tracks.length + 1, kind: 'video', timescale: 90000, samples: this.vs, deltas: this._deltas(this.vs, 90000, 33333), entry: this._videoEntry() });
    }
    if (this.audio && this.as.length) {
      const id = tracks.length + 1;
      tracks.push({ id, kind: 'audio', timescale: this.audio.sampleRate, samples: this.as, deltas: this._deltas(this.as, this.audio.sampleRate, 21333), entry: this._audioEntry(id) });
    }
    if (!tracks.length) throw new Error('書き出すデータがありません');
    // mdat の中の並び: 時刻順に映像と音声を交互に
    const order = [];
    for (const tr of tracks) tr.samples.forEach((s, i) => order.push({ tr, i, ts: s.ts }));
    order.sort((a, b) => a.ts - b.ts || a.tr.id - b.tr.id);
    const ftyp = MP4.box('ftyp', MP4.str('isom'), MP4.u32(0x200), MP4.str('isom'), MP4.str('iso2'), MP4.str('avc1'), MP4.str('mp41'));
    const build = offs => {
      const traks = tracks.map(tr => this._trak(tr, offs.get(tr)));
      const dur = Math.max(...traks.map(t => t.durMovie));
      const mvhd = MP4.full('mvhd', 0, 0, MP4.u32(0), MP4.u32(0), MP4.u32(1000), MP4.u32(dur), MP4.u32(0x00010000), MP4.u16(0x0100), MP4.zeros(10), MP4.MATRIX, MP4.zeros(24), MP4.u32(tracks.length + 1));
      return MP4.box('moov', mvhd, traks.map(t => t.box));
    };
    const zero = new Map(tracks.map(tr => [tr, tr.samples.map(() => 0)]));
    const moovSize = build(zero).length;
    let pos = ftyp.length + moovSize + 16;
    const offs = new Map(tracks.map(tr => [tr, new Array(tr.samples.length)]));
    let total = 0;
    for (const o of order) { const s = o.tr.samples[o.i]; offs.get(o.tr)[o.i] = pos; pos += s.data.length; total += s.data.length; }
    const moov = build(offs);
    const mdatHead = MP4.cat(MP4.u32(1), MP4.str('mdat'), MP4.u64(total + 16));
    return new Blob([ftyp, moov, mdatHead, ...order.map(o => o.tr.samples[o.i].data)], { type: 'video/mp4' });
  }
}

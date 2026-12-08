/* 07_srt.js — 字幕ファイル（SRT / WebVTT）の読み書き */

function parseSubtitles(text) {
  const out = [];
  const src = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const re = /(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/;
  const sec = (h, m, s, ms) => (h ? parseInt(h, 10) : 0) * 3600 + parseInt(m, 10) * 60 + parseInt(s, 10) + parseInt(ms.padEnd(3, '0'), 10) / 1000;
  for (const block of src.split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const i = lines.findIndex(l => re.test(l));
    if (i < 0) continue;
    const m = re.exec(lines[i]);
    const start = sec(m[1], m[2], m[3], m[4]), end = sec(m[5], m[6], m[7], m[8]);
    const text = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '').trim();
    if (text && end > start) out.push({ start: r3(start), end: r3(end), text });
  }
  return out;
}

function srtTime(t) {
  const ms = Math.round(Math.max(0, t) * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
}

function toSrt(telops) {
  return [...telops].sort((a, b) => a.start - b.start)
    .map((t, i) => `${i + 1}\n${srtTime(t.start)} --> ${srtTime(t.end)}\n${stripMarks(t.text)}\n`).join('\n');
}

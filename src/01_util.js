'use strict';
/* KIRIBARI 切り貼り — 01_util.js: どこからでも使う小さな関数 */

const APP_NAME = 'KIRIBARI';
const APP_VERSION = '@VERSION@';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = v => Math.round(v * 1000) / 1000;
const isNum = v => typeof v === 'number' && isFinite(v);
const lerp = (a, b, p) => a + (b - a) * p;

/** 数値に直せれば数値、だめなら def */
function num(v, def) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return isNum(n) ? n : def;
}

/** 秒 → "1:23.45"（1時間以上は "1:02:03.45"） */
function fmtTime(sec, digits = 2) {
  const unit = Math.pow(10, digits);
  let total = Math.round(Math.max(0, sec || 0) * unit);
  const frac = total % unit; total = (total - frac) / unit;
  const s = total % 60, m = Math.floor(total / 60) % 60, h = Math.floor(total / 3600);
  const fs = digits ? '.' + String(frac).padStart(digits, '0') : '';
  const ss = String(s).padStart(2, '0') + fs;
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "83.2" / "1:23.2" / "00:01:23,200" / "83.2s" → 秒。読めなければ NaN */
function parseTime(v) {
  if (isNum(v)) return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(',', '.').replace(/s$/i, '').replace(/秒$/, '');
  if (!s) return NaN;
  const parts = s.split(':');
  if (parts.length > 3) return NaN;
  let t = 0;
  for (const part of parts) {
    if (!/^\d+(\.\d+)?$/.test(part.trim())) return NaN;
    t = t * 60 + parseFloat(part);
  }
  return t;
}

/** list の中で使われていない prefix+番号 の id を返す（例: t1, t2 …） */
function nextId(prefix, ...lists) {
  let n = 0;
  const re = new RegExp('^' + prefix + '(\\d+)$');
  for (const list of lists) for (const it of list || []) {
    const m = re.exec((it && it.id) || '');
    if (m) n = Math.max(n, +m[1]);
  }
  return prefix + (n + 1);
}

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const deepCopy = o => JSON.parse(JSON.stringify(o));

/** 色として使える文字列か（#rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), 色名） */
function validColor(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (s.length > 60) return '';
  return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i.test(s) ? s : '';
}

/** 決まった値を返す乱数（同じ seed なら毎回同じ結果。書き出しとプレビューで同じ絵にするため） */
function hash01(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 滑らかなノイズ（-1〜1）。手ブレや揺れに使う */
function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash01(i, seed) * 2 - 1, hash01(i + 1, seed) * 2 - 1, u);
}
function strSeed(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

const ease = {
  linear: p => p,
  outCubic: p => 1 - Math.pow(1 - p, 3),
  inCubic: p => p * p * p,
  inOut: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outBack: p => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
  outElastic: p => (p === 0 || p === 1 ? p : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  outBounce: p => {
    const n1 = 7.5625, d1 = 2.75;
    if (p < 1 / d1) return n1 * p * p;
    if (p < 2 / d1) return n1 * (p -= 1.5 / d1) * p + 0.75;
    if (p < 2.5 / d1) return n1 * (p -= 2.25 / d1) * p + 0.9375;
    return n1 * (p -= 2.625 / d1) * p + 0.984375;
  },
};

const fileExt = name => (/\.([a-z0-9]+)$/i.exec(name || '') || [, ''])[1].toLowerCase();

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

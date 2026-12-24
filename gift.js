// A gift lives entirely in the link's #fragment, so nothing is ever uploaded.
// Layout: [version][u16 length][deflated JSON] then, per photo, [u16 length][image bytes].
import { deflateSync, inflateSync } from './vendor/fflate.min.js';

export const LIMITS = { to: 16, from: 16, date: 16, memory: 90, letter: 400, coupon: 40, memories: 6, coupons: 2, photos: 3 };
const VERSION = 1;
const PHOTO_BYTES = 2800;

const clip = (v, n) => (typeof v === 'string' ? [...v.trim()].slice(0, n).join('') : '');
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

export function normalize(g = {}) {
  let photos = 0;
  return {
    to: clip(g.to, LIMITS.to),
    from: clip(g.from, LIMITS.from),
    since: isDay(g.since) ? g.since : '',
    theme: Number.isInteger(g.theme) && g.theme >= 0 && g.theme < 4 ? g.theme : 0,
    memories: (Array.isArray(g.memories) ? g.memories : []).slice(0, LIMITS.memories).map(m => {
      const photo = m && m.photo instanceof Uint8Array && imageType(m.photo) && photos < LIMITS.photos ? (photos++, m.photo) : null;
      return { date: clip(m && m.date, LIMITS.date), text: clip(m && m.text, LIMITS.memory), photo };
    }).filter(m => m.text || m.photo),
    letter: clip(g.letter, LIMITS.letter),
    coupons: (Array.isArray(g.coupons) ? g.coupons : []).map(c => clip(c, LIMITS.coupon)).filter(Boolean).slice(0, LIMITS.coupons),
  };
}

export function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return '';
}

export function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromBase64Url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}

export function encodeGift(gift) {
  const g = normalize(gift);
  const json = JSON.stringify([g.to, g.from, g.since, g.theme, g.memories.map(m => [m.date, m.text, m.photo ? 1 : 0]), g.letter, g.coupons]);
  const parts = [deflateSync(new TextEncoder().encode(json), { level: 9 }), ...g.memories.filter(m => m.photo).map(m => m.photo)];
  const out = new Uint8Array(1 + parts.reduce((n, p) => n + 2 + p.length, 0));
  out[0] = VERSION;
  let at = 1;
  for (const p of parts) { out[at] = p.length >> 8; out[at + 1] = p.length & 255; out.set(p, at + 2); at += 2 + p.length; }
  return toBase64Url(out);
}

// Throws when the text part is unreadable. Sets `partial` when only photos were cut off.
export function decodeGift(str) {
  const clean = str.replace(/[^A-Za-z0-9_-].*$/s, '');
  const bytes = fromBase64Url(clean.length % 4 === 1 ? clean.slice(0, -1) : clean);
  if (bytes[0] !== VERSION) throw new Error('unknown version');
  let at = 1;
  const next = () => {
    if (at + 2 > bytes.length) return null;
    const n = (bytes[at] << 8) | bytes[at + 1];
    const chunk = bytes.slice(at + 2, at + 2 + n);
    at += 2 + n;
    return n && chunk.length === n ? chunk : null;
  };
  const text = next();
  if (!text) throw new Error('cut off');
  const [to, from, since, theme, memories, letter, coupons] = JSON.parse(new TextDecoder().decode(inflateSync(text)));
  let partial = false;
  const gift = normalize({
    to, from, since, theme, letter, coupons,
    memories: memories.map(([date, body, hasPhoto]) => {
      const photo = hasPhoto ? next() : null;
      if (hasPhoto && !photo) partial = true;
      return { date, text: body, photo };
    }),
  });
  if (!gift.memories.length && !gift.letter && !gift.coupons.length) throw new Error('empty gift');
  return { ...gift, partial };
}

export function photoUrl(bytes) {
  return URL.createObjectURL(new Blob([bytes], { type: imageType(bytes) }));
}

// Chrome embeds a colour profile of about 450 bytes in every WebP. Keep only the image chunk.
function bareWebp(b) {
  if (imageType(b) !== 'image/webp') return b;
  for (let at = 12; at + 8 <= b.length;) {
    const id = String.fromCharCode(...b.slice(at, at + 4));
    const n = b[at + 4] | (b[at + 5] << 8) | (b[at + 6] << 16) | (b[at + 7] << 24);
    const end = at + 8 + n + (n & 1);
    if (id === 'VP8 ') {
      const out = new Uint8Array(12 + end - at), size = out.length - 8;
      out.set(b.slice(0, 12));
      out.set([size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24], 4);
      out.set(b.slice(at, end), 12);
      return out;
    }
    at = end;
  }
  return b;
}

// Shrinks a picked picture to a square small enough to travel inside a link.
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) * 0.4;
    let size = 176;
    for (let tries = 0; tries < 8; tries++) {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      let data = c.toDataURL('image/webp', 0.5);
      if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.5); // Safari can't write WebP
      const bytes = bareWebp(fromBase64Url(data.slice(data.indexOf(',') + 1)));
      if (bytes.length <= PHOTO_BYTES) return bytes;
      // File size grows roughly with side^1.4 at this scale; aim just under the budget.
      size = Math.max(40, Math.floor(size * Math.min(0.92, (PHOTO_BYTES / bytes.length) ** 0.7)));
    }
    throw new Error('too detailed');
  } finally { URL.revokeObjectURL(url); }
}

export function daysSince(day, now = new Date()) {
  if (!isDay(day)) return 0;
  const [y, m, d] = day.split('-').map(Number);
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 864e5);
}

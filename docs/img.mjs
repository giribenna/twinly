// Browser image helpers shared by the web workers: decode, dHash, metadata, quality.
import * as exifr from './vendor/exifr.mjs';

export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic', 'heif', 'avif']);
export const RAW_EXT = new Set(['cr2', 'cr3', 'nef', 'arw', 'dng', 'orf', 'rw2', 'raf', 'srw', 'pef']);
const HEIC = new Set(['heic', 'heif']);
export const extOf = (n) => { const i = n.lastIndexOf('.'); return i < 0 ? '' : n.slice(i + 1).toLowerCase(); };
export const isImage = (n) => { const e = extOf(n); return IMAGE_EXT.has(e) || RAW_EXT.has(e); };

let heifLib = null;
async function decodeHeic(file) {
  if (!heifLib) { const factory = (await import('./vendor/libheif-bundle.mjs')).default; heifLib = factory(); if (heifLib.ready) await heifLib.ready; }
  const buf = new Uint8Array(await file.arrayBuffer());
  const dec = new heifLib.HeifDecoder();
  const imgs = dec.decode(buf);
  if (!imgs.length) throw new Error('no image');
  try {
    const im = imgs[0]; const width = im.get_width(), height = im.get_height();
    const data = await new Promise((res, rej) => im.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (d) => (d ? res(d.data) : rej(new Error('heif')))));
    return await createImageBitmap(new ImageData(data, width, height));
  } finally { for (const i of imgs) i.free(); dec.decoder.delete(); }
}

// Returns an ImageBitmap (EXIF-rotated) or null.
export async function decode(file) {
  const e = extOf(file.name);
  if (HEIC.has(e)) { try { return await decodeHeic(file); } catch (_) { /* fall through */ } }
  if (!RAW_EXT.has(e) && !HEIC.has(e)) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { /* fall through */ } }
  try { const t = await exifr.thumbnail(file); if (t && t.length) return await createImageBitmap(new Blob([t], { type: 'image/jpeg' })); } catch (_) { /* ignore */ }
  return null;
}

// Draw a bitmap into a w×h canvas (stepping down in halves for quality) and return RGBA pixels.
export function pixels(bmp, w, h, fit) {
  let src = bmp, sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
  if (fit === 'cover') { const r = Math.max(w / sw, h / sh); const cw = w / r, ch = h / r; sx = (sw - cw) / 2; sy = (sh - ch) / 2; sw = cw; sh = ch; }
  // progressive downscale to avoid aliasing
  let cur = null, cw = sw, ch = sh;
  while (cw / 2 > w * 1.5 && ch / 2 > h * 1.5) {
    const nw = Math.round(cw / 2), nh = Math.round(ch / 2);
    const c = new OffscreenCanvas(nw, nh); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (cur) x.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh); else x.drawImage(src, sx, sy, sw, sh, 0, 0, nw, nh);
    cur = c; cw = nw; ch = nh;
  }
  const out = new OffscreenCanvas(w, h); const ox = out.getContext('2d', { willReadFrequently: true }); ox.imageSmoothingQuality = 'high';
  if (cur) ox.drawImage(cur, 0, 0, cw, ch, 0, 0, w, h); else ox.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  return ox.getImageData(0, 0, w, h).data;
}

export function dHash(bmp) {
  const d = pixels(bmp, 9, 8);
  const g = (i) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  let hi = 0, lo = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const bit = g(y * 9 + x) > g(y * 9 + x + 1) ? 1 : 0; const i = y * 8 + x;
    if (i < 32) hi = (hi | (bit << (31 - i))) >>> 0; else lo = (lo | (bit << (63 - i))) >>> 0;
  }
  return [hi, lo];
}

export function quality(bmp) {
  const r = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const w = Math.max(3, Math.round(bmp.width * r)), h = Math.max(3, Math.round(bmp.height * r));
  const d = pixels(bmp, w, h);
  const g = new Float32Array(w * h); let b = 0;
  for (let i = 0; i < w * h; i++) { g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; b += g[i]; }
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const l = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i]; s += l; s2 += l * l; n++; }
  const m = s / (n || 1);
  return { brightness: b / (w * h), sharpness: s2 / (n || 1) - m * m };
}

export async function readMeta(file) {
  const out = { width: 0, height: 0, taken: 0, camera: '' };
  try {
    const x = await exifr.parse(file, { pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'ExifImageWidth', 'ExifImageHeight', 'ImageWidth', 'ImageHeight'] });
    if (x) {
      const d = x.DateTimeOriginal || x.CreateDate;
      if (d instanceof Date && !isNaN(d)) out.taken = d.getTime();
      const make = (x.Make || '').trim(); let model = (x.Model || '').trim();
      if (make && model.toLowerCase().startsWith(make.toLowerCase())) model = model.slice(make.length).trim();
      out.camera = [make, model].filter(Boolean).join(' ');
      out.width = x.ExifImageWidth || x.ImageWidth || 0; out.height = x.ExifImageHeight || x.ImageHeight || 0;
    }
  } catch (_) { /* no exif */ }
  return out;
}

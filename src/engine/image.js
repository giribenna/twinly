// Image decoding helpers shared by the scanner, thumbnails and the categorizer.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const exifr = require('exifr');

sharp.cache(false);
sharp.concurrency(1);

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic', 'heif', 'avif']);
const RAW_EXT = new Set(['cr2', 'cr3', 'nef', 'arw', 'dng', 'orf', 'rw2', 'raf', 'srw', 'pef']);
const HEIC_EXT = new Set(['heic', 'heif']);

function extOf(p) { return path.extname(p).slice(1).toLowerCase(); }
function isImage(p) { const e = extOf(p); return IMAGE_EXT.has(e) || RAW_EXT.has(e); }

let heicDecode = null;
async function decodeHeic(file) {
  if (!heicDecode) heicDecode = require('heic-decode');
  const buffer = await fs.promises.readFile(file);
  const { width, height, data } = await heicDecode({ buffer });
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } });
}

// Returns a sharp pipeline for the image (auto-rotated) or null if it cannot be decoded.
async function loadImage(file) {
  const e = extOf(file);
  if (!RAW_EXT.has(e) && !HEIC_EXT.has(e)) {
    try {
      const img = sharp(file, { failOn: 'none', animated: false, limitInputPixels: 0 }).rotate();
      await img.metadata();
      return img;
    } catch (_) { /* fall through */ }
  }
  if (HEIC_EXT.has(e)) {
    try { return await decodeHeic(file); } catch (_) { /* fall through */ }
  }
  // RAW and anything else: use the embedded JPEG preview, if there is one.
  try {
    const thumb = await exifr.thumbnail(file);
    if (thumb && thumb.length) return sharp(Buffer.from(thumb)).rotate();
  } catch (_) { /* ignore */ }
  return null;
}

async function readMeta(file) {
  const out = { width: 0, height: 0, taken: 0, camera: '' };
  const e = extOf(file);
  try {
    const x = await exifr.parse(file, { pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'ExifImageWidth', 'ExifImageHeight', 'ImageWidth', 'ImageHeight'] });
    if (x) {
      const d = x.DateTimeOriginal || x.CreateDate;
      if (d instanceof Date && !isNaN(d)) out.taken = d.getTime();
      const make = (x.Make || '').trim(); let model = (x.Model || '').trim();
      if (make && model.toLowerCase().startsWith(make.toLowerCase())) model = model.slice(make.length).trim();
      out.camera = [make, model].filter(Boolean).join(' ');
      out.width = x.ExifImageWidth || x.ImageWidth || 0;
      out.height = x.ExifImageHeight || x.ImageHeight || 0;
    }
  } catch (_) { /* no exif */ }
  if ((!out.width || !out.height) && !RAW_EXT.has(e) && !HEIC_EXT.has(e)) {
    try { const m = await sharp(file, { failOn: 'none' }).metadata(); out.width = m.width || 0; out.height = m.height || 0; } catch (_) { /* ignore */ }
  }
  return out;
}

// 64-bit difference hash, returned as two uint32 halves.
async function dHash(img) {
  const { data } = await img.clone().greyscale().resize(9, 8, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
  let hi = 0, lo = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const bit = data[y * 9 + x] > data[y * 9 + x + 1] ? 1 : 0;
      const i = y * 8 + x;
      if (i < 32) hi = (hi | (bit << (31 - i))) >>> 0; else lo = (lo | (bit << (63 - i))) >>> 0;
    }
  }
  return [hi, lo];
}

// Sharpness (variance of Laplacian) and brightness on a small greyscale copy.
async function quality(img) {
  const { data, info } = await img.clone().greyscale().resize(512, 512, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let s = 0, s2 = 0, n = 0, b = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; const l = data[i - 1] + data[i + 1] + data[i - w] + data[i + w] - 4 * data[i];
    s += l; s2 += l * l; n++;
  }
  for (let i = 0; i < data.length; i++) b += data[i];
  const m = s / (n || 1);
  return { brightness: b / data.length, sharpness: s2 / (n || 1) - m * m };
}

module.exports = { IMAGE_EXT, RAW_EXT, extOf, isImage, loadImage, readMeta, dHash, quality };

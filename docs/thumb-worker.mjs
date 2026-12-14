// Makes JPEG thumbnails off the main thread.
import { decode } from './img.mjs';

self.onmessage = async (e) => {
  const { id, handle, w } = e.data;
  try {
    const bmp = await decode(await handle.getFile());
    if (!bmp) return postMessage({ id, blob: null });
    const r = Math.min(1, w / Math.max(bmp.width, bmp.height));
    const cw = Math.max(1, Math.round(bmp.width * r)), ch = Math.max(1, Math.round(bmp.height * r));
    // step down in halves for a smooth result
    let src = bmp, sw = bmp.width, sh = bmp.height;
    while (sw / 2 > cw * 1.5) { const c = new OffscreenCanvas(Math.round(sw / 2), Math.round(sh / 2)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
    const out = new OffscreenCanvas(cw, ch); const ox = out.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, cw, ch); ox.imageSmoothingQuality = 'high'; ox.drawImage(src, 0, 0, cw, ch);
    bmp.close();
    postMessage({ id, blob: await out.convertToBlob({ type: 'image/jpeg', quality: 0.8 }) });
  } catch (_) { postMessage({ id, blob: null }); }
};

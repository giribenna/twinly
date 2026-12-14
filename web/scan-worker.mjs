// Browser scan worker: walks picked folders, finds exact / visually similar / same-name duplicates.
import { extOf, isImage, decode, dHash, readMeta } from './img.mjs';

const TYPES = {
  photos: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic', 'heif', 'avif'],
  raw: ['cr2', 'cr3', 'nef', 'arw', 'dng', 'orf', 'rw2', 'raf', 'srw', 'pef'],
  videos: ['mp4', 'mov', 'avi', 'mkv', 'wmv', 'm4v', '3gp', 'webm', 'mts', 'mpg', 'mpeg'],
  documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'md', 'pages', 'key', 'numbers'],
  music: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'wma', 'opus', 'aiff']
};
const SKIP_DIRS = new Set(['$recycle.bin', 'system volume information', '.twinlybin', 'node_modules', '.git']);

let opts, roots, names;
let paused = false, resume = null;
const gate = () => (paused ? new Promise((r) => { resume = r; }) : null);
let last = 0;
const progress = (p, force) => { const n = Date.now(); if (!force && n - last < 150) return; last = n; postMessage({ type: 'progress', ...p }); };

self.onmessage = (e) => {
  const m = e.data;
  if (m === 'pause') paused = true;
  else if (m === 'resume') { paused = false; if (resume) { resume(); resume = null; } }
  else if (m.cmd === 'start') { opts = m.opts; roots = m.roots; names = m.names; main().catch((err) => postMessage({ type: 'error', message: String(err && err.stack || err) })); }
};

async function walk() {
  let allow = null;
  if (opts.types && !opts.types.includes('everything')) { allow = new Set(); opts.types.forEach((t) => (TYPES[t] || []).forEach((x) => allow.add(x))); }
  const files = [], handles = [];
  for (let ri = 0; ri < roots.length; ri++) {
    const stack = [[roots[ri], names[ri]]];
    while (stack.length) {
      const g = gate(); if (g) await g;
      const [dir, path] = stack.pop();
      try {
        for await (const [name, h] of dir.entries()) {
          if (opts.skipHidden && (name.startsWith('.') || name.startsWith('~$') || name === 'desktop.ini' || name === 'Thumbs.db')) continue;
          if (h.kind === 'directory') { if (opts.includeSub && !SKIP_DIRS.has(name.toLowerCase())) stack.push([h, path + '/' + name]); continue; }
          if (allow && !allow.has(extOf(name))) continue;
          let f; try { f = await h.getFile(); } catch (_) { continue; }
          if (!f.size || f.size < (opts.minSize || 0)) continue;
          files.push({ p: path + '/' + name, n: name, s: f.size, m: f.lastModified, r: ri, img: isImage(name) });
          handles.push(h);
          if (files.length % 50 === 0) progress({ stage: 'index', done: files.length, total: 0, current: path + '/' + name });
        }
      } catch (_) { /* unreadable */ }
    }
  }
  progress({ stage: 'index', done: files.length, total: files.length, current: '' }, true);
  return { files, handles };
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hashPart(file) {
  const parts = [file.slice(0, 65536)]; if (file.size > 131072) parts.push(file.slice(file.size - 65536));
  return hex(await crypto.subtle.digest('SHA-1', await new Blob(parts).arrayBuffer()));
}
async function hashFull(file) {
  if (file.size <= 256 * 1024 * 1024) return hex(await crypto.subtle.digest('SHA-1', await file.arrayBuffer()));
  // very large files: hash 64 evenly spaced 1 MB samples
  const parts = []; const step = Math.floor((file.size - 1048576) / 63);
  for (let i = 0; i < 64; i++) parts.push(file.slice(i * step, i * step + 1048576));
  return hex(await crypto.subtle.digest('SHA-1', await new Blob(parts).arrayBuffer()));
}
async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const g = gate(); if (g) await g; const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: n }, run));
}
function makeUF(n) {
  const p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i;
  const find = (x) => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
  return { find, union: (a, b) => { a = find(a); b = find(b); if (a !== b) p[b] = a; } };
}
function pop32(v) { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }

async function main() {
  const t0 = Date.now();
  const { files, handles } = await walk();
  const found = { groups: 0, files: 0, bytes: 0 }, samples = [];
  const uf = makeUF(files.length), groupsOut = [];
  const fileOf = (i) => handles[i].getFile();

  if (opts.method === 'name') {
    const by = new Map();
    files.forEach((f, i) => { const k = f.n.toLowerCase() + '|' + f.s; if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
    for (const ids of by.values()) if (ids.length > 1) groupsOut.push({ kind: 'Name', files: ids });
  } else {
    const bySize = new Map();
    files.forEach((f, i) => { if (!bySize.has(f.s)) bySize.set(f.s, []); bySize.get(f.s).push(i); });
    const cand = []; for (const ids of bySize.values()) if (ids.length > 1) cand.push(...ids);
    let done = 0;
    await pool(cand, 4, async (i) => {
      try { files[i].ph = await hashPart(await fileOf(i)); } catch (_) { files[i].ph = null; }
      done++; progress({ stage: 'exact', done, total: cand.length * 2, current: files[i].p, found, samples });
    });
    const part = new Map();
    for (const i of cand) { const f = files[i]; if (!f.ph) continue; const k = f.s + '|' + f.ph; if (!part.has(k)) part.set(k, []); part.get(k).push(i); }
    const full = []; for (const ids of part.values()) if (ids.length > 1) full.push(...ids);
    done = cand.length * 2 - full.length;
    await pool(full, 2, async (i) => {
      const f = files[i];
      try { f.h = f.s <= 131072 ? f.ph : await hashFull(await fileOf(i)); } catch (_) { f.h = null; }
      done++; progress({ stage: 'exact', done, total: cand.length * 2, current: f.p, found, samples });
    });
    const byHash = new Map();
    for (const i of full) { const f = files[i]; if (!f.h) continue; const k = f.s + '|' + f.h; if (!byHash.has(k)) byHash.set(k, []); byHash.get(k).push(i); }
    for (const ids of byHash.values()) {
      if (ids.length < 2) continue;
      for (let j = 1; j < ids.length; j++) uf.union(ids[0], ids[j]);
      found.groups++; found.files += ids.length - 1; found.bytes += files[ids[0]].s * (ids.length - 1);
      if (samples.length < 8 && files[ids[0]].img) samples.push({ p: files[ids[0]].p, n: ids.length });
    }
    progress({ stage: 'exact', done: 1, total: 1, current: '', found, samples }, true);

    if (opts.method === 'visual') {
      const imgs = []; files.forEach((f, i) => { if (f.img) imgs.push(i); });
      const hi = new Uint32Array(imgs.length), lo = new Uint32Array(imgs.length), ok = new Uint8Array(imgs.length);
      const cache = new Map(); let vd = 0;
      await pool(imgs, Math.min(4, navigator.hardwareConcurrency || 4), async (fi, k) => {
        const f = files[fi];
        try {
          const key = f.h ? f.s + '|' + f.h : null;
          let hv = key && cache.get(key);
          if (!hv) {
            const bmp = await decode(await fileOf(fi));
            if (bmp) { hv = dHash(bmp); f.w = bmp.width; f.ht = bmp.height; bmp.close(); if (key) cache.set(key, hv); }
          }
          if (hv) { hi[k] = hv[0]; lo[k] = hv[1]; ok[k] = 1; f.dh = hv; }
        } catch (_) { /* undecodable */ }
        vd++; progress({ stage: 'visual', done: vd, total: imgs.length, current: f.p, found, samples });
      });
      const maxDist = Math.max(1, Math.round(((100 - (opts.similarity || 92)) / 100) * 64));
      const n = imgs.length;
      for (let a = 0; a < n; a++) {
        if (!ok[a]) continue;
        const ha = hi[a], la = lo[a];
        for (let b = a + 1; b < n; b++) { if (ok[b] && pop32(ha ^ hi[b]) + pop32(la ^ lo[b]) <= maxDist) uf.union(imgs[a], imgs[b]); }
        if (a % 200 === 0) { const g = gate(); if (g) await g; progress({ stage: 'group', done: a, total: n, current: '', found, samples }); }
      }
    }
    const comp = new Map();
    files.forEach((f, i) => { const r = uf.find(i); if (!comp.has(r)) comp.set(r, []); comp.get(r).push(i); });
    for (const ids of comp.values()) {
      if (ids.length < 2) continue;
      const h0 = files[ids[0]].h;
      const exact = h0 && ids.every((i) => files[i].h === h0 && files[i].s === files[ids[0]].s);
      groupsOut.push({ kind: exact ? 'Exact' : 'Similar', files: ids });
    }
  }

  const need = []; groupsOut.forEach((g) => g.files.forEach((i) => { if (files[i].img) need.push(i); }));
  let md = 0;
  await pool(need, 4, async (i) => {
    const f = files[i];
    try {
      const m = await readMeta(await fileOf(i)); f.t = m.taken; f.cam = m.camera;
      if (!f.w) { f.w = m.width; f.ht = m.height; }
      if (!f.w) { const b = await decode(await fileOf(i)); if (b) { f.w = b.width; f.ht = b.height; b.close(); } }
    } catch (_) { /* ignore */ }
    md++; progress({ stage: 'group', done: md, total: need.length, current: f.p, found, samples });
  });

  const out = files.map((f) => ({ p: f.p, n: f.n, s: f.s, m: f.m, r: f.r, img: f.img, w: f.w || 0, ht: f.ht || 0, t: f.t || 0, cam: f.cam || '', dh: f.dh || null, h: f.h || null }));
  groupsOut.sort((a, b) => files[b.files[0]].s * (b.files.length - 1) - files[a.files[0]].s * (a.files.length - 1));
  postMessage({ type: 'result', files: out, handles, groups: groupsOut.map((g, id) => ({ id, ...g })), ms: Date.now() - t0 });
}

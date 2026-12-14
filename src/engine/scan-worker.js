// Runs in a worker thread: walks folders, finds exact / visually similar / same-name duplicates.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { extOf, isImage, loadImage, readMeta, dHash } = require('./image');

const { TYPES } = require('./types');
const SKIP_DIRS = new Set(['$recycle.bin', 'system volume information', '.twinlybin', 'windows', 'program files', 'program files (x86)', 'programdata', 'node_modules', '.git']);

const opts = workerData;
let paused = false; let resume = null;
parentPort.on('message', (m) => {
  if (m === 'pause') paused = true;
  if (m === 'resume') { paused = false; if (resume) { resume(); resume = null; } }
});
const gate = () => (paused ? new Promise((r) => { resume = r; }) : null);

let lastSent = 0;
function progress(p, force) {
  const now = Date.now();
  if (!force && now - lastSent < 120) return;
  lastSent = now;
  parentPort.postMessage({ type: 'progress', ...p });
}

function allowedExt() {
  if (!opts.types || opts.types.includes('everything')) return null;
  const s = new Set();
  for (const t of opts.types) (TYPES[t] || []).forEach((e) => s.add(e));
  return s;
}

async function walk(roots) {
  const allow = allowedExt();
  const files = [];
  const minSize = opts.minSize || 0;
  for (let ri = 0; ri < roots.length; ri++) {
    const stack = [roots[ri]];
    while (stack.length) {
      const g = gate(); if (g) await g;
      const dir = stack.pop();
      let dh;
      try { dh = await fs.promises.opendir(dir); } catch (_) { continue; }
      try {
        for await (const ent of dh) {
          const name = ent.name;
          if (opts.skipHidden && (name.startsWith('.') || name.startsWith('~$') || name === 'desktop.ini' || name === 'Thumbs.db')) continue;
          const full = path.join(dir, name);
          if (ent.isDirectory()) {
            if (SKIP_DIRS.has(name.toLowerCase())) continue;
            if (opts.includeSub) stack.push(full);
          } else if (ent.isFile()) {
            const e = extOf(name);
            if (allow && !allow.has(e)) continue;
            let st; try { st = await fs.promises.stat(full); } catch (_) { continue; }
            if (st.size < minSize || st.size === 0) continue;
            files.push({ p: full, n: name, s: st.size, m: st.mtimeMs, r: ri, img: isImage(full) });
            if (files.length % 50 === 0) progress({ stage: 'index', done: files.length, total: 0, current: full });
          }
        }
      } catch (_) { /* unreadable dir */ }
    }
  }
  progress({ stage: 'index', done: files.length, total: files.length, current: '' }, true);
  return files;
}

async function hashPart(file, size) {
  const fd = await fs.promises.open(file, 'r');
  try {
    const n = Math.min(65536, size);
    const a = Buffer.alloc(n);
    await fd.read(a, 0, n, 0);
    const h = crypto.createHash('sha1').update(a);
    if (size > 131072) { const b = Buffer.alloc(65536); await fd.read(b, 0, 65536, size - 65536); h.update(b); }
    return h.digest('hex');
  } finally { await fd.close(); }
}
function hashFull(file) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file, { highWaterMark: 1 << 20 }).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const g = gate(); if (g) await g; const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: n }, run));
}

// Union-find
function makeUF(n) {
  const p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i;
  const find = (x) => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
  return { find, union: (a, b) => { a = find(a); b = find(b); if (a !== b) p[b] = a; } };
}
function pop32(v) { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }

async function main() {
  const t0 = Date.now();
  const files = await walk(opts.folders);
  const found = { groups: 0, files: 0, bytes: 0 };
  const samples = [];
  const method = opts.method;
  const uf = makeUF(files.length);
  const groupsOut = [];

  if (method === 'name') {
    const by = new Map();
    files.forEach((f, i) => { const k = f.n.toLowerCase() + '|' + f.s; if (!by.has(k)) by.set(k, []); by.get(k).push(i); });
    for (const ids of by.values()) if (ids.length > 1) groupsOut.push({ kind: 'Name', files: ids });
  } else {
    // ---- exact copies: size → partial hash → full hash
    const bySize = new Map();
    files.forEach((f, i) => { if (!bySize.has(f.s)) bySize.set(f.s, []); bySize.get(f.s).push(i); });
    const cand = []; for (const ids of bySize.values()) if (ids.length > 1) cand.push(...ids);
    let done = 0;
    const part = new Map();
    await pool(cand, 4, async (i) => {
      try { files[i].ph = await hashPart(files[i].p, files[i].s); } catch (_) { files[i].ph = null; }
      done++; progress({ stage: 'exact', done, total: cand.length * 2, current: files[i].p, found, samples });
    });
    for (const i of cand) { const f = files[i]; if (!f.ph) continue; const k = f.s + '|' + f.ph; if (!part.has(k)) part.set(k, []); part.get(k).push(i); }
    const full = []; for (const ids of part.values()) if (ids.length > 1) full.push(...ids);
    done = cand.length * 2 - full.length;
    await pool(full, 2, async (i) => {
      const f = files[i];
      try { f.h = f.s <= 131072 ? f.ph : await hashFull(f.p); } catch (_) { f.h = null; }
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

    // ---- visually similar photos
    if (method === 'visual') {
      const imgs = []; files.forEach((f, i) => { if (f.img) imgs.push(i); });
      const hi = new Uint32Array(imgs.length), lo = new Uint32Array(imgs.length), ok = new Uint8Array(imgs.length);
      const hashCache = new Map(); // identical files share one hash
      let vd = 0;
      const workers = Math.max(2, Math.min(6, os.cpus().length));
      await pool(imgs, workers, async (fi, k) => {
        const f = files[fi];
        try {
          const key = f.h ? f.s + '|' + f.h : null;
          let hv = key && hashCache.get(key);
          if (!hv) {
            const img = await loadImage(f.p);
            if (img) { hv = await dHash(img); if (key) hashCache.set(key, hv); }
          }
          if (hv) { hi[k] = hv[0]; lo[k] = hv[1]; ok[k] = 1; f.dh = hv; }
        } catch (_) { /* undecodable */ }
        vd++; progress({ stage: 'visual', done: vd, total: imgs.length, current: f.p, found, samples });
      });
      const maxDist = Math.max(1, Math.round(((100 - (opts.similarity || 92)) / 100) * 64));
      // Compare all pairs (fast popcount on typed arrays).
      const n = imgs.length;
      for (let a = 0; a < n; a++) {
        if (!ok[a]) continue;
        const ha = hi[a], la = lo[a];
        for (let b = a + 1; b < n; b++) {
          if (!ok[b]) continue;
          const d = pop32(ha ^ hi[b]) + pop32(la ^ lo[b]);
          if (d <= maxDist) uf.union(imgs[a], imgs[b]);
        }
        if (a % 200 === 0) { const g = gate(); if (g) await g; progress({ stage: 'group', done: a, total: n, current: '', found, samples }); }
      }
    }
    const comp = new Map();
    files.forEach((f, i) => { const r = uf.find(i); if (!comp.has(r)) comp.set(r, []); comp.get(r).push(i); });
    for (const uniq of comp.values()) {
      if (uniq.length < 2) continue;
      const h0 = files[uniq[0]].h;
      const exact = h0 && uniq.every((i) => files[i].h === h0 && files[i].s === files[uniq[0]].s);
      groupsOut.push({ kind: exact ? 'Exact' : 'Similar', files: uniq });
    }
  }

  // Metadata for files that are in groups (resolution, date, camera) for the keep rules.
  const need = []; groupsOut.forEach((g) => g.files.forEach((i) => { if (files[i].img) need.push(i); }));
  let md = 0;
  await pool(need, 4, async (i) => {
    const f = files[i];
    try { const m = await readMeta(f.p); f.w = m.width; f.ht = m.height; f.t = m.taken; f.cam = m.camera; } catch (_) { /* ignore */ }
    md++; progress({ stage: 'group', done: md, total: need.length, current: f.p, found, samples });
  });

  const out = files.map((f) => ({ p: f.p, n: f.n, s: f.s, m: f.m, r: f.r, img: f.img, w: f.w || 0, ht: f.ht || 0, t: f.t || 0, cam: f.cam || '', dh: f.dh || null, h: f.h || null }));
  groupsOut.sort((a, b) => files[b.files[0]].s * (b.files.length - 1) - files[a.files[0]].s * (a.files.length - 1));
  parentPort.postMessage({ type: 'result', files: out, groups: groupsOut.map((g, id) => ({ id, ...g })), ms: Date.now() - t0 });
}

main().catch((e) => parentPort.postMessage({ type: 'error', message: String(e && e.stack || e) }));

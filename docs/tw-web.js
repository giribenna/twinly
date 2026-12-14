/* Browser implementation of the window.tw API used by app.js (Chrome / Edge, File System Access API). */
'use strict';
(function () {
  const supported = 'showDirectoryPicker' in window && 'OffscreenCanvas' in window;
  const roots = new Map();     // display name → FileSystemDirectoryHandle (scan folders)
  const dests = new Map();     // display name → FileSystemDirectoryHandle (destinations)
  const fileH = new Map();     // path → FileSystemFileHandle
  const L = { scan: [], cat: [], op: [] };
  const emit = (ch, m) => L[ch].forEach((f) => { try { f(m); } catch (e) { console.error(e); } });
  let scanW = null, catW = null, lastOpts = null;

  // ---------- IndexedDB (history entries, with folder handles so undo works later)
  const db = new Promise((res, rej) => {
    const r = indexedDB.open('twinly', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('history', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const store = async (mode) => (await db).transaction('history', mode).objectStore('history');
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const hAll = async () => (await req((await store('readonly')).getAll())).sort((a, b) => b.at - a.at);
  const hGet = async (id) => req((await store('readonly')).get(id));
  const hPut = async (e) => req((await store('readwrite')).put(e));

  // ---------- helpers
  function uniqueName(map, name) { if (!map.has(name)) return name; for (let i = 2; ; i++) { const n = `${name} (${i})`; if (!map.has(n)) return n; } }
  async function allow(h) {
    const o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    try { return (await h.requestPermission(o)) === 'granted'; } catch (_) { return false; }
  }
  const split = (p) => { const parts = p.split('/'); return { root: parts[0], dirs: parts.slice(1, -1), name: parts[parts.length - 1] }; };
  async function dirAt(base, dirs, create) { let d = base; for (const s of dirs) d = await d.getDirectoryHandle(s, { create }); return d; }
  async function exists(dir, name) { try { await dir.getFileHandle(name); return true; } catch (_) { return false; } }
  async function freeName(dir, name) {
    if (!(await exists(dir, name))) return name;
    const i = name.lastIndexOf('.'); const b = i > 0 ? name.slice(0, i) : name, x = i > 0 ? name.slice(i) : '';
    for (let k = 2; ; k++) { const n = `${b} (${k})${x}`; if (!(await exists(dir, n))) return n; }
  }
  // Move a file handle into destDir under name. Uses native move when the browser supports it, else copy + delete.
  async function moveFile(fh, srcDir, destDir, name) {
    if (fh.move) { try { await fh.move(destDir, name); return fh; } catch (_) { /* fall back */ } }
    const nh = await copyFile(fh, destDir, name);
    await srcDir.removeEntry(fh.name);
    return nh;
  }
  async function copyFile(fh, destDir, name) {
    const file = await fh.getFile();
    const nh = await destDir.getFileHandle(name, { create: true });
    const w = await nh.createWritable();
    await file.stream().pipeTo(w);
    return nh;
  }

  // ---------- thumbnails (served to the page through the service worker)
  const thumbW = [0, 1].map(() => new Worker('thumb-worker.mjs', { type: 'module' }));
  const thumbCache = new Map(); let tid = 0; const twait = new Map(); let rr = 0;
  thumbW.forEach((w) => { w.onmessage = (e) => { const f = twait.get(e.data.id); if (f) { twait.delete(e.data.id); f(e.data.blob); } }; });
  function makeThumb(p, w) {
    const key = w + '|' + p;
    if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
    const h = fileH.get(p); if (!h) return Promise.resolve(null);
    const id = ++tid;
    return new Promise((res) => { twait.set(id, res); thumbW[rr++ % thumbW.length].postMessage({ id, handle: h, w }); }).then((b) => {
      if (b) { thumbCache.set(key, b); if (thumbCache.size > 500) thumbCache.delete(thumbCache.keys().next().value); }
      return b;
    });
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'thumb') makeThumb(e.data.p, e.data.w).then((b) => e.ports[0].postMessage(b));
    });
  }

  // ---------- categorize
  const pending = new Map(); let sid = 0;
  function startCategorize(files) {
    const items = []; files.forEach((f) => { if (f.img && fileH.has(f.p)) items.push({ p: f.p, handle: fileH.get(f.p) }); });
    if (!items.length) return;
    catW = new Worker('cat-worker.mjs', { type: 'module' });
    catW.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'search') { const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m.results); } return; }
      emit('cat', m);
    };
    catW.onerror = (e) => emit('cat', { type: 'error', message: e.message || 'Sorting failed to start' });
    emit('cat', { type: 'start', total: items.length });
    catW.postMessage({ cmd: 'start', items });
  }

  // ---------- consolidate layout (same rules as the desktop app)
  const MONTHS = ['01 January', '02 February', '03 March', '04 April', '05 May', '06 June', '07 July', '08 August', '09 September', '10 October', '11 November', '12 December'];
  const TYPEF = [['Photos', /\.(jpe?g|png|gif|bmp|webp|tiff?|heic|heif|avif)$/i], ['RAW', /\.(cr2|cr3|nef|arw|dng|orf|rw2|raf|srw|pef)$/i], ['Videos', /\.(mp4|mov|avi|mkv|wmv|m4v|3gp|webm|mts|mpe?g)$/i], ['Music', /\.(mp3|wav|flac|aac|m4a|ogg|wma|opus|aiff)$/i], ['Documents', /\.(pdf|docx?|xlsx?|pptx?|txt|rtf|odt|ods|odp|csv|md)$/i]];
  const typeOf = (p) => (TYPEF.find(([, r]) => r.test(p)) || ['Other'])[0];
  const safe = (s) => String(s).replace(/[<>:"/\\|?*]/g, '-').trim() || 'Other';
  const pad = (n) => String(n).padStart(2, '0');
  function subdirs(f, mode) {
    const d = new Date(f.t || f.m);
    if (mode === 'ym') return [String(d.getFullYear()), MONTHS[d.getMonth()]];
    if (mode === 'y') return [String(d.getFullYear())];
    if (mode === 'orig') return split(f.p).root ? [split(f.p).root, ...split(f.p).dirs] : [];
    if (mode === 'type') return [typeOf(f.p)];
    return [safe(f.cat || typeOf(f.p))];
  }

  window.tw = {
    isWeb: true,
    supported,
    thumbBase: new URL('__thumb', location.href).href,
    defaults: async () => ({ library: '' }),
    pickFolders: async () => {
      try {
        const h = await window.showDirectoryPicker({ id: 'twinly-scan', mode: 'readwrite' });
        const name = uniqueName(roots, h.name); roots.set(name, h); return [name];
      } catch (_) { return null; }
    },
    pickFolder: async () => {
      try {
        const h = await window.showDirectoryPicker({ id: 'twinly-dest', mode: 'readwrite' });
        const name = uniqueName(dests, h.name); dests.set(name, h); return name;
      } catch (_) { return null; }
    },
    fromDrop: async (dt) => {
      const hs = await Promise.all([...dt.items].filter((i) => i.kind === 'file' && i.getAsFileSystemHandle).map((i) => i.getAsFileSystemHandle()));
      const out = [];
      for (const h of hs) if (h && h.kind === 'directory') { const n = uniqueName(roots, h.name); roots.set(n, h); out.push(n); }
      return out;
    },
    addRootHandle: (h) => { const n = uniqueName(roots, h.name); roots.set(n, h); return n; }, // used by tests
    countFolder: async (name, o) => {
      const h = roots.get(name); if (!h) return null;
      let allowExt = null;
      const T = { photos: 'jpg jpeg png gif bmp webp tif tiff heic heif avif', raw: 'cr2 cr3 nef arw dng orf rw2 raf srw pef', videos: 'mp4 mov avi mkv wmv m4v 3gp webm mts mpg mpeg', documents: 'pdf doc docx xls xlsx ppt pptx txt rtf odt ods odp csv md', music: 'mp3 wav flac aac m4a ogg wma opus aiff' };
      if (o.types && !o.types.includes('everything')) { allowExt = new Set(); o.types.forEach((t) => (T[t] || '').split(' ').forEach((x) => allowExt.add(x))); }
      let files = 0, bytes = 0; const stack = [h];
      while (stack.length) {
        const d = stack.pop();
        try {
          for await (const [n, c] of d.entries()) {
            if (c.kind === 'directory') { if (o.includeSub && !/^(\$recycle\.bin|system volume information|\.twinlybin)$/i.test(n)) stack.push(c); continue; }
            const e = n.includes('.') ? n.split('.').pop().toLowerCase() : '';
            if (allowExt && !allowExt.has(e)) continue;
            try { bytes += (await c.getFile()).size; files++; } catch (_) { /* skip */ }
          }
        } catch (_) { /* unreadable */ }
      }
      return { files, bytes };
    },
    driveInfo: async () => null,

    scanStart: async (o) => {
      if (scanW) scanW.terminate(); if (catW) catW.terminate(); scanW = catW = null;
      lastOpts = o; fileH.clear(); thumbCache.clear();
      const hs = o.folders.map((n) => roots.get(n));
      for (const h of hs) await allow(h);
      const w = new Worker('scan-worker.mjs', { type: 'module' }); scanW = w;
      w.onmessage = (e) => {
        if (w !== scanW) return;
        const m = e.data;
        if (m.type === 'result') {
          m.files.forEach((f, i) => fileH.set(f.p, m.handles[i]));
          delete m.handles; scanW = null; w.terminate();
          emit('scan', m);
          if (o.categorize) startCategorize(m.files);
        } else emit('scan', m);
      };
      w.onerror = (e) => emit('scan', { type: 'error', message: e.message || 'Scan failed to start' });
      w.postMessage({ cmd: 'start', opts: o, roots: hs, names: o.folders });
    },
    scanPause: async () => scanW && scanW.postMessage('pause'),
    scanResume: async () => scanW && scanW.postMessage('resume'),
    scanCancel: async () => { if (scanW) scanW.terminate(); if (catW) catW.terminate(); scanW = catW = null; },

    remove: async (list, o) => {
      const id = String(Date.now()); const items = []; const usedRoots = {};
      let bytes = 0, done = 0, failed = 0;
      const dest = o.mode === 'folder' ? dests.get(o.folder) : null;
      for (const f of list) {
        try {
          const { root, dirs, name } = split(f.p);
          const rh = roots.get(root); const fh = fileH.get(f.p);
          const src = await dirAt(rh, dirs, false);
          let to, target;
          if (dest) { target = dest; to = await freeName(dest, name); }
          else { target = await dirAt(rh, ['.TwinlyBin', id, ...dirs], true); to = name; }
          const nh = await moveFile(fh, src, target, to);
          fileH.delete(f.p);
          items.push({ from: f.p, root, to: dest ? [to] : ['.TwinlyBin', id, ...dirs, to], size: f.s, handle: nh });
          usedRoots[root] = rh; bytes += f.s;
        } catch (e) { failed++; console.warn('move failed', f.p, e); }
        done++; emit('op', { done, total: list.length, current: f.p });
      }
      await hPut({ id, at: Date.now(), title: o.title || 'Cleanup', kind: o.mode, count: items.length, bytes, items, roots: usedRoots, dest: dest || null, restored: false, purged: false });
      return { id, count: items.length, bytes, failed };
    },
    restore: async (id) => {
      const e = await hGet(id); if (!e || e.restored || e.purged) return { count: 0 };
      let count = 0;
      for (const rh of Object.values(e.roots)) await allow(rh);
      if (e.dest) await allow(e.dest);
      for (const it of e.items) {
        try {
          const rh = e.roots[it.root]; const { dirs, name } = split(it.from);
          const holder = e.kind === 'folder' ? e.dest : await dirAt(rh, it.to.slice(0, -1), false);
          const fh = await holder.getFileHandle(it.to[it.to.length - 1]);
          const back = await dirAt(rh, dirs, true);
          const nh = await moveFile(fh, holder, back, await freeName(back, name));
          fileH.set(it.from, nh); count++;
        } catch (err) { console.warn('restore failed', it.from, err); }
      }
      if (e.kind !== 'folder') for (const rh of Object.values(e.roots)) { try { const b = await rh.getDirectoryHandle('.TwinlyBin'); await b.removeEntry(id, { recursive: true }); } catch (_) { /* leave it */ } }
      e.restored = true; await hPut(e); return { count };
    },
    purge: async (id) => {
      const e = await hGet(id); if (!e || e.restored || e.purged || e.kind !== 'bin') return { count: 0 };
      for (const rh of Object.values(e.roots)) { try { await allow(rh); const b = await rh.getDirectoryHandle('.TwinlyBin'); await b.removeEntry(id, { recursive: true }); } catch (_) { /* gone */ } }
      e.purged = true; await hPut(e); return { count: e.count };
    },
    history: async () => (await hAll()).map((e) => ({ id: e.id, at: e.at, title: e.title, kind: e.kind, count: e.count, bytes: e.bytes, restored: e.restored, purged: e.purged, expires: e.at + 30 * 864e5 })),

    consolidate: async (items, o) => {
      const dest = dests.get(o.dest); if (!dest) return { count: 0, bytes: 0, failed: items.length };
      await allow(dest);
      let done = 0, bytes = 0, failed = 0;
      for (const f of items) {
        try {
          const fh = fileH.get(f.p);
          const target = await dirAt(dest, subdirs(f, o.mode).map(safe), true);
          let name = split(f.p).name;
          if (o.rename && f.t) { const d = new Date(f.t); const x = name.includes('.') ? '.' + name.split('.').pop().toLowerCase() : ''; name = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${x}`; }
          name = await freeName(target, name);
          if (o.move) { const { root, dirs } = split(f.p); const src = await dirAt(roots.get(root), dirs, false); fileH.set(f.p, await moveFile(fh, src, target, name)); }
          else await copyFile(fh, target, name);
          bytes += f.s;
        } catch (e) { failed++; console.warn('consolidate failed', f.p, e); }
        done++; emit('op', { done, total: items.length, current: f.p });
      }
      return { count: done - failed, bytes, failed };
    },
    search: (q) => new Promise((res) => {
      if (!catW) return res([]);
      const id = ++sid; pending.set(id, res); catW.postMessage({ cmd: 'search', q, id });
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); res([]); } }, 60000);
    }),
    showInFolder: async (p) => window.tw.openPath(p),
    openPath: async (p) => { const h = fileH.get(p); if (!h) return; const url = URL.createObjectURL(await h.getFile()); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); },
    pathForFile: () => null,
    onScan: (cb) => L.scan.push(cb),
    onCat: (cb) => L.cat.push(cb),
    onOp: (cb) => L.op.push(cb)
  };
})();

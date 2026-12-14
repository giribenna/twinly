// File operations: safe bin (restorable), restore, empty, consolidate. Runs in the main process.
const fs = require('fs');
const path = require('path');

const KEEP_DAYS = 30;
let HIST_FILE = null;
let FALLBACK_BIN = null;

function init(userData) {
  HIST_FILE = path.join(userData, 'history.json');
  FALLBACK_BIN = path.join(userData, 'TwinlyBin');
}
function loadHistory() { try { return JSON.parse(fs.readFileSync(HIST_FILE, 'utf8')); } catch (_) { return []; } }
function saveHistory(h) { fs.mkdirSync(path.dirname(HIST_FILE), { recursive: true }); fs.writeFileSync(HIST_FILE, JSON.stringify(h)); }

async function exists(p) { try { await fs.promises.access(p); return true; } catch (_) { return false; } }
async function uniquePath(p) {
  if (!(await exists(p))) return p;
  const dir = path.dirname(p), ext = path.extname(p), base = path.basename(p, ext);
  for (let i = 2; ; i++) { const q = path.join(dir, `${base} (${i})${ext}`); if (!(await exists(q))) return q; }
}
async function moveFile(src, dst) {
  await fs.promises.mkdir(path.dirname(dst), { recursive: true });
  try { await fs.promises.rename(src, dst); } catch (e) {
    if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;
    await fs.promises.copyFile(src, dst); await fs.promises.unlink(src);
  }
}

const binRoots = new Map();
async function binRootFor(file) {
  const root = path.parse(file).root;
  if (binRoots.has(root)) return binRoots.get(root);
  let dir = path.join(root, '.TwinlyBin');
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    const probe = path.join(dir, '.probe'); await fs.promises.writeFile(probe, ''); await fs.promises.unlink(probe);
    if (process.platform === 'win32') { try { require('child_process').execFile('attrib', ['+h', dir]); } catch (_) { /* cosmetic */ } }
  } catch (_) { dir = FALLBACK_BIN; await fs.promises.mkdir(dir, { recursive: true }); }
  binRoots.set(root, dir);
  return dir;
}
function relFromRoot(file) { const r = path.parse(file).root; return file.slice(r.length).replace(/:/g, ''); }

// mode 'bin' → hidden restorable bin on the same drive; mode 'folder' → a folder the user picked.
async function removeFiles(list, { mode, folder, title }, onProgress) {
  const id = String(Date.now());
  const items = [];
  let bytes = 0, done = 0, failed = 0;
  for (const f of list) {
    try {
      let dst;
      if (mode === 'folder') dst = await uniquePath(path.join(folder, path.basename(f.p)));
      else dst = path.join(await binRootFor(f.p), id, relFromRoot(f.p));
      await moveFile(f.p, dst);
      items.push({ from: f.p, to: dst, size: f.s });
      bytes += f.s;
    } catch (_) { failed++; }
    done++; onProgress && onProgress({ done, total: list.length });
  }
  const entry = { id, at: Date.now(), title: title || 'Cleanup', kind: mode, count: items.length, bytes, items, restored: false, purged: false };
  const h = loadHistory(); h.unshift(entry); saveHistory(h);
  return { id, count: items.length, bytes, failed };
}

async function restore(id) {
  const h = loadHistory(); const e = h.find((x) => x.id === id);
  if (!e || e.restored || e.purged) return { count: 0 };
  let count = 0;
  for (const it of e.items) {
    try { const dst = (await exists(it.from)) ? await uniquePath(it.from) : it.from; await moveFile(it.to, dst); count++; } catch (_) { /* skip */ }
  }
  e.restored = true; saveHistory(h);
  return { count };
}
async function purge(id) {
  const h = loadHistory(); const e = h.find((x) => x.id === id);
  if (!e || e.restored || e.purged || e.kind !== 'bin') return { count: 0 };
  let count = 0;
  for (const it of e.items) { try { await fs.promises.unlink(it.to); count++; } catch (_) { /* gone */ } }
  e.purged = true; saveHistory(h);
  return { count };
}
async function autoPurge() {
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  for (const e of loadHistory()) if (e.kind === 'bin' && !e.restored && !e.purged && e.at < cutoff) await purge(e.id);
}
function history() {
  return loadHistory().map(({ items, ...e }) => ({ ...e, expires: e.at + KEEP_DAYS * 864e5 }));
}

const TYPE_FOLDERS = [
  ['Photos', ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic', 'heif', 'avif']],
  ['RAW', ['cr2', 'cr3', 'nef', 'arw', 'dng', 'orf', 'rw2', 'raf', 'srw', 'pef']],
  ['Videos', ['mp4', 'mov', 'avi', 'mkv', 'wmv', 'm4v', '3gp', 'webm', 'mts', 'mpg', 'mpeg']],
  ['Music', ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'wma', 'opus', 'aiff']],
  ['Documents', ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'md']]
];
const MONTHS = ['01 January', '02 February', '03 March', '04 April', '05 May', '06 June', '07 July', '08 August', '09 September', '10 October', '11 November', '12 December'];
function typeFolder(p) { const e = path.extname(p).slice(1).toLowerCase(); for (const [n, l] of TYPE_FOLDERS) if (l.includes(e)) return n; return 'Other'; }
const pad = (n) => String(n).padStart(2, '0');
function safe(s) { return String(s).replace(/[<>:"/\\|?*]/g, '-').trim() || 'Other'; }

// items: [{p, s, t (taken ms), m (mtime ms), rootDir, cat}]
async function consolidate(items, { dest, mode, move, rename }, onProgress) {
  let done = 0, bytes = 0, failed = 0;
  for (const f of items) {
    try {
      const when = new Date(f.t || f.m);
      let sub;
      if (mode === 'ym') sub = f.t || f.m ? path.join(String(when.getFullYear()), MONTHS[when.getMonth()]) : 'Undated';
      else if (mode === 'y') sub = String(when.getFullYear());
      else if (mode === 'orig') sub = path.join(safe(path.basename(f.rootDir) || 'Drive'), path.relative(f.rootDir, path.dirname(f.p)));
      else if (mode === 'type') sub = typeFolder(f.p);
      else sub = safe(f.cat || typeFolder(f.p));
      let name = path.basename(f.p);
      if (rename && f.t) {
        const d = new Date(f.t);
        name = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${path.extname(f.p).toLowerCase()}`;
      }
      const dst = await uniquePath(path.join(dest, sub, name));
      if (move) await moveFile(f.p, dst);
      else { await fs.promises.mkdir(path.dirname(dst), { recursive: true }); await fs.promises.copyFile(f.p, dst); }
      bytes += f.s;
    } catch (_) { failed++; }
    done++; onProgress && onProgress({ done, total: items.length, current: f.p });
  }
  return { count: done - failed, bytes, failed };
}

module.exports = { init, removeFiles, restore, purge, autoPurge, history, consolidate };

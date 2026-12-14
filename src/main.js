const { app, BrowserWindow, ipcMain, dialog, shell, protocol, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const ops = require('./engine/ops');
const { TYPES } = require('./engine/types');

protocol.registerSchemesAsPrivileged([{ scheme: 'twinly', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, scanW = null, catW = null;
const send = (ch, m) => { if (win && !win.isDestroyed()) win.webContents.send(ch, m); };

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 880, minWidth: 1100, minHeight: 720, backgroundColor: '#F6F7FB', show: false, title: 'Twinly',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, nodeIntegration: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

// ---------- thumbnails: twinly://thumb/?w=320&p=<path>
const thumbCache = new Map();
let active = 0; const waiters = [];
const slot = () => (active < 4 ? (active++, Promise.resolve()) : new Promise((r) => waiters.push(r)));
const release = () => { const n = waiters.shift(); if (n) n(); else active--; };
async function makeThumb(p, w) {
  const key = w + '|' + p;
  if (thumbCache.has(key)) { const v = thumbCache.get(key); thumbCache.delete(key); thumbCache.set(key, v); return v; }
  await slot();
  try {
    const { loadImage } = require('./engine/image');
    const img = await loadImage(p);
    if (!img) return null;
    const buf = await img.resize(w, w, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer();
    thumbCache.set(key, buf);
    if (thumbCache.size > 600) thumbCache.delete(thumbCache.keys().next().value);
    return buf;
  } catch (_) { return null; } finally { release(); }
}

function listCountable(p, includeSub, types) {
  let allow = null;
  if (types && !types.includes('everything')) { allow = new Set(); types.forEach((t) => (TYPES[t] || []).forEach((e) => allow.add(e))); }
  return (async () => {
    let files = 0, bytes = 0; const stack = [p];
    while (stack.length && files < 3e6) {
      const dir = stack.pop(); let ents;
      try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { continue; }
      for (const e of ents) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (includeSub && !/^(\$recycle\.bin|system volume information|\.twinlybin)$/i.test(e.name)) stack.push(full); }
        else if (e.isFile()) {
          if (allow && !allow.has(path.extname(e.name).slice(1).toLowerCase())) continue;
          try { bytes += (await fs.promises.stat(full)).size; files++; } catch (_) { /* skip */ }
        }
      }
    }
    return { files, bytes };
  })();
}

async function driveInfo(p) {
  let target = p || (process.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/');
  while (target && !fs.existsSync(target)) { const up = path.dirname(target); if (up === target) break; target = up; }
  const root = path.parse(path.resolve(target)).root;
  const st = await fs.promises.statfs(root);
  return { free: st.bavail * st.bsize, total: st.blocks * st.bsize, label: process.platform === 'win32' ? root.replace(/\\$/, '') : root };
}

function stopWorkers() { if (scanW) { scanW.terminate(); scanW = null; } if (catW) { catW.terminate(); catW = null; } }

function startCategorize(files) {
  const imgs = files.filter((f) => f.img).map((f) => ({ p: f.p, s: f.s, m: f.m }));
  if (!imgs.length) return;
  const ud = app.getPath('userData');
  catW = new Worker(path.join(__dirname, 'engine', 'categorize-worker.js'), {
    workerData: { files: imgs, modelDir: path.join(ud, 'models'), cacheFile: path.join(ud, 'embeddings', 'clip') }
  });
  send('cat', { type: 'start', total: imgs.length });
  catW.on('message', (m) => {
    if (m.type === 'search') { const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m.results || []); } return; }
    send('cat', m);
  });
  catW.on('error', (e) => send('cat', { type: 'error', message: String(e && e.message || e) }));
}
const pending = new Map(); let sid = 0;

function registerIpc() {
  ipcMain.handle('defaults', () => {
    const g = (k) => { try { return app.getPath(k); } catch (_) { return null; } };
    const pictures = g('pictures');
    return { pictures, downloads: g('downloads'), desktop: g('desktop'), documents: g('documents'), library: pictures ? path.join(pictures, 'Twinly Library') : '' };
  });
  ipcMain.handle('pick-folders', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add folders to scan', properties: ['openDirectory', 'multiSelections'] });
    return r.canceled ? null : r.filePaths;
  });
  ipcMain.handle('pick-folder', async (_e, title) => {
    const r = await dialog.showOpenDialog(win, { title: title || 'Choose a folder', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('count-folder', async (_e, p, o) => {
    try { if (!(await fs.promises.stat(p)).isDirectory()) return null; } catch (_) { return null; }
    return listCountable(p, o.includeSub, o.types);
  });
  ipcMain.handle('drive-info', async (_e, p) => { try { return await driveInfo(p); } catch (_) { return null; } });

  ipcMain.handle('scan-start', (_e, o) => {
    stopWorkers();
    scanW = new Worker(path.join(__dirname, 'engine', 'scan-worker.js'), { workerData: o });
    const me = scanW;
    scanW.on('message', (m) => {
      if (me !== scanW) return;
      send('scan', m);
      if (m.type === 'result') { scanW = null; me.terminate(); if (o.categorize) startCategorize(m.files); }
    });
    scanW.on('error', (e) => { if (me === scanW) send('scan', { type: 'error', message: String(e && e.message || e) }); });
  });
  ipcMain.handle('scan-pause', () => scanW && scanW.postMessage('pause'));
  ipcMain.handle('scan-resume', () => scanW && scanW.postMessage('resume'));
  ipcMain.handle('scan-cancel', () => stopWorkers());

  ipcMain.handle('remove', (_e, list, o) => ops.removeFiles(list, o, (p) => send('op', p)));
  ipcMain.handle('restore', (_e, id) => ops.restore(id));
  ipcMain.handle('purge', (_e, id) => ops.purge(id));
  ipcMain.handle('history', () => ops.history());
  ipcMain.handle('consolidate', (_e, items, o) => ops.consolidate(items, o, (p) => send('op', p)));
  ipcMain.handle('search', (_e, q) => new Promise((res) => {
    if (!catW) return res([]);
    const id = ++sid; pending.set(id, res); catW.postMessage({ cmd: 'search', q, id });
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); res([]); } }, 60000);
  }));
  ipcMain.handle('show-in-folder', (_e, p) => shell.showItemInFolder(p));
  ipcMain.handle('open-path', (_e, p) => shell.openPath(p));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ops.init(app.getPath('userData'));
  ops.autoPurge().catch(() => {});
  protocol.handle('twinly', async (req) => {
    const u = new URL(req.url);
    const p = u.searchParams.get('p'); const w = Math.min(1600, Math.max(64, parseInt(u.searchParams.get('w'), 10) || 320));
    const buf = p ? await makeThumb(p, w) : null;
    if (!buf) return new Response(null, { status: 404 });
    return new Response(buf, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'max-age=3600' } });
  });
  registerIpc();
  createWindow();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => { stopWorkers(); app.quit(); });

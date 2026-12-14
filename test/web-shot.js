// Dev-only: serves docs/ locally, loads it in Chromium (Electron), fills OPFS with sample photos and screenshots each screen.
const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DOCS = path.join(__dirname, '..', 'docs');
const FIX = process.env.FIXTURES || '/tmp/tw';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
function list(dir, rel = '') { let out = []; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) out = out.concat(list(path.join(dir, e.name), r)); else out.push(r); } return out; }
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/fixtures.json') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(list(FIX))); }
  const file = u.startsWith('/fixtures/') ? path.join(FIX, u.slice(10)) : path.join(DOCS, u === '/' ? 'index.html' : u);
  fs.readFile(file, (err, b) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(b); });
}).listen(8099);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1320, height: 880, show: true });
  w.webContents.on('console-message', (e) => { const m = e.message || ''; if (/error|fail|warn/i.test(m)) console.log('CONSOLE', m.slice(0, 300)); });
  await w.loadURL('http://127.0.0.1:8099/');
  await wait(2500); // service worker install + one reload
  const run = (js) => w.webContents.executeJavaScript(js);
  const shot = async (n) => { await wait(900); fs.writeFileSync('/tmp/wshots/' + n + '.png', (await w.webContents.capturePage()).toPNG()); console.log('shot', n); };
  try {
    console.log('controlled', await run('!!navigator.serviceWorker.controller'), 'isolated', await run('self.crossOriginIsolated'));
    await shot('0-start');
    await run(`(async () => {
      const opfs = await navigator.storage.getDirectory();
      for await (const [n] of opfs.entries()) await opfs.removeEntry(n, { recursive: true });
      const files = await (await fetch('/fixtures.json')).json();
      for (const rel of files) {
        const parts = rel.split('/'); let d = opfs;
        for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s, { create: true });
        const fh = await d.getFileHandle(parts.at(-1), { create: true }); const wr = await fh.createWritable();
        await wr.write(await (await fetch('/fixtures/' + rel)).blob()); await wr.close();
      }
      const names = [];
      for (const n of ['A', 'B', 'C']) names.push(tw.addRootHandle(await opfs.getDirectoryHandle(n)));
      await addFolders(names);
      const lib = await opfs.getDirectoryHandle('LIB', { create: true });
      window.__lib = lib;
    })()`);
    await shot('1-setup');
    await run('startScan()'); await wait(5000); await shot('3-results');
    await run('compare()'); await shot('3c-compare'); await run('closeModal()');
    await wait(3000); await run(`go('categories')`); await shot('4-categories');
    // consolidate into OPFS/LIB
    await run(`(async()=>{ const n = 'LIB'; window.tw.__dest = true; })()`);
    await run(`S.cons.dest = 'LIB'; go('consolidate')`);
    await run(`(async () => { const opfs = await navigator.storage.getDirectory(); const h = await opfs.getDirectoryHandle('LIB'); /* register as destination */ const orig = window.showDirectoryPicker; window.showDirectoryPicker = async () => h; S.cons.dest = await tw.pickFolder(); window.showDirectoryPicker = orig; rConsolidate(); })()`);
    await shot('5-consolidate');
    await run('runConsolidate()'); await wait(3000); await shot('6-done-consolidate');
    console.log('LIB tree', await run(`(async () => { const out = []; async function walk(d, p) { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, p + n + '/'); else out.push(p + n); } } await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('LIB'), ''); return out.join(', '); })()`));
    await run(`go('results')`); await wait(500);
    await run(`runRemove('bin')`); await wait(3000); await shot('7-done-remove');
    console.log('after remove A:', await run(`(async () => { const out = []; for await (const [n] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('B')).entries()) out.push(n); return out.join(','); })()`));
    await run('restoreId(S.last.id)'); await wait(2500); await shot('8-undone');
    console.log('after restore B:', await run(`(async () => { const out = []; for await (const [n] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('B')).entries()) out.push(n); return out.join(','); })()`));
  } catch (e) { console.log('ERR', e); }
  app.exit(0);
});

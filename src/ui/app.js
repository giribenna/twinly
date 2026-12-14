/* Twinly renderer — plain JS, no framework. */
'use strict';
/* window.tw is provided by preload.js */

// ---------- helpers
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('en-US');
function bytes(b) { b = b || 0; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return (i === 0 ? b : b < 10 ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; }
function date(ms) { if (!ms) return ''; return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function thumb(p, w) { return (tw.thumbBase || 'twinly://thumb/') + '?w=' + (w || 320) + '&p=' + encodeURIComponent(p).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29'); }
const bg = (p, w) => `background-image:url("${thumb(p, w)}")`;
const base = (p) => p.split(/[\\/]/).pop();
const dirOf = (p) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')));
function pop32(v) { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }
const ICON = {
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  folder: '<svg width="20" height="20" viewBox="0 0 24 24" fill="#FCD34D" stroke="#D97706" stroke-width="1.5" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  file: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#5B6070" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6v18h13V8z"/><path d="M14 3v5h5"/></svg>',
  ext: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0F8A5F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6070" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  hist: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5B6070" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>'
};
const C = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const CATS = [
  ['People', '#C2410C', C(12, 8, 4) + 'M4 21c0-4 4-6 8-6s8 2 8 6'],
  ['Places & trips', '#1D4ED8', 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z' + C(12, 10, 2.5)],
  ['Nature', '#0F8A5F', 'M3 20l6-10 4 6 3-4 5 8z'],
  ['Food', '#A16207', 'M4 3v8a3 3 0 0 0 6 0V3M7 3v18M17 3c-2 0-3 3-3 6s1 4 3 4v8'],
  ['Pets & animals', '#7E22CE', C(7, 9, 1.8) + C(12, 6, 1.8) + C(17, 9, 1.8) + 'M8 17c0-3 2-5 4-5s4 2 4 5-2 3-4 3-4 0-4-3z'],
  ['Events', '#BE123C', 'M5 21l4-12 6 6zM14 4l1 2M19 9l2-1M17 5l2-2'],
  ['Screenshots', '#4338CA', 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2'],
  ['Documents & receipts', '#374151', 'M14 3H6v18h13V8zM14 3v5h5M9 13h6M9 17h6'],
  ['Blurry & dark', '#9A3412', C(12, 12, 8) + 'M8 12h8'],
  ['Uncategorized', '#5B6070', C(5, 12, 1.5) + C(12, 12, 1.5) + C(19, 12, 1.5)]
];

// ---------- state
const S = {
  screen: 'setup', defaults: {},
  folders: [], types: new Set(['photos', 'raw']), method: 'visual', sim: 92, includeSub: true, skipHidden: true, small: false, categorize: true,
  scan: null, data: null, scanFolders: [], scanMs: 0,
  rule: 'res', tab: 'All', gsel: 0, showN: 300, removed: new Set(),
  cats: { status: 'idle', done: 0, total: 0, mDone: 0, mTotal: 0, modelOk: true, map: new Map() },
  catTab: 'content', catOpen: null, catShowN: 240, searchQ: '',
  cons: { dest: '', mode: 'cat', move: false, rename: true, best: true, free: null },
  last: null, history: []
};

// ---------- navigation
function go(screen) { S.screen = screen; render(); $('.main').scrollTop = 0; }
function render() {
  for (const s of ['setup', 'scanning', 'results', 'categories', 'consolidate', 'done']) $('#s-' + s).classList.toggle('on', S.screen === s);
  document.querySelectorAll('.nav').forEach((b) => {
    const t = b.dataset.go; const cur = t === S.screen || (t === 'setup' && S.screen === 'scanning');
    if (cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#nav-scan').innerHTML = S.scan && S.scan.running ? '<span class="spin" aria-label="Scanning"></span>' : '';
  const dup = S.data ? marked().length : 0;
  $('#nav-results').innerHTML = dup ? `<span class="badge">${num(dup)}</span>` : '';
  $('#nav-cats').innerHTML = (S.cats.status === 'sort' || S.cats.status === 'model') ? '<span class="spin" aria-label="Sorting"></span>' : '';
  ({ setup: rSetup, scanning: rScanning, results: rResults, categories: rCategories, consolidate: rConsolidate, done: rDone })[S.screen]();
}

// ---------- modal / toast
function modal(html, wide) { $('#modal-root').innerHTML = `<div class="scrim" data-a="close-scrim"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`; const f = $('#modal-root button'); if (f) f.focus(); }
function closeModal() { $('#modal-root').innerHTML = ''; }
let toastT;
function toast(msg) { let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }

// ---------- drive card
async function refreshDrive() {
  try {
    const d = await tw.driveInfo(S.folders[0] ? S.folders[0].path : null);
    if (!d) return;
    const used = d.total ? Math.round(((d.total - d.free) / d.total) * 100) : 0;
    $('#drive').innerHTML = `<div class="drive-label">Drive ${esc(d.label)}</div><div class="bar"><div style="width:${used}%"></div></div><div class="drive-free">${bytes(d.free)} free of ${bytes(d.total)}</div>`;
  } catch (_) { /* ignore */ }
}

// =====================================================================
// 1. SETUP
const METHODS = [
  ['exact', 'Exact copies', 'Byte-for-byte identical files, any name'],
  ['visual', 'Visually similar', 'Same photo resized, re-saved, slightly cropped or in another format — plus exact copies'],
  ['name', 'Same name and size', 'Fastest. Good for quick sweeps of documents']
];
const TYPES = [['photos', 'Photos'], ['raw', 'RAW photos'], ['videos', 'Videos'], ['documents', 'Documents'], ['music', 'Music'], ['everything', 'Everything']];
function rSetup() {
  const total = S.folders.reduce((a, f) => a + (f.count || 0), 0);
  const counting = S.folders.some((f) => f.counting);
  const quick = [['pictures', 'Pictures'], ['downloads', 'Downloads'], ['desktop', 'Desktop'], ['documents', 'Documents']]
    .filter(([k]) => S.defaults[k] && !S.folders.some((f) => f.path === S.defaults[k]));
  $('#s-setup').innerHTML = `
  <header class="head"><div><h1 class="title">Find duplicates</h1><p class="sub">Pick folders, choose how to match, and review the results. Nothing is removed until you confirm.</p></div></header>
  <div class="grid2" style="flex:1;min-height:0">
    <div class="col">
      <section class="card">
        <div class="row between"><h2>Folders to scan</h2><button class="btn sm" data-a="add-folder">+ Add folder</button></div>
        <div class="drop" id="drop">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#4F46E5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
          <div class="muted"><strong style="color:var(--ink)">Drop folders or drives here</strong><br>or use Add folder. External drives work too.</div>
        </div>
        ${quick.length ? `<div class="row small muted" style="flex-wrap:wrap;gap:8px">Quick add:${quick.map(([k, l]) => `<button class="chip" data-a="quick" data-k="${k}">${l}</button>`).join('')}</div>` : ''}
        <div class="folders">${S.folders.map((f, i) => `
          <div class="folder">${ICON.folder}
            <div style="flex:1;min-width:0"><div class="ell" style="font-weight:500" title="${esc(f.path)}">${esc(f.path)}</div>
            <div class="small muted">${f.counting ? 'Counting…' : `${num(f.count)} files · ${bytes(f.bytes)}`}</div></div>
            <button class="icon-btn" aria-label="Remove folder" data-a="rm-folder" data-i="${i}">${ICON.x}</button>
          </div>`).join('')}</div>
      </section>
      <section class="card">
        <h2>File types</h2>
        <div class="chips">${TYPES.map(([k, l]) => `<button class="chip" data-a="type" data-k="${k}" aria-pressed="${S.types.has(k)}">${l}</button>`).join('')}</div>
      </section>
    </div>
    <div class="col">
      <section class="card" style="gap:10px">
        <h2>How should files match?</h2>
        ${METHODS.map(([k, t, d]) => `<button class="method" data-a="method" data-k="${k}" aria-pressed="${S.method === k}"><span class="radio"></span><span style="flex:1"><span class="m-title">${t}</span><span class="m-desc">${d}</span></span></button>`).join('')}
        <div class="slider ${S.method === 'visual' ? '' : 'hidden'}">
          <div class="row between" style="font-size:13px;font-weight:600"><label for="sim">Visual similarity</label><span style="color:var(--accent)" id="simv">${S.sim}%</span></div>
          <input id="sim" type="range" min="75" max="100" value="${S.sim}" data-in="sim">
          <div class="row between small muted"><span>Look-alikes &amp; edits</span><span>Near-identical only</span></div>
        </div>
      </section>
      <section class="card" style="gap:10px;padding:16px 20px">
        <label class="check"><input type="checkbox" data-in="includeSub" ${S.includeSub ? 'checked' : ''}>Include subfolders</label>
        <label class="check"><input type="checkbox" data-in="skipHidden" ${S.skipHidden ? 'checked' : ''}>Skip hidden and system files</label>
        <label class="check"><input type="checkbox" data-in="small" ${S.small ? 'checked' : ''}>Ignore files smaller than 10 KB</label>
        <label class="check"><input type="checkbox" data-in="categorize" ${S.categorize ? 'checked' : ''}>Sort photos into categories <span class="small muted">people, places, documents…</span></label>
      </section>
      <div class="row" style="margin-top:auto;gap:16px">
        <div style="flex:1" class="muted small">${S.folders.length ? `${S.folders.length} folder${S.folders.length > 1 ? 's' : ''} · ${counting ? 'counting files…' : 'about ' + num(total) + ' files'}` : 'Add at least one folder to start'}</div>
        <button class="btn primary big" data-a="start" ${S.folders.length ? '' : 'disabled'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>Start scan</button>
      </div>
    </div>
  </div>`;
}
async function addFolders(paths) {
  for (const p of paths) {
    if (S.folders.some((f) => f.path === p)) continue;
    if (S.folders.some((f) => p.startsWith(f.path + '\\') || p.startsWith(f.path + '/'))) { toast('That folder is already inside one you added'); continue; }
    const f = { path: p, counting: true, count: 0, bytes: 0 };
    S.folders.push(f);
    tw.countFolder(p, { includeSub: S.includeSub, types: [...S.types] }).then((r) => {
      if (!r) { S.folders = S.folders.filter((x) => x !== f); toast('Only folders can be added'); }
      else { f.count = r.files; f.bytes = r.bytes; f.counting = false; }
      if (S.screen === 'setup') rSetup();
    });
  }
  if (S.screen === 'setup') rSetup();
  refreshDrive();
}
function recount() { const ps = S.folders.map((f) => f.path); S.folders = []; addFolders(ps); }

// =====================================================================
// 2. SCANNING
const STAGES = {
  visual: [['index', 'Indexing files', 0, 8], ['exact', 'Finding exact copies', 8, 35], ['visual', 'Comparing photos visually', 35, 85], ['group', 'Grouping and picking the best copy', 85, 100]],
  exact: [['index', 'Indexing files', 0, 15], ['exact', 'Finding exact copies', 15, 90], ['group', 'Grouping and picking the best copy', 90, 100]],
  name: [['index', 'Indexing files', 0, 85], ['group', 'Matching names and sizes', 85, 100]]
};
function startScan() {
  S.scanFolders = S.folders.map((f) => f.path);
  S.scan = { running: true, paused: false, stage: 'index', done: 0, total: 0, current: '', found: { groups: 0, files: 0, bytes: 0 }, samples: [], pct: 0, t0: Date.now(), indexed: 0, method: S.method };
  S.data = null; S.removed = new Set(); S.cats = { status: 'idle', done: 0, total: 0, mDone: 0, mTotal: 0, modelOk: true, map: new Map() }; S.catOpen = null;
  tw.scanStart({ folders: S.scanFolders, types: [...S.types], method: S.method, similarity: S.sim, includeSub: S.includeSub, skipHidden: S.skipHidden, minSize: S.small ? 10240 : 0, categorize: S.categorize });
  go('scanning');
}
function onScan(m) {
  const sc = S.scan; if (!sc) return;
  if (m.type === 'progress') {
    sc.stage = m.stage; sc.done = m.done; sc.total = m.total; sc.current = m.current || '';
    if (m.stage === 'index') sc.indexed = m.done;
    if (m.found) sc.found = m.found; if (m.samples) sc.samples = m.samples;
    const st = STAGES[sc.method].find((s) => s[0] === m.stage) || STAGES[sc.method][0];
    const frac = m.total ? Math.min(1, m.done / m.total) : 0.3;
    sc.pct = Math.max(sc.pct, Math.round(st[2] + (st[3] - st[2]) * frac));
    if (S.screen === 'scanning') rScanning();
  } else if (m.type === 'result') {
    sc.running = false; S.scanMs = m.ms;
    S.data = { files: m.files, groups: m.groups };
    S.gsel = 0; S.tab = 'All'; S.showN = 300; applyRule();
    if (S.screen === 'scanning' || S.screen === 'setup') go('results'); else render();
  } else if (m.type === 'error') {
    sc.running = false; toast('Scan stopped: ' + m.message.split('\n')[0]); go('setup');
  }
}
function rScanning() {
  const sc = S.scan;
  if (!sc) { $('#s-scanning').innerHTML = ''; return; }
  const stages = STAGES[sc.method];
  const ci = stages.findIndex((s) => s[0] === sc.stage);
  let eta = '';
  const el = (Date.now() - sc.t0) / 1000;
  if (sc.pct > 10 && el > 4) { const left = Math.max(0, (el / sc.pct) * (100 - sc.pct)); eta = left < 60 ? 'under a minute left' : `about ${Math.round(left / 60)} min left`; }
  else eta = sc.paused ? 'paused' : 'getting started…';
  if (sc.paused) eta = 'paused';
  const C2 = 465; const off = C2 * (1 - sc.pct / 100);
  const checked = sc.stage === 'index' ? sc.done : sc.indexed;
  $('#s-scanning').innerHTML = `
  <header class="head"><div><h1 class="title">Scanning ${S.scanFolders.length} folder${S.scanFolders.length > 1 ? 's' : ''}</h1><p class="sub">${tw.isWeb ? 'Keep this tab open while Twinly scans.' : 'Keep using your PC — Twinly works in the background.'}</p></div>
    <div class="row"><button class="btn" data-a="pause">${sc.paused ? 'Resume' : 'Pause'}</button><button class="btn ghost-danger" data-a="cancel">Cancel</button></div></header>
  <section class="card" style="flex-direction:row;align-items:center;gap:40px;padding:28px 32px;border-radius:20px">
    <div class="ring-wrap"><svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="${sc.pct} percent complete"><circle cx="90" cy="90" r="74" fill="none" stroke="#EEF0FF" stroke-width="14"/><circle cx="90" cy="90" r="74" fill="none" stroke="#4F46E5" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C2}" stroke-dashoffset="${off}" transform="rotate(-90 90 90)" style="transition:stroke-dashoffset .3s"/></svg>
      <div class="ring-mid"><div class="ring-pct">${sc.pct}%</div><div class="small muted">${eta}</div></div></div>
    <ol class="stages">
      ${stages.map((s, i) => `<li class="stage ${i < ci ? 'done' : i === ci ? 'now' : 'todo'}"><span class="dot">${i < ci ? ICON.check : ''}</span><span style="flex:1">${s[1]}</span><span class="small ${i === ci ? '' : 'muted'}" style="${i === ci ? 'color:var(--accent)' : ''}">${i < ci ? 'Done' : i === ci ? (sc.paused ? 'Paused' : 'In progress') : ''}</span></li>`).join('')}
      ${S.categorize ? '<li class="stage todo"><span class="dot"></span><span style="flex:1">Sorting photos into categories</span><span class="small muted">Starts when duplicates are ready</span></li>' : ''}
    </ol>
  </section>
  <div class="stats">
    <div class="stat"><div class="small muted">Files found</div><div class="stat-v">${num(checked)}</div></div>
    <div class="stat"><div class="small muted">Duplicates so far</div><div class="stat-v">${num(sc.found.files)} <span>in ${num(sc.found.groups)} groups</span></div></div>
    <div class="stat hl"><div class="small">Space you can free</div><div class="stat-v">${bytes(sc.found.bytes)}</div></div>
  </div>
  <section class="card">
    <h2>Found so far</h2>
    ${sc.samples.length ? `<div class="thumbs8">${sc.samples.map((s) => `<div class="tile" style='${bg(s.p, 200)}'><span class="n">×${s.n}</span></div>`).join('')}</div>` : '<div class="small muted">Duplicates will appear here as they are found.</div>'}
    <div class="mono">${sc.current ? 'Checking ' + esc(sc.current) : ''}</div>
  </section>`;
}

// =====================================================================
// 3. RESULTS
function fileOf(i) { return S.data.files[i]; }
function keeperOf(g) {
  const fs = g.files.map(fileOf);
  let best = 0;
  const score = (f) => S.rule === 'res' ? [f.w * f.ht, f.s] : S.rule === 'old' ? [-(f.t || f.m), 0] : S.rule === 'big' ? [f.s, 0] : [-f.p.length, 0];
  for (let i = 1; i < fs.length; i++) { const a = score(fs[i]), b = score(fs[best]); if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) best = i; }
  return g.files[best];
}
function applyRule() {
  S.marks = new Map();
  for (const g of S.data.groups) { g.keep = keeperOf(g); for (const i of g.files) S.marks.set(i, i !== g.keep); }
}
function liveGroups() {
  return S.data.groups.filter((g) => g.files.filter((i) => !S.removed.has(fileOf(i).p)).length > 1);
}
function liveFiles(g) { return g.files.filter((i) => !S.removed.has(fileOf(i).p)); }
function marked() { if (!S.data) return []; const out = []; for (const g of liveGroups()) for (const i of liveFiles(g)) if (S.marks.get(i)) out.push(i); return out; }
function sim(a, b) {
  if (a.h && a.h === b.h) return 'Exact copy';
  if (a.dh && b.dh) { const d = pop32(a.dh[0] ^ b.dh[0]) + pop32(a.dh[1] ^ b.dh[1]); return Math.round(100 - (d / 64) * 100) + '% match'; }
  return 'Same name';
}
const KIND_DESC = { Exact: 'Identical files — same content, byte for byte', Similar: 'Look the same — different size, format or quality', Name: 'Same file name and size' };
function rResults() {
  const el = $('#s-results');
  if (!S.data) {
    el.innerHTML = `<div class="empty"><h2>No results yet</h2><p>${S.scan && S.scan.running ? 'A scan is running — results will show here when it finishes.' : 'Run a scan to find duplicates.'}</p><button class="btn primary" data-go="${S.scan && S.scan.running ? 'scanning' : 'setup'}">${S.scan && S.scan.running ? 'View progress' : 'Start a scan'}</button></div>`;
    return;
  }
  const groups = liveGroups();
  if (!groups.length) {
    el.innerHTML = `<div class="empty"><h2>No duplicates found</h2><p>${num(S.data.files.length)} files checked — everything is unique.</p><button class="btn primary" data-go="setup">Scan other folders</button></div>`;
    return;
  }
  const counts = { All: groups.length, Exact: 0, Similar: 0, Name: 0 };
  groups.forEach((g) => counts[g.kind]++);
  const shown = groups.filter((g) => S.tab === 'All' || g.kind === S.tab);
  if (!shown.length) { S.tab = 'All'; rResults(); return; }
  const all = marked(); const allBytes = all.reduce((a, i) => a + fileOf(i).s, 0);
  if (!shown.includes(groups[S.gsel])) S.gsel = groups.indexOf(shown[0]);
  const g = groups[S.gsel];
  const prevScroll = $('.glist') ? $('.glist').scrollTop : 0;
  const tabs = [['All', 'All'], ['Exact', 'Exact copies'], ['Similar', 'Visually similar'], ['Name', 'Same name']].filter(([k]) => k === 'All' || counts[k]);
  const lf = g ? liveFiles(g) : [];
  const keeper = g ? fileOf(g.keep) : null;
  const inGroup = lf.filter((i) => S.marks.get(i)).length;
  el.innerHTML = `
  <header class="head">
    <div><h1 class="title">Review duplicates</h1><p class="sub">${num(groups.length)} groups · ${num(all.length)} extra copies · <strong style="color:var(--accent-ink)">${bytes(allBytes)}</strong> you can free</p></div>
    <div style="display:flex;flex-direction:column;gap:4px"><label for="rule" class="lbl">Auto-pick the copy to keep</label>
      <select id="rule" class="selectbox" data-in="rule">
        ${[['res', 'Highest resolution'], ['old', 'Oldest original'], ['big', 'Largest file size'], ['short', 'Shortest folder path']].map(([k, l]) => `<option value="${k}" ${S.rule === k ? 'selected' : ''}>${l}</option>`).join('')}
      </select></div>
  </header>
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button class="tab" role="tab" data-a="tab" data-k="${k}" aria-selected="${S.tab === k}">${l}<span>${num(counts[k])}</span></button>`).join('')}</div>
  <div class="split">
    <aside class="glist" aria-label="Duplicate groups">
      ${shown.slice(0, S.showN).map((x) => { const k = fileOf(x.keep); const xf = liveFiles(x); const tot = xf.reduce((a, i) => a + fileOf(i).s, 0); return `
        <button class="gitem" data-a="gsel" data-i="${groups.indexOf(x)}" aria-current="${x === g}">
          <span class="gthumb" style='${k.img ? bg(k.p, 120) : ''}'>${k.img ? '' : ICON.file}</span>
          <span style="flex:1;min-width:0"><span class="ell" style="display:block;font-weight:600">${esc(k.n)}</span><span class="small muted">${xf.length} files · ${bytes(tot)}</span></span>
          <span class="kind ${x.kind}">${x.kind}</span></button>`; }).join('')}
      ${shown.length > S.showN ? `<button class="btn sm" data-a="more">Show ${num(Math.min(300, shown.length - S.showN))} more</button>` : ''}
    </aside>
    <section class="detail">
      <div class="row between"><div style="min-width:0"><h2 class="ell" style="font-size:18px;font-weight:600">${esc(keeper.n)}</h2><div class="small muted" style="margin-top:2px">${KIND_DESC[g.kind]} · ${lf.length} copies</div></div>
        ${keeper.img ? '<button class="btn sm" data-a="compare">Compare side by side</button>' : ''}</div>
      <div class="copies">
        ${lf.map((i) => { const f = fileOf(i); const del = S.marks.get(i); const isK = i === g.keep; return `
        <div class="copy ${del ? 'del' : ''}">
          <div class="img" style='${f.img ? bg(f.p, 480) : ''}'>${f.img ? '' : ICON.file}
            <span class="tag">${del ? (isK ? 'Will be removed' : esc(sim(keeper, f))) : isK ? 'Best · Keep' : 'Keep'}</span>
            <button class="icon-btn open" aria-label="${tw.isWeb ? 'Open' : 'Show in folder'}" title="${tw.isWeb ? 'Open' : 'Show in folder'}" data-a="reveal" data-p="${esc(f.p)}">${ICON.ext}</button></div>
          <div class="body">
            <div class="ell" style="font-weight:600" title="${esc(f.n)}">${esc(f.n)}</div>
            <div class="mono" title="${esc(f.p)}" style="font-size:11px">${esc(dirOf(f.p))}</div>
            <div class="small muted">${[f.w ? f.w + ' × ' + f.ht : '', bytes(f.s), date(f.t || f.m)].filter(Boolean).join(' · ')}</div>
            <button class="toggle" data-a="toggle" data-i="${i}" aria-pressed="${del}">${del ? 'Will be removed · Keep instead' : 'Keeping · Remove instead'}</button>
          </div></div>`; }).join('')}
      </div>
      <div class="note">${ICON.shield}Removed files go to the Twinly Bin and can be restored from History for 30 days.</div>
    </section>
  </div>
  <div class="actionbar">
    <div style="flex:1"><strong>${inGroup}</strong> ${inGroup === 1 ? 'file' : 'files'} marked in this group · <strong>${num(all.length)}</strong> across all groups · ${bytes(allBytes)}</div>
    <button class="btn dark" data-a="move-folder" ${all.length ? '' : 'disabled'}>Move to a folder…</button>
    <button class="btn danger" data-a="bin" ${all.length ? '' : 'disabled'}>${ICON.trash}Move ${num(all.length)} to Twinly Bin</button>
  </div>`;
  const gl = $('.glist'); if (gl) gl.scrollTop = prevScroll;
}
function toggleMark(i) {
  const g = liveGroups().find((x) => x.files.includes(i));
  const want = !S.marks.get(i);
  if (want && liveFiles(g).every((j) => j === i || S.marks.get(j))) { toast('Keep at least one copy in each group'); return; }
  S.marks.set(i, want); render();
}
function compare() {
  const g = liveGroups()[S.gsel]; const fs = liveFiles(g).slice(0, 4).map(fileOf);
  modal(`<div class="row between"><h2 style="font-size:18px">Compare</h2><button class="icon-btn" aria-label="Close" data-a="close">${ICON.x}</button></div>
    <div class="cmp">${fs.map((f) => `<figure style="margin:0"><img src="${thumb(f.p, 900)}" alt="${esc(f.n)}"><figcaption class="small" style="margin-top:8px"><strong>${esc(f.n)}</strong><br><span class="muted">${[f.w ? f.w + ' × ' + f.ht : '', bytes(f.s), date(f.t || f.m)].filter(Boolean).join(' · ')}</span></figcaption></figure>`).join('')}</div>`, true);
}
function runRemove(mode, folder) {
  const list = marked().map(fileOf);
  const total = list.reduce((a, f) => a + f.s, 0);
  const kinds = { Exact: 0, Similar: 0, Name: 0 };
  for (const g of liveGroups()) for (const i of liveFiles(g)) if (S.marks.get(i)) kinds[g.kind]++;
  modal(`<h2 style="font-size:18px">Moving ${num(list.length)} files…</h2><div class="pbar" style="max-width:none"><div id="opbar" style="width:0"></div></div><div class="small muted" id="optext">Starting</div>`);
  tw.driveInfo(S.scanFolders[0]).then((before) => {
    tw.remove(list.map((f) => ({ p: f.p, s: f.s })), { mode, folder, title: mode === 'bin' ? 'Cleanup' : 'Moved duplicates' }).then(async (r) => {
      closeModal();
      list.forEach((f) => S.removed.add(f.p));
      S.last = { type: 'remove', mode, folder, id: r.id, count: r.count, bytes: r.bytes, failed: r.failed, kinds, ms: S.scanMs, before, paths: list.map((f) => f.p), undone: false };
      S.history = await tw.history(); refreshDrive(); go('done');
    });
  });
}

// =====================================================================
// 4. CATEGORIES
function onCat(m) {
  const c = S.cats;
  if (m.type === 'start') { c.status = 'model'; c.total = m.total; }
  if (m.type === 'progress' && m.stage === 'model') { c.status = 'model'; c.mDone = m.done; c.mTotal = m.total; }
  if (m.type === 'progress' && m.stage === 'sort') { c.status = 'sort'; c.done = m.done; c.total = m.total; c.modelOk = m.modelOk; }
  if (m.type === 'model-error') c.modelOk = false;
  if (m.partial) for (const p in m.partial) c.map.set(p, m.partial[p]);
  if (m.type === 'done') { c.status = 'done'; c.modelOk = m.modelOk; }
  if (m.type === 'error') { c.status = 'done'; toast('Sorting stopped: ' + m.message.split('\n')[0]); }
  if (S.screen === 'categories') rCategories(); else render();
}
function catGroups() {
  const out = new Map();
  const add = (k, p) => { if (!out.has(k)) out.set(k, []); out.get(k).push(p); };
  const fm = S.data ? new Map(S.data.files.map((f) => [f.p, f])) : new Map();
  for (const [p, r] of S.cats.map) {
    if (S.removed.has(p)) continue;
    if (S.catTab === 'content') add(r.cat, p);
    else if (S.catTab === 'date') { const t = r.t || (fm.get(p) || {}).m; add(t ? String(new Date(t).getFullYear()) : 'Undated', p); }
    else add(r.cam || 'Unknown camera', p);
  }
  return out;
}
function rCategories() {
  const el = $('#s-categories'); const c = S.cats;
  if (c.status === 'idle' && !c.map.size) {
    el.innerHTML = `<div class="empty"><h2>No categories yet</h2><p>${S.scan && S.scan.running ? 'Photos are sorted right after the duplicate scan finishes.' : 'Scan a folder with “Sort photos into categories” turned on.'}</p><button class="btn primary" data-go="setup">Go to Scan</button></div>`;
    return;
  }
  let banner = '';
  if (c.status === 'model') banner = `<div class="banner"><span>Downloading the sorting model — one time only${c.mTotal ? ` (${bytes(c.mDone)} of ${bytes(c.mTotal)})` : ''}…</span><div class="pbar"><div style="width:${c.mTotal ? Math.round((c.mDone / c.mTotal) * 100) : 5}%"></div></div></div>`;
  else if (c.status === 'sort') banner = `<div class="banner"><span>Sorting ${num(c.done)} of ${num(c.total)} photos…</span><div class="pbar"><div style="width:${c.total ? Math.round((c.done / c.total) * 100) : 0}%"></div></div></div>`;
  if (!c.modelOk) banner += `<div class="banner warn">Couldn’t download the sorting model, so only screenshots and blurry or dark photos were sorted. Connect to the internet and scan again to sort everything.</div>`;
  const total = [...c.map.keys()].filter((p) => !S.removed.has(p)).length;
  if (S.catOpen) {
    const paths = S.catOpen.paths.filter((p) => !S.removed.has(p));
    el.innerHTML = `${banner}
    <header class="head"><div class="row"><button class="btn sm" data-a="cat-back">← All categories</button><div><h1 class="title">${esc(S.catOpen.title)}</h1><p class="sub">${num(paths.length)} photos · double-click to open</p></div></div>
      <div class="search">${ICON.search}<label for="q" class="hidden">Search photos</label><input id="q" placeholder="Search — beach, receipt, dog…" value="${esc(S.searchQ)}" data-in="q"></div></header>
    <div class="gallery">${paths.slice(0, S.catShowN).map((p) => `<button title="${esc(base(p))}" style='${bg(p, 300)}' data-a="reveal-sel" data-p="${esc(p)}" aria-label="${esc(base(p))}"></button>`).join('')}</div>
    ${paths.length > S.catShowN ? '<button class="btn sm" data-a="cat-more" style="align-self:center">Show more</button>' : ''}`;
    return;
  }
  const gm = catGroups();
  let cards;
  if (S.catTab === 'content') cards = CATS.map(([n, ink, d]) => ({ n, ink, d, paths: gm.get(n) || [] })).filter((x) => x.paths.length);
  else cards = [...gm.entries()].sort((a, b) => S.catTab === 'date' ? b[0].localeCompare(a[0]) : b[1].length - a[1].length).map(([n, paths]) => ({ n, paths, ink: '#4338CA', d: S.catTab === 'date' ? 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4' : 'M4 8h4l2-3h4l2 3h4v11H4z' + C(12, 13, 3.5) }));
  el.innerHTML = `${banner}
  <header class="head"><div><h1 class="title">Categories</h1><p class="sub">${num(total)} photos sorted. Sorting runs on your PC — no photo is uploaded.</p></div>
    <div class="row"><div class="search">${ICON.search}<label for="q" class="hidden">Search photos</label><input id="q" placeholder="Search — beach, receipt, dog…" value="${esc(S.searchQ)}" data-in="q" ${c.modelOk ? '' : 'disabled'}></div>
    <button class="btn primary" data-a="save-folders">Save as folders</button></div></header>
  <div class="tabs" role="tablist">${[['content', 'What’s in the photo'], ['date', 'Date'], ['camera', 'Camera / device']].map(([k, l]) => `<button class="tab" role="tab" data-a="cat-tab" data-k="${k}" aria-selected="${S.catTab === k}">${l}</button>`).join('')}</div>
  <div class="catgrid">${cards.map((x) => `
    <button class="cat" data-a="cat-open" data-k="${esc(x.n)}">
      <span class="mosaic">${[0, 1, 2, 3].map((j) => `<span style='${x.paths[j] ? bg(x.paths[j], 200) : ''}'></span>`).join('')}
        <span class="cat-ico"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${x.ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${x.d}"/></svg></span></span>
      <span class="cat-meta"><span style="font-weight:600">${esc(x.n)}</span><span class="small muted">${num(x.paths.length)}</span></span>
      ${x.n === 'Blurry & dark' ? '<span class="small" style="padding:0 4px;font-weight:600;color:var(--warn-ink)">Review to clean up</span>' : ''}
    </button>`).join('')}</div>`;
}
let searchId = 0;
async function doSearch(q) {
  S.searchQ = q; if (!q.trim()) { S.catOpen = null; rCategories(); return; }
  const id = ++searchId;
  const res = await tw.search(q.trim());
  if (id !== searchId) return;
  S.catOpen = { title: `“${q.trim()}”`, paths: res }; S.catShowN = 240; rCategories();
  if (!res.length) toast('No matching photos');
}

// =====================================================================
// 5. CONSOLIDATE
const MODES = [['cat', 'Category', 'People, Places, Food, Documents…'], ['ym', 'Year › Month', '2023 / 06 June'], ['y', 'Year', '2023'], ['orig', 'Keep original folders', 'Same structure, merged'], ['type', 'File type', 'Photos, Videos, Documents']];
const MONTHS = ['01 January', '02 February', '03 March', '04 April', '05 May', '06 June', '07 July', '08 August', '09 September', '10 October', '11 November', '12 December'];
const TYPEF = [['Photos', /\.(jpe?g|png|gif|bmp|webp|tiff?|heic|heif|avif)$/i], ['RAW', /\.(cr2|cr3|nef|arw|dng|orf|rw2|raf|srw|pef)$/i], ['Videos', /\.(mp4|mov|avi|mkv|wmv|m4v|3gp|webm|mts|mpe?g)$/i], ['Music', /\.(mp3|wav|flac|aac|m4a|ogg|wma|opus|aiff)$/i], ['Documents', /\.(pdf|docx?|xlsx?|pptx?|txt|rtf|odt|ods|odp|csv|md)$/i]];
const typeOf = (p) => (TYPEF.find(([, r]) => r.test(p)) || ['Other'])[0];
function consItems() {
  if (!S.data) return [];
  const drop = new Set();
  if (S.cons.best) for (const g of liveGroups()) for (const i of liveFiles(g)) if (S.marks.get(i)) drop.add(i);
  const out = [];
  S.data.files.forEach((f, i) => {
    if (drop.has(i) || S.removed.has(f.p)) return;
    const r = S.cats.map.get(f.p);
    out.push({ p: f.p, s: f.s, m: f.m, t: (r && r.t) || f.t || 0, rootDir: S.scanFolders[f.r], cat: r ? (r.cat === 'Uncategorized' ? 'Other photos' : r.cat) : null });
  });
  return out;
}
function levels(it, mode) {
  const d = new Date(it.t || it.m);
  if (mode === 'ym') return [String(d.getFullYear()), MONTHS[d.getMonth()]];
  if (mode === 'y') return [String(d.getFullYear())];
  if (mode === 'orig') { const root = base(it.rootDir) || 'Drive'; const rel = it.p.slice(it.rootDir.length + 1); const parts = rel.split(/[\\/]/); return parts.length > 1 ? [root, parts[0]] : [root]; }
  if (mode === 'type') return [typeOf(it.p)];
  return [it.cat || typeOf(it.p)];
}
function rConsolidate() {
  const el = $('#s-consolidate'); const k = S.cons;
  if (!S.data) { el.innerHTML = `<div class="empty"><h2>Scan first</h2><p>Consolidate gathers the files from your last scan into one tidy library.</p><button class="btn primary" data-go="setup">Start a scan</button></div>`; return; }
  const catsReady = S.cats.map.size > 0;
  if (k.mode === 'cat' && !catsReady) k.mode = 'ym';
  const items = consItems(); const need = items.reduce((a, x) => a + x.s, 0);
  const tree = new Map();
  for (const it of items) { const [a, b] = levels(it, k.mode); if (!tree.has(a)) tree.set(a, { n: 0, sub: new Map() }); const t = tree.get(a); t.n++; if (b) t.sub.set(b, (t.sub.get(b) || 0) + 1); }
  const tops = [...tree.entries()].sort((x, y) => (k.mode === 'ym' || k.mode === 'y') ? y[0].localeCompare(x[0]) : y[1].n - x[1].n);
  const rows = [[k.dest || 'Choose a folder', '', 0]];
  tops.slice(0, 12).forEach(([n, t], idx) => { rows.push([n, num(t.n), 1]); if (idx < 2) [...t.sub.entries()].sort((a, b) => k.mode === 'ym' ? a[0].localeCompare(b[0]) : b[1] - a[1]).slice(0, 4).forEach(([s, c]) => rows.push([s, num(c), 2])); });
  if (tops.length > 12) rows.push([`…and ${tops.length - 12} more`, '', 1]);
  const enough = k.free == null || k.move || k.free > need;
  el.innerHTML = `
  <header class="head"><div><h1 class="title">Consolidate into one library</h1><p class="sub">Gather the unique files from all scanned folders into one tidy place. Duplicates are left out automatically.</p></div></header>
  <div class="grid2" style="flex:1;min-height:0">
    <div class="col">
      <section class="card" style="gap:10px"><label for="dest" style="font-size:16px;font-weight:600">Destination</label>
        <div class="row" style="gap:8px"><input id="dest" class="input" value="${esc(k.dest)}" data-in="dest" ${tw.isWeb ? 'readonly placeholder="Click Browse to choose a folder"' : ''}><button class="btn" data-a="dest-browse">Browse</button></div>
        <div class="row small" style="gap:8px;color:${enough ? 'var(--ok-ink)' : 'var(--warn-ink)'}"><span style="width:8px;height:8px;border-radius:50%;background:${enough ? 'var(--ok)' : 'var(--warn)'}"></span>Needs ${bytes(need)}${k.free != null ? ` · destination drive has ${bytes(k.free)} free` : ''}</div>
      </section>
      <section class="card" style="gap:10px"><h2>Organize by</h2>
        <div class="modes">${MODES.map(([m, t, d]) => `<button class="mode" data-a="mode" data-k="${m}" aria-pressed="${k.mode === m}" ${m === 'cat' && !catsReady ? 'disabled title="Scan with categories turned on first"' : ''}><span class="m-title">${t}</span><span class="m-desc small">${d}</span></button>`).join('')}</div>
      </section>
      <section class="card" style="gap:12px">
        <div class="row between"><span style="font-weight:600">Copy or move?</span><div class="seg" role="group" aria-label="Copy or move"><button data-a="copymove" data-k="copy" aria-pressed="${!k.move}">Copy</button><button data-a="copymove" data-k="move" aria-pressed="${k.move}">Move</button></div></div>
        <label class="check"><input type="checkbox" data-in="rename" ${k.rename ? 'checked' : ''}>Rename to date taken <span class="mono" style="font-size:12px">2023-06-12_180412.jpg</span></label>
        <label class="check"><input type="checkbox" data-in="best" ${k.best ? 'checked' : ''}>Keep only the best copy of each duplicate</label>
      </section>
    </div>
    <div class="col">
      <section class="tree"><div class="row between"><h2 style="font-size:16px;color:#fff">Preview</h2><span class="small" style="color:#A3A7B7">${num(items.length)} files</span></div>
        <div class="tree-body">${rows.map(([n, c, d]) => `<div class="tree-row" style="padding-left:${d * 22}px;color:${d === 0 ? '#fff' : d === 1 ? '#C7CBF5' : '#C9CBD6'};font-weight:${d < 2 ? 600 : 400}"><span class="ell">${d ? '└ ' : ''}${esc(n)}</span><span style="color:#A3A7B7">${c}</span></div>`).join('')}</div></section>
      <div class="row" style="gap:16px"><div style="flex:1" class="small muted">${k.move ? 'Originals will be moved — source folders end up empty.' : 'Originals stay where they are. Safe to try first.'}</div>
        <button class="btn primary big" data-a="consolidate" ${k.dest && items.length && enough ? '' : 'disabled'}>Start consolidating</button></div>
    </div>
  </div>`;
}
async function refreshDest() { S.cons.free = null; try { const d = await tw.driveInfo(S.cons.dest); if (d) S.cons.free = d.free; } catch (_) { /* ignore */ } if (S.screen === 'consolidate') rConsolidate(); }
function runConsolidate() {
  const items = consItems(); const k = S.cons;
  modal(`<h2 style="font-size:18px">${k.move ? 'Moving' : 'Copying'} ${num(items.length)} files…</h2><div class="pbar" style="max-width:none"><div id="opbar" style="width:0"></div></div><div class="small muted mono" id="optext">Starting</div>`);
  const t0 = Date.now();
  tw.consolidate(items, { dest: k.dest, mode: k.mode, move: k.move, rename: k.rename }).then(async (r) => {
    closeModal();
    if (k.move) items.forEach((it) => S.removed.add(it.p));
    S.last = { type: 'consolidate', count: r.count, bytes: r.bytes, failed: r.failed, dest: k.dest, move: k.move, ms: Date.now() - t0 };
    S.history = await tw.history(); go('done');
  });
}

// =====================================================================
// 6. DONE / HISTORY
function rDone() {
  const el = $('#s-done'); const L = S.last;
  let hero;
  if (!L) hero = `<section class="hero"><div class="okcircle" style="background:var(--accent-soft)">${ICON.hist.replace('#5B6070', '#4F46E5').replace('20" height="20"', '44" height="44"')}</div><div style="flex:1"><h1 class="big-h" style="font-size:34px">History &amp; undo</h1><p class="sub">Every cleanup is kept in the Twinly Bin for 30 days, so you can restore it.</p></div><button class="btn primary big" data-go="setup">Start a scan</button></section>`;
  else if (L.type === 'remove') hero = `<section class="hero"><div class="okcircle"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#0F8A5F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></div>
      <div style="flex:1;min-width:300px"><div style="font-weight:600;color:var(--ok-ink)">${L.undone ? 'All files restored' : 'Cleanup complete'}</div>
      <h1 class="big-h">${L.undone ? 'Everything is back where it was' : bytes(L.bytes) + ' cleaned up'}</h1>
      <p class="sub" style="margin:0">${L.undone ? `${num(L.count)} files restored to their original folders.` : L.mode === 'bin' ? `${num(L.count)} duplicates moved to the Twinly Bin. The space is freed when the bin is emptied — automatically after 30 days, or now.` : `${num(L.count)} duplicates moved to ${esc(L.folder)}.`}${L.failed ? ` ${num(L.failed)} files couldn’t be moved (in use or read-only).` : ''}</p></div>
      <div style="display:flex;flex-direction:column;gap:10px;min-width:200px"><button class="btn primary" style="height:46px" data-go="setup">Scan again</button>
      ${L.undone ? '' : `<button class="btn" style="height:46px" data-a="undo">Undo everything</button>${L.mode === 'bin' ? '<button class="btn ghost-danger" style="height:46px" data-a="empty-last">Empty bin now</button>' : ''}`}</div></section>
    <div class="${L.before ? 'grid2' : ''}">
      ${L.before ? `<section class="card"><h2>Drive ${esc(L.before.label)} space</h2>
        ${L.before ? `<div><div class="row between small muted" style="margin-bottom:6px"><span>Free now</span><span>${bytes(L.after ? L.after.free : L.before.free)}</span></div><div class="bar12"><div style="width:${Math.round(((L.before.total - (L.after ? L.after.free : L.before.free)) / L.before.total) * 100)}%;background:#F59E0B"></div></div></div>
        <div><div class="row between small muted" style="margin-bottom:6px"><span>${L.after ? 'Freed' : 'After emptying the bin'}</span><span style="color:var(--ok-ink);font-weight:600">${bytes((L.after ? L.after.free : L.before.free + (L.mode === 'bin' ? L.bytes : 0)))} free</span></div><div class="bar12"><div style="width:${Math.round(((L.before.total - (L.after ? L.after.free : L.before.free + L.bytes)) / L.before.total) * 100)}%;background:var(--accent)"></div></div></div>` : ''}
      </section>` : ''}
      <section class="card" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr))">
        <div><div class="small muted">Exact copies</div><div class="stat-v" style="font-size:26px">${num(L.kinds.Exact)}</div></div>
        <div><div class="small muted">Look-alike photos</div><div class="stat-v" style="font-size:26px">${num(L.kinds.Similar)}</div></div>
        <div><div class="small muted">Same-name files</div><div class="stat-v" style="font-size:26px">${num(L.kinds.Name)}</div></div>
        <div><div class="small muted">Scan time</div><div class="stat-v" style="font-size:26px">${L.ms < 60000 ? Math.max(1, Math.round(L.ms / 1000)) + ' s' : Math.round(L.ms / 60000) + ' min'}</div></div>
      </section></div>`;
  else hero = `<section class="hero"><div class="okcircle"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#0F8A5F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg></div>
      <div style="flex:1;min-width:300px"><div style="font-weight:600;color:var(--ok-ink)">Consolidation complete</div><h1 class="big-h">${num(L.count)} files in one place</h1>
      <p class="sub" style="margin:0">${bytes(L.bytes)} ${L.move ? 'moved' : 'copied'} to ${esc(L.dest)}.${L.failed ? ` ${num(L.failed)} files were skipped.` : ''}</p></div>
      <div style="display:flex;flex-direction:column;gap:10px;min-width:200px">${tw.isWeb ? '' : '<button class="btn primary" style="height:46px" data-a="open-dest">Open library</button>'}<button class="btn" style="height:46px" data-go="setup">Scan again</button></div></section>`;
  const H = S.history.filter((h) => h.kind === 'bin' || h.kind === 'folder');
  const exp = (h) => { if (h.restored) return 'Restored'; if (h.purged) return 'Emptied'; if (h.kind !== 'bin') return 'Moved to a folder'; const d = Math.ceil((h.expires - Date.now()) / 864e5); return d <= 1 ? 'Restorable until tomorrow' : `Restorable for ${d} days`; };
  el.innerHTML = `${hero}
  <section class="card" style="gap:6px"><h2 style="margin-bottom:8px">History</h2>
    ${H.length ? H.map((h) => `<div class="hrow">${ICON.hist}<div style="flex:1"><div style="font-weight:600">${new Date(h.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(h.title)}</div><div class="small muted">${num(h.count)} files · ${bytes(h.bytes)}</div></div>
      <span class="small muted">${exp(h)}</span>
      ${!h.restored && !h.purged ? `<button class="btn sm" data-a="restore" data-id="${h.id}">Restore</button>${h.kind === 'bin' ? `<button class="btn sm ghost-danger" data-a="purge" data-id="${h.id}">Empty</button>` : ''}` : ''}</div>`).join('') : '<div class="small muted">Nothing yet. Cleanups you run will be listed here.</div>'}
  </section>`;
}
async function restoreId(id) {
  const r = await tw.restore(id);
  toast(`Restored ${num(r.count)} files`);
  if (S.last && S.last.id === id) { S.last.undone = true; (S.last.paths || []).forEach((p) => S.removed.delete(p)); }
  else { const h = S.history.find((x) => x.id === id); if (h && S.data) { S.removed.clear(); } }
  S.history = await tw.history(); refreshDrive(); render();
}
async function purgeId(id) {
  modal(`<h2 style="font-size:18px">Empty this from the bin?</h2><p class="muted" style="margin:0">The files are deleted permanently and can’t be restored.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-a="close">Cancel</button><button class="btn danger" data-a="purge-yes" data-id="${id}">Delete permanently</button></div>`);
}

// =====================================================================
// events
document.addEventListener('click', async (e) => {
  const goEl = e.target.closest('[data-go]');
  if (goEl) { if (goEl.dataset.go === 'consolidate' && S.cons.dest) refreshDest(); go(goEl.dataset.go); return; }
  const t = e.target.closest('[data-a]'); if (!t) return;
  const a = t.dataset.a, k = t.dataset.k;
  if (a === 'close-scrim') { if (e.target === t) closeModal(); return; }
  switch (a) {
    case 'close': closeModal(); break;
    case 'add-folder': { const ps = await tw.pickFolders(); if (ps) addFolders(ps); break; }
    case 'quick': addFolders([S.defaults[k]]); break;
    case 'rm-folder': S.folders.splice(+t.dataset.i, 1); rSetup(); refreshDrive(); break;
    case 'type':
      if (k === 'everything') S.types = S.types.has('everything') ? new Set(['photos']) : new Set(['everything']);
      else { S.types.delete('everything'); S.types.has(k) ? S.types.delete(k) : S.types.add(k); if (!S.types.size) S.types.add('photos'); }
      recount(); break;
    case 'method': S.method = k; rSetup(); break;
    case 'start': startScan(); break;
    case 'pause': S.scan.paused = !S.scan.paused; S.scan.paused ? tw.scanPause() : tw.scanResume(); rScanning(); break;
    case 'cancel': tw.scanCancel(); S.scan = null; go('setup'); break;
    case 'tab': S.tab = k; S.showN = 300; rResults(); break;
    case 'gsel': S.gsel = +t.dataset.i; rResults(); break;
    case 'more': S.showN += 300; rResults(); break;
    case 'toggle': toggleMark(+t.dataset.i); break;
    case 'reveal': tw.showInFolder(t.dataset.p); break;
    case 'compare': compare(); break;
    case 'bin': {
      const list = marked(); const b = list.reduce((x, i) => x + fileOf(i).s, 0);
      modal(`<h2 style="font-size:18px">Move ${num(list.length)} files to the Twinly Bin?</h2><p class="muted" style="margin:0">That’s ${bytes(b)}. You can restore them from History &amp; undo for 30 days.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-a="close">Cancel</button><button class="btn danger" data-a="bin-yes">Move to Twinly Bin</button></div>`);
      break;
    }
    case 'bin-yes': runRemove('bin'); break;
    case 'move-folder': { const f = await tw.pickFolder('Move duplicates to…'); if (f) runRemove('folder', f); break; }
    case 'cat-tab': S.catTab = k; rCategories(); break;
    case 'cat-open': { const gm = catGroups(); S.catOpen = { title: k, paths: gm.get(k) || [] }; S.catShowN = 240; rCategories(); $('.main').scrollTop = 0; break; }
    case 'cat-back': S.catOpen = null; S.searchQ = ''; rCategories(); break;
    case 'cat-more': S.catShowN += 240; rCategories(); break;
    case 'reveal-sel': break;
    case 'save-folders': S.cons.mode = 'cat'; refreshDest(); go('consolidate'); break;
    case 'dest-browse': { const f = await tw.pickFolder('Choose where to build the library'); if (f) { S.cons.dest = f; refreshDest(); } break; }
    case 'mode': S.cons.mode = k; rConsolidate(); break;
    case 'copymove': S.cons.move = k === 'move'; rConsolidate(); break;
    case 'consolidate':
      if (S.cons.move) modal(`<h2 style="font-size:18px">Move files into the library?</h2><p class="muted" style="margin:0">Originals will be moved out of their current folders. Choose Copy if you want to keep them where they are.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="cons-yes">Move files</button></div>`);
      else runConsolidate();
      break;
    case 'cons-yes': runConsolidate(); break;
    case 'open-dest': tw.openPath(S.last.dest); break;
    case 'undo': restoreId(S.last.id); break;
    case 'restore': restoreId(t.dataset.id); break;
    case 'purge': purgeId(t.dataset.id); break;
    case 'empty-last': purgeId(S.last.id); break;
    case 'purge-yes': {
      closeModal(); const r = await tw.purge(t.dataset.id); toast(`Deleted ${num(r.count)} files permanently`);
      if (S.last && S.last.id === t.dataset.id && S.last.before) S.last.after = await tw.driveInfo(S.scanFolders[0]);
      S.history = await tw.history(); refreshDrive(); render(); break;
    }
  }
});
document.addEventListener('dblclick', (e) => { const t = e.target.closest('[data-a="reveal-sel"]'); if (t) tw.openPath(t.dataset.p); });
document.addEventListener('input', (e) => {
  const k = e.target.dataset.in; if (!k) return;
  if (k === 'sim') { S.sim = +e.target.value; $('#simv').textContent = S.sim + '%'; }
});
document.addEventListener('change', (e) => {
  const k = e.target.dataset.in; if (!k) return;
  if (['includeSub', 'skipHidden', 'small', 'categorize'].includes(k)) { S[k] = e.target.checked; if (k === 'includeSub') recount(); }
  if (k === 'rule') { S.rule = e.target.value; applyRule(); rResults(); }
  if (k === 'dest') { S.cons.dest = e.target.value.trim(); refreshDest(); }
  if (k === 'rename' || k === 'best') { S.cons[k] = e.target.checked; rConsolidate(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal();
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.in === 'q') doSearch(e.target.value);
});
// drag & drop folders anywhere
window.addEventListener('dragover', (e) => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.add('over'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) { const d = $('#drop'); if (d) d.classList.remove('over'); } });
window.addEventListener('drop', (e) => {
  e.preventDefault(); const d = $('#drop'); if (d) d.classList.remove('over');
  if (tw.fromDrop) { tw.fromDrop(e.dataTransfer).then((ps) => { if (ps.length) { if (S.screen !== 'setup') go('setup'); addFolders(ps); } }); return; }
  const ps = [...e.dataTransfer.files].map((f) => tw.pathForFile(f)).filter(Boolean);
  if (ps.length) { if (S.screen !== 'setup') go('setup'); addFolders(ps); }
});

// live progress for file operations
tw.onOp((p) => { const b = $('#opbar'), t = $('#optext'); if (b) b.style.width = Math.round((p.done / p.total) * 100) + '%'; if (t) t.textContent = p.current ? p.current : `${num(p.done)} of ${num(p.total)}`; });
tw.onScan(onScan);
tw.onCat(onCat);
setInterval(() => { if (S.screen === 'scanning' && S.scan && S.scan.running) rScanning(); }, 1000);

(async function boot() {
  S.defaults = await tw.defaults();
  S.cons.dest = S.defaults.library || '';
  S.history = await tw.history();
  refreshDrive(); render();
})();

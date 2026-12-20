/* Coffee nudge: a small, polite "buy me a coffee" note for Girish's free projects.
   - Never shows on page open. It appears after a stretch of real use, or a little after a win.
   - Closing it (or opening the QR) stops it for good on this browser.
   - CoffeeNudge.open() shows the QR any time, for a quiet always-there link. */
(function () {
  'use strict';
  if (window.CoffeeNudge) return;

  var KEY = 'coffee-nudge:v1';
  var UPI_ID = 'giribenna1@axl';
  var cfg = {
    project: 'this project',
    line: '',              // the note's second line; defaults to a generic one
    upi: '',               // upi:// link, tagged with the project name
    qr: { n: 0, d: '' },   // QR as an SVG path (n = modules per side)
    activeSeconds: 60,     // seconds of real use before the note appears
    minBeforeWin: 15,      // a win only counts after this much use
    winDelay: 2500,        // wait after a win, so the moment lands first
    winRoutes: null,       // RegExp on location.hash that counts as a win
    position: 'bottom-right',
    accent: '#0d99ff',
    isDark: function () { return false; },
    canShow: function () { return true; },
    onOpen: function () {},   // e.g. pause a game while the QR is up
    onClose: function () {}
  };

  var store = {
    get: function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } },
    set: function (v) { try { localStorage.setItem(KEY, v); } catch (e) { /* private mode */ } }
  };

  var active = 0, lastInput = 0, shown = false, winTimer = 0, tick = 0;
  var note = null, modal = null, lastFocus = null;
  var touch = matchMedia('(pointer: coarse)').matches;
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var CUP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c0 1 1 1.3 1 2.3M12 3.5c0 1 1 1.3 1 2.3"/></svg>';
  var X = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function css() {
    if (document.getElementById('cf-style')) return;
    var s = document.createElement('style');
    s.id = 'cf-style';
    s.textContent = [
      '.cf{--cf-bg:#fff;--cf-ink:#1e1e1e;--cf-dim:#5f6368;--cf-line:#e4e4e7;--cf-soft:#f6f5f2;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--cf-ink);-webkit-user-select:text;user-select:text}',
      '.cf.cf-dark{--cf-bg:#1c1d22;--cf-ink:#f2f2f3;--cf-dim:#a5a7ad;--cf-line:#34363d;--cf-soft:#26272d}',
      '.cf *{box-sizing:border-box}',
      '.cf button{font-family:inherit;line-height:1.2;cursor:pointer}',
      '.cf :focus-visible{outline:2px solid var(--cf-accent);outline-offset:2px}',
      '.cf-note{position:fixed;z-index:2147483000;width:min(320px,calc(100vw - 24px));background:var(--cf-bg);border:1px solid var(--cf-line);border-radius:14px;padding:14px 14px 12px;box-shadow:0 18px 50px rgba(0,0,0,.18),0 2px 6px rgba(0,0,0,.06);display:grid;grid-template-columns:auto 1fr;gap:4px 12px;opacity:0;transform:translateY(14px) scale(.98);transition:opacity .35s ease,transform .45s cubic-bezier(.2,.9,.25,1.15)}',
      '.cf-note.cf-in{opacity:1;transform:none}',
      '.cf-note.cf-br{right:max(12px,env(safe-area-inset-right,0px));bottom:max(12px,env(safe-area-inset-bottom,0px))}',
      '.cf-note.cf-tr{right:max(12px,env(safe-area-inset-right,0px));top:max(56px,env(safe-area-inset-top,0px))}',
      '.cf-ic{grid-row:span 3;width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--cf-soft);color:var(--cf-ink)}',
      '.cf-ic svg{transform-origin:50% 80%}',
      '.cf-in .cf-ic svg{animation:cf-steam 2.6s ease-in-out .4s 2}',
      '@keyframes cf-steam{0%,100%{transform:rotate(0)}30%{transform:rotate(-8deg)}60%{transform:rotate(6deg)}}',
      '.cf-t{margin:0;font-size:13.5px;font-weight:700;line-height:1.3;padding-right:22px}',
      '.cf-p{margin:0;font-size:12.5px;line-height:1.45;color:var(--cf-dim)}',
      '.cf-row{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}',
      '.cf-go{border:0;border-radius:9px;padding:8px 12px;font-size:12.5px;font-weight:700;background:var(--cf-accent);color:#fff}',
      '.cf-go:hover{filter:brightness(1.07)}',
      '.cf-later{border:1px solid var(--cf-line);border-radius:9px;padding:7px 11px;font-size:12.5px;font-weight:600;background:transparent;color:var(--cf-dim)}',
      '.cf-later:hover{color:var(--cf-ink)}',
      '.cf-x{position:absolute;top:8px;right:8px;border:0;background:transparent;color:var(--cf-dim);padding:6px;border-radius:8px;line-height:0}',
      '.cf-x:hover{background:var(--cf-soft);color:var(--cf-ink)}',
      '.cf-back{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;padding:16px;background:rgba(10,10,14,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);opacity:0;transition:opacity .25s ease}',
      '.cf-back.cf-in{opacity:1}',
      '.cf-card{position:relative;width:min(360px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--cf-bg);border:1px solid var(--cf-line);border-radius:18px;padding:22px 22px 18px;box-shadow:0 30px 90px rgba(0,0,0,.35);text-align:center;transform:translateY(10px) scale(.97);transition:transform .4s cubic-bezier(.2,.9,.25,1.15)}',
      '.cf-back.cf-in .cf-card{transform:none}',
      '.cf-card h2{margin:4px 0 6px;font-size:19px;font-weight:800;letter-spacing:-.01em}',
      '.cf-card .cf-p{max-width:30ch;margin:0 auto}',
      '.cf-qr{position:relative;margin:16px auto 10px;width:212px;padding:14px;border-radius:14px;background:#fff;border:1px solid #e7e5e0;color:#141414}',
      '.cf-qr svg{display:block;width:100%;height:auto;shape-rendering:crispEdges}',
      '.cf-qr .cf-mid{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 0 0 3px #fff;color:#141414}',
      '.cf-qr .cf-mid svg{width:24px;height:24px;shape-rendering:auto}',
      '.cf-small{font-size:11.5px;color:var(--cf-dim);margin:0}',
      '.cf-id{display:flex;align-items:center;justify-content:center;gap:8px;margin:12px auto 0;padding:6px 6px 6px 12px;border:1px dashed var(--cf-line);border-radius:10px;width:max-content;max-width:100%}',
      '.cf-id code{font:600 12.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--cf-ink)}',
      '.cf-copy{border:0;border-radius:7px;padding:5px 9px;font-size:11.5px;font-weight:700;background:var(--cf-soft);color:var(--cf-ink)}',
      '.cf-pay{display:block;margin:12px auto 0;width:100%;text-decoration:none;text-align:center;border-radius:10px;padding:11px 14px;font-size:13.5px;font-weight:700;background:var(--cf-accent);color:#fff}',
      '.cf-foot{margin:14px 0 0;font-size:11px;color:var(--cf-dim)}',
      '@media (prefers-reduced-motion: reduce){.cf-note,.cf-back,.cf-card{transition:opacity .2s ease!important;transform:none!important}.cf-ic svg{animation:none!important}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function theme(root) {
    root.classList.toggle('cf-dark', !!cfg.isDark());
    root.style.setProperty('--cf-accent', cfg.accent);
  }
  function done(why) { store.set(why); stop(); }
  function stop() { clearInterval(tick); clearTimeout(winTimer); }

  /* ---------- the corner note ---------- */
  function showNote(force) {
    if (note || modal) return;
    if (!force && (shown || store.get() || !cfg.canShow())) return; // canShow false: try again on the next tick
    shown = true; stop(); css();
    note = el('div', 'cf cf-note ' + (cfg.position === 'top-right' ? 'cf-tr' : 'cf-br'));
    note.setAttribute('role', 'complementary');
    note.setAttribute('aria-label', 'Support this project');
    theme(note);
    note.innerHTML =
      '<span class="cf-ic">' + CUP + '</span>' +
      '<p class="cf-t">Made this for fun.</p>' +
      '<p class="cf-p">' + esc(cfg.line || ('If ' + cfg.project + ' helped, you can buy me a coffee.')) + '</p>' +
      '<div class="cf-row"><button type="button" class="cf-go">Buy me a coffee</button>' +
      '<button type="button" class="cf-later">Maybe later</button></div>' +
      '<button type="button" class="cf-x" aria-label="Close and don\'t show again">' + X + '</button>';
    note.querySelector('.cf-go').addEventListener('click', function () { hideNote(); open(); });
    note.querySelector('.cf-later').addEventListener('click', function () { hideNote(); done('dismissed'); });
    note.querySelector('.cf-x').addEventListener('click', function () { hideNote(); done('dismissed'); });
    // Keys typed here (Space, arrows) should not reach a game underneath.
    note.addEventListener('keydown', function (e) { e.stopPropagation(); });
    document.body.appendChild(note);
    requestAnimationFrame(function () { requestAnimationFrame(function () { note && note.classList.add('cf-in'); }); });
  }
  function hideNote() {
    if (!note) return;
    var n = note; note = null;
    n.classList.remove('cf-in');
    setTimeout(function () { n.remove(); }, calm ? 0 : 350);
  }

  /* ---------- the QR card ---------- */
  function open() {
    if (modal) return;
    css(); hideNote(); store.set('opened'); stop();
    lastFocus = document.activeElement;
    modal = el('div', 'cf cf-back');
    theme(modal);
    var n = cfg.qr.n;
    modal.innerHTML =
      '<div class="cf-card" role="dialog" aria-modal="true" aria-labelledby="cf-h">' +
        '<button type="button" class="cf-x" aria-label="Close">' + X + '</button>' +
        '<span class="cf-ic" style="margin:0 auto">' + CUP + '</span>' +
        '<h2 id="cf-h">Buy Girish a coffee</h2>' +
        '<p class="cf-p">' + esc(cfg.project) + ' is free. If it made your day a little better, a coffee keeps the next one coming.</p>' +
        '<div class="cf-qr"><svg viewBox="0 0 ' + n + ' ' + n + '" role="img" aria-label="UPI QR code to pay ' + UPI_ID + '"><path d="' + cfg.qr.d + '" stroke="currentColor" fill="none"/></svg><span class="cf-mid">' + CUP + '</span></div>' +
        '<p class="cf-small">Scan with any UPI app: GPay, PhonePe, Paytm or BHIM</p>' +
        (touch && cfg.upi ? '<a class="cf-pay" href="' + cfg.upi + '">Pay with a UPI app</a>' : '') +
        '<div class="cf-id"><code>' + UPI_ID + '</code><button type="button" class="cf-copy">Copy</button></div>' +
        '<p class="cf-foot">Any amount is lovely. Thank you for trying my side projects.</p>' +
      '</div>';
    var card = modal.querySelector('.cf-card');
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    modal.querySelector('.cf-x').addEventListener('click', close);
    modal.querySelector('.cf-copy').addEventListener('click', function (e) {
      var b = e.currentTarget;
      var ok = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(UPI_ID).then(ok, function () {}); else ok();
    });
    modal.addEventListener('keydown', function (e) {
      e.stopPropagation(); // keep the game's keys out while the card is open
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {
        var f = card.querySelectorAll('button,a[href]');
        var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    });
    document.body.appendChild(modal);
    requestAnimationFrame(function () { requestAnimationFrame(function () { modal && modal.classList.add('cf-in'); }); });
    modal.querySelector('.cf-x').focus();
    try { cfg.onOpen(); } catch (e) {}
  }
  function close() {
    if (!modal) return;
    var m = modal; modal = null;
    m.classList.remove('cf-in');
    setTimeout(function () { m.remove(); }, calm ? 0 : 260);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    try { cfg.onClose(); } catch (e) {}
  }

  /* ---------- timing ---------- */
  function win() {
    if (shown || store.get() || winTimer) return;
    if (active < cfg.minBeforeWin) return;
    winTimer = setTimeout(function () { winTimer = 0; showNote(); }, cfg.winDelay);
  }
  function poke() { lastInput = Date.now(); }
  function checkRoute() { if (cfg.winRoutes && cfg.winRoutes.test(location.hash)) win(); }

  function init(o) {
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) cfg[k] = o[k];
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function (t) {
      addEventListener(t, poke, { passive: true, capture: true });
    });
    if (cfg.winRoutes) addEventListener('hashchange', checkRoute);
    if (store.get()) return; // already said no, or already saw the QR
    tick = setInterval(function () {
      // Only count time when the tab is open and someone touched it in the last 20 seconds.
      if (document.visibilityState === 'visible' && Date.now() - lastInput < 20000) active++;
      if (active >= cfg.activeSeconds) showNote();
    }, 1000);
  }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  window.CoffeeNudge = {
    init: init, win: win, open: open, close: close,
    preview: function () { showNote(true); }, // for testing: shows the note now
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} }
  };
})();

/* Twinly (browser version): the note shows after about 90 seconds of real use, or a few seconds after
   duplicates are found or a clean-up finishes. Never over a dialog. A coffee button also sits in the sidebar. */
(function () {
  window.CoffeeNudge.init({
    project: 'Twinly',
    line: 'If Twinly tidied up your photos, you can buy me a coffee.',
    upi: "upi://pay?pa=giribenna1@axl&pn=Girish%20Benna&cu=INR&tn=Coffee%20for%20Twinly",
    qr: { n: 49, d: "M0 0.5h7m2 0h2m1 0h3m2 0h1m2 0h1m1 0h2m1 0h1m1 0h2m2 0h3m2 0h1m3 0h1m1 0h7m-49 1h1m5 0h1m1 0h3m1 0h3m1 0h2m4 0h1m3 0h1m3 0h1m1 0h1m1 0h1m1 0h5m1 0h1m5 0h1m-49 1h1m1 0h3m1 0h1m3 0h3m1 0h2m2 0h1m4 0h1m1 0h4m1 0h1m1 0h1m1 0h1m1 0h1m2 0h2m1 0h1m1 0h3m1 0h1m-49 1h1m1 0h3m1 0h1m4 0h1m3 0h2m4 0h1m1 0h1m1 0h3m6 0h1m2 0h1m1 0h1m2 0h1m1 0h3m1 0h1m-49 1h1m1 0h3m1 0h1m3 0h2m2 0h6m2 0h9m4 0h1m6 0h1m1 0h3m1 0h1m-49 1h1m5 0h1m1 0h1m1 0h1m2 0h3m2 0h1m3 0h1m3 0h2m1 0h1m3 0h3m1 0h2m3 0h1m5 0h1m-49 1h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7m-41 1h1m2 0h3m1 0h1m1 0h1m3 0h2m3 0h1m2 0h6m2 0h1m1 0h2m-37 1h4m2 0h2m4 0h3m2 0h6m2 0h1m1 0h1m2 0h1m1 0h1m1 0h1m1 0h1m1 0h2m3 0h1m-48 1h1m1 0h2m1 0h1m1 0h2m2 0h3m1 0h1m3 0h2m2 0h1m2 0h3m1 0h1m1 0h1m2 0h5m2 0h1m1 0h3m-47 1h1m2 0h2m1 0h1m1 0h2m2 0h2m2 0h3m1 0h1m2 0h2m3 0h3m1 0h2m1 0h1m1 0h3m1 0h2m3 0h1m-47 1h1m1 0h2m3 0h1m1 0h3m3 0h1m3 0h1m1 0h2m1 0h1m1 0h1m1 0h1m1 0h2m2 0h4m8 0h1m-47 1h1m1 0h1m2 0h2m1 0h1m2 0h1m1 0h1m2 0h1m2 0h1m2 0h3m2 0h1m3 0h2m1 0h3m1 0h3m3 0h1m2 0h2m-49 1h2m1 0h1m1 0h1m2 0h4m3 0h1m3 0h3m1 0h1m9 0h1m2 0h4m1 0h2m1 0h1m2 0h1m-48 1h1m3 0h1m1 0h1m2 0h1m5 0h2m1 0h1m4 0h2m2 0h1m1 0h1m2 0h2m1 0h1m2 0h1m2 0h6m-44 1h1m6 0h1m2 0h2m2 0h2m1 0h1m4 0h3m10 0h1m2 0h2m1 0h1m1 0h3m-45 1h8m1 0h5m1 0h1m1 0h3m1 0h1m3 0h1m1 0h1m2 0h3m1 0h5m1 0h2m1 0h2m-49 1h1m2 0h1m4 0h2m1 0h1m2 0h1m1 0h3m2 0h4m1 0h1m3 0h1m1 0h3m2 0h3m1 0h2m1 0h2m-40 1h1m3 0h1m3 0h4m2 0h2m1 0h1m1 0h1m1 0h1m1 0h2m1 0h3m1 0h1m2 0h4m1 0h1m1 0h1m-47 1h1m1 0h3m3 0h1m2 0h1m1 0h1m1 0h1m1 0h1m1 0h2m2 0h1m1 0h2m3 0h1m1 0h5m4 0h4m1 0h1m1 0h1m-49 1h1m4 0h2m4 0h1m1 0h1m2 0h1m1 0h1m1 0h2m3 0h1m1 0h2m1 0h3m3 0h3m1 0h1m2 0h6m-47 1h1m4 0h1m1 0h3m4 0h2m1 0h5m2 0h3m3 0h2m2 0h1m1 0h2m2 0h1m1 0h1m1 0h2m-46 1h7m2 0h1m1 0h1m1 0h1m2 0h1m2 0h6m2 0h1m1 0h1m1 0h1m1 0h2m1 0h1m1 0h5m1 0h1m-47 1h1m1 0h1m1 0h1m3 0h2m1 0h1m8 0h1m1 0h1m3 0h1m2 0h1m1 0h1m1 0h3m1 0h4m3 0h1m1 0h1m-46 1h4m1 0h1m1 0h1m2 0h1m3 0h3m1 0h2m1 0h1m1 0h1m1 0h3m1 0h4m1 0h3m1 0h2m1 0h1m1 0h4m-47 1h2m1 0h1m3 0h2m4 0h3m2 0h4m3 0h1m1 0h1m3 0h2m1 0h2m1 0h1m1 0h1m3 0h1m2 0h1m-48 1h2m1 0h6m6 0h3m3 0h7m1 0h1m5 0h1m2 0h1m1 0h8m-46 1h1m5 0h1m5 0h1m1 0h1m3 0h1m4 0h1m1 0h1m3 0h4m1 0h1m1 0h1m2 0h2m1 0h1m1 0h3m-49 1h5m1 0h1m7 0h2m2 0h1m3 0h5m2 0h4m1 0h1m1 0h1m1 0h1m1 0h1m1 0h2m2 0h1m1 0h1m-46 1h2m2 0h1m3 0h2m1 0h2m1 0h2m1 0h1m2 0h1m1 0h1m1 0h1m1 0h1m2 0h1m2 0h2m1 0h2m4 0h4m-47 1h1m2 0h1m1 0h2m1 0h4m1 0h1m2 0h1m2 0h1m2 0h1m2 0h1m1 0h1m2 0h1m3 0h5m3 0h3m1 0h1m-48 1h1m2 0h3m1 0h1m4 0h7m1 0h2m2 0h2m8 0h2m1 0h2m2 0h3m2 0h3m-48 1h2m1 0h3m1 0h1m1 0h1m1 0h1m1 0h1m1 0h4m2 0h1m1 0h1m2 0h4m3 0h2m2 0h1m1 0h4m2 0h2m-46 1h1m4 0h2m4 0h4m2 0h1m3 0h2m1 0h1m1 0h1m2 0h1m1 0h1m4 0h1m2 0h1m2 0h1m-45 1h5m1 0h1m3 0h3m2 0h2m2 0h3m2 0h2m5 0h2m3 0h1m3 0h1m2 0h2m-44 1h2m1 0h2m1 0h1m1 0h1m3 0h1m1 0h1m3 0h2m1 0h1m3 0h1m2 0h2m1 0h1m3 0h2m3 0h4m1 0h3m-46 1h1m2 0h3m1 0h1m1 0h1m1 0h2m2 0h1m4 0h1m1 0h1m1 0h1m1 0h1m1 0h4m1 0h1m1 0h1m1 0h4m2 0h1m1 0h1m-46 1h1m1 0h1m1 0h1m1 0h2m1 0h1m2 0h2m2 0h1m1 0h4m1 0h1m1 0h2m1 0h1m1 0h1m3 0h2m1 0h1m3 0h2m-45 1h1m3 0h4m1 0h1m2 0h7m1 0h1m2 0h2m2 0h3m4 0h1m1 0h4m3 0h4m-47 1h3m3 0h1m1 0h7m2 0h1m2 0h2m1 0h1m2 0h1m2 0h1m1 0h4m4 0h5m1 0h2m-48 1h3m3 0h1m1 0h3m1 0h1m3 0h1m2 0h9m2 0h1m1 0h2m1 0h4m1 0h8m-40 1h1m1 0h3m1 0h2m2 0h5m3 0h2m1 0h1m1 0h2m2 0h6m3 0h1m-45 1h7m1 0h2m1 0h3m4 0h2m2 0h1m1 0h1m1 0h4m1 0h1m2 0h3m3 0h1m1 0h1m1 0h3m-47 1h1m5 0h1m1 0h2m2 0h4m1 0h1m1 0h2m1 0h1m3 0h2m1 0h1m3 0h4m3 0h1m3 0h1m1 0h1m-47 1h1m1 0h3m1 0h1m1 0h1m1 0h1m1 0h2m2 0h2m1 0h1m2 0h5m3 0h1m1 0h2m1 0h2m1 0h7m1 0h2m-48 1h1m1 0h3m1 0h1m2 0h6m1 0h1m4 0h2m2 0h3m2 0h3m2 0h1m2 0h1m1 0h3m5 0h1m-49 1h1m1 0h3m1 0h1m2 0h1m3 0h1m3 0h1m1 0h2m5 0h3m6 0h1m1 0h2m1 0h3m2 0h1m-46 1h1m5 0h1m2 0h2m1 0h4m2 0h4m1 0h1m1 0h2m1 0h1m1 0h1m1 0h2m2 0h1m2 0h1m4 0h1m1 0h2m-48 1h7m4 0h1m2 0h1m1 0h1m1 0h1m3 0h2m2 0h2m1 0h1m2 0h1m3 0h1m1 0h3m5 0h3" },
    activeSeconds: 90,
    minBeforeWin: 20,
    winDelay: 3500,
    position: 'bottom-right',
    accent: '#4F46E5',
    canShow: function () { var m = document.getElementById('modal-root'); return !(m && m.children.length); }
  });

  function ready() {
    // Sidebar button, under the drive card
    var side = document.querySelector('nav.side');
    if (side && !document.getElementById('cf-side')) {
      var st = document.createElement('style');
      st.textContent = '#cf-side{margin-top:auto;color:#F6C177;font-weight:600}#cf-side:hover{background:var(--side-2);color:#FFD9A0}#cf-side~.drive,#cf-side~.small{margin-top:8px!important}';
      document.head.appendChild(st);
      var b = document.createElement('button');
      b.className = 'nav'; b.id = 'cf-side'; b.type = 'button';
      b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z"/><path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c0 1 1 1.3 1 2.3M12 3.5c0 1 1 1.3 1 2.3"/></svg>' + 'Buy me a coffee';
      b.addEventListener('click', function () { window.CoffeeNudge.open(); });
      side.insertBefore(b, side.querySelector('.drive')); // sits above the drive card and the browser note
    }
    // A finished scan with results, or a finished clean-up, counts as a win
    ['s-results', 's-done'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      new MutationObserver(function () { if (el.classList.contains('on')) window.CoffeeNudge.win(); })
        .observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();

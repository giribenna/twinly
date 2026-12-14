/* Starts the browser version: registers the service worker and checks browser support. */
'use strict';
(function () {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => {
      // First visit: reload once so the service worker controls the page (thumbnails + faster AI sorting).
      if (!navigator.serviceWorker.controller && !sessionStorage.getItem('twReloaded')) {
        sessionStorage.setItem('twReloaded', '1');
        navigator.serviceWorker.ready.then(() => location.reload());
      }
    }).catch(() => {});
  }
  document.addEventListener('DOMContentLoaded', () => {
    const side = document.querySelector('.side');
    const note = document.createElement('div');
    note.className = 'small';
    note.style.cssText = 'margin-top:auto;padding:12px;border-radius:12px;background:#1F2130;color:#A3A7B7;line-height:1.5';
    note.textContent = 'Runs in your browser. Your files never leave this computer.';
    side.appendChild(note);
    if (!window.tw.supported) {
      const d = document.createElement('div');
      d.className = 'scrim';
      d.innerHTML = '<div class="modal" role="alertdialog" aria-modal="true"><h2 style="font-size:20px">Open Twinly in Chrome or Edge</h2><p class="muted" style="margin:0">Twinly needs permission to open folders on your computer, which only desktop Chrome and Microsoft Edge support. Copy this page’s address into one of them to continue.</p></div>';
      document.body.appendChild(d);
    }
  });
})();

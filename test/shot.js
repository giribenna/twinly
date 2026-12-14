// Dev-only: drives the UI and saves screenshots of each screen.
const { app } = require('electron');
const fs = require('fs');
require('../src/main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_ev, level, msg) => { if (level >= 2) console.log('CONSOLE', msg); });
  w.webContents.once('did-finish-load', async () => {
    const run = (js) => w.webContents.executeJavaScript(js);
    const shot = async (n) => { await wait(700); fs.writeFileSync('/tmp/shots/' + n + '.png', (await w.webContents.capturePage()).toPNG()); console.log('shot', n); };
    try {
      await wait(800);
      await shot('0-empty');
      await run(`addFolders(['/tmp/tw/A','/tmp/tw/B','/tmp/tw/C'])`); await shot('1-setup');
      await run(`startScan()`);
      await wait(4000); await shot('3-results');
      await run(`S.tab='Similar'; rResults()`); await shot('3b-similar');
      await run(`compare()`); await shot('3c-compare'); await run('closeModal()');
      await wait(4000);
      await run(`go('categories')`); await shot('4-categories-real');
      await run(`const cs=['People','Nature','Food','Pets & animals','Places & trips','Screenshots','Documents & receipts','Blurry & dark','Events'];let i=0;for(const f of S.data.files){if(f.img)S.cats.map.set(f.p,{cat:cs[i++%cs.length],t:0,cam:i%2?'Apple iPhone 14':'Canon EOS R6'});} S.cats.modelOk=true;S.cats.status='done';rCategories()`); await shot('4b-categories');
      await run(`S.catTab='camera';rCategories()`); await shot('4c-camera');
      await run(`S.catTab='content';document.querySelector('[data-a=cat-open]').click()`); await shot('4d-gallery');
      await run(`S.cons.dest='/tmp/lib';go('consolidate');refreshDest()`); await shot('5-consolidate');
      await run(`runConsolidate()`); await wait(2000); await shot('6-done-consolidate');
      await run(`go('results')`); await wait(300);
      await run(`runRemove('bin')`); await wait(2500); await shot('7-done-remove');
      await run(`restoreId(S.last.id)`); await wait(1500); await shot('8-undone');
      // fake scanning state for a visual check
      await run(`S.scan={running:true,paused:false,stage:'visual',done:5,total:10,current:'D:\\\\Phone backup\\\\Camera\\\\IMG_4821.HEIC',found:{groups:412,files:1284,bytes:7.3e9},samples:S.data.files.filter(f=>f.img).slice(0,8).map(f=>({p:f.p,n:2})),pct:64,t0:Date.now()-60000,indexed:28700,method:'visual'};go('scanning')`); await shot('2-scanning');
    } catch (e) { console.log('ERR', e); }
    app.exit(0);
  });
});

// Builds the browser version into docs/ (served by GitHub Pages).
// Usage: node scripts/build-web.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs');
const cp = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// Shared UI
cp(path.join(root, 'src/ui/app.js'), path.join(out, 'app.js'));
cp(path.join(root, 'src/ui/app.css'), path.join(out, 'app.css'));
for (const f of fs.readdirSync(path.join(root, 'src/ui/fonts'))) cp(path.join(root, 'src/ui/fonts', f), path.join(out, 'fonts', f));
cp(path.join(root, 'src/icon.png'), path.join(out, 'icon.png'));

// Browser-only files
for (const f of fs.readdirSync(path.join(root, 'web'))) cp(path.join(root, 'web', f), path.join(out, f));

// Third-party libraries used in the browser
cp(require.resolve('exifr/dist/full.esm.mjs'), path.join(out, 'vendor/exifr.mjs'));
cp(path.join(root, 'node_modules/libheif-js/libheif-wasm/libheif-bundle.mjs'), path.join(out, 'vendor/libheif-bundle.mjs'));
cp(path.join(root, 'node_modules/libheif-js/LICENSE'), path.join(out, 'vendor/libheif-LICENSE.txt'));

// index.html: same shell as the desktop app, minus its CSP, plus the browser scripts
let html = fs.readFileSync(path.join(root, 'src/ui/index.html'), 'utf8');
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '')
  .replace('<title>Twinly</title>', '<title>Twinly — find duplicate photos and files</title>\n<meta name="description" content="Find duplicate and look-alike photos, sort photos into categories and tidy them into one library. Runs in your browser; files never leave your computer.">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="favicon.svg" type="image/svg+xml">\n<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">')
  .replace('<script src="app.js"></script>', '<script src="tw-web.js"></script>\n<script src="boot-web.js"></script>\n<script src="app.js"></script>\n<script src="coffee.js" defer></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('Built', out);

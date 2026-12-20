# Twinly

A Windows desktop app that finds duplicate photos and files, including photos that only look alike, sorts photos into categories on-device, and gathers everything into one tidy library.

## Features

- **Find duplicates three ways**: exact copies (byte-for-byte), visually similar photos (resized, re-saved, slightly cropped or converted), and same name + size.
- **Review before anything moves**: groups with thumbnails, match percentage, auto-pick rules (highest resolution, oldest, largest, shortest path) and per-file keep/remove.
- **Safe removal with undo**: removed files go to a hidden Twinly Bin on the same drive and can be restored for 30 days.
- **Categories**: People, Places & trips, Nature, Food, Pets & animals, Events, Screenshots, Documents & receipts, Blurry & dark. Also by date and camera. Text search ("beach", "receipt", "dog").
- **Consolidate**: copy or move unique files into one library, organized by category, year/month, year, original folders or file type, with optional rename to date taken.
- **Private**: everything runs on your PC. Photo sorting uses an on-device CLIP model that downloads once (~150 MB) on first use.

## Use it in your browser

Open **https://giribenna.github.io/twinly/** in desktop **Chrome** or **Microsoft Edge**. Nothing to install, and your files never leave your computer: folders are opened with the browser's File System Access permission and everything runs locally.

- The first time photos are sorted into categories, the browser downloads the on-device sorting model once (~150 MB) and caches it.
- Firefox and Safari can't open whole folders for a website, so they aren't supported.
- Removed files go to a hidden `.TwinlyBin` folder inside each scanned folder and can be restored from History for 30 days.

## Like it?

Twinly is free and made for fun. If it tidied up your photos, you can buy me a coffee from the button at the bottom of the sidebar in the browser version (UPI: `giribenna1@axl`).

## Install the desktop app

Download `Twinly-Setup-x.y.z.exe` from [Releases](../../releases) and run it. It installs per-user, no admin rights needed.

The installer isn't code-signed yet, so Windows SmartScreen or Smart App Control may block it. See [Signing](#signing).

## Build from source

### Browser version (GitHub Pages)

The browser version lives in `docs/`, built from the shared UI in `src/ui/` plus the browser-only files in `web/`:

```bash
npm install
npm run build:web    # writes docs/
```

GitHub Pages serves `docs/` from the `main` branch (Settings → Pages → Branch: main, folder: /docs).

### Desktop app

Requires Node.js 20+.

```bash
npm install
npm start            # run the app in development
npm run dist         # package the app folder: dist/win-unpacked
makensis build/installer.nsi   # build dist/Twinly-Setup-1.0.0.exe (needs NSIS)
```

When building on Linux for Windows, install the Windows build of sharp too:

```bash
npm install --os=win32 --os=linux --cpu=x64 sharp
```

## Project layout

```
src/
  main.js                     Electron main process: window, IPC, thumbnails
  preload.js                  Safe bridge between UI and main process
  engine/scan-worker.js       Folder walk, hashing, visual matching (dHash), grouping
  engine/categorize-worker.js On-device CLIP categories and search
  engine/image.js             Image decoding (JPEG/PNG/WebP/HEIC/RAW previews), metadata, quality
  engine/ops.js               Twinly Bin, restore, empty, consolidate
  ui/                         HTML/CSS/JS interface
web/                          Browser version: File System Access API, workers, service worker
docs/                         Built browser version served by GitHub Pages
build/
  installer.nsi               NSIS installer script
  icon.ico, icon.png          App icon
```

## Signing

To stop Windows from blocking the app, sign `Twinly.exe`, the native modules and the installer with a trusted code-signing certificate (for example Azure Artifact Signing or a certificate from a CA such as Sectigo or DigiCert).

## Known limitations

- Face grouping (naming people) and grouping by place are not built yet.
- RAW files are compared using their embedded preview image.

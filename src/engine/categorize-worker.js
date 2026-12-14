// Runs in a worker thread: sorts photos into categories on-device with CLIP, and answers text searches.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const { loadImage, readMeta, quality } = require('./image');

const MODEL_ID = 'Xenova/clip-vit-base-patch32';
const CATEGORIES = {
  'People': ['a photo of a person', 'a group photo of people', 'a selfie', 'a portrait of a person', 'a photo of a family'],
  'Places & trips': ['a travel photo of a famous landmark', 'a photo of a city street', 'a photo of a temple or monument', 'a tourist photo of a building'],
  'Nature': ['a landscape photo of nature', 'a photo of mountains', 'a photo of a beach and the sea', 'a photo of trees, flowers or a garden', 'a photo of a sunset sky'],
  'Food': ['a photo of food', 'a photo of a meal on a plate', 'a photo of a drink or dessert'],
  'Pets & animals': ['a photo of a dog', 'a photo of a cat', 'a photo of an animal', 'a photo of a bird'],
  'Events': ['a photo of a wedding', 'a photo of a birthday party with cake', 'a photo of a festival celebration', 'a photo of people dancing at a party'],
  'Screenshots': ['a screenshot of a phone screen', 'a screenshot of a computer screen', 'a screenshot of a chat app'],
  'Documents & receipts': ['a photo of a document with text', 'a photo of a receipt', 'a scanned paper page', 'a photo of an id card or certificate'],
  '_other': ['a photo of an object', 'a photo of a room interior', 'a photo of a car', 'an abstract pattern']
};
const NAMES = Object.keys(CATEGORIES);

const { files, modelDir, cacheFile } = workerData;
let T, processor, vision, tokenizer, textModel, modelOk = false;
const embeds = new Map(); // key → Float32Array(512)

function normalize(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; s = Math.sqrt(s) || 1; const o = new Float32Array(v.length); for (let i = 0; i < v.length; i++) o[i] = v[i] / s; return o; }
function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
const keyOf = (f) => f.p + '|' + f.s + '|' + Math.round(f.m);

function loadCache() {
  try {
    const idx = JSON.parse(fs.readFileSync(cacheFile + '.json', 'utf8'));
    const buf = fs.readFileSync(cacheFile + '.bin');
    const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    idx.forEach((k, i) => embeds.set(k, all.slice(i * 512, i * 512 + 512)));
  } catch (_) { /* no cache yet */ }
}
function saveCache() {
  try {
    const keys = [...embeds.keys()];
    const all = new Float32Array(keys.length * 512);
    keys.forEach((k, i) => all.set(embeds.get(k), i * 512));
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile + '.bin', Buffer.from(all.buffer));
    fs.writeFileSync(cacheFile + '.json', JSON.stringify(keys));
  } catch (_) { /* best effort */ }
}

async function loadModel() {
  T = require('@huggingface/transformers');
  T.env.cacheDir = modelDir;
  T.env.allowLocalModels = false;
  const files = {};
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.file && p.total) {
      files[p.file] = [p.loaded, p.total];
      let l = 0, t = 0; for (const [a, b] of Object.values(files)) { l += a; t += b; }
      parentPort.postMessage({ type: 'progress', stage: 'model', done: l, total: t });
    }
  };
  processor = await T.AutoProcessor.from_pretrained(MODEL_ID, { progress_callback });
  tokenizer = await T.AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback });
  vision = await T.CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8', progress_callback });
  textModel = await T.CLIPTextModelWithProjection.from_pretrained(MODEL_ID, { dtype: 'q8', progress_callback });
}

async function embedTexts(texts) {
  const inputs = tokenizer(texts, { padding: true, truncation: true });
  const { text_embeds } = await textModel(inputs);
  const d = text_embeds.dims[1];
  return texts.map((_, i) => normalize(text_embeds.data.slice(i * d, i * d + d)));
}
async function embedImage(img) {
  const { data, info } = await img.clone().resize(224, 224, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = new T.RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), info.width, info.height, 3);
  const inputs = await processor(raw);
  const { image_embeds } = await vision(inputs);
  return normalize(image_embeds.data);
}

let catVecs = null;
async function buildCategoryVectors() {
  catVecs = [];
  for (const n of NAMES) {
    const vs = await embedTexts(CATEGORIES[n]);
    const m = new Float32Array(vs[0].length);
    vs.forEach((v) => { for (let i = 0; i < m.length; i++) m[i] += v[i]; });
    catVecs.push(normalize(m));
  }
}
function classify(e) {
  const logits = catVecs.map((c) => 100 * dot(e, c));
  const mx = Math.max(...logits);
  const ex = logits.map((l) => Math.exp(l - mx)); const sum = ex.reduce((a, b) => a + b, 0);
  let best = 0; for (let i = 1; i < ex.length; i++) if (ex[i] > ex[best]) best = i;
  const prob = ex[best] / sum;
  const name = NAMES[best];
  if (name === '_other' || prob < 0.3) return 'Uncategorized';
  return name;
}

const SHOT_RE = /screenshot|screen shot|screen_shot|^scr_|^screen[-_]/i;

async function run() {
  loadCache();
  try { await loadModel(); await buildCategoryVectors(); modelOk = true; } catch (e) {
    parentPort.postMessage({ type: 'model-error', message: String(e && e.message || e) });
  }
  const out = {};
  let done = 0, dirty = 0;
  for (const f of files) {
    const rec = { cat: 'Uncategorized', t: 0, cam: '' };
    try {
      const m = await readMeta(f.p); rec.t = m.taken; rec.cam = m.camera;
      const img = await loadImage(f.p);
      if (img) {
        const q = await quality(img);
        if (q.brightness < 30) rec.cat = 'Blurry & dark';
        else if (q.sharpness < 12) rec.cat = 'Blurry & dark';
        else if (SHOT_RE.test(path.basename(f.p))) rec.cat = 'Screenshots';
        if (modelOk) {
          const k = keyOf(f);
          let e = embeds.get(k);
          if (!e) { e = await embedImage(img); embeds.set(k, e); dirty++; }
          if (rec.cat === 'Uncategorized') rec.cat = classify(e);
        }
      }
    } catch (_) { /* leave uncategorized */ }
    out[f.p] = rec;
    done++;
    if (done % 25 === 0 || done === files.length) {
      parentPort.postMessage({ type: 'progress', stage: 'sort', done, total: files.length, partial: out, modelOk });
      for (const k in out) delete out[k];
    }
    if (dirty >= 300) { saveCache(); dirty = 0; }
  }
  if (dirty) saveCache();
  parentPort.postMessage({ type: 'done', modelOk, partial: out });
}

parentPort.on('message', async (m) => {
  if (m && m.cmd === 'search') {
    try {
      if (!modelOk) return parentPort.postMessage({ type: 'search', id: m.id, results: [], error: 'model' });
      const [q] = await embedTexts(['a photo of ' + m.q]);
      const byKey = new Map(files.map((f) => [keyOf(f), f.p]));
      const scored = [];
      for (const [k, e] of embeds) { const p = byKey.get(k); if (p) scored.push([dot(q, e), p]); }
      scored.sort((a, b) => b[0] - a[0]);
      const top = scored.filter((s) => s[0] > 0.2).slice(0, 80).map((s) => s[1]);
      parentPort.postMessage({ type: 'search', id: m.id, results: top });
    } catch (e) { parentPort.postMessage({ type: 'search', id: m.id, results: [], error: String(e) }); }
  }
});

run().catch((e) => parentPort.postMessage({ type: 'error', message: String(e && e.stack || e) }));

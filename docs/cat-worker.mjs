// Browser categorize worker: on-device CLIP categories + text search. Model downloads once and is cached by the browser.
import { decode, pixels, quality, readMeta } from './img.mjs';

const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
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
const SHOT_RE = /screenshot|screen shot|screen_shot|^scr_|^screen[-_]/i;

let T, processor, vision, tokenizer, textModel, modelOk = false, catVecs = null;
const embeds = []; // [path, Float32Array]
let items = [];

function normalize(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; s = Math.sqrt(s) || 1; const o = new Float32Array(v.length); for (let i = 0; i < v.length; i++) o[i] = v[i] / s; return o; }
function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

async function loadModel() {
  T = await import(TF_URL);
  T.env.allowLocalModels = false;
  if (T.env.backends && T.env.backends.onnx && T.env.backends.onnx.wasm) T.env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const files = {};
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.file && p.total) {
      files[p.file] = [p.loaded, p.total]; let l = 0, t = 0; for (const [a, b] of Object.values(files)) { l += a; t += b; }
      postMessage({ type: 'progress', stage: 'model', done: l, total: t });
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
async function embedImage(bmp) {
  const rgba = pixels(bmp, 224, 224, 'cover');
  const rgb = new Uint8ClampedArray(224 * 224 * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2]; }
  const inputs = await processor(new T.RawImage(rgb, 224, 224, 3));
  const { image_embeds } = await vision(inputs);
  return normalize(image_embeds.data);
}
async function buildCategoryVectors() {
  catVecs = [];
  for (const n of NAMES) {
    const vs = await embedTexts(CATEGORIES[n]); const m = new Float32Array(vs[0].length);
    vs.forEach((v) => { for (let i = 0; i < m.length; i++) m[i] += v[i]; });
    catVecs.push(normalize(m));
  }
}
function classify(e) {
  const logits = catVecs.map((c) => 100 * dot(e, c)); const mx = Math.max(...logits);
  const ex = logits.map((l) => Math.exp(l - mx)); const sum = ex.reduce((a, b) => a + b, 0);
  let best = 0; for (let i = 1; i < ex.length; i++) if (ex[i] > ex[best]) best = i;
  return NAMES[best] === '_other' || ex[best] / sum < 0.3 ? 'Uncategorized' : NAMES[best];
}

async function run() {
  try { await loadModel(); await buildCategoryVectors(); modelOk = true; } catch (e) { postMessage({ type: 'model-error', message: String(e && e.message || e) }); }
  const out = {}; let done = 0;
  for (const it of items) {
    const rec = { cat: 'Uncategorized', t: 0, cam: '' };
    try {
      const file = await it.handle.getFile();
      const m = await readMeta(file); rec.t = m.taken; rec.cam = m.camera;
      const bmp = await decode(file);
      if (bmp) {
        const q = quality(bmp);
        if (q.brightness < 30 || q.sharpness < 12) rec.cat = 'Blurry & dark';
        else if (SHOT_RE.test(file.name)) rec.cat = 'Screenshots';
        if (modelOk) { const e = await embedImage(bmp); embeds.push([it.p, e]); if (rec.cat === 'Uncategorized') rec.cat = classify(e); }
        bmp.close();
      }
    } catch (_) { /* leave uncategorized */ }
    out[it.p] = rec; done++;
    if (done % 10 === 0 || done === items.length) {
      postMessage({ type: 'progress', stage: 'sort', done, total: items.length, partial: { ...out }, modelOk });
      for (const k in out) delete out[k];
    }
  }
  postMessage({ type: 'done', modelOk, partial: out });
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.cmd === 'start') { items = m.items; run().catch((err) => postMessage({ type: 'error', message: String(err && err.stack || err) })); }
  if (m.cmd === 'search') {
    try {
      if (!modelOk) return postMessage({ type: 'search', id: m.id, results: [] });
      const [q] = await embedTexts(['a photo of ' + m.q]);
      const scored = embeds.map(([p, v]) => [dot(q, v), p]).sort((a, b) => b[0] - a[0]);
      postMessage({ type: 'search', id: m.id, results: scored.filter((s) => s[0] > 0.2).slice(0, 80).map((s) => s[1]) });
    } catch (err) { postMessage({ type: 'search', id: m.id, results: [] }); }
  }
};

// Mirage: describe an image as a structured record (scene, grounded objects
// with boxes/masks, OCR text, relations, events, reasoning trace).
import { Cact } from './cact.js';
import { VisionModel, CANVAS } from './vision.js';
import { Decoder } from './decoder.js';
import { Reader } from './reader.js';
import { Tokenizer } from './tokenizer.js';
import { letterbox, decodeImage, isRGB } from './image.js';
import { linear } from './ops.js';
import { rasterise, rle, polygons } from './masks.js';
import { parseRecord } from './record.js';

// description languages the released model was trained for (the tokenizer has more tags)
export const LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'nl', 'pl'];
export const SECTIONS = ['scene', 'objects', 'regions', 'text', 'relations', 'events', 'reasoning'];
export const FIELDS = ['bbox', 'score', 'point', 'position', 'mask', 'description', 'count'];
const DEFAULT_FIELDS = ['bbox', 'score', 'mask', 'position', 'description'];
const MASK_FORMATS = ['largest', 'merged', 'polygons', 'bitmap'];
const N_OBJ = 64, N_TXT = 32;

const sig = (x) => 1 / (1 + Math.exp(-x));

function num(o, k, def, lo, hi) {
  if (o[k] === undefined || o[k] === null) return def;
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`${k} must be a number from ${lo} to ${hi}`);
  return v;
}
function int(o, k, def, lo, hi) {
  const v = num(o, k, def, lo, hi);
  if (!Number.isInteger(v)) throw new Error(`${k} must be a whole number of at least ${lo}`);
  return v;
}
function bool(o, k, def) {
  if (o[k] === undefined) return def;
  if (typeof o[k] !== 'boolean') throw new Error(`${k} must be true or false`);
  return o[k];
}
function names(o, k, allowed, def) {
  if (o[k] === undefined) return def;
  if (!Array.isArray(o[k])) throw new Error(`${k} must be a list of names`);
  for (const n of o[k]) if (!allowed.includes(n)) throw new Error(`${k} has an unknown name ${JSON.stringify(n)}`);
  return [...new Set(o[k])];
}

export function normaliseOptions(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) throw new Error('options must be an object');
  const known = new Set(['sections', 'fields', 'mask_format', 'conf', 'text_conf', 'iou', 'nms', 'agnostic_nms', 'max_objects',
    'max_text_lines', 'max_tokens', 'mask_threshold', 'mask_tolerance', 'language', 'form', 'keyword_bias']);
  for (const k of Object.keys(options)) if (!known.has(k)) throw new Error(`option ${JSON.stringify(k)} has an unknown name`);
  const lang = options.language ?? 'en';
  if (!LANGUAGES.includes(lang)) throw new Error(`language must be one of ${LANGUAGES.join(', ')}`);
  const maskFormat = options.mask_format ?? 'largest';
  if (!MASK_FORMATS.includes(maskFormat)) throw new Error('mask_format must be largest, merged, polygons or bitmap');
  return {
    sections: names(options, 'sections', SECTIONS, SECTIONS),
    fields: names(options, 'fields', FIELDS, DEFAULT_FIELDS),
    maskFormat,
    conf: num(options, 'conf', 0.3, 0, 1),
    textConf: num(options, 'text_conf', 0.3, 0, 1),
    iou: num(options, 'iou', 0.7, 0, 1),
    nms: bool(options, 'nms', false),
    agnosticNms: bool(options, 'agnostic_nms', false),
    maxObjects: int(options, 'max_objects', N_OBJ, 1, N_OBJ),
    maxTextLines: int(options, 'max_text_lines', N_TXT, 1, N_TXT),
    maxTokens: int(options, 'max_tokens', 768, 1, 1536),
    maskThreshold: num(options, 'mask_threshold', 0.5, 0.001, 0.999),
    maskTolerance: num(options, 'mask_tolerance', 1.5, 0, 100),
    language: lang,
  };
}

const iouOf = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
};

export class Mirage {
  constructor(bytes, devOpts = {}) {
    this.cact = new Cact(bytes);
    this.dev = devOpts;
    this.tokenizer = new Tokenizer(this.cact.bytes('tokenizer'));
    this.vision = new VisionModel(this.cact, devOpts);
    this.decoder = new Decoder(this.cact, devOpts);
    this.reader = new Reader(this.cact, devOpts);
    this.refBase = this.tokenizer.size; // 8203: 64 object then 32 text reference tokens
    this.V = this.decoder.V;
    if (this.V !== this.refBase + N_OBJ + N_TXT) throw new Error('unexpected vocabulary layout');
  }

  static async load(source, devOpts) {
    let bytes = source;
    if (typeof source === 'string' || source instanceof URL) {
      const s = String(source);
      if (/^https?:|\//.test(s)) {
        const r = await fetch(s);
        if (!r.ok) throw new Error(`download failed: ${r.status} ${s}`);
        bytes = new Uint8Array(await r.arrayBuffer());
      } else {
        throw new Error('Mirage.load expects a URL or Uint8Array in browser builds');
      }
    }
    return new Mirage(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), devOpts);
  }

  _image(image) {
    if (isRGB(image)) return { width: image.width, height: image.height, data: image.data };
    if (image instanceof Uint8Array || image instanceof ArrayBuffer || (typeof Buffer !== 'undefined' && Buffer.isBuffer(image))) return decodeImage(image);
    throw new Error('image must be PNG/JPEG bytes or {data, width, height} packed RGB');
  }

  // proposals of one kind (0 objects, 1 text) on the 64x64 grid
  _proposals(det, kind, conf, maxN, vh8, vw8, lb, img) {
    const peaks = [];
    for (let i = 0; i < vh8; i++) for (let j = 0; j < vw8; j++) {
      const v = det[(i * 64 + j) * 10 + kind];
      if (sig(v) < conf) continue;
      let ok = true;
      for (let di = -1; di <= 1 && ok; di++) for (let dj = -1; dj <= 1; dj++) {
        const a = i + di, b = j + dj;
        if ((di || dj) && a >= 0 && b >= 0 && a < vh8 && b < vw8 && det[(a * 64 + b) * 10 + kind] > v) { ok = false; break; }
      }
      if (ok) peaks.push({ score: sig(v), i, j });
    }
    peaks.sort((a, b) => b.score - a.score);
    const out = [];
    for (const p of peaks) {
      if (out.length >= maxN) break;
      const o = (p.i * 64 + p.j) * 10;
      const w = Math.abs(det[o + 2 + kind * 2]), h = Math.abs(det[o + 3 + kind * 2]);
      const xc = p.j + det[o + 6 + kind * 2], yc = p.i + det[o + 7 + kind * 2];
      const cw = lb.w / CANVAS, ch = lb.h / CANVAS;
      const b = [Math.max(0, (xc - w / 2) / 64), Math.max(0, (yc - h / 2) / 64), Math.min(cw, (xc + w / 2) / 64), Math.min(ch, (yc + h / 2) / 64)];
      if (b[2] <= b[0] || b[3] <= b[1]) continue;
      // original pixels and public 0..1000 coordinates
      const px = [b[0] * CANVAS / lb.sx, b[1] * CANVAS / lb.sy, b[2] * CANVAS / lb.sx, b[3] * CANVAS / lb.sy];
      px[2] = Math.min(px[2], img.width); px[3] = Math.min(px[3], img.height);
      const bbox = [Math.round(px[0] / img.width * 1000), Math.round(px[1] / img.height * 1000), Math.round(px[2] / img.width * 1000), Math.round(px[3] / img.height * 1000)];
      out.push({ ...p, b, px, bbox });
    }
    // slots and reference tokens follow raster order of the proposal centre cells
    out.sort((a, b) => a.i - b.i || a.j - b.j);
    return out;
  }

  // Encode image, run heads; returns state reused by describe/extract
  _perceive(image, o) {
    const img = this._image(image);
    const lb = letterbox(img, CANVAS, this.dev);
    const enc = this.vision.encode(lb.canvas, lb.h, lb.w);
    const Dm = this.vision.neckForward(enc);
    const det = this.vision.detect(Dm);
    const vh8 = Math.ceil(lb.h / 8), vw8 = Math.ceil(lb.w / 8);
    const objects = this._proposals(det, 0, o.conf, o.maxObjects, vh8, vw8, lb, img);
    const texts = this._proposals(det, 1, o.textConf, o.maxTextLines, vh8, vw8, lb, img);
    return { img, lb, enc, Dm, objects, texts };
  }

  _memory(st) {
    const { enc, Dm, objects, texts } = st;
    const slots = [];
    objects.forEach((p, k) => slots.push({ ...p, ref: this.refBase + k, kind: 'object', index: k }));
    texts.forEach((p, k) => slots.push({ ...p, ref: this.refBase + N_OBJ + k, kind: 'text', index: k }));
    const Mn = 256 + slots.length;
    const M = new Float32Array(Mn * 512), valid = new Uint8Array(Mn);
    for (let p = 0; p < 256; p++) {
      M.set(enc.E.subarray(p * 512, (p + 1) * 512), p * 512);
      valid[p] = (p >> 4) < enc.gh && (p & 15) < enc.gw ? 1 : 0;
    }
    slots.forEach((s, k) => {
      M.set(this.vision.slotVector(Dm, enc.E, enc, s.b, s.i, s.j, this.decoder.embedding(s.ref)), (256 + k) * 512);
      valid[256 + k] = 1;
    });
    this.decoder.setMemory(M, Mn, valid);
    const allowed = new Uint8Array(this.V).fill(1);
    for (let id = this.tokenizer.id('<|en|>'); id < this.refBase; id++) allowed[id] = 0; // language tags
    for (let id = this.refBase; id < this.V; id++) allowed[id] = 0;
    for (const s of slots) allowed[s.ref] = 1;
    for (const id of [this.tokenizer.padId, this.tokenizer.bosId, this.tokenizer.unkId]) allowed[id] = 0;
    return { slots, allowed };
  }

  _generate(prefix, allowed, maxTokens, onToken) {
    const dec = this.decoder;
    dec.reset();
    let h;
    for (const t of prefix) h = dec.step(t);
    const ids = [];
    const lg = new Float32Array(this.V);
    const eos = this.tokenizer.eosId;
    for (let n = 0; n < maxTokens; n++) {
      dec.logits(h, lg);
      let best = -1, bv = -Infinity;
      for (let v = 0; v < this.V; v++) if (allowed[v] && lg[v] > bv) { bv = lg[v]; best = v; }
      if (best === eos) break;
      ids.push(best);
      if (onToken) onToken(best);
      h = dec.step(best);
    }
    return ids;
  }

  _masks(st, wanted, o) {
    if (!wanted.length) return new Map();
    const C = this.vision.coefficients(st.Dm);
    const P = this.vision.prototypes(st.Dm, st.enc);
    const { img, lb } = st;
    const out = new Map();
    // polygon raster resolution: original size capped at 1024 on the long side
    const scale = o.maskFormat === 'bitmap' ? 1 : Math.min(1, 1024 / Math.max(img.width, img.height));
    const W = Math.max(1, Math.round(img.width * scale)), H = Math.max(1, Math.round(img.height * scale));
    for (const p of wanted) {
      const c = C.subarray((p.i * 64 + p.j) * 32, (p.i * 64 + p.j + 1) * 32);
      const logits = linear(P, 128 * 128, c, 1, 32);
      const box = p.px.map((v) => v * scale);
      const m = rasterise(logits, lb.sx / scale, lb.sy / scale, W, H, box, o.maskThreshold);
      if (o.maskFormat === 'bitmap') { out.set(p, rle(m, W, H)); continue; }
      const polys = polygons(m, W, H, o.maskTolerance);
      if (o.maskFormat === 'polygons') out.set(p, polys);
      else if (o.maskFormat === 'merged') out.set(p, polys.flat());
      else out.set(p, polys[0] ?? []);
    }
    return out;
  }

  describe(image, options = {}, hooks = {}) {
    const o = normaliseOptions(options);
    if (options.form !== undefined) return this.extract(image, options.form, options);
    const t0 = Date.now();
    const st = this._perceive(image, o);
    const t1 = Date.now();
    const sec = new Set(o.sections), fld = new Set(o.fields);
    const needDecoder = ['scene', 'objects', 'regions', 'relations', 'events', 'reasoning'].some((s) => sec.has(s));
    let rec = { scene: {}, entities: [], relations: [], events: [], texts: [], reasoning: '' };
    let raw = '';
    let slots = [];
    if (needDecoder) {
      const mem = this._memory(st);
      slots = mem.slots;
      // language tag, then the trace header is prefilled so the tag is honoured: <think>lang: xx
      const head = this.tokenizer.encode(`<think>lang: ${o.language}`);
      const prefix = [this.tokenizer.id(`<|${o.language}|>`), ...head];
      const ids = head.concat(this._generate(prefix, mem.allowed, o.maxTokens, hooks.onToken));
      raw = this.tokenizer.decode(ids.map((i) => (i >= this.refBase ? -1 : i)));
      rec = parseRecord(ids, this.tokenizer, this.refBase, N_OBJ);
    }
    const t2 = Date.now();
    const result = {};
    if (sec.has('scene')) result.scene = rec.scene;
    const objSlots = slots.filter((s) => s.kind === 'object');
    // objects: one entry per referenced object slot
    let objects = [];
    const used = new Set();
    for (const e of rec.entities) {
      for (const r of e.refs) {
        if (r >= N_OBJ) continue; // text reference
        const p = objSlots[r];
        if (!p || used.has(r)) continue;
        used.add(r);
        objects.push({ e, p });
      }
    }
    if (o.nms) {
      objects.sort((a, b) => b.p.score - a.p.score);
      const kept = [];
      for (const it of objects) {
        if (kept.some((k) => (o.agnosticNms || k.e.name === it.e.name) && iouOf(k.p.bbox, it.p.bbox) > o.iou)) continue;
        kept.push(it);
      }
      objects = objects.filter((x) => kept.includes(x));
    }
    if (sec.has('objects')) {
      const masks = fld.has('mask') ? this._masks(st, objects.map((x) => x.p), o) : new Map();
      result.objects = objects.map(({ e, p }) => {
        const r = { id: e.id, name: e.name };
        if (fld.has('bbox')) r.bbox = p.bbox;
        if (fld.has('score')) r.score = Math.round(p.score * 1000) / 1000;
        if (fld.has('point')) r.point = [Math.round((p.bbox[0] + p.bbox[2]) / 2), Math.round((p.bbox[1] + p.bbox[3]) / 2)];
        if (fld.has('mask')) r.mask = masks.get(p);
        if (fld.has('count') && e.count != null) r.count = e.count;
        if (fld.has('position') && e.position) r.position = e.position;
        if (fld.has('description') && Object.keys(e.description).length) r.description = e.description;
        return r;
      });
    }
    if (sec.has('regions')) {
      result.regions = rec.entities.filter((e) => !e.refs.some((r) => r < N_OBJ && objSlots[r])).filter((e) => !e.refs.length).map((e) => {
        const r = { id: e.id, name: e.name };
        if (fld.has('count') && e.count != null) r.count = e.count;
        if (fld.has('position') && e.position) r.position = e.position;
        if (fld.has('description') && Object.keys(e.description).length) r.description = e.description;
        return r;
      });
    }
    if (sec.has('text')) {
      // text entity references (entity id that a line of text sits on)
      const on = new Map();
      for (const e of rec.entities) for (const r of e.refs) if (r >= N_OBJ) on.set(r - N_OBJ, e.id);
      for (const t of rec.texts) if (t.on != null) on.set(t.index, t.on);
      const lines = [];
      st.texts.forEach((p, k) => {
        const { string } = this.reader.read(st.img, p.px);
        if (!string.trim()) return;
        const r = { string };
        if (fld.has('bbox')) r.bbox = p.bbox;
        if (fld.has('score')) r.score = Math.round(p.score * 1000) / 1000;
        if (fld.has('point')) r.point = [Math.round((p.bbox[0] + p.bbox[2]) / 2), Math.round((p.bbox[1] + p.bbox[3]) / 2)];
        if (on.has(k)) r.on = on.get(k);
        lines.push(r);
      });
      result.text = lines;
    }
    if (sec.has('relations')) result.relations = rec.relations;
    if (sec.has('events')) result.events = rec.events;
    if (sec.has('reasoning')) result.reasoning = rec.reasoning;
    const t3 = Date.now();
    Object.defineProperty(result, '_meta', {
      enumerable: false,
      value: { raw, timing: { perceive_ms: t1 - t0, decode_ms: t2 - t1, assemble_ms: t3 - t2 }, proposals: { objects: st.objects.length, text: st.texts.length } },
    });
    return result;
  }

  // Constrained forms need the reference engine's form prompt, which is not published.
  extract() {
    throw new Error('forms (extract / options.form) are not supported in mirage-js: the reference engine form prompt is not published, so candidate probabilities cannot be reproduced faithfully');
  }
}

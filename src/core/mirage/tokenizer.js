// SentencePiece BPE tokenizer read from the .cact RAW attachment.
// Mirrors the reference encoder/decoder published with the Cactus exporter.
const META = '▁';
const NORMAL = 0, UNKNOWN = 1, CONTROL = 2, USER = 3, BYTE = 4;

export class Tokenizer {
  constructor(blob) {
    const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
    const n = dv.getUint32(0, true);
    this.padId = dv.getUint32(4, true); this.eosId = dv.getUint32(8, true);
    this.bosId = dv.getUint32(12, true); this.unkId = dv.getUint32(16, true);
    this.addDummy = blob[20] === 1; this.byteFallback = blob[21] === 1;
    const td = new TextDecoder('utf-8');
    this.pieces = []; this.scores = new Float32Array(n); this.types = new Uint8Array(n);
    let o = 24;
    for (let i = 0; i < n; i++) {
      if (o + 7 > blob.length) throw new Error('tokenizer blob truncated');
      this.scores[i] = dv.getFloat32(o, true); this.types[i] = blob[o + 4];
      const len = dv.getUint16(o + 5, true); o += 7;
      this.pieces.push(td.decode(blob.subarray(o, o + len))); o += len;
    }
    this.p2id = new Map(this.pieces.map((p, i) => [p, i]));
    this.byteId = new Map();
    this.pieces.forEach((p, i) => { if (this.types[i] === BYTE) this.byteId.set(parseInt(p.slice(3, 5), 16), i); });
    this.markers = this.pieces.filter((_, i) => this.types[i] === USER).sort((a, b) => b.length - a.length);
  }

  get size() { return this.pieces.length; }
  id(piece) { const i = this.p2id.get(piece); if (i === undefined) throw new Error(`unknown piece ${piece}`); return i; }

  _bpe(seg) {
    const syms = Array.from(seg);
    while (syms.length > 1) {
      let best = -Infinity, bj = -1;
      for (let j = 0; j < syms.length - 1; j++) {
        const id = this.p2id.get(syms[j] + syms[j + 1]);
        if (id !== undefined && this.scores[id] > best) { best = this.scores[id]; bj = j; }
      }
      if (bj < 0) break;
      syms.splice(bj, 2, syms[bj] + syms[bj + 1]);
    }
    const ids = [];
    const te = new TextEncoder();
    for (const s of syms) {
      const id = this.p2id.get(s);
      if (id !== undefined) ids.push(id);
      else if (this.byteFallback) for (const b of te.encode(s)) ids.push(this.byteId.get(b));
      else ids.push(this.unkId);
    }
    return ids;
  }

  encode(text) {
    if (!text) return [];
    let esc = text.replaceAll(' ', META);
    if (this.addDummy) esc = META + esc;
    const ids = [];
    let buf = '';
    for (let i = 0; i < esc.length;) {
      const m = this.markers.find((mk) => esc.startsWith(mk, i));
      if (m) { if (buf) ids.push(...this._bpe(buf)); buf = ''; ids.push(this.p2id.get(m)); i += m.length; }
      else { buf += esc[i]; i++; }
    }
    if (buf) ids.push(...this._bpe(buf));
    return ids;
  }

  decode(ids) {
    const bytes = [];
    const te = new TextEncoder();
    for (const i of ids) {
      if (i < 0 || i >= this.pieces.length) continue;
      const t = this.types[i];
      if (t === BYTE) bytes.push(parseInt(this.pieces[i].slice(3, 5), 16));
      else if (t === CONTROL || t === UNKNOWN) continue;
      else bytes.push(...te.encode(this.pieces[i]));
    }
    let s = new TextDecoder('utf-8').decode(new Uint8Array(bytes)).replaceAll(META, ' ');
    if (this.addDummy && s.startsWith(' ')) s = s.slice(1);
    return s;
  }
}
export const TOKEN_TYPES = { NORMAL, UNKNOWN, CONTROL, USER, BYTE };

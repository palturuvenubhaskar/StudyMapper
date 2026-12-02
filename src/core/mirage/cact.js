// Reader for Cactus `.cact` archives (format v2, tag 0x05E12A84).
//
// Layout (little-endian): 48 u32 + 1 f32 header, codebooks (f32), a nameless
// directory of 44-byte records, 64-byte aligned tensor blobs, and a RAW
// SentencePiece tokenizer dump as the last tensor.  Tensors are positional, so
// names come from `cactmap.js` (built once by matching every record against
// the released mirage.safetensors).
//
// CQ tensors are Walsh-rotated codebook quantised: each row is split in groups,
// each group stores `bits`-wide codebook indices (LSB-first bitstream) and an
// FP16 L2 norm; w_group = FWHT(codebook[idx] * norm) / sqrt(group).

import MAP from './cactmap.js';
import { int8Codebooks } from './cq.js';

export const TAG = 0x05e12a84;
const FP16 = 1, FP32 = 2, CQ = 3, RAW = 4;
const REC = 44;

// ---- half precision ---------------------------------------------------------
const HALF = new Float32Array(65536);
for (let h = 0; h < 65536; h++) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  HALF[h] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
}

// in-place unnormalised fast Walsh-Hadamard transform (natural order)
export function fwht(a, off, n) {
  for (let h = 1; h < n; h <<= 1) {
    for (let i = off, end = off + n; i < end; i += h << 1) {
      for (let j = i, k = i + h; j < i + h; j++, k++) {
        const x = a[j], y = a[k];
        a[j] = x + y; a[k] = x - y;
      }
    }
  }
}

export class Cact {
  constructor(buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    this.u8 = u8;
    const dv = (this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength));
    if (u8.byteLength < 400 || dv.getUint32(0, true) !== TAG) throw new Error('not a Cactus v2 .cact archive');
    const hdr = [];
    for (let i = 0; i < 48; i++) hdr.push(dv.getUint32(i * 4, true));
    this.header = hdr;
    const n = hdr[1], cbl = hdr[2];
    if (n !== MAP.length) throw new Error(`unexpected .cact: ${n} tensors, this build knows the ${MAP.length}-tensor Mirage layout`);
    const cb = new Float32Array(cbl);
    for (let i = 0; i < cbl; i++) cb[i] = dv.getFloat32(196 + i * 4, true);
    this.codebooks = { 2: cb.subarray(0, 4), 3: cb.subarray(4, 12), 4: cb.subarray(12, 28) };
    this.int8cb = int8Codebooks(this.codebooks);
    let off = 196 + cbl * 4;
    this.recs = [];
    this.index = new Map();
    for (let i = 0; i < n; i++, off += REC) {
      const dt = u8[off], nd = u8[off + 1];
      const shape = [];
      for (let k = 0; k < nd; k++) shape.push(dv.getUint32(off + 4 + k * 4, true));
      const o = Number(dv.getBigUint64(off + 20, true)), nb = Number(dv.getBigUint64(off + 28, true));
      const rec = { dt, shape, off: o, nb, group: dv.getUint32(off + 36, true), bits: dv.getUint32(off + 40, true) };
      if (o + nb > u8.byteLength) throw new Error(`.cact truncated at tensor ${i}`);
      const [name, layer, transform] = MAP[i];
      rec.name = name; rec.layer = layer; rec.transform = transform;
      this.recs.push(rec);
      this.index.set(layer == null ? name : `${name}#${layer}`, rec);
    }
  }

  rec(name, layer) {
    const r = this.index.get(layer == null ? name : `${name}#${layer}`);
    if (!r) throw new Error(`missing tensor ${name}${layer == null ? '' : '#' + layer}`);
    return r;
  }

  half(off) { return HALF[this.dv.getUint16(off, true)]; }

  bytes(name) { const r = this.rec(name); return this.u8.subarray(r.off, r.off + r.nb); }

  // Dequantised tensor in the archive's own layout.
  get(name, layer) {
    const r = this.rec(name, layer);
    if (r.dt === FP16) {
      const out = new Float32Array(r.nb / 2);
      for (let i = 0; i < out.length; i++) out[i] = HALF[this.dv.getUint16(r.off + i * 2, true)];
      return out;
    }
    if (r.dt === FP32) {
      const out = new Float32Array(r.nb / 4);
      for (let i = 0; i < out.length; i++) out[i] = this.dv.getFloat32(r.off + i * 4, true);
      return out;
    }
    if (r.dt === CQ) {
      const rows = r.shape[0];
      const cols = r.shape.slice(1).reduce((a, b) => a * b, 1);
      const out = new Float32Array(rows * cols);
      const deq = this.rowReader(name, layer);
      for (let i = 0; i < rows; i++) deq(i, out, i * cols);
      return out;
    }
    throw new Error(`tensor ${name} is RAW`);
  }

  // Returns fn(row, out, outOffset) dequantising a single CQ row (lazy tables).
  rowReader(name, layer) {
    const r = this.rec(name, layer);
    if (r.dt !== CQ) throw new Error(`${name} is not CQ`);
    const cols = r.shape.slice(1).reduce((a, b) => a * b, 1);
    const g = r.group, bits = r.bits, cb = this.codebooks[bits];
    if (!cb) throw new Error(`unsupported CQ width ${bits}`);
    const ip = Math.ceil(cols / g) * g, rowBytes = (ip * bits) >> 3, ng = ip / g;
    const normBase = r.off + r.shape[0] * rowBytes;
    const u8 = this.u8, dv = this.dv, mask = (1 << bits) - 1, inv = 1 / Math.sqrt(g);
    const tmp = new Float32Array(ip);
    return (row, out, o) => {
      const base = r.off + row * rowBytes;
      for (let k = 0; k < ip; k++) {
        const bit = k * bits, byte = base + (bit >> 3), sh = bit & 7;
        const v = (u8[byte] | (sh + bits > 8 ? u8[byte + 1] << 8 : 0)) >> sh;
        tmp[k] = cb[v & mask];
      }
      for (let gi = 0; gi < ng; gi++) {
        const nrm = HALF[dv.getUint16(normBase + (row * ng + gi) * 2, true)] * inv;
        const s = gi * g;
        for (let k = s; k < s + g; k++) tmp[k] *= nrm;
        fwht(tmp, s, g);
      }
      for (let k = 0; k < cols; k++) out[o + k] = tmp[k];
    };
  }

  // Dense weight as row-major [out][in] Float32Array.
  dense(name, layer) {
    const r = this.rec(name, layer);
    const w = this.get(name, layer);
    if (r.transform === 'T') return { w, out: r.shape[0], in: r.shape[1] };
    if (r.shape.length !== 2) throw new Error(`${name}: not a matrix`);
    const [I, O] = r.shape;
    const t = new Float32Array(I * O);
    for (let i = 0; i < I; i++) for (let o = 0; o < O; o++) t[o * I + i] = w[i * O + o];
    return { w: t, out: O, in: I };
  }
}

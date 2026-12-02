// Native-parity CQ projection (the reference engine's "CQ-WxA8" path).
//
// The engine never dequantises CQ weights. For y = W x it:
//   1. splits x into 128-value blocks, applies an FWHT and scales by 1/sqrt(128)
//      (the Walsh rotation of the CQ groups moved onto the activation),
//   2. quantises each block to int8 with scale = maxAbs/127 (lroundf),
//   3. dots it with int8 codebook values (per-width LUT, scale = maxAbs/127),
//   4. multiplies the int32 dot by activation, codebook and group-norm scales
//      in float32 and accumulates per group in float32.
// Recovered for Needle 2 from the native ARM engine (see the Needle2_PureJS
// port by the same author); Mirage ships in the same binaries.

const f32 = Math.fround;
const lround = (x) => (x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5));
const BLOCK = 128;

export function int8Codebooks(cb) {
  const out = {};
  for (const bits of [2, 3, 4]) {
    const c = cb[bits];
    let m = 0;
    for (const v of c) m = Math.max(m, Math.abs(v));
    const scale = m > 0 ? f32(m / 127) : f32(1);
    out[bits] = { q: Int8Array.from(c, (v) => lround(f32(v / scale))), scale };
  }
  return out;
}

function fwht(a, off, n) {
  for (let h = 1; h < n; h <<= 1)
    for (let i = off; i < off + n; i += h << 1)
      for (let j = i; j < i + h; j++) { const x = a[j], y = a[j + h]; a[j] = x + y; a[j + h] = x - y; }
}

// Quantise one activation vector (length n, padded to inPad) into FWHT-domain int8 blocks.
export function quantizeActivation(x, xo, n, inPad) {
  const tmp = new Float32Array(inPad);
  for (let i = 0; i < n; i++) tmp[i] = x[xo + i];
  const q = new Int8Array(inPad), scales = new Float32Array(inPad / BLOCK);
  const norm = f32(1 / Math.sqrt(BLOCK));
  for (let b = 0, off = 0; off < inPad; b++, off += BLOCK) {
    fwht(tmp, off, BLOCK);
    let m = 0;
    for (let k = off; k < off + BLOCK; k++) { const v = f32(tmp[k] * norm); tmp[k] = v; if (Math.abs(v) > m) m = Math.abs(v); }
    const scale = m > 0 ? f32(m / 127) : f32(1), inv = f32(1 / scale);
    scales[b] = scale;
    for (let k = off; k < off + BLOCK; k++) { let v = lround(f32(tmp[k] * inv)); q[k] = v > 127 ? 127 : v < -127 ? -127 : v; }
  }
  return { q, scales };
}

export class CQLinear {
  constructor(cact, name, layer) {
    const r = cact.rec(name, layer);
    if (r.dt !== 3) throw new Error(`${name} is not CQ`);
    if (r.group !== BLOCK) throw new Error(`${name}: CQ group ${r.group} unsupported`);
    this.out = r.shape[0];
    this.in = r.shape.slice(1).reduce((a, b) => a * b, 1);
    this.inPad = Math.ceil(this.in / BLOCK) * BLOCK;
    this.ng = this.inPad / BLOCK;
    const bits = r.bits, lut = cact.int8cb[bits];
    this.cbScale = lut.scale;
    // unpack indices to int8 weights once
    const rowBytes = (this.inPad * bits) >> 3, u8 = cact.u8, mask = (1 << bits) - 1;
    const w = (this.w = new Int8Array(this.out * this.inPad));
    for (let o = 0; o < this.out; o++) {
      const base = r.off + o * rowBytes, wo = o * this.inPad;
      for (let k = 0; k < this.inPad; k++) {
        const bit = k * bits, byte = base + (bit >> 3), sh = bit & 7;
        const v = (u8[byte] | (sh + bits > 8 ? u8[byte + 1] << 8 : 0)) >> sh;
        w[wo + k] = lut.q[v & mask];
      }
    }
    const normBase = r.off + this.out * rowBytes;
    this.norms = new Float32Array(this.out * this.ng);
    for (let i = 0; i < this.norms.length; i++) this.norms[i] = cact.half(normBase + i * 2);
  }

  // x: Float32Array of N rows x in; returns N x out (or rows r0..r1 of a single vector)
  apply(x, N = 1, Y = new Float32Array(N * this.out), r0 = 0, r1 = this.out) {
    const { inPad, ng, w, norms, cbScale } = this;
    const out = r1 - r0;
    for (let n = 0; n < N; n++) {
      const { q, scales } = quantizeActivation(x, n * this.in, this.in, inPad);
      const yo = n * out - r0;
      for (let o = r0; o < r1; o++) {
        const wo = o * inPad;
        let acc = 0;
        for (let g = 0; g < ng; g++) {
          let dot = 0;
          const s = g * BLOCK, ws = wo + s;
          for (let k = 0; k < BLOCK; k++) dot += q[s + k] * w[ws + k];
          acc = f32(acc + f32(f32(f32(dot * scales[g]) * cbScale) * norms[o * ng + g]));
        }
        Y[yo + o] = acc;
      }
    }
    return Y;
  }

  rows(x, r0, r1) { return this.apply(x, 1, new Float32Array(r1 - r0), r0, r1); }
}

// int8 row quantiser used for the KV cache (one scale per head row)
export function quantizeRow(src, so, n) {
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(src[so + i]));
  const q = new Int8Array(n);
  if (m < 1e-30) return { q, scale: 0 };
  const scale = m / 127;
  for (let i = 0; i < n; i++) { const v = lround(src[so + i] / scale); q[i] = v > 127 ? 127 : v < -127 ? -127 : v; }
  return { q, scale };
}

// int8 with one float32 scale per 32 values (engram value ring)
export function quantize32(v) {
  const out = new Float32Array(v.length);
  for (let b = 0; b < v.length; b += 32) {
    let m = 0;
    for (let i = b; i < b + 32; i++) m = Math.max(m, Math.abs(v[i]));
    const sc = m > 0 ? f32(m / 127) : f32(1), inv = f32(1 / sc);
    for (let i = b; i < b + 32; i++) out[i] = ((lround(f32(v[i] * inv)) << 24) >> 24) * sc;
  }
  return out;
}

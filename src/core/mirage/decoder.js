// Mirage language decoder: 8 Simple-Attention layers on 4 mHC residual lanes,
// engram fusion at layers 3 and 7, causal self-attention with depthwise taps,
// visual cross-attention into the image memory, learned Hadamard MLP.
import { rmsnorm, linear, sigmoid, silu, EPS } from './ops.js';
import { CQLinear, quantizeRow, quantize32 } from './cq.js';

// y = W x for a dense [out][in] float matrix, same interface as CQLinear
class FloatLinear {
  constructor({ w, out, in: inDim }) { this.w = w; this.out = out; this.in = inDim; }
  apply(x, N = 1) { return linear(x, N, this.w, this.out, this.in); }
}

const D = 512, L = 8, LANES = 4;
const HQ = 8, HKV = 2, QK = 48, VD = 64, TAPS = 3;
const SLOTS = 18432, ORDERS = [2, 3], EHEADS = 2, SUB = 128, ETAPS = 4, EDIL = 3;
const SITES = [3, 7];
const SEED = 0x9e3779b9, PRIME = 0x01000193;

function rmsUnit(x, o, n, out, oo) {
  let s = 0;
  for (let i = 0; i < n; i++) s += x[o + i] * x[o + i];
  const inv = 1 / Math.sqrt(s / n + EPS);
  for (let i = 0; i < n; i++) out[oo + i] = x[o + i] * inv;
}

function dot(a, ao, b, bo, n) { let s = 0; for (let i = 0; i < n; i++) s += a[ao + i] * b[bo + i]; return s; }

function ropeInPlace(x, o, pos, q, theta) {
  const h = q >> 1;
  for (let r = 0; r < h; r++) {
    const w = pos * Math.pow(theta, -2 * r / q);
    const c = Math.cos(w), s = Math.sin(w);
    const a = x[o + r], b = x[o + r + h];
    x[o + r] = a * c - b * s; x[o + r + h] = b * c + a * s;
  }
}

function kron(z, a, b, out) { // out[k][l] = sum_ij z[i][j] a[i][k] b[j][l], z 16x32
  const t = new Float32Array(512);
  // t[i][l] = sum_j z[i][j] b[j][l]
  for (let i = 0; i < 16; i++) for (let l = 0; l < 32; l++) {
    let s = 0;
    for (let j = 0; j < 32; j++) s += z[i * 32 + j] * b[j * 32 + l];
    t[i * 32 + l] = s;
  }
  for (let k = 0; k < 16; k++) for (let l = 0; l < 32; l++) {
    let s = 0;
    for (let i = 0; i < 16; i++) s += a[i * 16 + k] * t[i * 32 + l];
    out[k * 32 + l] = s;
  }
  return out;
}

export class Decoder {
  constructor(c, opts = {}) {
    this.c = c;
    this.embed = c.get('embedding/embedding'); // [V][512]
    this.V = c.rec('embedding/embedding').shape[0];
    if (opts.native ?? false) this.head = new CQLinear(c, 'embedding/embedding');
    const g = (n, l) => c.get('dec/' + n, l);
    const native = (this.native = opts.native ?? false);
    const mk = (n, l) => (native ? new CQLinear(c, n, l) : new FloatLinear(c.dense(n, l)));
    const dn = (n, l) => mk('dec/' + n, l);
    this.layers = [];
    for (let l = 0; l < L; l++) {
      this.layers.push({
        n0: g('ZCRMSNorm_0/scale', l),
        q: dn('self_attn/q_proj/kernel', l), k: dn('self_attn/k_proj/kernel', l), v: dn('self_attn/v_proj/kernel', l),
        qt: g('self_attn/q_taps', l), kt: g('self_attn/k_taps', l), vt: g('self_attn/v_taps', l),
        qn: g('self_attn/q_norm/scale', l), kn: g('self_attn/k_norm/scale', l),
        gate: dn('self_attn/gate_proj/kernel', l), out: dn('self_attn/out_proj/kernel', l),
        post: g('post_attn_norm/scale', l), ag: sigmoid(g('attn_gate', l)[0]),
        cn: g('cross_norm/scale', l), cq: dn('cross_attn/q_proj/kernel', l), ck: dn('cross_attn/k_proj/kernel', l),
        cv: dn('cross_attn/v_proj/kernel', l), cgate: dn('cross_attn/gate_proj/kernel', l), cout: dn('cross_attn/out_proj/kernel', l),
        cqn: g('cross_attn/q_norm/scale', l), ckn: g('cross_attn/k_norm/scale', l),
        cpost: g('post_cross_norm/scale', l), cg: sigmoid(g('cross_gate', l)[0]),
        pre: g('pre_hada_norm/scale', l),
        d1: g('hadamard_mlp/d1', l), d2: g('hadamard_mlp/d2', l), b2: g('hadamard_mlp/b2', l),
        d3: g('hadamard_mlp/d3', l), d4: g('hadamard_mlp/d4', l),
        w: [1, 2, 3].map((s) => [g(`hadamard_mlp/w${s}a`, l), g(`hadamard_mlp/w${s}b`, l)]),
        condV: g('hadamard_mlp/cond_v', l), condU: g('hadamard_mlp/cond_u', l),
      });
    }
    this.p1 = Int32Array.from(c.get('hada_perm1')); this.p2 = Int32Array.from(c.get('hada_perm2'));
    this.mhc = {
      aPre: c.get('stack/mhc_a_pre'), aPost: c.get('stack/mhc_a_post'), aRes: c.get('stack/mhc_a_res'),
      bPre: c.get('stack/mhc_b_pre'), bPost: c.get('stack/mhc_b_post'), bRes: c.get('stack/mhc_b_res'),

    };
    this.engrams = [0, 1].map((s) => ({
      rows: c.rowReader(`engrams_${s}/embedding`), key: mk(`engrams_${s}/key_proj/kernel`),
      val: mk(`engrams_${s}/value_proj/kernel`), taps: c.get(`engrams_${s}/taps`),
    }));
    this.finalNorm = c.get('stack/final_norm/scale');
    const phiRows = (n) => { const f = new FloatLinear({ w: c.get(n), out: c.rec(n).shape[0], in: c.rec(n).shape[1] }); f.rows = (x, r0, r1) => linear(x, 1, f.w.subarray(r0 * f.in, r1 * f.in), r1 - r0, f.in); return f; };
    const pm = (n) => (this.native ? new CQLinear(c, n) : phiRows(n));
    this.phi = { pre: pm('stack/mhc_phi_pre'), post: pm('stack/mhc_phi_post'), res: pm('stack/mhc_phi_res') };
  }

  embedding(id) { return this.embed.subarray(id * D, (id + 1) * D); }

  // Precompute cross-attention keys/values for memory M [Mn][512], valid mask
  setMemory(M, Mn, valid) {
    this.Mn = Mn; this.Mvalid = valid;
    this.cross = this.layers.map((ly) => {
      const k = ly.ck.apply(M, Mn);
      for (let j = 0; j < Mn; j++) for (let h = 0; h < HQ; h++) rmsnorm(k.subarray((j * HQ + h) * QK, (j * HQ + h + 1) * QK), QK, ly.ckn, k.subarray((j * HQ + h) * QK, (j * HQ + h + 1) * QK));
      const v = ly.cv.apply(M, Mn);
      return { k, v };
    });
  }

  // Start a fresh sequence. allowed: Uint8Array mask over vocab (1 = may be generated)
  reset() {
    this.t = 0;
    this.tokens = [];
    this.cache = this.layers.map(() => ({ k: [], v: [], rq: [], rk: [], rv: [] }));
    this.ev = this.engrams.map(() => []); // engram value history (pre-tap)
  }

  engramKV(s) {
    const e = this.engrams[s];
    const t = this.t, toks = this.tokens;
    const vec = new Float32Array(4 * SUB);
    let table = 0;
    for (let oi = 0; oi < ORDERS.length; oi++) {
      const order = ORDERS[oi];
      for (let h = 0; h < EHEADS; h++, table++) {
        if (t < order - 1) continue; // ngram unavailable: zero row
        let acc = Math.imul(SEED, oi * EHEADS + h + 1) >>> 0;
        for (let j = 0; j < order; j++) {
          const tok = t - j >= 0 ? toks[t - j] : 0;
          acc = Math.imul((acc ^ tok) >>> 0, PRIME) >>> 0;
        }
        acc = (acc ^ (acc >>> 15)) >>> 0;
        e.rows(table * SLOTS + (acc % SLOTS), vec, table * SUB);
      }
    }
    const k = e.key.apply(vec, 1);
    const v = e.val.apply(vec, 1);
    this.ev[s].push(this.native ? quantize32(v) : v);
    const vt = new Float32Array(D);
    for (let j = 0; j < ETAPS; j++) {
      const src = t - j * EDIL;
      if (src < 0) break;
      const vv = this.ev[s][src];
      for (let c = 0; c < D; c++) vt[c] += e.taps[j * D + c] * vv[c];
    }
    return { k, v: vt };
  }

  selfAttn(ly, cache, x) {
    const t = this.t;
    const q0 = ly.q.apply(x, 1), k0 = ly.k.apply(x, 1), v0 = ly.v.apply(x, 1);
    cache.rq.push(q0); cache.rk.push(k0); cache.rv.push(v0);
    const tap = (hist, taps, n) => {
      const out = new Float32Array(n);
      for (let j = 0; j < TAPS; j++) {
        if (t - j < 0) break;
        const z = hist[t - j];
        for (let i = 0; i < n; i++) out[i] += taps[j * n + i] * z[i];
      }
      return out;
    };
    const q = tap(cache.rq, ly.qt, HQ * QK), k = tap(cache.rk, ly.kt, HKV * QK), v = tap(cache.rv, ly.vt, HKV * VD);
    if (t >= TAPS) { cache.rq[t - TAPS] = null; cache.rk[t - TAPS] = null; cache.rv[t - TAPS] = null; }
    for (let h = 0; h < HQ; h++) { rmsnorm(q.subarray(h * QK, (h + 1) * QK), QK, ly.qn, q.subarray(h * QK, (h + 1) * QK)); ropeInPlace(q, h * QK, t, QK, 1e5); }
    for (let h = 0; h < HKV; h++) { rmsnorm(k.subarray(h * QK, (h + 1) * QK), QK, ly.kn, k.subarray(h * QK, (h + 1) * QK)); ropeInPlace(k, h * QK, t, QK, 1e5); }
    if (this.native) { // int8 KV cache, one scale per head row
      for (let h = 0; h < HKV; h++) {
        const a = quantizeRow(k, h * QK, QK); for (let i = 0; i < QK; i++) k[h * QK + i] = a.q[i] * a.scale;
        const b = quantizeRow(v, h * VD, VD); for (let i = 0; i < VD; i++) v[h * VD + i] = b.q[i] * b.scale;
      }
    }
    cache.k.push(k); cache.v.push(v);
    const att = new Float32Array(HQ * VD), sc = new Float32Array(t + 1), scale = 1 / Math.sqrt(QK);
    for (let h = 0; h < HQ; h++) {
      const g = (h / (HQ / HKV)) | 0;
      let m = -Infinity;
      for (let j = 0; j <= t; j++) { sc[j] = dot(q, h * QK, cache.k[j], g * QK, QK) * scale; if (sc[j] > m) m = sc[j]; }
      let s = 0;
      for (let j = 0; j <= t; j++) { sc[j] = Math.exp(sc[j] - m); s += sc[j]; }
      for (let j = 0; j <= t; j++) {
        const w = sc[j] / s, vv = cache.v[j];
        for (let d = 0; d < VD; d++) att[h * VD + d] += w * vv[g * VD + d];
      }
    }
    const gt = ly.gate.apply(x, 1);
    for (let i = 0; i < att.length; i++) att[i] *= sigmoid(gt[i]);
    return ly.out.apply(att, 1);
  }

  crossAttn(ly, cr, x) {
    const q = ly.cq.apply(x, 1);
    for (let h = 0; h < HQ; h++) rmsnorm(q.subarray(h * QK, (h + 1) * QK), QK, ly.cqn, q.subarray(h * QK, (h + 1) * QK));
    const Mn = this.Mn, att = new Float32Array(HQ * VD), sc = new Float32Array(Mn), scale = 1 / Math.sqrt(QK);
    for (let h = 0; h < HQ; h++) {
      let m = -Infinity;
      for (let j = 0; j < Mn; j++) {
        if (!this.Mvalid[j]) { sc[j] = -Infinity; continue; }
        sc[j] = dot(q, h * QK, cr.k, (j * HQ + h) * QK, QK) * scale;
        if (sc[j] > m) m = sc[j];
      }
      let s = 0;
      for (let j = 0; j < Mn; j++) { sc[j] = sc[j] === -Infinity ? 0 : Math.exp(sc[j] - m); s += sc[j]; }
      for (let j = 0; j < Mn; j++) {
        const w = sc[j] / s;
        if (!w) continue;
        const vo = (j * HQ + h) * VD;
        for (let d = 0; d < VD; d++) att[h * VD + d] += w * cr.v[vo + d];
      }
    }
    const gt = ly.cgate.apply(x, 1);
    for (let i = 0; i < att.length; i++) att[i] *= sigmoid(gt[i]);
    return ly.cout.apply(att, 1);
  }

  hmlp(ly, x) {
    // cond = 1 + softmax(x @ condV) @ condU
    const r = new Float32Array(8);
    for (let k = 0; k < 8; k++) { let s = 0; for (let i = 0; i < D; i++) s += x[i] * ly.condV[i * 8 + k]; r[k] = s; }
    let m = -Infinity; for (const v of r) m = Math.max(m, v);
    let s = 0; for (let k = 0; k < 8; k++) { r[k] = Math.exp(r[k] - m); s += r[k]; }
    const cond = new Float32Array(D).fill(1);
    for (let k = 0; k < 8; k++) { const w = r[k] / s; for (let i = 0; i < D; i++) cond[i] += w * ly.condU[k * D + i]; }
    const z = new Float32Array(D), y = new Float32Array(D), t = new Float32Array(D);
    for (let i = 0; i < D; i++) z[i] = ly.d1[i] * x[i];
    kron(z, ly.w[0][0], ly.w[0][1], y);
    for (let i = 0; i < D; i++) t[i] = y[this.p1[i]];
    for (let i = 0; i < D; i++) z[i] = silu(ly.d2[i] * cond[i] * t[i] + ly.b2[i]);
    kron(z, ly.w[1][0], ly.w[1][1], y);
    for (let i = 0; i < D; i++) t[i] = y[this.p2[i]];
    for (let i = 0; i < D; i++) z[i] = ly.d3[i] * t[i];
    kron(z, ly.w[2][0], ly.w[2][1], y);
    for (let i = 0; i < D; i++) y[i] *= ly.d4[i];
    return y;
  }

  block(l, u) {
    const ly = this.layers[l], cache = this.cache[l];
    let x = Float32Array.from(u);
    const site = SITES.indexOf(l);
    if (site >= 0) {
      const { k, v } = this.engramKV(site);
      const a = new Float32Array(D), b = new Float32Array(D);
      rmsUnit(x, 0, D, a, 0); rmsUnit(k, 0, D, b, 0);
      const alpha = sigmoid(dot(a, 0, b, 0, D) / Math.sqrt(D));
      for (let c = 0; c < D; c++) x[c] += alpha * v[c];
    }
    let h = this.selfAttn(ly, cache, rmsnorm(x, D, ly.n0));
    rmsnorm(h, D, ly.post, h);
    for (let c = 0; c < D; c++) x[c] += ly.ag * h[c];
    h = this.crossAttn(ly, this.cross[l], rmsnorm(x, D, ly.cn));
    rmsnorm(h, D, ly.cpost, h);
    for (let c = 0; c < D; c++) x[c] += ly.cg * h[c];
    h = this.hmlp(ly, rmsnorm(x, D, ly.pre));
    for (let c = 0; c < D; c++) x[c] += h[c];
    return x;
  }

  // Feed one token; returns final hidden state (normalised) for next-token logits.
  step(token) {
    this.tokens.push(token);
    const e = this.embedding(token), sq = Math.sqrt(D);
    let X = new Float32Array(LANES * D);
    for (let n = 0; n < LANES; n++) for (let c = 0; c < D; c++) X[n * D + c] = sq * e[c];
    const mh = this.mhc, xh = new Float32Array(LANES * D);
    for (let l = 0; l < L; l++) {
      rmsUnit(X, 0, LANES * D, xh, 0);
      const lane = l % LANES;
      const u = new Float32Array(D), hpost = new Float32Array(LANES);
      const ppre = this.phi.pre.rows(xh, l * LANES, (l + 1) * LANES), ppost = this.phi.post.rows(xh, l * LANES, (l + 1) * LANES);
      const pres = this.phi.res.rows(xh, l * 16, (l + 1) * 16);
      for (let n = 0; n < LANES; n++) {
        const pre = sigmoid(mh.aPre[l] * ppre[n] + mh.bPre[l * LANES + n] + (n === lane ? 4 : -4));
        for (let c = 0; c < D; c++) u[c] += pre * X[n * D + c];
        hpost[n] = 2 * sigmoid(mh.aPost[l] * ppost[n] + mh.bPost[l * LANES + n] + (n === lane ? 0 : -4));
      }
      // Sinkhorn over 4x4 residual mixing logits
      const Lg = new Float64Array(16);
      for (let ij = 0; ij < 16; ij++) Lg[ij] = mh.aRes[l] * pres[ij] + mh.bRes[l * 16 + ij];
      for (let it = 0; it < 20; it++) {
        for (let i = 0; i < 4; i++) { let m = -Infinity; for (let j = 0; j < 4; j++) m = Math.max(m, Lg[i * 4 + j]); let s = 0; for (let j = 0; j < 4; j++) s += Math.exp(Lg[i * 4 + j] - m); const ls = m + Math.log(s); for (let j = 0; j < 4; j++) Lg[i * 4 + j] -= ls; }
        for (let j = 0; j < 4; j++) { let m = -Infinity; for (let i = 0; i < 4; i++) m = Math.max(m, Lg[i * 4 + j]); let s = 0; for (let i = 0; i < 4; i++) s += Math.exp(Lg[i * 4 + j] - m); const ls = m + Math.log(s); for (let i = 0; i < 4; i++) Lg[i * 4 + j] -= ls; }
      }
      const y = this.block(l, u);
      for (let c = 0; c < D; c++) y[c] -= u[c];
      const Xn = new Float32Array(LANES * D);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) { const r = Math.exp(Lg[i * 4 + j]); for (let c = 0; c < D; c++) Xn[i * D + c] += r * X[j * D + c]; }
        for (let c = 0; c < D; c++) Xn[i * D + c] += hpost[i] * y[c];
      }
      X = Xn;
    }
    const h = new Float32Array(D);
    for (let n = 0; n < LANES; n++) for (let c = 0; c < D; c++) h[c] += X[n * D + c] / LANES;
    this.t++;
    return rmsnorm(h, D, this.finalNorm);
  }

  logits(h, out = new Float32Array(this.V)) {
    if (this.native) return this.head.apply(h, 1, out);
    return linear(h, 1, this.embed, this.V, D, null, out);
  }
}

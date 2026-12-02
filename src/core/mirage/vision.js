// Mirage image encoder, feature-pyramid neck, proposal / mask heads and the
// box-reference slots, following the published forward pass.
import {
  rmsnorm, linear, dwconv3, conv3, up2, addInPlace, maskGrid, softmaxInPlace,
  silu, gelu, sigmoid, mapInPlace, EPS,
} from './ops.js';
import { fwht } from './cact.js';

export const CANVAS = 512;
const D = 512;

// sequency-ordered Walsh-Hadamard: u_j = FWHT(x)[s(j)] / sqrt(n), s(j) = rev(j ^ j>>1)
const SEQ = (() => {
  const q = 9, n = 1 << q, s = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    let g = j ^ (j >> 1), r = 0;
    for (let b = 0; b < q; b++) r |= ((g >> b) & 1) << (q - 1 - b);
    s[j] = r;
  }
  return s;
})();
const INV_SQRT_D = 1 / Math.sqrt(D);

function walsh(x, xo, out, oo, tmp) {
  for (let i = 0; i < D; i++) tmp[i] = x[xo + i];
  fwht(tmp, 0, D);
  for (let j = 0; j < D; j++) out[oo + j] = tmp[SEQ[j]] * INV_SQRT_D;
}

function band(w, u, out) { // (Bu)_j = sum_t w[j][t+32] u[j+t]
  for (let j = 0; j < D; j++) {
    let s = 0;
    const wo = j * 65 - j + 32; // w[j*65 + (k - j) + 32] for k = j + t
    const k0 = Math.max(0, j - 32), k1 = Math.min(D - 1, j + 32);
    for (let k = k0; k <= k1; k++) s += w[wo + k] * u[k];
    out[j] = s;
  }
}

class HConvGLU {
  constructor(c, p) {
    this.norm = c.get(p + 'hconv_norm/scale');
    this.g = c.get(p + 'hconv/gate_conv');
    this.b = c.get(p + 'hconv/gate_bias');
    this.v = c.get(p + 'hconv/value_conv');
    this.o = c.get(p + 'hconv/out_conv');
  }
  // returns H = W B_o (GELU(B_g u + b) * B_v u),  u = W N(x)
  run(X, T) {
    const xn = rmsnorm(X, D, this.norm);
    const H = new Float32Array(T * D);
    const u = new Float32Array(D), a = new Float32Array(D), v = new Float32Array(D), tmp = new Float32Array(D);
    for (let t = 0; t < T; t++) {
      walsh(xn, t * D, u, 0, tmp);
      band(this.g, u, a);
      band(this.v, u, v);
      for (let j = 0; j < D; j++) a[j] = gelu(a[j] + this.b[j]) * v[j];
      band(this.o, a, u);
      walsh(u, 0, H, t * D, tmp);
    }
    return H;
  }
}

function rope2d(x, o, row, col) {
  for (let r = 0; r < 16; r++) {
    const w = (r < 8 ? row : col) * Math.pow(1e4, -2 * (r & 7) / 16);
    const c = Math.cos(w), sn = Math.sin(w), u = x[o + r], v = x[o + r + 16];
    x[o + r] = u * c - v * sn;
    x[o + r + 16] = v * c + u * sn;
  }
}

export class VisionModel {
  constructor(c, opts = {}) {
    this.c = c;
    this.opts = opts;
    const g = (n) => c.get(n);
    this.stem = {
      w0: g('stem/w0'), norms: [0, 1, 2, 3, 4].map((i) => g(`stem/norm_${i}/scale`)),
      dw: [1, 2, 3, 4].map((i) => g(`stem/dw_${i}`)), pw: [1, 2, 3, 4].map((i) => c.dense(`stem/pw_${i}/kernel`)),
    };
    this.body = [];
    for (let l = 0; l < 16; l++) {
      const p = `body_${l}/`;
      this.body.push({
        mixNorm: g(p + 'mix_norm/scale'), dwv: g(p + 'mix/dw_value'), bv: g(p + 'mix/b_value'),
        dwg: g(p + 'mix/dw_gate'), bg: g(p + 'mix/b_gate'), dwo: g(p + 'mix/dw_down'),
        hconv: new HConvGLU(c, p), gamma: g(p + 'grn/gamma'), beta: g(p + 'grn/beta'),
      });
    }
    this.top = [];
    for (let l = 0; l < 12; l++) {
      const p = `top_${l}/`;
      this.top.push({
        norm: g(p + 'attn_norm/scale'), q: c.dense(p + 'self_attn/q_proj/kernel'), k: c.dense(p + 'self_attn/k_proj/kernel'),
        v: c.dense(p + 'self_attn/v_proj/kernel'), gate: c.dense(p + 'self_attn/gate_proj/kernel'),
        out: c.dense(p + 'self_attn/out_proj/kernel'), qn: g(p + 'self_attn/q_norm/scale'), kn: g(p + 'self_attn/k_norm/scale'),
        post: g(p + 'post_attn_norm/scale'), gateA: sigmoid(g(p + 'attn_gate')[0]), hconv: new HConvGLU(c, p),
      });
    }
    this.registers = g('registers');
    this.encNorm = g('enc_norm/scale');
    this.levelNorms = Array.from({ length: 12 }, (_, i) => g(`level_norm_${i}/scale`));
    this.levelGates = g('level_gates');
    const dn = (n) => c.dense('dense/' + n);
    this.neck = {
      coarse: dn('coarse/kernel'), mid: dn('mid/kernel'), fine: dn('fine/kernel'), edge: dn('edge/kernel'),
      neck: { norm: g('dense/neck_norm/scale'), dw: g('dense/neck_dw'), pw: dn('neck_pw/kernel') },
      blocks: [0, 1, 2].map((i) => ({ norm: g(`dense/block_norm_${i}/scale`), dw: g(`dense/dw_${i}`), pw: dn(`pw_${i}/kernel`) })),
      final: g('dense/final_norm/scale'), out: dn('out/kernel'), bias: g('dense/bias'),
      proto: { blocks: [0, 1].map((i) => ({ norm: g(`dense/proto_norm_${i}/scale`), dw: g(`dense/proto_dw_${i}`), pw: dn(`proto_pw_${i}/kernel`) })), final: g('dense/proto_final_norm/scale'), proj: dn('protos/kernel') },
      coef: { blocks: [0, 1].map((i) => ({ norm: g(`dense/coef_norm_${i}/scale`), dw: g(`dense/coef_dw_${i}`), pw: dn(`coef_pw_${i}/kernel`) })), final: g('dense/coef_final_norm/scale'), proj: dn('coef/kernel') },
    };
    this.slot = { proj: c.dense('slot_proj/kernel'), pool: c.dense('slot_pool/kernel'), norm: g('slot_norm/scale') };
  }

  // rgb: canvas Float32Array 512*512*3 already normalised to [-1,1] (padding included); vh, vw valid size
  encode(img, vh, vw) {
    const st = this.stem;
    const valid = (s) => [Math.ceil(vh / s), Math.ceil(vw / s)];
    // stage 1: full conv 3->32, stride 2
    let { Y: F, H, W } = conv3s2(img, CANVAS, CANVAS, 3, st.w0, 32, 1);
    F = rmsnorm(F, 32, st.norms[0]);
    maskGrid(F, H, W, 32, ...valid(2));
    const S = {};
    let C = 32;
    for (let j = 0; j < 4; j++) {
      const a = mapInPlace(F.slice(), silu);
      const dw = dwconv3(a, H, W, C, st.dw[j], 2, 1);
      H = dw.H; W = dw.W;
      const Co = st.pw[j].out;
      F = linear(dw.Y, H * W, st.pw[j].w, Co, C);
      F = rmsnorm(F, Co, st.norms[j + 1], F);
      C = Co;
      const s = 2 << (j + 1);
      maskGrid(F, H, W, C, ...valid(s));
      if (s === 4 || s === 8 || s === 16) S[s] = { X: mapInPlace(F.slice(), silu), H, W, C };
    }
    const [gh, gw] = valid(32);
    const X = mapInPlace(F, silu); // 16x16x512
    // body
    for (const b of this.body) this.bodyBlock(b, X, gh, gw);
    // attention blocks with registers
    const T = 260;
    let Z = new Float32Array(T * D);
    Z.set(X); Z.set(this.registers, 256 * D);
    const valids = new Uint8Array(T);
    for (let p = 0; p < T; p++) valids[p] = p >= 256 || ((p >> 4) < gh && (p & 15) < gw) ? 1 : 0;
    const E = new Float32Array(256 * D);
    for (let l = 0; l < 12; l++) {
      // level memory contribution from the block input Z^(l)
      const zn = rmsnorm(Z.subarray(0, 256 * D), D, this.levelNorms[l]);
      const gl = this.levelGates.subarray(l * D, (l + 1) * D);
      for (let p = 0; p < 256; p++) for (let c = 0; c < D; c++) E[p * D + c] += gl[c] * zn[p * D + c];
      Z = this.attnBlock(this.top[l], Z, T, valids);
    }
    const zf = rmsnorm(Z.subarray(0, 256 * D), D, this.encNorm);
    addInPlace(E, zf);
    maskGrid(E, 16, 16, D, gh, gw);
    return { E, S, gh, gw, vh, vw };
  }

  bodyBlock(b, X, gh, gw) {
    const Zn = rmsnorm(X, D, b.mixNorm);
    const v = dwconv3(Zn, 16, 16, D, b.dwv, 1, 1).Y;
    const g = dwconv3(Zn, 16, 16, D, b.dwg, 1, 1).Y;
    for (let i = 0; i < v.length; i++) {
      const c = i % D;
      v[i] = (v[i] + b.bv[c]) * silu(g[i] + b.bg[c]);
    }
    maskGrid(v, 16, 16, D, gh, gw);
    const o = dwconv3(v, 16, 16, D, b.dwo, 1, 1).Y;
    maskGrid(o, 16, 16, D, gh, gw);
    addInPlace(X, o);
    const Hm = b.hconv.run(X, 256);
    maskGrid(Hm, 16, 16, D, gh, gw);
    // GRN over valid cells
    const r = new Float32Array(D);
    for (let p = 0; p < 256; p++) for (let c = 0; c < D; c++) r[c] += Hm[p * D + c] * Hm[p * D + c];
    let mean = 0;
    for (let c = 0; c < D; c++) { r[c] = Math.sqrt(r[c] + EPS); mean += r[c]; }
    mean /= D;
    for (let p = 0; p < 256; p++) {
      if ((p >> 4) >= gh || (p & 15) >= gw) continue;
      for (let c = 0; c < D; c++) {
        const h = Hm[p * D + c];
        X[p * D + c] += h + b.gamma[c] * h * (r[c] / (mean + EPS)) + b.beta[c];
      }
    }
  }

  attnBlock(t, Z, T, valids) {
    const z = rmsnorm(Z, D, t.norm);
    const q = linear(z, T, t.q.w, 128, D), k = linear(z, T, t.k.w, 32, D), v = linear(z, T, t.v.w, 64, D);
    rmsnorm(q, 32, t.qn, q); rmsnorm(k, 32, t.kn, k);
    // 2D RoPE (q = 16 per axis, theta 1e4): pairs (r, r+16); r < 8 rotate by row, r >= 8 by column
    for (let p = 0; p < 256; p++) {
      const row = p >> 4, col = p & 15;
      for (let h = 0; h < 4; h++) rope2d(q, p * 128 + h * 32, row, col);
      rope2d(k, p * 32, row, col);
    }
    const att = new Float32Array(T * 256);
    const sc = new Float32Array(T), scale = 1 / Math.sqrt(32);
    for (let p = 0; p < T; p++) for (let h = 0; h < 4; h++) {
      const qo = p * 128 + h * 32;
      for (let j = 0; j < T; j++) {
        if (!valids[j]) { sc[j] = -Infinity; continue; }
        let s = 0;
        for (let d = 0; d < 32; d++) s += q[qo + d] * k[j * 32 + d];
        sc[j] = s * scale;
      }
      softmaxInPlace(sc, 0, T);
      const ao = p * 256 + h * 64;
      for (let j = 0; j < T; j++) {
        const w = sc[j];
        if (w === 0) continue;
        for (let d = 0; d < 64; d++) att[ao + d] += w * v[j * 64 + d];
      }
    }
    const gate = linear(z, T, t.gate.w, 256, D);
    for (let i = 0; i < att.length; i++) att[i] *= sigmoid(gate[i]);
    const A = linear(att, T, t.out.w, D, 256);
    rmsnorm(A, D, t.post, A);
    for (let p = 0; p < T; p++) {
      if (!valids[p]) continue;
      for (let c = 0; c < D; c++) Z[p * D + c] += t.gateA * A[p * D + c];
    }
    const Hm = t.hconv.run(Z, T);
    for (let p = 0; p < T; p++) {
      if (!valids[p]) continue;
      for (let c = 0; c < D; c++) Z[p * D + c] += Hm[p * D + c];
    }
    return Z;
  }

  // residual dw/pw block on a 128-channel map: F + PW(DW(SiLU(N(F))))
  resBlock(b, F, H, W) {
    const a = mapInPlace(rmsnorm(F, 128, b.norm), silu);
    const d = dwconv3(a, H, W, 128, b.dw, 1, 1).Y;
    return addInPlace(linear(d, H * W, b.pw.w, 128, 128), F);
  }

  neckForward(enc) {
    const n = this.neck;
    const { E, S } = enc;
    const e = linear(E, 256, n.coarse.w, 128, D);
    let T32 = up2(e, 16, 16, 128);
    addInPlace(T32, linear(S[16].X, 32 * 32, n.mid.w, 128, 256));
    T32 = this.resBlock(n.neck, T32, 32, 32);
    let F = up2(T32, 32, 32, 128);
    addInPlace(F, linear(S[8].X, 64 * 64, n.fine.w, 128, 128));
    for (const b of n.blocks) F = this.resBlock(b, F, 64, 64);
    const Dm = mapInPlace(rmsnorm(F, 128, n.final), silu);
    maskGrid(Dm, 64, 64, 128, Math.ceil(enc.vh / 8), Math.ceil(enc.vw / 8));
    return Dm;
  }

  // dense detection output [64*64][10]
  detect(Dm) { return linear(Dm, 64 * 64, this.neck.out.w, 10, 128, this.neck.bias); }

  maskHead(h, F, H, W) {
    for (const b of h.blocks) F = this.resBlock(b, F, H, W);
    const a = mapInPlace(rmsnorm(F, 128, h.final), silu);
    return linear(a, H * W, h.proj.w, 32, 128);
  }

  coefficients(Dm) { return this.maskHead(this.neck.coef, Dm, 64, 64); }

  prototypes(Dm, enc) {
    const F = up2(Dm, 64, 64, 128);
    addInPlace(F, linear(enc.S[4].X, 128 * 128, this.neck.edge.w, 128, 64));
    return this.maskHead(this.neck.proto, F, 128, 128);
  }

  // box-reference slot for normalised canvas box b=[x1,y1,x2,y2] with centre cell (ci,cj) on 64 grid
  slotVector(Dm, E, enc, b, ci, cj, refEmbedding) {
    const f = new Float32Array(192);
    f.set(Dm.subarray((ci * 64 + cj) * 128, (ci * 64 + cj + 1) * 128));
    // 64 Fourier features of the normalised corners: per corner 8 sin then 8 cos of 2^r * pi * b
    for (let c = 0, o = 128; c < 4; c++, o += 16) {
      for (let r = 0; r < 8; r++) {
        f[o + r] = Math.sin(2 ** r * Math.PI * b[c]);
        f[o + 8 + r] = Math.cos(2 ** r * Math.PI * b[c]);
      }
    }
    const z = linear(f, 1, this.slot.proj.w, D, 192);
    // average the valid coarse cells overlapping the box, plus its centre cell
    const i0 = Math.max(0, Math.floor(b[1] * 16)), i1 = Math.min(enc.gh - 1, Math.ceil(b[3] * 16) - 1);
    const j0 = Math.max(0, Math.floor(b[0] * 16)), j1 = Math.min(enc.gw - 1, Math.ceil(b[2] * 16) - 1);
    const cells = new Set();
    const pm = this.opts.pool || 'center';
    if (pm === 'overlap') for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells.add(i * 16 + j);
    if (pm === 'center') for (let i = 0; i < enc.gh; i++) for (let j = 0; j < enc.gw; j++) { const y = (i + 0.5) / 16, x = (j + 0.5) / 16; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) cells.add(i * 16 + j); }
    if (pm === 'inside') for (let i = 0; i < enc.gh; i++) for (let j = 0; j < enc.gw; j++) { if (j / 16 >= b[0] && (j + 1) / 16 <= b[2] && i / 16 >= b[1] && (i + 1) / 16 <= b[3]) cells.add(i * 16 + j); }
    cells.add(Math.min(enc.gh - 1, ci >> 2) * 16 + Math.min(enc.gw - 1, cj >> 2));
    const pooled = new Float32Array(D);
    for (const p of cells) for (let c = 0; c < D; c++) pooled[c] += E[p * D + c];
    for (let c = 0; c < D; c++) pooled[c] /= cells.size;
    addInPlace(z, linear(pooled, 1, this.slot.pool.w, D, D));
    const s = rmsnorm(z, D, this.slot.norm);
    const sq = Math.sqrt(D);
    for (let c = 0; c < D; c++) s[c] += sq * refEmbedding[c];
    return s;
  }
}

// 3x3 stride-2 conv with `padLo` zero rows/cols before the input (Mirage uses symmetric padding of 1)
function conv3s2(X, H, W, Ci, K, Co, padLo) {
  const Ho = H >> 1, Wo = W >> 1;
  const Y = new Float32Array(Ho * Wo * Co);
  for (let i = 0; i < Ho; i++) for (let j = 0; j < Wo; j++) {
    const yo = (i * Wo + j) * Co;
    for (let dy = 0; dy < 3; dy++) {
      const y = 2 * i + dy - padLo;
      if (y < 0 || y >= H) continue;
      for (let dx = 0; dx < 3; dx++) {
        const x = 2 * j + dx - padLo;
        if (x < 0 || x >= W) continue;
        const xo = (y * W + x) * Ci;
        for (let ci = 0; ci < Ci; ci++) {
          const v = X[xo + ci];
          const ko = ((dy * 3 + dx) * Ci + ci) * Co;
          for (let co = 0; co < Co; co++) Y[yo + co] += v * K[ko + co];
        }
      }
    }
  }
  return { Y, H: Ho, W: Wo };
}

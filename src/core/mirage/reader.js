// Convolutional CTC text reader: crops a text box from the original image,
// scales it to 48 px high (aspect preserved) and reads it in overlapping
// 320 px windows; greedy CTC collapse across the joined window centres.
import { rmsnorm, linear, conv3, dwconv, dwconv3, silu, mapInPlace } from './ops.js';
import { resizeRegion, resizeArea } from './image.js';

const HEIGHT = 48, WIN = 320, DIM = 384;

export class Reader {
  constructor(c, opts = {}) {
    this.opts = opts;
    const g = (n) => c.get('reader/' + n);
    this.w0 = g('w0');
    this.stageNorm = [0, 1, 2, 3].map((i) => g(`stage_norm_${i}/scale`));
    this.dw = [0, 1, 2].map((i) => g(`dw_${i}`));
    this.pw = [0, 1, 2].map((i) => c.dense(`reader/pw_${i}/kernel`));
    this.blocks = [0, 1, 2, 3].map((i) => ({
      norm: g(`norm_${i}/scale`), mix: g(`mix_${i}`), up: c.dense(`reader/up_${i}/kernel`).w, down: c.dense(`reader/down_${i}/kernel`).w,
    }));
    this.final = g('final_norm/scale');
    this.out = c.dense('reader/out/kernel').w;
    this.bias = g('out/bias');
    this.classes = this.bias.length;
    this.charset = Array.from(c.get('reader_charset'), (v) => String.fromCodePoint(v));
  }

  // per-frame class probabilities for one normalised window [48][w][3]
  frames(J, w) {
    let { Y: G, H, W } = conv3(J, HEIGHT, w, 3, this.w0, 32, 2, 2, this.opts.readerPad ?? 1);
    G = rmsnorm(G, 32, this.stageNorm[0], G);
    const strides = [[2, 2], [2, 1], [2, 1]];
    let C = 32;
    for (let j = 0; j < 3; j++) {
      const a = mapInPlace(G.slice(), silu);
      const [sh, sw] = strides[j];
      const d = sh === 2 && sw === 2 ? dwconv3(a, H, W, C, this.dw[j], 2, 1) : dwconvStride(a, H, W, C, this.dw[j], sh, sw);
      H = d.H; W = d.W;
      const Co = this.pw[j].out;
      G = linear(d.Y, H * W, this.pw[j].w, Co, C);
      rmsnorm(G, Co, this.stageNorm[j + 1], G);
      C = Co;
    }
    // mean over height of SiLU(G4)
    const T = W, Z = new Float32Array(T * DIM);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < DIM; c++) Z[x * DIM + c] += silu(G[(y * W + x) * DIM + c]) / H;
    const vFirst = this.opts.readerValueFirst ?? true;
    for (const b of this.blocks) {
      const n = rmsnorm(Z, DIM, b.norm);
      const h = dwconv(n, 1, T, DIM, b.mix, 1, 5, 1, 1).Y;
      const ug = linear(h, T, b.up, 2 * DIM, DIM);
      const m = new Float32Array(T * DIM);
      for (let t = 0; t < T; t++) for (let c = 0; c < DIM; c++) {
        const v = ug[t * 2 * DIM + (vFirst ? c : DIM + c)], g = ug[t * 2 * DIM + (vFirst ? DIM + c : c)];
        m[t * DIM + c] = v * silu(g);
      }
      const o = linear(m, T, b.down, DIM, DIM);
      for (let i = 0; i < Z.length; i++) Z[i] += o[i];
    }
    const logits = linear(rmsnorm(Z, DIM, this.final), T, this.out, this.classes, DIM, this.bias);
    return { logits, T };
  }

  // img: decoded RGB; box in original pixels [x0,y0,x1,y1]
  read(img, box) {
    const [x0, y0, x1, y1] = box;
    const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
    let w = Math.max(4, Math.round(HEIGHT * bw / bh));
    if (this.opts.readerRound) w = Math.ceil(w / this.opts.readerRound) * this.opts.readerRound;
    let px;
    if ((this.opts.readerResize ?? 'area') === 'area') {
      const cx0 = Math.max(0, Math.floor(x0)), cy0 = Math.max(0, Math.floor(y0));
      const cx1 = Math.min(img.width, Math.max(cx0 + 1, Math.round(x1))), cy1 = Math.min(img.height, Math.max(cy0 + 1, Math.round(y1)));
      const cw = cx1 - cx0, chh = cy1 - cy0, sub = new Uint8Array(cw * chh * 3);
      for (let y = 0; y < chh; y++) sub.set(img.data.subarray(((cy0 + y) * img.width + cx0) * 3, ((cy0 + y) * img.width + cx1) * 3), y * cw * 3);
      px = resizeArea({ width: cw, height: chh, data: sub }, w, HEIGHT);
    } else px = resizeRegion(img, x0, y0, x1, y1, w, HEIGHT);
    const norm = new Float32Array(px.length);
    for (let i = 0; i < px.length; i++) norm[i] = px[i] / 127.5 - 1;
    const overlap = this.opts.readerOverlap ?? 64;
    const step = WIN - overlap;
    const frames = []; // [{t (global frame), probs-argmax}]
    const blank = this.opts.readerBlank ?? 0;
    const starts = [];
    if (w <= WIN) starts.push(0);
    else { for (let s = 0; s + WIN < w; s += step) starts.push(s); starts.push(w - WIN); }
    const fw = 4; // frames are 4 px wide
    let covered = 0; // global frame index up to which we already emitted
    let score = 0, nScore = 0;
    for (let si = 0; si < starts.length; si++) {
      const s = starts[si], ww = Math.min(WIN, w - s);
      const padTo = (this.opts.readerPadTo ?? true) ? WIN : ww;
      const win = new Float32Array(HEIGHT * padTo * 3).fill(this.opts.readerPadValue ?? -1);
      for (let y = 0; y < HEIGHT; y++) win.set(norm.subarray((y * w + s) * 3, (y * w + s + ww) * 3), y * padTo * 3);
      const fr = this.frames(win, padTo);
      const logits = fr.logits, T = Math.ceil(ww / 4);
      const g0 = s / fw;
      // keep frames from the window centre: up to the midpoint of the overlap with the next window
      const end = si + 1 < starts.length ? Math.round((starts[si + 1] / fw + g0 + T) / 2) : g0 + T;
      for (let t = 0; t < T; t++) {
        const gt = g0 + t;
        if (gt < covered || gt >= end) continue;
        let m = -Infinity, am = 0;
        for (let k = 0; k < this.classes; k++) if (logits[t * this.classes + k] > m) { m = logits[t * this.classes + k]; am = k; }
        let z = 0;
        for (let k = 0; k < this.classes; k++) z += Math.exp(logits[t * this.classes + k] - m);
        frames.push(am);
        if (am !== blank) { score += 1 / z; nScore++; }
      }
      covered = end;
    }
    let out = '', prev = -1;
    for (const k of frames) {
      if (k !== prev && k !== blank) out += this.charset[blank === 0 ? k - 1 : k] ?? '';
      prev = k;
    }
    return { string: out, confidence: nScore ? score / nScore : 0 };
  }
}

function dwconvStride(X, H, W, C, K, sh, sw) {
  // 3x3 depthwise, stride (sh, sw), symmetric padding of 1
  const Ho = Math.ceil(H / sh), Wo = Math.ceil(W / sw);
  const Y = new Float32Array(Ho * Wo * C);
  for (let i = 0; i < Ho; i++) for (let j = 0; j < Wo; j++) {
    const yo = (i * Wo + j) * C;
    for (let dy = 0; dy < 3; dy++) {
      const y = i * sh + dy - 1;
      if (y < 0 || y >= H) continue;
      for (let dx = 0; dx < 3; dx++) {
        const x = j * sw + dx - 1;
        if (x < 0 || x >= W) continue;
        const xo = (y * W + x) * C, ko = (dy * 3 + dx) * C;
        for (let c = 0; c < C; c++) Y[yo + c] += X[xo + c] * K[ko + c];
      }
    }
  }
  return { Y, H: Ho, W: Wo };
}

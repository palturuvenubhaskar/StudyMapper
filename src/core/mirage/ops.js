// Numeric kernels on Float32Array. Feature maps are HWC (row-major), token
// sequences are [T][C]. Dense weights are row-major [out][in].

export const EPS = 1e-6;
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export const silu = (x) => x / (1 + Math.exp(-x));
const GC = Math.sqrt(2 / Math.PI);
export const gelu = (x) => 0.5 * x * (1 + Math.tanh(GC * (x + 0.044715 * x * x * x)));

export function mapInPlace(a, f) { for (let i = 0; i < a.length; i++) a[i] = f(a[i]); return a; }

// zero-centred-scale RMSNorm over the last dim C: (1+s)*x/sqrt(mean(x^2)+eps)
export function rmsnorm(x, C, scale, out = new Float32Array(x.length)) {
  const n = x.length / C;
  for (let r = 0; r < n; r++) {
    const o = r * C;
    let ss = 0;
    for (let c = 0; c < C; c++) ss += x[o + c] * x[o + c];
    const inv = 1 / Math.sqrt(ss / C + EPS);
    if (scale) for (let c = 0; c < C; c++) out[o + c] = (1 + scale[c]) * x[o + c] * inv;
    else for (let c = 0; c < C; c++) out[o + c] = x[o + c] * inv;
  }
  return out;
}

// Y[n][o] = sum_i X[n][i] W[o][i] (+ b[o])
export function linear(X, N, W, out, inDim, bias, Y = new Float32Array(N * out)) {
  for (let n = 0; n < N; n++) {
    const xo = n * inDim, yo = n * out;
    let o = 0;
    for (; o + 3 < out; o += 4) {
      const w0 = o * inDim, w1 = w0 + inDim, w2 = w1 + inDim, w3 = w2 + inDim;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (let i = 0; i < inDim; i++) {
        const x = X[xo + i];
        s0 += x * W[w0 + i]; s1 += x * W[w1 + i]; s2 += x * W[w2 + i]; s3 += x * W[w3 + i];
      }
      Y[yo + o] = s0 + (bias ? bias[o] : 0); Y[yo + o + 1] = s1 + (bias ? bias[o + 1] : 0);
      Y[yo + o + 2] = s2 + (bias ? bias[o + 2] : 0); Y[yo + o + 3] = s3 + (bias ? bias[o + 3] : 0);
    }
    for (; o < out; o++) {
      const w0 = o * inDim;
      let s = 0;
      for (let i = 0; i < inDim; i++) s += X[xo + i] * W[w0 + i];
      Y[yo + o] = s + (bias ? bias[o] : 0);
    }
  }
  return Y;
}

// Depthwise 3x3 conv (HWC), kernel [9][C] (row-major kh,kw), stride s.
// padLo: zeros added before the first row/col (SAME, stride 2 with even input => 0).
export function dwconv3(X, H, W, C, K, s = 1, padLo = 1) {
  const Ho = Math.ceil(H / s), Wo = Math.ceil(W / s);
  const Y = new Float32Array(Ho * Wo * C);
  for (let i = 0; i < Ho; i++) for (let j = 0; j < Wo; j++) {
    const yo = (i * Wo + j) * C;
    for (let dy = 0; dy < 3; dy++) {
      const y = i * s + dy - padLo;
      if (y < 0 || y >= H) continue;
      for (let dx = 0; dx < 3; dx++) {
        const x = j * s + dx - padLo;
        if (x < 0 || x >= W) continue;
        const xo = (y * W + x) * C, ko = (dy * 3 + dx) * C;
        for (let c = 0; c < C; c++) Y[yo + c] += X[xo + c] * K[ko + c];
      }
    }
  }
  return { Y, H: Ho, W: Wo };
}

// Generic depthwise conv with kernel kh x kw ([kh*kw][C]), strides (sh, sw), SAME padding.
export function dwconv(X, H, W, C, K, kh, kw, sh, sw) {
  const Ho = Math.ceil(H / sh), Wo = Math.ceil(W / sw);
  const ph = Math.max((Ho - 1) * sh + kh - H, 0) >> 1, pw = Math.max((Wo - 1) * sw + kw - W, 0) >> 1;
  const Y = new Float32Array(Ho * Wo * C);
  for (let i = 0; i < Ho; i++) for (let j = 0; j < Wo; j++) {
    const yo = (i * Wo + j) * C;
    for (let dy = 0; dy < kh; dy++) {
      const y = i * sh + dy - ph;
      if (y < 0 || y >= H) continue;
      for (let dx = 0; dx < kw; dx++) {
        const x = j * sw + dx - pw;
        if (x < 0 || x >= W) continue;
        const xo = (y * W + x) * C, ko = (dy * kw + dx) * C;
        for (let c = 0; c < C; c++) Y[yo + c] += X[xo + c] * K[ko + c];
      }
    }
  }
  return { Y, H: Ho, W: Wo };
}

// Full 3x3 conv, kernel HWIO flattened [(kh*3+kw)*Ci + ci][Co], strides (sh, sw), SAME.
export function conv3(X, H, W, Ci, K, Co, sh, sw, padLo) {
  const Ho = Math.ceil(H / sh), Wo = Math.ceil(W / sw);
  const ph = padLo ?? (Math.max((Ho - 1) * sh + 3 - H, 0) >> 1), pw = padLo ?? (Math.max((Wo - 1) * sw + 3 - W, 0) >> 1);
  const Y = new Float32Array(Ho * Wo * Co);
  for (let i = 0; i < Ho; i++) for (let j = 0; j < Wo; j++) {
    const yo = (i * Wo + j) * Co;
    for (let dy = 0; dy < 3; dy++) {
      const y = i * sh + dy - ph;
      if (y < 0 || y >= H) continue;
      for (let dx = 0; dx < 3; dx++) {
        const x = j * sw + dx - pw;
        if (x < 0 || x >= W) continue;
        const xo = (y * W + x) * Ci;
        for (let ci = 0; ci < Ci; ci++) {
          const v = X[xo + ci];
          if (v === 0) continue;
          const ko = ((dy * 3 + dx) * Ci + ci) * Co;
          for (let co = 0; co < Co; co++) Y[yo + co] += v * K[ko + co];
        }
      }
    }
  }
  return { Y, H: Ho, W: Wo };
}

// nearest-neighbour x2 upsample (HWC)
export function up2(X, H, W, C) {
  const Y = new Float32Array(4 * H * W * C);
  const W2 = 2 * W;
  for (let i = 0; i < 2 * H; i++) for (let j = 0; j < W2; j++) {
    const s = ((i >> 1) * W + (j >> 1)) * C, d = (i * W2 + j) * C;
    for (let c = 0; c < C; c++) Y[d + c] = X[s + c];
  }
  return Y;
}

export function addInPlace(a, b) { for (let i = 0; i < a.length; i++) a[i] += b[i]; return a; }

// zero rows outside the valid h x w region of an H x W grid
export function maskGrid(X, H, W, C, vh, vw) {
  if (vh >= H && vw >= W) return X;
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
    if (i < vh && j < vw) continue;
    X.fill(0, (i * W + j) * C, (i * W + j + 1) * C);
  }
  return X;
}

export function softmaxInPlace(a, off, n) {
  let m = -Infinity;
  for (let i = off; i < off + n; i++) if (a[i] > m) m = a[i];
  let s = 0;
  for (let i = off; i < off + n; i++) { const e = Math.exp(a[i] - m); a[i] = e; s += e; }
  for (let i = off; i < off + n; i++) a[i] /= s;
}

// Image helpers: decode PNG/JPEG (pure JS decoders), EXIF orientation,
// letterboxing onto Mirage's 512 px canvas and crop/resize for the reader.
// pngjs / jpeg-js are CommonJS and only loaded under Node; in a browser pass {data,width,height} RGB
// (decode with createImageBitmap + canvas) instead of encoded bytes.
const require = null;

export function isRGB(img) {
  return img && img.data && Number.isInteger(img.width) && Number.isInteger(img.height) &&
    img.width > 0 && img.height > 0 && img.data.length === img.width * img.height * 3;
}

function exifOrientation(buf) {
  // JPEG: scan APP1 Exif for tag 0x0112
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return 1;
  let p = 2;
  while (p + 4 < buf.length) {
    if (buf[p] !== 0xff) return 1;
    const marker = buf[p + 1], len = (buf[p + 2] << 8) | buf[p + 3];
    if (marker === 0xda || marker === 0xd9) return 1;
    if (marker === 0xe1 && buf.toString('latin1', p + 4, p + 10) === 'Exif\0\0') {
      const t = p + 10, le = buf[t] === 0x49;
      const u16 = (o) => (le ? buf[o] | (buf[o + 1] << 8) : (buf[o] << 8) | buf[o + 1]);
      const u32 = (o) => (le ? (buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16)) + buf[o + 3] * 2 ** 24 : buf[o] * 2 ** 24 + ((buf[o + 1] << 16) | (buf[o + 2] << 8) | buf[o + 3]));
      const ifd = t + u32(t + 4);
      if (ifd + 2 > buf.length) return 1;
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 12 > buf.length) return 1;
        if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 1; }
      }
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}

function orient(img, o) {
  if (o === 1) return img;
  const { width: W, height: H, data } = img;
  const swap = o >= 5;
  const w = swap ? H : W, h = swap ? W : H;
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sx, sy;
    switch (o) {
      case 2: sx = W - 1 - x; sy = y; break;
      case 3: sx = W - 1 - x; sy = H - 1 - y; break;
      case 4: sx = x; sy = H - 1 - y; break;
      case 5: sx = y; sy = x; break;
      case 6: sx = y; sy = H - 1 - x; break;
      case 7: sx = W - 1 - y; sy = H - 1 - x; break;
      case 8: sx = W - 1 - y; sy = x; break;
      default: sx = x; sy = y;
    }
    const s = (sy * W + sx) * 3, d = (y * w + x) * 3;
    out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2];
  }
  return { width: w, height: h, data: out };
}

// Decode encoded PNG or JPEG bytes into packed RGB (alpha dropped, like Pillow's convert("RGB")).
export function decodeImage(bytes) {
  if (!require) throw new Error('decodeImage needs Node.js; in a browser pass {data, width, height} packed RGB');
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength ?? bytes.length);
  let rgba, width, height, o = 1;
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(buf);
    ({ width, height } = png); rgba = png.data;
  } else if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) {
    const jpeg = require('jpeg-js');
    const im = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024, maxResolutionInMP: 200 });
    ({ width, height } = im); rgba = im.data;
    o = exifOrientation(buf);
  } else {
    throw new Error('unsupported image format: pass PNG or JPEG bytes, or {data,width,height} RGB');
  }
  const data = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    data[i * 3] = rgba[j]; data[i * 3 + 1] = rgba[j + 1]; data[i * 3 + 2] = rgba[j + 2];
  }
  return orient({ width, height, data }, o);
}

// Bilinear resize (half-pixel centres) of an RGB region [x0,y0,x1,y1) to w x h; returns Float32 RGB in pixel units.
export function resizeRegion(img, x0, y0, x1, y1, w, h) {
  const { width: W, height: H, data } = img;
  const out = new Float32Array(w * h * 3);
  const sx = (x1 - x0) / w, sy = (y1 - y0) / h;
  for (let y = 0; y < h; y++) {
    let fy = y0 + (y + 0.5) * sy - 0.5;
    fy = Math.min(Math.max(fy, 0), H - 1);
    const iy = Math.floor(fy), ty = fy - iy, iy1 = Math.min(iy + 1, H - 1);
    for (let x = 0; x < w; x++) {
      let fx = x0 + (x + 0.5) * sx - 0.5;
      fx = Math.min(Math.max(fx, 0), W - 1);
      const ix = Math.floor(fx), tx = fx - ix, ix1 = Math.min(ix + 1, W - 1);
      const a = (iy * W + ix) * 3, b = (iy * W + ix1) * 3, c = (iy1 * W + ix) * 3, d = (iy1 * W + ix1) * 3;
      const o = (y * w + x) * 3;
      for (let k = 0; k < 3; k++) {
        out[o + k] = (data[a + k] * (1 - tx) + data[b + k] * tx) * (1 - ty) + (data[c + k] * (1 - tx) + data[d + k] * tx) * ty;
      }
    }
  }
  return out;
}

// Area-average resize, used when shrinking (avoids aliasing); falls back to bilinear when enlarging.
export function resizeArea(img, w, h) {
  const { width: W, height: H, data } = img;
  if (w >= W || h >= H) return resizeRegion(img, 0, 0, W, H, w, h);
  const out = new Float32Array(w * h * 3);
  const sx = W / w, sy = H / h;
  for (let y = 0; y < h; y++) {
    const ya = y * sy, yb = ya + sy;
    for (let x = 0; x < w; x++) {
      const xa = x * sx, xb = xa + sx;
      let r = 0, g = 0, b = 0, wt = 0;
      for (let yy = Math.floor(ya); yy < Math.min(H, Math.ceil(yb)); yy++) {
        const wy = Math.min(yb, yy + 1) - Math.max(ya, yy);
        for (let xx = Math.floor(xa); xx < Math.min(W, Math.ceil(xb)); xx++) {
          const wx = Math.min(xb, xx + 1) - Math.max(xa, xx), ww = wx * wy, p = (yy * W + xx) * 3;
          r += data[p] * ww; g += data[p + 1] * ww; b += data[p + 2] * ww; wt += ww;
        }
      }
      const o = (y * w + x) * 3;
      out[o] = r / wt; out[o + 1] = g / wt; out[o + 2] = b / wt;
    }
  }
  return out;
}

// Fit into the 512 canvas at the top-left. The long side becomes 512 and each
// side is rounded up to a multiple of 32 (a slight stretch, matching the
// reference engine), so the valid region covers whole stride-32 cells.
// Returns the normalised [-1,1] canvas plus per-axis scales canvas px / original px.
export function letterbox(img, canvas = 512, opts = {}) {
  const r = canvas / Math.max(img.width, img.height);
  const q = opts.round ?? 32;
  const fit = (v) => Math.min(canvas, Math.max(q, Math.ceil(Math.max(1, Math.round(v * r)) / q) * q));
  const w = fit(img.width), h = fit(img.height);
  const px = (opts.resize ?? 'area') === 'area' ? resizeArea(img, w, h) : resizeRegion(img, 0, 0, img.width, img.height, w, h);
  const out = new Float32Array(canvas * canvas * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 3, d = (y * canvas + x) * 3;
    out[d] = px[s] / 127.5 - 1; out[d + 1] = px[s + 1] / 127.5 - 1; out[d + 2] = px[s + 2] / 127.5 - 1;
  }
  return { canvas: out, w, h, sx: w / img.width, sy: h / img.height };
}

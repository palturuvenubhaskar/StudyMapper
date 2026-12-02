// Mask post-processing: instance mask rasterisation in original-image pixels,
// boundary tracing to polygons, Douglas-Peucker simplification and COCO RLE.

// logits: Float32Array over a 128x128 canvas grid (4 px cells); rx, ry: canvas px per raster px.
// Returns Uint8Array mask of size W x H (original pixels), restricted to the box.
export function rasterise(logits, rx, ry, W, H, boxOrig, threshold) {
  const thr = Math.log(threshold / (1 - threshold)); // compare on logits
  const [bx0, by0, bx1, by1] = boxOrig;
  const out = new Uint8Array(W * H);
  const x0 = Math.max(0, Math.floor(bx0)), x1 = Math.min(W, Math.ceil(bx1));
  const y0 = Math.max(0, Math.floor(by0)), y1 = Math.min(H, Math.ceil(by1));
  for (let y = y0; y < y1; y++) {
    // original pixel centre -> canvas px -> 128 grid (cell centres at 4k+2)
    let gy = ((y + 0.5) * ry) / 4 - 0.5;
    gy = Math.min(Math.max(gy, 0), 127);
    const iy = Math.floor(gy), ty = gy - iy, iy1 = Math.min(iy + 1, 127);
    for (let x = x0; x < x1; x++) {
      let gx = ((x + 0.5) * rx) / 4 - 0.5;
      gx = Math.min(Math.max(gx, 0), 127);
      const ix = Math.floor(gx), tx = gx - ix, ix1 = Math.min(ix + 1, 127);
      const v = (logits[iy * 128 + ix] * (1 - tx) + logits[iy * 128 + ix1] * tx) * (1 - ty) +
        (logits[iy1 * 128 + ix] * (1 - tx) + logits[iy1 * 128 + ix1] * tx) * ty;
      if (v > thr) out[y * W + x] = 1;
    }
  }
  return out;
}

// COCO uncompressed RLE (column-major), {size:[H,W], counts}
export function rle(mask, W, H) {
  const counts = [];
  let cur = 0, run = 0;
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    const v = mask[y * W + x];
    if (v === cur) run++;
    else { counts.push(run); run = 1; cur = v; }
  }
  counts.push(run);
  return { size: [H, W], counts };
}

// Trace outer boundaries of 8-connected... (4-connected pixel regions) as closed vertex loops on the pixel-corner grid.
export function traceOuter(mask, W, H) {
  // directed edges keep foreground on the left; key = vertex index (W+1)*(H+1)
  const VW = W + 1;
  const next = new Map(); // start vertex -> array of end vertices
  const add = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? mask[y * W + x] : 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x]) continue;
    // clockwise in image coords (y down): top edge left->right, right edge top->bottom, ...
    if (!at(x, y - 1)) add(y * VW + x, y * VW + x + 1);
    if (!at(x + 1, y)) add(y * VW + x + 1, (y + 1) * VW + x + 1);
    if (!at(x, y + 1)) add((y + 1) * VW + x + 1, (y + 1) * VW + x);
    if (!at(x - 1, y)) add((y + 1) * VW + x, y * VW + x);
  }
  const loops = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const loop = [];
      let v = start;
      let guard = 0;
      do {
        loop.push(v);
        const l = next.get(v);
        const n = l.pop();
        if (!l.length) next.delete(v);
        v = n;
        if (++guard > 4 * (W + 1) * (H + 1)) break;
      } while (v !== start && next.has(v));
      if (loop.length >= 4) loops.push(loop.map((p) => [p % VW, Math.floor(p / VW)]));
    }
  }
  // signed area: outer loops (clockwise on screen) have positive area with y down
  const area = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; } return s / 2; };
  return loops.map((pts) => ({ pts, area: area(pts) })).filter((l) => l.area > 0).sort((a, b) => b.area - a.area);
}

function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function simplifyClosed(pts, tol) {
  if (pts.length <= 4) return pts;
  // split at the farthest point from pts[0]
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = dp(pts.slice(0, far + 1), tol), b = dp(pts.slice(far).concat([pts[0]]), tol);
  return a.slice(0, -1).concat(b.slice(0, -1));
}

// polygons in 0..1000 coords as flat [x,y,...] lists, largest first
export function polygons(mask, W, H, tol = 1.5, minArea = 2) {
  return traceOuter(mask, W, H).filter((l) => l.area >= minArea).map(({ pts }) => {
    const s = simplifyClosed(pts, tol);
    const flat = [];
    for (const [x, y] of s) flat.push(Math.round((x / W) * 1000), Math.round((y / H) * 1000));
    return flat;
  });
}

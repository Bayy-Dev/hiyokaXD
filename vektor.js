/* Vektorisasi gambar -> grup warna (port dari Yorify VektorTracer.kt: imagetracerjs 1.2.6 + palet median-cut,
   blur selektif, hapus latar, urut layer dari bbox terbesar). Hasilnya dikirim ke SVG2AM.render().
   Dipakai di browser (window.VEKTOR) dan Node (module.exports) untuk tes. */
(function (root) {
"use strict";

var PRESET = { logo: [8, 4, 12, 0, 720], anime: [16, 5, 8, 1, 720], detail: [32, 5, 4, 0, 1080] }; /* warna, ketelitian, buang noise, blur, sisi terpanjang */
var LTRES = [0, 3, 2, 1.2, 0.8, 0.5, 0.3];

var LOOKUP = [
  -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
  0,1,0,-1,-1,-1,-1,-1,-1,-1,-1,-1,0,2,-1,0,
  -1,-1,-1,-1,-1,-1,-1,-1,0,1,0,-1,0,0,1,0,
  0,0,1,0,-1,-1,-1,-1,0,2,-1,0,-1,-1,-1,-1,
  -1,-1,-1,-1,0,0,1,0,0,3,0,1,-1,-1,-1,-1,
  13,3,0,1,13,2,-1,0,7,1,0,-1,7,0,1,0,
  -1,-1,-1,-1,0,1,0,-1,-1,-1,-1,-1,0,3,0,1,
  0,3,0,1,0,2,-1,0,-1,-1,-1,-1,-1,-1,-1,-1,
  0,3,0,1,0,2,-1,0,-1,-1,-1,-1,-1,-1,-1,-1,
  -1,-1,-1,-1,0,1,0,-1,-1,-1,-1,-1,0,3,0,1,
  11,1,0,-1,14,0,1,0,14,3,0,1,11,2,-1,0,
  -1,-1,-1,-1,0,0,1,0,0,3,0,1,-1,-1,-1,-1,
  0,0,1,0,-1,-1,-1,-1,0,2,-1,0,-1,-1,-1,-1,
  -1,-1,-1,-1,-1,-1,-1,-1,0,1,0,-1,0,0,1,0,
  0,1,0,-1,-1,-1,-1,-1,-1,-1,-1,-1,0,2,-1,0,
  -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1
];
var GKS = [
  [0.27901, 0.44198, 0.27901],
  [0.135336, 0.228569, 0.272192, 0.228569, 0.135336],
  [0.086776, 0.136394, 0.178908, 0.195843, 0.178908, 0.136394, 0.086776],
  [0.063327, 0.093095, 0.122589, 0.144599, 0.152781, 0.144599, 0.122589, 0.093095, 0.063327],
  [0.049692, 0.069304, 0.089767, 0.107988, 0.120651, 0.125194, 0.120651, 0.107988, 0.089767, 0.069304, 0.049692]
];

/* ---------- hapus background (flood fill dari tepi) ---------- */
function removeBackground(px, w, h) {
  var at = function (x, y) { var i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
  var corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)], ref = corners[0], best = -1;
  corners.forEach(function (c) {
    var n = 0;
    corners.forEach(function (o) { if (Math.abs(c[0] - o[0]) + Math.abs(c[1] - o[1]) + Math.abs(c[2] - o[2]) < 40) n++; });
    if (n > best) { best = n; ref = c; }
  });
  var tol = 48, seen = new Uint8Array(w * h), stack = new Int32Array(w * h), sp = 0;
  var close = function (i) { return px[i + 3] < 16 || Math.abs(px[i] - ref[0]) + Math.abs(px[i + 1] - ref[1]) + Math.abs(px[i + 2] - ref[2]) <= tol; };
  var push = function (x, y) { var k = y * w + x; if (!seen[k] && close(k * 4)) { seen[k] = 1; stack[sp++] = k; } };
  var x, y;
  for (x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (sp > 0) {
    var k = stack[--sp], cx = k % w, cy = (k / w) | 0;
    px[k * 4 + 3] = 0;
    if (cx > 0) push(cx - 1, cy);
    if (cx < w - 1) push(cx + 1, cy);
    if (cy > 0) push(cx, cy - 1);
    if (cy < h - 1) push(cx, cy + 1);
  }
}

/* ---------- palet median-cut ---------- */
function makeBox(items) {
  var lo = [255, 255, 255], hi = [0, 0, 0], tot = 0, i, q;
  for (i = 0; i < items.length; i++) {
    var it = items[i], v = [it.r, it.g, it.b];
    tot += it.n;
    for (q = 0; q < 3; q++) { if (v[q] < lo[q]) lo[q] = v[q]; if (v[q] > hi[q]) hi[q] = v[q]; }
  }
  var c = 0, rg = hi[0] - lo[0];
  if (hi[1] - lo[1] > rg) { c = 1; rg = hi[1] - lo[1]; }
  if (hi[2] - lo[2] > rg) { c = 2; rg = hi[2] - lo[2]; }
  return { items: items, ch: c, range: rg, total: tot, prio: rg * Math.pow(tot, 0.3) };
}
function buildPalette(px, n) {
  var hist = new Map(), hasAlpha = false, i;
  for (i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) { hasAlpha = true; continue; }
    var key = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3), e = hist.get(key);
    if (!e) { e = [0, 0, 0, 0]; hist.set(key, e); }
    e[0]++; e[1] += px[i]; e[2] += px[i + 1]; e[3] += px[i + 2];
  }
  var items = [];
  hist.forEach(function (e) { items.push({ n: e[0], r: e[1] / e[0], g: e[2] / e[0], b: e[3] / e[0], sr: e[1], sg: e[2], sb: e[3] }); });
  var want = Math.max(1, n - (hasAlpha ? 1 : 0)), boxes = [];
  if (items.length) boxes.push(makeBox(items));
  while (boxes.length < want) {
    var bi = -1, bp = 0;
    boxes.forEach(function (b, idx) { if (b.items.length > 1 && b.range > 6 && b.prio > bp) { bp = b.prio; bi = idx; } });
    if (bi < 0) break;
    var b = boxes[bi], ch = b.ch === 0 ? "r" : b.ch === 1 ? "g" : "b";
    b.items.sort(function (p, q) { return p[ch] - q[ch]; });
    var half = b.total / 2, acc = 0, cut = 0;
    while (cut < b.items.length - 1) { acc += b.items[cut].n; if (acc >= half) break; cut++; }
    var a1 = b.items.slice(0, cut + 1), a2 = b.items.slice(cut + 1);
    if (!a2.length) a2 = [a1.pop()];
    boxes[bi] = makeBox(a1);
    boxes.splice(bi + 1, 0, makeBox(a2));
  }
  var pal = [];
  boxes.forEach(function (bx) {
    var sn = 0, sr = 0, sg = 0, sb = 0;
    bx.items.forEach(function (it) { sn += it.n; sr += it.sr; sg += it.sg; sb += it.sb; });
    pal.push({ r: Math.floor(sr / sn + 0.5), g: Math.floor(sg / sn + 0.5), b: Math.floor(sb / sn + 0.5), a: 255 });
  });
  if (hasAlpha) pal.push({ r: 0, g: 0, b: 0, a: 0 });
  if (!pal.length) pal.push({ r: 0, g: 0, b: 0, a: 0 });
  return pal;
}

/* ---------- blur selektif (hanya area noise, tepi tajam tetap) ---------- */
function blur(src, w, h, radiusIn, delta) {
  if (radiusIn < 1) return src;
  var radius = Math.min(5, radiusIn), gk = GKS[radius - 1], out = new Uint8ClampedArray(src.length), half = new Uint8ClampedArray(src.length);
  var x, y, k, i, o, r, g, b, a, wa, wt, t;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    r = g = b = a = wa = 0;
    for (k = -radius; k <= radius; k++) {
      t = x + k;
      if (t >= 0 && t < w) { i = (y * w + t) * 4; wt = gk[k + radius]; r += src[i] * wt; g += src[i + 1] * wt; b += src[i + 2] * wt; a += src[i + 3] * wt; wa += wt; }
    }
    o = (y * w + x) * 4; half[o] = Math.floor(r / wa); half[o + 1] = Math.floor(g / wa); half[o + 2] = Math.floor(b / wa); half[o + 3] = Math.floor(a / wa);
  }
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    r = g = b = a = wa = 0;
    for (k = -radius; k <= radius; k++) {
      t = y + k;
      if (t >= 0 && t < h) { i = (t * w + x) * 4; wt = gk[k + radius]; r += half[i] * wt; g += half[i + 1] * wt; b += half[i + 2] * wt; a += half[i + 3] * wt; wa += wt; }
    }
    o = (y * w + x) * 4; out[o] = Math.floor(r / wa); out[o + 1] = Math.floor(g / wa); out[o + 2] = Math.floor(b / wa); out[o + 3] = Math.floor(a / wa);
  }
  for (i = 0; i < src.length; i += 4) {
    var d = Math.abs(out[i] - src[i]) + Math.abs(out[i + 1] - src[i + 1]) + Math.abs(out[i + 2] - src[i + 2]) + Math.abs(out[i + 3] - src[i + 3]);
    if (d > delta) { out[i] = src[i]; out[i + 1] = src[i + 1]; out[i + 2] = src[i + 2]; out[i + 3] = src[i + 3]; }
  }
  return out;
}

/* ---------- pathscan ---------- */
var bbIncludes = function (p, c) { return p[0] < c[0] && p[1] < c[1] && p[2] > c[2] && p[3] > c[3]; };
function pointInPoly(p, pa) {
  var isin = false, i = 0, j = pa.length - 1;
  while (i < pa.length) {
    if (((pa[i].y > p.y) !== (pa[j].y > p.y)) && (p.x < (pa[j].x - pa[i].x) * (p.y - pa[i].y) / (pa[j].y - pa[i].y) + pa[i].x)) isin = !isin;
    j = i++;
  }
  return isin;
}
function pathscan(arr, aw, ah, pathomit) {
  var paths = [], jj, ii;
  for (jj = 0; jj < ah; jj++) for (ii = 0; ii < aw; ii++) {
    var v0 = arr[jj * aw + ii];
    if (v0 !== 4 && v0 !== 11) continue;
    var px = ii, py = jj, path = { bbox: [px, py, px, py], pts: [], holes: [], isHole: false }, dir = 1, holepath = v0 === 11, finished = false;
    while (!finished) {
      path.pts.push({ x: px - 1, y: py - 1, t: arr[py * aw + px], ls: 0 });
      var bb = path.bbox;
      if (px - 1 < bb[0]) bb[0] = px - 1;
      if (px - 1 > bb[2]) bb[2] = px - 1;
      if (py - 1 < bb[1]) bb[1] = py - 1;
      if (py - 1 > bb[3]) bb[3] = py - 1;
      var cell = arr[py * aw + px], li = (cell * 4 + dir) * 4;
      if (LOOKUP[li + 1] < 0) break; /* jalur rusak, hentikan supaya tidak loop selamanya */
      arr[py * aw + px] = LOOKUP[li]; dir = LOOKUP[li + 1]; px += LOOKUP[li + 2]; py += LOOKUP[li + 3];
      if (px - 1 === path.pts[0].x && py - 1 === path.pts[0].y) {
        finished = true;
        if (path.pts.length >= pathomit) {
          path.isHole = holepath;
          if (holepath) {
            var parentIdx = 0, parentBox = [-1, -1, aw + 1, ah + 1];
            for (var pc = 0; pc < paths.length; pc++) {
              if (!paths[pc].isHole && bbIncludes(paths[pc].bbox, path.bbox) && bbIncludes(parentBox, paths[pc].bbox) && pointInPoly(path.pts[0], paths[pc].pts)) { parentIdx = pc; parentBox = paths[pc].bbox; }
            }
            if (paths.length) paths[parentIdx].holes.push(paths.length);
          }
          paths.push(path);
        }
      }
    }
  }
  return paths;
}

/* ---------- internodes ---------- */
function dirOf(x1, y1, x2, y2) {
  if (x1 < x2) return y1 < y2 ? 1 : y1 > y2 ? 7 : 0;
  if (x1 > x2) return y1 < y2 ? 3 : y1 > y2 ? 5 : 4;
  return y1 < y2 ? 2 : y1 > y2 ? 6 : 8;
}
function rightAngle(p, i1, i2, i3, i4, i5) {
  return (p[i3].x === p[i1].x && p[i3].x === p[i2].x && p[i3].y === p[i4].y && p[i3].y === p[i5].y) ||
         (p[i3].y === p[i1].y && p[i3].y === p[i2].y && p[i3].x === p[i4].x && p[i3].x === p[i5].x);
}
function internodes(paths) {
  return paths.map(function (p) {
    var np = { bbox: p.bbox, pts: [], holes: p.holes.slice(), isHole: p.isHole }, pts = p.pts, n = pts.length;
    for (var i = 0; i < n; i++) {
      var nx = (i + 1) % n, nx2 = (i + 2) % n, pv = (i - 1 + n) % n, pv2 = (i - 2 + n) % n;
      if (rightAngle(pts, pv2, pv, i, nx, nx2)) {
        if (np.pts.length) { var last = np.pts[np.pts.length - 1]; last.ls = dirOf(last.x, last.y, pts[i].x, pts[i].y); }
        np.pts.push({ x: pts[i].x, y: pts[i].y, t: 0, ls: dirOf(pts[i].x, pts[i].y, (pts[i].x + pts[nx].x) / 2, (pts[i].y + pts[nx].y) / 2) });
      }
      np.pts.push({
        x: (pts[i].x + pts[nx].x) / 2, y: (pts[i].y + pts[nx].y) / 2, t: 0,
        ls: dirOf((pts[i].x + pts[nx].x) / 2, (pts[i].y + pts[nx].y) / 2, (pts[nx].x + pts[nx2].x) / 2, (pts[nx].y + pts[nx2].y) / 2)
      });
    }
    return np;
  });
}

/* ---------- tracepath: garis lurus + kurva kuadratik ---------- */
function line(x1, y1, x2, y2) { return { q: false, x1: x1, y1: y1, x2: x2, y2: y2 }; }
function curve(x1, y1, x2, y2, x3, y3) { return { q: true, x1: x1, y1: y1, x2: x2, y2: y2, x3: x3, y3: y3 }; }
function fitseq(pts, ltres, qtres, s, e) {
  var n = pts.length;
  if (e > n || e < 0) return [];
  var errorpoint = s, errorval = 0, curvepass = true, tl = e - s;
  if (tl < 0) tl += n;
  if (tl === 0) return [];
  var vx = (pts[e].x - pts[s].x) / tl, vy = (pts[e].y - pts[s].y) / tl, pc = (s + 1) % n, pl, px, py, d2;
  while (pc !== e) {
    pl = pc - s; if (pl < 0) pl += n;
    px = pts[s].x + vx * pl; py = pts[s].y + vy * pl;
    d2 = (pts[pc].x - px) * (pts[pc].x - px) + (pts[pc].y - py) * (pts[pc].y - py);
    if (d2 > ltres) curvepass = false;
    if (d2 > errorval) { errorpoint = pc; errorval = d2; }
    pc = (pc + 1) % n;
  }
  if (curvepass) return [line(pts[s].x, pts[s].y, pts[e].x, pts[e].y)];
  var fit = errorpoint;
  curvepass = true; errorval = 0;
  var t = (fit - s) / tl, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
  var cpx = (a * pts[s].x + c * pts[e].x - pts[fit].x) / -b, cpy = (a * pts[s].y + c * pts[e].y - pts[fit].y) / -b;
  pc = s + 1;
  var guard = 0;
  while (pc !== e && guard++ <= n + 2) {
    if (pc >= n) pc = 0;
    if (pc === e) break;
    t = (pc - s) / tl; a = (1 - t) * (1 - t); b = 2 * (1 - t) * t; c = t * t;
    px = a * pts[s].x + b * cpx + c * pts[e].x; py = a * pts[s].y + b * cpy + c * pts[e].y;
    d2 = (pts[pc].x - px) * (pts[pc].x - px) + (pts[pc].y - py) * (pts[pc].y - py);
    if (d2 > qtres) curvepass = false;
    if (d2 > errorval) { errorpoint = pc; errorval = d2; }
    pc = (pc + 1) % n;
  }
  if (curvepass) return [curve(pts[s].x, pts[s].y, cpx, cpy, pts[e].x, pts[e].y)];
  var split = fit;
  if (split === s || split === e) return [line(pts[s].x, pts[s].y, pts[e].x, pts[e].y)];
  return fitseq(pts, ltres, qtres, s, split).concat(fitseq(pts, ltres, qtres, split, e));
}
function tracepath(path, ltres, qtres) {
  var pts = path.pts, n = pts.length, segs = [];
  if (n >= 3) {
    var pcnt = 0;
    while (pcnt < n) {
      var t1 = pts[pcnt].ls, t2 = -1, seqend = pcnt + 1;
      while (seqend < n - 1 && (pts[seqend].ls === t1 || pts[seqend].ls === t2 || t2 === -1)) {
        if (pts[seqend].ls !== t1 && t2 === -1) t2 = pts[seqend].ls;
        seqend++;
      }
      if (seqend >= n - 1) seqend = 0;
      segs = segs.concat(fitseq(pts, ltres, qtres, pcnt, seqend));
      pcnt = seqend > 0 ? seqend : n;
    }
  }
  return { segs: segs, bbox: path.bbox, holes: path.holes, isHole: path.isHole };
}

/* path (+ lubang-lubangnya) -> perintah [["M",x,y],["L",x,y],["C",...],["Z"]]; kuadratik diubah ke kubik */
function pathToCmds(layer, p) {
  var cmds = [], cx = 0, cy = 0;
  var move = function (x, y) { cmds.push(["M", x, y]); cx = x; cy = y; };
  var lin = function (x, y) { cmds.push(["L", x, y]); cx = x; cy = y; };
  var quad = function (qx, qy, ex, ey) {
    cmds.push(["C", cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey]);
    cx = ex; cy = ey;
  };
  var segs = p.segs;
  move(segs[0].x1, segs[0].y1);
  segs.forEach(function (s) { if (s.q) quad(s.x2, s.y2, s.x3, s.y3); else lin(s.x2, s.y2); });
  cmds.push(["Z"]);
  p.holes.forEach(function (hi) {
    if (hi >= layer.length) return;
    var hs = layer[hi].segs;
    if (!hs.length) return;
    var last = hs[hs.length - 1];
    move(last.q ? last.x3 : last.x2, last.q ? last.y3 : last.y2);
    for (var k = hs.length - 1; k >= 0; k--) { var s = hs[k]; if (s.q) quad(s.x2, s.y2, s.x1, s.y1); else lin(s.x1, s.y1); }
    cmds.push(["Z"]);
  });
  return cmds;
}

/* ---------- utama ----------
   j: {rgba:Uint8ClampedArray, w, h, colors, acc, omit, blur, rmbg, merge}
   hasil: {groups:[{col:{r,g,b,a:1}, cmds}], w, h, colorCount}  (koordinat piksel gambar, layer terbesar di bawah) */
function trace(j) {
  var w = j.w, h = j.h, px = new Uint8ClampedArray(j.rgba);
  if (j.rmbg) removeBackground(px, w, h);
  var pal = buildPalette(px, j.colors), ltres = LTRES[Math.max(1, Math.min(6, j.acc))];
  var data = j.blur > 0 ? blur(px, w, h, j.blur, 20) : px, aw = w + 2, ah = h + 2, arr = new Int16Array(aw * ah).fill(-1);
  var lastKey = -1, lastCi = 0, x, y, k;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var idx = (y * w + x) * 4, r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3], key = r * 16777216 + g * 65536 + b * 256 + a, ci;
    if (key === lastKey) ci = lastCi;
    else {
      var best = 0, cdl = 1024;
      for (k = 0; k < pal.length; k++) {
        var p = pal[k], cd = Math.abs(p.r - r) + Math.abs(p.g - g) + Math.abs(p.b - b) + Math.abs(p.a - a);
        if (cd < cdl) { cdl = cd; best = k; }
      }
      ci = best; lastKey = key; lastCi = ci;
    }
    arr[(y + 1) * aw + (x + 1)] = ci;
  }
  var layers = [], layer = new Uint8Array(aw * ah);
  pal.forEach(function (pc, c) {
    if (pc.a < 128) { layers.push([]); return; }
    layer.fill(0);
    var any = false, yy, xx;
    for (yy = 1; yy < ah; yy++) for (xx = 1; xx < aw; xx++) {
      var v = (arr[(yy - 1) * aw + (xx - 1)] === c ? 1 : 0) + (arr[(yy - 1) * aw + xx] === c ? 2 : 0) + (arr[yy * aw + (xx - 1)] === c ? 8 : 0) + (arr[yy * aw + xx] === c ? 4 : 0);
      layer[yy * aw + xx] = v;
      if (v !== 0 && v !== 15) any = true;
    }
    if (!any) { layers.push([]); return; }
    layers.push(internodes(pathscan(layer, aw, ah, j.omit)).map(function (p) { return tracepath(p, ltres, ltres); }));
  });

  /* urut: bbox terbesar paling bawah */
  var order = [];
  layers.forEach(function (ly, li) {
    if (pal[li].a < 128 || !ly.length) return;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    ly.forEach(function (pa) { if (!pa.isHole) { x0 = Math.min(x0, pa.bbox[0]); y0 = Math.min(y0, pa.bbox[1]); x1 = Math.max(x1, pa.bbox[2]); y1 = Math.max(y1, pa.bbox[3]); } });
    order.push({ li: li, area: Math.max(0, (x1 - x0) * (y1 - y0)), pos: order.length });
  });
  order.sort(function (p, q) { return q.area - p.area || p.pos - q.pos; });

  var groups = [], seen = {};
  order.forEach(function (o) {
    var ly = layers[o.li], pc = pal[o.li], col = { r: pc.r, g: pc.g, b: pc.b, a: 1 }, all = [];
    ly.forEach(function (pa) {
      if (pa.isHole || pa.segs.length < 2) return;
      var cm = pathToCmds(ly, pa);
      if (j.merge) all = all.concat(cm); else groups.push({ col: col, cmds: cm });
    });
    if (j.merge && all.length) groups.push({ col: col, cmds: all });
    seen[pc.r + "," + pc.g + "," + pc.b] = 1;
  });
  if (!groups.length) throw new Error("Tidak ada bentuk yang terdeteksi. Naikkan jumlah warna atau kecilkan \"Buang noise\".");
  return { groups: groups, w: w, h: h, colorCount: Object.keys(seen).length };
}

var api = { trace: trace, PRESET: PRESET };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.VEKTOR = api;
})(typeof self !== "undefined" ? self : this);

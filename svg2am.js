/* SVG -> XML vektor Alight Motion. Format mengikuti sample AM (scene > embedScene > scene > shape).
   Dipakai di browser (window.SVG2AM) dan Node (module.exports) untuk tes. */
(function (root) {
"use strict";
var NAMES = { black:"#000000", white:"#ffffff", red:"#ff0000", green:"#008000", lime:"#00ff00", blue:"#0000ff", yellow:"#ffff00", cyan:"#00ffff", aqua:"#00ffff", magenta:"#ff00ff", fuchsia:"#ff00ff", gray:"#808080", grey:"#808080", silver:"#c0c0c0", maroon:"#800000", olive:"#808000", navy:"#000080", teal:"#008080", purple:"#800080", orange:"#ffa500", pink:"#ffc0cb", brown:"#a52a2a" };
var K = 0.5522847498;
var clamp = function (v) { return Math.max(0, Math.min(255, Math.round(v))); };
var chan = function (v) { return v.slice(-1) === "%" ? clamp(parseFloat(v) * 2.55) : clamp(parseFloat(v)); };

function parseColor(s) {
  s = String(s || "").trim().toLowerCase();
  if (!s || s === "none" || s === "transparent") return null;
  if (NAMES[s]) s = NAMES[s];
  var m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    var h = m[1];
    if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
    if (h.length === 6) h += "ff";
    if (h.length !== 8) return null;
    return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16), a: parseInt(h.substr(6, 2), 16) / 255 };
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    var p = m[1].split(/[\s,\/]+/).filter(Boolean);
    if (p.length < 3) return null;
    var a = p.length > 3 ? (p[3].slice(-1) === "%" ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1;
    return { r: chan(p[0]), g: chan(p[1]), b: chan(p[2]), a: a };
  }
  return null;
}

/* matriks [a,b,c,d,e,f]: x' = a x + c y + e ; y' = b x + d y + f */
var ID = [1, 0, 0, 1, 0, 0];
function mul(m, n) { return [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]]; }
function parseTransform(str) {
  var m = ID, re = /(\w+)\s*\(([^)]*)\)/g, t;
  while ((t = re.exec(str || ""))) {
    var a = t[2].split(/[\s,]+/).filter(Boolean).map(parseFloat), n = t[1], r;
    if (n === "translate") r = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
    else if (n === "scale") r = [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0];
    else if (n === "rotate") {
      var c = Math.cos((a[0] || 0) * Math.PI / 180), s = Math.sin((a[0] || 0) * Math.PI / 180);
      r = [c, s, -s, c, 0, 0];
      if (a.length > 2) r = mul(mul([1, 0, 0, 1, a[1], a[2]], r), [1, 0, 0, 1, -a[1], -a[2]]);
    }
    else if (n === "matrix" && a.length === 6) r = a;
    else if (n === "skewX") r = [1, 0, Math.tan(a[0] * Math.PI / 180), 1, 0, 0];
    else if (n === "skewY") r = [1, Math.tan(a[0] * Math.PI / 180), 0, 1, 0, 0];
    else continue;
    m = mul(m, r);
  }
  return m;
}

function arc(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [["L", x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  var phi = phiDeg * Math.PI / 180, c = Math.cos(phi), s = Math.sin(phi);
  var dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
  var lam = xp * xp / (rx * rx) + yp * yp / (ry * ry);
  if (lam > 1) { var q = Math.sqrt(lam); rx *= q; ry *= q; }
  var num = rx*rx*ry*ry - rx*rx*yp*yp - ry*ry*xp*xp, den = rx*rx*yp*yp + ry*ry*xp*xp;
  var co = Math.sqrt(Math.max(0, num / den)) * (fa === fs ? -1 : 1);
  var cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
  var cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  var ang = function (ux, uy, vx, vy) { return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); };
  var th = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry), d = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!fs && d > 0) d -= 2 * Math.PI; else if (fs && d < 0) d += 2 * Math.PI;
  var n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2) - 1e-9)), st = d / n, t = 4 / 3 * Math.tan(st / 4), out = [];
  var tr = function (X, Y) { X *= rx; Y *= ry; return [c * X - s * Y + cx, s * X + c * Y + cy]; };
  for (var k = 0; k < n; k++) {
    var a2 = th + st, c1 = Math.cos(th), s1 = Math.sin(th), c2 = Math.cos(a2), s2 = Math.sin(a2);
    var p1 = tr(c1 - t * s1, s1 + t * c1), p2 = tr(c2 + t * s2, s2 - t * c2), p3 = tr(c2, s2);
    out.push(["C", p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]]); th = a2;
  }
  return out;
}

/* d="..." -> [["M",x,y],["L",x,y],["C",x1,y1,x2,y2,x,y],["Z"]] (semua absolut) */
function parsePath(d) {
  var tk = String(d || "").match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  var i = 0, out = [], cx = 0, cy = 0, sx = 0, sy = 0, cmd = "", pc = "", lx = 0, ly = 0;
  var num = function () { return parseFloat(tk[i++]); };
  var more = function () { return i < tk.length && !/^[a-zA-Z]$/.test(tk[i]); };
  while (i < tk.length) {
    if (/^[a-zA-Z]$/.test(tk[i])) cmd = tk[i++]; else if (!cmd) break;
    var rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === "Z") { out.push(["Z"]); cx = sx; cy = sy; pc = "Z"; continue; }
    do {
      var ox = rel ? cx : 0, oy = rel ? cy : 0, x, y, x1, y1, x2, y2;
      if (C === "M" || C === "L") {
        x = num() + ox; y = num() + oy;
        if (isNaN(x + y)) return out;
        out.push([C, x, y]); cx = x; cy = y;
        if (C === "M") { sx = x; sy = y; C = "L"; }
        pc = C;
      } else if (C === "H") { x = num() + ox; out.push(["L", x, cy]); cx = x; pc = "L"; }
      else if (C === "V") { y = num() + oy; out.push(["L", cx, y]); cy = y; pc = "L"; }
      else if (C === "C") {
        x1 = num() + ox; y1 = num() + oy; x2 = num() + ox; y2 = num() + oy; x = num() + ox; y = num() + oy;
        out.push(["C", x1, y1, x2, y2, x, y]); lx = x2; ly = y2; cx = x; cy = y; pc = "C";
      } else if (C === "S") {
        x2 = num() + ox; y2 = num() + oy; x = num() + ox; y = num() + oy;
        x1 = pc === "C" ? 2 * cx - lx : cx; y1 = pc === "C" ? 2 * cy - ly : cy;
        out.push(["C", x1, y1, x2, y2, x, y]); lx = x2; ly = y2; cx = x; cy = y; pc = "C";
      } else if (C === "Q" || C === "T") {
        if (C === "Q") { x1 = num() + ox; y1 = num() + oy; } else { x1 = pc === "Q" ? 2 * cx - lx : cx; y1 = pc === "Q" ? 2 * cy - ly : cy; }
        x = num() + ox; y = num() + oy;
        out.push(["C", cx + 2/3*(x1-cx), cy + 2/3*(y1-cy), x + 2/3*(x1-x), y + 2/3*(y1-y), x, y]);
        lx = x1; ly = y1; cx = x; cy = y; pc = "Q";
      } else if (C === "A") {
        var rx = num(), ry = num(), rot = num(), fa = num(), fs = num(); x = num() + ox; y = num() + oy;
        arc(cx, cy, rx, ry, rot, !!fa, !!fs, x, y).forEach(function (s) { out.push(s); });
        cx = x; cy = y; pc = "A";
      } else { i++; }
    } while (more());
  }
  return out;
}

function ellipse(cx, cy, rx, ry) {
  var kx = rx * K, ky = ry * K;
  return [["M", cx + rx, cy], ["C", cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry], ["C", cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
          ["C", cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry], ["C", cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy], ["Z"]];
}
function rect(x, y, w, h, rx, ry) {
  if (rx == null && ry != null) rx = ry; if (ry == null && rx != null) ry = rx;
  rx = Math.min(rx || 0, w / 2); ry = Math.min(ry || 0, h / 2);
  if (!rx || !ry) return [["M", x, y], ["L", x + w, y], ["L", x + w, y + h], ["L", x, y + h], ["Z"]];
  var a = rx * K, b = ry * K;
  return [["M", x + rx, y], ["L", x + w - rx, y], ["C", x + w - rx + a, y, x + w, y + ry - b, x + w, y + ry], ["L", x + w, y + h - ry],
          ["C", x + w, y + h - ry + b, x + w - rx + a, y + h, x + w - rx, y + h], ["L", x + rx, y + h], ["C", x + rx - a, y + h, x, y + h - ry + b, x, y + h - ry],
          ["L", x, y + ry], ["C", x, y + ry - b, x + rx - a, y, x + rx, y], ["Z"]];
}
function applyM(cmds, m) {
  return cmds.map(function (c) {
    var o = [c[0]];
    for (var i = 1; i < c.length; i += 2) o.push(m[0]*c[i] + m[2]*c[i+1] + m[4], m[1]*c[i] + m[3]*c[i+1] + m[5]);
    return o;
  });
}

function styleOf(el) {
  var o = {}, s = el.getAttribute("style") || "";
  s.split(";").forEach(function (p) { var k = p.indexOf(":"); if (k > 0) o[p.slice(0, k).trim()] = p.slice(k + 1).trim(); });
  return o;
}
var prop = function (el, st, k) { return st[k] != null ? st[k] : el.getAttribute(k); };
var kids = function (el) { var o = []; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) o.push(n); return o; };
var tagOf = function (el) { return String(el.localName || el.tagName || "").replace(/^.*:/, "").toLowerCase(); };

/* kumpulkan elemen berisi fill jadi [{col:{r,g,b,a}, cmds}] urut z (bawah -> atas) */
function collect(doc, warn) {
  var items = [], byId = {};
  (function idx(e) { if (e.getAttribute && e.getAttribute("id")) byId[e.getAttribute("id")] = e; kids(e).forEach(idx); })(doc.documentElement);
  function gradColor(ref) {
    var m = String(ref).match(/url\(\s*['"]?#([^)'"]+)/), g = m && byId[m[1]];
    var stop = g && kids(g).filter(function (k) { return tagOf(k) === "stop"; })[0];
    if (!stop) return null;
    warn.gradient = (warn.gradient || 0) + 1;
    var st = styleOf(stop);
    return parseColor(prop(stop, st, "stop-color") || "#000");
  }
  function walk(el, inh) {
    var tag = tagOf(el);
    if (/^(defs|clippath|mask|symbol|title|desc|metadata|style|script|lineargradient|radialgradient|pattern|filter|marker)$/.test(tag)) return;
    if (/^(use|text|image|foreignobject)$/.test(tag)) { warn[tag] = (warn[tag] || 0) + 1; return; }
    var st = styleOf(el);
    if (prop(el, st, "display") === "none" || prop(el, st, "visibility") === "hidden") return;
    var now = { m: mul(inh.m, parseTransform(el.getAttribute("transform"))), fill: inh.fill, fo: inh.fo, op: inh.op };
    var f = prop(el, st, "fill"); if (f != null && f !== "inherit") now.fill = f.trim();
    var fo = prop(el, st, "fill-opacity"); if (fo != null && fo !== "") now.fo = parseFloat(fo);
    var op = prop(el, st, "opacity"); if (op != null && op !== "") now.op = inh.op * parseFloat(op);
    var cmds = null, n = function (k) { return parseFloat(el.getAttribute(k)) || 0; };
    if (tag === "path") cmds = parsePath(el.getAttribute("d"));
    else if (tag === "rect") { var rx = el.getAttribute("rx"), ry = el.getAttribute("ry"); cmds = rect(n("x"), n("y"), n("width"), n("height"), rx == null ? null : parseFloat(rx), ry == null ? null : parseFloat(ry)); }
    else if (tag === "circle") cmds = ellipse(n("cx"), n("cy"), n("r"), n("r"));
    else if (tag === "ellipse") cmds = ellipse(n("cx"), n("cy"), n("rx"), n("ry"));
    else if (tag === "polygon" || tag === "polyline") {
      var v = (el.getAttribute("points") || "").match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
      cmds = []; for (var i = 0; i + 1 < v.length; i += 2) cmds.push([i ? "L" : "M", parseFloat(v[i]), parseFloat(v[i + 1])]);
      if (cmds.length) cmds.push(["Z"]);
    }
    if (cmds && cmds.length > 1) {
      var fill = now.fill, col = /^url\(/i.test(fill) ? gradColor(fill) : parseColor(fill);
      if (col && !/^[Mm]$/.test(cmds[cmds.length - 1][0])) {
        var a = col.a * (isNaN(now.fo) ? 1 : now.fo) * (isNaN(now.op) ? 1 : now.op);
        if (a > 0.02) items.push({ col: { r: col.r, g: col.g, b: col.b, a: Math.min(1, a) }, cmds: applyM(cmds, now.m) });
      }
    }
    kids(el).forEach(function (k) { walk(k, now); });
  }
  walk(doc.documentElement, { m: ID, fill: "#000000", fo: 1, op: 1 });
  return items;
}

var f2 = function (v) { v = Math.round(v * 100) / 100; return String(v === 0 ? 0 : v); };
var hex2 = function (v) { return ("0" + clamp(v).toString(16)).slice(-2); };
var esc = function (s) { return String(s).replace(/[<>&"]/g, function (c) { return { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]; }); };

function dString(cmds, ox, oy) {
  return cmds.map(function (c) {
    if (c[0] === "Z") return "Z";
    var p = []; for (var i = 1; i < c.length; i += 2) p.push(f2(c[i] - ox) + " " + f2(c[i + 1] - oy));
    return c[0] + " " + p.join(", ");
  }).join("");
}

/* opts: {parse(svgText)->doc, width, height, margin, animate, title, bg:{r,g,b}} */
function convert(svg, o) {
  o = o || {};
  var warn = {}, doc = o.parse(svg);
  var items = collect(doc, warn);
  // gabung elemen berurutan yang warnanya sama (urutan z tetap) -> 1 shape per warna
  var groups = [];
  items.forEach(function (it) {
    var g = groups[groups.length - 1], k = it.col.r + "," + it.col.g + "," + it.col.b + "," + it.col.a.toFixed(2);
    if (g && g.k === k) g.cmds = g.cmds.concat(it.cmds); else groups.push({ k: k, col: it.col, cmds: it.cmds.slice() });
  });
  if (o.bg && groups.length > 1) {
    var best = -1, bd = 70;
    groups.forEach(function (g, i) { var d = Math.sqrt(Math.pow(g.col.r - o.bg.r, 2) + Math.pow(g.col.g - o.bg.g, 2) + Math.pow(g.col.b - o.bg.b, 2)); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) groups.splice(best, 1);
  }
  return render(groups, o, warn);
}

/* groups: [{col:{r,g,b,a}, cmds}] koordinat bebas; di-fit ke kanvas lalu jadi XML AM */
function render(groups, o, warn) {
  var W = o.width || 1080, H = o.height || 1080;
  if (!groups.length) throw new Error("Tidak ada bentuk berwarna yang bisa dikonversi");
  // kotak batas semua titik, lalu pas-kan ke kanvas
  var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  groups.forEach(function (g) { g.cmds.forEach(function (c) { for (var i = 1; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); } }); });
  var bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6), mg = o.margin == null ? 0.05 : o.margin;
  var s = Math.min(W * (1 - 2 * mg) / bw, H * (1 - 2 * mg) / bh), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  var pts = 0, shapes = [];
  groups.forEach(function (g) {
    var c = applyM(g.cmds, [s, 0, 0, s, W / 2 - mx * s, H / 2 - my * s]);
    var a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9;
    c.forEach(function (q) { for (var i = 1; i < q.length; i += 2) { a0 = Math.min(a0, q[i]); a1 = Math.max(a1, q[i]); b0 = Math.min(b0, q[i + 1]); b1 = Math.max(b1, q[i + 1]); } });
    pts += c.length;
    shapes.push({ col: g.col, cmds: c, cx: Math.round((a0 + a1)) / 2, cy: Math.round((b0 + b1)) / 2 });
  });
  var n = shapes.length, anim = !!o.animate, last = 0.2 + 0.14 * (n - 1) + 0.55;
  var base = Math.max(1, Math.min(60, o.secs || 3)) * 1000, fps = o.fps || 30, seam = o.seam !== false;
  var total = anim ? Math.max(base, Math.ceil((last + 1.4) * 10) * 100) : base;
  var head = function (inner) {
    return '<scene title="' + (inner ? "" : esc(o.title || "vector")) + '" width="' + W + '" height="' + H + '" exportWidth="' + W + '" exportHeight="' + H + '" bgcolor="#00000000" totalTime="' + total + '" fps="' + fps + '" modifiedTime="' + (inner ? 0 : Date.now()) +
      '" precompose="dynamicResolution" amver="1028425" ffver="106" am="com.alightcreative.motion/5.0.273.1028425" amplatform="android" retime="' + (inner ? "off" : "freeze") + '" retimeAdaptFPS="false">';
  };
  var out = ["<?xml version='1.0' encoding='UTF-8' ?>", head(false),
    '  <embedScene id="300000001" label="' + esc(o.title || "Vector Layer") + '" startTime="0" endTime="' + total + '" fillType="intrinsic" outTime="' + total + '" mediaFillMode="fill">',
    "    <transform>", '      <location value="' + (W / 2).toFixed(6) + "," + (H / 2).toFixed(6) + ',0.000000" />', "    </transform>",
    '    <fillColor value="#ff000000" />', "    " + head(true)];
  var prev = [];
  shapes.forEach(function (sh, i) {
    var col = sh.col, hx = hex2(col.r) + hex2(col.g) + hex2(col.b), argb = "#" + hex2(col.a * 255) + hx, st = 0.2 + 0.14 * i;
    var kf = function (t, v, e) { return '            <kf t="' + t.toFixed(6) + '" v="' + v + '"' + (e ? ' e="cubicBezier 0.34 1.56 0.64 1.0"' : "") + " />"; };
    out.push('      <shape id="' + (i + 1) + '" label="Warna ' + ("0" + (i + 1)).slice(-2) + " #" + hx.toUpperCase() + '" startTime="0" endTime="' + total + '" fillType="color" mediaFillMode="fill">',
      "        <transform>", '          <location value="' + sh.cx.toFixed(6) + "," + sh.cy.toFixed(6) + ',0.000000" />');
    if (anim) {
      out.push("          <scale>", kf(0, "0.000000,0.000000"), kf(st, "0.000000,0.000000"), kf(st + 0.55, "1.000000,1.000000", 1), "          </scale>",
        "          <opacity>", kf(0, "0.000000"), kf(st, "0.000000"), kf(st + 0.15, "1.000000"), "          </opacity>");
    }
    out.push("        </transform>", '        <fillColor value="' + argb + '" />');
    if (seam) out.push('        <path-stroke direction="centered" join="round" end-size="1.500000">', '          <color value="' + argb + '" />', '          <size value="1.000000" />', "        </path-stroke>");
    out.push('        <path d="' + dString(sh.cmds, sh.cx, sh.cy) + '" />', "      </shape>");
    prev.push('<path fill="rgb(' + col.r + "," + col.g + "," + col.b + ')" fill-opacity="' + col.a.toFixed(2) + '" d="' + dString(sh.cmds, 0, 0) + '"/>');
  });
  out.push("    </scene>", "  </embedScene>", "</scene>", "");
  return { xml: out.join("\n"), shapes: n, points: pts, warn: warn, width: W, height: H,
           preview: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '">' + prev.join("") + "</svg>" };
}


/* palet warna dari piksel gambar: warna terbanyak yang cukup berjauhan (cocok untuk logo / ilustrasi datar) */
function palette(d, n) {
  var bins = {}, trans = 0, tot = 0, step = Math.max(1, Math.floor(d.length / 4 / 80000)), i, k, b;
  for (i = 0; i < d.length; i += 4 * step) {
    tot++;
    if (d[i + 3] < 128) { trans++; continue; }
    k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3);
    b = bins[k] || (bins[k] = { n: 0, r: 0, g: 0, b: 0 });
    b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2];
  }
  var list = Object.keys(bins).map(function (key) { var q = bins[key]; return { n: q.n, r: q.r / q.n, g: q.g / q.n, b: q.b / q.n }; }).sort(function (a, c) { return c.n - a.n; });
  var dd = function (p, c) { return Math.sqrt(Math.pow(p.r - c.r, 2) + Math.pow(p.g - c.g, 2) + Math.pow(p.b - c.b, 2)); };
  var pal, dist = 64;
  do {
    pal = [];
    list.forEach(function (c) { if (pal.length < n && pal.every(function (p) { return dd(p, c) >= dist; })) pal.push({ r: c.r, g: c.g, b: c.b }); });
    dist *= 0.75;
  } while (pal.length < n && pal.length < list.length && dist > 5);
  for (var it = 0; it < 2; it++) { // rapikan: rata-rata tiap kelompok
    var acc = pal.map(function () { return { n: 0, r: 0, g: 0, b: 0 }; });
    list.forEach(function (c) {
      var bi = 0, bd = 1e9; pal.forEach(function (p, j) { var x = dd(p, c); if (x < bd) { bd = x; bi = j; } });
      var a = acc[bi]; a.n += c.n; a.r += c.r * c.n; a.g += c.g * c.n; a.b += c.b * c.n;
    });
    pal = pal.map(function (p, j) { var a = acc[j]; return a.n ? { r: a.r / a.n, g: a.g / a.n, b: a.b / a.n } : p; });
  }
  pal = pal.map(function (p) { return { r: clamp(p.r), g: clamp(p.g), b: clamp(p.b), a: 255 }; });
  if (trans / tot > 0.01) pal.push({ r: 0, g: 0, b: 0, a: 0 });
  return pal;
}
/* warna latar dari 4 sudut gambar (kalau semuanya buram dan mirip) */
function cornerBg(imgd) {
  var w = imgd.width, h = imgd.height, d = imgd.data, px = [0, w - 1, (h - 1) * w, h * w - 1].map(function (p) { return [d[p * 4], d[p * 4 + 1], d[p * 4 + 2], d[p * 4 + 3]]; });
  if (px.some(function (p) { return p[3] < 200; })) return null;
  var ok = px.every(function (p) { return Math.abs(p[0] - px[0][0]) + Math.abs(p[1] - px[0][1]) + Math.abs(p[2] - px[0][2]) < 60; });
  return ok ? { r: px[0][0], g: px[0][1], b: px[0][2] } : null;
}

var api = { render: render, palette: palette, cornerBg: cornerBg, convert: convert, parsePath: parsePath, parseColor: parseColor };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SVG2AM = api;
})(typeof self !== "undefined" ? self : this);

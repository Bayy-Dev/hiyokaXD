import { search, searchFallback } from "../lib/pin.js";

const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 40;
}
const strip = (a, t) => (t === "image" ? a.filter((i) => i.type !== "video") : t === "video" ? a.filter((i) => i.type === "video") : a);
const EMPTY = { items: [], bm: null };

export default async function handler(req, res) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  const q = String(req.query?.q || "").trim().slice(0, 100);
  const type = ["image", "video"].includes(req.query?.type) ? req.query.type : "all";
  const bm = typeof req.query?.bm === "string" && req.query.bm.length < 3000 ? req.query.bm : null;
  if (!q) return res.status(400).json({ status: "error", message: "Ketik kata kunci dulu." });

  let items = [], next = null, how = "pinterest";
  try {
    if (type === "all") {
      // Gabungan: cari di pencarian foto dan pencarian video sekaligus, lalu dicampur (3 foto : 1 video).
      let b = {};
      if (bm) { try { b = JSON.parse(bm) || {}; } catch { b = {}; } }
      const [rp, rv] = await Promise.allSettled([
        !bm || typeof b.p === "string" ? search(q, { scope: "pins", bm: b.p || null }) : EMPTY,
        !bm || typeof b.v === "string" ? search(q, { scope: "videos", bm: b.v || null }) : EMPTY,
      ]);
      if (rp.status === "rejected" && rv.status === "rejected") throw rp.reason;
      const P = rp.status === "fulfilled" ? rp.value : EMPTY, V = rv.status === "fulfilled" ? rv.value : EMPTY;
      const seen = new Set(), push = (x) => { if (x && !seen.has(x.id)) { seen.add(x.id); items.push(x); } };
      let i = 0, j = 0;
      while (i < P.items.length || j < V.items.length) {
        for (let k = 0; k < 3 && i < P.items.length; k++) push(P.items[i++]);
        if (j < V.items.length) push(V.items[j++]);
      }
      next = P.bm || V.bm ? JSON.stringify({ p: P.bm, v: V.bm }) : null;
    } else {
      const r = await search(q, { scope: type === "video" ? "videos" : "pins", bm });
      items = strip(r.items, type); next = r.bm;
    }
  } catch {
    if (!bm) { try { items = strip(await searchFallback(q), type); how = "cadangan"; } catch {} }
  }
  if (!items.length && !bm && how === "pinterest") {
    try { items = strip(await searchFallback(q), type); how = "cadangan"; next = null; } catch {}
  }
  res.setHeader("cache-control", "public, s-maxage=120, stale-while-revalidate=300");
  return res.status(200).json({ status: "ok", items, bm: next, source: how });
}

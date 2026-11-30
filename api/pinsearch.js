import { search, searchFallback } from "../lib/pin.js";

const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 40;
}

export default async function handler(req, res) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  const q = String(req.query?.q || "").trim().slice(0, 100);
  const type = ["image", "video"].includes(req.query?.type) ? req.query.type : "all";
  const bm = typeof req.query?.bm === "string" && req.query.bm.length < 600 ? req.query.bm : null;
  if (!q) return res.status(400).json({ status: "error", message: "Ketik kata kunci dulu." });

  let items = [], next = null, how = "pinterest";
  try {
    const r = await search(q, { scope: type === "video" ? "videos" : "pins", bm });
    items = r.items; next = r.bm;
  } catch {
    if (!bm) {
      try { items = await searchFallback(q); how = "cadangan"; } catch {}
    }
  }
  if (type === "image") items = items.filter((i) => i.type !== "video");
  if (type === "video") items = items.filter((i) => i.type === "video");
  if (!items.length && !bm && how === "pinterest") {
    try { items = await searchFallback(q); how = "cadangan"; if (type === "image") items = items.filter((i) => i.type !== "video"); if (type === "video") items = items.filter((i) => i.type === "video"); } catch {}
  }
  res.setHeader("cache-control", "public, s-maxage=120, stale-while-revalidate=300");
  return res.status(200).json({ status: "ok", items, bm: next, source: how });
}

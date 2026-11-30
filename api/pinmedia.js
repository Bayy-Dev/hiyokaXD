import { media } from "../lib/pin.js";

const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 40;
}

export default async function handler(req, res) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  const id = String(req.query?.id || "");
  if (!/^\d{5,25}$/.test(id)) return res.status(400).json({ status: "error", message: "ID pin tidak valid." });
  try {
    const m = await media(id);
    res.setHeader("cache-control", "public, s-maxage=300");
    return res.status(200).json({ status: "ok", ...m });
  } catch {
    return res.status(502).json({ status: "error", message: "Gagal mengambil media pin ini." });
  }
}

import { seal } from "../lib/token.js";
import { resolveDownn, cleanUrl, slug, BASE as DOWNN } from "../lib/mediadownn.js";

// Pembatas sederhana per instance (best effort; tanpa penyimpanan bersama).
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}
const KIND = { video: "Video", audio: "Audio", image: "Gambar" };

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });

  const input = req.method === "POST" ? req.body?.url : req.query?.url;
  const url = cleanUrl(typeof input === "string" ? input : "");
  if (!url) return res.status(400).json({ status: "error", code: "INVALID_URL", message: "Link tidak valid. Pastikan diawali https://" });

  const a = await resolveDownn(url);
  if (!a.ok) {
    const timeout = a.error === "timeout";
    return res.status(502).json({
      status: "error", code: timeout ? "TIMEOUT" : "SOURCE_FAILED",
      message: timeout ? "Sumber terlalu lama merespons. Coba lagi." : "Link ini tidak bisa diproses. Pastikan link publik dan platformnya didukung.",
      detail: String(a.error || "").slice(0, 200),
    });
  }

  const d = a.data, base = slug(d.title);
  const direct = (u, filename, inline) => seal({ url: u, filename, inline: !!inline, referer: new URL(u).hostname === new URL(DOWNN).hostname ? `${DOWNN}/` : "" }, 3600);
  const formats = d.formats.map((f, i) => ({
    id: String(f.index), label: `${KIND[f.kind]} (${f.ext.toUpperCase()})`, kind: f.kind, quality: f.quality, ext: f.ext, preview: false,
    t: direct(f.url, `hiyokaxd_${base}${f.quality ? "_" + slug(f.quality) : ""}${d.formats.length > 1 ? "_" + (i + 1) : ""}.${f.ext}`, false),
  }));
  res.status(200).json({
    status: "success", platform: d.platform || "Media", category: null, title: d.title, author: d.author, duration: d.duration,
    stats: null, thumbnail: d.thumbnail ? direct(d.thumbnail, "thumbnail", true) : null, formats, warning: null,
  });
}

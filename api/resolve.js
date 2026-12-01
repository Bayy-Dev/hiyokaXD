import { scrape } from "../lib/omdown.js";
import { seal } from "../lib/token.js";

// Pembatas sederhana per instance (best effort; tanpa penyimpanan bersama).
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}
const MESSAGES = {
  INVALID_URL: "Link tidak valid. Pastikan diawali https://",
  UNSUPPORTED_PLATFORM: "Link ini dari platform yang belum didukung.",
  RATE_LIMITED: "Server sumber sedang sibuk. Coba lagi beberapa saat lagi.",
  ACCESS_DENIED: "Sumber menolak permintaan. Coba lagi nanti.",
  CONTENT_UNAVAILABLE: "Konten ini privat atau sudah dihapus.",
  TIMEOUT: "Sumber terlalu lama merespons. Coba lagi.",
  ACTION_FAILED: "Server sumber gagal memproses link ini. Coba lagi sebentar lagi.",
  PLACEHOLDER_CONTENT: "Sumber mengembalikan data kosong untuk link ini. Coba lagi nanti.",
  INVALID_CONTENT: "Data dari sumber tidak valid untuk link ini. Coba lagi nanti.",
};

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });

  const input = req.method === "POST" ? req.body?.url : req.query?.url;
  const relay = process.env.OMDOWN_RELAY;
  if (relay) { // omdown menolak IP Vercel: proses dijalankan di VPS (lihat relay/README.md)
    try {
      const up = await fetch(`${relay.replace(/\/+$/, "")}/resolve?url=${encodeURIComponent(typeof input === "string" ? input : "")}`, {
        headers: { "x-relay-key": process.env.RELAY_KEY || "", "x-forwarded-for": ip }, signal: AbortSignal.timeout(55000) });
      const j = await up.json().catch(() => null);
      if (!j) return res.status(502).json({ status: "error", code: "RELAY_FAILED", message: "Server perantara tidak merespons dengan benar. Coba lagi.", detail: `relay HTTP ${up.status}` });
      return res.status(up.status).json(j);
    } catch (e) {
      return res.status(502).json({ status: "error", code: "RELAY_FAILED", message: "Server perantara tidak bisa dihubungi. Coba lagi.", detail: String(e?.message || e).slice(0, 200) });
    }
  }
  const r = await scrape(typeof input === "string" ? input : "");
  if (r.status === "error") {
    const bad = r.error.code === "INVALID_URL" || r.error.code === "UNSUPPORTED_PLATFORM";
    return res.status(bad ? 400 : 502).json({ status: "error", code: r.error.code, message: MESSAGES[r.error.code] || "Gagal memproses link. Coba lagi.", detail: String(r.error.message || "").slice(0, 300) });
  }

  const cookie = [...r.session.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const mk = (url, filename, inline) => (url ? seal({ url, cookie, filename, inline: !!inline, referer: r.download.referer }) : null);
  const formats = r.formats.filter((f) => !f.is_archive && f.download_url).slice(0, 40).map((f) => ({
    id: f.id, label: f.label, kind: f.kind, quality: f.quality, ext: f.ext, preview: f.is_preview, t: seal({ page: r.url, id: f.id, filename: (f.filename || "").replace(/^omdown\.site_/i, "hiyokaxd_") }, 3600),
  }));
  res.status(200).json({
    status: r.status, platform: r.platform_name, category: r.platform_category,
    title: r.content.title, author: r.author.name, duration: r.content.duration_label,
    stats: r.statistics.formatted, thumbnail: mk(r.thumbnail.url, "thumbnail", true), formats,
    warning: formats.length ? null : "Tidak ada format yang bisa diunduh dari link ini.",
  });
}

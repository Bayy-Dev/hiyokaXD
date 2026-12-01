import { seal } from "../lib/token.js";
import { analyze, cleanUrl, slug, BASE as SAVEUS } from "../lib/saveus.js";

// Pembatas sederhana per instance (best effort; tanpa penyimpanan bersama).
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}
const mb = (s) => (typeof s === "number" && isFinite(s) ? `${(s / 1048576).toFixed(1)} MB` : s ? String(s) : null);
const name = (f) => String(f.displayName || f.label || f.quality || "").trim();
const clock = (n) => { const s = Math.round(Number(n)); return isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : null; };

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });

  const input = req.method === "POST" ? req.body?.url : req.query?.url;
  const url = cleanUrl(typeof input === "string" ? input : "");
  if (!url) return res.status(400).json({ status: "error", code: "INVALID_URL", message: "Link tidak valid. Pastikan diawali https://" });

  const a = await analyze(url);
  if (!a.ok) {
    const timeout = a.error === "timeout";
    return res.status(502).json({
      status: "error", code: timeout ? "TIMEOUT" : "SOURCE_FAILED",
      message: timeout ? "Sumber terlalu lama merespons. Coba lagi." : "Link ini tidak bisa diproses. Pastikan link publik dan platformnya didukung.",
      detail: String(a.error || "").slice(0, 200),
    });
  }

  const m = a.media, base = slug(m.title);
  const common = { saveus: 1, url: m.url || url, videoId: m.videoId || null, _key: m._key || null };
  const build = (list, type, kind, prefix) => (Array.isArray(list) ? list : []).slice(0, 12).map((f, i) => ({
    id: `${type}-${f.formatId || i}`, label: `${prefix} ${name(f)}`.trim(), kind, quality: mb(f.size), ext: type === "audio" ? "mp3" : type === "video" ? "mp4" : null, preview: false,
    t: seal({ ...common, type, bitrate: f.bitrate || 192, ...(f.formatId ? { formatId: f.formatId } : {}), ...(f.quality ? { quality: f.quality } : {}),
      filename: `hiyokaxd_${base}_${slug(name(f))}` }, 3600),
  }));
  const formats = [
    ...build(m.videoFormats, "video", "video", "Video"),
    ...build(m.audioFormats, "audio", "audio", "Audio"),
    ...build(m.slideFormats, "slide", "slide", "Slide"),
  ];
  const au = m.author;
  const direct = (u) => seal({ url: u, filename: "thumbnail", inline: true, referer: /saveus\.biz\.id$/i.test(new URL(u).hostname) ? `${SAVEUS}/` : "" }, 3600);
  let thumb = null;
  try { thumb = typeof m.thumbnail === "string" && /^https:/i.test(m.thumbnail) ? direct(m.thumbnail) : null; } catch {}

  res.status(200).json({
    status: "success", platform: m.platform || "Media", category: null, title: m.title || null,
    author: au && typeof au === "object" ? (au.name || au.nickname || au.username || null) : (au ? String(au) : null),
    duration: m.durationFormatted || clock(m.duration), stats: null, thumbnail: thumb, formats,
    warning: formats.length ? null : "Tidak ada format yang bisa diunduh dari link ini.",
  });
}

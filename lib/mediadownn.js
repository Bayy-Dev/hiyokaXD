// Sumber unduhan: layanan publik mediadownn.vercel.app (GET /api/download?url=...).
// Bukan milik kita: kalau layanannya berubah/mati, downloader ikut terdampak.
const BASE = "https://mediadownn.vercel.app";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export function cleanUrl(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  const v = /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`;
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.toString() : null;
  } catch { return null; }
}

const abs = (u) => {
  if (typeof u !== "string" || !u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("//")) return `https:${u}`;
  return u.startsWith("/") ? `${BASE}${u}` : null;
};
const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "media";
const duration = (d) => {
  if (d == null || d === "") return null;
  if (typeof d === "number" && isFinite(d)) { const s = Math.round(d), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, "0")}`; }
  return String(d);
};

// Hasil: { ok:true, data } atau { ok:false, error }
export async function resolveDownn(url) {
  try {
    const r = await fetch(`${BASE}/api/download?url=${encodeURIComponent(url)}`, {
      headers: { "user-agent": UA, accept: "application/json", referer: `${BASE}/` },
      signal: AbortSignal.timeout(25000),
    });
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch {}
    if (!j) return { ok: false, error: `HTTP ${r.status}, respons bukan JSON` };
    if (!j.status || !j.result) return { ok: false, error: String(j.message || j.error || `HTTP ${r.status}`).slice(0, 160) };
    const res = j.result;
    const raw = (Array.isArray(res.formats) ? res.formats : []).filter((f) => f && abs(f.downloadUrl));
    if (!raw.length) return { ok: false, error: "tidak ada format" };
    const a = res.author;
    return { ok: true, data: {
      platform: res.platform ? String(res.platform) : null,
      title: res.title ? String(res.title) : null,
      author: a && typeof a === "object" ? (a.name || a.nickname || a.username || null) : (a ? String(a) : null),
      duration: duration(res.duration),
      thumbnail: abs(res.thumbnail),
      formats: raw.slice(0, 40).map((f, i) => {
        const kind = ["video", "audio", "image"].includes(f.type) ? f.type : "video";
        const ext = String(f.extension || "").replace(/^\./, "").toLowerCase() || (kind === "audio" ? "mp3" : kind === "image" ? "jpg" : "mp4");
        return { index: f.index ?? i, kind, ext, quality: f.quality ? String(f.quality) : null, url: abs(f.downloadUrl) };
      }),
    } };
  } catch (e) {
    return { ok: false, error: /timeout|abort/i.test(String(e?.message)) ? "timeout" : String(e?.message || e).slice(0, 160) };
  }
}

export { slug, BASE };

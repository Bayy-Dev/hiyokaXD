// Sumber unduhan: layanan publik saveus.biz.id (analisis -> job -> file).
// Bukan milik kita: kalau layanannya berubah/mati/membatasi akses, downloader ikut terdampak.
export const BASE = "https://www.saveus.biz.id";
export const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const HEAD = { "content-type": "application/json", "user-agent": UA, origin: BASE, referer: `${BASE}/`, accept: "application/json, text/plain, */*" };

export function cleanUrl(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  const v = /^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`;
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.toString() : null;
  } catch { return null; }
}

export const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "media";

async function post(path, body, ms) {
  const r = await fetch(BASE + path, { method: "POST", headers: HEAD, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  let j = null;
  try { j = await r.json(); } catch {}
  return { r, j };
}

// Hasil: { ok:true, media } atau { ok:false, error }
export async function analyze(url) {
  try {
    const { r, j } = await post("/api/analyze", { url }, 30000);
    if (!j) return { ok: false, error: `HTTP ${r.status}, respons bukan JSON` };
    if (!r.ok || !j.success || !j.data) return { ok: false, error: String(j.error || j.message || `HTTP ${r.status}`).slice(0, 160) };
    return { ok: true, media: j.data };
  } catch (e) {
    return { ok: false, error: /timeout|abort/i.test(String(e?.message)) ? "timeout" : String(e?.message || e).slice(0, 160) };
  }
}

// Mulai job di SaveUs lalu tunggu selesai lewat SSE. Mengembalikan jobId.
export async function runJob(params, ms = 50000) {
  const t0 = Date.now();
  const { r, j } = await post("/api/download/start", params, Math.min(20000, ms));
  if (!r.ok || !j?.success || !j.jobId) throw new Error(String(j?.error || j?.message || `start HTTP ${r.status}`).slice(0, 160));
  const jobId = j.jobId;
  const sse = await fetch(`${BASE}/api/download/progress/${encodeURIComponent(jobId)}`, {
    headers: { ...HEAD, accept: "text/event-stream" },
    signal: AbortSignal.timeout(Math.max(5000, ms - (Date.now() - t0))),
  });
  if (!sse.ok || !sse.body) throw new Error(`progress HTTP ${sse.status}`);
  const reader = sse.body.getReader(), dec = new TextDecoder();
  let buf = "", done = false;
  try {
    while (!done) {
      const { done: end, value } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        let p;
        try { p = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (p.type === "done") { done = true; break; }
        if (p.type === "error") throw new Error(String(p.message || "proses gagal di server sumber").slice(0, 160));
      }
    }
  } finally { reader.cancel().catch(() => {}); }
  return jobId; // kalau stream habis tanpa "done", file tetap dicoba diambil
}

export const fileUrl = (id) => `${BASE}/api/download/file/${encodeURIComponent(id)}`;

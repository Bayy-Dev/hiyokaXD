import { seal } from "../lib/token.js";

// Pembuat foto HD. Alurnya sama dengan command .hd di bot:
// 1) upload gambar ke host sementara (Termai)  2) minta api-faa /hdv4 memprosesnya  3) kembalikan hasilnya.
// Kunci Termai TIDAK ditulis di kode: isi lewat Environment Variable TERMAI_KEY di Vercel.

const UPLOAD = "https://c.termai.cc/api/upload";
const HD = "https://api-faa.my.id/faa/hdv4";
const MAX_BYTES = 4.3 * 1024 * 1024; // batas body function Vercel ±4,5 MB

// Pembatas sederhana per instance (best effort). Proses HD berat, jadi lebih ketat dari resolver.
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 4;
}

const MESSAGES = {
  RATE_LIMITED: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
  METHOD: "Kirim gambar dengan metode POST.",
  BAD_TYPE: "File harus berupa gambar JPG, PNG, atau WebP.",
  EMPTY: "Gambar tidak terbaca. Pilih gambar lain.",
  TOO_BIG: "Gambar terlalu besar. Pilih gambar yang lebih kecil.",
  NO_KEY: "Tool ini belum dikonfigurasi di server.",
  UPLOAD_FAIL: "Gagal mengirim gambar ke server pemroses. Coba lagi.",
  HD_FAIL: "Server HD gagal memproses gambar ini. Coba gambar lain atau ulangi nanti.",
  TIMEOUT: "Proses terlalu lama. Coba lagi dengan gambar yang lebih kecil.",
};
const fail = (res, status, code) => res.status(status).json({ status: "error", code, message: MESSAGES[code] });

// Cek tipe dari isi file (bukan dari header yang bisa dipalsukan).
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 12 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return { mime: "image/png", ext: "png" };
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body !== undefined && req.body !== null && typeof req.body !== "string") return null;
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BYTES + 1024) return null; parts.push(c); }
  return Buffer.concat(parts);
}

async function upload(buf, type, key) {
  const form = new FormData();
  form.append("file", new Blob([buf], { type: type.mime }), `image.${type.ext}`);
  const r = await fetch(`${UPLOAD}?key=${encodeURIComponent(key)}`, { method: "POST", body: form, headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.status || typeof j.path !== "string") throw Object.assign(new Error(`upload HTTP ${r.status}`), { code: "UPLOAD_FAIL" });
  return j.path;
}

// Host utama: Catbox (tanpa key). api-faa terbukti bisa baca link dari sini.
async function uploadCatbox(buf, type) {
  const form = new FormData();
  form.append("reqtype", "fileupload");
  form.append("fileToUpload", new Blob([buf], { type: type.mime }), `image.${type.ext}`);
  const r = await fetch("https://catbox.moe/user/api.php", { method: "POST", body: form, signal: AbortSignal.timeout(20000) });
  const t = (await r.text()).trim();
  if (!r.ok || !/^https:\/\/files\.catbox\.moe\/\S+$/i.test(t)) {
    console.error(`catbox gagal: HTTP ${r.status} body=${t.slice(0, 200)}`);
    throw Object.assign(new Error(`catbox HTTP ${r.status}`), { code: "UPLOAD_FAIL" });
  }
  return t;
}

// Cari URL hasil di berbagai kemungkinan bentuk respons.
function pickResult(j) {
  const c = [j?.result?.image_upscaled, j?.result?.url, j?.result?.image, j?.result?.result, j?.result, j?.image_upscaled, j?.url, j?.data?.url, j?.data?.image_upscaled, j?.data];
  return c.find((v) => typeof v === "string" && /^https?:\/\//i.test(v));
}

async function enhance(imageUrl) {
  let last;
  for (let i = 0; i < 2; i++) { // coba 2x, server HD kadang gagal sesekali
    try {
      const r = await fetch(`${HD}?image=${encodeURIComponent(imageUrl)}`, { signal: AbortSignal.timeout(i ? 20000 : 28000) });
      const txt = await r.text();
      let j = null; try { j = JSON.parse(txt); } catch {}
      const out = pickResult(j);
      if (r.ok && out) {
        const u = new URL(out);
        if (u.protocol !== "https:") throw Object.assign(new Error("hasil bukan https"), { code: "HD_FAIL" });
        return u.href;
      }
      console.error(`hdv4 percobaan ${i + 1}: HTTP ${r.status} body=${txt.slice(0, 300)}`);
      last = Object.assign(new Error(`hdv4 HTTP ${r.status}`), { code: "HD_FAIL" });
    } catch (e) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e;
      last = e;
    }
  }
  throw last;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return fail(res, 405, "METHOD");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return fail(res, 429, "RATE_LIMITED");

  const key = process.env.TERMAI_KEY;
  if (!key) { console.error("hd: TERMAI_KEY belum diisi"); return fail(res, 503, "NO_KEY"); }

  const buf = await readBody(req);
  if (!buf) return fail(res, 413, "TOO_BIG");
  if (!buf.length) return fail(res, 400, "EMPTY");
  if (buf.length > MAX_BYTES) return fail(res, 413, "TOO_BIG");
  const type = sniff(buf);
  if (!type) return fail(res, 415, "BAD_TYPE");

  try {
    const hosts = [() => uploadCatbox(buf, type), () => upload(buf, type, key)];
    let out, lastErr;
    for (const up of hosts) {
      try { out = await enhance(await up()); break; }
      catch (e) { lastErr = e; if (e?.name === "TimeoutError" || e?.name === "AbortError") throw e; }
    }
    if (!out) throw lastErr;
    const m = /\.(jpe?g|png|webp)(?:$|\?)/i.exec(new URL(out).pathname + "?");
    const name = `hiyokaxd_hd.${m ? m[1].toLowerCase().replace("jpeg", "jpg") : "jpg"}`;
    const tok = (inline) => seal({ url: out, cookie: "", filename: name, inline, referer: "" }, 1800);
    return res.status(200).json({
      status: "ok",
      view: `/api/dl?inline=1&t=${tok(true)}`,
      download: `/api/dl?t=${tok(false)}`,
      filename: name,
    });
  } catch (e) {
    console.error("hd gagal:", e?.code || "", e?.message || e);
    if (e?.name === "TimeoutError" || e?.name === "AbortError") return fail(res, 504, "TIMEOUT");
    const code = e?.code === "UPLOAD_FAIL" ? "UPLOAD_FAIL" : "HD_FAIL";
    return fail(res, 502, code);
  }
}

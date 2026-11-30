import axios from "axios";
import FormData from "form-data";
import { seal } from "../lib/token.js";

// Pembuat foto HD. Alurnya disamakan dengan command .remini/.hd di bot:
// 1) upload gambar ke host sementara (Termai, cadangan Catbox)  2) GET api-faa /hdv4?image=<url>  3) kembalikan hasilnya.
// Kunci Termai TIDAK ditulis di kode: isi lewat Environment Variable TERMAI_KEY di Vercel.

const TERMAI = "https://c.termai.cc/api/upload";
const CATBOX = "https://catbox.moe/user/api.php";
const HD = "https://api-faa.my.id/faa/hdv4";
const MAX_BYTES = 4.3 * 1024 * 1024; // batas body function Vercel ±4,5 MB
const BUDGET_MS = 57000; // maxDuration function = 60 detik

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
const fail = (res, status, code, trail) => res.status(status).json({ status: "error", code, message: MESSAGES[code] + (trail ? ` [debug: ${trail}]` : "") });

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

const snip = (d) => (typeof d === "string" ? d : JSON.stringify(d) || "").slice(0, 300);
const isTimeout = (e) => e?.code === "TIMEOUT" || e?.code === "ECONNABORTED" || e?.code === "ETIMEDOUT" || e?.name === "TimeoutError";
const bad = (code, msg) => Object.assign(new Error(msg), { code });

// Upload ke Termai: sama seperti uploadTo0x0 di bot.
async function uploadTermai(buf, type, key, ms) {
  const form = new FormData();
  form.append("file", buf, { filename: `image.${type.ext}`, contentType: type.mime });
  const r = await axios.post(`${TERMAI}?key=${encodeURIComponent(key)}`, form, {
    headers: { ...form.getHeaders(), Accept: "application/json" },
    timeout: ms, maxBodyLength: Infinity, maxContentLength: Infinity, validateStatus: () => true,
  });
  if (r.status >= 200 && r.status < 300 && r.data?.status && typeof r.data.path === "string") return r.data.path;
  console.error(`termai gagal: HTTP ${r.status} body=${snip(r.data)}`);
  throw bad("UPLOAD_FAIL", `termai HTTP ${r.status}`);
}

// Cadangan: Catbox (tanpa key).
async function uploadCatbox(buf, type, ms) {
  const form = new FormData();
  form.append("reqtype", "fileupload");
  form.append("fileToUpload", buf, { filename: `image.${type.ext}`, contentType: type.mime });
  const r = await axios.post(CATBOX, form, { headers: form.getHeaders(), timeout: ms, maxBodyLength: Infinity, validateStatus: () => true });
  const t = typeof r.data === "string" ? r.data.trim() : "";
  if (r.status >= 200 && r.status < 300 && /^https:\/\/files\.catbox\.moe\/\S+$/i.test(t)) return t;
  console.error(`catbox gagal: HTTP ${r.status} body=${snip(r.data)}`);
  throw bad("UPLOAD_FAIL", `catbox HTTP ${r.status}`);
}

// Cari URL hasil; bentuk utamanya result.image_upscaled (sama seperti bot).
function pickResult(j) {
  const c = [j?.result?.image_upscaled, j?.result?.url, j?.result?.image, j?.result, j?.image_upscaled, j?.url, j?.data?.url, j?.data?.image_upscaled, j?.data];
  return c.find((v) => typeof v === "string" && /^https?:\/\//i.test(v));
}

// GET /faa/hdv4?image=<url> — sama seperti hdv4() di bot.
async function enhance(imageUrl, ms) {
  const r = await axios.get(HD, {
    params: { image: imageUrl }, timeout: ms, validateStatus: () => true,
    headers: {
      "User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
    },
  });
  const out = pickResult(r.data);
  if (r.status >= 200 && r.status < 300 && out) {
    const u = new URL(out);
    if (u.protocol !== "https:") throw bad("HD_FAIL", "hasil bukan https");
    return u.href;
  }
  console.error(`hdv4 gagal: HTTP ${r.status} body=${snip(r.data)}`);
  throw bad("HD_FAIL", `hdv4 HTTP ${r.status} ${snip(r.data).replace(/\s+/g, " ").slice(0, 50)}`);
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

  const t0 = Date.now();
  const left = () => BUDGET_MS - (Date.now() - t0);
  const trail = []; // jejak langkah (tanpa key/URL) buat debug sementara
  const note = (x) => trail.push(String(x).replace(/https?:\/\/\S+/g, "[url]").replace(/[<>]/g, "").slice(0, 120));
  try {
    const hosts = [["termai", (ms) => uploadTermai(buf, type, key, ms)], ["catbox", (ms) => uploadCatbox(buf, type, ms)]];
    let out, lastErr;
    for (const [name, up] of hosts) {
      if (left() < 20000) break; // sisa waktu tidak cukup untuk percobaan lain
      try {
        const hosted = await up(Math.min(15000, left() - 5000));
        note(`${name} upload ok`);
        out = await enhance(hosted, Math.min(45000, left() - 1000));
        break;
      } catch (e) { lastErr = e; note(`${name}: ${e?.message || e?.code || "error"}`); console.error("hd percobaan gagal:", e?.code || "", e?.message || e); }
    }
    if (!out) throw lastErr || bad("TIMEOUT", "waktu habis");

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
    if (isTimeout(e)) return fail(res, 504, "TIMEOUT", trail.join(" > "));
    return fail(res, 502, e?.code === "UPLOAD_FAIL" ? "UPLOAD_FAIL" : "HD_FAIL", trail.join(" > "));
  }
}

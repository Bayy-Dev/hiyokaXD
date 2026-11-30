// Hapus background foto. Alurnya disamakan dengan command .removebg di bot:
// kirim gambar ke api2.pixelcut.app/image/matte/v1 (format png, model v1), hasilnya PNG transparan.
// Tidak butuh API key. Hasil dikembalikan langsung sebagai biner PNG.

// Wajib: PNG hasil bisa lebih dari 4,5 MB, dan tanpa streaming Vercel membatasi body respons function.
import { bump } from "../lib/stats.js";
export const config = { supportsResponseStreaming: true };

const PIXELCUT = "https://api2.pixelcut.app/image/matte/v1";
const MAX_BYTES = 4.3 * 1024 * 1024; // batas body request Vercel ±4,5 MB
const TIMEOUT_MS = 55000; // maxDuration function = 60 detik

// Pembatas sederhana per instance (best effort).
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 6;
}

const MESSAGES = {
  RATE_LIMITED: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
  METHOD: "Kirim gambar dengan metode POST.",
  BAD_TYPE: "File harus berupa gambar JPG, PNG, atau WebP.",
  EMPTY: "Gambar tidak terbaca. Pilih gambar lain.",
  TOO_BIG: "Gambar terlalu besar. Pilih gambar yang lebih kecil.",
  RB_FAIL: "Server pemroses gagal menghapus background gambar ini. Coba gambar lain atau ulangi nanti.",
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

const isPng = (b) => b.length > 8 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG";
const isTimeout = (e) => e?.name === "TimeoutError" || e?.name === "AbortError" || e?.code === "ETIMEDOUT";

// Sama seperti pixa() di bot: multipart image + format=png + model=v1.
async function matte(buf, type) {
  const form = new FormData();
  form.append("image", new Blob([buf], { type: type.mime }), `image.${type.ext}`);
  form.append("format", "png");
  form.append("model", "v1");
  const r = await fetch(PIXELCUT, {
    method: "POST",
    headers: {
      "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36",
      Accept: "application/json, text/plain, */*",
      "sec-ch-ua": '"Chromium";v="139", "Not;A=Brand";v="99"',
      "x-locale": "en",
      "x-client-version": "web:pixa.com:4a5b0af2",
      "sec-ch-ua-mobile": "?1",
      "sec-ch-ua-platform": '"Android"',
      origin: "https://www.pixa.com",
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "cors",
      "sec-fetch-dest": "empty",
      referer: "https://www.pixa.com/",
      "accept-language": "id-ID,id;q=0.9,en-AU;q=0.8,en;q=0.7,en-US;q=0.6",
    },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const out = Buffer.from(await r.arrayBuffer());
  if (!r.ok || !isPng(out)) {
    console.error(`removebg gagal: HTTP ${r.status} tipe=${r.headers.get("content-type")} body=${out.toString("utf8", 0, 200).replace(/\s+/g, " ")}`);
    throw Object.assign(new Error(`pixelcut HTTP ${r.status}`), { code: "RB_FAIL" });
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return fail(res, 405, "METHOD");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return fail(res, 429, "RATE_LIMITED");
  await bump("requests");

  const buf = await readBody(req);
  if (!buf) return fail(res, 413, "TOO_BIG");
  if (!buf.length) return fail(res, 400, "EMPTY");
  if (buf.length > MAX_BYTES) return fail(res, 413, "TOO_BIG");
  const type = sniff(buf);
  if (!type) return fail(res, 415, "BAD_TYPE");

  try {
    const png = await matte(buf, type);
    res.status(200);
    res.setHeader("content-type", "image/png");
    res.setHeader("content-length", String(png.length));
    res.setHeader("content-disposition", "inline; filename=\"hiyokaxd_removebg.png\"");
    res.setHeader("x-content-type-options", "nosniff");
    return res.end(png);
  } catch (e) {
    console.error("removebg gagal:", e?.code || "", e?.message || e);
    if (isTimeout(e)) return fail(res, 504, "TIMEOUT");
    return fail(res, 502, "RB_FAIL");
  }
}

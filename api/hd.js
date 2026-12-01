import { put, del } from "@vercel/blob";
import { seal, open } from "../lib/token.js";
import { blobToken, blobReady } from "../lib/blobtoken.js";
import { ready, submitPhoto, queryPhoto, submitVideo, queryVideo, findKey, pickResult } from "../lib/beautyplus.js";

// HD foto (HD / HD Plus) dan HD video lewat BeautyPlus. Semuanya async supaya tidak mentok batas 60 detik Vercel:
//   POST /api/hd?mode=hd|plus   body = bytes gambar            -> { status:"queued", id }
//   POST /api/hd?mode=video     body = JSON {"blob": "<url>"}  -> { status:"queued", id }
//   GET  /api/hd?id=..&kind=photo|video&mode=..                -> { status:"processing" } atau { status:"ok", view, download, filename }
// BeautyPlus menolak gambar base64 untuk request async, jadi foto diunggah dulu ke Vercel Blob (dipakai sementara, dihapus setelah selesai).
// Env wajib di Vercel: BP_KEY dan BP_SECRET (plus Vercel Blob yang sudah aktif, sama seperti fitur upload video).

const MAX_BYTES = 4.3 * 1024 * 1024; // batas body function Vercel ±4,5 MB
const BLOB_HOST = ".public.blob.vercel-storage.com";

const buckets = new Map();
function limited(name, ip, max) {
  const k = `${name}:${ip}`, now = Date.now(), list = (buckets.get(k) || []).filter((t) => now - t < 60000);
  list.push(now); buckets.set(k, list);
  if (buckets.size > 2000) for (const [key, v] of buckets) if (!v.some((t) => now - t < 60000)) buckets.delete(key);
  return list.length > max;
}

const MESSAGES = {
  RATE_LIMITED: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
  METHOD: "Metode tidak didukung.",
  BAD_TYPE: "File harus berupa gambar JPG, PNG, atau WebP.",
  EMPTY: "Gambar tidak terbaca. Pilih gambar lain.",
  TOO_BIG: "Gambar terlalu besar. Pilih gambar yang lebih kecil.",
  NO_KEY: "Tool ini belum dikonfigurasi di server.",
  NO_BLOB: "Penyimpanan sementara belum aktif di server.",
  BLOB_FAIL: "Gagal menyiapkan gambar di server. Coba lagi.",
  BAD_BLOB: "Video tidak bisa diambil. Unggah ulang videonya.",
  BAD_ID: "ID proses tidak valid.",
  SUBMIT_FAIL: "Server HD menolak permintaan ini. Coba lagi nanti.",
  NO_ID: "Server HD tidak memberi nomor proses. Coba lagi nanti.",
  UNREACHABLE: "Server HD tidak bisa dihubungi. Coba lagi nanti.",
};
const fail = (res, status, code) => res.status(status).json({ status: "error", code, message: MESSAGES[code] });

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

const snip = (r) => (r?.text || "").replace(/\s+/g, " ").slice(0, 200);
const isBlobUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith(BLOB_HOST); } catch { return false; } };
const dropBlob = (u) => { if (isBlobUrl(u)) del(u, { ...(blobToken() ? { token: blobToken() } : {}) }).catch(() => {}); };

// id yang dikirim ke browser = <nomor proses>~<token berisi URL blob>, supaya blob bisa dihapus saat hasil sudah jadi.
const packId = (id, blobUrl) => `${id}~${seal({ u: blobUrl }, 3600)}`;

async function sendPhoto(req, res, ip, plus) {
  if (limited("photo", ip, 4)) return fail(res, 429, "RATE_LIMITED");
  if (!blobReady()) return fail(res, 503, "NO_BLOB");
  const buf = await readBody(req);
  if (!buf) return fail(res, 413, "TOO_BIG");
  if (!buf.length) return fail(res, 400, "EMPTY");
  if (buf.length > MAX_BYTES) return fail(res, 413, "TOO_BIG");
  const type = sniff(buf);
  if (!type) return fail(res, 415, "BAD_TYPE");

  let blob;
  try {
    const name = `hd/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${type.ext}`;
    blob = await put(name, buf, { access: "public", contentType: type.mime, addRandomSuffix: true, ...(blobToken() ? { token: blobToken() } : {}) });
  } catch (e) {
    console.error("hd blob gagal:", e?.message || e);
    return fail(res, 502, "BLOB_FAIL");
  }

  let r;
  try { r = await submitPhoto(blob.url, plus); }
  catch (e) { console.error("hd kirim gagal:", e?.message || e); dropBlob(blob.url); return fail(res, 502, "UNREACHABLE"); }
  const id = findKey(r.json, "msg_id");
  if (!r.ok || !id) {
    console.error(`hd kirim: HTTP ${r.status} body=${snip(r)}`);
    dropBlob(blob.url);
    return fail(res, 502, r.ok ? "NO_ID" : "SUBMIT_FAIL");
  }
  console.log(`hd kirim ok: mode=${plus ? "plus" : "hd"} id=${id} body=${snip(r)}`);
  return res.status(200).json({ status: "queued", id: packId(id, blob.url) });
}

async function sendVideo(req, res, ip) {
  if (limited("video", ip, 3)) return fail(res, 429, "RATE_LIMITED");
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  let u;
  try { u = new URL(String(b?.blob || "")); } catch { return fail(res, 400, "BAD_BLOB"); }
  if (u.protocol !== "https:" || !u.hostname.endsWith(BLOB_HOST) || !u.pathname.startsWith("/tourl/")) return fail(res, 400, "BAD_BLOB");

  let r;
  try { r = await submitVideo(u.href); }
  catch (e) { console.error("hd video kirim gagal:", e?.message || e); return fail(res, 502, "UNREACHABLE"); }
  if (!r.ok) {
    console.error(`hd video kirim: HTTP ${r.status} body=${snip(r)}`);
    dropBlob(u.href);
    return fail(res, 502, "SUBMIT_FAIL");
  }
  console.log(`hd video kirim ok: id=${r.id} body=${snip(r)}`);
  return res.status(200).json({ status: "queued", id: packId(r.id, u.href) });
}

async function poll(req, res, ip) {
  if (limited("poll", ip, 120)) return fail(res, 429, "RATE_LIMITED");
  const full = String(req.query?.id || "");
  if (!/^[\w-]{8,80}(~[\w-]{20,900})?$/.test(full)) return fail(res, 400, "BAD_ID");
  const [id, tk] = full.split("~");
  const blobUrl = tk ? open(tk)?.u : null;
  const kind = req.query?.kind === "video" ? "video" : "photo";
  const mode = req.query?.mode === "plus" ? "plus" : "hd";

  let r;
  try { r = await (kind === "video" ? queryVideo(id) : queryPhoto(id)); }
  catch (e) { console.error("hd cek gagal:", e?.message || e); return res.status(200).json({ status: "processing" }); }

  const out = r.json ? pickResult(r.json, kind, ["vercel-storage.com"]) : null;
  if (!out) {
    const extra = req.query?.debug === "1" ? { debug: snip(r), http: r.status } : {};
    return res.status(200).json({ status: "processing", ...extra });
  }
  console.log(`hd selesai: kind=${kind} id=${id}`);
  if (blobUrl) dropBlob(blobUrl);

  const m = /\.(jpe?g|png|webp|mp4|mov|webm|m4v)(?:$|[?#])/i.exec(new URL(out).pathname + "?");
  const ext = m ? m[1].toLowerCase().replace("jpeg", "jpg") : (kind === "video" ? "mp4" : "jpg");
  const label = kind === "video" ? "video_hd" : mode === "plus" ? "hdplus" : "hd";
  const name = `hiyokaxd_${label}.${ext}`;
  const tok = (inline) => seal({ url: out, cookie: "", filename: name, inline, referer: "" }, 1800);
  return res.status(200).json({
    status: "ok",
    view: `/api/dl?inline=1&t=${tok(true)}`,
    download: `/api/dl?t=${tok(false)}`,
    filename: name,
  });
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (!ready()) { console.error("hd: BP_KEY / BP_SECRET belum diisi"); return fail(res, 503, "NO_KEY"); }
  try {
    if (req.method === "GET") return await poll(req, res, ip);
    if (req.method !== "POST") return fail(res, 405, "METHOD");
    const mode = String(req.query?.mode || "hd");
    if (mode === "video") return await sendVideo(req, res, ip);
    return await sendPhoto(req, res, ip, mode === "plus");
  } catch (e) {
    console.error("hd gagal:", e?.message || e);
    return fail(res, 502, "SUBMIT_FAIL");
  }
}

// Media To Url (foto dan video pendek). Disamakan dengan command .tourl di bot, tapi hanya 5 host PERMANEN yang jalan di bot:
// Pone, Qu.ax, Nekohime, Upload.ee, Top4top. Semuanya diunggah paralel, lalu semua link yang berhasil dikembalikan.
// Tidak butuh API key. Hanya menerima gambar dan video pendek (cek dari isi file) supaya tidak jadi proxy hosting file sembarang.
// Video: maks 50 MB dan 30 detik. Video >4 MB masuk lewat Vercel Blob (lihat api/tourlvid.js): body berisi JSON {"blob":"<url>"}.
import { del } from "@vercel/blob";
import { blobToken } from "../lib/blobtoken.js";
import { bump } from "../lib/stats.js";

const UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36";
const MAX_BYTES = 4.3 * 1024 * 1024; // batas body Vercel ±4,5 MB
const MAX_VIDEO = 50 * 1024 * 1024;
const MAX_SECONDS = 30;
const BUDGET_MS = 55000; // maxDuration function = 60 detik

// Pembatas sederhana per instance (best effort).
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 5;
}

const MESSAGES = {
  RATE_LIMITED: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
  METHOD: "Kirim file dengan metode POST.",
  BAD_TYPE: "File harus berupa gambar (JPG, PNG, WebP, GIF) atau video (MP4, WebM, MOV).",
  TOO_LONG: "Video terlalu panjang. Maksimal 30 detik.",
  BAD_BLOB: "Video tidak bisa diambil. Unggah ulang videonya.",
  EMPTY: "File tidak terbaca. Pilih file lain.",
  TOO_BIG: "File terlalu besar. Gambar maksimal 40 MB, video maksimal 50 MB.",
  ALL_FAIL: "Semua server upload sedang gagal. Coba lagi beberapa saat lagi.",
};
const fail = (res, status, code) => res.status(status).json({ status: "error", code, message: MESSAGES[code] });

// Cek tipe dari isi file (bukan dari header yang bisa dipalsukan).
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 12 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") return { mime: "image/png", ext: "png" };
  if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (b.length > 12 && /^GIF8[79]a$/.test(b.toString("latin1", 0, 6))) return { mime: "image/gif", ext: "gif" };
  if (b.length > 16 && b.toString("latin1", 4, 8) === "ftyp") {
    return b.toString("latin1", 8, 12) === "qt  " ? { mime: "video/quicktime", ext: "mov", video: true } : { mime: "video/mp4", ext: "mp4", video: true };
  }
  if (b.length > 16 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "video/webm", ext: "webm", video: true };
  return null;
}

// Durasi MP4/MOV dari atom mvhd (detik). null kalau tidak terbaca (WebM tidak dicek di server, dicek di browser).
function seconds(b) {
  const i = b.indexOf("mvhd");
  if (i < 4 || i + 32 > b.length) return null;
  try {
    const ts = b[i + 4] === 1 ? b.readUInt32BE(i + 24) : b.readUInt32BE(i + 16);
    const dur = b[i + 4] === 1 ? Number(b.readBigUInt64BE(i + 28)) : b.readUInt32BE(i + 20);
    return ts > 0 ? dur / ts : null;
  } catch { return null; }
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body !== undefined && req.body !== null && typeof req.body !== "string") return null;
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BYTES + 1024) return null; parts.push(c); }
  return Buffer.concat(parts);
}

const bad = (msg) => new Error(msg);
const blob = (buf, type) => new Blob([buf], { type: type.mime });
const fname = (type) => `${type.video ? "video" : "image"}.${type.ext}`;

// ---------- Provider (diporting dari plugin tourl di bot) ----------

async function pone(buf, type, signal) {
  const f = new FormData();
  f.append("files[]", blob(buf, type), fname(type));
  const r = await fetch("https://pone.rs/upload.php", {
    method: "POST", body: f, signal,
    headers: { "user-agent": UA, accept: "*/*", origin: "https://pone.rs", referer: "https://pone.rs/" },
  });
  if (!r.ok) throw bad(`pone HTTP ${r.status}`);
  const j = await r.json();
  const u = j?.files?.[0]?.url;
  if (!j?.success || typeof u !== "string") throw bad("pone respons tidak valid");
  return u.replaceAll("\\/", "/");
}

async function quax(buf, type, signal) {
  const f = new FormData();
  f.append("file", blob(buf, type), fname(type));
  const r = await fetch("https://qu.ax/upload.php", { method: "POST", body: f, signal, headers: { "user-agent": UA } });
  if (!r.ok) throw bad(`quax HTTP ${r.status}`);
  const j = await r.json();
  const u = j?.files?.[0]?.url;
  if (!j?.success || typeof u !== "string") throw bad("quax respons tidak valid");
  return u;
}

async function nekohime(buf, type, signal) {
  const f = new FormData();
  f.append("file", blob(buf, type), fname(type));
  const r = await fetch("https://cdn.nekohime.site/upload", { method: "POST", body: f, signal, headers: { "user-agent": UA } });
  if (!r.ok) throw bad(`nekohime HTTP ${r.status}`);
  const j = await r.json();
  const u = j?.files?.[0]?.url || j?.files?.url || (Array.isArray(j?.files) ? j.files[0] : j?.files);
  if (typeof u !== "string") throw bad("nekohime respons tidak valid");
  return u;
}

async function uploadee(buf, type, signal) {
  const h = { "user-agent": UA };
  await fetch("https://www.upload.ee/?", { headers: h, signal });
  const idRes = await fetch(`https://www.upload.ee/ubr_link_upload.php?rnd_id=${Date.now()}`, { headers: { ...h, referer: "https://www.upload.ee/?" }, signal });
  const m = (await idRes.text()).match(/startUpload\("([^"]+)"/);
  if (!m) throw bad("upload.ee: ID upload tidak ditemukan");
  const id = m[1];
  const f = new FormData();
  f.append("upfile_0", blob(buf, type), fname(type));
  f.append("link", ""); f.append("email", "");
  f.append("category", type.video ? "cat_file" : "cat_picture"); f.append("big_resize", "none"); f.append("small_resize", "120x90");
  const upUrl = `https://www.upload.ee/cgi-bin/ubr_upload.pl?X-Progress-ID=${id}&upload_id=${id}`;
  await fetch(upUrl, { method: "POST", body: f, signal, headers: { ...h, origin: "https://www.upload.ee", referer: "https://www.upload.ee/?" } });
  const fin = await fetch(`https://www.upload.ee/?page=finished&upload_id=${id}`, { headers: { ...h, referer: upUrl }, signal });
  const html = await fin.text();
  const src = html.match(/id=["']file_src["'][^>]*value=["']([^"']+)["']/i);
  const view = html.match(/View file:\s*<br\s*\/?>\s*<a href=["']?([^"'>\s]+)["']?/i);
  const raw = src?.[1] || view?.[1];
  if (!raw) throw bad("upload.ee: link hasil tidak ditemukan");
  return raw.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replace(type.video ? "" : "/files/", type.video ? "" : "/image/").replace(/\.html$/, "");
}

async function top4top(buf, type, signal) {
  const h = { "user-agent": UA };
  const init = await fetch("https://top4top.io/", { headers: h, signal });
  const sid = (await init.text()).match(/name=["']sid["'][^>]*value=["']([^"']+)["']/i)?.[1] || "";
  const f = new FormData();
  if (sid) f.append("sid", sid);
  f.append("file_0_", blob(buf, type), fname(type));
  for (let i = 1; i <= 9; i++) f.append(`file_${i}_`, "");
  f.append("submitr", "[ رفع الملفات ]");
  for (let i = 0; i <= 9; i++) f.append(`file_${i}_`, "");
  const r = await fetch("https://top4top.io/index.php", {
    method: "POST", body: f, signal,
    headers: { ...h, accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", origin: "https://top4top.io", referer: "https://top4top.io/" },
  });
  const html = await r.text();
  const u = html.match(/value=["'](https:\/\/[^'"]*\/[pmfs]_[^'"]*)['"]/i)?.[1] || html.match(/https:\/\/[^'"<>\s]*\/[pmfs]_[^'"<>\s]*/)?.[0];
  if (!u) throw bad("top4top: link hasil tidak ditemukan");
  return u;
}

// Urutan tampil di hasil. Semua host di sini permanen.
const PROVIDERS = [
  { host: "Pone", run: pone },
  { host: "Qu.ax", run: quax },
  { host: "Nekohime", run: nekohime },
  { host: "Upload.ee", run: uploadee },
  { host: "Top4top", run: top4top },
];

// Hanya link https yang diterima (hasil ditampilkan sebagai tautan di browser).
function cleanUrl(u) {
  try { const x = new URL(String(u).trim()); return x.protocol === "https:" ? x.href : null; } catch { return null; }
}

// Ambil video yang tadi diunggah browser ke Vercel Blob. Hanya host Blob dan folder tourl/ yang diterima.
async function fromBlob(url, deadline) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (u.protocol !== "https:" || !u.hostname.endsWith(".public.blob.vercel-storage.com") || !u.pathname.startsWith("/tourl/")) return null;
  const r = await fetch(u.href, { signal: AbortSignal.timeout(Math.max(5000, deadline - Date.now() - 20000)) });
  if (!r.ok) return null;
  const len = Number(r.headers.get("content-length") || 0);
  if (len > MAX_VIDEO) return "big";
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length > MAX_VIDEO ? "big" : buf;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return fail(res, 405, "METHOD");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return fail(res, 429, "RATE_LIMITED");
  await bump("requests");

  const t0 = Date.now(), deadline = t0 + BUDGET_MS;
  let buf, blobUrl = null;
  if (String(req.headers["content-type"] || "").includes("application/json")) {
    blobUrl = req.body && typeof req.body === "object" ? req.body.blob : null;
    const got = await fromBlob(blobUrl, deadline).catch(() => null);
    if (got === "big") { del(blobUrl, { token: blobToken() }).catch(() => {}); return fail(res, 413, "TOO_BIG"); }
    if (!got) return fail(res, 400, "BAD_BLOB");
    buf = got;
  } else {
    buf = await readBody(req);
    if (!buf) return fail(res, 413, "TOO_BIG");
    if (buf.length > MAX_BYTES) return fail(res, 413, "TOO_BIG");
  }

  try {
    if (!buf.length) return fail(res, 400, "EMPTY");
    const type = sniff(buf);
    if (!type) return fail(res, 415, "BAD_TYPE");
    if (blobUrl && !type.video) return fail(res, 415, "BAD_TYPE");
    if (type.video) {
      const sec = seconds(buf);
      if (sec !== null && sec > MAX_SECONDS + 1) return fail(res, 413, "TOO_LONG");
    }

    const left = Math.max(10000, deadline - Date.now());
    const settled = await Promise.allSettled(
      PROVIDERS.map((p) => p.run(buf, type, AbortSignal.timeout(left))),
    );

    const results = [], failed = [];
    settled.forEach((s, i) => {
      const { host } = PROVIDERS[i];
      const url = s.status === "fulfilled" ? cleanUrl(s.value) : null;
      if (url) results.push({ host, url, expires: "Permanen" });
      else {
        failed.push(host);
        console.error(`tourl ${host} gagal:`, s.status === "rejected" ? (s.reason?.message || s.reason?.name || s.reason) : "link tidak valid");
      }
    });

    if (!results.length) return fail(res, 502, "ALL_FAIL");
    return res.status(200).json({ status: "ok", results, failed });
  } finally {
    if (blobUrl) del(blobUrl, { token: blobToken() }).catch(() => {});
  }
}

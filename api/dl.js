import net from "node:net";
import { Readable } from "node:stream";
import { open } from "../lib/token.js";
import { runJob, fileUrl, BASE as SAVEUS } from "../lib/saveus.js";

// Wajib untuk file > 4,5 MB: tanpa streaming, Vercel membatasi body respons function.
export const config = { supportsResponseStreaming: true };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const LANG = "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7";

// Token berisi URL langsung dari sumber (mediadownn); tinggal diteruskan lewat server kita.
async function source(t) {
  return { url: t.url, cookie: t.cookie, referer: t.referer };
}

// SaveUs memproses file di servernya (job). Satu job dipakai bersama oleh pratinjau + unduhan + request Range
// untuk token yang sama (cache singkat per instance), supaya tidak membuat job berulang.
const jobs = new Map();
async function saveusSource(t, key, fresh) {
  let hit = jobs.get(key);
  if (fresh || !hit || Date.now() - hit.at > 240000) {
    const p = runJob({ url: t.url, type: t.type, videoId: t.videoId, _key: t._key, bitrate: t.bitrate || 192,
      ...(t.formatId ? { formatId: t.formatId } : {}), ...(t.quality ? { quality: t.quality } : {}) }, 50000);
    hit = { at: Date.now(), p };
    jobs.set(key, hit);
    p.catch(() => jobs.delete(key));
    for (const [k, v] of jobs) if (Date.now() - v.at > 240000) jobs.delete(k);
  }
  return { url: fileUrl(await hit.p), referer: `${SAVEUS}/` };
}
const EXT = { "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/webm": "webm", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/zip": "zip" };

const get = (u, base, extra) => fetch(u, { headers: { ...base, ...extra }, signal: AbortSignal.timeout(58000) }).catch(() => null);

export default async function handler(req, res) {
  const t = open(req.query?.t);
  if (!t) return res.status(410).send("Link unduhan sudah kedaluwarsa. Cek ulang linknya di hiyoka.");
  const range = req.headers.range;
  let up = null, why = "";

  for (let attempt = 0; attempt < 2 && !(up && up.ok); attempt++) {
    const src = t.saveus
      ? await saveusSource(t, String(req.query?.t), attempt > 0).catch((e) => ({ fail: `SaveUs gagal: ${e?.message || e}` }))
      : await source(t);
    if (src.fail) { why = src.fail; continue; }
    let u;
    try { u = new URL(src.url); } catch { why = "URL sumber tidak valid"; break; }
    if (u.protocol !== "https:" || net.isIP(u.hostname) || u.hostname === "localhost") { why = "URL sumber ditolak"; break; }
    const base = { "user-agent": UA, "accept-language": LANG, accept: "*/*", referer: src.referer || "" };
    if (src.cookie) base.cookie = src.cookie;
    up = await get(u, base, range ? { range } : {});
    if (range && (!up || !up.ok)) up = await get(u, base, {}); // sumber menolak Range: ulangi tanpa Range
  }

  if (!up || !up.ok || !up.body) {
    const snip = up ? (await up.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160) : "";
    const msg = `Sumber tidak mengirim file. ${why || `HTTP ${up ? up.status : "tanpa respons"}, ${up?.headers.get("content-type") || "tanpa tipe"}`} ${snip}`.trim();
    console.error("dl gagal:", msg);
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.setHeader("x-content-type-options", "nosniff");
    return res.status(502).send(msg);
  }

  res.status(up.status); // 200 atau 206
  res.setHeader("content-type", up.headers.get("content-type") || "application/octet-stream");
  if (up.status === 206) {
    res.setHeader("content-range", up.headers.get("content-range") || "");
    res.setHeader("accept-ranges", "bytes");
  }
  const inline = t.inline || req.query?.inline === "1";
  let fname = t.filename || "hiyoka";
  if (t.saveus && !/\.[a-z0-9]{2,4}$/i.test(fname)) {
    const ct = (up.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    fname += "." + (EXT[ct] || (t.type === "audio" ? "mp3" : t.type === "slide" ? "zip" : "mp4"));
  }
  res.setHeader("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(fname)}`);
  res.setHeader("cache-control", "private, no-store");

  const stream = Readable.fromWeb(up.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.end());
  stream.pipe(res);
}

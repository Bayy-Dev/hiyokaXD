import net from "node:net";
import { Readable } from "node:stream";
import { open } from "../lib/token.js";

// Wajib untuk file > 4,5 MB: tanpa streaming, Vercel membatasi body respons function.
export const config = { supportsResponseStreaming: true };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const LANG = "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7";

// Token berisi URL langsung dari sumber (mediadownn); tinggal diteruskan lewat server kita.
async function source(t) {
  return { url: t.url, cookie: t.cookie, referer: t.referer };
}

const get = (u, base, extra) => fetch(u, { headers: { ...base, ...extra }, signal: AbortSignal.timeout(58000) }).catch(() => null);

export default async function handler(req, res) {
  const t = open(req.query?.t);
  if (!t) return res.status(410).send("Link unduhan sudah kedaluwarsa. Cek ulang linknya di hiyoka.");
  const range = req.headers.range;
  let up = null, why = "";

  for (let attempt = 0; attempt < 2 && !(up && up.ok); attempt++) {
    const src = await source(t);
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
  res.setHeader("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(t.filename || "hiyoka")}`);
  res.setHeader("cache-control", "private, no-store");

  const stream = Readable.fromWeb(up.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.end());
  stream.pipe(res);
}

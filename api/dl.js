import net from "node:net";
import { Readable } from "node:stream";
import { open } from "../lib/token.js";

// Wajib untuk file > 4,5 MB: tanpa streaming, Vercel membatasi body respons function.
export const config = { supportsResponseStreaming: true };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export default async function handler(req, res) {
  const t = open(req.query?.t);
  if (!t) return res.status(410).send("Link unduhan sudah kedaluwarsa. Cek ulang linknya di hiyoka.");
  let u;
  try { u = new URL(t.url); } catch { return res.status(400).end(); }
  if (u.protocol !== "https:" || net.isIP(u.hostname) || u.hostname === "localhost") return res.status(400).end();

  const base = { "user-agent": UA, accept: "*/*", referer: t.referer || "" };
  if (t.cookie) base.cookie = t.cookie;
  const get = (extra) => fetch(u, { headers: { ...base, ...extra }, signal: AbortSignal.timeout(58000) }).catch(() => null);

  const range = req.headers.range;
  let up = await get(range ? { range } : {});
  if (range && (!up || !up.ok)) up = await get({}); // sumber menolak Range: ulangi tanpa Range
  if (!up || !up.ok || !up.body) {
    console.error("dl upstream gagal", up?.status, u.host);
    return res.status(502).send("Sumber tidak mengirim file. Coba lagi.");
  }

  res.status(up.status); // 200 atau 206
  res.setHeader("content-type", up.headers.get("content-type") || "application/octet-stream");
  if (up.status === 206) {
    res.setHeader("content-range", up.headers.get("content-range") || "");
    res.setHeader("accept-ranges", "bytes");
  }
  // content-length sengaja tidak diteruskan: respons dikirim bertahap (chunked).
  const inline = t.inline || req.query?.inline === "1";
  res.setHeader("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(t.filename || "hiyoka")}`);
  res.setHeader("cache-control", "private, no-store");

  const stream = Readable.fromWeb(up.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.end());
  stream.pipe(res);
}

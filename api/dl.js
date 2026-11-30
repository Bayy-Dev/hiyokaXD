import net from "node:net";
import { Readable } from "node:stream";
import { open } from "../lib/token.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export default async function handler(req, res) {
  const t = open(req.query?.t);
  if (!t) return res.status(410).send("Link unduhan sudah kedaluwarsa. Cek ulang linknya di hiyoka.");
  let u;
  try { u = new URL(t.url); } catch { return res.status(400).end(); }
  if (u.protocol !== "https:" || net.isIP(u.hostname) || u.hostname === "localhost") return res.status(400).end();

  const up = await fetch(u, {
    headers: { "user-agent": UA, accept: "*/*", referer: t.referer || "", ...(t.cookie ? { cookie: t.cookie } : {}) },
    signal: AbortSignal.timeout(58000),
  }).catch(() => null);
  if (!up || !up.ok || !up.body) return res.status(502).send("Sumber tidak mengirim file. Coba lagi.");

  res.setHeader("content-type", up.headers.get("content-type") || "application/octet-stream");
  const len = up.headers.get("content-length");
  if (len) res.setHeader("content-length", len);
  res.setHeader("content-disposition", `${t.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(t.filename || "hiyoka")}`);
  res.setHeader("cache-control", "private, no-store");

  const stream = Readable.fromWeb(up.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.end());
  stream.pipe(res);
}

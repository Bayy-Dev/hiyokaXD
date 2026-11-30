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

  const headers = { "user-agent": UA, accept: "*/*", referer: t.referer || "" };
  if (t.cookie) headers.cookie = t.cookie;
  if (req.headers.range) headers.range = req.headers.range; // dibutuhkan player untuk seek

  const up = await fetch(u, { headers, signal: AbortSignal.timeout(58000) }).catch(() => null);
  if (!up || !up.ok || !up.body) return res.status(502).send("Sumber tidak mengirim file. Coba lagi.");

  res.status(up.status); // 200 atau 206
  res.setHeader("content-type", up.headers.get("content-type") || "application/octet-stream");
  res.setHeader("accept-ranges", up.headers.get("accept-ranges") || "bytes");
  const range = up.headers.get("content-range"), len = up.headers.get("content-length");
  if (range) res.setHeader("content-range", range);
  if (len && !up.headers.get("content-encoding")) res.setHeader("content-length", len);
  const inline = t.inline || req.query?.inline === "1"; // ?inline=1 hanya mengubah cara tampil, bukan URL sumber
  res.setHeader("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(t.filename || "hiyoka")}`);
  res.setHeader("cache-control", "private, no-store");

  const stream = Readable.fromWeb(up.body);
  res.on("close", () => stream.destroy());
  stream.on("error", () => res.end());
  stream.pipe(res);
}

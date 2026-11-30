import { Readable } from "node:stream";

// Wajib streaming: video bisa lebih dari batas body respons biasa.
export const config = { supportsResponseStreaming: true };
const HOST = /^(?:[a-z0-9-]+\.)*pinimg\.com$/i;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// Hanya mengunduh dari server media Pinterest (pinimg.com), bukan proxy bebas.
export default async function handler(req, res) {
  let u;
  try { u = new URL(String(req.query?.u || "")); } catch { return res.status(400).send("Link tidak valid."); }
  if (u.protocol !== "https:" || !HOST.test(u.hostname)) return res.status(400).send("Link tidak didukung.");
  const want = String(req.query?.n || "pinterest").replace(/[^\w.-]+/g, "_") || "pinterest";
  const h = { "user-agent": UA, referer: "https://www.pinterest.com/" };
  if (req.headers.range) h.range = req.headers.range;
  const up = await fetch(u, { headers: h, signal: AbortSignal.timeout(58000) }).catch(() => null);
  if (!up || !up.ok || !up.body) return res.status(502).send("Gagal mengambil file dari Pinterest.");
  res.statusCode = up.status === 206 ? 206 : 200;
  for (const k of ["content-range", "accept-ranges"]) if (up.headers.get(k)) res.setHeader(k, up.headers.get(k));
  res.setHeader("content-type", up.headers.get("content-type") || "application/octet-stream");
  const len = up.headers.get("content-length");
  if (len) res.setHeader("content-length", len);
  // Nama file: potong bagian depan saja, ekstensi (.jpg, .png, .mp4) harus tetap ada.
  const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4" };
  const m = want.match(/\.([a-z0-9]{2,5})$/i);
  const ext = EXT[(up.headers.get("content-type") || "").split(";")[0].trim()] || (m ? m[1].toLowerCase() : "");
  const name = want.slice(0, m ? -m[0].length : undefined).slice(0, 40) + (ext ? "." + ext : "");
  res.setHeader("content-disposition", `${req.query?.inline ? "inline" : "attachment"}; filename="${name}"`);
  res.setHeader("cache-control", "no-store");
  Readable.fromWeb(up.body).pipe(res);
}

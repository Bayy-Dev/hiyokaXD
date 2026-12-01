// Relay omdown: jalankan di VPS (IP yang tidak diblokir omdown). Vercel meneruskan /api/resolve dan /api/dl ke sini.
// Memakai handler yang sama persis dengan di Vercel, jadi perilakunya identik.
import http from "node:http";
import crypto from "node:crypto";
import resolve from "../api/resolve.js";
import dl from "../api/dl.js";

const KEY = process.env.RELAY_KEY || "";
const PORT = Number(process.env.PORT) || 8787;
if (KEY.length < 16) { console.error("RELAY_KEY wajib diisi, minimal 16 karakter."); process.exit(1); }
if (process.env.OMDOWN_RELAY) { console.error("Jangan isi OMDOWN_RELAY di relay (bisa berputar tanpa ujung)."); process.exit(1); }

const same = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(KEY); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function readJson(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) return {}; parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString() || "{}"); } catch { return {}; }
}

http.createServer(async (req, res) => {
  // Penyesuai kecil supaya handler gaya Vercel bisa jalan di http biasa.
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { if (!res.headersSent) res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); return res; };
  res.send = (t) => { res.end(t); return res; };
  try {
    if (!same(req.headers["x-relay-key"])) return res.status(401).json({ status: "error", message: "unauthorized" });
    const u = new URL(req.url, "http://relay");
    req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === "/resolve") { req.body = req.method === "POST" ? await readJson(req) : undefined; return await resolve(req, res); }
    if (u.pathname === "/dl") return await dl(req, res);
    if (u.pathname === "/health") return res.status(200).json({ status: "ok" });
    return res.status(404).json({ status: "error", message: "not found" });
  } catch (e) {
    console.error("relay error:", e?.message || e);
    if (!res.headersSent) res.status(500).json({ status: "error", message: "relay error" }); else res.end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`hiyoka-relay siap di 127.0.0.1:${PORT}`));

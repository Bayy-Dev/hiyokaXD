import net from "node:net";
import { Readable } from "node:stream";
import { scrape } from "../lib/omdown.js";
import { open } from "../lib/token.js";

// Wajib untuk file > 4,5 MB: tanpa streaming, Vercel membatasi body respons function.
export const config = { supportsResponseStreaming: true };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const LANG = "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7";

// Link stream omdown terikat sesi (dan kemungkinan IP). Jadi resolve ulang di function yang sama
// dengan yang mengunduh. Cache singkat per instance supaya request Range beruntun tidak resolve berulang.
const cache = new Map();
async function source(t, fresh) {
  if (!t.page) return { url: t.url, cookie: t.cookie, referer: t.referer }; // thumbnail: URL langsung
  let hit = cache.get(t.page);
  if (fresh || !hit || Date.now() - hit.at > 90000) {
    hit = { at: Date.now(), r: await scrape(t.page) };
    for (const [k, v] of cache) if (Date.now() - v.at > 90000) cache.delete(k);
    if (hit.r.status !== "error") cache.set(t.page, hit);
  }
  const r = hit.r;
  if (r.status === "error") return { fail: `resolve ulang gagal (${r.error?.code || "ERROR"})` };
  const f = r.formats.find((x) => x.id === t.id && x.download_url);
  if (!f) return { fail: "format tidak ditemukan saat resolve ulang" };
  return { url: f.download_url, cookie: [...r.session.cookies].map(([k, v]) => `${k}=${v}`).join("; "), referer: r.download.referer };
}

const get = (u, base, extra) => fetch(u, { headers: { ...base, ...extra }, signal: AbortSignal.timeout(58000) }).catch(() => null);

export default async function handler(req, res) {
  const relay = process.env.OMDOWN_RELAY;
  // Hanya unduhan omdown yang lewat VPS (link stream-nya terikat IP/sesi). Token tool lain (HD, dll.)
  // tetap diproses di sini. Token buatan relay tidak bisa dibuka di sini (kunci beda), jadi ikut diteruskan.
  const mine = relay ? open(req.query?.t) : null;
  const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
  const viaRelay = relay && (!mine || mine.page || /(^|\.)omdown\.site$/i.test(hostOf(mine.url)));
  if (viaRelay) {
    const qs = new URLSearchParams();
    if (req.query?.t) qs.set("t", String(req.query.t));
    if (req.query?.inline) qs.set("inline", String(req.query.inline));
    let up;
    try {
      up = await fetch(`${relay.replace(/\/+$/, "")}/dl?${qs}`, {
        headers: { "x-relay-key": process.env.RELAY_KEY || "", ...(req.headers.range ? { range: req.headers.range } : {}) }, signal: AbortSignal.timeout(58000) });
    } catch (e) {
      res.setHeader("content-type", "text/plain; charset=utf-8");
      return res.status(502).send(`Server perantara tidak bisa dihubungi. ${String(e?.message || e).slice(0, 120)}`);
    }
    res.status(up.status);
    for (const h of ["content-type", "content-range", "accept-ranges", "content-disposition"]) { const v = up.headers.get(h); if (v) res.setHeader(h, v); }
    res.setHeader("cache-control", "private, no-store");
    if (!up.body) return res.end();
    const rs = Readable.fromWeb(up.body);
    res.on("close", () => rs.destroy());
    rs.on("error", () => res.end());
    return rs.pipe(res);
  }
  const t = open(req.query?.t);
  if (!t) return res.status(410).send("Link unduhan sudah kedaluwarsa. Cek ulang linknya di hiyoka.");
  const range = req.headers.range;
  let up = null, why = "";

  for (let attempt = 0; attempt < 2 && !(up && up.ok); attempt++) {
    const src = await source(t, attempt > 0);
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

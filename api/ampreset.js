import { extractLinks, tiktokUrl, resolveUrl, videoInfo, scan } from "../lib/ampreset.js";

const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 20;
}
const MAX = 6; // maks link per jenis

export default async function handler(req, res) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  res.setHeader("cache-control", "no-store");

  try {
    let st = null;
    if (typeof req.query?.st === "string" && req.query.st.length < 2000) {
      try { st = JSON.parse(Buffer.from(req.query.st, "base64url").toString()); } catch {}
    }

    let full, video, entries = [];
    if (st?.u && st?.id) {
      // lanjut dari posisi sebelumnya
      full = st.u; video = { id: st.id, uid: st.uid || "", aid: st.aid || "" };
    } else {
      const raw = tiktokUrl(String(req.query?.url || "").trim());
      if (!raw) return res.status(400).json({ status: "error", message: "Tempel link TikTok yang valid (vt.tiktok.com / vm.tiktok.com / tiktok.com)." });
      full = await resolveUrl(raw);
      video = await videoInfo(full);
      entries = extractLinks(video.title);
    }

    let sc = { found: [], checked: 0, replies: 0, total: null, done: false, cursor: st?.c || 0 };
    const complete = entries.some((e) => e.type === "5mb") && entries.some((e) => e.type === "xml");
    let commentErr = null;
    if (!complete) {
      try { sc = await scan(full, video.id, { cursor: st?.c || 0, uid: video.uid, aid: video.aid }, 42000); }
      catch (e) { commentErr = e.message; sc.done = true; }
    } else sc.done = true;

    for (const f of sc.found) for (const l of f.links) if (!entries.some((e) => e.url === l.url)) entries.push(l);
    const five = entries.filter((e) => e.type === "5mb").slice(0, MAX);
    const xml = entries.filter((e) => e.type === "xml").slice(0, MAX);
    const finished = sc.done || five.length || xml.length;

    return res.status(200).json({
      status: "ok",
      title: video.title ? video.title.replace(/\s+/g, " ").slice(0, 160) : undefined,
      cover: video.cover, author: video.author,
      five, xml, done: !!finished,
      checked: sc.checked, replies: sc.replies, total: sc.total, commentErr,
      st: finished ? null : Buffer.from(JSON.stringify({ u: full, id: video.id, uid: video.uid, aid: video.aid, c: sc.cursor })).toString("base64url"),
    });
  } catch (e) {
    return res.status(200).json({ status: "error", message: String(e.message || "Gagal mencari preset").slice(0, 160) });
  }
}

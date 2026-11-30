// Cari link preset Alight Motion (5MB & XML) dari caption, komentar, dan balasan TikTok (port dari plugin ampreset di bot).
const TIKWM = "https://www.tikwm.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const GAP = 1000; // tikwm membatasi ~1 request/detik
const PER_PAGE = 50;
const ALIGHT_RE = /https?:\/\/alightcreative\.com\/(?:am\/)?share\/[^\s"'<>\\]+/i;
const DRIVE_RE = /https?:\/\/drive\.google\.com\/file\/[^\s"'<>\\]+/i;
const URL_RE = /https?:\/\/[^\s"'<>\\]+/gi;
const TT_RE = /https?:\/\/(?:www\.)?(?:(?:vt|vm)\.tiktok\.com|tiktok\.com)\/[^\s]+/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (t = "") => String(t).normalize("NFKC"); // font unicode (𝐗𝐌𝐋) jadi normal
const cleanUrl = (u = "") => u.replace(/[)\].,;!?]+$/, "");
const abs = (p) => (!p ? null : /^https?:\/\//i.test(p) ? p : TIKWM + p);

export const tiktokUrl = (t = "") => (String(t).match(TT_RE) || [null])[0];

function tidy(t = "") {
  const s = norm(t).replace(/@\S+/g, "").replace(/[`*_~]/g, "").replace(/\s+/g, " ").replace(/^[\s:：\-–•]+|[\s:：\-–•]+$/g, "").trim();
  return s && s.length <= 40 ? s : "";
}

export function extractLinks(text = "") {
  const out = [];
  let last = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const line = norm(raw);
    const urls = (line.match(URL_RE) || []).map(cleanUrl);
    if (!urls.length) { if (/[\p{L}\p{N}]/u.test(line)) last = line; continue; }
    const before = line.slice(0, line.search(/https?:\/\//i)).trim();
    const label = tidy(before || last);
    for (const url of urls) {
      const type = ALIGHT_RE.test(url) ? "5mb" : DRIVE_RE.test(url) ? "xml" : null;
      if (type && !out.some((o) => o.url === url)) out.push({ type, url, label });
    }
  }
  return out;
}

let lastAt = 0;
async function throttle() {
  const w = GAP - (Date.now() - lastAt);
  if (w > 0) await sleep(w);
  lastAt = Date.now();
}

async function tikwm(path, params, retry = 1) {
  await throttle();
  const r = await fetch(`${TIKWM}${path}?${new URLSearchParams(params)}`, {
    headers: { "user-agent": UA, referer: TIKWM + "/" },
    signal: AbortSignal.timeout(20000),
  });
  const d = await r.json();
  if (d?.code !== 0 && /limit/i.test(d?.msg || "") && retry > 0) { await sleep(1500); return tikwm(path, params, retry - 1); }
  return d;
}

// Link pendek (vt./vm.) di-resolve dulu jadi URL panjang.
export async function resolveUrl(url) {
  if (!/(?:vt|vm)\.tiktok\.com|tiktok\.com\/t\//i.test(url)) return url;
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000) });
    if (/^https:\/\/(?:www\.)?tiktok\.com\/.+\/(video|photo)\/\d+/i.test(r.url)) return r.url.split("?")[0];
  } catch {}
  return url;
}

export async function videoInfo(url) {
  const d = await tikwm("/api/", { url, hd: 1 });
  if (d?.code !== 0 || !d?.data) throw new Error(d?.msg || "tikwm gagal memproses link");
  const v = d.data;
  return {
    id: String(v.id || ""), title: String(v.title || "").trim(), cover: abs(v.cover || v.origin_cover),
    author: v.author?.unique_id || "", uid: String(v.author?.unique_id || "").toLowerCase(), aid: String(v.author?.id || ""),
  };
}

// Pindai halaman komentar mulai dari `cursor` sampai ketemu / waktu habis / selesai.
// Statis (serverless): posisi dikembalikan ke klien, klien memanggil lagi untuk lanjut.
export async function scan(url, vid, { cursor = 0, uid = "", aid = "" }, budgetMs) {
  const t0 = Date.now(), seen = new Set(), found = [];
  let checked = 0, replies = 0, total = null, done = false;

  const consider = (c) => {
    const text = c?.text || "";
    if (!text || seen.has(text)) return;
    const links = extractLinks(text);
    if (!links.length) return;
    seen.add(text);
    const u = String(c?.user?.unique_id || "");
    const isCreator = (uid && u.toLowerCase() === uid) || (aid && String(c?.user?.id || "") === aid);
    found.push({ isCreator, links });
  };

  while (!found.length) {
    if (Date.now() - t0 > budgetMs) break;
    const res = await tikwm("/api/comment/list/", { url, count: PER_PAGE, cursor });
    if (res?.code !== 0) { if (!checked) throw new Error(res?.msg || "tikwm gagal ambil komentar"); break; }
    const list = res?.data?.comments || [];
    checked += list.length;
    total = res?.data?.total ?? total;
    const queue = [];
    for (const c of list) {
      consider(c);
      const pv = Array.isArray(c?.reply_comment) ? c.reply_comment : Array.isArray(c?.replies) ? c.replies : [];
      for (const r of pv) { replies++; consider(r); }
      if (Number(c?.reply_total) > 0 && c?.id) queue.push(c);
    }
    for (const c of queue) {
      if (found.length || Date.now() - t0 > budgetMs) break;
      try {
        const rr = await tikwm("/api/comment/reply/", { url, video_id: vid, comment_id: c.id, count: 50, cursor: 0 });
        const rl = rr?.data?.comments || rr?.data?.replies || [];
        replies += rl.length;
        rl.forEach(consider);
      } catch {}
    }
    const more = !!res?.data?.hasMore && list.length > 0;
    cursor = res?.data?.cursor ?? cursor + PER_PAGE;
    if (!more) { done = true; break; }
  }
  found.sort((a, b) => Number(b.isCreator) - Number(a.isCreator));
  return { found, checked, replies, total, done, cursor };
}

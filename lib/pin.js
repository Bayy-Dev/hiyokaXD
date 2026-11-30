// Pencarian dan ambil media Pinterest lewat endpoint web Pinterest (cara yang sama seperti src/lib/pinterest.mjs di bot).
const BASE = "https://www.pinterest.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
let sess = null, at = 0;

async function session() {
  if (sess && Date.now() - at < 600000) return sess;
  const r = await fetch(BASE, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000) });
  const map = {};
  for (const c of r.headers.getSetCookie?.() || []) {
    const [k, ...v] = c.split(";")[0].split("=");
    map[k.trim()] = v.join("=").trim();
  }
  sess = { cookie: Object.entries(map).map(([k, v]) => `${k}=${v}`).join("; "), csrf: map.csrftoken || "" };
  at = Date.now();
  return sess;
}

async function resource(name, source, options, handler) {
  const s = await session();
  const q = new URLSearchParams({ source_url: source, data: JSON.stringify({ options, context: {} }) });
  const r = await fetch(`${BASE}/resource/${name}/get/?${q}`, {
    headers: {
      "user-agent": UA, accept: "application/json, text/javascript, */*, q=0.01", "x-requested-with": "XMLHttpRequest",
      "x-csrftoken": s.csrf, "x-pinterest-appstate": "active", "x-pinterest-pws-handler": handler, referer: BASE + source, cookie: s.cookie,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) { sess = null; throw new Error("HTTP " + r.status); }
  return r.json();
}

function mapPin(p, forceVideo) {
  const o = p.images?.orig, orig = o?.url || p.images?.["736x"]?.url || null;
  const thumb = p.images?.["474x"]?.url || p.images?.["236x"]?.url || orig;
  const video = forceVideo || !!(p.videos || p.is_video);
  return {
    id: String(p.id), title: p.title || p.grid_title || "", type: video ? "video" : /\.gif$/i.test(orig || "") ? "gif" : "image",
    thumb, image: orig, ar: o?.width && o?.height ? o.height / o.width : 1.3, url: `${BASE}/pin/${p.id}/`, pinner: p.pinner?.username || "",
  };
}

export async function search(q, { scope = "pins", bm = null } = {}) {
  const j = await resource("BaseSearchResource", `/search/${scope}/?q=${encodeURIComponent(q)}`,
    { query: q, scope, page_size: 25, bookmarks: bm ? [bm] : [] }, `www/search/${scope}.js`);
  const list = j.resource_response?.data?.results || [];
  const next = j.resource?.options?.bookmarks?.[0] || null;
  return { bm: next === "-end-" ? null : next, items: list.filter((p) => p && p.id && p.images).map((p) => mapPin(p, scope === "videos")) };
}

// Cadangan kalau Pinterest menolak IP Vercel: API publik yang juga dipakai di bot (tanpa kunci).
export async function searchFallback(q) {
  const r = await fetch("https://api.nexray.eu.cc/search/pinterest?q=" + encodeURIComponent(q), { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => null);
  if (!j?.status || !Array.isArray(j.result)) return [];
  return j.result.filter((x) => x?.images_url).map((x) => {
    const id = String(x.id || x.pin_id || "");
    return { id, title: x.grid_title || "", type: x.type === "video" ? "video" : "image", thumb: x.images_url, image: x.images_url, ar: 1.3, url: id ? `${BASE}/pin/${id}/` : "", pinner: "" };
  }).filter((x) => x.type !== "video" || x.id);
}

async function hlsToDirect(m3u8) {
  try {
    const base = m3u8.slice(0, m3u8.lastIndexOf("/") + 1), h = { "user-agent": UA, referer: BASE };
    const subs = (await (await fetch(m3u8, { headers: h })).text()).match(/[A-Za-z0-9_-]+\.m3u8/g) || [];
    if (!subs.length) return m3u8;
    const t = await (await fetch(base + subs[subs.length - 1], { headers: h })).text();
    const m = t.match(/URI="([^"]+\.cmfv)"/);
    return m ? base + m[1] : m3u8;
  } catch { return m3u8; }
}

export async function media(id) {
  const j = await resource("PinResource", `/pin/${id}/`, { id, field_set_key: "detailed" }, "www/pin/[id].js");
  const p = j.resource_response?.data;
  if (!p) throw new Error("NOT_FOUND");
  const items = [];
  const vl = p.videos?.video_list || {};
  const ents = Object.entries(vl).map(([k, v]) => ({ k, url: v.url, h: v.height || 0 })).filter((v) => v.url);
  if (ents.length) {
    const mp4 = ents.filter((v) => /\.mp4(\?|$)/i.test(v.url)).sort((a, b) => b.h - a.h)[0];
    const pick = mp4 || ents.find((v) => v.k === "V_720P") || ents[0];
    const hls = /\.m3u8/i.test(pick.url);
    items.push({ type: "video", url: pick.url, hls, dl: hls ? await hlsToDirect(pick.url) : pick.url, poster: p.images?.["736x"]?.url || null });
  } else if (Array.isArray(p.carousel_data?.carousel_slots)) {
    for (const s of p.carousel_data.carousel_slots) {
      const u = s.images?.orig?.url || s.images?.["736x"]?.url;
      if (u) items.push({ type: "image", url: u });
    }
  }
  if (!items.length) {
    const u = p.images?.orig?.url || p.images?.["736x"]?.url;
    if (u) items.push({ type: /\.gif$/i.test(u) ? "gif" : "image", url: u });
  }
  return { id: String(p.id), title: p.title || p.grid_title || "", items };
}

import crypto from "node:crypto";

// Klien BeautyPlus (HD foto, HD Plus foto, HD video). Zero dependency.
// Kunci TIDAK ditulis di kode: isi BP_KEY dan BP_SECRET lewat Environment Variables di Vercel.

const CHARS = "1234567890qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM-_+";
const LAB = "https://v2.lab.pixocial.com";
const VIDEO = "https://newbeee-api.beautyplus.com";

const env = (n) => String(process.env[n] || "").replace(/["'\s]/g, "");
export const ready = () => !!(env("BP_KEY") && env("BP_SECRET"));

function headers() {
  const key = env("BP_KEY"), secret = env("BP_SECRET");
  const ts = Math.floor(Date.now() / 1000);
  const nonce = Array.from({ length: 8 }, () => CHARS[crypto.randomInt(CHARS.length)]).join("");
  const sig = crypto.createHmac("sha256", secret).update(`app_key=${key}&timestamp=${ts}&nonce=${nonce}`, "utf-8").digest("base64");
  return {
    "User-Agent": "Mozilla/5.0",
    "Content-Type": "application/json",
    "X-App-Key": key,
    "X-Nonce": nonce,
    "X-Timestamp": String(ts),
    "X-Sign": encodeURIComponent(sig.replace(/\n/g, "")),
    "X-App-Id": "104",
    "X-Gid": "1040001",
  };
}

async function call(url, body, ms = 25000) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(ms),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  return { ok: r.ok, status: r.status, json, text: text.slice(0, 300) };
}

// Foto: media berupa base64 (tanpa prefix data:) atau URL https.
export function submitPhoto(media, plus, dataType = "jpg") {
  const isUrl = /^https?:\/\//i.test(media);
  return call(`${LAB}/v3/bp/image_restoration_ai`, {
    parameter: plus
      ? { image_hd_plus: { scene: 3, width: 0, height: 0 } }
      : { image_hd: { scene: 2, width: 0, height: 0 } },
    media_info_list: [{ media_data: media, media_profiles: { media_data_type: isUrl ? "url" : dataType } }],
  });
}

export const queryPhoto = (id) => call(`${LAB}/v1/query?msg_id=${encodeURIComponent(id)}`);

// Video: hanya menerima URL. msg_id dibuat di sini lalu dikembalikan supaya bisa di-polling.
export async function submitVideo(url, scene = 1, quality = 2) {
  const id = crypto.randomUUID();
  const r = await call(`${VIDEO}/api/v1/ai/generatev2`, {
    type: 11,
    module: 2,
    parameter: { video_hd: { scene, quality } },
    msg_id: id,
    urls: [url],
  });
  return { id, ...r };
}

export const queryVideo = (id) => call(`${VIDEO}/api/v1/ai/history?type=11&module=2&msg_id=${encodeURIComponent(id)}`);

// Cari nilai pertama dengan nama kunci tertentu di JSON bersarang.
export function findKey(obj, name) {
  const stack = [obj];
  while (stack.length) {
    const v = stack.pop();
    if (v && typeof v === "object") {
      if (typeof v[name] === "string" && v[name]) return v[name];
      stack.push(...Object.values(v));
    }
  }
  return null;
}

const IMG = /\.(jpe?g|png|webp)(?:$|[?#])/i;
const VID = /\.(mp4|mov|webm|m4v)(?:$|[?#])/i;

// Bentuk response asli belum pasti, jadi URL hasil dicari di seluruh JSON:
// utamakan yang berekstensi gambar/video, cadangan: URL di kunci bernama media_data/result/output/url.
export function pickResult(raw, kind, skip = []) {
  const re = kind === "video" ? VID : IMG;
  const found = [];
  (function walk(v, k) {
    if (typeof v === "string") {
      if (/^https:\/\//i.test(v) && !skip.some((s) => s && v.includes(s))) found.push([k, v]);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) walk(x, kk);
  })(raw, "");
  const byExt = found.find(([, u]) => re.test(u));
  if (byExt) return byExt[1];
  const byKey = found.find(([k]) => /media_data|result|output|url/i.test(k));
  return byKey ? byKey[1] : null;
}

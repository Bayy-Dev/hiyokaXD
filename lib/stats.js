// Penghitung statistik tanpa server sendiri: pakai Redis (Upstash) lewat REST dari Vercel Marketplace.
// Env yang dikenali: UPSTASH_REDIS_REST_URL/TOKEN atau KV_REST_API_URL/TOKEN. Kalau belum dipasang, semua fungsi diam saja.
const KEY = "hiyoka:stats";
const conf = () => {
  const e = process.env;
  const url = e.UPSTASH_REDIS_REST_URL || e.KV_REST_API_URL;
  const token = e.UPSTASH_REDIS_REST_TOKEN || e.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
};

async function cmd(args) {
  const c = conf();
  if (!c) return null;
  try {
    const r = await fetch(c.url, {
      method: "POST",
      headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) return null;
    return (await r.json()).result ?? null;
  } catch {
    return null;
  }
}

export const statsReady = () => !!conf();
export const bump = (field, n = 1) => cmd(["HINCRBY", KEY, field, n]);

export async function readStats() {
  const a = await cmd(["HGETALL", KEY]);
  if (!Array.isArray(a)) return null;
  const o = {};
  for (let i = 0; i < a.length; i += 2) o[a[i]] = Number(a[i + 1]) || 0;
  return { visitors: o.visitors || 0, requests: o.requests || 0 };
}

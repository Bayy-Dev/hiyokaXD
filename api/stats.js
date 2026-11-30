import { bump, readStats, statsReady } from "../lib/stats.js";

export default async function handler(req, res) {
  if (req.method === "POST") {
    res.setHeader("cache-control", "no-store");
    if (req.body?.t === "visit") await bump("visitors");
    return res.status(204).end();
  }
  if (req.method !== "GET") return res.status(405).json({ status: "error" });
  if (!statsReady()) {
    res.setHeader("cache-control", "no-store");
    return res.status(200).json({ status: "off" });
  }
  const s = await readStats();
  res.setHeader("cache-control", "public, s-maxage=20, stale-while-revalidate=60");
  return res.status(200).json(s ? { status: "ok", ...s } : { status: "off" });
}

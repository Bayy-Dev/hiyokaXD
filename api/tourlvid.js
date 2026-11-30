// Token upload video ke Vercel Blob (dipanggil browser). Vercel membatasi body function ±4,5 MB,
// jadi video >4 MB diunggah browser langsung ke Blob, lalu /api/tourl yang mengambilnya dan meneruskan ke 5 host.
// Butuh Blob store yang terhubung ke project (otomatis mengisi env BLOB_READ_WRITE_TOKEN).
import { handleUpload } from "@vercel/blob/client";
import { blobToken } from "../lib/blobtoken.js";

const MAX_VIDEO = 50 * 1024 * 1024;
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ status: "error", message: "Metode tidak didukung." });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  const token = blobToken();
  if (!token) {
    return res.status(503).json({ status: "error", code: "NO_BLOB", message: "Upload video besar belum aktif di server. Pakai video di bawah 4 MB dulu." });
  }
  try {
    const out = await handleUpload({
      token,
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!/^tourl\/[\w.-]{1,80}$/.test(pathname)) throw new Error("Nama file tidak valid.");
        return {
          allowedContentTypes: ["video/mp4", "video/webm", "video/quicktime"],
          maximumSizeInBytes: MAX_VIDEO,
          addRandomSuffix: true,
          validUntil: Date.now() + 10 * 60 * 1000,
        };
      },
    });
    return res.status(200).json(out);
  } catch (e) {
    console.error("tourlvid gagal:", e?.message || e);
    return res.status(400).json({ status: "error", message: "Gagal menyiapkan upload video. Coba lagi." });
  }
}

// Izin upload video ke Vercel Blob (dipanggil browser). Vercel membatasi body function ±4,5 MB,
// jadi video >4 MB diunggah browser langsung ke Blob, lalu /api/tourl yang mengambilnya dan meneruskan ke 5 host.
// Memakai upload presigned, jalan untuk store baru (BLOB_STORE_ID + OIDC) maupun store dengan token read-write.
import { handleUploadPresigned } from "@vercel/blob/client";
import { issueSignedToken } from "@vercel/blob";
import { blobToken, blobReady } from "../lib/blobtoken.js";
import { bump } from "../lib/stats.js";

const MAX_VIDEO = 50 * 1024 * 1024;
const TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > 40;
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ status: "error", message: "Metode tidak didukung." });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ status: "error", message: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi." });
  await bump("requests");
  if (!blobReady()) {
    return res.status(503).json({ status: "error", code: "NO_BLOB", message: "Upload video besar belum aktif di server. Pakai video di bawah 4 MB dulu." });
  }
  try {
    const out = await handleUploadPresigned({
      body: req.body,
      request: req,
      getSignedToken: async (pathname) => {
        if (!/^tourl\/[\w.-]{1,80}$/.test(pathname)) throw new Error("Nama file tidak valid.");
        const validUntil = Date.now() + 10 * 60 * 1000;
        const token = await issueSignedToken({
          pathname, operations: ["put"], allowedContentTypes: TYPES, maximumSizeInBytes: MAX_VIDEO, validUntil,
          ...(blobToken() ? { token: blobToken() } : {}),
        });
        return { token, urlOptions: { validUntil, allowedContentTypes: TYPES, maximumSizeInBytes: MAX_VIDEO } };
      },
    });
    return res.status(200).json(out);
  } catch (e) {
    console.error("tourlvid gagal:", e?.message || e);
    return res.status(400).json({ status: "error", message: "Gagal menyiapkan upload video: " + String(e?.message || e).slice(0, 140) });
  }
}

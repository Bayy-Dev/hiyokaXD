import crypto from "node:crypto";

// Token terenkripsi (AES-256-GCM): isinya URL sumber + cookie sesi, supaya /api/dl
// hanya bisa dipakai untuk URL yang memang dikembalikan oleh resolver kita.
const key = () => crypto.createHash("sha256")
  .update(process.env.HIYOKA_SECRET || process.env.VERCEL_PROJECT_ID || "hiyoka-dev").digest();

export function seal(obj, ttlSeconds = 900) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify({ ...obj, exp: Date.now() + ttlSeconds * 1000 })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}

export function open(token) {
  try {
    const b = Buffer.from(String(token), "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const obj = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
    return obj.exp > Date.now() ? obj : null;
  } catch { return null; }
}

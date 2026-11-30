// Vercel Blob punya dua cara autentikasi: token read-write (BLOB_READ_WRITE_TOKEN, bisa berawalan lain)
// atau store baru yang hanya punya BLOB_STORE_ID dan memakai OIDC otomatis. Keduanya dikenali di sini.
export function blobToken() {
  const e = process.env;
  if (e.BLOB_READ_WRITE_TOKEN) return e.BLOB_READ_WRITE_TOKEN;
  const k = Object.keys(e).find((n) => /READ_WRITE_TOKEN$/.test(n) && e[n]);
  return k ? e[k] : undefined;
}
export function blobReady() {
  return !!(blobToken() || process.env.BLOB_STORE_ID);
}

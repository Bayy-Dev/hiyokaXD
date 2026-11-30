// Token Vercel Blob. Biasanya BLOB_READ_WRITE_TOKEN, tapi saat store disambungkan Vercel bisa memakai awalan lain
// (misalnya HIYOKA_BLOB_READ_WRITE_TOKEN), jadi nama apa pun yang berakhiran READ_WRITE_TOKEN ikut dikenali.
export function blobToken() {
  const e = process.env;
  if (e.BLOB_READ_WRITE_TOKEN) return e.BLOB_READ_WRITE_TOKEN;
  const k = Object.keys(e).find((n) => /READ_WRITE_TOKEN$/.test(n) && e[n]);
  return k ? e[k] : undefined;
}

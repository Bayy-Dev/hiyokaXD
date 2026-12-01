# Relay omdown (jalan di VPS)

omdown menolak request dari IP Vercel (HTTP 403). Relay ini menjalankan `api/resolve.js` dan `api/dl.js`
di VPS, sehingga request ke omdown keluar dari IP VPS. Vercel hanya meneruskan request ke sini.

```
browser -> Vercel (/api/resolve, /api/dl) -> relay di VPS -> omdown
```

## Pasang / pindah VPS

1. Di DNS (Cloudflare), buat record **A** `relay` -> IP VPS, **DNS only** (awan abu-abu).
2. Di VPS (Ubuntu/Debian, sebagai root):

```bash
git clone https://github.com/Bayy-Dev/hiyokaXD.git hiyoka-relay
cd hiyoka-relay && bash relay/setup.sh
```

Script akan bertanya:

| Pertanyaan | Keterangan |
|---|---|
| Domain relay | contoh `relay.hiyoka.biz.id` |
| Relay key | ketik sendiri (min. 16 karakter) atau Enter untuk dibuat acak |
| Port lokal | Enter = 8787 |
| Email | untuk Let's Encrypt, boleh dikosongkan |

Lalu otomatis: pasang nginx/certbot/Node/pm2 yang belum ada, `npm ci`, tulis `.env` (izin 600),
jalankan relay lewat PM2 (hidup lagi setelah reboot), buat config Nginx, minta sertifikat HTTPS,
dan menguji relay serta koneksi ke omdown. Aman dijalankan ulang; jawaban lama jadi default.

Mode tanpa pertanyaan: `DOMAIN=relay.contoh.com RELAY_KEY=... EMAIL=... ASSUME_YES=1 bash relay/setup.sh`

## Aktifkan di Vercel

Settings -> Environment Variables, lalu Redeploy:

| Nama | Isi |
|---|---|
| `OMDOWN_RELAY` | `https://<domain relay>` |
| `RELAY_KEY` | sama persis dengan di VPS (`grep ^RELAY_KEY .env`) |

Kalau `OMDOWN_RELAY` kosong, Vercel memproses sendiri seperti biasa. Untuk mematikan relay, hapus variabel itu.

## Perawatan

- Update: `cd hiyoka-relay && git pull && npm ci --omit=dev && pm2 restart hiyoka-relay`
- Log: `pm2 logs hiyoka-relay`
- Action ID omdown basi (`HTTP 404`): tambah `OMDOWN_ACTION_ID=<id baru>` di `.env` **VPS**, lalu `pm2 restart hiyoka-relay`.
  ID baru bisa diambil dari DevTools omdown.site (Network -> request POST `id` -> header `Next-Action`).

## Catatan error

- `RELAY_FAILED` di web: Vercel tidak bisa menghubungi relay (DNS, Nginx, atau relay mati).
- `401 unauthorized`: `RELAY_KEY` di Vercel dan VPS tidak sama.
- `ACCESS_DENIED ... 403`: IP VPS juga ditolak omdown.
- Firewall di panel penyedia VPS (UpCloud) harus membuka port 80 dan 443.

# Relay omdown (jalan di VPS)

omdown menolak request dari IP Vercel (HTTP 403). Relay ini menjalankan `api/resolve.js` dan `api/dl.js`
di VPS, sehingga request ke omdown keluar dari IP VPS. Vercel hanya meneruskan request ke sini.

```
browser -> Vercel (/api/resolve, /api/dl) -> relay di VPS -> omdown
```

## 1. Pasang di VPS (Node 20.6+)

```bash
cd /opt
git clone https://github.com/Bayy-Dev/hiyokaXD.git hiyoka-relay
cd hiyoka-relay && npm ci --omit=dev

# rahasia: isi dua nilai acak (contoh: openssl rand -hex 24)
cat > .env <<'ENV'
RELAY_KEY=GANTI_DENGAN_RAHASIA_PANJANG
HIYOKA_SECRET=GANTI_DENGAN_RAHASIA_LAIN
PORT=8787
ENV
chmod 600 .env

pm2 start relay/server.mjs --name hiyoka-relay --node-args="--env-file=/opt/hiyoka-relay/.env"
pm2 save
curl -s -H "x-relay-key: $(grep RELAY_KEY .env | cut -d= -f2)" http://127.0.0.1:8787/health   # -> {"status":"ok"}
```

Relay hanya mendengarkan di `127.0.0.1`. Buka ke luar lewat Nginx.

## 2. Nginx (subdomain, contoh relay.hiyoka.biz.id)

```nginx
server {
  listen 80;
  server_name relay.hiyoka.biz.id;
  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_read_timeout 120s;
  }
}
```

Arahkan DNS subdomain itu ke IP VPS (Cloudflare), lalu pastikan HTTPS aktif
(certbot, atau Cloudflare proxy). Jangan kirim RELAY_KEY lewat http polos tanpa Cloudflare.

## 3. Aktifkan di Vercel

Settings -> Environment Variables, lalu Redeploy:

| Nama | Isi |
|---|---|
| `OMDOWN_RELAY` | `https://relay.hiyoka.biz.id` |
| `RELAY_KEY` | sama persis dengan `RELAY_KEY` di VPS |

Kalau `OMDOWN_RELAY` kosong, Vercel memproses sendiri seperti biasa. Untuk mematikan relay, hapus variabel itu.

## Memperbarui

Action ID omdown bisa basi. ID ada di `lib/omdown.js` (`ACTION_IDS`) atau lewat env `OMDOWN_ACTION_ID`
**di VPS** (bukan di Vercel). Setelah `git pull`: `pm2 restart hiyoka-relay`.

## Catatan error

- `RELAY_FAILED`: Vercel tidak bisa menghubungi relay (DNS, Nginx, atau relay mati). Cek `pm2 logs hiyoka-relay`.
- `401 unauthorized` dari relay: `RELAY_KEY` di Vercel dan VPS tidak sama.
- `ACCESS_DENIED ... 403` dari relay: IP VPS juga ditolak omdown.

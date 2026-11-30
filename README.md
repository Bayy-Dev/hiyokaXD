# hiyoka

Web downloader serba ada (AIO). Tahap sekarang: tampilan web saja. Mesin unduh menyusul.

## Struktur
- `index.html`: halaman utama (HTML + CSS + JS dalam satu file)
- `assets/`: logo, ikon PWA, apple-touch-icon
- `favicon.ico`, `site.webmanifest`: ikon browser
- `vercel.json`: clean URLs dan cache aset

## Push ke GitHub
```bash
git init
git add .
git commit -m "hiyoka: tampilan awal"
git branch -M main
git remote add origin https://github.com/USERNAME/hiyoka.git
git push -u origin main
```

## Deploy ke Vercel
1. Buka vercel.com, klik **Add New Project**, lalu pilih repo `hiyoka`.
2. Framework Preset: **Other**. Build Command dan Output Directory dikosongkan.
3. Klik **Deploy**. Setiap `git push` ke `main` akan otomatis deploy ulang.

## Nanti untuk tools
Taruh endpoint di folder `api/` (misalnya `api/resolve.js`) dan Vercel akan menjalankannya sebagai serverless function.

## Mesin unduh
- `lib/omdown.js`: scraper omdown.site (zero-dependency). Kalau omdown berubah, ulik file ini.
- `api/resolve.js`: terima link, kembalikan info media dan daftar format (tiap format punya token terenkripsi).
- `api/dl.js`: proxy streaming. Link unduhan omdown butuh cookie sesi (`om_sec`), jadi file harus lewat server kita.
- Opsional tapi disarankan: di Vercel, Settings > Environment Variables, tambah `HIYOKA_SECRET` dengan teks acak panjang (dipakai untuk mengenkripsi token). Tanpa itu, dipakai `VERCEL_PROJECT_ID`.
- Tes lokal: `npx vercel dev`.

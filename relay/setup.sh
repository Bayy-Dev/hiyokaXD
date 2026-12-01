#!/usr/bin/env bash
# Setup relay omdown di VPS Ubuntu/Debian.
#   git clone https://github.com/Bayy-Dev/hiyokaXD.git hiyoka-relay && cd hiyoka-relay && sudo bash relay/setup.sh
# Aman dijalankan ulang (update config / ganti domain / ganti key).
# Non-interaktif: DOMAIN=relay.contoh.com RELAY_KEY=... EMAIL=... ASSUME_YES=1 bash relay/setup.sh
set -Eeuo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$DIR/.env"
NGINX_DIR="${NGINX_DIR:-/etc/nginx}"
APP="hiyoka-relay"

B=$'\e[1m'; G=$'\e[32m'; Y=$'\e[33m'; R=$'\e[31m'; N=$'\e[0m'
ok()   { printf '%s✔%s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s!%s %s\n' "$Y" "$N" "$*"; }
die()  { printf '%s✖ %s%s\n' "$R" "$*" "$N" >&2; exit 1; }
step() { printf '\n%s== %s%s\n' "$B" "$*" "$N"; }
trap 'die "Berhenti di baris $LINENO. Perbaiki masalahnya lalu jalankan lagi: bash relay/setup.sh (aman diulang)."' ERR

[ "$(id -u)" -eq 0 ] || [ -n "${SETUP_TEST:-}" ] || die "Jalankan sebagai root: sudo bash relay/setup.sh"

old() { [ -f "$ENV_FILE" ] && { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- || true; } || true; }
ask() { # ask "pertanyaan" "default"
  local ans=""; if [ -n "${2:-}" ]; then read -r -p "$1 [$2]: " ans || true; printf '%s' "${ans:-$2}"; else read -r -p "$1: " ans || true; printf '%s' "$ans"; fi
}

printf '%sSetup relay omdown%s  (folder: %s)\n' "$B" "$N" "$DIR"

# ---------- pertanyaan ----------
step "Konfigurasi"
DOMAIN="${DOMAIN:-}"
[ -n "$DOMAIN" ] || DOMAIN="$(ask 'Domain relay (contoh relay.hiyoka.biz.id)' "$(old DOMAIN)")"
DOMAIN="${DOMAIN#http*://}"; DOMAIN="${DOMAIN%%/*}"; DOMAIN="$(printf '%s' "$DOMAIN" | tr 'A-Z' 'a-z')"
[[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || die "Domain tidak valid: '$DOMAIN'"

KEY="${RELAY_KEY:-}"; GENERATED=0; OLDKEY="$(old RELAY_KEY)"
if [ -z "$KEY" ]; then
  echo "Relay key = kata sandi antara Vercel dan relay (min. 16 karakter: huruf, angka, . _ ~ -)."
  hint="Enter = buat otomatis"; [ -z "$OLDKEY" ] || hint="Enter = pakai key yang sudah ada"
  read -r -s -p "Relay key [$hint]: " KEY || true; echo
  if [ -z "$KEY" ]; then
    if [ -n "$OLDKEY" ]; then KEY="$OLDKEY"; else KEY="$(openssl rand -hex 24)"; GENERATED=1; fi
  fi
fi
[[ "$KEY" =~ ^[A-Za-z0-9._~-]{16,}$ ]] || die "Relay key tidak valid: minimal 16 karakter dan hanya huruf/angka/. _ ~ -"

PORT="${PORT:-}"; [ -n "$PORT" ] || { d="$(old PORT)"; PORT="$(ask 'Port lokal relay' "${d:-8787}")"; }
[[ "$PORT" =~ ^[0-9]+$ ]] && [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || die "Port tidak valid: $PORT (pakai 1024-65535)"

EMAIL="${EMAIL:-}"; [ -n "${EMAIL:-}" ] || { [ -n "${ASSUME_YES:-}" ] || EMAIL="$(ask "Email untuk Let's Encrypt (opsional, Enter = lewati)" "$(old EMAIL)")"; }

# ---------- paket sistem ----------
step "Paket sistem"
need=(); for p in nginx certbot python3-certbot-nginx curl openssl git; do dpkg -s "$p" >/dev/null 2>&1 || need+=("$p"); done
if [ "${#need[@]}" -gt 0 ]; then export DEBIAN_FRONTEND=noninteractive; apt-get update -y; apt-get install -y "${need[@]}"; fi
ok "nginx, certbot, curl, openssl, git siap"

node_ok() { command -v node >/dev/null 2>&1 && node -e 'process.exit(Number(process.versions.node.split(".")[0])>=18?0:1)'; }
if ! node_ok; then
  warn "Node.js belum ada atau di bawah v18."
  yn="${ASSUME_YES:+y}"; [ -n "$yn" ] || read -r -p "Pasang Node.js 22 (NodeSource)? [Y/n]: " yn || true
  case "${yn:-y}" in n|N) die "Relay butuh Node.js 18 ke atas." ;; esac
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
ok "Node $(node -v)"

cd "$DIR"
if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi
ok "dependensi terpasang"
command -v pm2 >/dev/null 2>&1 || npm install -g pm2
ok "pm2 siap"

# ---------- .env ----------
step "Menulis .env"
HS="$(old HIYOKA_SECRET)"; [ -n "$HS" ] || HS="$(openssl rand -hex 24)"
EXTRA=""; [ -f "$ENV_FILE" ] && EXTRA="$(grep -vE '^(RELAY_KEY|HIYOKA_SECRET|PORT|DOMAIN|EMAIL)=' "$ENV_FILE" | grep -E '^[A-Za-z0-9_]+=' || true)"
( umask 077
  { printf 'RELAY_KEY=%s\nHIYOKA_SECRET=%s\nPORT=%s\nDOMAIN=%s\nEMAIL=%s\n' "$KEY" "$HS" "$PORT" "$DOMAIN" "$EMAIL"; [ -z "$EXTRA" ] || printf '%s\n' "$EXTRA"; } > "$ENV_FILE" )
chmod 600 "$ENV_FILE"
ok ".env ditulis (izin 600)"

# ---------- PM2 ----------
step "Menjalankan relay (PM2)"
pm2 delete "$APP" >/dev/null 2>&1 || true
if ss -ltnH "sport = :$PORT" 2>/dev/null | grep -q .; then die "Port $PORT sudah dipakai proses lain. Ulangi dengan port lain: PORT=8788 bash relay/setup.sh"; fi
pm2 start "$DIR/relay/ecosystem.config.cjs" >/dev/null
pm2 save >/dev/null
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
up=0; for _ in $(seq 1 20); do
  if curl -fsS --max-time 3 -H "x-relay-key: $KEY" "http://127.0.0.1:$PORT/health" 2>/dev/null | grep -q '"ok"'; then up=1; break; fi; sleep 0.5
done
[ "$up" -eq 1 ] || die "Relay tidak merespons di 127.0.0.1:$PORT. Cek: pm2 logs $APP"
ok "relay hidup di 127.0.0.1:$PORT"

# ---------- Nginx ----------
step "Nginx"
mkdir -p "$NGINX_DIR/sites-available" "$NGINX_DIR/sites-enabled"
cat > "$NGINX_DIR/sites-available/$APP" <<NGX
server {
  listen 80;
  server_name $DOMAIN;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_read_timeout 120s;
  }
}
NGX
ln -sf "$NGINX_DIR/sites-available/$APP" "$NGINX_DIR/sites-enabled/$APP"
nginx -t
systemctl reload nginx
ok "nginx diarahkan: $DOMAIN -> 127.0.0.1:$PORT"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow 'Nginx Full' >/dev/null && ok "ufw: port 80/443 dibuka"; fi

# ---------- DNS + HTTPS ----------
step "DNS dan HTTPS"
MYIP="$(curl -4 -fsS --max-time 8 https://ifconfig.me 2>/dev/null || true)"
DNSIP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)"
if [ -z "$DNSIP" ]; then problem="DNS $DOMAIN belum ketemu. Buat record A -> ${MYIP:-IP server ini} (DNS only / awan abu-abu)."
elif [ -n "$MYIP" ] && [ "$DNSIP" != "$MYIP" ]; then problem="DNS $DOMAIN menunjuk $DNSIP, tapi IP server ini $MYIP. Samakan, dan matikan proxy Cloudflare (awan abu-abu)."
else problem=""; fi
if [ -n "$problem" ]; then
  warn "$problem"
  yn="${ASSUME_YES:+y}"; [ -n "$yn" ] || read -r -p "Lanjut minta sertifikat tetap? [y/N]: " yn || true
  case "${yn:-n}" in y|Y) ;; *) echo "Perbaiki DNS lalu jalankan lagi: bash relay/setup.sh (jawaban lama jadi default)."; exit 1 ;; esac
else ok "DNS $DOMAIN -> $DNSIP (cocok dengan server ini)"; fi

args=(--nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect)
if [ -n "$EMAIL" ]; then args+=(-m "$EMAIL"); else args+=(--register-unsafely-without-email); fi
certbot "${args[@]}" || die "Certbot gagal. Biasanya DNS belum aktif atau port 80/443 tertutup (cek juga firewall di panel UpCloud). Perbaiki lalu jalankan ulang script ini."
ok "HTTPS aktif untuk $DOMAIN"

# ---------- tes akhir ----------
step "Tes akhir"
if curl -fsS --max-time 15 -H "x-relay-key: $KEY" "https://$DOMAIN/health" 2>/dev/null | grep -q '"ok"'; then ok "https://$DOMAIN/health -> ok"
else warn "https://$DOMAIN/health belum membalas ok. Tunggu 1-2 menit (DNS/sertifikat), lalu coba lagi."; fi
RES="$(curl -sS --max-time 45 -H "x-relay-key: $KEY" "http://127.0.0.1:$PORT/resolve?url=https%3A%2F%2Fvt.tiktok.com%2FZSsmpo8sy%2F" 2>/dev/null || true)"
ST="$(printf '%s' "$RES" | grep -o '"status":"[a-z]*"' | head -1 | cut -d'"' -f4 || true)"
CD="$(printf '%s' "$RES" | grep -o '"code":"[A-Z_]*"' | head -1 | cut -d'"' -f4 || true)"
DT="$(printf '%s' "$RES" | grep -o '"detail":"[^"]*"' | head -1 | cut -d'"' -f4 | cut -c1-100 || true)"
case "$ST/$CD" in
  ok/*|success/*) ok "omdown membalas dari IP server ini" ;;
  error/CONTENT_UNAVAILABLE|error/INVALID_CONTENT) ok "omdown terhubung (link contoh mungkin sudah tidak ada)" ;;
  error/ACCESS_DENIED) warn "omdown menolak IP server ini ($DT)" ;;
  error/*) warn "omdown membalas error ${CD:-?}: ${DT:-tanpa detail}. Jika 'HTTP 404', Action ID basi: isi OMDOWN_ACTION_ID di $ENV_FILE lalu 'pm2 restart $APP'." ;;
  *) warn "tes omdown tidak mendapat balasan yang jelas. Cek: pm2 logs $APP" ;;
esac

# ---------- ringkasan ----------
printf '\n%s========== SELESAI ==========%s\n' "$B" "$N"
echo "Isi di Vercel (Settings -> Environment Variables), lalu Redeploy:"
echo
printf '  %sOMDOWN_RELAY%s = https://%s\n' "$B" "$N" "$DOMAIN"
if [ "$GENERATED" -eq 1 ]; then printf '  %sRELAY_KEY%s    = %s   <- dibuat otomatis, salin sekarang\n' "$B" "$N" "$KEY"
else printf '  %sRELAY_KEY%s    = (key yang kamu masukkan / yang sudah ada)\n' "$B" "$N"; fi
echo
echo "Lihat key lagi    : grep ^RELAY_KEY $ENV_FILE"
echo "Log relay         : pm2 logs $APP"
echo "Update dari GitHub: cd $DIR && git pull && npm ci --omit=dev && pm2 restart $APP"
echo "Ganti domain/key  : bash relay/setup.sh   (jalankan ulang)"

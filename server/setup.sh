#!/usr/bin/env bash
# =====================================================================
#  NESTAR ERP — cài đặt máy chủ (Ubuntu 24.04) cho erp.vinhtravel.vn
#  Chạy bằng tài khoản root:
#     bash <(curl -fsSL https://vinhtravel.vn/server/setup.sh)
#  Chạy lại an toàn: bước nào đã xong sẽ được giữ nguyên.
#  Chỉ cài lại HTTPS:   bash <(curl -fsSL https://vinhtravel.vn/server/setup.sh) ssl
# =====================================================================
set -euo pipefail
DOMAIN="erp.vinhtravel.vn"
REPO="https://github.com/ngotungdl68-a11y/dat-tour.git"
BASE="/opt/nestar"; APP="$BASE/app"; ENVF="$BASE/.env"; PORT=3100

c(){ printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok(){ printf '\033[1;32m    ✓ %s\033[0m\n' "$*"; }
warn(){ printf '\033[1;33m    ! %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Hãy chạy bằng root (gõ: sudo -i rồi chạy lại)."; exit 1; }

public_ip(){ curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}'; }
dns_ip(){ getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}'; }
do_ssl(){
  c "Cài chứng chỉ HTTPS cho $DOMAIN"
  local me; me="$(public_ip)"; local d; d="$(dns_ip || true)"
  if [ -z "$d" ] || [ "$d" != "$me" ]; then
    warn "Tên miền $DOMAIN chưa trỏ về máy này (DNS: ${d:-chưa có}, máy chủ: $me)."
    warn "Thêm bản ghi A:  erp  →  $me  ở nơi quản lý tên miền, đợi 5–30 phút rồi chạy:"
    warn "  bash <(curl -fsSL https://vinhtravel.vn/server/setup.sh) ssl"
    return 0
  fi
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect
  ok "Đã bật HTTPS. Chứng chỉ tự gia hạn."

}
if [ "${1:-}" = "ssl" ]; then do_ssl; exit 0; fi

export DEBIAN_FRONTEND=noninteractive
c "1/9  Cập nhật hệ điều hành và cài phần mềm"
timedatectl set-timezone Asia/Ho_Chi_Minh || true
apt-get update -y
apt-get -o Dpkg::Options::=--force-confold upgrade -y
apt-get install -y nginx postgresql git curl ufw fail2ban unattended-upgrades certbot python3-certbot-nginx ca-certificates gnupg
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
ok "Node $(node -v), PostgreSQL $(psql --version | awk '{print $3}'), Nginx đã cài"

c "2/9  Bảo mật: tường lửa, chặn dò mật khẩu, tự cập nhật bản vá"
ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable >/dev/null
cat >/etc/fail2ban/jail.d/nestar.conf <<'EOF'
[sshd]
enabled = true
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban >/dev/null 2>&1; systemctl restart fail2ban
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
ok "Chỉ mở cổng SSH (22), HTTP (80), HTTPS (443)"

c "3/9  Bộ nhớ ảo (swap) để máy 2GB chạy ổn định"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ok "Đã tạo swap 2GB"
else ok "Đã có swap"; fi

c "4/9  Tải mã nguồn"
id nestar >/dev/null 2>&1 || useradd --system --home "$BASE" --shell /usr/sbin/nologin nestar
mkdir -p "$BASE"
if [ -d "$APP/.git" ]; then git -C "$APP" fetch --depth 1 origin main && git -C "$APP" reset --hard origin/main
else git clone --depth 1 "$REPO" "$APP"; fi
chown -R nestar:nestar "$BASE"
ok "Mã nguồn ở $APP"

c "5/9  Cơ sở dữ liệu PostgreSQL"
if [ ! -f "$ENVF" ]; then
  DBPASS="$(openssl rand -hex 24)"
  runuser -u postgres -- psql -qtc "select 1 from pg_roles where rolname='nestar'" | grep -q 1 || runuser -u postgres -- psql -qc "create role nestar login password '$DBPASS'"
  runuser -u postgres -- psql -qc "alter role nestar password '$DBPASS'"
  runuser -u postgres -- psql -qtc "select 1 from pg_database where datname='nestar'" | grep -q 1 || runuser -u postgres -- createdb -O nestar nestar
  umask 077
  cat >"$ENVF" <<EOF
DATABASE_URL=postgres://nestar:$DBPASS@127.0.0.1:5432/nestar
PORT=$PORT
COOKIE_SECURE=1
WEB_ORIGINS=https://vinhtravel.vn,https://www.vinhtravel.vn
EOF
  umask 022
  chown nestar:nestar "$ENVF"; chmod 600 "$ENVF"
  ok "Đã tạo CSDL nestar (mật khẩu lưu trong $ENVF, chỉ máy chủ đọc được)"
else ok "CSDL đã có, giữ nguyên"; fi

c "6/9  Cài thư viện và khởi tạo dữ liệu"
cd "$APP/server"
runuser -u nestar -- env HOME="$BASE" npm install --omit=dev --no-audit --no-fund --loglevel=error
runuser -u nestar -- env ENV_FILE="$ENVF" node server.js init

c "7/9  Tài khoản giám đốc"
if [ "$(runuser -u nestar -- env ENV_FILE="$ENVF" node server.js count-users)" = "0" ]; then
  echo "    Tạo tài khoản đăng nhập đầu tiên (quyền Giám đốc)."
  while true; do read -rp "    Tên đăng nhập (chữ thường, không dấu, VD: admin): " U </dev/tty; [[ "$U" =~ ^[a-z0-9._-]{3,32}$ ]] && break; echo "    Tên không hợp lệ."; done
  read -rp "    Họ tên hiển thị: " NAME </dev/tty; NAME="${NAME:-Giám đốc}"
  while true; do read -rsp "    Mật khẩu (tối thiểu 8 ký tự): " P1 </dev/tty; echo; read -rsp "    Nhập lại mật khẩu: " P2 </dev/tty; echo
    [ "${#P1}" -ge 8 ] && [ "$P1" = "$P2" ] && break; echo "    Mật khẩu quá ngắn hoặc không khớp, nhập lại."; done
  runuser -u nestar -- env ENV_FILE="$ENVF" NEWPASS="$P1" node server.js create-user "$U" gd "$NAME"; unset P1 P2
else ok "Đã có tài khoản, bỏ qua"; fi

c "8/9  Dịch vụ chạy nền, Nginx, sao lưu hằng ngày"
cat >/etc/systemd/system/nestar-erp.service <<EOF
[Unit]
Description=NESTAR ERP API
After=network.target postgresql.service
[Service]
User=nestar
Environment=ENV_FILE=$ENVF NODE_ENV=production
WorkingDirectory=$APP/server
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload; systemctl enable nestar-erp >/dev/null 2>&1; systemctl restart nestar-erp

if [ ! -f "/etc/nginx/sites-available/nestar" ] || ! grep -q "listen 443" /etc/nginx/sites-available/nestar; then
cat >/etc/nginx/sites-available/nestar <<EOF
server {
  listen 80;
  listen [::]:80;
  server_name $DOMAIN;
  root $APP/erp;
  index index.html;
  client_max_body_size 5m;
  add_header X-Frame-Options SAMEORIGIN always;
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy strict-origin-when-cross-origin always;
  location /api/ {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 60s;
  }
  location / { try_files \$uri \$uri/ /index.html; add_header Cache-Control "no-cache"; }
}
EOF
fi
ln -sf /etc/nginx/sites-available/nestar /etc/nginx/sites-enabled/nestar
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

mkdir -p /var/backups/nestar; chown postgres:postgres /var/backups/nestar; chmod 700 /var/backups/nestar
cat >/etc/cron.d/nestar-backup <<'EOF'
# Sao lưu CSDL NESTAR ERP lúc 02:30 mỗi đêm, giữ 14 ngày
30 2 * * * postgres pg_dump nestar | gzip > /var/backups/nestar/nestar-$(date +\%F).sql.gz && find /var/backups/nestar -name '*.sql.gz' -mtime +14 -delete
EOF
cat >/usr/local/bin/nestar-update <<EOF
#!/usr/bin/env bash
# Cập nhật NESTAR ERP lên bản mới nhất trên GitHub
set -e
git config --global --get-all safe.directory | grep -qx "$APP" || git config --global --add safe.directory "$APP"
git -C $APP fetch --depth 1 origin main && git -C $APP reset --hard origin/main
chown -R nestar:nestar $APP
cd $APP/server && runuser -u nestar -- env HOME=$BASE npm install --omit=dev --no-audit --no-fund --loglevel=error
systemctl restart nestar-erp && echo "Đã cập nhật NESTAR ERP."
EOF
chmod +x /usr/local/bin/nestar-update
sleep 2
if curl -fsS "http://127.0.0.1:$PORT/api/version" >/dev/null; then ok "Máy chủ ERP đang chạy"; else warn "Máy chủ ERP chưa chạy — xem: journalctl -u nestar-erp -n 50"; fi
ok "Sao lưu mỗi đêm vào /var/backups/nestar (giữ 14 ngày)"

c "9/9  HTTPS"
do_ssl

IP="$(public_ip)"
printf '\n\033[1;32m=====================================================\033[0m\n'
printf '\033[1;32m  Hoàn tất cài đặt NESTAR ERP\033[0m\n'
printf '  Địa chỉ:        https://%s  (khi DNS đã trỏ về %s)\n' "$DOMAIN" "$IP"
printf '  Cập nhật sau này: nestar-update\n'
printf '  Xem nhật ký:    journalctl -u nestar-erp -f\n'
printf '\033[1;32m=====================================================\033[0m\n'

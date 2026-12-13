#!/usr/bin/env bash
# NESTAR ERP — môi trường thử (staging) trên cùng máy chủ.
# - Mã nguồn: bản mới nhất trên GitHub (nhánh main hoặc nhánh truyền vào), thư mục /opt/nestar-staging.
# - Dữ liệu: BẢN SAO cơ sở dữ liệu thật tại thời điểm chạy (CSDL nestar_staging). Thao tác trên staging không ảnh hưởng dữ liệu thật.
# - Chỉ mở trong máy chủ (127.0.0.1:8091); xem từ máy tính qua đường hầm SSH, không mở ra Internet.
# Chạy bằng root:  bash /opt/nestar/app/server/staging.sh        (chạy lại = làm mới mã và dữ liệu)
# Xem trên máy tính: ssh -L 8091:127.0.0.1:8091 root@<IP máy chủ>  rồi mở http://localhost:8091
set -e
[ "$(id -u)" = 0 ] || { echo "Hãy chạy bằng root."; exit 1; }
BASE=/opt/nestar; APP=$BASE/app; ENVF=$BASE/.env
SB=/opt/nestar-staging; SAPP=$SB/app; SENV=$SB/.env; SPORT=3101; WPORT=8091; SDB=nestar_staging; BR="${1:-main}"
[ -f "$ENVF" ] || { echo "Không thấy $ENVF — máy chủ chưa cài NESTAR ERP."; exit 1; }
ok() { printf '\033[1;32m  ✓ %s\033[0m\n' "$1"; }

echo "1/5  Lấy mã nguồn nhánh $BR"
mkdir -p "$SB"
git config --global --get-all safe.directory | grep -qx "$SAPP" || git config --global --add safe.directory "$SAPP"
if [ -d "$SAPP/.git" ]; then git -C "$SAPP" fetch --depth 1 origin "$BR" && git -C "$SAPP" reset --hard FETCH_HEAD
else git clone --depth 1 -b "$BR" "$(git -C "$APP" remote get-url origin)" "$SAPP"; fi
chown -R nestar:nestar "$SB"; ok "Mã nguồn: $(git -C "$SAPP" log -1 --format='%h %s')"

echo "2/5  Sao chép dữ liệu thật sang CSDL thử $SDB"
systemctl stop nestar-staging 2>/dev/null || true
runuser -u postgres -- dropdb --if-exists "$SDB"
runuser -u postgres -- createdb -O nestar "$SDB"
runuser -u postgres -- pg_dump nestar | runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 "$SDB" >/dev/null
ok "Đã sao chép (dữ liệu thật giữ nguyên)"

echo "3/5  Cấu hình riêng cho staging"
umask 077
sed -e "s#/nestar\$#/$SDB#" -e "s#^PORT=.*#PORT=$SPORT#" -e "s#^COOKIE_SECURE=.*#COOKIE_SECURE=0#" "$ENVF" > "$SENV"
grep -q "/$SDB\$" "$SENV" || { echo "Không đổi được tên CSDL trong cấu hình staging — dừng để tránh ghi vào dữ liệu thật."; rm -f "$SENV"; exit 1; }
umask 022; chown nestar:nestar "$SENV"; chmod 600 "$SENV"
cd "$SAPP/server" && runuser -u nestar -- env HOME="$SB" npm install --omit=dev --no-audit --no-fund --loglevel=error
runuser -u nestar -- env ENV_FILE="$SENV" node server.js init
ok "CSDL thử: $SDB · cổng $SPORT"

echo "4/5  Dịch vụ chạy nền nestar-staging"
cat >/etc/systemd/system/nestar-staging.service <<EOF
[Unit]
Description=NESTAR ERP API (staging)
After=network.target postgresql.service
[Service]
User=nestar
Environment=ENV_FILE=$SENV NODE_ENV=production
WorkingDirectory=$SAPP/server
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
systemctl daemon-reload; systemctl enable nestar-staging >/dev/null 2>&1; systemctl restart nestar-staging

echo "5/5  Nginx chỉ nghe trong máy chủ 127.0.0.1:$WPORT"
cat >/etc/nginx/sites-available/nestar-staging <<EOF
server {
  listen 127.0.0.1:$WPORT;
  root $SAPP/erp;
  index index.html;
  client_max_body_size 5m;
  location /api/ { proxy_pass http://127.0.0.1:$SPORT; proxy_set_header Host \$host; proxy_set_header X-Real-IP \$remote_addr; proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for; proxy_read_timeout 60s; }
  location / { try_files \$uri \$uri/ /index.html; add_header Cache-Control "no-cache"; }
}
EOF
ln -sf /etc/nginx/sites-available/nestar-staging /etc/nginx/sites-enabled/nestar-staging
nginx -t && systemctl reload nginx
sleep 2
if curl -fsS "http://127.0.0.1:$SPORT/api/version" >/dev/null; then ok "Staging đang chạy"; else echo "Staging chưa chạy — xem: journalctl -u nestar-staging -n 50"; fi
printf '\n  Xem staging trên máy tính:\n    ssh -L %s:127.0.0.1:%s root@<IP máy chủ>\n    rồi mở http://localhost:%s (đăng nhập bằng tài khoản như bản thật)\n  Làm mới mã và dữ liệu: chạy lại lệnh này. Tắt staging: systemctl disable --now nestar-staging\n\n' "$WPORT" "$WPORT" "$WPORT"

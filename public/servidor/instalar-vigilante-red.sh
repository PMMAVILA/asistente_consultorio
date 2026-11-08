#!/usr/bin/env bash
# DentAssist · activa el vigilante de red del servidor (ejecutar una vez, con sudo):
#   sudo BASE=https://www.dentalmavila.app bash instalar-vigilante-red.sh
# Lee el script antes de ejecutarlo. Instala /usr/local/bin/dentassist-vigilar-red y un temporizador de systemd cada 2 minutos.
set -eu
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo." >&2; exit 1; }
: "${BASE:?Falta BASE (la dirección https del sitio)}"
case "$BASE" in https://*) ;; *) echo "BASE debe empezar con https://" >&2; exit 1 ;; esac
TMP=$(mktemp); trap 'rm -f "$TMP"' EXIT
curl -fsSL -m 30 --max-filesize 100000 "$BASE/servidor/vigilar-red.sh" -o "$TMP"
[ "$(head -n 1 "$TMP")" = '#!/usr/bin/env bash' ] && grep -q 'DentAssist · vigila la red' "$TMP" && bash -n "$TMP" || { echo "El archivo descargado no es válido." >&2; exit 1; }
install -m 755 "$TMP" /usr/local/bin/dentassist-vigilar-red
cat > /etc/systemd/system/dentassist-red.service <<'EOT'
[Unit]
Description=DentAssist - vigilar la red del servidor

[Service]
Type=oneshot
ExecStart=/usr/local/bin/dentassist-vigilar-red
EOT
cat > /etc/systemd/system/dentassist-red.timer <<'EOT'
[Unit]
Description=DentAssist - vigilar la red cada 2 minutos

[Timer]
OnBootSec=3min
OnUnitActiveSec=2min
AccuracySec=15s

[Install]
WantedBy=timers.target
EOT
systemctl daemon-reload
systemctl enable --now dentassist-red.timer
echo "Listo. Revisa con: systemctl list-timers | grep dentassist-red   y   journalctl -t dentassist-red"

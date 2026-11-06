#!/usr/bin/env bash
# Programa la descarga diaria de copias con systemd (04:00). Si el equipo estaba apagado a esa hora, corre al encenderse (Persistent=true).
# Ejecutar UNA vez, con el usuario que ya configuró rclone (rclone config):
#   sudo ./instalar-timer.sh NOMBRE-DEL-BUCKET [DESTINO]
set -eu
BUCKET="${1:?Uso: sudo $0 NOMBRE-DEL-BUCKET [DESTINO]}"
DESTINO="${2:-/srv/respaldos-dentassist}"
USUARIO="${SUDO_USER:-$(id -un)}"
HOME_U="$(getent passwd "$USUARIO" | cut -d: -f6)"
AQUI="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo." >&2; exit 1; }
[ -f "$HOME_U/.config/rclone/rclone.conf" ] || { echo "Primero configura rclone con el usuario $USUARIO (rclone config)." >&2; exit 1; }
mkdir -p "$DESTINO"; chown "$USUARIO": "$DESTINO"

cat > /etc/systemd/system/dentassist-copias.service <<EOF
[Unit]
Description=DentAssist - traer copias de seguridad desde Backblaze
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$USUARIO
Environment=HOME=$HOME_U
ExecStart=$AQUI/traer-copias.sh $BUCKET $DESTINO
EOF
cat > /etc/systemd/system/dentassist-copias.timer <<EOF
[Unit]
Description=DentAssist - copias de seguridad diarias (04:00)

[Timer]
OnCalendar=*-*-* 04:00:00
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now dentassist-copias.timer
echo "Listo. Próxima ejecución:"; systemctl list-timers dentassist-copias.timer --no-pager | head -3
echo "Probar ahora: sudo systemctl start dentassist-copias.service && cat $DESTINO/ultimo-resultado.txt"

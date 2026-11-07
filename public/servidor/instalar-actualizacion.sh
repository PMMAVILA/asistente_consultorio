#!/usr/bin/env bash
# DentAssist · activa la actualización semanal del aviso de estado (para servidores que ya lo tienen instalado). Ejecutar una vez, con sudo:
#   sudo BASE=https://www.dentalmavila.app bash instalar-actualizacion.sh
# Lee el script antes de ejecutarlo. Solo agrega BASE a /etc/dentassist/reporte.env, instala /usr/local/bin/dentassist-actualizar-reporte y un temporizador semanal.
set -eu
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo." >&2; exit 1; }
: "${BASE:?Falta BASE (la dirección https del sitio)}"
case "$BASE" in https://*) ;; *) echo "BASE debe empezar con https://" >&2; exit 1 ;; esac
ENV=/etc/dentassist/reporte.env
[ -f "$ENV" ] || { echo "No encuentro $ENV: instala primero el aviso de estado." >&2; exit 1; }
grep -q '^BASE=' "$ENV" || printf 'BASE="%s"\n' "$BASE" >> "$ENV"
curl -fsSL "$BASE/servidor/actualizar-reporte.sh" -o /usr/local/bin/dentassist-actualizar-reporte
chmod 755 /usr/local/bin/dentassist-actualizar-reporte
cat > /etc/systemd/system/dentassist-actualizar.service <<'EOF'
[Unit]
Description=DentAssist - actualizar el aviso de estado
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/dentassist-actualizar-reporte
EOF
cat > /etc/systemd/system/dentassist-actualizar.timer <<'EOF'
[Unit]
Description=DentAssist - actualización semanal del aviso de estado

[Timer]
OnCalendar=weekly
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now dentassist-actualizar.timer
echo "Probando la actualización ahora..."
/usr/local/bin/dentassist-actualizar-reporte
echo "Listo. Se actualizará solo una vez por semana."

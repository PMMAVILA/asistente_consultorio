#!/usr/bin/env bash
# DentAssist · instala el aviso de estado del servidor físico (se ejecuta una vez, con sudo).
# El token se pide por teclado y no queda en el historial. La plataforma muestra la orden completa en Configuración → Respaldo → Servidor físico.
#   sudo SUPA_URL=https://xxxx.supabase.co SUPA_KEY=clave-publica BASE=https://tu-sitio bash instalar-reporte.sh [carpeta-de-copias]
# Lee el script antes de ejecutarlo: solo crea /etc/dentassist/reporte.env, /usr/local/bin/dentassist-reportar-estado y un temporizador de systemd.
set -eu
[ "$(id -u)" -eq 0 ] || { echo "Ejecuta con sudo." >&2; exit 1; }
: "${SUPA_URL:?Falta SUPA_URL}" "${SUPA_KEY:?Falta SUPA_KEY}" "${BASE:?Falta BASE (dirección del sitio)}"
BAK="${1:-/srv/respaldos-dentassist}"
command -v curl >/dev/null 2>&1 || { echo "Falta curl: apt install curl" >&2; exit 1; }
read -r -s -p "Pega el token del servidor (no se verá al escribir): " TOKEN; echo
[ "${#TOKEN}" -eq 64 ] || { echo "El token debe tener 64 caracteres." >&2; exit 1; }

mkdir -p /etc/dentassist
( umask 077; printf 'SUPA_URL="%s"\nSUPA_KEY="%s"\nTOKEN="%s"\nBAK_DIR="%s"\nBASE="%s"\n' "$SUPA_URL" "$SUPA_KEY" "$TOKEN" "$BAK" "$BASE" > /etc/dentassist/reporte.env )
chmod 600 /etc/dentassist/reporte.env
curl -fsSL "$BASE/servidor/reportar-estado.sh" -o /usr/local/bin/dentassist-reportar-estado
chmod 755 /usr/local/bin/dentassist-reportar-estado

cat > /etc/systemd/system/dentassist-estado.service <<'EOF'
[Unit]
Description=DentAssist - aviso de estado del servidor
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/dentassist-reportar-estado
EOF
cat > /etc/systemd/system/dentassist-estado.timer <<'EOF'
[Unit]
Description=DentAssist - aviso de estado cada 5 minutos

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min
AccuracySec=30s

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now dentassist-estado.timer
# Actualización semanal automática del propio aviso (con comprobaciones: ver actualizar-reporte.sh).
BASE="$BASE" bash <(curl -fsSL "$BASE/servidor/instalar-actualizacion.sh") || echo "Aviso: no se pudo activar la actualización semanal (se puede hacer después con instalar-actualizacion.sh)."
echo "Probando el primer aviso..."
/usr/local/bin/dentassist-reportar-estado --probar
echo "Listo. Ahora el servidor avisa cada 5 minutos. Revísalo en la plataforma: Configuración → Respaldo → Servidor físico."

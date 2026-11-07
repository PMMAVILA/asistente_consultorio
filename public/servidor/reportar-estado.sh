#!/usr/bin/env bash
# DentAssist · aviso de estado del servidor físico.
# Lee datos del propio equipo (memoria, disco, temperatura, errores de disco, estado de la descarga de copias) y los envía a la plataforma,
# para verlos en Configuración → Respaldo → «Servidor físico». SOLO LEE e informa: no cambia nada en el equipo ni recibe órdenes.
# Se ejecuta cada 5 minutos con un temporizador de systemd (lo instala instalar-reporte.sh).
#   dentassist-reportar-estado            envía el estado
#   dentassist-reportar-estado --ver      muestra lo que enviaría, sin enviarlo
#   dentassist-reportar-estado --probar   envía y muestra el resultado
set -u
ENV_FILE="${ENV_FILE:-/etc/dentassist/reporte.env}"
[ -r "$ENV_FILE" ] && . "$ENV_FILE"
MODO="${1:-}"
BAK="${BAK_DIR:-}"
# Si no se indicó la carpeta de copias (BAK_DIR), se busca en los lugares habituales.
if [ -z "$BAK" ] || [ ! -d "$BAK" ]; then
  for d in /srv/respaldos-dentassist /srv/respaldos /srv/backups /srv/dentassist /srv/copias "$HOME/respaldos"; do [ -d "$d" ] && BAK="$d" && break; done
fi
BAK="${BAK:-/srv/respaldos-dentassist}"

# Texto seguro para JSON: solo letras, números y signos simples.
limpio() { printf '%s' "${1:-}" | sed 's/[^A-Za-z0-9 ._:\/-]//g' | cut -c1-80; }
entero() { case "${1:-}" in ''|*[!0-9]*) echo 0 ;; *) echo "$1" ;; esac; }

UP=$(entero "$(cut -d. -f1 /proc/uptime 2>/dev/null)")
LOAD=$(cut -d' ' -f1 /proc/loadavg 2>/dev/null); LOAD=${LOAD:-0}
MEM_TOTAL=$(entero "$(awk '/^MemTotal:/{print $2}' /proc/meminfo)")
MEM_AVAIL=$(entero "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)")
SWAP_TOTAL=$(entero "$(awk '/^SwapTotal:/{print $2}' /proc/meminfo)")
SWAP_FREE=$(entero "$(awk '/^SwapFree:/{print $2}' /proc/meminfo)")

# Temperatura máxima entre los sensores (grados).
TEMP=0
for f in /sys/class/thermal/thermal_zone*/temp; do
  [ -r "$f" ] || continue
  v=$(entero "$(cat "$f" 2>/dev/null)"); v=$((v / 1000))
  [ "$v" -gt "$TEMP" ] && TEMP=$v
done

# Disco del sistema y carpeta de copias: tamaño total, usado, libre (KB) y porcentaje.
disco() { df -P "$1" 2>/dev/null | awk 'NR==2{gsub("%","",$5); print $2, $3, $4, $5}'; }
read -r R_TOT R_USED R_FREE R_PCT <<EOF
$(disco /)
EOF
if [ -d "$BAK" ]; then read -r B_TOT B_USED B_FREE B_PCT <<EOF
$(disco "$BAK")
EOF
B_DEV=$(limpio "$(findmnt -no SOURCE -T "$BAK" 2>/dev/null)")
else B_TOT=0; B_USED=0; B_FREE=0; B_PCT=0; B_DEV=""; fi
R_TOT=$(entero "${R_TOT:-0}"); R_USED=$(entero "${R_USED:-0}"); R_FREE=$(entero "${R_FREE:-0}"); R_PCT=$(entero "${R_PCT:-0}")
B_TOT=$(entero "${B_TOT:-0}"); B_USED=$(entero "${B_USED:-0}"); B_FREE=$(entero "${B_FREE:-0}"); B_PCT=$(entero "${B_PCT:-0}")

# ¿El sistema quedó en solo lectura? (síntoma de un disco que se desconectó)
if findmnt -no OPTIONS / 2>/dev/null | grep -qE '(^|,)ro(,|$)'; then RO=true; else RO=false; fi
# Errores de disco del último día.
ERR=$(entero "$(journalctl -k --since '24 hours ago' --no-pager 2>/dev/null | grep -ciE 'i/o error|device offline|hard resetting link|usb .*(reset|disconnect)')")
# Temporizador de la descarga de copias: el indicado en COPIAS_TIMER, el de DentAssist, o el primero con nombre de copia/respaldo/rclone.
TIMER_NAME="${COPIAS_TIMER:-}"
if [ -z "$TIMER_NAME" ]; then
  for t in dentassist-copias.timer $(systemctl list-unit-files --type=timer --no-legend 2>/dev/null | awk '{print $1}' | grep -iE 'copias|respald|backup|rclone|traer|-b2' | head -n 5); do
    systemctl cat "$t" >/dev/null 2>&1 && { TIMER_NAME="$t"; break; }
  done
fi
# «no-instalada» si no hay ninguno; si existe, su estado (active / inactive / failed).
if [ -n "$TIMER_NAME" ] && systemctl cat "$TIMER_NAME" >/dev/null 2>&1; then TIMER=$(limpio "$(systemctl is-active "$TIMER_NAME" 2>/dev/null)"); TIMER=${TIMER:-desconocido}; else TIMER="no-instalada"; TIMER_NAME=""; fi
TIMER_NAME=$(limpio "$TIMER_NAME")
HOST=$(limpio "$(hostname)")

# Resultado de la última descarga de copias (lo escribe traer-copias.sh).
RES="$BAK/ultimo-resultado.txt"
campo() { sed -n "s/^$1: *//p" "$RES" 2>/dev/null | head -n 1; }
if [ -r "$RES" ]; then
  B_ESTADO=$(limpio "$(campo 'Estado')"); B_ULT=$(limpio "$(campo 'Última copia')"); B_REV=$(limpio "$(campo 'Fecha de la revisión')")
  B_COPIAS=$(entero "$(campo 'Copias diarias guardadas')"); B_DOCS=$(entero "$(campo 'Documentos de pacientes guardados')")
  BACKUP=$(printf '{"estado":"%s","ultima":"%s","revision":"%s","copias":%s,"docs":%s}' "$B_ESTADO" "$B_ULT" "$B_REV" "$B_COPIAS" "$B_DOCS")
elif [ -d "$BAK" ]; then
  # Sin archivo de resultado (la descarga se hizo con otro programa): se calcula mirando las copias que hay.
  LISTA=$(find "$BAK" -type f -name 'respaldo-*.cifrado.json' -not -path '*/archivos/*' 2>/dev/null)
  B_ULT=$(printf '%s\n' "$LISTA" | sed -n 's#.*/##p' | sort | tail -n 1)
  B_COPIAS=$(printf '%s' "$LISTA" | grep -c . || true); B_COPIAS=$(entero "$B_COPIAS")
  B_DOCS=$(entero "$(find "$BAK" -type f -name '*.cifrado.bin' 2>/dev/null | wc -l)")
  B_ESTADO="FALLO"; B_REV=""
  if [ -n "$B_ULT" ]; then
    F=$(printf '%s' "$B_ULT" | sed -n 's/^respaldo-\([0-9-]\{10\}\).*/\1/p')
    B_REV=$(limpio "$(date -r "$(printf '%s\n' "$LISTA" | grep -F "$B_ULT" | head -n 1)" '+%Y-%m-%d %H:%M:%S' 2>/dev/null)")
    B_ESTADO="OK"
    if [ -n "$F" ]; then H=$(( ( $(date +%s) - $(date -d "$F" +%s 2>/dev/null || echo 0) ) / 3600 )); [ "$H" -gt 26 ] && B_ESTADO="AVISO"; fi
  fi
  BACKUP=$(printf '{"estado":"%s","ultima":"%s","revision":"%s","copias":%s,"docs":%s}' "$B_ESTADO" "$(limpio "$B_ULT")" "$B_REV" "$B_COPIAS" "$B_DOCS")
else
  BACKUP='null'
fi

PAYLOAD=$(printf '{"v":1,"host":"%s","up":%s,"load1":%s,"mem_total":%s,"mem_avail":%s,"swap_total":%s,"swap_free":%s,"temp":%s,"root":{"total":%s,"used":%s,"free":%s,"pct":%s,"ro":%s},"bak":{"dir":"%s","dev":"%s","total":%s,"used":%s,"free":%s,"pct":%s},"disk_errors":%s,"timer":"%s","timer_name":"%s","backup":%s}' \
  "$HOST" "$UP" "$LOAD" "$MEM_TOTAL" "$MEM_AVAIL" "$SWAP_TOTAL" "$SWAP_FREE" "$TEMP" "$R_TOT" "$R_USED" "$R_FREE" "$R_PCT" "$RO" "$(limpio "$BAK")" "$B_DEV" "$B_TOT" "$B_USED" "$B_FREE" "$B_PCT" "$ERR" "$TIMER" "$TIMER_NAME" "$BACKUP")

if [ "$MODO" = "--ver" ]; then echo "$PAYLOAD"; exit 0; fi
: "${SUPA_URL:?Falta SUPA_URL (ver $ENV_FILE)}" "${SUPA_KEY:?Falta SUPA_KEY}" "${TOKEN:?Falta TOKEN}"
RESP=$(curl -sS -m 20 -X POST "$SUPA_URL/rest/v1/rpc/server_report" -H "apikey: $SUPA_KEY" -H "Content-Type: application/json" \
  -d "$(printf '{"p_token":"%s","p_payload":%s}' "$TOKEN" "$PAYLOAD")" 2>&1)
if [ "$RESP" = "true" ]; then
  [ "$MODO" = "--probar" ] && echo "Enviado: la plataforma recibió el estado de este servidor."
  exit 0
fi
echo "No se pudo enviar el estado. Respuesta: $RESP" >&2
[ "$RESP" = "false" ] && echo "El token no es válido o fue quitado en la plataforma." >&2
exit 1

#!/usr/bin/env bash
# DentAssist · actualiza el programa de aviso de estado desde el sitio. Lo ejecuta un temporizador semanal (como root).
# SOLO reemplaza /usr/local/bin/dentassist-reportar-estado y únicamente si el archivo nuevo pasa TODAS estas comprobaciones:
#   viene por https, pesa poco, empieza con #!/usr/bin/env bash, es de DentAssist, no tiene errores de sintaxis y, al ejecutarlo con --ver,
#   devuelve el JSON esperado. Si algo falla se conserva el programa actual (y el anterior queda en .anterior). No toca el token ni la configuración.
#   sudo dentassist-actualizar-reporte        actualiza ahora
set -u
ENV_FILE="${ENV_FILE:-/etc/dentassist/reporte.env}"
[ -r "$ENV_FILE" ] && . "$ENV_FILE"
BASE="${BASE:-}"
DEST="${DEST:-/usr/local/bin/dentassist-reportar-estado}"
fallo() { echo "No se actualizó: $1" >&2; exit 1; }

[ -n "$BASE" ] || fallo "falta BASE en $ENV_FILE"
case "$BASE" in https://*) ;; *) [ "${ALLOW_INSECURE:-}" = 1 ] || fallo "BASE debe empezar con https://" ;; esac
TMP=$(mktemp) || fallo "no se pudo crear un archivo temporal"
trap 'rm -f "$TMP"' EXIT

curl -fsSL -m 30 --max-filesize 200000 "$BASE/servidor/reportar-estado.sh" -o "$TMP" || fallo "no se pudo descargar $BASE/servidor/reportar-estado.sh"
[ -s "$TMP" ] || fallo "el archivo descargado está vacío"
[ "$(head -n 1 "$TMP")" = '#!/usr/bin/env bash' ] || fallo "el archivo no es un programa bash"
grep -q 'DentAssist · aviso de estado' "$TMP" || fallo "el archivo no parece ser el aviso de estado de DentAssist"
bash -n "$TMP" 2>/dev/null || fallo "el archivo tiene errores de sintaxis"
bash "$TMP" --ver 2>/dev/null | grep -q '^{"v":1,' || fallo "el archivo no devuelve el estado esperado al probarlo"

if [ -f "$DEST" ] && cmp -s "$TMP" "$DEST"; then echo "Ya está al día."; exit 0; fi
[ -f "$DEST" ] && cp -p "$DEST" "$DEST.anterior"
install -m 755 "$TMP" "$DEST" || fallo "no se pudo instalar el archivo nuevo"
echo "Actualizado: el aviso de estado quedó con la última versión."

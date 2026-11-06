#!/usr/bin/env bash
# Descarga a este equipo las copias de seguridad cifradas de DentAssist guardadas en Backblaze B2.
#  - Solo AGREGA archivos (rclone copy): nunca borra lo ya descargado, salvo la limpieza opcional CONSERVAR_DIAS.
#  - Los archivos ya vienen cifrados: aquí no se guarda ninguna contraseña.
#  - Deja el resultado en <destino>/ultimo-resultado.txt y el detalle en <destino>/log.txt.
#
# Uso:    ./traer-copias.sh NOMBRE-DEL-BUCKET [DESTINO]
# Opciones por variable de entorno: REMOTO (rclone, por defecto "b2"), CONSERVAR_DIAS (0 = no borrar nada),
#   MAX_HORAS (antigüedad máxima aceptable de la última copia; por defecto 26).
# Salida: 0 = OK o AVISO, 1 = FALLO, 2 = falta rclone.
set -u
BUCKET="${1:?Uso: $0 NOMBRE-DEL-BUCKET [DESTINO]}"
DESTINO="${2:-/srv/respaldos-dentassist}"
REMOTO="${REMOTO:-b2}"
CONSERVAR_DIAS="${CONSERVAR_DIAS:-0}"
MAX_HORAS="${MAX_HORAS:-26}"

command -v rclone >/dev/null 2>&1 || { echo "No se encontró rclone. Instálalo: curl https://rclone.org/install.sh | sudo bash" >&2; exit 2; }
mkdir -p "$DESTINO" || { echo "No puedo crear $DESTINO" >&2; exit 1; }
LOG="$DESTINO/log.txt"; RESUMEN="$DESTINO/ultimo-resultado.txt"
AHORA="$(date '+%Y-%m-%d %H:%M:%S')"

rclone copy "${REMOTO}:${BUCKET}" "$DESTINO" --log-file "$LOG" --log-level INFO --retries 5 --low-level-retries 10 --exclude "log.txt" --exclude "ultimo-resultado.txt"
CODIGO=$?

# Limpieza opcional de copias DIARIAS antiguas (no toca archivos/ ni las copias del día 1 de cada mes).
if [ "$CODIGO" -eq 0 ] && [ "$CONSERVAR_DIAS" -gt 0 ]; then
  find "$DESTINO" -type f -name 'respaldo-*.cifrado.json' -not -path '*/archivos/*' -not -name 'respaldo-*-01.cifrado.json' -mtime +"$CONSERVAR_DIAS" -delete
fi

ULTIMA="$(find "$DESTINO" -type f -name 'respaldo-*.cifrado.json' -not -path '*/archivos/*' -printf '%f\n' 2>/dev/null | sort | tail -n 1)"
N_COPIAS="$(find "$DESTINO" -type f -name 'respaldo-*.cifrado.json' -not -path '*/archivos/*' 2>/dev/null | wc -l | tr -d ' ')"
N_ARCHIVOS="$(find "$DESTINO" -type f -name '*.cifrado.bin' 2>/dev/null | wc -l | tr -d ' ')"
ESTADO="OK"; DETALLE=""
if [ "$CODIGO" -ne 0 ]; then
  ESTADO="FALLO"; DETALLE="rclone terminó con código $CODIGO (revisa log.txt)."
elif [ -z "$ULTIMA" ]; then
  ESTADO="FALLO"; DETALLE="No hay ninguna copia en la carpeta."
else
  FECHA="$(printf '%s' "$ULTIMA" | sed -n 's/^respaldo-\([0-9-]\{10\}\).*/\1/p')"
  if [ -n "$FECHA" ]; then
    HORAS=$(( ( $(date +%s) - $(date -d "$FECHA" +%s) ) / 3600 ))
    if [ "$HORAS" -gt "$MAX_HORAS" ]; then ESTADO="AVISO"; DETALLE="La última copia es del $FECHA: el servidor no está generando copias nuevas."; fi
  fi
fi
{
  echo "Fecha de la revisión: $AHORA"
  echo "Estado: $ESTADO"
  echo "Última copia: ${ULTIMA:-(ninguna)}"
  echo "Copias diarias guardadas: $N_COPIAS"
  echo "Documentos de pacientes guardados: $N_ARCHIVOS"
  [ -n "$DETALLE" ] && echo "$DETALLE"
} | tee "$RESUMEN"
[ "$ESTADO" = "FALLO" ] && exit 1
exit 0

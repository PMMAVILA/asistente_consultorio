#!/usr/bin/env bash
# DentAssist · vigila la red del servidor y la reinicia si se pierde el enlace. Lo ejecuta un temporizador cada 2 minutos (como root).
# Prueba si llega a internet (1.1.1.1 y 8.8.8.8). Tras 3 fallos seguidos (~6 min) reinicia la red; si aun así no vuelve y pasan
# 30 minutos más, hace un único reinicio de la laptop (como máximo 1 vez cada 6 horas). No toca copias ni datos.
set -u
STATE="${STATE_DIR:-/var/lib/dentassist}"; mkdir -p "$STATE"
FAILS="$STATE/red-fallos"; REST="$STATE/red-reinicio-red"; REBOOT="$STATE/red-reinicio-equipo"
log() { logger -t dentassist-red "$*"; echo "$*"; }
hay_red() { ping -c1 -W3 1.1.1.1 >/dev/null 2>&1 || ping -c1 -W3 8.8.8.8 >/dev/null 2>&1; }

if hay_red; then rm -f "$FAILS" "$REST"; exit 0; fi
n=$(( $(cat "$FAILS" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAILS"
[ "$n" -ge 3 ] || exit 0

now=$(date +%s)
last=$(cat "$REST" 2>/dev/null || echo 0)
if [ $((now - last)) -ge 600 ]; then
  log "Sin internet ($n comprobaciones): reiniciando la red"
  echo "$now" > "$REST"
  if systemctl is-active --quiet NetworkManager; then
    systemctl restart NetworkManager
  elif systemctl is-active --quiet systemd-networkd; then
    systemctl restart systemd-networkd
  fi
fi

# Último recurso: la red sigue caída tras ~30 min (≥15 comprobaciones). Un reinicio de la laptop, máximo cada 6 h.
if [ "$n" -ge 15 ]; then
  lr=$(cat "$REBOOT" 2>/dev/null || echo 0)
  if [ $((now - lr)) -ge 21600 ]; then
    echo "$now" > "$REBOOT"; rm -f "$FAILS"
    log "Sin internet por más de 30 minutos: reiniciando el equipo"
    systemctl reboot
  fi
fi

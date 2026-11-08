# Laptop como tercera copia de seguridad (y servidor para otros proyectos)

Este documento sirve para dos cosas: que una persona siga los pasos, y que **Claude Code instalado en la laptop** sepa qué hacer sin
necesitar la conversación anterior. Los pasos principales son para Windows; **si la laptop va a usar Linux (Ubuntu Server), ver la sección «Variante Linux»** al final.

## Objetivo
Tener una copia de las copias de seguridad de DentAssist **en un equipo propio**, además de Supabase y Backblaze (regla 3-2-1).
La clínica sigue funcionando solo con Supabase y Vercel: la laptop **no** es parte del sistema en vivo. Si se apaga, la clínica no lo nota.

## Qué se descarga y por qué es seguro
- Cada noche (03:00 hora de Lima) Supabase sube a Backblaze B2 un respaldo cifrado de todos los datos
  (`<clinica>/respaldo-AAAA-MM-DD.cifrado.json`) y los documentos de pacientes cifrados (`<clinica>/archivos/<id>.cifrado.bin`).
- La laptop descarga esos archivos **tal cual, ya cifrados**. No guarda contraseñas. Quien robe el disco no puede leerlos sin la clave de cifrado.
- Solo se agregan archivos; nunca se borra lo ya descargado (salvo la limpieza opcional `-ConservarDias`).

## Reglas de seguridad (obligatorias)
1. La llave de Backblaze de la laptop debe ser **solo lectura** y limitada a un bucket. Nunca uses la de escritura (esa es de Supabase).
2. **No pegues llaves ni contraseñas en el chat ni en archivos del repositorio.** rclone las guarda en su propia configuración local;
   la clave de cifrado de las copias (`BACKUP_PASSPHRASE`) no debe guardarse en esta laptop (gestor de contraseñas + papel).
3. No abrir puertos del router. Para publicar otros proyectos: Cloudflare Tunnel. Para entrar a distancia: Tailscale. Nada de RDP/SSH directo a internet.
4. Activar BitLocker en el disco de respaldos.
5. Claude Code en la laptop: modo normal (que pida permiso), limitado a la carpeta del proyecto y a la carpeta de respaldos. No usar el modo que aprueba todo.

## Pasos (una persona o Claude Code, en este orden)
1. **Preparar el disco.** Carpeta de destino, por ejemplo `D:\respaldos-dentassist`. Activar BitLocker en esa unidad.
2. **Llave de Backblaze de solo lectura** (lo hace la persona en la web de Backblaze): *Application Keys → Add a New Application Key*,
   limitada al bucket, *Read Only*. Copiar el *keyID* y la *applicationKey* (se muestran una sola vez).
3. **Instalar rclone:** `winget install Rclone.Rclone` (cerrar y abrir PowerShell después).
4. **Configurar rclone** (la persona escribe las llaves; Claude no debe verlas): `rclone config` → `n` → nombre `b2` → tipo `b2` →
   pegar keyID y applicationKey → dejar el resto por defecto.
5. **Probar:** `rclone ls b2:NOMBRE-DEL-BUCKET` debe listar `.../respaldo-AAAA-MM-DD.cifrado.json`.
6. **Primera descarga a mano:**
   `powershell -ExecutionPolicy Bypass -File scripts\windows\traer-copias.ps1 -Bucket NOMBRE-DEL-BUCKET`
   Debe terminar con `Estado: OK` y crear `ultimo-resultado.txt` en la carpeta de destino.
7. **Programarla cada día** (PowerShell como administrador):
   `powershell -ExecutionPolicy Bypass -File scripts\windows\registrar-tarea.ps1 -Bucket NOMBRE-DEL-BUCKET`
   Crea la tarea "DentAssist - traer copias de seguridad" a las 04:00; si el equipo estaba apagado, corre al encenderse.
   Probarla: `Start-ScheduledTask -TaskName "DentAssist - traer copias de seguridad"` y revisar `ultimo-resultado.txt`.
8. **Guardar la clave de cifrado de las copias** en dos lugares independientes (gestor de contraseñas y papel). Es lo único que no se puede reponer.

## Ver el estado del servidor en la plataforma
En Configuración → Respaldo → **«Servidor físico (laptop)»** el administrador ve si la laptop está encendida y cómo está (memoria, temperatura,
espacio, errores de disco, si la descarga de copias salió bien). La laptop **avisa cada 5 minutos hacia afuera**; no se abre ningún puerto.
1. En esa pantalla pulsar **Conectar un servidor**: muestra un token (una sola vez) y las órdenes de instalación.
2. En el servidor, por SSH: descargar `instalar-reporte.sh`, leerlo con `less`, y ejecutarlo con `sudo` (pide el token por teclado).
3. Los archivos están en `public/servidor/` (`reportar-estado.sh` envía el estado; `instalar-reporte.sh` lo instala con un temporizador de systemd).
4. Estados: **En línea** (aviso en los últimos 12 min), **Sin señal** (hasta 1 h: puede estar reiniciando o sin internet), **Caído** (más de 1 h). Rojo si el disco quedó en solo lectura, hay errores de disco o la descarga de copias falló.
**Actualización automática del aviso.** Cada semana el servidor descarga la última versión de `reportar-estado.sh` (programa `dentassist-actualizar-reporte`, temporizador `dentassist-actualizar.timer`).
Solo la instala si pasa todas las comprobaciones (https, tamaño, es bash, es de DentAssist, sin errores de sintaxis y devuelve el JSON esperado); si algo falla conserva la versión actual, y la anterior queda en `dentassist-reportar-estado.anterior`.
Para activarla en un servidor que ya tenía el aviso: `curl -fsSL https://TU-SITIO/servidor/instalar-actualizacion.sh -o instalar-actualizacion.sh`, leerlo con `less` y `sudo BASE=https://TU-SITIO bash instalar-actualizacion.sh`.
Las instalaciones nuevas (`instalar-reporte.sh`) ya la activan solas. Actualizar a mano: `sudo dentassist-actualizar-reporte`. Ver cuándo corre: `systemctl list-timers dentassist-actualizar.timer`.
Aviso de seguridad: el aviso corre como root y se descarga del propio sitio de la plataforma; quien controle ese sitio podría cambiar lo que se ejecuta en la laptop. Si eso preocupa, desactivar con `sudo systemctl disable --now dentassist-actualizar.timer`.

Comprobar a mano en el servidor: `sudo dentassist-reportar-estado --ver` (muestra lo que enviaría) o `--probar` (envía y confirma).

## Qué revisar y cuándo
- **Cada semana:** abrir `ultimo-resultado.txt`. Debe decir `Estado: OK`. `AVISO` significa que el servidor dejó de generar copias nuevas
  (revisar Configuración → Respaldo en la plataforma); `FALLO`, que la descarga falló (ver `log.txt`).
- **Cada mes (prueba de restauración):**
  1. Abrir la copia más reciente: `node scripts/descifrar-respaldo.mjs <respaldo.cifrado.json> salida.json` (pide la clave de cifrado) y comprobar que contiene pacientes e historia clínica.
  2. Un documento: `node scripts/descifrar-archivo.mjs D:\respaldos-dentassist\<clinica>\archivos <carpeta-de-salida>` y abrir una radiografía.
  3. Opcional: en la plataforma, Configuración → Respaldo → *Restaurar desde un respaldo*, solo con "Revisar" (simulación; no escribe nada).

## Si algo se pierde
- **Contraseña de la cuenta de Backblaze:** recuperación por correo (y códigos de recuperación del 2FA).
- **Llave de aplicación:** crear otra en Backblaze y actualizar `B2_KEY_ID` y `B2_APP_KEY` en Supabase → Edge Functions → Secrets. Los archivos no se pierden.
- **Clave de cifrado (`BACKUP_PASSPHRASE`):** sin ella las copias existentes no se abren. Crear una nueva, **guardarla primero**, cambiarla en Supabase
  (Edge Functions → Secrets) y ejecutar una copia nueva. Los datos reales siguen en Supabase.

## Parte 2: la laptop como servidor para otros proyectos
- **¿Linux?** No hace falta para lo anterior. Empezar con Windows + **WSL2** (`wsl --install`, Ubuntu): cubre Node, Docker y bases de datos.
  Ubuntu Server solo si la laptop pasa a ser exclusivamente servidor (decidirlo después; no instalar doble sistema).
- **Ajustes de la laptop siempre encendida:** plan de energía "Nunca suspender" y tapa cerrada = "No hacer nada"; BIOS "encender al volver la luz";
  actualizaciones de Windows fuera de horario; ventilación; si va a estar siempre enchufada, considerar retirar la batería.
- **Publicar un proyecto:** Cloudflare Tunnel (gratis, sin abrir puertos). **Acceso privado:** Tailscale.
- **Nunca** poner en la laptop algo de lo que dependa la clínica en vivo, ni datos de salud en claro.

## Notas para Claude Code en la laptop
- Los scripts de `scripts/windows/` no se probaron en Windows al escribirlos. Si algún comando falla, leer el error y corregirlo en el script (y avisar qué cambió).
- Antes de ejecutar comandos que cambian el sistema (instalar, registrar tareas, activar BitLocker), explicar qué hacen y esperar el permiso.
- No leer ni mostrar `rclone.conf`, y no pedir llaves por el chat: la persona las escribe en la ventana del comando.

## Variante Linux (Ubuntu Server 24.04 LTS)
Equipo de referencia: Intel i5-8300H (4 núcleos), GTX 1050, 8 GB de RAM, disco de 1 TB.

**Qué esperar del equipo**
- Sobra para un servidor casero con varios proyectos livianos: Ubuntu Server en reposo usa ~0.5 GB de RAM; cada app Node/Next ronda 150–300 MB. Con 8 GB caben unos 5–8 proyectos pequeños y una base de datos chica. Crear 4 GB de swap.
- **Disco duro (HDD):** es lento para el sistema y las bases de datos (arranque y consultas). Si tiene espacio para uno, un **SSD SATA de 240–480 GB** para el sistema es la mejora más útil y barata. El HDD queda bien para las copias.
- **Las copias no deben estar en el mismo disco que el sistema:** usar el disco externo de 1 TB para `/srv/respaldos-dentassist`. Si se rompe el disco de la laptop, las copias siguen vivas.
- **GTX 1050:** no hace falta para nada de esto. No instalar controladores NVIDIA al principio (menos consumo y calor). Más adelante sirve para tareas puntuales, con poca memoria de video.
- Consumo en reposo: unos 10–20 W.

**Instalación (una sola vez)**
1. Respaldar todo lo importante de la laptop: instalar Linux **borra Windows**. Ubuntu Server no trae modo de prueba (solo instala); si se quiere probar el equipo antes, usar el USB de Ubuntu Desktop en «Probar Ubuntu». Con el cable Ethernet no hay problema de WiFi.
2. Descargar Ubuntu Server 24.04 LTS, crear el USB (Rufus o balenaEtcher) y arrancar desde él (F12/F2/Esc al encender).
3. En el instalador: red por **cable Ethernet** (más estable que WiFi), usar el disco completo, **activar OpenSSH server**, sin paquetes extra.
4. Al terminar: `sudo apt update && sudo apt full-upgrade -y`, `sudo timedatectl set-timezone America/Lima`.
5. Tapa cerrada sin suspender: en `/etc/systemd/logind.conf` poner `HandleLidSwitch=ignore` y `HandleLidSwitchExternalPower=ignore`, y `sudo systemctl restart systemd-logind`.
6. BIOS: «encender al volver la luz» (AC power recovery) y arranque desde el disco.
7. Seguridad básica: `sudo apt install -y ufw unattended-upgrades`, `sudo ufw allow OpenSSH && sudo ufw enable`, SSH solo con llave (desactivar contraseña en `/etc/ssh/sshd_config`), y acceso desde fuera solo con **Tailscale** (`curl -fsSL https://tailscale.com/install.sh | sh`). No abrir puertos del router. Para publicar proyectos: Cloudflare Tunnel.
8. Cifrado de disco: cifrar solo el disco de copias (LUKS) o dejarlo sin cifrar —las copias ya van cifradas—. No cifrar el disco del sistema: tras un corte de luz el servidor no volvería a arrancar sin que alguien escriba la clave.
9. Disco externo de copias: formatear en ext4 y montarlo en `/srv/respaldos-dentassist` (con una línea en `/etc/fstab` usando el UUID y la opción `nofail`).
10. Herramientas: `curl https://rclone.org/install.sh | sudo bash`; Docker: `sudo apt install -y docker.io docker-compose-v2` (y `sudo usermod -aG docker $USER`); Node: con `nvm` o el repositorio oficial.

**Copias de DentAssist en Linux**
1. Crear la llave de Backblaze de solo lectura (ver «Pasos», punto 2) y configurar rclone con ese usuario: `rclone config` → remoto `b2`, tipo `b2`.
2. Probar: `rclone ls b2:NOMBRE-DEL-BUCKET`.
3. Primera descarga a mano: `scripts/linux/traer-copias.sh NOMBRE-DEL-BUCKET /srv/respaldos-dentassist` (debe terminar con `Estado: OK`).
4. Programarla cada día a las 04:00 (con recuperación si el equipo estaba apagado): `sudo scripts/linux/instalar-timer.sh NOMBRE-DEL-BUCKET /srv/respaldos-dentassist`.
5. Ver el resultado: `cat /srv/respaldos-dentassist/ultimo-resultado.txt` y `systemctl list-timers dentassist-copias.timer`.
6. Las reglas de seguridad, la revisión semanal y la prueba mensual de restauración de esta guía valen igual en Linux
   (usar `node scripts/descifrar-respaldo.mjs` y `node scripts/descifrar-archivo.mjs`).

Claude Code también se puede instalar en el servidor Linux y usarse por SSH desde otro equipo, con las mismas precauciones (modo normal, sin llaves en el chat).

### Si se usa Debian 13 en vez de Ubuntu Server
Todo lo anterior vale igual (los scripts son bash + systemd y funcionan en Debian). Diferencias:
- **Descarga:** imagen «netinst» de `debian.org` (≈700 MB; necesita el cable de red durante la instalación). En Rufus, si pregunta, usar «modo imagen ISO»; si no arranca, repetir con «modo DD».
- **Instalador:** elegir «Install» (texto). Dejar **vacía** la contraseña de root para que el usuario normal quede con `sudo`. En la selección de software **desmarcar** el entorno de escritorio y GNOME, y **marcar** «SSH server» y «standard system utilities».
- **Si `sudo` no existe** (se puso contraseña de root): `su -` y luego `apt install sudo && usermod -aG sudo TU_USUARIO`.
- **Docker:** `sudo apt install -y docker.io docker-compose` (o el repositorio oficial de Docker para Debian). `ufw`, `unattended-upgrades`, `rclone`, Tailscale y Cloudflare Tunnel se instalan igual.

## Vigilante de red y alerta de silencio
- **Vigilante de red** (`vigilar-red.sh`, timer cada 2 min): si no hay internet en 3 comprobaciones (~6 min) reinicia NetworkManager/systemd-networkd (como mucho cada 10 min); si pasan ~30 min sin red, reinicia la laptop (máximo 1 vez cada 6 h). Log: `journalctl -t dentassist-red`.
  Instalar: `curl -fsSL https://www.dentalmavila.app/servidor/instalar-vigilante-red.sh | sudo BASE=https://www.dentalmavila.app bash`
- **Alerta en Inicio**: el administrador ve un aviso si el servidor lleva más de 15 min sin reportar.

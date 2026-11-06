# Laptop como tercera copia de seguridad (y servidor para otros proyectos)

Este documento sirve para dos cosas: que una persona siga los pasos, y que **Claude Code instalado en la laptop** sepa qué hacer sin
necesitar la conversación anterior. Está escrito para Windows.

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

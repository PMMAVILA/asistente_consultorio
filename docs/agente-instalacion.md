# Agente de Windows de DentAssist — instalación y actualizaciones

## Generar el instalador (en una PC con Windows, una sola vez por versión)
1. Instalar Node 20+ desde nodejs.org.
2. En la carpeta `agent/` del proyecto: `npm install` y luego `npm run dist`.
3. Resultado en `agent/dist/`: `DentAssist Agente Setup X.Y.Z.exe`, `latest.yml` y `*.blockmap`.

> No se puede generar desde Linux/la sesión en la nube: el empaquetado de NSIS necesita ejecutar Windows (wine falla en el entorno). Se verificó que el empaquetado de la aplicación sí funciona (carpeta `win-unpacked` con Electron 45 y `electron-updater` incluidos).

## Instalar en una PC de la clínica
1. Copiar `DentAssist Agente Setup X.Y.Z.exe` y ejecutarlo. Windows mostrará **SmartScreen** ("Windows protegió su PC"): *Más información → Ejecutar de todos modos* (el instalador no está firmado).
2. Se instala por usuario (no pide administrador), arranca solo y deja un ícono en la bandeja (verde = con internet, rojo = sin internet).
3. Abrir DentAssist **desde el ícono de la bandeja** (usa `http://localhost:4010`), iniciar sesión con contraseña **con internet** y dejar unos minutos para que se copien pantallas, datos y archivos.
4. Probar: desconectar el internet, recargar → debe abrir y mostrar el aviso de modo sin conexión.

## Actualizaciones automáticas
El agente busca versiones al iniciar y cada 4 horas (solo con internet) en:
`https://wqfcatarukeobrxgokbx.supabase.co/storage/v1/object/public/agent-updates/`

Para publicar una versión nueva: subir a ese bucket público `agent-updates` los tres archivos de `agent/dist/` (el `.exe`, `latest.yml` y `.blockmap`) y subir el número de `version` en `agent/package.json` antes de generarla. Los equipos la descargan solos y se instala al cerrar el agente o reiniciar.

**Pendiente de decidir/crear**: el bucket `agent-updates` (público, solo lectura) no existe todavía en Supabase. Mientras no exista, el agente funciona igual; solo no se actualiza solo.

## Desinstalar
Configuración de Windows → Aplicaciones → "DentAssist Agente". Los datos guardados (`%APPDATA%\DentAssist Agente`) se conservan; borrar esa carpeta para eliminarlos.

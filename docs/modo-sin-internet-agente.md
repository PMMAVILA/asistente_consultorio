# Modo sin internet con agente de Windows — diseño (borrador para revisión)

Estado: **borrador, sin código**. Reemplaza el enfoque "solo navegador" (etapas 1–4) como solución de fondo; esas etapas se reutilizan.

## Contexto y restricciones
- Clínica con **máximo 3 PCs**, todas en la misma red local.
- La laptop servidor (respaldos) está en **otra ciudad**: no sirve de servidor local.
- Los datos viven en Supabase (nube). La web es Next.js en Vercel.
- Debe funcionar aunque la PC se encienda **sin internet** y aunque el navegador esté limpio.

## Idea
Un **agente instalado en cada PC** (Windows 10/11, arranca con Windows, ícono en bandeja):

1. **Sincroniza** los datos al disco en cortes (cada ~5 min, al volver la conexión y al cerrar sesión).
2. **Sondea** internet cada pocos segundos (ping real, no `navigator.onLine`).
3. Al perder la conexión: **notificación de Windows** "Sin internet: trabaja en modo offline" con botón *Abrir DentAssist (sin conexión)*. Al volver: sube lo pendiente y avisa.
4. **Sirve la app en `http://localhost:4010`** (proxy con caché de la web: con internet reenvía a www.dentalmavila.app y guarda; sin internet responde desde el disco).
5. Guarda **snapshots y cola de escrituras en disco** (SQLite), no en el navegador. Sobrevive a limpiar caché.

## Reutiliza lo ya hecho
`offline.ts` (KV, snapshots), `queue.ts` (cola, coalescencia, reintento por registro), `PendingTag`, `OfflineBanner`. Cambia solo el respaldo del KV: de IndexedDB a una API local del agente (`/agent/kv`).

## Componentes
| Pieza | Tecnología propuesta | Nota |
|---|---|---|
| Agente | Electron (bandeja, notificaciones, autoarranque) | Trae Node propio; instalador con electron-builder |
| Datos locales | SQLite (better-sqlite3) en `%APPDATA%\DentAssist` | Cifrado de disco: no por ahora (equipos de la clínica) |
| Proxy/caché | Servidor HTTP local en el agente | Solo 127.0.0.1 |
| Sondeo | `GET /api/ping` (ya existe) + Supabase | Cada 10–15 s |
| Autenticación offline | Verificación de contraseña guardada al primer login con internet | Solo usuarios que ya entraron en esa PC |
| Actualización | El agente se autoactualiza (electron-updater) | Requiere publicar releases |

## Reglas de datos (con 3 PCs aisladas sin internet)
- Cada PC trabaja con su copia. **No se ven entre sí** hasta recuperar internet.
- Conflicto en el mismo registro: gana el último en sincronizar (como hoy). Se registra el descartado.
- Solo se pueden escribir offline: notas, cobros, planes, agenda, bandeja de salida (lista actual `OFFLINE_WRITABLE`).
- **Comprobantes electrónicos**: quedan "pendiente de emitir" y se emiten al sincronizar. Numeración interna: bloques de recibos reservados por PC (ya existe, bloques de 15).
- **Documentos de pacientes (Backblaze)**: solo con internet (supuesto abierto, ver preguntas).

## Etapas propuestas
1. **Agente mínimo**: arranca con Windows, bandeja, sondeo, notificación de caída/retorno. Sin servir la app aún.
2. **Servidor local con caché**: abre la app en `localhost:4010` sin internet.
3. **Almacenamiento en disco**: KV del agente + migrar snapshots/cola desde el navegador.
4. **Login offline** y cierre de sesión seguro.
5. **Instalador y autoactualización**.
6. (Opcional) **Réplica entre las 3 PCs por la red local** cuando no hay internet: como están en la misma LAN, los agentes pueden intercambiar cambios entre sí y las PCs se verían. Es la etapa más compleja; decidir después de usar las anteriores.

## Riesgos
- Primera instalación y cada PC nueva requieren internet una vez.
- Permisos de Windows (firewall, SmartScreen sin firma de código): el instalador sin firmar muestra advertencias. Firma de código cuesta dinero.
- Pruebas reales en las PCs de la clínica las hace el usuario; aquí solo se prueba con simulación.
- Si dos PCs emiten cobros sin internet, la reconciliación ocurre al sincronizar.

## Decisiones del usuario
1. Las 3 PCs usan **Windows 10 y 11** (el instalador debe soportar ambos).
2. Los **documentos de pacientes sí deben verse sin internet**: el agente copia archivos al disco de cada PC (política de qué copiar pendiente según volumen) y los archivos nuevos subidos offline van en cola hacia Backblaze.
3. Etapa 6 (réplica entre PCs): **pendiente de decidir**; recomendación: construir 1–5 y evaluar tras usarlas.
4. **Instalador sin firma de código aceptado** (aviso de SmartScreen).

## Preguntas abiertas
- Volumen real de documentos (GB y cantidad) para decidir: copiar todo vs. solo pacientes con cita próxima + últimos abiertos.
- ¿Etapa 6 desde el inicio o después?

## Avance
- **Etapa 1 (agente mínimo) escrita**: carpeta `agent/` (Electron): bandeja con ícono verde/rojo, arranque con Windows, sondeo de `/api/ping` cada 10 s (2 fallos seguidos = sin internet), notificación de caída y de regreso. Lógica probada con `npm test` en `agent/` (4 pruebas). **Falta probar en Windows real** (`npm install && npm start` dentro de `agent/`; `npm run dist` genera el instalador).
- Volumen de documentos hoy: 6 archivos (~4 MB, clínica de prueba).
- **Etapa 2 (servidor local con caché) escrita**: `agent/src/proxy.js` + `cache.js`. Escucha solo en `127.0.0.1:4010` (rechaza otros Host), reenvía a www.dentalmavila.app con internet y guarda en disco (`web-cache`); sin internet responde del disco. Escrituras y `/api/*` exigen internet. Calienta las pantallas de `nav.ts` al iniciar, al volver el internet y cada 30 min. El menú y la notificación abren `http://localhost:4010/intranet`. Probado con web simulada (8 pruebas) y contra la web real: Inicio, Agenda y Finanzas abren desde disco. **Falta**: que los datos (no solo la pantalla) vivan en el agente (etapa 3) y probar en Windows.
- **Etapa 3 (datos y archivos en el disco del agente) escrita**: el agente expone `/agent/kv` y `/agent/blob` (solo con cabecera propia y mismo origen; los archivos se guardan con escritura atómica). En la web, `src/lib/backend/agent.ts`: si la página se sirve desde `localhost` y el agente responde, `defaultKV` usa el disco del agente (copia de datos, cola de cambios) y pasa lo que hubiera en IndexedDB; si no, sigue con IndexedDB. Los archivos de pacientes se copian al disco tras cada recarga de datos (`file-prefetch.ts`, hasta 300 MB por pasada, más recientes primero) y `loadFileBlob` usa esa copia sin conexión. Probado: 3 pruebas nuevas de la web, 1 del agente, y en navegador real con la web "caída" las pantallas abren desde el agente sin errores. **Falta**: probar con sesión real de Supabase y en Windows; subir archivos nuevos sin conexión (cola de archivos); borrar del disco archivos eliminados.
- **Etapa 4 (inicio de sesión sin internet) escrita**. Hallazgo: el token de Supabase caduca a la hora y, sin internet, `getSession()` devuelve "sin sesión" → se mostraba el login y se **borraba la copia**. Corregido: (1) al iniciar sesión con contraseña y con internet se guarda en el equipo solo una huella PBKDF2-SHA256 con sal (`offline-auth.ts`, clave `auth:<correo>`), nunca la contraseña; (2) sin internet, el login valida contra esa huella y abre la copia local (`signInOffline`); (3) al volver el internet se inicia sesión de verdad con las credenciales guardadas solo en memoria y se envía la cola; si se recargó la página, se entra normal y la cola se envía igual; (4) con el agente, cerrar sesión **no borra** la copia (equipos de la clínica); sin agente sí. Limitaciones: cada usuario debe iniciar sesión con contraseña una vez con internet tras esta actualización; quien entra con Google no tiene entrada sin internet; hay una sola copia por equipo (si entra otro usuario sin copia, ve "sin copia guardada"). **Sin probar con sesión real de Supabase.**
- **Etapa 5 (instalador y autoactualización) preparada**: `electron-builder` (NSIS, por usuario, sin administrador) y `electron-updater` con publicación en el bucket público `agent-updates` de Supabase (aún no creado). Electron 45.7 / electron-builder 26.18 / electron-updater 6.8 (el `npm audit` restante es de herramientas de empaquetado, no se distribuyen). El instalador `.exe` **no se pudo generar en la nube** (NSIS necesita Windows); se verificó el empaquetado hasta `win-unpacked`. Guía en `docs/agente-instalacion.md`.
- **Comprobantes SUNAT sin internet (hecho en la rama de facturación)**: en la cita, sin internet el botón dice «Guardar boleta / factura para emitir al volver el internet»; también se guarda si la red se corta al enviar. Quedan en el equipo (disco del agente; claves `e:`, sobreviven al cierre de sesión) como «pendiente de emitir», visibles en la cita (con Cancelar) y en el aviso superior. Al volver el internet (y cada 30 s) se emiten del más antiguo al más reciente, **con la fecha y hora originales del cobro si no pasaron más de 3 días** (`src/lib/sunat/dates.ts`); pasado ese plazo se emite con la fecha de hoy. Si el servidor responde que la cita ya tiene comprobante, se descarta; si SUNAT/servidor lo rechaza, queda marcado con el motivo y botón Reintentar, sin frenar a los demás. Anular (nota de crédito) exige internet. Pruebas: `pending-core.test.ts`, `dates.test.ts`. **A confirmar con la contadora**: plazo de emisión diferida (se usó 3 días) y que la numeración no siga el orden de las fechas. Sin probar con SUNAT real.
- **Aviso de conflictos (hecho)**: al enviar lo hecho sin conexión, si otra persona cambió en el servidor los mismos registros desde el mismo punto de partida (`conflictIds`), gana lo último enviado (como antes) pero se guarda una copia de lo reemplazado en el equipo (claves `x:`, con id y registro) y el aviso superior lo dice, con «Entendido» para borrarlas. Cubre notas, cobros, agenda y mensajes; los planes (sin `id` por registro) no.
- **Archivos de pacientes sin internet (hecho, requiere el agente)**: el archivo se guarda en el disco del agente con la ruta definitiva y queda en cola (`f:`); el registro del archivo viaja en la cola de cambios (`files` ahora es escribible sin conexión) y se ve y abre de inmediato desde esa copia. Al volver el internet, primero se suben los archivos y después los registros. Sin agente, sin internet se sigue rechazando con un mensaje claro. Pruebas: `file-upload.test.ts`, `queue.test.ts` (conflictos).
- Pendiente real del modo sin internet: probarlo todo con sesión real y dos equipos; borrar del disco los archivos eliminados; planes sin detección de conflictos.

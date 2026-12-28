# Pendientes de DentAssist

Lista viva. Marcar con `[x]` lo terminado. Última actualización: 6 de noviembre de 2026.

## Nuevos (pedidos por el dueño)

- [ ] **Plataforma SaaS (27 dic):** panel `/plataforma`, planes, licencias, límites y cobro manual hechos en la rama (ver `docs/plataforma.md`).
  Falta: aplicar la migración `20261227100000_plataforma_saas.sql` en producción, registrar al administrador de la plataforma,
  volver a desplegar `invite-staff`, comprar/configurar el dominio de la plataforma (`*.dominio` en Vercel + `NEXT_PUBLIC_PLATFORM_DOMAIN`)
  y probar un alta real de punta a punta. Siguiente etapa: pasarela de pago y avisos de vencimiento por correo.

- [ ] **Modo sin internet (corte de conexión).** La clínica debe poder seguir trabajando si se cae el internet.
  - Alcance mínimo a acordar antes de construir: ver la agenda del día y las fichas de los pacientes ya abiertos, registrar notas de historia clínica, registrar cobros y entregar comprobantes.
  - Ideas de diseño: aplicación instalable (PWA) con la interfaz guardada en el dispositivo; copia local (IndexedDB) de agenda, pacientes, planes y cobros; cola de cambios que se sincroniza al volver la conexión; correlativos de comprobantes reservados por adelantado (ya existe `reserve_receipt_numbers_v2`); aviso visible "sin conexión" y "cambios por enviar".
  - Riesgos a resolver: dos personas editando lo mismo sin conexión (reglas de conflicto), datos de salud guardados en el dispositivo (cifrado local y cierre de sesión), citas web que entran mientras tanto.
  - **Avance (10 dic, rama de trabajo, sin desplegar):** etapas 1 y 2 hechas. (1) El service worker guarda las pantallas de la intranet y la app abre sin internet. (2) Se guarda en el equipo (IndexedDB) la última copia de los datos y, sin conexión, la app abre con ella en **solo consulta**, con aviso fijo «Sin conexión»; los cambios se deshacen con un aviso (no se pierden en silencio). La conexión se detecta con una prueba real a `/api/ping` (no solo `navigator.onLine`, que sigue en «conectado» si solo cae el internet del router). La copia se borra al cerrar sesión. Decisiones del dueño: equipos exclusivos de la clínica (sin cifrado local por ahora); comprobante electrónico sin internet = «pendiente de emitir» y se regulariza al sincronizar.
  - **Etapa 3 (10 dic):** escritura sin internet para notas clínicas y cobros (stores `notes`, `payments`, `plans`, `agenda`, `outbox`; el resto sigue en solo consulta). Los cambios se guardan en el equipo (IndexedDB, `q:*`) como «estado de partida + último estado» por store y, al volver la conexión, se envía la diferencia **antes** de recargar desde el servidor (así no se pisan). Reenviar es seguro (upserts por id). Regla de conflicto: gana lo último que se envía por registro; lo que el servidor rechaza (p. ej. número de comprobante ya usado, horario ocupado) queda marcado, con «Reintentar» / «Descartar» en el aviso. La cola sobrevive al cierre de sesión; al cerrar sesión con conexión se envía primero. Se reservan 15 números de comprobante por adelantado (antes 5) para cubrir cobros durante un corte; sin números reservados se usa el siguiente local (riesgo de repetir entre equipos: lo detecta el servidor al enviar).
  - **Etapa 4 (10 dic):** cada registro hecho sin conexión se marca en pantalla (`PendingTag`: «Pendiente de enviar» / «No se pudo enviar») en notas de la historia, citas de la agenda y cobros de Finanzas. Reintento automático cada 30 s mientras haya conexión y cambios por enviar. Si el servidor rechaza algo en una lista (cobros, citas, mensajes), se prueba registro por registro: los buenos se envían y solo el rechazado queda marcado (p. ej. una cita en un horario que tomó una reserva web mientras tanto; las reservas web llegan al recargar desde el servidor). Lo rechazado espera «Reintentar» o «Descartar» del aviso.
  - **Falta:** pruebas con sesión real (corte con la app abierta, cobrar, volver el internet) y con dos equipos a la vez; emisión SUNAT diferida (al fusionar esa rama).
- [ ] **Respaldo manual con archivos** (botón «Descargar respaldo con archivos»): un `.zip` con el JSON de datos y una carpeta `archivos/` con los documentos de pacientes (opcionalmente cifrados). No meter los archivos dentro del JSON (pesa +33 %, congela el navegador y rompe la restauración).
- [ ] **Restaurar archivos** desde un respaldo (subirlos de vuelta al almacenamiento privado). Hoy «Restaurar» solo recupera datos.
- Decidido (7 de noviembre): los **medios del sitio** (fotos y videos de la web) **no se respaldan**; no son necesarios. La copia nocturna lleva solo los datos y los documentos de pacientes.

## Alta prioridad

- [ ] Probar de punta a punta un **documento real de paciente**: subir → comprobar que aparece en `archivos/` de Backblaze al día siguiente → descargarlo a la laptop → abrirlo con `scripts/descifrar-archivo.mjs`. (La copia de archivos está desplegada pero nunca se probó con un archivo real.)
- [x] **Laptop servidor (Debian):** configurar rclone con llave de Backblaze de **solo lectura**, programar la descarga diaria (04:00) y comprobar `ultimo-resultado.txt`. Ver `docs/servidor-laptop.md`.
- [ ] Confirmar que el **disco externo** de la laptop aguanta horas sin errores (`usbcore.autosuspend=-1` ya aplicado). Si vuelve a caerse, pasar la instalación al SSD interno.
- [ ] Guardar la **clave de cifrado de las copias** (`BACKUP_PASSPHRASE`) en un gestor de contraseñas y en papel.
- [x] **Conectar la laptop a «Servidor físico»** (Configuración → Respaldo): instalar el aviso de estado con `instalar-reporte.sh` (ver `docs/servidor-laptop.md`).
- [x] Actualización semanal automática del aviso de estado de la laptop (`instalar-actualizacion.sh`). Activada en la laptop actual (7 de noviembre).
- [ ] Hacer que el aviso de estado corra sin permisos de administrador (usuario propio y servicio restringido), para reducir el riesgo de la actualización automática.
- [ ] Reservar la IP de la laptop (192.168.18.22) en el router.

## Servidor y proyectos

- [ ] CasaOS (o Runtipi si falla en Debian 13): instalar y probar. CasaOS declara Debian 12 como probado.
- [ ] Panel propio con el estilo de DentAssist (estado de copias, disco, memoria), si se quiere algo más amigable que Cockpit.
- [ ] Tailscale para entrar desde fuera sin abrir puertos del router.
- [ ] Prueba mensual de restauración (guía en `docs/servidor-laptop.md`).

## Plataforma

- [ ] Borrar al **paciente de prueba** («PRUEBA Paciente (borrar)») cuando termine la ronda de observaciones del cliente.
- [ ] Rama de producción: pasar el despliegue a `main` (hoy despliega desde la rama de trabajo).
- [ ] Regla de ciclo de vida de 30 días en Backblaze (decisión del dueño).
- [ ] Activar inicio de sesión con Google (Google Cloud + Supabase).
- [ ] Activar notificaciones push (llaves VAPID, secretos, función `send-push`).
- [ ] WhatsApp automático (YCloud; pago) y campañas con pacientes reales + consentimiento de promociones.
- [ ] Plan Pro de Supabase cuando haya ingresos (hoy el uso es bajo: ver «Estado del almacenamiento»).
- [ ] Decisiones de comprobante electrónico (SUNAT) y de catálogo, multi-sede/roles, y recompresión de videos de portada.

## Egresos (registro de compras) — hecho
- Módulo Finanzas > Egresos: suministro (suma stock y actualiza costo en Inventario) o servicio/tercero (categoría). Anular/restablecer solo admin.
- Incluido en respaldos (BD, Excel, restauración) y en reportes (Egresos, Resumen ingresos vs egresos).
- Pendiente: cuentas por pagar (etapa 2), perfil Contable, Kardex.

## Perfil Contable — hecho
- Rol "Contable" (Configuración > Usuarios > Roles): los módulos que ve se eligen en la matriz (por defecto Finanzas, Reportes, Inventario); siempre solo lectura. Configuración nunca.
- En la base: políticas restrictivas (sin insertar/editar/borrar en ninguna tabla; sin leer agenda, notas clínicas, archivos de pacientes ni anamnesis/odontograma; pacientes solo nombre, DNI y teléfono vía `accounting_patients()`; del registro del paciente solo el plan, para cuentas por cobrar; no reserva números de comprobante).
- Nota: el documento "mod" (inventario, finanzas, etc.) es de lectura para el Contable; allí no hay datos clínicos.
- Pendiente: Kardex; revisión visual del perfil con un usuario Contable real.

## Odontograma según la Norma Técnica (Colegio Odontológico del Perú) — primera versión
- Esquema con dientes completos (corona + raíz), FDI, temporales, recuadros de siglas (2 filas permanentes + 1 temporales) y especificaciones.
- Caries y restauraciones se dibujan con su forma (o tocando la zona); se mide qué superficies tocan: 1 = simple, 2 = compuesta, 3+ = compleja.
- Estado bueno (azul) / malo (rojo) en los tratamientos; patologías en rojo; anomalías en azul. Los 33 hallazgos de la norma están en el catálogo.
- Odontograma inicial (se fija y queda inalterable) + odontograma de evolución con registro de cambios (quién y cuándo).
- Convierte el odontograma anterior (por superficie). Incluido en Excel y respaldos (patient_records).
- Decidido: el sellante queda como letra S en el recuadro de la pieza (estado azul o rojo); no se dibuja.
- Pendiente de validar con la odontóloga: dibujo de las raíces, impresión (la corona debe medir ≥1 cm²), reapertura excepcional del inicial, evolución que parta del inicial.
- Odontograma: solo el administrador puede reabrir o eliminar el inicial fijado (también lo exige la base: trigger `guard_odontograma_inicial`); al imprimir se pide la fecha de expedición (va en el espacio inferior de la hoja); cada fijado, impresión y cambio del administrador deja una copia (histórico del odontograma + imagen PNG en los archivos del paciente).

## Proformas (presupuestos) — primera versión
- Módulo «Proformas» (permiso de Planes de tratamiento): paciente (registrado o nombre libre), fecha, uno o varios planes (Plan A, B…) con piezas, tratamiento (sugiere los servicios) y precio unitario; totales automáticos; notas; hoja para imprimir/PDF con logo, dirección y celular de la clínica; duplicar plan; pasar un plan al plan de tratamiento del paciente (1 sesión por tratamiento).
- Se guarda en el documento de módulos (`mod.proformas`): entra en los respaldos.
- Pendiente: numeración correlativa de proformas, vigencia, enviar por WhatsApp, marcar «aceptada».
- Odontograma: nuevo hallazgo «Diente en erupción» (zig-zag azul con flecha hacia el plano oclusal).

## Perfiles múltiples por usuario — hecho
- Un usuario puede tener varios perfiles (ej. el dueño: Administrador + Doctor). Configuración > Roles y permisos > fila de cada persona («Perfiles por usuario»), y también al invitar/editar un usuario. Los accesos se suman.
- `staff.rol` = perfil principal (Administrador > Doctor > Asistente > Contable) y `staff.roles` = todos. La base sigue usando `rol` para sus permisos; el doctor adicional recibe número de agenda y sale en la reserva (migración 20261201100000).
- Contable solo es de solo lectura si es su único perfil.

## Kardex oficial de SUNAT — primera versión
- Módulo «Kardex» (permiso de Inventario): Registro de Inventario Permanente en los formatos oficiales **13.1 (valorizado)** y **12.1 (unidades físicas)**, por producto y periodo (mes, año, todo, rango), con la cabecera del formato (periodo, RUC, razón social, establecimiento, código y tipo de existencia Tabla 5, descripción, unidad Tabla 6, método de valuación **promedio ponderado**), columnas de documento (fecha, tipo Tabla 10, serie, número), tipo de operación (Tabla 12), entradas, salidas y saldo final, y totales. Imprime/PDF y Excel (de un producto o de todos). Además, «Inventario valorizado».
- Cada cambio de stock deja un movimiento en el documento de módulos (`mod.kardex`): compras (con tipo/serie/número del comprobante), consumo en atención, entradas/salidas manuales, cargas masivas, stock inicial, anulaciones. El saldo inicial del periodo va en la columna de entradas con tipo de operación 16.
- Catálogos oficiales (R.S. 234-2006/SUNAT): `src/lib/sunat-inventario.ts`. Criterios a confirmar con la contadora: consumo en atención = operación 10 (salida a producción); entradas/salidas manuales y ajustes = 99 (otros); tipo de existencia por defecto 05 (suministros diversos, editable por producto).
- Datos nuevos: RUC y razón social (Configuración → Marca y contacto). Falta completarlos para la cabecera.
- Pendiente: archivo PLE (TXT) del libro 12.1/13.1 si la empresa está obligada; lotes y vencimientos por lote; documentos de traslado (guías) en las transferencias.
- Kardex ↔ Inventario: el producto nuevo y la carga masiva (columna «Tipo de existencia») admiten el tipo de existencia; la entrada manual admite costo unitario y comprobante (se registra como compra, operación 02); el producto tiene «Ver kardex»; la lista muestra costo promedio y valor, y el valor total del inventario.

## SIRE compras → Egresos — primera versión (importación de archivo)
- Egresos → «Importar SIRE»: se sube el archivo de la propuesta del RCE descargado de SOL (SIRE › Compras › Propuesta). Estructura oficial: Anexo 8 de la RS 112-2021/SUNAT (mod. RS 040-2022), campos separados por «|»; se leen por encabezado y, sin encabezado, por posición. Lógica en `src/lib/sire-compras.ts` (+ pruebas); hoja en `modulos/ImportSire.tsx`.
- Vista previa con casillas, omite lo ya registrado (por CAR o por RUC + serie-número), notas de crédito (se registran a mano) y tipos no admitidos; convierte dólares con el tipo de cambio del archivo. Las compras entran como «servicio o tercero» con categoría elegida y concepto «por clasificar». Columna nueva `expenses.car`.
- Ventas: se descartó la conciliación con el RVIE (Finanzas → «Conciliar SIRE»): con la emisión electrónica desde la plataforma (rama de facturación SUNAT) cada cobro ya tiene su comprobante registrado. Se quitó el 10 dic.
- Falta probar con un archivo real de la contadora (no tuve muestra oficial). Pendiente: conexión directa por API (necesita client_id/secret de SUNAT y usuario SOL secundario; nunca por chat), emitir boletas electrónicas (depende del certificado).

## Detalle de materiales usados por tratamiento y por cita — hecho (11 dic)
- Reportes → nuevo informe «Materiales por tratamiento y cita»: resumen por tratamiento y material (atenciones, cantidad, costo y costo por atención) y detalle de una fila por cita (código CIT, paciente, doctor, materiales, costo). Sale también en el Excel de reportes. El informe «Uso de materiales» (por producto) se mantiene.
- Vista de la cita (agenda): el bloque de materiales liquidados ahora es una tabla con material, cantidad, costo y costo total de la cita, con fecha de liquidación y la opción de deshacer.
- Kardex: las salidas «Consumo en atención» (y su anulación) muestran el código de la cita en el detalle, también en la hoja impresa y en el Excel.
- Pendiente: consumo automático según una «receta» de materiales por servicio.

## Ficha clínica: edad y apoderado de menores — hecho (12 dic)
- Historia inicial → Filiación: la edad se calcula sola con la fecha de nacimiento (años cumplidos, hora de Lima) y deja de ser editable cuando hay fecha; la fecha no puede ser futura. Sin fecha, la edad se sigue escribiendo a mano.
- Si el paciente tiene menos de 18 años aparece la tarjeta «Apoderado (paciente menor de edad)» con DNI (8 dígitos) y nombres y apellidos completos (al menos dos palabras). Son obligatorios para marcar la historia como completada, y el avance de la historia lo señala como faltante. Se guardan en la propia historia (`apo_dni`, `apo_nom`). Lógica en `src/lib/age.ts` (+ pruebas).
- Pendiente (si se quiere): mostrar el apoderado en el encabezado de la ficha y en el comprobante/consentimiento; exigir también para citas de menores creadas desde la agenda; aceptar carné de extranjería del apoderado.

## Tipo de documento y apoderado obligatorio de menores — hecho (12 dic)
- Registro de paciente (Pacientes y «Nueva cita»): obligatorio elegir tipo de documento (DNI, carné de extranjería o pasaporte) con validación por tipo, y fecha de nacimiento. Columna nueva `patients.doc_type` (migración `20261212100000_patients_doc_type.sql`, aplicada). También editable en Historia inicial y Datos.
- Menor de 18: el apoderado (tipo y número de documento, nombres y apellidos completos) es obligatorio al registrar; «Iniciar atención» se bloquea sin esos datos.
- Boleta de un menor: se emite al documento y nombre del apoderado (con su tipo de documento).
- Pendiente: reserva web (`Reserva.tsx`) sigue pidiendo solo DNI y no maneja menores; mostrar apoderado en el encabezado de la ficha y en el consentimiento; completar el tipo de documento de pacientes antiguos (hoy se infiere DNI si tiene 8 dígitos).

## Reserva web con tipo de documento y menores; apoderado visible; tipo de documento de pacientes antiguos — hecho (12 dic)
- Reserva web («Tus datos»): tipo de documento (DNI, carné de extranjería, pasaporte), número validado por tipo y fecha de nacimiento obligatoria. Si el paciente es menor de 18 años aparece el bloque «Apoderado» (tipo, número y nombres completos), obligatorio. El servidor lo exige también (`guardian_required`) y guarda en la historia inicial la fecha de nacimiento y el apoderado, sin pisar lo que ya tenía la ficha. Migración `20261212110000_reserva_web_documento_apoderado.sql` (aplicada): `public_book` con parámetros opcionales (la web anterior sigue funcionando), `public_lookup`/`public_portal` aceptan carné y pasaporte; Clientes pide «Número de documento».
- Encabezado de la ficha: tipo y número de documento, edad y, en menores, «Apoderado: nombre (documento)» (en rojo si falta). También sale en la impresión de la historia clínica y del odontograma. En el listado se muestra el tipo del documento.
- Pacientes antiguos: los 43 con DNI de 8 dígitos quedaron con tipo «DNI» (migración). Los que no tengan tipo muestran un aviso en la ficha para completarlo en Datos.
- Consentimiento informado imprimible: botón «Consentimiento» en la ficha del paciente (`src/lib/consent.ts`). Lista los tratamientos pendientes del plan (o deja líneas en blanco), y si el paciente es menor firma el apoderado con sus datos; se bloquea si falta registrarlo. El texto es general: la clínica debe revisarlo con su asesor legal. Antes de eso el consentimiento de datos de la reserva web lo da quien reserva (para un menor, el apoderado que llena el formulario).

## Copia del consentimiento firmado en los archivos del paciente — hecho (12 dic)
- Pestaña Archivos → «Subir el consentimiento firmado» (foto o PDF escaneado): se guarda con el nombre «Consentimiento firmado - Paciente - fecha» y se comprime como las demás fotos. Permite varias copias.
- El encabezado de la ficha indica «Consentimiento firmado: fecha» o «Sin consentimiento firmado guardado».
- Pendiente (si se quiere): exigir el consentimiento firmado antes de iniciar ciertos tratamientos; escanear con la cámara del celular desde la ficha.

## Consentimiento obligatorio por servicio y cámara del celular — hecho (12 dic, en vista previa)
- Servicios → cada servicio tiene «Consentimiento firmado antes de iniciar la atención: Exigir / No exigir». Si la cita es de un servicio que lo exige y el paciente no tiene copia firmada en Archivos, «Iniciar atención» avisa y pide confirmar para seguir (urgencias); si no confirma, abre la ficha del paciente. Lógica en `src/lib/consent.ts`.
- Archivos del paciente: botones «Tomar foto con la cámara» y «Escanear consentimiento con la cámara» (abren la cámara trasera en el celular; en computadora abren el selector de archivos). Una foto por vez; para varias hojas se repite.
- Pendiente (si se quiere): armar varias fotos en un solo PDF; marcar por defecto los servicios quirúrgicos (extracciones, implantes, endodoncia) cuando la clínica lo decida.

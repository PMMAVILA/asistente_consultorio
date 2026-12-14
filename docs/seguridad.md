# Seguridad de DentAssist

Revisión del 14-12-2026. Estado de cada punto y lo que queda por hacer a mano.

| # | Punto | Estado |
|---|-------|--------|
| 1 | Permisos y panel de administrador | ✅ Lo exige la base (RLS), no la pantalla. Marca, permisos, personal, anular/borrar cobros, restaurar y SUNAT: solo `Administrador`. Contable: solo lectura (políticas restrictivas). |
| 2 | Separar datos entre clientes | ✅ Cada cliente tiene su propio proyecto de Supabase, y dentro de él toda tabla filtra por `clinic_id` con `private.my_clinics()`. Archivos de pacientes en bucket privado, por carpeta de clínica. |
| 3 | Base de datos y claves privadas | ✅ El navegador solo tiene la clave publicable. La clave SOL y la llave del certificado van cifradas (AES-256-GCM, `SUNAT_ENC_KEY` solo en el servidor). `sunat_config` no se lee directo. Sin vulnerabilidades en `npm audit`. |
| 4 | Inicio de sesión y doble factor | ✅ **Nuevo:** doble factor TOTP (Configuración → Notificaciones → «Doble factor de tu cuenta»). Quien lo activa no puede leer ni escribir nada sin el código: la base exige `aal2` en `my_clinics()`/`is_admin()`. |
| 5 | Sesiones que caducan e inyección SQL | ✅ **Nuevo:** la intranet cierra sesión tras 30 min sin actividad. SQL: todo va por PostgREST/RPC parametrizado; el SQL dinámico usa `format('%I')` y `using`. |
| 6 | Código malicioso (XSS) y acciones sensibles | ✅ Todas las hojas imprimibles escapan el texto. Cabeceras: `X-Frame-Options`, `nosniff`, `frame-ancestors`, **nuevo** HSTS. Acciones sensibles con confirmación y registro de auditoría (cobros, notas). |
| 7 | Archivos subidos y accesos internos | ✅ Buckets con tipo y tamaño máximos. El agente local solo escucha en 127.0.0.1, rechaza otros `Host` (DNS rebinding) y **nuevo:** rutas absolutas o `//host`. |
| 8 | Webhooks y pagos duplicados | ✅ Webhooks con secreto (ahora comparado en tiempo constante). **Nuevo:** un solo envío a SUNAT a la vez por cobro y por anulación (`sunat_lock_payment`). Los cobros usan ids del cliente: un reintento no duplica. |
| 9 | Solicitudes excesivas y dependencias | ✅ Límites en reservas web (12/h por IP, 6/día por documento) y consultas públicas (bloqueo 15 min). `npm audit`: 0 vulnerabilidades. |
| 10 | Paneles expuestos y accesos sospechosos | ✅ Intranet con `noindex`; sin paneles de administración propios expuestos. Auditoría de cobros y notas clínicas. Ver «Pendiente» para alertas de acceso. |
| 11 | Restauración de copias | ✅ Copias diarias cifradas a B2 funcionando (revisado). Hacer el simulacro de abajo una vez al mes. |

## Cambios de esta revisión

- **Reserva web:** antes, quien escribía un DNI ajeno recibía el nombre registrado de ese paciente y podía grabarle una fecha de nacimiento (con la que luego se abre el historial en el portal). Ahora la ficha existente solo se usa si el celular coincide con el registrado; si no, la cita queda con el nombre escrito y no se toca la ficha.
- **SUNAT:** bloqueo contra doble emisión y doble anulación. Antes de procesar un certificado se comprueba que sea el administrador. Cada comprobante queda a nombre de quien lo emitió (`created_by = auth.uid()`).
- **Doble factor** (TOTP) obligatorio en la base para quien lo activa; también en la función `invite-staff`.
- **Sesión** que caduca por inactividad (30 min).
- Endurecimiento menor: comodines `%`/`_` en `invite-staff`, errores internos que ya no se devuelven al cliente, `search_path` fijo en `private.doc_ok`, `no-store` en `/api/*`.

Migración: `supabase/migrations/20261214100000_seguridad_reserva_sunat_mfa.sql`. **Aplicarla antes de publicar el código** (la emisión SUNAT funciona igual sin ella, pero sin el bloqueo).

## Pendiente a mano (panel de Supabase)

1. **Authentication → Providers → Email:** «Confirm email» ACTIVADO. El disparador `link_staff` vincula la cuenta a la ficha del personal por correo: si no se confirma el correo, alguien podría registrarse con el correo de un empleado que aún no creó su cuenta.
2. **Authentication → Multi-Factor:** TOTP activado (viene activado por defecto).
3. **Authentication → Password security:** activar «Leaked password protection» (aviso del linter; requiere plan Pro).
4. **Authentication → Sessions:** si el plan lo permite, «Time-box user sessions» (p. ej. 12 h) e «Inactivity timeout».
5. **Edge Functions → Secrets:** `PUSH_SECRET` y `CRON_SECRET` largos y aleatorios (32+ caracteres).
6. Activar el doble factor en todas las cuentas de **Administrador**.

## Limitaciones conocidas

- **Modo sin internet:** en un equipo donde la persona ya entró antes, se puede abrir la copia local con la contraseña sin pedir el código del doble factor (no hay servidor con quien verificarlo). Los datos del servidor siguen protegidos. Usar el agente solo en equipos de la clínica con usuario de Windows con contraseña.
- **`sunat_documents`:** un miembro del personal podría insertar un registro de comprobante directamente por la API (queda a su nombre). No llega a SUNAT; la prueba real es el CDR. Para cerrarlo del todo, el servidor tendría que escribir con la clave de servicio.
- **Alertas de accesos sospechosos:** Supabase guarda los inicios de sesión (Authentication → Logs) pero no avisa. Revisar ese registro periódicamente o conectar un «Log drain».

## Simulacro de restauración (mensual, 10 minutos)

1. Descarga la copia más reciente de B2 (`scripts/linux/traer-copias.sh` o `scripts/windows/traer-copias.ps1`).
2. Descífrala: `node scripts/descifrar-respaldo.mjs respaldo-AAAA-MM-DD.cifrado.json salida.json`. Si falla, la `BACKUP_PASSPHRASE` guardada no es la correcta: corrígelo ya, no el día del incidente.
3. En la app: Configuración → Respaldo → «Restaurar desde un respaldo», carga el archivo y ejecuta la **simulación** (no escribe nada). Debe indicar 0 errores y «nada que recuperar» si la base está bien.
4. Anota la fecha del simulacro. Si algún paso falla, es un incidente: corrígelo antes de seguir.

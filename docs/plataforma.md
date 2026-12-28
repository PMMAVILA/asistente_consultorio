# DentAssist como plataforma (SaaS)

Un solo proyecto de Supabase y uno de Vercel atienden a **todos** los consultorios. Cada consultorio se abre en
`https://<identificador>.<dominio de la plataforma>` (por ejemplo `sonrisa.dentassist.pe`) o en su dominio propio.
Los datos ya estaban separados por consultorio (`clinic_id` + RLS en cada tabla); la migración
`20261227100000_plataforma_saas.sql` agrega planes, licencias, límites y el panel.

## Panel: `/plataforma` (despliegue propio)

El panel **no vive en el dominio de ninguna clínica**: es un proyecto de Vercel aparte, del mismo repositorio, con
`NEXT_PUBLIC_PLATFORM_PANEL=1` y su propio dominio (por ejemplo `admin.dentassist.pe`). Ese despliegue solo sirve
`/plataforma` (todo lo demás redirige ahí), no muestra la marca de ninguna clínica y no se indexa. En los despliegues de
las clínicas `/plataforma` responde 404.

Variables del proyecto del panel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (las mismas de la base) y
`NEXT_PUBLIC_PLATFORM_PANEL=1`. Sin `NEXT_PUBLIC_CLINIC_SLUG`. Los enlaces de invitación apuntan al dominio de cada clínica
(registrado en «Acceso y dominios»), nunca al del panel.

### Portada de DentAssist (`/`)

En el mismo despliegue, `/` es la página de venta de DentAssist (funciones, planes, contacto) y sí se indexa.
Los botones de contacto usan `NEXT_PUBLIC_SALES_WHATSAPP` (solo dígitos con código de país, p. ej. `51987654321`) y/o
`NEXT_PUBLIC_SALES_EMAIL`. Sin ninguno de los dos, los botones llevan a la sección de contacto sin enlace de mensaje.

Solo para los administradores de la plataforma (tabla `private.platform_admins`). El panel **no muestra datos de pacientes**:
solo consultorios, licencias, pagos y cantidades de uso.

- **Consultorios:** estado de la licencia, plan, vencimiento, uso (usuarios, doctores, almacenamiento, pacientes, citas de 30 días),
  ingreso mensual estimado y búsqueda.
- **Nuevo consultorio:** nombre, identificador (no se cambia después: da nombre a la carpeta de respaldos), plan, vencimiento y
  primer administrador (nombre, DNI, correo). Si el correo ya tiene cuenta, queda vinculado al instante; si no, el administrador
  crea su cuenta en `/intranet/registro` con ese correo (o se le envía la invitación desde el panel) y se vincula sola.
- **Licencia:** plan, vencimiento, días de gracia, precio pactado, límites propios (vacío = los del plan, 0 = sin límite),
  módulos, contacto, RUC y notas. **Suspender / Reactivar** en un clic.
- **Registrar pago** (cobro manual: transferencia, Yape, Plin…): queda en el historial y, si cubre meses, extiende el vencimiento
  desde la fecha vigente (o desde hoy si ya venció) y reactiva la licencia.
- **Acceso y dominios:** administradores (si ya entraron), mensaje para enviarles y dominios propios.
- **Historial:** pagos y bitácora de cambios (quién y cuándo).
- **Planes:** precio, cobro (gratis, mensual, anual, pago único), límites y módulos. Los cambios alcanzan a todos los
  consultorios del plan (salvo sus límites propios).

Planes iniciales (ajustar precios y límites desde el panel): **Free** (2 usuarios, 1 doctor, 1 sede, 500 MB, solo Finanzas),
**Pro** (10 usuarios, 5 doctores, 2 sedes, 10 GB, todos los módulos), **Personalizado** (sin límites por defecto; se ajusta
por cliente) y **Licencia permanente** (sin vencimiento ni límites). El consultorio pionero quedó con licencia permanente.

## Qué hace cumplir la base (no solo la pantalla)

| Estado | Cuándo | Efecto |
| --- | --- | --- |
| Activa | vigente o sin vencimiento | todo permitido |
| En gracia | vencida hace menos de los días de gracia (7 por defecto) | todo permitido; aviso en la intranet |
| Vencida | pasada la gracia | **solo lectura**: la base rechaza cualquier cambio, también reservas web y comprobantes |
| Suspendida | a mano desde el panel | el personal no ve datos; la web pública muestra «no disponible» |

- **Usuarios y doctores:** al crear o activar personal por encima del límite, la base responde con el mensaje del plan.
- **Sedes:** no se puede agregar una sede por encima del límite (sí quitar).
- **Almacenamiento:** archivos de pacientes y medios del sitio cuentan para el tope; pasado el tope no se suben más.
- **Módulos:** Inventario, Finanzas, Reportes, Mensajes y campañas y SUNAT dependen del plan. La intranet oculta los no
  incluidos; la emisión SUNAT además se rechaza en el servidor. Agenda, Pacientes, Planes, Servicios y Configuración van en todos.
- Las tareas del servidor (copias nocturnas con `service_role`) no se frenan por la licencia.

## Puesta en marcha (una vez)

1. **Migración:** aplicar `supabase/migrations/20261227100000_plataforma_saas.sql` en el proyecto de Supabase.
2. **Administrador de la plataforma** (SQL Editor; la cuenta debe existir y conviene que tenga doble factor):
   `insert into private.platform_admins (user_id) select id from auth.users where email = '<correo>';`
3. **Función `invite-staff`:** volver a desplegarla (ahora acepta `clinicId` para el administrador de la plataforma).
4. **Dominio de la plataforma** (por ejemplo `dentassist.pe`):
   - Vercel → proyecto → Domains: agregar `*.dentassist.pe` (comodín; requiere usar los nameservers de Vercel) y el dominio raíz.
   - Variable de entorno `NEXT_PUBLIC_PLATFORM_DOMAIN=dentassist.pe` (Production) y volver a publicar.
     `NEXT_PUBLIC_CLINIC_SLUG` puede quedar con el pionero: es el consultorio que se muestra si el dominio no se reconoce.
   - Supabase → Authentication → URL Configuration → Redirect URLs: `https://*.dentassist.pe/**` y cada dominio propio.
   - Correo propio (SMTP) para que las invitaciones lleguen a cualquier dirección.
5. **Dominio propio de un cliente:** agregarlo en el panel (Acceso y dominios), en Vercel → Domains, y que el cliente apunte
   su DNS a Vercel (CNAME `cname.vercel-dns.com` para `www`). Agregarlo también a las Redirect URLs de Supabase.

Sin `NEXT_PUBLIC_PLATFORM_DOMAIN` la app funciona como antes (un consultorio por despliegue, páginas estáticas).

## Alta de un cliente (día a día)

1. `/plataforma` → **Nuevo consultorio** → completar datos y plan.
2. **Acceso y dominios** → **Enviar invitación** (o copiar el mensaje y mandarlo por WhatsApp).
3. El administrador entra, carga Marca y Medios, Servicios, Horario y Usuarios.
4. Al cobrar: **Registrar pago** con los meses que cubre.

## Pendiente (siguiente etapa)

- Cobro automático con pasarela (Culqi, Mercado Pago o Stripe) que renueve y suspenda solo.
- Avisos por correo antes del vencimiento (hoy el aviso se ve en la intranet desde 7 días antes).
- Página de venta del producto en el dominio raíz (hoy muestra «Consultorio no encontrado»).
- Copias: hoy se guardan por consultorio en el mismo bucket; revisar costos de Backblaze con muchos clientes.

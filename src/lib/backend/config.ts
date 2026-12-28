/** Modo remoto: se activa con la URL y la llave de Supabase, más un consultorio fijo o el dominio de la plataforma. Sin ellas la app funciona en modo demo (localStorage). */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
/** Consultorio por defecto (instalación de un solo consultorio, o el que se muestra si el dominio no corresponde a ninguno). */
export const CLINIC_SLUG = process.env.NEXT_PUBLIC_CLINIC_SLUG ?? "";
/**
 * Plataforma (varios consultorios en un solo despliegue): dominio base, p. ej. `dentassist.pe`.
 * Cada consultorio se abre en `<slug>.dentassist.pe` o en su dominio propio registrado en el panel.
 */
export const PLATFORM_DOMAIN = (process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "").trim().toLowerCase();
export const MULTI_TENANT = Boolean(PLATFORM_DOMAIN);
/**
 * Despliegue del panel de la plataforma (`NEXT_PUBLIC_PLATFORM_PANEL=1`): un proyecto de Vercel aparte, con su propio dominio
 * (p. ej. admin.dentassist.pe), que solo sirve /plataforma, sin la marca de ninguna clínica. En los despliegues de las
 * clínicas /plataforma no existe (404).
 */
export const PLATFORM_PANEL = process.env.NEXT_PUBLIC_PLATFORM_PANEL === "1";
export const isRemote = Boolean(SUPABASE_URL && SUPABASE_KEY && (CLINIC_SLUG || MULTI_TENANT || PLATFORM_PANEL));

/** Consultorio de esta visita: lo fija el servidor al resolver el dominio (SiteSeed); si no, el de la variable de entorno. */
let runtimeSlug = "";
export const setClinicSlug = (slug: string) => { runtimeSlug = slug; };
export const clinicSlug = () => runtimeSlug || CLINIC_SLUG;

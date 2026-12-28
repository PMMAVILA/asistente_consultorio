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
export const isRemote = Boolean(SUPABASE_URL && SUPABASE_KEY && (CLINIC_SLUG || MULTI_TENANT));

/** Consultorio de esta visita: lo fija el servidor al resolver el dominio (SiteSeed); si no, el de la variable de entorno. */
let runtimeSlug = "";
export const setClinicSlug = (slug: string) => { runtimeSlug = slug; };
export const clinicSlug = () => runtimeSlug || CLINIC_SLUG;

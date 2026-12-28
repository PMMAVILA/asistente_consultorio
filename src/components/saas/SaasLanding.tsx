import Icon, { type IconName } from "@/components/ui/Icon";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import s from "./saas.module.css";

/**
 * Portada de DentAssist (venta del servicio). Se muestra en `/` del despliegue de la plataforma.
 * Contacto comercial: NEXT_PUBLIC_SALES_WHATSAPP (solo dígitos, con código de país: 51…) y NEXT_PUBLIC_SALES_EMAIL.
 */
const WA = (process.env.NEXT_PUBLIC_SALES_WHATSAPP ?? "").replace(/\D/g, "");
const MAIL = (process.env.NEXT_PUBLIC_SALES_EMAIL ?? "").trim();
const waLink = (text: string) => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
const contactHref = (text: string) => (WA ? waLink(text) : MAIL ? `mailto:${MAIL}?subject=${encodeURIComponent("DentAssist")}&body=${encodeURIComponent(text)}` : "#contacto");

const FEATURES: { icon: IconName; t: string; d: string }[] = [
  { icon: "calendar-days", t: "Agenda por doctor y sede", d: "Citas del día y de la semana por doctor y sede. Ve al instante quién llegó, quién está en el sillón y quién se retrasa." },
  { icon: "globe", t: "Reserva en línea", d: "Tu consultorio con su propia web: los pacientes eligen servicio, doctor y horario, y la cita entra directo a tu agenda." },
  { icon: "smile", t: "Historia clínica y odontograma", d: "Anamnesis, odontograma interactivo, fotos y radiografías del paciente, todo en su ficha y a un toque." },
  { icon: "clipboard-list", t: "Planes de tratamiento y proformas", d: "Arma el plan por etapas, entrega la proforma al paciente y controla lo que ya se hizo y lo que falta cobrar." },
  { icon: "banknote", t: "Cobros y finanzas", d: "Pagos por tratamiento, abonos, caja del día, egresos y descuentos. Sabes cuánto entró y cuánto te deben." },
  { icon: "receipt", t: "Boletas y facturas SUNAT", d: "Emite comprobantes electrónicos desde el mismo cobro, sin pasar los datos a otro sistema." },
  { icon: "package", t: "Inventario y kardex", d: "Materiales por cita, alertas de stock bajo y kardex valorizado para saber qué se usa y cuánto cuesta." },
  { icon: "message-circle", t: "Recordatorios y campañas", d: "Mensajes para confirmar citas, recuperar pacientes que no volvieron y anunciar promociones." },
  { icon: "chart-column", t: "Reportes", d: "Producción por doctor, servicios más vendidos, asistencia y ventas del mes, listos para decidir." },
];

const STEPS = [
  { t: "Conversamos", d: "Nos cuentas cómo trabaja tu consultorio: doctores, sedes y servicios." },
  { t: "Lo dejamos listo", d: "Creamos tu espacio con tu logo, colores, horarios y lista de precios." },
  { t: "Tu equipo entra", d: "Cada persona recibe su invitación y entra con su rol: administración, doctor, asistente o contabilidad." },
];

type PlanCard = { id: string; name: string; price: string; per?: string; best?: boolean; items: string[]; cta: string };
// Precios de respaldo: los vigentes se leen de la base (los que se editan en el panel, pestaña Planes).
const PLANS: PlanCard[] = [
  { id: "free", name: "Free", price: "S/ 0", per: "para empezar", items: ["1 doctor y 2 usuarios", "1 sede", "Agenda, pacientes y odontograma", "Reserva en línea", "Cobros y finanzas", "500 MB para archivos"], cta: "Empezar gratis" },
  { id: "pro", name: "Pro", price: "S/ 149", per: "al mes", best: true, items: ["Hasta 5 doctores y 10 usuarios", "2 sedes", "Todos los módulos: inventario, reportes, campañas y SUNAT", "10 GB para fotos y radiografías", "Acompañamiento en la puesta en marcha"], cta: "Cotizar Pro" },
  { id: "personalizado", name: "Personalizado", price: "Desde S/ 299", per: "al mes · cadenas y policlínicos", items: ["Doctores, usuarios y sedes sin tope", "Todos los módulos", "Almacenamiento según tu volumen", "Dominio propio para tu web"], cta: "Hablemos" },
  { id: "permanente", name: "Licencia permanente", price: "S/ 4 990", per: "pago único", items: ["Todo lo del plan Personalizado", "Un solo pago, sin mensualidades", "Ideal si prefieres no tener gastos fijos"], cta: "Consultar" },
];

const TRUST: { t: string; d: string }[] = [
  { t: "Funciona aunque se caiga el internet", d: "Sigue atendiendo: lo que registres se guarda en el equipo y se envía solo cuando vuelve la conexión." },
  { t: "Cada quien ve lo que le toca", d: "Roles y permisos por persona: el contador no ve historias clínicas y la recepción no ve la caja si no quieres." },
  { t: "Datos protegidos y respaldados", d: "Conexión cifrada, doble factor para administradores y copias de seguridad automáticas." },
  { t: "En la computadora, la tablet y el celular", d: "Se instala como app desde el navegador, sin descargas ni equipos especiales." },
];

const APPTS = [
  { h: "09:00", p: "Lucía R.", s: "Profilaxis", c: "#00a86b", tag: "Atendida", tc: "#e6f7ef", tf: "#00704a" },
  { h: "10:30", p: "Jorge M.", s: "Endodoncia · 2.ª sesión", c: "#2f6fde", tag: "En sillón", tc: "#eaf2fe", tf: "#1a479c" },
  { h: "11:30", p: "Ana P.", s: "Control de ortodoncia", c: "#ffb547", tag: "Llegó", tc: "#fff4e0", tf: "#8a5a00" },
  { h: "12:15", p: "Carlos V.", s: "Evaluación", c: "#9db0a6", tag: "Confirmada", tc: "#f1f5f2", tf: "#4a5f55" },
];
const MARKED: Record<number, string> = { 2: "#2f6fde", 5: "#dc4d2d", 9: "#00a86b", 12: "#ffb547" };

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#00a86b" />
      <path d="M10 9c-2 0-3.5 1.6-3.5 4 0 3 1.4 4.3 2 7.5.5 2.7 1 4.5 2.3 4.5 1.5 0 1.6-3.6 2.6-5.6.4-.8 1-1.2 2.6-1.2s2.2.4 2.6 1.2c1 2 1.1 5.6 2.6 5.6 1.3 0 1.8-1.8 2.3-4.5.6-3.2 2-4.5 2-7.5 0-2.4-1.5-4-3.5-4-2.2 0-3.2 1.3-6 1.3S12.2 9 10 9z" fill="#fff" />
    </svg>
  );
}

function Mockup() {
  return (
    <div>
      <div className={s.device} role="img" aria-label="Vista de la agenda de DentAssist con las citas del día y el odontograma de un paciente">
        <div className={s.bar}><i /><i /><i /><span>tuconsultorio.dentassist.pe/intranet/agenda</span></div>
        <div className={s.app}>
          <div className={s.side}>
            <b>DentAssist</b>
            {["Inicio", "Agenda", "Pacientes", "Tratamientos", "Finanzas", "Inventario", "Reportes"].map((n) => <span key={n} className={n === "Agenda" ? s.on : undefined}>{n}</span>)}
          </div>
          <div className={s.main}>
            <div className={s.mHead}><b>Agenda de hoy</b><small>Sede Miraflores · Dra. Torres</small></div>
            <div className={s.kpis}>
              <div className={s.kpi}><small>Citas</small><b>12</b></div>
              <div className={s.kpi}><small>Cobrado</small><b>S/ 1 840</b></div>
              <div className={s.kpi}><small>Por confirmar</small><b>2</b></div>
            </div>
            <div className={s.slots}>
              {APPTS.map((a) => (
                <div key={a.h} className={s.slot}>
                  <time>{a.h}</time>
                  <div className={s.appt} style={{ borderLeftColor: a.c }}><b>{a.p}</b> <em>· {a.s}</em></div>
                  <span className={s.tag} style={{ background: a.tc, color: a.tf }}>{a.tag}</span>
                </div>
              ))}
            </div>
            <div className={s.odo} aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => <span key={i} className={s.tooth} style={MARKED[i] ? { background: MARKED[i], borderColor: MARKED[i] } : undefined} />)}
            </div>
          </div>
        </div>
      </div>
      <p className={s.sample}>Pantalla de ejemplo con datos ficticios.</p>
    </div>
  );
}

type DbPlan = { id: string; period: string; price_pen: number | string | null };
const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE").replace(/,/g, " ")}`;

/** Precios vigentes desde la base (se actualizan cada 10 minutos); si no hay conexión, quedan los de respaldo. */
async function livePlans(): Promise<PlanCard[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return PLANS;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_plans`, {
      method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: "{}", next: { revalidate: 600 },
    });
    if (!r.ok) return PLANS;
    const db = (await r.json()) as DbPlan[];
    return PLANS.map((p) => {
      const d = db.find((x) => x.id === p.id);
      if (!d || d.price_pen === null) return p;
      const n = Number(d.price_pen);
      if (d.period === "gratis" || n === 0) return { ...p, price: "S/ 0" };
      const per = d.period === "mensual" ? p.per?.replace(/^(pago mensual|al mes)/, "al mes") ?? "al mes" : d.period === "anual" ? "al año" : "pago único";
      return { ...p, price: `${p.id === "personalizado" ? "Desde " : ""}${soles(n)}`, per };
    });
  } catch {
    return PLANS;
  }
}

export default async function SaasLanding() {
  const plans = await livePlans();
  const hasContact = Boolean(WA || MAIL);
  return (
    <div className={s.page}>
      <header className={s.nav}>
        <div className={s.navIn}>
          <a href="#" className={s.logo}><Logo />DentAssist</a>
          <nav className={s.links} aria-label="Secciones">
            <a href="#funciones">Funciones</a>
            <a href="#planes">Planes</a>
            <a href="#seguridad">Seguridad</a>
            <a href="#contacto">Contacto</a>
          </nav>
          <a className={`${s.btn} ${s.navCta}`} href={contactHref("Hola, quiero una demostración de DentAssist para mi consultorio.")}>Pedir demo</a>
        </div>
      </header>

      <main>
        <section className={`${s.band} ${s.hero}`}>
          <div className={`${s.wrap} ${s.heroGrid}`}>
            <div>
              <span className={s.kicker}><span className={s.dot} />Hecho en Perú para consultorios dentales</span>
              <h1 className={s.h1}>Todo tu consultorio dental en un solo lugar</h1>
              <p className={s.lead}>Agenda, historia clínica con odontograma, reserva en línea, cobros, inventario y boletas SUNAT. Tu equipo trabaja más ordenado y tus pacientes reservan solos, desde el celular.</p>
              <div className={s.ctas}>
                <a className={s.btn} href={contactHref("Hola, quiero una demostración de DentAssist para mi consultorio.")}>Pedir una demo<Icon name="arrow-right" size={18} /></a>
                <a className={s.btnGhost} href="#planes">Ver planes</a>
              </div>
              <ul className={s.ticks}>
                {["Plan gratis para empezar", "Sin instalar nada", "Funciona sin internet"].map((t) => <li key={t}><Icon name="circle-check" size={18} />{t}</li>)}
              </ul>
            </div>
            <Mockup />
          </div>
        </section>

        <section id="funciones" className={s.band}>
          <div className={s.wrap}>
            <h2 className={s.h2}>Lo que tu consultorio necesita, sin hojas de cálculo</h2>
            <p className={s.sub}>Desde que el paciente reserva hasta que paga y vuelve a su control: cada paso queda registrado y a mano.</p>
            <div className={s.grid}>
              {FEATURES.map((f) => (
                <article key={f.t} className={s.feat}>
                  <div className={s.ico}><Icon name={f.icon} size={22} /></div>
                  <h3>{f.t}</h3>
                  <p>{f.d}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className={`${s.band} ${s.soft}`}>
          <div className={s.wrap}>
            <h2 className={s.h2}>Empiezas en días, no en meses</h2>
            <p className={s.sub}>Nosotros configuramos el sistema contigo. No necesitas servidores ni técnicos.</p>
            <div className={s.steps}>
              {STEPS.map((st) => <div key={st.t} className={s.step}><h3>{st.t}</h3><p>{st.d}</p></div>)}
            </div>
          </div>
        </section>

        <section id="planes" className={s.band}>
          <div className={s.wrap}>
            <h2 className={s.h2}>Un plan para cada etapa de tu consultorio</h2>
            <p className={s.sub}>Empieza gratis y sube de plan cuando crezcas, sin perder nada de lo que ya registraste.</p>
            <div className={s.plans}>
              {plans.map((p) => (
                <div key={p.name} className={`${s.plan} ${p.best ? s.best : ""}`}>
                  {p.best && <span className={s.badge}>El más elegido</span>}
                  <h3>{p.name}</h3>
                  <div className={s.price}>{p.price}{p.per && <small>{p.per}</small>}</div>
                  <ul>{p.items.map((i) => <li key={i}><Icon name="check" size={16} />{i}</li>)}</ul>
                  <a className={p.best ? s.btn : s.btnGhost} href={contactHref(`Hola, me interesa el plan ${p.name} de DentAssist.`)}>{p.cta}</a>
                </div>
              ))}
            </div>
            <p className={s.note}>Precios en soles. El plan Personalizado se cotiza según el número de doctores y sedes.</p>
          </div>
        </section>

        <section id="seguridad" className={`${s.band} ${s.soft}`}>
          <div className={`${s.wrap} ${s.trust}`}>
            <div>
              <h2 className={s.h2}>Pensado para el día a día de un consultorio real</h2>
              <p className={s.sub}>DentAssist nació dentro de un consultorio en funcionamiento y se usa a diario con pacientes de verdad.</p>
            </div>
            <ul className={s.checks}>
              {TRUST.map((t) => <li key={t.t}><Icon name="shield-check" size={20} /><div><b>{t.t}</b><span>{t.d}</span></div></li>)}
            </ul>
          </div>
        </section>

        <section id="contacto" className={`${s.band} ${s.cta}`}>
          <div className={s.wrap}>
            <h2 className={s.h2}>¿Lo vemos funcionando en tu consultorio?</h2>
            <p>Te mostramos DentAssist con tus servicios y horarios en una llamada corta. Sin compromiso.</p>
            <div className={s.ctas}>
              {WA && <a className={s.btn} href={waLink("Hola, quiero una demostración de DentAssist para mi consultorio.")}><Icon name="message-circle" size={18} />Escríbenos por WhatsApp</a>}
              {MAIL && <a className={WA ? s.btnGhost : s.btn} href={`mailto:${MAIL}?subject=${encodeURIComponent("Demostración de DentAssist")}`}><Icon name="send" size={18} />{MAIL}</a>}
              {!hasContact && <a className={s.btnGhost} href="/plataforma">Ingreso del equipo DentAssist</a>}
            </div>
          </div>
        </section>
      </main>

      <footer className={s.foot}>
        <div className={s.footIn}>
          <span>© {new Date().getFullYear()} DentAssist · Software para consultorios dentales</span>
          <a href="/plataforma">Ingreso administración</a>
        </div>
      </footer>
    </div>
  );
}

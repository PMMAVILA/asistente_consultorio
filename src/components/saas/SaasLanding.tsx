import Icon, { type IconName } from "@/components/ui/Icon";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/backend/config";
import StageSim from "./StageSim";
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

// `fixed`: el precio no se publica (o es fijo) y no se toma de la base.
type PlanCard = { id: string; name: string; price: string; per?: string; best?: boolean; fixed?: boolean; items: string[]; cta: string };
// Precios de respaldo: los vigentes se leen de la base (los que se editan en el panel, pestaña Planes).
const PLANS: PlanCard[] = [
  { id: "free", name: "Free", price: "Gratis", per: "para empezar", fixed: true, items: ["1 doctor y 2 usuarios", "1 sede", "Agenda, pacientes y odontograma", "Reserva en línea", "Cobros y finanzas", "500 MB para archivos"], cta: "Empezar gratis" },
  { id: "pro", name: "Pro", price: "Consultar", per: "según el tamaño de tu consultorio", best: true, fixed: true, items: ["Hasta 5 doctores y 10 usuarios", "2 sedes", "Todos los módulos: inventario, reportes, campañas y SUNAT", "10 GB para fotos y radiografías", "Acompañamiento en la puesta en marcha"], cta: "Pedir precio" },
  { id: "personalizado", name: "Personalizado", price: "A cotizar", per: "cadenas y policlínicos", fixed: true, items: ["Doctores, usuarios y sedes sin tope", "Todos los módulos", "Almacenamiento según tu volumen", "Dominio propio para tu web"], cta: "Hablemos" },
];

const TRUST: { t: string; d: string }[] = [
  { t: "Cada quien ve lo que le toca", d: "Roles y permisos por persona: el contador no ve historias clínicas y la recepción no ve la caja si no quieres." },
  { t: "Datos protegidos y respaldados", d: "Conexión cifrada, doble factor para administradores y copias de seguridad automáticas." },
  { t: "En la computadora, la tablet y el celular", d: "Se instala como app desde el navegador, sin descargas ni equipos especiales." },
];

const EMERGENCY: { icon: IconName; t: string; d: string }[] = [
  { icon: "calendar-days", t: "La agenda y las fichas siguen a la mano", d: "Cada equipo guarda una copia de lo último cargado: citas del día, pacientes, historias y odontogramas se pueden consultar sin conexión." },
  { icon: "notebook-pen", t: "Sigues registrando la atención", d: "Notas clínicas, cobros, abonos y archivos se guardan en el equipo mientras dure el corte, marcados como pendientes." },
  { icon: "receipt", t: "Boletas y facturas en espera", d: "Los comprobantes quedan en cola y se emiten a SUNAT apenas vuelve el internet, sin tener que volver a escribirlos." },
  { icon: "rotate-ccw", t: "Se pone al día solo", d: "Al volver la conexión envía todo automáticamente, sin duplicar nada, y te avisa si algo cruzó con lo que otra persona cambió." },
];

const APPTS = [
  { h: "09:00", p: "Lucía R.", s: "Profilaxis", c: "#19D9A6", tag: "Atendida", tc: "#DDF8EF", tf: "#0B6B52" },
  { h: "10:30", p: "Jorge M.", s: "Endodoncia · 2.ª sesión", c: "#2F6FDE", tag: "En sillón", tc: "#EAF2FE", tf: "#1A479C" },
  { h: "11:30", p: "Ana P.", s: "Control de ortodoncia", c: "#FFB547", tag: "Llegó", tc: "#FFF4E0", tf: "#8A5A00" },
];

const TOOTH = "M30 38C30 18 48 14 60 24C72 14 90 18 90 38C90 58 84 66 82 88C81 100 72 102 70 90C68 80 65 74 60 74C55 74 52 80 50 90C48 102 39 100 38 88C36 66 30 58 30 38Z";

/** Logo de DentAssist: un diente amigable con su tableta. `live` le da vida (parpadea, la tableta se mece y las barras crecen). */
function Mark({ size = 34, live = false }: { size?: number; live?: boolean }) {
  const small = size < 28;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" className={live ? s.markLive : s.mark}>
      <path d={TOOTH} fill="#fff" stroke="#0B1630" strokeWidth={small ? 6 : 4.5} strokeLinejoin="round" />
      {!small && <path d="M39 36C39 30 42 27 47 26" fill="none" stroke="#2E62FF" strokeWidth="3.5" strokeLinecap="round" opacity=".45" />}
      <g className={s.eyes}>
        <ellipse cx="50" cy="45" rx="4" ry="5" fill="#0B1630" /><ellipse cx="70" cy="45" rx="4" ry="5" fill="#0B1630" />
        {!small && <><circle cx="51.5" cy="43" r="1.4" fill="#fff" /><circle cx="71.5" cy="43" r="1.4" fill="#fff" /></>}
      </g>
      <path d="M52 56Q60 63 68 56" fill="none" stroke="#0B1630" strokeWidth="3.5" strokeLinecap="round" />
      {!small && <><circle cx="42" cy="55" r="4" fill="#FF9E8F" opacity=".55" /><circle cx="78" cy="55" r="4" fill="#FF9E8F" opacity=".55" /></>}
      <g className={s.tablet}>
        <g transform="rotate(-8 62 80)">
          <rect x="40" y="64" width="46" height="32" rx="6" fill="#2E62FF" stroke="#0B1630" strokeWidth="4" />
          <rect x="46" y="70" width="34" height="20" rx="3" fill="#fff" />
          {[[51, 80], [57, 76], [63, 78], [69, 73]].map(([x, y], i) => (
            <path key={x} className={s.barUp} d={`M${x} 85V${y}`} stroke={i === 3 ? "#19D9A6" : "#2E62FF"} strokeWidth="3.5" strokeLinecap="round" style={{ animationDelay: `${0.5 + i * 0.12}s` }} />
          ))}
          {!small && <><circle cx="38" cy="80" r="5" fill="#fff" stroke="#0B1630" strokeWidth="3.5" /><circle cx="88" cy="80" r="5" fill="#fff" stroke="#0B1630" strokeWidth="3.5" /></>}
        </g>
      </g>
    </svg>
  );
}

function Mockup() {
  return (
    <div className={s.mock}>
      <div className={s.device} role="img" aria-label="Vista de la agenda de DentAssist: citas del día y una reserva en línea que acaba de entrar">
        <div className={s.bar}><i /><i /><i /><span>tuconsultorio.pe/intranet/agenda</span></div>
        <div className={s.app}>
          <div className={s.side}>
            <b><Mark size={20} />DentAssist</b>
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
              <div className={`${s.slot} ${s.drop}`}>
                <time>12:45</time>
                <div className={`${s.appt} ${s.apptNew}`}><b>Rosa T.</b> <em>· Blanqueamiento</em></div>
                <span className={s.tag} style={{ background: "#0B1630", color: "#5CF0C4" }}>Reservó en línea</span>
              </div>
            </div>
            <div className={s.odo} aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => <span key={i} className={s.tooth} style={{ animationDelay: `${0.6 + (i < 8 ? i : 23 - i) * 0.09}s` }} />)}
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
      if (p.fixed || !d || d.price_pen === null) return p;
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
          <a href="#" className={s.logo} aria-label="DentAssist, inicio"><Mark size={34} /><span className={s.word}>dent<b>assist</b></span></a>
          <nav className={s.links} aria-label="Secciones">
            <a href="#funciones">Funciones</a>
            <a href="#simulador">Simulador</a>
            <a href="#planes">Planes</a>
            <a href="#contacto">Contacto</a>
          </nav>
          <a className={`${s.btn} ${s.navCta}`} href={contactHref("Hola, quiero una demostración de DentAssist para mi consultorio.")}>Pedir demo</a>
        </div>
      </header>

      <main>
        <section className={`${s.band} ${s.hero}`}>
          <div className={`${s.wrap} ${s.heroGrid}`}>
            <div>
              <div className={s.heroMark}><Mark size={112} live /></div>
              <span className={s.kicker}><span className={s.pulse} />Hecho en Perú para consultorios dentales</span>
              <h1 className={s.h1}>Tu consultorio, <span>alineado.</span></h1>
              <p className={s.lead}>Agenda, historia clínica con odontograma, reserva en línea, cobros, inventario y boletas SUNAT en un solo lugar. Cada parte encaja con la siguiente, como los brackets en su arco.</p>
              <div className={s.ctas}>
                <a className={s.btn} href={contactHref("Hola, quiero una demostración de DentAssist para mi consultorio.")}>Pedir una demo<Icon name="arrow-right" size={18} /></a>
                <a className={s.btnGhost} href="#planes">Ver planes y precios</a>
              </div>
              <ul className={s.ticks}>
                {["Plan gratis para empezar", "Sin instalar nada", "Modo emergencia sin internet"].map((t) => <li key={t}><Icon name="circle-check" size={18} />{t}</li>)}
              </ul>
            </div>
            <Mockup />
          </div>
        </section>

        <section id="funciones" className={s.band}>
          <div className={s.wrap}>
            <span className={s.eyebrow}>Funciones</span>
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

        <section id="simulador" className={`${s.band} ${s.deepBand}`}>
          <div className={`${s.wrap} ${s.simGrid}`}>
            <div>
              <span className={s.eyebrow}>Planes de tratamiento</span>
              <h2 className={s.h2}>Muéstrale al paciente hacia dónde va su sonrisa</h2>
              <p className={s.sub}>Arma el tratamiento por etapas, entrega la proforma y lleva el control de lo que ya se hizo y lo que falta cobrar. Mueve la barra y mira cómo avanza.</p>
              <ul className={s.ticks}>
                {["Etapas con fecha y precio", "Proforma lista para enviar", "Saldo por cobrar al día"].map((t) => <li key={t}><Icon name="circle-check" size={18} />{t}</li>)}
              </ul>
            </div>
            <StageSim />
          </div>
        </section>

        <section className={`${s.band} ${s.soft}`}>
          <div className={s.wrap}>
            <span className={s.eyebrow}>Puesta en marcha</span>
            <h2 className={s.h2}>Empiezas en días, no en meses</h2>
            <p className={s.sub}>Nosotros configuramos el sistema contigo. No necesitas servidores ni técnicos.</p>
            <ol className={s.steps}>
              {STEPS.map((st, i) => <li key={st.t} className={s.step}><span className={s.stepN}>{i + 1}</span><h3>{st.t}</h3><p>{st.d}</p></li>)}
            </ol>
          </div>
        </section>

        <section id="emergencia" className={s.band}>
          <div className={`${s.wrap} ${s.emer}`}>
            <div>
              <span className={s.eyebrow}>Sistema de emergencia</span>
              <h2 className={s.h2}>Si se cae el internet, tu consultorio no se detiene</h2>
              <p className={s.sub}>Una caída del wifi o una falla del proveedor no debería cancelar citas ni dejar cobros sin registrar. DentAssist detecta el corte al instante, pasa a modo emergencia y sigue trabajando con lo que tiene guardado en el equipo.</p>
              <div className={s.emerPanel} aria-hidden="true">
                <div className={s.emerRow}><i className={s.dotOff} /><b>Sin conexión · modo emergencia</b><small>10:42</small></div>
                <div className={s.emerRow}><Icon name="save" size={16} /><span>Nota clínica de Lucía R. guardada en el equipo</span></div>
                <div className={s.emerRow}><Icon name="banknote" size={16} /><span>Cobro S/ 120 · boleta por emitir</span></div>
                <div className={`${s.emerRow} ${s.emerOk}`}><i className={s.dotOn} /><b>Conexión restablecida · 2 cambios enviados</b><small>10:58</small></div>
              </div>
            </div>
            <ul className={s.emerList}>
              {EMERGENCY.map((e) => <li key={e.t}><span className={s.ico}><Icon name={e.icon} size={20} /></span><div><b>{e.t}</b><span>{e.d}</span></div></li>)}
            </ul>
          </div>
        </section>

        <section id="planes" className={s.band}>
          <div className={s.wrap}>
            <span className={s.eyebrow}>Planes</span>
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
            <div className={s.annual}>
              <div className={s.annualIco}><Icon name="calendar-days" size={22} /></div>
              <div>
                <b>¿Prefieres pagar por año?</b>
                <span>Consulta por nuestros planes anuales y paga una sola vez al año.</span>
              </div>
              <a className={s.btn} href={contactHref("Hola, quiero información sobre los planes anuales de DentAssist.")}>Consultar planes anuales</a>
            </div>
            <p className={s.note}>Precios en soles, incluyen IGV. Pro y Personalizado se cotizan según el número de doctores y sedes.</p>
          </div>
        </section>

        <section id="seguridad" className={`${s.band} ${s.soft}`}>
          <div className={`${s.wrap} ${s.trust}`}>
            <div>
              <span className={s.eyebrow}>Confianza</span>
              <h2 className={s.h2}>Pensado para el día a día de un consultorio real</h2>
              <p className={s.sub}>DentAssist nació dentro de un consultorio en funcionamiento y se usa a diario con pacientes de verdad.</p>
              <svg className={s.ecg} viewBox="0 0 420 90" aria-hidden="true">
                <path d="M4 50 L120 50 L138 14 L158 84 L176 32 L190 50 L230 50 Q323 98 416 50" fill="none" stroke="#DFE4EC" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path className={s.ecgLive} d="M4 50 L120 50 L138 14 L158 84 L176 32 L190 50 L230 50 Q323 98 416 50" fill="none" stroke="#2E62FF" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            </div>
            <ul className={s.checks}>
              {TRUST.map((t) => <li key={t.t}><Icon name="shield-check" size={20} /><div><b>{t.t}</b><span>{t.d}</span></div></li>)}
            </ul>
          </div>
        </section>

        <section id="contacto" className={`${s.band} ${s.cta}`}>
          <div className={`${s.wrap} ${s.ctaIn}`}>
            <Mark size={96} live />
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
          <span className={s.footLogo}><Mark size={24} />© {new Date().getFullYear()} DentAssist · Software para consultorios dentales</span>
          <a href="/plataforma">Ingreso administración</a>
        </div>
      </footer>
    </div>
  );
}

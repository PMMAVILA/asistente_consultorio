<p align="center"><img src="docs/readme/banner.svg" alt="DentAssist" width="100%"></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind">
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/Vercel-deploy-000000?logo=vercel&logoColor=white" alt="Vercel">
  <img src="https://img.shields.io/badge/PWA-instalable-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
</p>

# DentAssist

Plataforma web (SaaS) para consultorios de odontología, ortodoncia y medicina: agenda, pacientes e historia clínica, inventario, finanzas, campañas y sitio público white-label por empresa. Ver [`PLAN.md`](PLAN.md) para la visión y la hoja de ruta.

## ✨ Bondades

- **Sitio público con la marca de cada consultorio** (white-label): color, logo, textos, fotos, doctores y servicios salen de la configuración de la empresa.
- **Reserva en línea y "Mi cita"**: el paciente agenda, confirma o revisa su cita sin llamar.
- **Agenda pensada para el día a día**, en escritorio y en el celular.
- **Pacientes e historia clínica** dental en un solo lugar.
- **Módulos de gestión**: inventario, finanzas y campañas.
- **Intranet para el personal** con acceso por código.
- **Funciona ya en modo demo**: los datos viven en `localStorage` con la misma API que tendrá Supabase, así que cambiar de almacén no toca las pantallas.
- **Diseño cuidado**: tokens de marca 50–950, estados y modo oscuro; prototipo navegable en [`design/prototipo/`](design/prototipo/).

## 📸 Capturas

> Capturas tomadas con **datos de demostración inventados**; no hay información real de clientes ni de asesores.

<p align="center"><img src="docs/readme/landing.png" alt="Sitio público white-label" width="100%"></p>

<table>
<tr><td align="center" width="50%"><img src="docs/readme/inicio.png" alt="Inicio del día: citas, ingresos y alertas"><br><sub>Inicio del día: citas, ingresos y alertas</sub></td><td align="center" width="50%"><img src="docs/readme/agenda.png" alt="Agenda por doctor con estados de cita"><br><sub>Agenda por doctor con estados de cita</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/readme/pacientes.png" alt="Paciente con historia clínica y alertas"><br><sub>Paciente con historia clínica y alertas</sub></td><td align="center" width="50%"><img src="docs/readme/marca.png" alt="Configuración de marca con vista previa"><br><sub>Configuración de marca con vista previa</sub></td></tr>
<tr><td align="center" width="50%"><img src="docs/readme/inventario.png" alt="Inventario con stock bajo y por vencer"><br><sub>Inventario con stock bajo y por vencer</sub></td><td align="center" width="50%"><img src="docs/readme/reserva.png" alt="Reserva en línea paso a paso"><br><sub>Reserva en línea paso a paso</sub></td></tr>
</table>

<p align="center"><img src="docs/readme/agenda_movil.png" alt="Agenda en el celular" width="300"><br><sub>La agenda también en el celular</sub></p>

## 🧭 Cómo funciona

<p align="center"><img src="docs/readme/arquitectura.svg" alt="Cómo funciona DentAssist" width="100%"></p>

---

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind 3 (preset de marca por variables CSS) · Supabase · Vercel.

## Desarrollo
```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck && npm run lint && npm test
```

## Estructura
- `src/app/(public)/`: sitio público de la empresa (`/`, `/reserva`, `/mi-cita/[id]`, `/privacidad`).
- `src/app/intranet/`: acceso del personal (`/intranet`) y aplicación (`inicio`, `agenda`, `pacientes`, `modulos/[mod]`, `marca`, `medios`).
- `src/components/`: pantallas y componentes.
- `src/lib/`: dominio (agenda, fechas, marca, medios, pacientes), con pruebas `*.test.ts`.
- `src/styles/tokens.css`: tokens de diseño (marca 50–950, estados, modo oscuro). `tailwind.preset.cjs` los expone a Tailwind.
- `design/prototipo/`: handoff de Claude Design (referencia, no es código de producción). El Índice del prototipo es solo para el equipo y el cliente: no forma parte de la app.

## Modo demo y datos
Los datos viven por ahora en `localStorage` (`src/lib/store.ts`), con la misma API que tendrá el adaptador de Supabase. La marca de la empresa (color, logo, textos) y los medios (fotos, doctores, servicios) salen de ese almacén y se aplican con variables CSS (`BrandProvider`).

## Integraciones pendientes (APIs)
- WhatsApp Business (envío de confirmaciones, recordatorios y campañas): hoy solo enlaces `wa.me`.
- Mapas: hoy incrustación por dirección; falta geocodificar con la API.

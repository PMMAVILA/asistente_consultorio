-- DentAssist · Plataforma SaaS: planes, licencias por consultorio, límites y panel del administrador de la plataforma.
--
-- Modelo: una sola base para todos los consultorios (cada tabla ya separa por clinic_id con RLS).
-- · public.plans          planes (Free, Pro, Personalizado, Licencia permanente…) con sus límites y módulos.
-- · public.licenses       una licencia por consultorio: plan, vencimiento, estado y límites propios (anulan los del plan).
-- · public.license_payments / license_log   pagos registrados a mano y bitácora de cambios.
-- · public.clinic_domains dominios propios de cada consultorio (además de <slug>.<dominio de la plataforma>).
-- · private.platform_admins quiénes administran la plataforma (no ven datos clínicos: solo consultorios, licencias y uso).
--
-- Estado efectivo de la licencia (private.license_state):
--   activa     vigente (o sin vencimiento)               → todo permitido
--   gracia     vencida hace menos de grace_days días      → todo permitido, con aviso
--   vencida    pasada la gracia                           → solo lectura (la base rechaza cualquier cambio)
--   suspendida suspendida a mano desde el panel           → sin acceso a los datos
-- Los límites (usuarios, doctores, sedes, almacenamiento) se comprueban en la base al crear o activar.

-- ───────────── Tablas ─────────────
create table public.plans (
  id text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  name text not null check (char_length(name) between 2 and 60),
  period text not null default 'mensual' check (period in ('gratis', 'mensual', 'anual', 'permanente')),
  price_pen numeric(10, 2) check (price_pen is null or price_pen >= 0),
  max_users integer check (max_users is null or max_users > 0),       -- null = sin límite
  max_doctors integer check (max_doctors is null or max_doctors > 0),
  max_sedes integer check (max_sedes is null or max_sedes > 0),
  storage_mb integer check (storage_mb is null or storage_mb > 0),
  modules text[] not null default '{}',                                -- módulos opcionales incluidos
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger plans_touch before update on public.plans for each row execute function extensions.moddatetime(updated_at);

create table public.licenses (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null default 'activa' check (status in ('activa', 'suspendida')),
  starts_on date not null default ((now() at time zone 'America/Lima')::date),
  expires_on date,                                                     -- null = no vence
  grace_days integer not null default 7 check (grace_days between 0 and 90),
  price_pen numeric(10, 2) check (price_pen is null or price_pen >= 0), -- precio pactado (null = el del plan)
  -- Límites propios (null = los del plan). Para "sin límite" aunque el plan tenga uno: 0.
  max_users integer check (max_users is null or max_users >= 0),
  max_doctors integer check (max_doctors is null or max_doctors >= 0),
  max_sedes integer check (max_sedes is null or max_sedes >= 0),
  storage_mb integer check (storage_mb is null or storage_mb >= 0),
  modules text[],                                                      -- null = los del plan
  contact_name text not null default '',
  contact_phone text not null default '',
  contact_mail text not null default '',
  ruc text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger licenses_touch before update on public.licenses for each row execute function extensions.moddatetime(updated_at);
create index licenses_plan on public.licenses (plan_id);

create table public.license_payments (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  paid_on date not null default ((now() at time zone 'America/Lima')::date),
  amount numeric(10, 2) not null check (amount >= 0),
  method text not null default '' check (char_length(method) <= 40),
  months integer not null default 0 check (months between 0 and 60),
  reference text not null default '' check (char_length(reference) <= 120),
  note text not null default '' check (char_length(note) <= 500),
  expires_before date,
  expires_after date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index license_payments_clinic on public.license_payments (clinic_id, paid_on desc);

create table public.license_log (
  id bigint generated always as identity primary key,
  clinic_id uuid references public.clinics(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid references auth.users(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'
);
create index license_log_clinic on public.license_log (clinic_id, at desc);

create table public.clinic_domains (
  host text primary key check (host ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index clinic_domains_clinic on public.clinic_domains (clinic_id);

create table private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Solo se accede por las funciones de abajo (sin políticas = sin acceso directo desde la API).
alter table public.plans enable row level security;
alter table public.licenses enable row level security;
alter table public.license_payments enable row level security;
alter table public.license_log enable row level security;
alter table public.clinic_domains enable row level security;
revoke all on public.plans, public.licenses, public.license_payments, public.license_log, public.clinic_domains from anon, authenticated;
revoke all on private.platform_admins from public;

-- ───────────── Planes iniciales (precios y límites se ajustan desde el panel) ─────────────
insert into public.plans (id, name, period, price_pen, max_users, max_doctors, max_sedes, storage_mb, modules, sort) values
  ('free',         'Free',                'gratis',     0,    2,    1,    1,    500,   array['Finanzas'], 1),
  ('pro',          'Pro',                 'mensual',    null, 10,   5,    2,    10240, array['Inventario', 'Finanzas', 'Reportes', 'Mensajes y campañas', 'SUNAT'], 2),
  ('personalizado','Personalizado',       'mensual',    null, null, null, null, null,  array['Inventario', 'Finanzas', 'Reportes', 'Mensajes y campañas', 'SUNAT'], 3),
  ('permanente',   'Licencia permanente', 'permanente', null, null, null, null, null,  array['Inventario', 'Finanzas', 'Reportes', 'Mensajes y campañas', 'SUNAT'], 4)
on conflict (id) do nothing;

-- Todo consultorio tiene licencia: los que se creen sin pasar por el panel arrancan en Free.
create function private.clinic_default_license() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.licenses (clinic_id, plan_id) values (new.id, 'free') on conflict (clinic_id) do nothing;
  return new;
end $$;
create trigger clinics_default_license after insert on public.clinics for each row execute function private.clinic_default_license();

-- Los consultorios que ya existen (el pionero) quedan con licencia permanente.
insert into public.licenses (clinic_id, plan_id, notes)
select c.id, 'permanente', 'Consultorio pionero' from public.clinics c
on conflict (clinic_id) do nothing;

-- ───────────── Licencia efectiva y estado ─────────────
create function private.license_state(c uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when l.clinic_id is null then 'vencida'
    when l.status = 'suspendida' then 'suspendida'
    when l.expires_on is null or l.expires_on >= private.lima_today() then 'activa'
    when l.expires_on + l.grace_days >= private.lima_today() then 'gracia'
    else 'vencida'
  end
  from (select 1) x left join public.licenses l on l.clinic_id = c
$$;

-- Plan + límites propios. En los límites, el 0 propio significa "sin límite".
create function private.license_of(c uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan_id', p.id, 'plan', p.name, 'period', p.period,
    'price_pen', coalesce(l.price_pen, p.price_pen),
    'expires_on', l.expires_on, 'grace_days', l.grace_days, 'status', l.status,
    'max_users',   case when l.max_users = 0 then null else coalesce(l.max_users, p.max_users) end,
    'max_doctors', case when l.max_doctors = 0 then null else coalesce(l.max_doctors, p.max_doctors) end,
    'max_sedes',   case when l.max_sedes = 0 then null else coalesce(l.max_sedes, p.max_sedes) end,
    'storage_mb',  case when l.storage_mb = 0 then null else coalesce(l.storage_mb, p.storage_mb) end,
    'modules', to_jsonb(coalesce(l.modules, p.modules)),
    'state', private.license_state(c)
  )
  from public.licenses l join public.plans p on p.id = l.plan_id
  where l.clinic_id = c
$$;

create function private.license_writable(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.license_state(c) in ('activa', 'gracia')
$$;

create function private.storage_used(c uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
    from storage.objects o
   where o.bucket_id in ('patient-files', 'clinic-media') and (storage.foldername(o.name))[1] = c::text
$$;

revoke all on function private.license_state(uuid), private.license_of(uuid), private.license_writable(uuid), private.storage_used(uuid) from public;
grant execute on function private.license_state(uuid), private.license_of(uuid), private.license_writable(uuid), private.storage_used(uuid) to authenticated, anon;

-- ───────────── Consultorio suspendido = sin acceso a los datos ─────────────
-- Todas las políticas de lectura y escritura pasan por estas funciones: basta con excluir aquí a los suspendidos.
create or replace function private.my_clinics() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select clinic_id from public.staff
   where user_id = (select auth.uid()) and active and private.mfa_ok()
     and private.license_state(clinic_id) <> 'suspendida'
$$;

create or replace function private.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff
    where user_id = (select auth.uid()) and clinic_id = c and active and rol = 'Administrador'
  ) and private.mfa_ok() and private.license_state(c) <> 'suspendida'
$$;

create or replace function private.is_member_txt(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.clinic_id::text = c
                  and private.license_state(s.clinic_id) <> 'suspendida')
     and private.mfa_ok()
$$;

create or replace function private.is_admin_txt(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.rol = 'Administrador' and s.clinic_id::text = c
                  and private.license_state(s.clinic_id) <> 'suspendida')
     and private.mfa_ok()
$$;

-- ───────────── Licencia vencida = solo lectura (también para las funciones de la API pública) ─────────────
-- El disparador corre incluso dentro de funciones security definer (reserva web, comprobantes): se mira el rol de quien llama.
-- Las tareas del servidor (service_role: copias, restauraciones internas) no se frenan.
create function private.license_write_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid; st text;
begin
  if coalesce((select auth.role()), '') not in ('authenticated', 'anon') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then c := old.clinic_id; else c := new.clinic_id; end if;
  st := private.license_state(c);
  if st not in ('activa', 'gracia') then
    raise exception 'licencia_%', st using errcode = 'P0001',
      hint = 'La licencia del consultorio no permite cambios. Comunícate con DentAssist para renovarla.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in
    select c.table_schema s, c.table_name t
      from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
     where c.column_name = 'clinic_id' and c.table_schema in ('public', 'private')
       and c.table_name not in ('licenses', 'license_payments', 'license_log', 'clinic_domains', 'backup_runs')
  loop
    execute format('drop trigger if exists zz_license_guard on %I.%I', r.s, r.t);
    execute format('create trigger zz_license_guard before insert or update or delete on %I.%I for each row execute function private.license_write_guard()', r.s, r.t);
  end loop;
end $$;

-- ───────────── Límites del plan ─────────────
create function private.is_doctor(rol public.staff_role, roles public.staff_role[]) returns boolean
language sql immutable set search_path = '' as $$
  select rol = 'Doctor' or 'Doctor' = any (coalesce(roles, '{}'))
$$;

create function private.license_limits_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim jsonb; mu int; md int;
begin
  if coalesce((select auth.role()), '') not in ('authenticated', 'anon') or not new.active then return new; end if;
  lim := private.license_of(new.clinic_id);
  mu := (lim ->> 'max_users')::int;
  md := (lim ->> 'max_doctors')::int;
  if mu is not null and (tg_op = 'INSERT' or not old.active)
     and (select count(*) from public.staff s where s.clinic_id = new.clinic_id and s.active and s.id <> new.id) >= mu then
    raise exception 'limite_usuarios' using errcode = 'P0001', detail = mu::text,
      hint = format('Tu plan permite %s usuarios activos. Desactiva uno o mejora tu plan.', mu);
  end if;
  if md is not null and private.is_doctor(new.rol, new.roles)
     and (tg_op = 'INSERT' or not old.active or not private.is_doctor(old.rol, old.roles))
     and (select count(*) from public.staff s where s.clinic_id = new.clinic_id and s.active and s.id <> new.id and private.is_doctor(s.rol, s.roles)) >= md then
    raise exception 'limite_doctores' using errcode = 'P0001', detail = md::text,
      hint = format('Tu plan permite %s doctores. Mejora tu plan para agregar más.', md);
  end if;
  return new;
end $$;
create trigger staff_license_limits before insert or update of active, rol, roles on public.staff
  for each row execute function private.license_limits_staff();

-- Sedes: viven en el documento "mod" (value -> 'sedes'). Se permite quitar, no pasar del límite.
create function private.license_limits_sedes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ms int; n int; prev int := 0;
begin
  if new.key <> 'mod' or coalesce((select auth.role()), '') not in ('authenticated', 'anon') then return new; end if;
  ms := (private.license_of(new.clinic_id) ->> 'max_sedes')::int;
  if ms is null then return new; end if;
  n := case when jsonb_typeof(new.value -> 'sedes') = 'array' then jsonb_array_length(new.value -> 'sedes') else 0 end;
  if tg_op = 'UPDATE' and jsonb_typeof(old.value -> 'sedes') = 'array' then prev := jsonb_array_length(old.value -> 'sedes'); end if;
  if n > ms and n > prev then
    raise exception 'limite_sedes' using errcode = 'P0001', detail = ms::text,
      hint = format('Tu plan permite %s sede(s). Mejora tu plan para agregar más.', ms);
  end if;
  return new;
end $$;
create trigger clinic_docs_license_sedes before insert or update of value on public.clinic_docs
  for each row execute function private.license_limits_sedes();

-- Almacenamiento: archivos de pacientes y medios del sitio cuentan para el tope del plan; además, sin subir con licencia vencida.
create function private.storage_ok(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.license_writable(c.id)
       and ((private.license_of(c.id) ->> 'storage_mb') is null
            or private.storage_used(c.id) < (private.license_of(c.id) ->> 'storage_mb')::bigint * 1024 * 1024)
      from public.clinics c where c.id::text = folder), false)
$$;
revoke all on function private.storage_ok(text) from public;
grant execute on function private.storage_ok(text) to authenticated;

create policy "licencia: limite de almacenamiento" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('patient-files', 'clinic-media') or private.storage_ok((storage.foldername(name))[1]));

-- ───────────── Para el personal: la licencia de su consultorio ─────────────
-- Responde también si el consultorio está suspendido (para mostrar el motivo en lugar de "sin acceso").
create function public.my_license(p_clinic uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c uuid := p_clinic; lic jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated' using errcode = 'P0001'; end if;
  if c is null then
    select s.clinic_id into c from public.staff s where s.user_id = (select auth.uid()) and s.active order by s.created_at limit 1;
  end if;
  if c is null or not exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.clinic_id = c) then
    return null;
  end if;
  lic := private.license_of(c);
  if lic is null then return jsonb_build_object('state', 'vencida', 'clinic', c); end if;
  return lic || jsonb_build_object(
    'clinic', c,
    'clinic_name', (select name from public.clinics where id = c),
    'users', (select count(*) from public.staff s where s.clinic_id = c and s.active),
    'doctors', (select count(*) from public.staff s where s.clinic_id = c and s.active and private.is_doctor(s.rol, s.roles)),
    'storage_bytes', private.storage_used(c)
  );
end $$;
revoke all on function public.my_license(uuid) from public, anon;
grant execute on function public.my_license(uuid) to authenticated;

-- ───────────── Sitio público: resolver el consultorio por dominio ─────────────
-- 1) dominio propio registrado; 2) <slug>.<dominio de la plataforma>. Con o sin "www.".
create function public.resolve_clinic_host(p_host text, p_base text default null) returns text
language plpgsql stable security definer set search_path = '' as $$
declare h text := lower(split_part(btrim(coalesce(p_host, '')), ':', 1)); b text := lower(btrim(coalesce(p_base, ''))); s text;
begin
  if h = '' then return null; end if;
  select c.slug into s from public.clinic_domains d join public.clinics c on c.id = d.clinic_id
   where d.host = h or d.host = regexp_replace(h, '^www\.', '') limit 1;
  if s is not null then return s; end if;
  if b <> '' and h like '%.' || b then
    s := split_part(left(h, char_length(h) - char_length(b) - 1), '.', -1);
    if exists (select 1 from public.clinics where slug = s) then return s; end if;
  end if;
  return null;
end $$;
grant execute on function public.resolve_clinic_host(text, text) to anon, authenticated;

-- public_site: igual que antes, más el estado de la licencia (la web se apaga si está suspendida y no reserva si está vencida).
create or replace function public.public_site(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clinic', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug),
    'brand', (select d.value from public.clinic_docs d where d.clinic_id = c.id and d.key = 'brand'),
    'media', (select d.value from public.clinic_docs d where d.clinic_id = c.id and d.key = 'media'),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', s.agenda_id, 'nom', s.nom, 'cmp', s.cmp, 'titulo', coalesce(s.titulo, '')) order by s.agenda_id)
                           from public.staff s where s.clinic_id = c.id and (s.rol = 'Doctor' or 'Doctor' = any(s.roles)) and s.active and s.agenda_id is not null), '[]'::jsonb),
    'license', private.license_state(c.id)
  )
  from public.clinics c where c.slug = p_slug
$$;

-- ───────────── Panel de la plataforma ─────────────
create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid())) and private.mfa_ok()
$$;
revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

create function private.require_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'solo_plataforma' using errcode = '42501'; end if;
end $$;

create function private.platform_log(c uuid, a text, d jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.license_log (clinic_id, by_user, action, detail) values (c, (select auth.uid()), a, coalesce(d, '{}'))
$$;

create function public.platform_me() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_platform_admin() $$;

create function public.platform_plans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('clinics', (select count(*) from public.licenses l where l.plan_id = p.id)) order by p.sort, p.id)
                     from public.plans p), '[]'::jsonb);
end $$;

create function public.platform_save_plan(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare i text := p ->> 'id';
begin
  perform private.require_platform_admin();
  insert into public.plans (id, name, period, price_pen, max_users, max_doctors, max_sedes, storage_mb, modules, active, sort)
  values (i, p ->> 'name', coalesce(p ->> 'period', 'mensual'), (p ->> 'price_pen')::numeric,
          (p ->> 'max_users')::int, (p ->> 'max_doctors')::int, (p ->> 'max_sedes')::int, (p ->> 'storage_mb')::int,
          coalesce(array(select jsonb_array_elements_text(p -> 'modules')), '{}'), coalesce((p ->> 'active')::boolean, true),
          coalesce((p ->> 'sort')::int, 99))
  on conflict (id) do update set
    name = excluded.name, period = excluded.period, price_pen = excluded.price_pen,
    max_users = excluded.max_users, max_doctors = excluded.max_doctors, max_sedes = excluded.max_sedes,
    storage_mb = excluded.storage_mb, modules = excluded.modules, active = excluded.active, sort = excluded.sort;
  perform private.platform_log(null, 'plan_guardado', p);
end $$;

-- Lista de consultorios con su licencia y su uso (sin datos de pacientes: solo cantidades).
create function public.platform_clinics() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'slug', c.slug, 'name', c.name, 'created_at', c.created_at,
      'license', to_jsonb(l), 'effective', private.license_of(c.id),
      'domains', coalesce((select jsonb_agg(d.host order by d.host) from public.clinic_domains d where d.clinic_id = c.id), '[]'::jsonb),
      'admins', coalesce((select jsonb_agg(jsonb_build_object('nom', s.nom, 'mail', s.mail, 'linked', s.user_id is not null) order by s.created_at)
                            from public.staff s where s.clinic_id = c.id and s.active and s.rol = 'Administrador'), '[]'::jsonb),
      'usage', jsonb_build_object(
        'users', (select count(*) from public.staff s where s.clinic_id = c.id and s.active),
        'doctors', (select count(*) from public.staff s where s.clinic_id = c.id and s.active and private.is_doctor(s.rol, s.roles)),
        'sedes', (select case when jsonb_typeof(d.value -> 'sedes') = 'array' then jsonb_array_length(d.value -> 'sedes') else 0 end
                    from public.clinic_docs d where d.clinic_id = c.id and d.key = 'mod'),
        'patients', (select count(*) from public.patients p where p.clinic_id = c.id),
        'appts_30d', (select count(*) from public.appointments a where a.clinic_id = c.id and a.date >= private.lima_today() - 30 and a.status <> 'bloqueo'),
        'storage_bytes', private.storage_used(c.id),
        'last_activity', (select max(a.updated_at) from public.appointments a where a.clinic_id = c.id)
      )
    ) order by c.created_at)
    from public.clinics c left join public.licenses l on l.clinic_id = c.id), '[]'::jsonb);
end $$;

-- Alta de un consultorio con su primer administrador. Si el correo ya tiene cuenta confirmada, queda vinculado;
-- si no, la persona crea su cuenta con ese correo (o se le invita) y se vincula sola al confirmar.
create function public.platform_create_clinic(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c uuid; uid uuid;
  sl text := lower(btrim(coalesce(p ->> 'slug', '')));
  nm text := btrim(coalesce(p ->> 'name', ''));
  mail text := lower(btrim(coalesce(p ->> 'admin_mail', '')));
  plan text := coalesce(p ->> 'plan_id', 'free');
  per text;
begin
  perform private.require_platform_admin();
  if sl !~ '^[a-z0-9-]{3,40}$' then raise exception 'slug_invalido' using errcode = 'P0001'; end if;
  if exists (select 1 from public.clinics where slug = sl) then raise exception 'slug_usado' using errcode = 'P0001'; end if;
  if char_length(nm) not between 2 and 120 then raise exception 'nombre_invalido' using errcode = 'P0001'; end if;
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'correo_invalido' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'admin_dni', '') !~ '^\d{8}$' then raise exception 'dni_invalido' using errcode = 'P0001'; end if;
  select period into per from public.plans where id = plan;
  if per is null then raise exception 'plan_invalido' using errcode = 'P0001'; end if;

  insert into public.clinics (slug, name) values (sl, nm) returning id into c;
  update public.licenses set
    plan_id = plan,
    expires_on = case when per in ('permanente', 'gratis') then null
                      else coalesce((p ->> 'expires_on')::date, private.lima_today() + case when per = 'anual' then 365 else 30 end) end,
    contact_name = coalesce(p ->> 'contact_name', p ->> 'admin_nom', ''),
    contact_phone = coalesce(p ->> 'contact_phone', p ->> 'admin_tel', ''),
    contact_mail = mail, ruc = coalesce(p ->> 'ruc', ''), notes = coalesce(p ->> 'notes', '')
  where clinic_id = c;

  select u.id into uid from auth.users u where lower(u.email) = mail and u.email_confirmed_at is not null limit 1;
  insert into public.staff (clinic_id, user_id, nom, dni, cmp, mail, tel, rol)
  values (c, uid, btrim(p ->> 'admin_nom'), p ->> 'admin_dni', '', mail, coalesce(p ->> 'admin_tel', ''), 'Administrador');

  perform private.platform_log(c, 'alta', p);
  return c;
end $$;

-- Cambios de licencia: plan, estado, vencimiento, límites propios, contacto y notas. Solo cambia las claves enviadas.
create function public.platform_update_license(p_clinic uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare per text;
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.licenses where clinic_id = p_clinic) then raise exception 'no_existe' using errcode = 'P0001'; end if;
  if p ? 'plan_id' and not exists (select 1 from public.plans where id = p ->> 'plan_id') then raise exception 'plan_invalido' using errcode = 'P0001'; end if;
  update public.licenses l set
    plan_id      = case when p ? 'plan_id' then p ->> 'plan_id' else l.plan_id end,
    status       = case when p ? 'status' then p ->> 'status' else l.status end,
    expires_on   = case when p ? 'expires_on' then (p ->> 'expires_on')::date else l.expires_on end,
    grace_days   = case when p ? 'grace_days' then (p ->> 'grace_days')::int else l.grace_days end,
    price_pen    = case when p ? 'price_pen' then (p ->> 'price_pen')::numeric else l.price_pen end,
    max_users    = case when p ? 'max_users' then (p ->> 'max_users')::int else l.max_users end,
    max_doctors  = case when p ? 'max_doctors' then (p ->> 'max_doctors')::int else l.max_doctors end,
    max_sedes    = case when p ? 'max_sedes' then (p ->> 'max_sedes')::int else l.max_sedes end,
    storage_mb   = case when p ? 'storage_mb' then (p ->> 'storage_mb')::int else l.storage_mb end,
    modules      = case when p ? 'modules' then (case when jsonb_typeof(p -> 'modules') = 'array' then array(select jsonb_array_elements_text(p -> 'modules')) end) else l.modules end,
    contact_name = case when p ? 'contact_name' then coalesce(p ->> 'contact_name', '') else l.contact_name end,
    contact_phone= case when p ? 'contact_phone' then coalesce(p ->> 'contact_phone', '') else l.contact_phone end,
    contact_mail = case when p ? 'contact_mail' then coalesce(p ->> 'contact_mail', '') else l.contact_mail end,
    ruc          = case when p ? 'ruc' then coalesce(p ->> 'ruc', '') else l.ruc end,
    notes        = case when p ? 'notes' then coalesce(p ->> 'notes', '') else l.notes end
  where l.clinic_id = p_clinic;
  -- Licencia permanente: sin vencimiento.
  select pl.period into per from public.licenses l join public.plans pl on pl.id = l.plan_id where l.clinic_id = p_clinic;
  if per = 'permanente' then update public.licenses set expires_on = null where clinic_id = p_clinic; end if;
  if p ? 'name' and char_length(btrim(p ->> 'name')) between 2 and 120 then
    update public.clinics set name = btrim(p ->> 'name') where id = p_clinic;
  end if;
  perform private.platform_log(p_clinic, case when p ->> 'status' = 'suspendida' then 'suspendida' when p ->> 'status' = 'activa' then 'reactivada' else 'licencia' end, p);
end $$;

-- Pago manual: queda registrado y, si cubre meses, extiende el vencimiento desde hoy o desde el vencimiento vigente (lo que sea mayor).
create function public.platform_add_payment(p_clinic uuid, p jsonb) returns date
language plpgsql security definer set search_path = '' as $$
declare old_exp date; new_exp date; m int := coalesce((p ->> 'months')::int, 0);
begin
  perform private.require_platform_admin();
  select expires_on into old_exp from public.licenses where clinic_id = p_clinic for update;
  if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
  new_exp := case when m > 0 then (greatest(coalesce(old_exp, private.lima_today()), private.lima_today()) + make_interval(months => m))::date else old_exp end;
  insert into public.license_payments (clinic_id, paid_on, amount, method, months, reference, note, expires_before, expires_after, created_by)
  values (p_clinic, coalesce((p ->> 'paid_on')::date, private.lima_today()), coalesce((p ->> 'amount')::numeric, 0),
          coalesce(p ->> 'method', ''), m, coalesce(p ->> 'reference', ''), coalesce(p ->> 'note', ''), old_exp, new_exp, (select auth.uid()));
  if m > 0 then update public.licenses set expires_on = new_exp, status = 'activa' where clinic_id = p_clinic; end if;
  perform private.platform_log(p_clinic, 'pago', p || jsonb_build_object('expires_after', new_exp));
  return new_exp;
end $$;

create function public.platform_set_domains(p_clinic uuid, p_hosts text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  delete from public.clinic_domains where clinic_id = p_clinic;
  insert into public.clinic_domains (host, clinic_id)
  select distinct lower(btrim(h)), p_clinic from unnest(coalesce(p_hosts, '{}')) h where btrim(h) <> '';
  perform private.platform_log(p_clinic, 'dominios', jsonb_build_object('hosts', p_hosts));
end $$;

create function public.platform_history(p_clinic uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'payments', coalesce((select jsonb_agg(to_jsonb(x) order by x.paid_on desc, x.id desc) from public.license_payments x where x.clinic_id = p_clinic), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', g.at, 'action', g.action, 'detail', g.detail, 'by', u.email) order by g.at desc)
                       from (select * from public.license_log where clinic_id = p_clinic order by at desc limit 100) g
                       left join auth.users u on u.id = g.by_user), '[]'::jsonb)
  );
end $$;

revoke all on function public.platform_me(), public.platform_plans(), public.platform_save_plan(jsonb), public.platform_clinics(),
  public.platform_create_clinic(jsonb), public.platform_update_license(uuid, jsonb), public.platform_add_payment(uuid, jsonb),
  public.platform_set_domains(uuid, text[]), public.platform_history(uuid) from public, anon;
grant execute on function public.platform_me(), public.platform_plans(), public.platform_save_plan(jsonb), public.platform_clinics(),
  public.platform_create_clinic(jsonb), public.platform_update_license(uuid, jsonb), public.platform_add_payment(uuid, jsonb),
  public.platform_set_domains(uuid, text[]), public.platform_history(uuid) to authenticated;
revoke all on function private.require_platform_admin(), private.platform_log(uuid, text, jsonb) from public;
grant execute on function private.require_platform_admin(), private.platform_log(uuid, text, jsonb) to authenticated;

-- Primer administrador de la plataforma (una vez, en el SQL Editor):
--   insert into private.platform_admins (user_id) select id from auth.users where email = '<correo>';

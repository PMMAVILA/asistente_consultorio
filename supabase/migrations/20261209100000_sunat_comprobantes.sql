-- Comprobantes electrónicos enviados directo a SUNAT (boletas y facturas): correlativo por serie sin repetirse y respaldo del XML firmado y del CDR.
create table if not exists public.sunat_documents (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  serie text not null check (serie ~ '^[BF][A-Z0-9]{3}$'),
  numero integer not null check (numero > 0),
  doc_type text not null check (doc_type in ('01', '03', '07')),
  payment_no text,
  customer_doc text,
  customer_name text,
  total numeric(12, 2) not null check (total >= 0),
  igv numeric(12, 2) not null default 0,
  issued_on date,
  issued_time text,
  digest text,
  -- nota de crédito (07): comprobante que anula
  ref_serie text,
  ref_numero integer,
  ref_type text,
  customer_doc_type text,
  items jsonb,
  env text not null check (env in ('beta', 'prod')),
  status text not null default 'pendiente' check (status in ('pendiente', 'aceptado', 'rechazado')),
  cdr_code text,
  cdr_description text,
  xml text,
  cdr_xml text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, serie, numero)
);
alter table public.sunat_documents enable row level security;
create policy sunat_documents_select on public.sunat_documents for select to authenticated using (clinic_id in (select private.my_clinics()));
-- Solo el servidor (con la sesión del usuario) crea y actualiza; no se borra: un comprobante emitido se corrige con nota de crédito.
create policy sunat_documents_insert on public.sunat_documents for insert to authenticated with check (clinic_id in (select private.my_clinics()) and (doc_type <> '07' or private.is_admin(clinic_id)));
create policy sunat_documents_update on public.sunat_documents for update to authenticated using (clinic_id in (select private.my_clinics())) with check (clinic_id in (select private.my_clinics()));

create table if not exists public.sunat_series (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  serie text not null check (serie ~ '^[BF][A-Z0-9]{3}$'),
  last_number integer not null default 0,
  primary key (clinic_id, serie)
);
alter table public.sunat_series enable row level security;

-- Siguiente correlativo de la serie, atómico (dos cobros simultáneos no obtienen el mismo número).
create or replace function public.sunat_next_number(p_clinic uuid, p_serie text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_clinic not in (select private.my_clinics()) then raise exception 'sin acceso'; end if;
  insert into public.sunat_series (clinic_id, serie, last_number) values (p_clinic, p_serie, 1)
  on conflict (clinic_id, serie) do update set last_number = public.sunat_series.last_number + 1
  returning last_number into n;
  return n;
end $$;
revoke all on function public.sunat_next_number(uuid, text) from public, anon;
grant execute on function public.sunat_next_number(uuid, text) to authenticated;

-- La anulación (nota de crédito) es solo del administrador: se consulta antes de enviar nada a SUNAT.
create or replace function public.sunat_can_void(p_clinic uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_admin(p_clinic) $$;
revoke all on function public.sunat_can_void(uuid) from public, anon;
grant execute on function public.sunat_can_void(uuid) to authenticated;

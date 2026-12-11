-- Configuración de facturación electrónica (SUNAT) editable desde la app.
-- La clave SOL y la llave privada se guardan CIFRADAS por el servidor (la llave de cifrado vive en una variable de entorno, no aquí).
-- Nadie lee la tabla directo: solo las dos funciones de abajo.
create table if not exists public.sunat_config (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  ruc text check (ruc is null or ruc ~ '^\d{11}$'),
  razon_social text check (razon_social is null or char_length(razon_social) between 2 and 200),
  nombre_comercial text check (nombre_comercial is null or char_length(nombre_comercial) <= 200),
  direccion text check (direccion is null or char_length(direccion) <= 250),
  env text not null default 'beta' check (env in ('beta', 'prod')),
  sol_user text check (sol_user is null or char_length(sol_user) between 1 and 40),
  sol_pass_enc text,
  key_enc text,
  cert_pem text,
  cert_subject text,
  cert_expires timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.sunat_config enable row level security;
revoke all on public.sunat_config from anon, authenticated;

-- Lee la configuración (con los secretos aún cifrados): cualquier miembro de la clínica, para poder emitir.
create or replace function public.sunat_read_config(p_clinic uuid) returns public.sunat_config
language plpgsql stable security definer set search_path = '' as $$
declare r public.sunat_config;
begin
  if p_clinic not in (select private.my_clinics()) then raise exception 'sin acceso'; end if;
  select * into r from public.sunat_config where clinic_id = p_clinic;
  return r;
end $$;
revoke all on function public.sunat_read_config(uuid) from public, anon;
grant execute on function public.sunat_read_config(uuid) to authenticated;

-- Guarda solo los campos que vienen en p_patch (los demás quedan igual). Solo el administrador.
create or replace function public.sunat_save_config(p_clinic uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_clinic) then raise exception 'solo el administrador'; end if;
  insert into public.sunat_config (clinic_id) values (p_clinic) on conflict (clinic_id) do nothing;
  update public.sunat_config set
    ruc = case when p_patch ? 'ruc' then nullif(p_patch->>'ruc', '') else ruc end,
    razon_social = case when p_patch ? 'razon_social' then nullif(p_patch->>'razon_social', '') else razon_social end,
    nombre_comercial = case when p_patch ? 'nombre_comercial' then nullif(p_patch->>'nombre_comercial', '') else nombre_comercial end,
    direccion = case when p_patch ? 'direccion' then nullif(p_patch->>'direccion', '') else direccion end,
    env = case when p_patch ? 'env' then p_patch->>'env' else env end,
    sol_user = case when p_patch ? 'sol_user' then nullif(p_patch->>'sol_user', '') else sol_user end,
    sol_pass_enc = case when p_patch ? 'sol_pass_enc' then p_patch->>'sol_pass_enc' else sol_pass_enc end,
    key_enc = case when p_patch ? 'key_enc' then p_patch->>'key_enc' else key_enc end,
    cert_pem = case when p_patch ? 'cert_pem' then p_patch->>'cert_pem' else cert_pem end,
    cert_subject = case when p_patch ? 'cert_subject' then p_patch->>'cert_subject' else cert_subject end,
    cert_expires = case when p_patch ? 'cert_expires' then (p_patch->>'cert_expires')::timestamptz else cert_expires end,
    updated_by = auth.uid(),
    updated_at = now()
  where clinic_id = p_clinic;
end $$;
revoke all on function public.sunat_save_config(uuid, jsonb) from public, anon;
grant execute on function public.sunat_save_config(uuid, jsonb) to authenticated;

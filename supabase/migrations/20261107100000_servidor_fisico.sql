-- Estado del servidor físico (la laptop): el servidor «avisa» cada pocos minutos con un token propio; la plataforma solo lee.
-- La laptop se conecta hacia afuera (no se abre ningún puerto en la casa). El token se guarda como huella (sha256): no se puede leer de vuelta.
create table if not exists public.servers (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen timestamptz,
  payload jsonb
);
alter table public.servers enable row level security;
revoke all on public.servers from anon, authenticated;
-- Solo lectura para administradores y sin la huella del token.
grant select (id, clinic_id, name, created_at, last_seen, payload) on public.servers to authenticated;
create policy servers_select on public.servers for select to authenticated using (private.is_admin(clinic_id));

-- El administrador crea un token (se muestra una sola vez). Máximo 3 servidores por clínica.
create or replace function public.create_server_token(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c uuid; tok text;
begin
  select s.clinic_id into c from public.staff s where s.user_id = me and s.active and private.is_admin(s.clinic_id) limit 1;
  if me is null or c is null then raise exception 'solo_admin' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'nombre_invalido' using errcode = 'P0001'; end if;
  if (select count(*) from public.servers where clinic_id = c) >= 3 then raise exception 'limite_servidores' using errcode = 'P0001'; end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.servers (clinic_id, name, token_hash) values (c, btrim(p_name), encode(sha256(convert_to(tok, 'utf8')), 'hex'));
  return tok;
end $$;
revoke all on function public.create_server_token(text) from public, anon;
grant execute on function public.create_server_token(text) to authenticated;

create or replace function public.revoke_server(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  delete from public.servers s where s.id = p_id and private.is_admin(s.clinic_id) and me is not null;
end $$;
revoke all on function public.revoke_server(bigint) from public, anon;
grant execute on function public.revoke_server(bigint) to authenticated;

-- La llama el propio servidor (sin sesión) con su token. Responde solo true/false: no revela nada a quien adivine.
create or replace function public.server_report(p_token text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_token is null or char_length(p_token) <> 64 or p_payload is null or jsonb_typeof(p_payload) <> 'object' or char_length(p_payload::text) > 6000 then return false; end if;
  update public.servers set last_seen = now(), payload = p_payload where token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.server_report(text, jsonb) from public;
grant execute on function public.server_report(text, jsonb) to anon, authenticated;

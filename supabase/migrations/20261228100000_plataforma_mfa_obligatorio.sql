-- Doble factor obligatorio para administrar la plataforma.
-- Antes bastaba mfa_ok() (que deja pasar a quien no tiene doble factor). Ahora toda función de la plataforma exige una
-- sesión verificada con código (aal2). platform_status() le dice al panel en qué paso está la cuenta para guiarla.

create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()))
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
$$;

-- 'no': no administra la plataforma · 'activar': aún no tiene doble factor · 'verificar': falta el código de esta sesión · 'ok'
create or replace function public.platform_status() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid())) then 'no'
    when coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2' then 'ok'
    when exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified') then 'verificar'
    else 'activar'
  end
$$;
revoke all on function public.platform_status() from public, anon;
grant execute on function public.platform_status() to authenticated;

-- Precios de los planes (soles) y lista pública para la portada de DentAssist.
-- Costos fijos de referencia: Vercel Pro ~US$ 20/mes + Supabase Pro ~US$ 25/mes (≈ S/ 170/mes en total).
update public.plans set price_pen = 0    where id = 'free';
update public.plans set price_pen = 149  where id = 'pro';           -- mensual
update public.plans set price_pen = 299  where id = 'personalizado'; -- mensual, precio base ("desde")
update public.plans set price_pen = 4990 where id = 'permanente';    -- pago único

-- Solo lo que se muestra en la portada: planes activos, sin datos internos (cuántas clínicas, etc.).
create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'period', p.period, 'price_pen', p.price_pen,
    'max_users', p.max_users, 'max_doctors', p.max_doctors, 'max_sedes', p.max_sedes,
    'storage_mb', p.storage_mb, 'modules', p.modules) order by p.sort, p.id), '[]'::jsonb)
  from public.plans p where p.active
$$;
revoke all on function public.public_plans() from public;
grant execute on function public.public_plans() to anon, authenticated;

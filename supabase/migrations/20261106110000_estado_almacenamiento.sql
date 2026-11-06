-- Estado del almacenamiento para el administrador: cuánto ocupan los documentos de pacientes, los medios del sitio y la base de datos.
create or replace function public.storage_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c uuid;
begin
  select s.clinic_id into c from public.staff s where s.user_id = me and s.active and private.is_admin(s.clinic_id) limit 1;
  if me is null or c is null then raise exception 'solo_admin' using errcode = '42501'; end if;
  return jsonb_build_object(
    'files_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'patient-files' and (storage.foldername(o.name))[1] = c::text), 0),
    'files_count', (select count(*) from storage.objects o where o.bucket_id = 'patient-files' and (storage.foldername(o.name))[1] = c::text),
    'media_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'clinic-media' and (storage.foldername(o.name))[1] = c::text), 0),
    'db_bytes', pg_database_size(current_database()),
    'conns', (select count(*) from pg_stat_activity a where a.datname = current_database()),
    'max_conns', (select setting::int from pg_settings where name = 'max_connections'),
    'active', (select count(*) from pg_stat_activity a where a.datname = current_database() and a.state = 'active' and a.pid <> pg_backend_pid()),
    'cache_hit', (select round(100.0 * sum(blks_hit) / nullif(sum(blks_hit + blks_read), 0), 2) from pg_stat_database where datname = current_database()),
    'top', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
      select f.name, (o.metadata ->> 'size')::bigint as size
        from public.patient_files f join storage.objects o on o.bucket_id = 'patient-files' and o.name = f.storage_path
       where f.clinic_id = c order by size desc limit 5) t)
  );
end $$;
revoke all on function public.storage_status() from public, anon;
grant execute on function public.storage_status() to authenticated;

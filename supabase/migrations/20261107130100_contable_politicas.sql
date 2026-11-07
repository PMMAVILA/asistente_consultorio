-- Perfil Contable: solo lectura y sin datos clínicos, exigido en la base de datos (no solo en pantalla).
create or replace function private.is_contable(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.rol = 'Contable' and s.clinic_id = c)
$$;
create or replace function private.is_contable_txt(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.rol = 'Contable' and s.clinic_id::text = c)
$$;
revoke all on function private.is_contable(uuid), private.is_contable_txt(text) from public;
grant execute on function private.is_contable(uuid), private.is_contable_txt(text) to authenticated;

do $$
declare t text;
begin
  -- Sin escritura en ninguna tabla de la empresa
  foreach t in array array['appointments','clinic_docs','clinical_notes','clinics','expenses','outbox','patient_files','patient_records','patients','payments','push_subscriptions','staff'] loop
    if t = 'clinics' then
      execute format('create policy %I on public.%I as restrictive for update to authenticated using (not private.is_contable(id))', t || '_nocontable_u', t);
      continue;
    end if;
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not private.is_contable(clinic_id))', t || '_nocontable_i', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not private.is_contable(clinic_id))', t || '_nocontable_u', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not private.is_contable(clinic_id))', t || '_nocontable_d', t);
  end loop;
  -- Sin lectura de datos clínicos ni de agenda/mensajes
  foreach t in array array['appointments','clinical_notes','clinical_note_audit','patient_files','outbox','push_subscriptions','patients'] loop
    execute format('create policy %I on public.%I as restrictive for select to authenticated using (not private.is_contable(clinic_id))', t || '_nocontable_s', t);
  end loop;
end $$;

-- De la ficha solo el plan de tratamiento (para cuentas por cobrar); nunca anamnesis ni odontograma.
create policy patient_records_nocontable_s on public.patient_records as restrictive for select to authenticated
  using (not private.is_contable(clinic_id) or kind = 'plan');

-- Pacientes para el Contable: solo nombre, DNI y teléfono (sin alertas médicas).
create or replace function public.accounting_patients() returns table (id bigint, name text, dni text, phone text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.dni, p.phone from public.patients p
   where p.clinic_id in (select private.my_clinics())
$$;
revoke all on function public.accounting_patients() from public, anon;
grant execute on function public.accounting_patients() to authenticated;

-- Archivos de pacientes (almacenamiento): el Contable no lee, sube ni borra.
create policy "patient files: contable no" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'patient-files' or not private.is_contable_txt((storage.foldername(name))[1]))
  with check (bucket_id <> 'patient-files' or not private.is_contable_txt((storage.foldername(name))[1]));

-- El Contable no reserva números de comprobante.
create or replace function public.reserve_receipt_numbers(p_n integer default 5) returns integer
language plpgsql security definer set search_path = '' as $$
declare c uuid; n integer := least(greatest(coalesce(p_n, 5), 1), 50); top integer; res integer;
begin
  select clinic_id into c from public.staff where user_id = (select auth.uid()) and active and rol <> 'Contable' limit 1;
  if c is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select coalesce(max(nullif(substring(no from '(\d+)$'), '')::integer), 123) into top from public.payments where clinic_id = c;
  insert into public.receipt_counters(clinic_id, last) values (c, greatest(top, 123) + n)
  on conflict (clinic_id) do update set last = greatest(public.receipt_counters.last, greatest(top, 123)) + n
  returning last into res;
  return res - n + 1;
end $$;

-- Misma restricción en las versiones 2 y de liberación (se parchea la definición vigente).
do $$
declare f text; d text;
begin
  foreach f in array array['public.reserve_receipt_numbers_v2(integer)', 'public.release_receipt_numbers(integer[])'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := replace(d, 'where user_id = me and active limit 1', 'where user_id = me and active and rol <> ''Contable'' limit 1');
    execute d;
  end loop;
end $$;

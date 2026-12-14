-- Endurecimiento de seguridad (auditoría 2026-12-14).

-- 1) Reserva web: no revela datos de una ficha a quien solo conoce el número de documento.
create or replace function public.public_book_core(
  p_slug text, p_doctor integer, p_date date, p_slot integer, p_dur integer, p_service text, p_name text, p_dni text, p_phone text,
  p_email text default null, p_doc_type text default '1', p_birth date default null,
  p_apo_tipo text default null, p_apo_dni text default null, p_apo_nom text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c uuid; docs int[]; doc int; pid bigint; aid bigint; tok uuid; pname text; existing boolean := false;
  today date := private.lima_today(); tries int := 0;
  nm text := btrim(coalesce(p_name, '')); ph text := btrim(coalesce(p_phone, '')); em text := nullif(btrim(coalesce(p_email, '')), '');
  dt text := coalesce(nullif(p_doc_type, ''), '1'); dn text := upper(btrim(coalesce(p_dni, '')));
  an text := btrim(regexp_replace(coalesce(p_apo_nom, ''), '\s+', ' ', 'g')); ad text := upper(btrim(coalesce(p_apo_dni, '')));
  minor boolean := false; v jsonb; pphone text; ajeno boolean := false;
begin
  select id into c from public.clinics where slug = p_slug;
  if c is null then raise exception 'clinic_not_found' using errcode = 'P0001'; end if;
  if char_length(nm) < 5 or char_length(nm) > 120 then raise exception 'invalid_name' using errcode = 'P0001'; end if;
  if dt not in ('1', '4', '7') then raise exception 'invalid_doc_type' using errcode = 'P0001'; end if;
  if not private.doc_ok(dt, dn) then raise exception 'invalid_dni' using errcode = 'P0001'; end if;
  if p_birth is not null then
    if p_birth > today or p_birth < today - 43830 then raise exception 'invalid_birth' using errcode = 'P0001'; end if;
    minor := p_birth > (today - interval '18 years')::date;
  end if;
  if minor then
    if coalesce(p_apo_tipo, '') not in ('1', '4', '7') or not private.doc_ok(p_apo_tipo, ad)
       or an !~ '^\S{2,}( \S{2,})+$' or char_length(an) > 120 then
      raise exception 'guardian_required' using errcode = 'P0001';
    end if;
  end if;
  if regexp_replace(ph, '\D', '', 'g') !~ '^\d{9,15}$' then raise exception 'invalid_phone' using errcode = 'P0001'; end if;
  if em is not null and (em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(em) > 160) then raise exception 'invalid_email' using errcode = 'P0001'; end if;
  if p_date is null or p_date < today or p_date > today + 60 or extract(dow from p_date) = 0 then raise exception 'invalid_date' using errcode = 'P0001'; end if;
  if p_slot is null or p_dur is null or p_slot < 0 or p_slot > 95 or p_dur < 1 or p_dur > 8 or p_slot + p_dur > 96 then raise exception 'invalid_slot' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_service, '')) not between 1 and 120 or not private.service_ok(c, p_service) then raise exception 'invalid_service' using errcode = 'P0001'; end if;
  if (select count(*) from public.appointments a
       where a.clinic_id = c and a.dni = dn and a.web and a.date >= today
         and a.status in ('pendiente', 'confirmada', 'reprogramada')) >= 3 then
    raise exception 'too_many_pending' using errcode = 'P0001';
  end if;

  docs := private.clinic_doctors(c);
  if p_doctor is null then
    select d into doc from unnest(docs) d
     where not exists (
       select 1 from public.appointments a
        where a.clinic_id = c and a.doctor_id = d and a.date = p_date and a.status <> 'cancelada'
          and int4range(a.slot::int, (a.slot + a.dur)::int) && int4range(p_slot, p_slot + p_dur))
     limit 1;
    if doc is null then raise exception 'slot_taken' using errcode = 'P0001'; end if;
  elsif p_doctor = any (docs) then
    doc := p_doctor;
  else
    raise exception 'invalid_doctor' using errcode = 'P0001';
  end if;

  -- Identifica al paciente por número de documento: si ya existe se usa su ficha (y su nombre registrado); si no, se registra.
  select id, name, phone into pid, pname, pphone from public.patients where clinic_id = c and dni = dn order by created_at limit 1;
  -- Solo se usa la ficha existente si el celular coincide con el registrado (mismo requisito que «Mis citas»):
  -- quien solo conoce un número de documento no puede ver el nombre registrado ni tocar la ficha.
  if pid is not null and right(regexp_replace(coalesce(pphone, ''), '\D', '', 'g'), 9) <> right(regexp_replace(ph, '\D', '', 'g'), 9) then
    pid := null; pname := nm; ajeno := true;
  end if;
  if ajeno then
    null; -- la cita queda con el nombre escrito; el personal la enlaza a la ficha al atenderla
  elsif pid is not null then
    existing := true;
    -- Los datos que ya tiene la clínica no se pisan: solo se completan el correo y el tipo de documento si faltaban.
    update public.patients set email = coalesce(nullif(email, ''), em), doc_type = coalesce(doc_type, dt)
     where clinic_id = c and id = pid and (coalesce(email, '') = '' and em is not null or doc_type is null);
  else
    pid := private.new_id();
    pname := nm;
    insert into public.patients (clinic_id, id, name, dni, doc_type, phone, email, web) values (c, pid, nm, dn, dt, ph, em, true);
  end if;

  -- Fecha de nacimiento y apoderado van a la historia inicial; lo que ya estaba escrito no se pisa.
  if p_birth is not null and not ajeno then
    v := jsonb_build_object('fnac', to_char(p_birth, 'YYYY-MM-DD'));
    if minor then v := v || jsonb_build_object('apo_tipo', p_apo_tipo, 'apo_dni', ad, 'apo_nom', an); end if;
    insert into public.patient_records (clinic_id, patient_id, kind, value)
    values (c, pid, 'anamnesis', jsonb_build_object('v', v, 'yn', '{}'::jsonb, 'at', (extract(epoch from now()) * 1000)::bigint))
    on conflict (clinic_id, patient_id, kind) do update
      set value = jsonb_set(public.patient_records.value, '{v}', v || coalesce(
            (select jsonb_object_agg(k, x) from jsonb_each(public.patient_records.value -> 'v') e(k, x) where x <> '""'::jsonb), '{}'::jsonb), true);
  end if;

  loop
    aid := private.new_id() + tries;
    begin
      insert into public.appointments (clinic_id, id, date, doctor_id, slot, dur, patient_name, service, status, web, dni, phone)
      values (c, aid, p_date, doc, p_slot, p_dur, pname, p_service, 'pendiente', true, dn, ph)
      returning public_token into tok;
      exit;
    exception
      when exclusion_violation then raise exception 'slot_taken' using errcode = 'P0001';
      when unique_violation then
        tries := tries + 1;
        if tries > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('id', aid, 'token', tok, 'doctor_id', doc, 'date', p_date, 'slot', p_slot, 'existing', existing, 'patient', pname);
end $$;

-- 2) Comprobantes SUNAT: un solo envío a la vez por cobro (dos clics o dos equipos no emiten dos boletas por el mismo pago).
create table if not exists private.sunat_locks (
  clinic_id uuid not null,
  payment_no text not null,
  until timestamptz not null,
  primary key (clinic_id, payment_no)
);
revoke all on private.sunat_locks from public, anon, authenticated;

create or replace function public.sunat_lock_payment(p_clinic uuid, p_payment_no text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_clinic not in (select private.my_clinics()) then raise exception 'sin acceso'; end if;
  if coalesce(p_payment_no, '') = '' then return true; end if;
  delete from private.sunat_locks where until < now() - interval '1 day';
  insert into private.sunat_locks (clinic_id, payment_no, until) values (p_clinic, p_payment_no, now() + interval '3 minutes')
  on conflict (clinic_id, payment_no) do update set until = excluded.until where private.sunat_locks.until < now();
  return found;
end $$;
revoke all on function public.sunat_lock_payment(uuid, text) from public, anon;
grant execute on function public.sunat_lock_payment(uuid, text) to authenticated;

create or replace function public.sunat_unlock_payment(p_clinic uuid, p_payment_no text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_clinic not in (select private.my_clinics()) then raise exception 'sin acceso'; end if;
  delete from private.sunat_locks where clinic_id = p_clinic and payment_no = p_payment_no;
end $$;
revoke all on function public.sunat_unlock_payment(uuid, text) from public, anon;
grant execute on function public.sunat_unlock_payment(uuid, text) to authenticated;

-- Cada comprobante queda a nombre de quien lo registró (no se puede registrar a nombre de otro).
alter policy sunat_documents_insert on public.sunat_documents
  with check (clinic_id in (select private.my_clinics()) and created_by = (select auth.uid()) and (doc_type <> '07' or private.is_admin(clinic_id)));

-- 3) Aviso del linter: función sin search_path fijo.
alter function private.doc_ok(text, text) set search_path = '';

-- 4) Doble factor (TOTP): quien lo activó solo accede a los datos con la sesión verificada con el código (aal2).
--    Todas las políticas pasan por estas funciones, así que la regla vale en toda la base, no solo en la pantalla.
create or replace function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
$$;
revoke all on function private.mfa_ok() from public;
grant execute on function private.mfa_ok() to authenticated;

create or replace function private.my_clinics() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select clinic_id from public.staff where user_id = (select auth.uid()) and active and private.mfa_ok()
$$;

create or replace function private.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff
    where user_id = (select auth.uid()) and clinic_id = c and active and rol = 'Administrador'
  ) and private.mfa_ok()
$$;

create or replace function private.is_admin_txt(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.rol = 'Administrador' and s.clinic_id::text = c)
     and private.mfa_ok()
$$;

create or replace function private.is_member_txt(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()) and s.active and s.clinic_id::text = c)
     and private.mfa_ok()
$$;

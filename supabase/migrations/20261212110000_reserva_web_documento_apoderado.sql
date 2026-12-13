-- Reserva web: tipo de documento (DNI, carné de extranjería, pasaporte), fecha de nacimiento y apoderado de menores.
-- Compatible hacia atrás: los parámetros nuevos son opcionales (la web anterior sigue reservando con DNI).
-- También completa el tipo de documento de pacientes antiguos (8 dígitos => DNI) y amplía la consulta pública a los nuevos tipos.

update public.patients set doc_type = '1' where doc_type is null and dni ~ '^\d{8}$';

create or replace function private.doc_ok(t text, n text) returns boolean language sql immutable as $$
  select case t when '1' then coalesce(n, '') ~ '^\d{8}$'
                when '4' then coalesce(n, '') ~ '^[A-Z0-9]{9,12}$'
                when '7' then coalesce(n, '') ~ '^[A-Z0-9]{6,12}$'
                else false end
$$;

drop function public.public_book(text,integer,date,integer,integer,text,text,text,text,text);
drop function public.public_book_core(text,integer,date,integer,integer,text,text,text,text,text);

create function public.public_book_core(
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
  minor boolean := false; v jsonb;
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
  select id, name into pid, pname from public.patients where clinic_id = c and dni = dn order by created_at limit 1;
  if pid is not null then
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
  if p_birth is not null then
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
revoke all on function public.public_book_core(text,integer,date,integer,integer,text,text,text,text,text,text,date,text,text,text) from public, anon, authenticated;

create function public.public_book(
  p_slug text, p_doctor integer, p_date date, p_slot integer, p_dur integer, p_service text, p_name text, p_dni text, p_phone text,
  p_email text default null, p_doc_type text default '1', p_birth date default null,
  p_apo_tipo text default null, p_apo_dni text default null, p_apo_nom text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.book_guard(upper(btrim(coalesce(p_dni, ''))));
  return public.public_book_core(p_slug, p_doctor, p_date, p_slot, p_dur, p_service, p_name, p_dni, p_phone, p_email, p_doc_type, p_birth, p_apo_tipo, p_apo_dni, p_apo_nom);
end $$;
revoke all on function public.public_book(text,integer,date,integer,integer,text,text,text,text,text,text,date,text,text,text) from public;
grant execute on function public.public_book(text,integer,date,integer,integer,text,text,text,text,text,text,date,text,text,text) to anon, authenticated;

-- Consulta pública (Mi cita / Clientes): acepta también carné de extranjería y pasaporte (6 a 12 letras o números).
do $m$
declare d text; n int := 0;
begin
  for d in select pg_get_functiondef(p.oid) from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname in ('public_lookup', 'public_portal') loop
    if position($a$coalesce(p_dni, '') !~ '^\d{8}$'$a$ in d) = 0 then raise exception 'definición inesperada'; end if;
    d := replace(d, $a$if coalesce(p_dni, '') !~ '^\d{8}$'$a$,
                    $b$p_dni := upper(btrim(coalesce(p_dni, '')));
  if p_dni !~ '^[A-Z0-9]{6,12}$'$b$);
    execute d;
    n := n + 1;
  end loop;
  if n <> 2 then raise exception 'se esperaban 2 funciones'; end if;
end $m$;

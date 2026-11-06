-- Restaurar desde un respaldo (solo administradores). NUNCA borra nada: solo recupera lo que falta ('missing') o, además,
-- vuelve a poner la versión de la copia en las filas que cambiaron ('overwrite'). Todo ocurre en una sola transacción:
-- si algo falla, no queda nada a medias. Con p_dry = true solo calcula lo que haría (no escribe).
-- No toca: personal (staff), auditorías, contador de comprobantes, suscripciones. La configuración (clinic_docs) solo si se pide.
create or replace function private.restore_run(c uuid, d jsonb, p_mode text, p_docs boolean) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  spec text[] := array['patients|clinic_id,id', 'appointments|clinic_id,id', 'payments|clinic_id,id', 'patient_records|clinic_id,patient_id,kind',
                       'clinical_notes|clinic_id,id', 'patient_files|clinic_id,id', 'outbox|clinic_id,id', 'clinic_docs|clinic_id,key'];
  s text; t text; pk text; sets text; cond text; e jsonb; e2 jsonb; res jsonb := '{}'::jsonb;
  ins int; upd int; skp int; errs text[]; differs boolean;
begin
  foreach s in array spec loop
    t := split_part(s, '|', 1); pk := split_part(s, '|', 2);
    if t = 'clinic_docs' and not p_docs then continue; end if;
    select string_agg(format('%I = excluded.%I', a.attname, a.attname), ', ' order by a.attnum) into sets
      from pg_attribute a
     where a.attrelid = ('public.' || t)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attname <> all (string_to_array(pk, ','));
    select string_agg(format('x.%I = r.%I', k, k), ' and ') into cond from unnest(string_to_array(pk, ',')) k;
    ins := 0; upd := 0; skp := 0; errs := '{}';
    for e in select value from jsonb_array_elements(coalesce(d -> 'tables' -> t, '[]'::jsonb)) loop
      e := jsonb_set(e, '{clinic_id}', to_jsonb(c));
      begin
        execute format('select (to_jsonb(x) - ''updated_at'') is distinct from (to_jsonb(r) - ''updated_at'') from public.%I x, jsonb_populate_record(null::public.%I, $1) r where %s limit 1', t, t, cond) into differs using e;
        if differs is null then
          begin
            execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', t, t) using e;
          exception when foreign_key_violation then
            if t <> 'clinical_notes' then raise; end if;
            -- el autor (personal) ya no existe: se recupera la nota sin ese vínculo
            e2 := jsonb_set(jsonb_set(e, '{author}', 'null'::jsonb), '{created_by}', 'null'::jsonb);
            execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', t, t) using e2;
          end;
          ins := ins + 1;
        elsif differs and p_mode = 'overwrite' then
          execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict (%s) do update set %s', t, t, pk, sets) using e;
          upd := upd + 1;
        end if;
      exception when others then
        skp := skp + 1;
        if coalesce(array_length(errs, 1), 0) < 3 then errs := errs || sqlerrm; end if;
      end;
    end loop;
    res := res || jsonb_build_object(t, jsonb_build_object('inserted', ins, 'updated', upd, 'skipped', skp, 'errors', to_jsonb(errs)));
  end loop;
  return res;
end $$;
revoke all on function private.restore_run(uuid, jsonb, text, boolean) from public, anon, authenticated;

create or replace function public.restore_backup(p_data jsonb, p_mode text default 'missing', p_docs boolean default false, p_dry boolean default true) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  me uuid := (select auth.uid()); c uuid; res jsonb; nm text; i int := 0; u int := 0; k int := 0; v jsonb;
begin
  if me is null then raise exception 'no_session' using errcode = '42501'; end if;
  begin
    c := (p_data -> 'clinic' ->> 'id')::uuid;
  exception when others then
    raise exception 'copia_invalida' using errcode = 'P0001';
  end;
  if c is null or jsonb_typeof(p_data -> 'tables') is distinct from 'object' then raise exception 'copia_invalida' using errcode = 'P0001'; end if;
  if not private.is_admin(c) then raise exception 'solo_admin' using errcode = '42501'; end if;
  if p_mode not in ('missing', 'overwrite') then raise exception 'modo_invalido' using errcode = 'P0001'; end if;
  begin
    res := private.restore_run(c, p_data, p_mode, coalesce(p_docs, false));
    if p_dry then raise exception 'simulacion' using errcode = 'RDRY0'; end if;
  exception when sqlstate 'RDRY0' then
    null; -- se deshace todo lo escrito; res conserva el resumen
  end;
  if not p_dry then
    for v in select value from jsonb_each(res) loop
      i := i + (v ->> 'inserted')::int; u := u + (v ->> 'updated')::int; k := k + (v ->> 'skipped')::int;
    end loop;
    select s.nom into nm from public.staff s where s.user_id = me and s.clinic_id = c limit 1;
    insert into public.backup_runs (clinic_id, ok, file, counts)
    values (c, true, 'Restauración (' || case p_mode when 'overwrite' then 'recuperar y corregir' else 'recuperar lo que falta' end || ') por ' || coalesce(nm, 'administrador'),
            jsonb_build_object('restaurados', i, 'corregidos', u, 'omitidos', k));
  end if;
  return jsonb_build_object('dry', p_dry, 'tables', res);
end $$;
revoke all on function public.restore_backup(jsonb, text, boolean, boolean) from public, anon;
grant execute on function public.restore_backup(jsonb, text, boolean, boolean) to authenticated;

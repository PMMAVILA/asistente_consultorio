-- Los egresos entran a la restauración desde un respaldo. Al restaurar, la base conserva quién registró y quién anuló cada compra
-- (en un uso normal esos datos los fija el disparador). La marca de «estoy restaurando» solo la puede poner la propia función de
-- restauración (tabla privada, por transacción): nadie más puede falsificar el autor de un egreso.
create table if not exists private.restore_flag (txid bigint primary key, at timestamptz not null default now());
revoke all on private.restore_flag from public, anon, authenticated;

create or replace function private.expenses_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); nm text; restoring boolean := exists (select 1 from private.restore_flag where txid = txid_current());
begin
  if restoring then
    if new.created_by is not null and not exists (select 1 from auth.users u where u.id = new.created_by) then new.created_by := null; end if;
    if tg_op = 'UPDATE' then new.created_by := old.created_by; new.by_name := old.by_name; end if;
    return new;
  end if;
  select s.nom into nm from public.staff s where s.user_id = me and s.clinic_id = new.clinic_id limit 1;
  if tg_op = 'INSERT' then
    new.created_by := me;
    new.by_name := coalesce(nm, case when me is null then 'sistema' else 'usuario sin ficha' end);
    new.voided_at := null; new.voided_by := null;
  else
    new.created_by := old.created_by; new.by_name := old.by_name;
    if new.voided and not old.voided then new.voided_at := now(); new.voided_by := coalesce(nm, 'administrador');
    elsif not new.voided then new.voided_at := null; new.voided_by := null;
    else new.voided_at := old.voided_at; new.voided_by := old.voided_by; end if;
  end if;
  return new;
end $$;

create or replace function private.restore_run(c uuid, d jsonb, p_mode text, p_docs boolean) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  spec text[] := array['patients|clinic_id,id', 'appointments|clinic_id,id', 'payments|clinic_id,id', 'patient_records|clinic_id,patient_id,kind',
                       'clinical_notes|clinic_id,id', 'patient_files|clinic_id,id', 'expenses|clinic_id,id', 'outbox|clinic_id,id', 'clinic_docs|clinic_id,key'];
  s text; t text; pk text; sets text; cond text; e jsonb; e2 jsonb; res jsonb := '{}'::jsonb;
  ins int; upd int; skp int; errs text[]; differs boolean;
begin
  delete from private.restore_flag where at < now() - interval '1 day';
  insert into private.restore_flag (txid) values (txid_current()) on conflict do nothing;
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

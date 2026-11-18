-- El odontograma inicial fijado es inalterable: solo un administrador puede modificarlo o eliminarlo.
-- Cualquiera puede seguir agregando observaciones y registro de cambios (obs, log) y trabajar la evolución.
create or replace function private.guard_odontograma_inicial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  restoring boolean := exists (select 1 from private.restore_flag where txid = txid_current());
  oldi jsonb; newi jsonb;
begin
  if restoring or (select auth.uid()) is null then return coalesce(new, old); end if;
  if old.kind <> 'odontogram' or old.value #> '{v2,initial,locked}' is null or private.is_admin(old.clinic_id) then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then raise exception 'odontograma_inicial_fijado' using errcode = 'P0001'; end if;
  oldi := (old.value #> '{v2,initial}') - 'obs' - 'log';
  newi := (new.value #> '{v2,initial}') - 'obs' - 'log';
  if newi is distinct from oldi then raise exception 'odontograma_inicial_fijado' using errcode = 'P0001'; end if;
  return new;
end $$;

drop trigger if exists patient_records_guard_odontograma on public.patient_records;
create trigger patient_records_guard_odontograma before update or delete on public.patient_records
  for each row execute function private.guard_odontograma_inicial();

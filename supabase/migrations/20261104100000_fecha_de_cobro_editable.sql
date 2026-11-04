-- Cualquier miembro del personal puede cambiar la FECHA de un cobro (ingreso retroactivo de pagos); monto, método, anulación y
-- eliminación siguen siendo solo del administrador. La regla vive en la base (disparador), no en la pantalla, y el cambio queda en el historial.
alter table public.payment_audit add column if not exists old_at timestamptz;
alter table public.payment_audit add column if not exists new_at timestamptz;

-- 1) Quien no es administrador solo puede cambiar `at`, y no hacia el futuro.
create or replace function private.payments_guard_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(new.clinic_id) then
    if (to_jsonb(old) - 'at') is distinct from (to_jsonb(new) - 'at') then
      raise exception 'solo_admin_corrige_cobros' using errcode = '42501';
    end if;
  end if;
  if new.at is distinct from old.at and new.at > now() + interval '1 day' then
    raise exception 'fecha_futura' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.payments_guard_update() from public;

create or replace trigger a_payments_guard before update on public.payments for each row execute function private.payments_guard_update();

-- 2) Cualquier miembro de la clínica puede actualizar (el disparador limita qué); borrar sigue siendo solo del administrador.
alter policy payments_update on public.payments
  using (clinic_id in (select private.my_clinics()))
  with check (clinic_id in (select private.my_clinics()));

-- 3) El historial también registra el cambio de fecha.
create or replace function private.audit_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  nm text;
  act text;
  c uuid := coalesce(new.clinic_id, old.clinic_id);
begin
  select s.nom into nm from public.staff s where s.user_id = me and s.clinic_id = c limit 1;
  if tg_op = 'DELETE' then
    act := 'eliminado';
  elsif old.voided is distinct from new.voided then
    act := case when new.voided then 'anulado' else 'restablecido' end;
  elsif old.amount is distinct from new.amount or old.method is distinct from new.method or old.at is distinct from new.at then
    act := 'corregido';
  else
    return new;
  end if;
  insert into public.payment_audit (clinic_id, payment_id, receipt_no, patient, concept, action, old_amount, new_amount, old_method, new_method, old_at, new_at, by_user, by_name)
  values (c, coalesce(new.id, old.id), coalesce(new.no, old.no), coalesce(new.patient, old.patient), coalesce(new.concept, old.concept), act,
          old.amount, case when tg_op = 'DELETE' then null else new.amount end, old.method, case when tg_op = 'DELETE' then null else new.method end,
          old.at, case when tg_op = 'DELETE' then null else new.at end,
          me, coalesce(nm, case when me is null then 'sistema' else 'usuario sin ficha' end));
  return coalesce(new, old);
end $$;

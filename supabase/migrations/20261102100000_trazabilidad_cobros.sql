-- Trazabilidad de correcciones de cobros y permiso solo para administradores.
-- Cada corrección, anulación, restablecimiento o eliminación de un cobro queda registrada (quién, cuándo, qué cambió) por un
-- disparador de la propia base: no depende de la pantalla y nadie puede editar ni borrar el historial.
create table if not exists public.payment_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  payment_id bigint not null,
  receipt_no text,
  patient text,
  concept text,
  action text not null check (action in ('corregido', 'anulado', 'restablecido', 'eliminado')),
  old_amount numeric(10, 2),
  new_amount numeric(10, 2),
  old_method text,
  new_method text,
  by_user uuid,
  by_name text
);
create index if not exists payment_audit_payment on public.payment_audit (clinic_id, payment_id, at desc);
alter table public.payment_audit enable row level security;
-- Solo lectura para los administradores de la clínica; sin políticas de escritura (únicamente escribe el disparador).
create policy payment_audit_select on public.payment_audit for select to authenticated using (private.is_admin(clinic_id));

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
  elsif old.amount is distinct from new.amount or old.method is distinct from new.method then
    act := 'corregido';
  else
    return new;
  end if;
  insert into public.payment_audit (clinic_id, payment_id, receipt_no, patient, concept, action, old_amount, new_amount, old_method, new_method, by_user, by_name)
  values (c, coalesce(new.id, old.id), coalesce(new.no, old.no), coalesce(new.patient, old.patient), coalesce(new.concept, old.concept), act,
          old.amount, case when tg_op = 'DELETE' then null else new.amount end, old.method, case when tg_op = 'DELETE' then null else new.method end,
          me, coalesce(nm, case when me is null then 'sistema' else 'usuario sin ficha' end));
  return coalesce(new, old);
end $$;

create or replace trigger payments_audit after update or delete on public.payments for each row execute function private.audit_payment();

-- Solo un administrador puede modificar o eliminar cobros ya registrados (registrar uno nuevo sigue abierto a todo el personal).
alter policy payments_update on public.payments using (private.is_admin(clinic_id)) with check (private.is_admin(clinic_id));
alter policy payments_delete on public.payments using (private.is_admin(clinic_id));

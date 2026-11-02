-- Todo cobro nuevo debe ir enlazado a un tratamiento del plan de un paciente: así el perfil del paciente y Finanzas muestran siempre el mismo monto.
create or replace function private.require_payment_link() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.item_id is null or new.item_id = '' or new.patient_id is null then
    raise exception 'payment_not_linked' using errcode = '23514', hint = 'Un cobro debe ir enlazado a un tratamiento del paciente';
  end if;
  return new;
end $$;

create or replace trigger payments_require_link before insert on public.payments for each row execute function private.require_payment_link();

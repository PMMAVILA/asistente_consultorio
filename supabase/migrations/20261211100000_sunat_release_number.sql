-- Devuelve el correlativo reservado cuando SUNAT rechazó el envío por credenciales/permisos
-- (nunca llegó a procesar el comprobante). Solo si sigue siendo el último número de la serie.
create or replace function public.sunat_release_number(p_clinic uuid, p_serie text, p_numero integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_clinic not in (select private.my_clinics()) then raise exception 'sin acceso'; end if;
  if exists (select 1 from public.sunat_documents where clinic_id = p_clinic and serie = p_serie and numero = p_numero) then
    return false;
  end if;
  update public.sunat_series set last_number = last_number - 1
   where clinic_id = p_clinic and serie = p_serie and last_number = p_numero
  returning 1 into n;
  return n is not null;
end $$;
revoke all on function public.sunat_release_number(uuid, text, integer) from public, anon;
grant execute on function public.sunat_release_number(uuid, text, integer) to authenticated;

-- Un usuario puede tener varios perfiles (por ejemplo, el dueño es Administrador y Doctor).
-- `rol` es el perfil principal (el de más alcance: Administrador > Doctor > Asistente > Contable) y `roles` guarda todos los que tiene.
alter table public.staff add column if not exists roles public.staff_role[] not null default '{}';

create or replace function private.assign_agenda() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.rol = 'Doctor' or 'Doctor' = any(new.roles)) and new.agenda_id is null then
    select coalesce(max(agenda_id), 0) + 1 into new.agenda_id from public.staff where clinic_id = new.clinic_id;
  end if;
  return new;
end $$;
drop trigger if exists staff_assign_agenda on public.staff;
create trigger staff_assign_agenda before insert or update of rol, roles, agenda_id on public.staff
  for each row execute function private.assign_agenda();

create or replace function private.clinic_doctors(c uuid) returns int[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array(
    select s.agenda_id from public.staff s
     where s.clinic_id = c and (s.rol = 'Doctor' or 'Doctor' = any(s.roles)) and s.active and s.agenda_id is not null
     order by s.agenda_id), '{}')
$$;

create or replace function public.public_site(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clinic', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug),
    'brand', (select d.value from public.clinic_docs d where d.clinic_id = c.id and d.key = 'brand'),
    'media', (select d.value from public.clinic_docs d where d.clinic_id = c.id and d.key = 'media'),
    'doctors', coalesce((select jsonb_agg(jsonb_build_object('id', s.agenda_id, 'nom', s.nom, 'cmp', s.cmp, 'titulo', coalesce(s.titulo, '')) order by s.agenda_id)
                           from public.staff s where s.clinic_id = c.id and (s.rol = 'Doctor' or 'Doctor' = any(s.roles)) and s.active and s.agenda_id is not null), '[]'::jsonb)
  )
  from public.clinics c where c.slug = p_slug
$$;

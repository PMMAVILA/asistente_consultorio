-- Historia clínica evolutiva: cada sesión se registra con fecha, procedimiento narrado, odontólogo y aportes,
-- y cada corrección o eliminación de un registro deja huella (quién, cuándo y el texto anterior).
alter table public.clinical_notes
  add column if not exists doctor text,
  add column if not exists appt_id bigint,
  add column if not exists aporte numeric(10, 2) check (aporte is null or aporte >= 0),
  add column if not exists author uuid references public.staff(id) on delete set null,
  add column if not exists edited_at timestamptz;
create index if not exists clinical_notes_author on public.clinical_notes (author);

-- Registrar es libre para el personal; corregir o eliminar un registro solo lo hace su autor o un administrador.
alter policy clinical_notes_update on public.clinical_notes
  using (private.is_admin(clinic_id) or author in (select s.id from public.staff s where s.user_id = (select auth.uid())))
  with check (private.is_admin(clinic_id) or author in (select s.id from public.staff s where s.user_id = (select auth.uid())));
alter policy clinical_notes_delete on public.clinical_notes
  using (private.is_admin(clinic_id) or author in (select s.id from public.staff s where s.user_id = (select auth.uid())));

create table if not exists public.clinical_note_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  note_id bigint not null,
  patient_id bigint not null,
  action text not null check (action in ('editado', 'eliminado')),
  old_text text,
  old_date date,
  old_doctor text,
  new_text text,
  new_date date,
  new_doctor text,
  by_user uuid,
  by_name text
);
create index if not exists clinical_note_audit_note on public.clinical_note_audit (clinic_id, note_id, at desc);
alter table public.clinical_note_audit enable row level security;
create policy clinical_note_audit_select on public.clinical_note_audit for select to authenticated using (private.is_admin(clinic_id));

create or replace function private.audit_clinical_note() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); nm text; act text;
begin
  select s.nom into nm from public.staff s where s.user_id = me and s.clinic_id = old.clinic_id limit 1;
  if tg_op = 'DELETE' then
    act := 'eliminado';
  elsif old.text is distinct from new.text or old.date is distinct from new.date or old.doctor is distinct from new.doctor then
    act := 'editado';
  else
    return new;
  end if;
  insert into public.clinical_note_audit (clinic_id, note_id, patient_id, action, old_text, old_date, old_doctor, new_text, new_date, new_doctor, by_user, by_name)
  values (old.clinic_id, old.id, old.patient_id, act, old.text, old.date, old.doctor,
          case when tg_op = 'DELETE' then null else new.text end, case when tg_op = 'DELETE' then null else new.date end, case when tg_op = 'DELETE' then null else new.doctor end,
          me, coalesce(nm, case when me is null then 'sistema' else 'usuario sin ficha' end));
  return coalesce(new, old);
end $$;

create or replace trigger clinical_notes_audit after update or delete on public.clinical_notes for each row execute function private.audit_clinical_note();

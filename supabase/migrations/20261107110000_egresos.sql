-- Egresos (registro de compras): suministros (enlazados al inventario) y servicios o terceros.
-- Cualquier miembro del personal registra; corregir/anular/eliminar es solo del administrador. Quién registró y quién anuló lo fija la base, no la pantalla.
create table if not exists public.expenses (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  id bigint not null,
  date date not null,
  at timestamptz not null default now(),
  kind text not null check (kind in ('suministro', 'servicio')),
  category text not null check (char_length(category) between 1 and 80),
  supplier text not null check (char_length(supplier) between 2 and 120),
  ruc text check (ruc is null or ruc ~ '^\d{11}$'),
  doc_type text not null check (doc_type in ('Factura', 'Boleta', 'Recibo', 'Sin comprobante')),
  doc_no text check (doc_no is null or char_length(doc_no) <= 40),
  concept text not null check (char_length(concept) between 1 and 500),
  lines jsonb,
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('Efectivo', 'Yape', 'Plin', 'Tarjeta', 'Transferencia')),
  note text check (note is null or char_length(note) <= 500),
  voided boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  by_name text,
  voided_at timestamptz,
  voided_by text,
  primary key (clinic_id, id)
);
create index if not exists expenses_date on public.expenses (clinic_id, date desc);
alter table public.expenses enable row level security;
create policy expenses_select on public.expenses for select to authenticated using (clinic_id in (select private.my_clinics()));
create policy expenses_insert on public.expenses for insert to authenticated with check (clinic_id in (select private.my_clinics()));
create policy expenses_update on public.expenses for update to authenticated using (private.is_admin(clinic_id)) with check (private.is_admin(clinic_id));
create policy expenses_delete on public.expenses for delete to authenticated using (private.is_admin(clinic_id));

create or replace function private.expenses_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); nm text;
begin
  select s.nom into nm from public.staff s where s.user_id = me and s.clinic_id = new.clinic_id limit 1;
  if tg_op = 'INSERT' then
    new.created_by := me;
    new.by_name := coalesce(nm, case when me is null then 'sistema' else 'usuario sin ficha' end);
    new.voided_at := null; new.voided_by := null;
  else
    -- Lo registrado no se reescribe: solo puede cambiar la anulación.
    new.created_by := old.created_by; new.by_name := old.by_name;
    if new.voided and not old.voided then new.voided_at := now(); new.voided_by := coalesce(nm, 'administrador');
    elsif not new.voided then new.voided_at := null; new.voided_by := null;
    else new.voided_at := old.voided_at; new.voided_by := old.voided_by; end if;
  end if;
  return new;
end $$;
revoke all on function private.expenses_stamp() from public;
create or replace trigger expenses_stamp before insert or update on public.expenses for each row execute function private.expenses_stamp();

alter publication supabase_realtime add table public.expenses;

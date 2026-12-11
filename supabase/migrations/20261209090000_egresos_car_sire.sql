-- CAR del SIRE (SUNAT) en Egresos: evita importar dos veces la misma compra de la propuesta.
alter table public.expenses add column if not exists car text;
create index if not exists expenses_car_idx on public.expenses (clinic_id, car) where car is not null;

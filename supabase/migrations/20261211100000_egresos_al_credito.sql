-- Compras al crédito (cuentas por pagar): `due` es la fecha en que vence el pago al proveedor; `paid_on`, la fecha en que se pagó.
-- Una compra con `due` y sin `paid_on` está por pagar. Al pagarla, `method` pasa a ser el medio con que salió el dinero.
alter table public.expenses add column if not exists due date;
alter table public.expenses add column if not exists paid_on date;
alter table public.expenses drop constraint if exists expenses_credit_dates;
alter table public.expenses add constraint expenses_credit_dates check ((due is null or due >= date) and (paid_on is null or (due is not null and paid_on >= date)));
create index if not exists expenses_payable_idx on public.expenses (clinic_id, due) where due is not null and paid_on is null and not voided;

-- Cobros de S/ 0: tratamientos sin costo (por ejemplo, canastas o beneficios a colaboradores).
-- La aplicación solo permite S/ 0 en un tratamiento cuyo precio es 0; los demás cobros siguen siendo mayores a 0.
alter table public.payments drop constraint if exists payments_amount_check;
alter table public.payments add constraint payments_amount_check check (amount >= 0);

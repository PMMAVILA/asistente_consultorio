-- Tipo de documento de identidad del paciente (catálogo 06 de SUNAT): 1 DNI · 4 carné de extranjería · 7 pasaporte.
-- Nulo en los registros anteriores: la app los toma como DNI cuando el número tiene 8 dígitos.
alter table public.patients add column if not exists doc_type text check (doc_type in ('1', '4', '7'));

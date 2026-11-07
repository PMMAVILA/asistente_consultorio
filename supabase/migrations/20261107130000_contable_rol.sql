-- Nuevo perfil: Contable (solo lectura). El valor debe confirmarse antes de usarse en las políticas.
alter type public.staff_role add value if not exists 'Contable';

-- La agenda solo controla la disponibilidad: una cita cuya atención ya terminó queda atendida, se haya cobrado o no.
update public.appointments set status = 'atendida' where status = 'en-sala' and ended_at is not null;

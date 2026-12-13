-- Correo del cliente: obligatorio al agendar en la página, opcional si lo anota el administrador.
alter table public.reservas add column correo text
  check (char_length(correo) <= 120 and correo ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

grant insert (correo) on public.reservas to anon, authenticated;

drop policy "crear reserva futura" on public.reservas;
create policy "crear reserva futura" on public.reservas
  for insert to anon
  with check (
    estado = 'pendiente'
    and telefono is not null
    and direccion is not null
    and correo is not null
    and fecha + make_interval(hours => hora::int) > now() at time zone 'America/Santiago'
    and fecha <= (now() at time zone 'America/Santiago')::date + 31
  );

notify pgrst, 'reload schema';

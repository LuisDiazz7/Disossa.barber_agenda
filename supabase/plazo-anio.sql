-- Los clientes pueden agendar hasta el 31 de diciembre del año siguiente (igual que js/agenda.js).
alter policy "crear reserva futura" on public.reservas
  with check (
    estado = 'pendiente'
    and telefono is not null
    and direccion is not null
    and correo is not null
    and fecha + make_interval(hours => hora::int) > now() at time zone 'America/Santiago'
    and fecha <= make_date(extract(year from now() at time zone 'America/Santiago')::int + 1, 12, 31)
  );

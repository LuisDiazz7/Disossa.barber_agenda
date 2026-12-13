-- Los clientes pueden agendar hasta 60 días adelante (igual que diasVisibles en js/config.js).
alter policy "crear reserva futura" on public.reservas
  with check (
    estado = 'pendiente'
    and telefono is not null
    and direccion is not null
    and correo is not null
    and fecha + make_interval(hours => hora::int) > now() at time zone 'America/Santiago'
    and fecha <= (now() at time zone 'America/Santiago')::date + 60
  );

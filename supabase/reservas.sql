-- Reservas de Disossa. Pégalo completo en Supabase > SQL Editor y aprieta Run.

create table public.reservas (
  id bigint generated always as identity primary key,
  fecha date not null,
  hora smallint not null check (hora between 6 and 23),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 60),
  telefono text not null check (telefono ~ '^9[0-9]{8}$'),
  direccion text not null check (char_length(btrim(direccion)) between 6 and 140),
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'confirmada', 'realizada', 'cancelada')),
  creada_en timestamptz not null default now()
);

-- Una sola reserva por hora. Si la cancelas, la hora vuelve a quedar libre.
create unique index reservas_una_por_hora
  on public.reservas (fecha, hora) where estado <> 'cancelada';

alter table public.reservas enable row level security;

-- La página pública solo puede ver qué horas están tomadas (nunca nombres,
-- teléfonos ni direcciones) y crear reservas. No puede cambiar ni borrar.
revoke all on public.reservas from public, anon, authenticated;
grant select (fecha, hora, estado) on public.reservas to anon;
grant insert (fecha, hora, nombre, telefono, direccion) on public.reservas to anon;

create policy "ver horas tomadas" on public.reservas
  for select to anon
  using (
    estado <> 'cancelada'
    and fecha >= (now() at time zone 'America/Santiago')::date
  );

create policy "crear reserva futura" on public.reservas
  for insert to anon
  with check (
    estado = 'pendiente'
    and fecha + make_interval(hours => hora::int) > now() at time zone 'America/Santiago'
    and fecha <= (now() at time zone 'America/Santiago')::date + 31
  );

notify pgrst, 'reload schema';

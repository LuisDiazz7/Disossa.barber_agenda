-- El administrador puede anotar cortes, aunque no tenga el teléfono o la dirección.
alter table public.reservas alter column telefono drop not null;
alter table public.reservas alter column direccion drop not null;

-- Para los clientes que agendan en la página siguen siendo obligatorios.
drop policy "crear reserva futura" on public.reservas;
create policy "crear reserva futura" on public.reservas
  for insert to anon
  with check (
    estado = 'pendiente'
    and telefono is not null
    and direccion is not null
    and fecha + make_interval(hours => hora::int) > now() at time zone 'America/Santiago'
    and fecha <= (now() at time zone 'America/Santiago')::date + 31
  );

grant insert (fecha, hora, nombre, telefono, direccion, estado) on public.reservas to authenticated;
create policy "administrador registra cortes" on public.reservas
  for insert to authenticated
  with check (exists (select 1 from public.administradores a where a.user_id = (select auth.uid())));

notify pgrst, 'reload schema';

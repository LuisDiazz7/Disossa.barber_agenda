-- Quién puede entrar al panel. Tener una cuenta no basta: hay que estar en esta lista.
create table public.administradores (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.administradores enable row level security;
revoke all on public.administradores from public, anon, authenticated;
grant select on public.administradores to authenticated;

create policy "ver si soy administrador" on public.administradores
  for select to authenticated
  using (user_id = (select auth.uid()));

-- El administrador ve todas las reservas y solo puede cambiarles el estado.
grant select on public.reservas to authenticated;
grant update (estado) on public.reservas to authenticated;

create policy "administrador ve reservas" on public.reservas
  for select to authenticated
  using (exists (select 1 from public.administradores a where a.user_id = (select auth.uid())));

create policy "administrador cambia estado" on public.reservas
  for update to authenticated
  using (exists (select 1 from public.administradores a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.administradores a where a.user_id = (select auth.uid())));

notify pgrst, 'reload schema';

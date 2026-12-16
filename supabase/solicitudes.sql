-- Solicitudes: el cliente pide una hora, Disossa la acepta o la rechaza, y los correos salen solos.
-- Horario: lunes a sábado, de 10:00 a 23:00 (igual que js/config.js).
-- Plazo para pedir, cambiar o cancelar: 3 horas antes del corte.
-- Si Disossa no responde, la solicitud vence 24 horas después de pedida, o 2 horas antes del corte si eso llega primero.

alter table public.reservas drop constraint reservas_estado_check;
alter table public.reservas add constraint reservas_estado_check
  check (estado in ('pendiente', 'confirmada', 'realizada', 'cancelada', 'rechazada', 'vencida'));

alter table public.reservas
  add column token uuid not null default gen_random_uuid() unique, -- el enlace privado del cliente
  add column responder_antes timestamptz,                          -- hasta cuándo puede aceptar Disossa
  add column evento text,                                          -- lo último que pasó, para el correo
  add column evento_n int not null default 0,                      -- cuántas veces cambió
  add column avisado_n int not null default 0;                     -- hasta dónde se mandaron correos

-- Las horas rechazadas, vencidas o canceladas quedan libres.
drop index public.reservas_una_por_hora;
create unique index reservas_una_por_hora on public.reservas (fecha, hora)
  where estado in ('pendiente', 'confirmada', 'realizada');

alter policy "ver horas tomadas" on public.reservas
  using (estado in ('pendiente', 'confirmada', 'realizada')
         and fecha >= (now() at time zone 'America/Santiago')::date);

-- (Esto se aplicó aparte, después de publicar la página nueva.)
-- Los clientes ya no escriben directo en la tabla: todo pasa por las funciones de abajo.
drop policy "crear reserva futura" on public.reservas;
revoke insert on public.reservas from anon;

grant select (responder_antes) on public.reservas to authenticated;

create or replace function public.inicio_cita(p_fecha date, p_hora int)
returns timestamptz language sql immutable set search_path = '' as $$
  select (p_fecha + make_interval(hours => p_hora)) at time zone 'America/Santiago'
$$;

-- Lleva la cuenta de lo que pasa con cada reserva, para saber qué correo mandar.
create or replace function public.anotar_evento()
returns trigger language plpgsql set search_path = '' as $$
declare
  quien text := coalesce(current_setting('disossa.quien', true), '');
begin
  if tg_op = 'INSERT' then
    if new.estado = 'pendiente' then
      new.evento := 'solicitada';
      new.evento_n := 1;
      new.responder_antes := least(now() + interval '24 hours', public.inicio_cita(new.fecha, new.hora) - interval '2 hours');
    end if;
    return new;
  end if;

  if (new.fecha, new.hora) is distinct from (old.fecha, old.hora) then
    new.evento := 'modificada';
    new.responder_antes := least(now() + interval '24 hours', public.inicio_cita(new.fecha, new.hora) - interval '2 hours');
  elsif new.estado is distinct from old.estado then
    new.evento := case
      when new.estado = 'confirmada' and old.estado = 'pendiente' then 'confirmada'
      when new.estado in ('rechazada', 'vencida') then new.estado
      when new.estado = 'cancelada' and old.estado in ('pendiente', 'confirmada')
        then case when quien = 'cliente' then 'cancelada_cliente' else 'cancelada' end
    end;
    if new.evento is null then return new; end if; -- marcar hecho o deshacerlo no avisa a nadie
  else
    return new;
  end if;
  new.evento_n := old.evento_n + 1;
  return new;
end $$;

create trigger anotar_evento before insert or update on public.reservas
  for each row execute function public.anotar_evento();

/* ---------- lo que usa la página del cliente ---------- */

create or replace function public.revisar_hora(p_fecha date, p_hora int)
returns void language plpgsql set search_path = '' as $$
begin
  if extract(isodow from p_fecha) = 7 or p_hora not between 10 and 23 then
    raise exception 'fuera_de_horario' using errcode = 'P0001';
  end if;
  if public.inicio_cita(p_fecha, p_hora) < now() + interval '3 hours' then
    raise exception 'muy_pronto' using errcode = 'P0001';
  end if;
  if p_fecha > make_date(extract(year from now() at time zone 'America/Santiago')::int + 1, 12, 31) then
    raise exception 'muy_lejos' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.ficha(r public.reservas)
returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'token', r.token, 'fecha', r.fecha, 'hora', r.hora, 'nombre', r.nombre, 'telefono', r.telefono,
    'correo', r.correo, 'direccion', r.direccion, 'estado', r.estado, 'responder_antes', r.responder_antes,
    'puede_cambiar', r.estado in ('pendiente', 'confirmada') and public.inicio_cita(r.fecha, r.hora) > now() + interval '3 hours')
$$;

create or replace function public.solicitar_hora(p_fecha date, p_hora int, p_nombre text, p_telefono text, p_correo text, p_direccion text)
returns json language plpgsql security definer set search_path = '' as $$
declare r public.reservas;
begin
  perform public.revisar_hora(p_fecha, p_hora);
  insert into public.reservas (fecha, hora, nombre, telefono, correo, direccion, estado)
  values (p_fecha, p_hora, btrim(p_nombre), p_telefono, lower(btrim(p_correo)), btrim(p_direccion), 'pendiente')
  returning * into r;
  return public.ficha(r);
end $$;

create or replace function public.ver_solicitud(p_token uuid)
returns json language sql stable security definer set search_path = '' as $$
  select public.ficha(r) from public.reservas r where r.token = p_token
$$;

create or replace function public.cambiar_solicitud(p_token uuid, p_fecha date, p_hora int)
returns json language plpgsql security definer set search_path = '' as $$
declare r public.reservas;
begin
  select * into r from public.reservas where token = p_token for update;
  if not found then raise exception 'no_encontrada' using errcode = 'P0001'; end if;
  if not (public.ficha(r) ->> 'puede_cambiar')::boolean then raise exception 'ya_no_se_puede' using errcode = 'P0001'; end if;
  if (r.fecha, r.hora) = (p_fecha, p_hora) then return public.ficha(r); end if;
  perform public.revisar_hora(p_fecha, p_hora);
  -- Una hora nueva vuelve a necesitar la confirmación de Disossa.
  update public.reservas set fecha = p_fecha, hora = p_hora, estado = 'pendiente' where id = r.id returning * into r;
  return public.ficha(r);
end $$;

create or replace function public.cancelar_solicitud(p_token uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare r public.reservas;
begin
  select * into r from public.reservas where token = p_token for update;
  if not found then raise exception 'no_encontrada' using errcode = 'P0001'; end if;
  if not (public.ficha(r) ->> 'puede_cambiar')::boolean then raise exception 'ya_no_se_puede' using errcode = 'P0001'; end if;
  perform set_config('disossa.quien', 'cliente', true);
  update public.reservas set estado = 'cancelada' where id = r.id returning * into r;
  return public.ficha(r);
end $$;

/* ---------- lo que usa el envío de correos (api/avisos.js, con la clave secreta) ---------- */

-- Entrega lo que falta avisar y lo marca como tomado, para que nunca salga dos veces.
create or replace function public.tomar_avisos()
returns setof json language sql security definer set search_path = '' as $$
  with tomadas as (
    update public.reservas set avisado_n = evento_n
    where evento_n > avisado_n
    returning *
  )
  select json_build_object('id', t.id, 'evento', t.evento, 'n', t.evento_n, 'ficha', public.ficha(t)) from tomadas t
$$;

-- Si un correo no se pudo mandar, vuelve a la fila para el próximo intento.
create or replace function public.devolver_aviso(p_id bigint, p_n int)
returns void language sql security definer set search_path = '' as $$
  update public.reservas set avisado_n = p_n - 1 where id = p_id and avisado_n = p_n
$$;

revoke execute on function public.revisar_hora, public.ficha, public.anotar_evento,
  public.solicitar_hora, public.ver_solicitud, public.cambiar_solicitud, public.cancelar_solicitud,
  public.tomar_avisos, public.devolver_aviso from public, anon, authenticated;
grant execute on function public.solicitar_hora, public.ver_solicitud, public.cambiar_solicitud,
  public.cancelar_solicitud to anon, authenticated;
grant execute on function public.tomar_avisos, public.devolver_aviso to service_role;

/* ---------- vencimiento: cada 5 minutos ---------- */

create extension if not exists pg_cron;
create extension if not exists pg_net schema extensions;

select cron.schedule('disossa-vencer-y-avisar', '*/5 * * * *', $c$
  update public.reservas set estado = 'vencida' where estado = 'pendiente' and responder_antes < now();
  select net.http_post(url := 'https://disossabarberr.vercel.app/api/avisos', body := '{}'::jsonb)
  where exists (select 1 from public.reservas where evento_n > avisado_n);
$c$);

notify pgrst, 'reload schema';

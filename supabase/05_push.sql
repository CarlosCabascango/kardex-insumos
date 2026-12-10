-- =====================================================================
--  05 · Notificaciones push (al celular aunque la app esté cerrada)
-- ---------------------------------------------------------------------
--  Cómo funciona:
--   1. Cada usuario activa las notificaciones en su equipo (campanita).
--      El navegador entrega una "suscripción" que se guarda aquí.
--   2. Cuando se crea una alerta de stock bajo / sin stock (tras cada
--      movimiento), un trigger llama con pg_net a la función /api/push
--      de Vercel, que envía la notificación a los equipos suscritos.
--   3. Los vencimientos se envían como un resumen diario (no uno por lote).
--
--  Después de este script ejecute 05b_push_claves.local.sql (contiene la
--  clave secreta; NO se sube a GitHub).
-- =====================================================================

create extension if not exists pg_net;

-- ---------- Suscripciones (una por equipo/navegador) ----------
create table if not exists public.push_suscripciones (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.perfiles(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  agente      text,
  creada_en   timestamptz not null default now()
);
create index if not exists push_suscripciones_usuario_idx on public.push_suscripciones (usuario_id);

alter table public.push_suscripciones enable row level security;
drop policy if exists push_select on public.push_suscripciones;
create policy push_select on public.push_suscripciones for select to authenticated using (usuario_id = auth.uid());

-- ---------- Configuración del envío (privada: nadie la lee desde la app) ----------
create table if not exists public.push_config (
  id       int primary key default 1 check (id = 1),
  url      text not null,
  secreto  text not null
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

-- ---------- Registrar / dar de baja el equipo actual ----------
create or replace function public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_agente text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  -- Si el equipo estaba a nombre de otro usuario, pasa al usuario actual
  delete from push_suscripciones where endpoint = p_endpoint;
  insert into push_suscripciones (usuario_id, endpoint, p256dh, auth, agente)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_agente, 200));
end $$;

create or replace function public.push_baja(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_suscripciones where endpoint = p_endpoint and usuario_id = auth.uid();
$$;

-- La función de Vercel avisa qué suscripciones caducaron (el usuario desinstaló, etc.)
create or replace function public.push_quitar(p_secreto text, p_endpoints text[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from push_config where secreto = p_secreto) then raise exception 'No autorizado'; end if;
  delete from push_suscripciones where endpoint = any(p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Envío (interno) ----------
create or replace function public._push_enviar(
  p_inst uuid, p_titulo text, p_cuerpo text, p_tag text, p_url text default '/',
  p_roles text[] default null, p_usuario uuid default null
) returns int language plpgsql security definer set search_path = public as $$
declare
  c     push_config;
  subs  jsonb;
  n     int;
begin
  select * into c from push_config where id = 1;
  if c.url is null then return 0; end if;

  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), count(*)
    into subs, n
  from push_suscripciones s
  join perfiles p on p.id = s.usuario_id
  where p.institucion_id = p_inst and p.activo
    and (p_roles is null or p.rol = any(p_roles))
    and (p_usuario is null or p.id = p_usuario);

  if subs is null then return 0; end if;

  perform net.http_post(
    url := c.url,
    body := jsonb_build_object('subs', subs, 'titulo', p_titulo, 'cuerpo', p_cuerpo, 'tag', p_tag, 'url', p_url),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secreto', c.secreto),
    timeout_milliseconds := 10000
  );
  return n;
exception when others then
  -- Nunca impedir un movimiento por un problema de notificaciones
  raise warning 'push no enviado: %', sqlerrm;
  return 0;
end $$;

-- ---------- Trigger: alerta nueva -> push ----------
create or replace function public._push_por_alerta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo in ('sin_stock', 'stock_bajo') then
    perform _push_enviar(
      new.institucion_id,
      case new.tipo when 'sin_stock' then '⛔ Sin stock: ' else '📉 Stock bajo: ' end || new.titulo,
      coalesce(new.mensaje, ''),
      new.clave, '/');
  elsif new.tipo = 'usuario_pendiente' then
    perform _push_enviar(new.institucion_id, '👤 ' || new.titulo, coalesce(new.mensaje, ''), new.clave, '/admin', array['admin']);
  end if;
  return null;
end $$;

drop trigger if exists push_por_alerta on public.notificaciones;
create trigger push_por_alerta after insert on public.notificaciones
  for each row execute function public._push_por_alerta();

-- ---------- Resumen diario de vencimientos ----------
create or replace function public.push_resumen_vencimientos() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select institucion_id,
           count(*) filter (where tipo = 'vencido')    as vencidos,
           count(*) filter (where tipo = 'por_vencer') as por_vencer
    from notificaciones
    where not resuelta and tipo in ('vencido', 'por_vencer')
      and creada_en > now() - interval '24 hours'
    group by institucion_id
  loop
    perform _push_enviar(
      r.institucion_id,
      '⏰ Vencimientos',
      concat_ws(' · ',
        case when r.vencidos > 0 then r.vencidos || case when r.vencidos = 1 then ' lote vencido' else ' lotes vencidos' end end,
        case when r.por_vencer > 0 then r.por_vencer || case when r.por_vencer = 1 then ' lote por vencer' else ' lotes por vencer' end end),
      'vencimientos', '/');
  end loop;
end $$;

-- 06:15 hora de Ecuador, después de la revisión diaria de alertas (06:00)
select cron.schedule('kardex-push-vencimientos', '15 11 * * *', $$select public.push_resumen_vencimientos()$$);

-- ---------- Prueba desde la app ----------
create or replace function public.push_probar() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from push_config) then
    raise exception 'Las notificaciones aún no están configuradas en el servidor (falta ejecutar 05b_push_claves).';
  end if;
  n := _push_enviar(mi_institucion(), '✅ Notificaciones activas',
                    'Así se verán los avisos de stock bajo.', 'prueba', '/', null, auth.uid());
  if n = 0 then raise exception 'Este usuario no tiene equipos con notificaciones activadas.'; end if;
  return n;
end $$;

-- ---------- Permisos ----------
revoke execute on function public._push_enviar(uuid, text, text, text, text, text[], uuid) from public, anon, authenticated;
revoke execute on function public._push_por_alerta() from public, anon, authenticated;
revoke execute on function public.push_resumen_vencimientos() from public, anon, authenticated;
revoke execute on function public.push_registrar(text, text, text, text) from public, anon;
revoke execute on function public.push_baja(text) from public, anon;
revoke execute on function public.push_probar() from public, anon;
grant execute on function public.push_registrar(text, text, text, text) to authenticated;
grant execute on function public.push_baja(text) to authenticated;
grant execute on function public.push_probar() to authenticated;
grant execute on function public.push_quitar(text, text[]) to anon, authenticated;

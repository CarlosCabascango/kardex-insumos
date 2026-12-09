-- =====================================================================
--  KARDEX DE INSUMOS MÉDICOS — Esquema de base de datos (Supabase / PostgreSQL 15+)
--  Ejecutar completo en: Supabase > SQL Editor > New query > Run
--  Multi-institución: cada registro lleva institucion_id y RLS aísla los datos.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Instituciones y perfiles de usuario
-- ---------------------------------------------------------------------
create table public.instituciones (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null check (length(trim(nombre)) > 0),
  codigo_invitacion   text not null unique default upper(substr(md5(random()::text), 1, 8)),
  dias_aviso          int  not null default 90 check (dias_aviso > 0),   -- "por vencer"
  dias_critico        int  not null default 30 check (dias_critico > 0), -- "vence muy pronto"
  correos_alerta      text[] not null default '{}',
  activa              boolean not null default true,
  creado_en           timestamptz not null default now()
);

create table public.perfiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  institucion_id  uuid references public.instituciones(id),
  email           text,
  nombre          text,
  rol             text check (rol in ('admin', 'bodeguero', 'paramedico', 'consulta')),
  activo          boolean not null default false,
  creado_en       timestamptz not null default now()
);
create index on public.perfiles (institucion_id);

-- Funciones de contexto (security definer para evitar recursión en RLS)
create or replace function public.mi_institucion() returns uuid
language sql stable security definer set search_path = public as $$
  select institucion_id from perfiles where id = auth.uid() and activo
$$;

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from perfiles where id = auth.uid() and activo and institucion_id is not null
$$;

-- ---------------------------------------------------------------------
-- 2. Catálogos
-- ---------------------------------------------------------------------
create table public.ubicaciones (
  id              uuid primary key default gen_random_uuid(),
  institucion_id  uuid not null default public.mi_institucion() references public.instituciones(id),
  nombre          text not null,
  tipo            text not null check (tipo in ('bodega', 'ambulancia', 'botiquin')),
  descripcion     text,
  activa          boolean not null default true,
  creado_en       timestamptz not null default now(),
  unique (institucion_id, nombre)
);

create table public.categorias (
  id              uuid primary key default gen_random_uuid(),
  institucion_id  uuid not null default public.mi_institucion() references public.instituciones(id),
  nombre          text not null,
  unique (institucion_id, nombre)
);

create table public.insumos (
  id                    uuid primary key default gen_random_uuid(),
  institucion_id        uuid not null default public.mi_institucion() references public.instituciones(id),
  codigo                text not null,
  nombre                text not null,
  categoria_id          uuid references public.categorias(id),
  unidad                text not null default 'unidad',
  presentacion          text,
  controla_lote         boolean not null default true,
  controla_vencimiento  boolean not null default true,
  activo                boolean not null default true,
  creado_en             timestamptz not null default now(),
  unique (institucion_id, codigo)
);

create table public.lotes (
  id                 uuid primary key default gen_random_uuid(),
  institucion_id     uuid not null references public.instituciones(id),
  insumo_id          uuid not null references public.insumos(id),
  numero_lote        text not null,
  fecha_vencimiento  date,
  creado_en          timestamptz not null default now(),
  unique nulls not distinct (insumo_id, numero_lote, fecha_vencimiento)
);

-- Stock mínimo / máximo de cada insumo en cada ubicación
create table public.stock_parametros (
  institucion_id  uuid not null default public.mi_institucion() references public.instituciones(id),
  insumo_id       uuid not null references public.insumos(id) on delete cascade,
  ubicacion_id    uuid not null references public.ubicaciones(id) on delete cascade,
  minimo          numeric(12,2) not null default 0 check (minimo >= 0),
  maximo          numeric(12,2) check (maximo is null or maximo >= minimo),
  primary key (insumo_id, ubicacion_id)
);

-- ---------------------------------------------------------------------
-- 3. Movimientos (inmutables) y existencias
-- ---------------------------------------------------------------------
create table public.movimientos (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint generated always as identity,
  institucion_id        uuid not null references public.instituciones(id),
  tipo                  text not null check (tipo in
                          ('entrada', 'salida', 'transferencia', 'ajuste_positivo', 'ajuste_negativo', 'baja')),
  fecha                 timestamptz not null default now(),
  usuario_id            uuid references public.perfiles(id),
  ubicacion_origen_id   uuid references public.ubicaciones(id),
  ubicacion_destino_id  uuid references public.ubicaciones(id),
  motivo                text,
  documento             text,
  observacion           text
);
create index on public.movimientos (institucion_id, fecha desc);

create table public.movimiento_detalle (
  id              uuid primary key default gen_random_uuid(),
  institucion_id  uuid not null references public.instituciones(id),
  movimiento_id   uuid not null references public.movimientos(id),
  insumo_id       uuid not null references public.insumos(id),
  lote_id         uuid not null references public.lotes(id),
  cantidad        numeric(12,2) not null check (cantidad > 0),
  costo_unitario  numeric(12,4)  -- reservado para kardex valorizado (futuro)
);
create index on public.movimiento_detalle (movimiento_id);
create index on public.movimiento_detalle (insumo_id);

create table public.existencias (
  institucion_id  uuid not null references public.instituciones(id),
  ubicacion_id    uuid not null references public.ubicaciones(id),
  insumo_id       uuid not null references public.insumos(id),
  lote_id         uuid not null references public.lotes(id),
  cantidad        numeric(12,2) not null default 0 check (cantidad >= 0),
  actualizado_en  timestamptz not null default now(),
  primary key (ubicacion_id, lote_id)
);
create index on public.existencias (institucion_id, insumo_id);

-- ---------------------------------------------------------------------
-- 4. Notificaciones
-- ---------------------------------------------------------------------
create table public.notificaciones (
  id              uuid primary key default gen_random_uuid(),
  institucion_id  uuid not null references public.instituciones(id),
  tipo            text not null,   -- stock_bajo | sin_stock | por_vencer | vencido | usuario_pendiente
  severidad       text not null check (severidad in ('critica', 'alta', 'media', 'info')),
  titulo          text not null,
  mensaje         text,
  clave           text not null,   -- evita duplicar la misma alerta abierta
  resuelta        boolean not null default false,
  creada_en       timestamptz not null default now(),
  resuelta_en     timestamptz
);
create unique index notificaciones_abiertas_uk on public.notificaciones (institucion_id, clave) where not resuelta;
create index on public.notificaciones (institucion_id, creada_en desc);

create table public.notificaciones_leidas (
  notificacion_id  uuid not null references public.notificaciones(id) on delete cascade,
  usuario_id       uuid not null default auth.uid() references public.perfiles(id) on delete cascade,
  leida_en         timestamptz not null default now(),
  primary key (notificacion_id, usuario_id)
);

-- =====================================================================
--  VISTAS (security_invoker: respetan RLS del usuario que consulta)
-- =====================================================================
create or replace view public.v_existencias with (security_invoker = true) as
select e.institucion_id, e.ubicacion_id, u.nombre as ubicacion_nombre, u.tipo as ubicacion_tipo,
       e.insumo_id, i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad,
       c.nombre as categoria_nombre, e.lote_id, l.numero_lote, l.fecha_vencimiento, e.cantidad,
       (l.fecha_vencimiento - current_date) as dias_para_vencer,
       case when l.fecha_vencimiento is null then 'sin_vencimiento'
            when l.fecha_vencimiento <  current_date then 'vencido'
            when l.fecha_vencimiento <= current_date + inst.dias_critico then 'critico'
            when l.fecha_vencimiento <= current_date + inst.dias_aviso then 'por_vencer'
            else 'vigente' end as estado_vencimiento
from public.existencias e
join public.ubicaciones u   on u.id = e.ubicacion_id
join public.insumos i       on i.id = e.insumo_id
left join public.categorias c on c.id = i.categoria_id
join public.lotes l         on l.id = e.lote_id
join public.instituciones inst on inst.id = e.institucion_id;

create or replace view public.v_stock_resumen with (security_invoker = true) as
with tot as (
  select institucion_id, insumo_id, ubicacion_id, sum(cantidad) as cantidad
  from public.existencias group by 1, 2, 3
), base as (
  select coalesce(t.institucion_id, p.institucion_id) as institucion_id,
         coalesce(t.insumo_id, p.insumo_id)           as insumo_id,
         coalesce(t.ubicacion_id, p.ubicacion_id)     as ubicacion_id,
         coalesce(t.cantidad, 0) as cantidad, p.minimo, p.maximo
  from tot t
  full join public.stock_parametros p on p.insumo_id = t.insumo_id and p.ubicacion_id = t.ubicacion_id
)
select b.institucion_id, b.insumo_id, b.ubicacion_id, b.cantidad, b.minimo, b.maximo,
       i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad, c.nombre as categoria_nombre,
       u.nombre as ubicacion_nombre, u.tipo as ubicacion_tipo,
       case when b.minimo > 0 and b.cantidad <= 0 then 'sin_stock'
            when b.minimo > 0 and b.cantidad < b.minimo then 'bajo'
            when b.maximo is not null and b.cantidad > b.maximo then 'exceso'
            else 'ok' end as estado
from base b
join public.insumos i on i.id = b.insumo_id
left join public.categorias c on c.id = i.categoria_id
join public.ubicaciones u on u.id = b.ubicacion_id
where i.activo and u.activa;

create or replace view public.v_alertas_actuales with (security_invoker = true) as
select s.institucion_id,
       case when s.cantidad <= 0 then 'sin_stock' else 'stock_bajo' end as tipo,
       case when s.cantidad <= 0 then 'critica' else 'alta' end as severidad,
       'stock:' || s.insumo_id || ':' || s.ubicacion_id as clave,
       s.insumo_nombre || ' — ' || s.ubicacion_nombre as titulo,
       format('Stock actual: %s %s (mínimo %s)', trim_scale(s.cantidad), s.unidad, trim_scale(s.minimo)) as mensaje,
       s.insumo_id, s.ubicacion_id, null::uuid as lote_id
from public.v_stock_resumen s
where s.estado in ('sin_stock', 'bajo')
union all
select e.institucion_id,
       case when e.estado_vencimiento = 'vencido' then 'vencido' else 'por_vencer' end,
       case e.estado_vencimiento when 'vencido' then 'critica' when 'critico' then 'alta' else 'media' end,
       e.estado_vencimiento || ':' || e.lote_id || ':' || e.ubicacion_id,
       e.insumo_nombre || ' — ' || e.ubicacion_nombre,
       case when e.estado_vencimiento = 'vencido'
            then format('Lote %s VENCIDO el %s (%s %s). Dar de baja.', e.numero_lote,
                        to_char(e.fecha_vencimiento, 'DD/MM/YYYY'), trim_scale(e.cantidad), e.unidad)
            else format('Lote %s vence el %s, en %s días (%s %s)', e.numero_lote,
                        to_char(e.fecha_vencimiento, 'DD/MM/YYYY'), e.dias_para_vencer, trim_scale(e.cantidad), e.unidad)
       end,
       e.insumo_id, e.ubicacion_id, e.lote_id
from public.v_existencias e
where e.cantidad > 0 and e.estado_vencimiento in ('vencido', 'critico', 'por_vencer');

-- Kardex: una fila por línea y ubicación, con saldo acumulado
create or replace view public.v_kardex with (security_invoker = true) as
with lineas as (
  select m.institucion_id, m.id as movimiento_id, m.numero, m.fecha, m.tipo, m.motivo, m.documento, m.usuario_id,
         d.insumo_id, d.lote_id, m.ubicacion_destino_id as ubicacion_id,
         d.cantidad as entrada, 0::numeric as salida
  from public.movimientos m join public.movimiento_detalle d on d.movimiento_id = m.id
  where m.ubicacion_destino_id is not null
  union all
  select m.institucion_id, m.id, m.numero, m.fecha, m.tipo, m.motivo, m.documento, m.usuario_id,
         d.insumo_id, d.lote_id, m.ubicacion_origen_id,
         0::numeric, d.cantidad
  from public.movimientos m join public.movimiento_detalle d on d.movimiento_id = m.id
  where m.ubicacion_origen_id is not null
), saldos as (
  select l.*,
         sum(l.entrada - l.salida) over (partition by l.insumo_id, l.ubicacion_id
                                         order by l.fecha, l.numero, l.lote_id rows unbounded preceding) as saldo_ubicacion,
         sum(l.entrada - l.salida) over (partition by l.insumo_id
                                         order by l.fecha, l.numero, l.salida desc, l.lote_id rows unbounded preceding) as saldo_total
  from lineas l
)
select s.*, i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad,
       u.nombre as ubicacion_nombre, lo.numero_lote, lo.fecha_vencimiento, p.nombre as usuario_nombre
from saldos s
join public.insumos i on i.id = s.insumo_id
join public.ubicaciones u on u.id = s.ubicacion_id
join public.lotes lo on lo.id = s.lote_id
left join public.perfiles p on p.id = s.usuario_id;

-- =====================================================================
--  FUNCIONES DE NEGOCIO
-- =====================================================================

-- Nuevo usuario de Auth -> perfil (sin institución hasta crear o unirse a una)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, email, nombre)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data->>'nombre', ''), split_part(new.email, '@', 1)));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Crear institución: quien la crea queda como administrador
create or replace function public.crear_institucion(p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  if exists (select 1 from perfiles where id = auth.uid() and institucion_id is not null) then
    raise exception 'Su usuario ya pertenece a una institución';
  end if;
  insert into instituciones (nombre) values (trim(p_nombre)) returning id into v_id;
  update perfiles set institucion_id = v_id, rol = 'admin', activo = true where id = auth.uid();
  insert into categorias (institucion_id, nombre)
    select v_id, unnest(array['Curación', 'Inmovilización', 'Vía aérea y oxigenoterapia', 'Medicamentos',
                              'Soluciones e infusión', 'Protección personal (EPP)', 'Diagnóstico y monitoreo']);
  insert into ubicaciones (institucion_id, nombre, tipo) values (v_id, 'Bodega central', 'bodega');
  return v_id;
end $$;

-- Unirse a una institución con código de invitación (queda pendiente de aprobación)
create or replace function public.unirse_institucion(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_inst uuid; v_nombre text; v_email text;
begin
  if auth.uid() is null then raise exception 'Debe iniciar sesión'; end if;
  if exists (select 1 from perfiles where id = auth.uid() and institucion_id is not null) then
    raise exception 'Su usuario ya pertenece a una institución';
  end if;
  select id into v_inst from instituciones where codigo_invitacion = upper(trim(p_codigo)) and activa;
  if v_inst is null then raise exception 'Código de invitación no válido'; end if;
  update perfiles set institucion_id = v_inst, rol = 'paramedico', activo = false
    where id = auth.uid() returning nombre, email into v_nombre, v_email;
  insert into notificaciones (institucion_id, tipo, severidad, titulo, mensaje, clave)
  values (v_inst, 'usuario_pendiente', 'info', 'Usuario pendiente de aprobación',
          format('%s (%s) solicitó acceso. Actívelo en Administración.', v_nombre, v_email),
          'usuario:' || auth.uid())
  on conflict do nothing;
  return v_inst;
end $$;

-- Cambiar rol / activar usuarios (solo admin)
create or replace function public.actualizar_usuario(p_usuario uuid, p_rol text, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if mi_rol() is distinct from 'admin' then raise exception 'Solo un administrador puede gestionar usuarios'; end if;
  if p_usuario = auth.uid() then raise exception 'No puede modificar su propio usuario'; end if;
  if p_rol not in ('admin', 'bodeguero', 'paramedico', 'consulta') then raise exception 'Rol no válido'; end if;
  update perfiles set rol = p_rol, activo = p_activo
    where id = p_usuario and institucion_id = mi_institucion();
  if not found then raise exception 'Usuario no encontrado'; end if;
  if p_activo then
    update notificaciones set resuelta = true, resuelta_en = now()
     where institucion_id = mi_institucion() and clave = 'usuario:' || p_usuario and not resuelta;
  end if;
end $$;

-- Recalcula alertas de stock y vencimiento (crea nuevas y resuelve las que ya no aplican)
create or replace function public.generar_alertas(p_institucion uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into notificaciones (institucion_id, tipo, severidad, titulo, mensaje, clave)
  select a.institucion_id, a.tipo, a.severidad, a.titulo, a.mensaje, a.clave
  from v_alertas_actuales a
  where (p_institucion is null or a.institucion_id = p_institucion)
  on conflict do nothing;

  update notificaciones n set resuelta = true, resuelta_en = now()
  where not n.resuelta
    and n.tipo in ('stock_bajo', 'sin_stock', 'por_vencer', 'vencido')
    and (p_institucion is null or n.institucion_id = p_institucion)
    and not exists (select 1 from v_alertas_actuales a
                    where a.institucion_id = n.institucion_id and a.clave = n.clave);
end $$;

-- Para que la app refresque alertas de su institución (p. ej. tras cambiar mínimos)
create or replace function public.refrescar_alertas() returns void
language plpgsql security definer set search_path = public as $$
begin
  if mi_institucion() is null then raise exception 'Usuario sin institución activa'; end if;
  perform generar_alertas(mi_institucion());
end $$;

-- Suma / resta existencias de un lote en una ubicación (uso interno)
create or replace function public._ajustar_existencia(p_inst uuid, p_ubic uuid, p_insumo uuid, p_lote uuid, p_delta numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_saldo numeric;
begin
  if p_delta > 0 then
    insert into existencias (institucion_id, ubicacion_id, insumo_id, lote_id, cantidad)
    values (p_inst, p_ubic, p_insumo, p_lote, p_delta)
    on conflict (ubicacion_id, lote_id)
    do update set cantidad = existencias.cantidad + excluded.cantidad, actualizado_en = now();
  else
    update existencias set cantidad = cantidad + p_delta, actualizado_en = now()
     where ubicacion_id = p_ubic and lote_id = p_lote
    returning cantidad into v_saldo;
    if v_saldo is null or v_saldo < 0 then
      raise exception 'Stock insuficiente en el lote seleccionado';
    end if;
  end if;
end $$;

-- Registro atómico de un movimiento con sus líneas.
-- p_items: [{ "insumo_id": uuid, "cantidad": n, "lote_id": uuid?, "numero_lote": text?, "fecha_vencimiento": "YYYY-MM-DD"? }]
-- En salidas sin lote_id se descuenta automáticamente por FEFO (primero lo que vence antes).
create or replace function public.registrar_movimiento(
  p_tipo text, p_origen uuid, p_destino uuid, p_motivo text, p_documento text, p_observacion text, p_items jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_inst   uuid := mi_institucion();
  v_rol    text := mi_rol();
  v_sale   boolean := p_tipo in ('salida', 'transferencia', 'ajuste_negativo', 'baja');
  v_entra  boolean := p_tipo in ('entrada', 'transferencia', 'ajuste_positivo');
  v_mov    uuid;
  v_item   jsonb;
  v_ins    insumos%rowtype;
  v_cant   numeric;
  v_lote   uuid;
  v_num    text;
  v_venc   date;
  v_resto  numeric;
  v_tomar  numeric;
  v_fila   record;
begin
  if v_inst is null then raise exception 'Usuario sin institución activa'; end if;
  if v_rol = 'consulta' then raise exception 'Su rol no permite registrar movimientos'; end if;
  if v_rol = 'paramedico' and p_tipo <> 'salida' then
    raise exception 'Su rol solo permite registrar salidas (consumos)';
  end if;
  if not (v_sale or v_entra) then raise exception 'Tipo de movimiento no válido: %', p_tipo; end if;
  if v_sale and p_origen is null then raise exception 'Indique la ubicación de origen'; end if;
  if v_entra and p_destino is null then raise exception 'Indique la ubicación de destino'; end if;
  if not v_sale then p_origen := null; end if;
  if not v_entra then p_destino := null; end if;
  if p_tipo = 'transferencia' and p_origen = p_destino then
    raise exception 'Origen y destino deben ser distintos';
  end if;
  if p_origen is not null and not exists (select 1 from ubicaciones where id = p_origen and institucion_id = v_inst and activa) then
    raise exception 'Ubicación de origen no válida';
  end if;
  if p_destino is not null and not exists (select 1 from ubicaciones where id = p_destino and institucion_id = v_inst and activa) then
    raise exception 'Ubicación de destino no válida';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregue al menos un insumo';
  end if;

  insert into movimientos (institucion_id, tipo, usuario_id, ubicacion_origen_id, ubicacion_destino_id, motivo, documento, observacion)
  values (v_inst, p_tipo, auth.uid(), p_origen, p_destino, nullif(trim(p_motivo), ''), nullif(trim(p_documento), ''), nullif(trim(p_observacion), ''))
  returning id into v_mov;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_ins from insumos where id = (v_item->>'insumo_id')::uuid and institucion_id = v_inst and activo;
    if not found then raise exception 'Insumo no válido o inactivo'; end if;
    v_cant := (v_item->>'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad no válida para %', v_ins.nombre; end if;
    v_lote := nullif(v_item->>'lote_id', '')::uuid;

    if p_tipo in ('entrada', 'ajuste_positivo') then
      -- Resolver o crear el lote
      if v_lote is null then
        if v_ins.controla_lote then
          v_num := nullif(trim(v_item->>'numero_lote'), '');
          if v_num is null then raise exception 'Indique el número de lote de %', v_ins.nombre; end if;
        else
          v_num := 'S/L';
        end if;
        if v_ins.controla_vencimiento then
          v_venc := nullif(v_item->>'fecha_vencimiento', '')::date;
          if v_venc is null then raise exception 'Indique la fecha de vencimiento de %', v_ins.nombre; end if;
        else
          v_venc := null;
        end if;
        insert into lotes (institucion_id, insumo_id, numero_lote, fecha_vencimiento)
        values (v_inst, v_ins.id, upper(v_num), v_venc)
        on conflict (insumo_id, numero_lote, fecha_vencimiento) do nothing
        returning id into v_lote;
        if v_lote is null then
          select id into v_lote from lotes
           where insumo_id = v_ins.id and numero_lote = upper(v_num) and fecha_vencimiento is not distinct from v_venc;
        end if;
      elsif not exists (select 1 from lotes where id = v_lote and insumo_id = v_ins.id) then
        raise exception 'El lote no corresponde a %', v_ins.nombre;
      end if;

      insert into movimiento_detalle (institucion_id, movimiento_id, insumo_id, lote_id, cantidad, costo_unitario)
      values (v_inst, v_mov, v_ins.id, v_lote, v_cant, nullif(v_item->>'costo_unitario', '')::numeric);
      perform _ajustar_existencia(v_inst, p_destino, v_ins.id, v_lote, v_cant);

    elsif v_lote is not null then
      -- Salida de un lote específico
      select l.fecha_vencimiento into v_venc from lotes l where l.id = v_lote and l.insumo_id = v_ins.id;
      if not found then raise exception 'El lote no corresponde a %', v_ins.nombre; end if;
      if p_tipo <> 'baja' and v_venc is not null and v_venc < current_date then
        raise exception 'El lote de % está vencido: solo puede darse de baja', v_ins.nombre;
      end if;
      insert into movimiento_detalle (institucion_id, movimiento_id, insumo_id, lote_id, cantidad)
      values (v_inst, v_mov, v_ins.id, v_lote, v_cant);
      perform _ajustar_existencia(v_inst, p_origen, v_ins.id, v_lote, -v_cant);
      if p_tipo = 'transferencia' then
        perform _ajustar_existencia(v_inst, p_destino, v_ins.id, v_lote, v_cant);
      end if;

    else
      -- Salida automática FEFO (primero vence, primero sale)
      v_resto := v_cant;
      for v_fila in
        select e.lote_id, e.cantidad
          from existencias e join lotes l on l.id = e.lote_id
         where e.ubicacion_id = p_origen and e.insumo_id = v_ins.id and e.cantidad > 0
           and (p_tipo = 'baja' or l.fecha_vencimiento is null or l.fecha_vencimiento >= current_date)
         order by l.fecha_vencimiento nulls last, l.creado_en
         for update of e
      loop
        exit when v_resto <= 0;
        v_tomar := least(v_resto, v_fila.cantidad);
        insert into movimiento_detalle (institucion_id, movimiento_id, insumo_id, lote_id, cantidad)
        values (v_inst, v_mov, v_ins.id, v_fila.lote_id, v_tomar);
        perform _ajustar_existencia(v_inst, p_origen, v_ins.id, v_fila.lote_id, -v_tomar);
        if p_tipo = 'transferencia' then
          perform _ajustar_existencia(v_inst, p_destino, v_ins.id, v_fila.lote_id, v_tomar);
        end if;
        v_resto := v_resto - v_tomar;
      end loop;
      if v_resto > 0 then
        raise exception 'Stock vigente insuficiente de % en origen (faltan % %)', v_ins.nombre, trim_scale(v_resto), v_ins.unidad;
      end if;
    end if;
  end loop;

  perform generar_alertas(v_inst);
  return v_mov;
end $$;

-- Permisos de ejecución de funciones
revoke execute on function public._ajustar_existencia(uuid, uuid, uuid, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.generar_alertas(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.crear_institucion(text) from anon;
revoke execute on function public.unirse_institucion(text) from anon;
revoke execute on function public.actualizar_usuario(uuid, text, boolean) from anon;
revoke execute on function public.refrescar_alertas() from anon;
revoke execute on function public.registrar_movimiento(text, uuid, uuid, text, text, text, jsonb) from anon;

-- =====================================================================
--  SEGURIDAD A NIVEL DE FILA (RLS)
-- =====================================================================
alter table public.instituciones         enable row level security;
alter table public.perfiles              enable row level security;
alter table public.ubicaciones           enable row level security;
alter table public.categorias            enable row level security;
alter table public.insumos               enable row level security;
alter table public.lotes                 enable row level security;
alter table public.stock_parametros      enable row level security;
alter table public.movimientos           enable row level security;
alter table public.movimiento_detalle    enable row level security;
alter table public.existencias           enable row level security;
alter table public.notificaciones        enable row level security;
alter table public.notificaciones_leidas enable row level security;

-- Instituciones
create policy inst_select on public.instituciones for select to authenticated using (id = public.mi_institucion());
create policy inst_update on public.instituciones for update to authenticated
  using (id = public.mi_institucion() and public.mi_rol() = 'admin')
  with check (id = public.mi_institucion());

-- Perfiles: cada uno ve el suyo; los activos ven los de su institución
create policy perf_select on public.perfiles for select to authenticated
  using (id = auth.uid() or institucion_id = public.mi_institucion());

-- Lectura general por institución
create policy ubic_select  on public.ubicaciones        for select to authenticated using (institucion_id = public.mi_institucion());
create policy cat_select   on public.categorias         for select to authenticated using (institucion_id = public.mi_institucion());
create policy ins_select   on public.insumos            for select to authenticated using (institucion_id = public.mi_institucion());
create policy lote_select  on public.lotes              for select to authenticated using (institucion_id = public.mi_institucion());
create policy sp_select    on public.stock_parametros   for select to authenticated using (institucion_id = public.mi_institucion());
create policy mov_select   on public.movimientos        for select to authenticated using (institucion_id = public.mi_institucion());
create policy det_select   on public.movimiento_detalle for select to authenticated using (institucion_id = public.mi_institucion());
create policy exi_select   on public.existencias        for select to authenticated using (institucion_id = public.mi_institucion());
create policy not_select   on public.notificaciones     for select to authenticated using (institucion_id = public.mi_institucion());

-- Escritura de catálogos
create policy ubic_write on public.ubicaciones for all to authenticated
  using (institucion_id = public.mi_institucion() and public.mi_rol() = 'admin')
  with check (institucion_id = public.mi_institucion() and public.mi_rol() = 'admin');
create policy cat_write on public.categorias for all to authenticated
  using (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'))
  with check (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'));
create policy ins_write on public.insumos for all to authenticated
  using (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'))
  with check (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'));
create policy sp_write on public.stock_parametros for all to authenticated
  using (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'))
  with check (institucion_id = public.mi_institucion() and public.mi_rol() in ('admin', 'bodeguero'));

-- Notificaciones leídas (cada usuario las suyas)
create policy nl_select on public.notificaciones_leidas for select to authenticated using (usuario_id = auth.uid());
create policy nl_insert on public.notificaciones_leidas for insert to authenticated with check (usuario_id = auth.uid());

-- Movimientos, detalle, existencias y lotes NO tienen políticas de escritura:
-- solo se modifican mediante registrar_movimiento(), y nunca se editan ni borran.

-- Permisos explícitos para la API (por si el proyecto no los concede automáticamente).
-- El acceso real a cada fila lo controla RLS; anon (sin sesión) no recibe nada.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- Notificaciones en tiempo real
alter publication supabase_realtime add table public.notificaciones;

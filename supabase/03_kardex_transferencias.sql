-- =====================================================================
--  KARDEX — Mejora: transferencias con ubicación de origen/destino
--  Ejecutar en Supabase > SQL Editor (después de 01 y 02). Se puede re-ejecutar.
--  Cambios en v_kardex:
--    * contraparte_id / contraparte_nombre: la "otra" ubicación de una transferencia
--      (en la línea que sale: hacia dónde fue; en la que entra: de dónde vino)
--    * saldo_total: en la vista consolidada las líneas de un mismo movimiento muestran
--      el saldo después del movimiento completo (una transferencia no altera el total)
-- =====================================================================

drop view if exists public.v_kardex;

create view public.v_kardex with (security_invoker = true) as
with lineas as (
  -- Lado que recibe (entradas, ajustes +, y destino de transferencias)
  select m.institucion_id, m.id as movimiento_id, m.numero, m.fecha, m.tipo, m.motivo, m.documento, m.usuario_id,
         d.insumo_id, d.lote_id,
         m.ubicacion_destino_id as ubicacion_id,
         m.ubicacion_origen_id  as contraparte_id,
         d.cantidad as entrada, 0::numeric as salida
  from public.movimientos m join public.movimiento_detalle d on d.movimiento_id = m.id
  where m.ubicacion_destino_id is not null
  union all
  -- Lado que entrega (salidas, bajas, ajustes −, y origen de transferencias)
  select m.institucion_id, m.id, m.numero, m.fecha, m.tipo, m.motivo, m.documento, m.usuario_id,
         d.insumo_id, d.lote_id,
         m.ubicacion_origen_id,
         m.ubicacion_destino_id,
         0::numeric, d.cantidad
  from public.movimientos m join public.movimiento_detalle d on d.movimiento_id = m.id
  where m.ubicacion_origen_id is not null
), saldos as (
  select l.*,
         sum(l.entrada - l.salida) over (partition by l.insumo_id, l.ubicacion_id
                                         order by l.fecha, l.numero, l.lote_id
                                         rows unbounded preceding) as saldo_ubicacion,
         -- RANGE (por defecto): todas las líneas del mismo movimiento comparten el saldo final
         sum(l.entrada - l.salida) over (partition by l.insumo_id
                                         order by l.fecha, l.numero) as saldo_total
  from lineas l
)
select s.*, i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad,
       u.nombre as ubicacion_nombre, lo.numero_lote, lo.fecha_vencimiento, p.nombre as usuario_nombre,
       c.nombre as contraparte_nombre
from saldos s
join public.insumos i on i.id = s.insumo_id
join public.ubicaciones u on u.id = s.ubicacion_id
join public.lotes lo on lo.id = s.lote_id
left join public.ubicaciones c on c.id = s.contraparte_id
left join public.perfiles p on p.id = s.usuario_id;

grant select on public.v_kardex to authenticated;
revoke all on public.v_kardex from anon;

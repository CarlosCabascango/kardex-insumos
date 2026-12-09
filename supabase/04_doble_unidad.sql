-- =====================================================================
--  KARDEX — Doble unidad (unidad de compra + factor de conversión)
--  Ejecutar en Supabase > SQL Editor. Se puede re-ejecutar.
--
--  El inventario SIEMPRE se guarda en la unidad de consumo (insumos.unidad).
--  Si un insumo tiene unidad de compra, la app permite registrar en esa unidad
--  y convierte: cantidad_consumo = cantidad_compra × factor_compra.
--  Ej.: unidad = 'unidad', unidad_compra = 'caja', factor_compra = 100
--       → "3 cajas" se registran como 300 unidades.
-- =====================================================================

alter table public.insumos add column if not exists unidad_compra text;
alter table public.insumos add column if not exists factor_compra numeric(12,4);

alter table public.insumos drop constraint if exists insumos_doble_unidad_chk;
alter table public.insumos add constraint insumos_doble_unidad_chk check (
  (unidad_compra is null and factor_compra is null)
  or (unidad_compra is not null and length(trim(unidad_compra)) > 0 and factor_compra > 0)
);

comment on column public.insumos.unidad_compra is 'Unidad en que se compra/recibe (caja, paquete…). Opcional.';
comment on column public.insumos.factor_compra is 'Cuántas unidades de consumo trae 1 unidad de compra.';

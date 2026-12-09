-- =====================================================================
--  KARDEX — Catálogo base prehospitalario + revisión diaria de alertas
--  Ejecutar DESPUÉS de 01_schema.sql
-- =====================================================================

-- Carga un catálogo típico de ambulancia/primeros auxilios en la institución del admin.
-- No duplica códigos que ya existan. Devuelve cuántos insumos insertó.
create or replace function public.cargar_catalogo_base() returns int
language plpgsql security definer set search_path = public as $$
declare v_inst uuid := mi_institucion(); v_n int;
begin
  if mi_rol() is distinct from 'admin' then raise exception 'Solo un administrador puede cargar el catálogo'; end if;

  with base(codigo, nombre, categoria, unidad, presentacion, lote, venc) as (values
    ('CUR-001', 'Gasa estéril 10x10 cm',             'Curación', 'sobre', 'Sobre x 1', true, true),
    ('CUR-002', 'Apósito estéril 20x20 cm',           'Curación', 'unidad', 'Unidad', true, true),
    ('CUR-003', 'Venda elástica 4"',                  'Curación', 'unidad', 'Rollo', true, false),
    ('CUR-004', 'Venda elástica 6"',                  'Curación', 'unidad', 'Rollo', true, false),
    ('CUR-005', 'Venda de gasa 4"',                   'Curación', 'unidad', 'Rollo', true, true),
    ('CUR-006', 'Esparadrapo de tela 1"',             'Curación', 'unidad', 'Rollo', false, false),
    ('CUR-007', 'Micropore 1"',                       'Curación', 'unidad', 'Rollo', false, false),
    ('CUR-008', 'Solución salina 0.9% 500 ml (irrigación)', 'Curación', 'frasco', 'Frasco 500 ml', true, true),
    ('CUR-009', 'Clorhexidina 2%',                    'Curación', 'frasco', 'Frasco 120 ml', true, true),
    ('CUR-010', 'Torniquete táctico',                 'Curación', 'unidad', 'Unidad', false, false),
    ('CUR-011', 'Apósito hemostático',                'Curación', 'unidad', 'Sobre', true, true),
    ('CUR-012', 'Manta térmica (aluminizada)',        'Curación', 'unidad', 'Unidad', false, false),
    ('INM-001', 'Collarín cervical adulto ajustable', 'Inmovilización', 'unidad', 'Unidad', false, false),
    ('INM-002', 'Collarín cervical pediátrico',       'Inmovilización', 'unidad', 'Unidad', false, false),
    ('INM-003', 'Férula SAM / maleable',              'Inmovilización', 'unidad', 'Unidad', false, false),
    ('INM-004', 'Inmovilizador lateral de cabeza',    'Inmovilización', 'unidad', 'Juego', false, false),
    ('INM-005', 'Vendaje triangular',                 'Inmovilización', 'unidad', 'Unidad', false, false),
    ('VIA-001', 'Cánula orofaríngea (Guedel) set',    'Vía aérea y oxigenoterapia', 'set', 'Set tallas 0-5', false, false),
    ('VIA-002', 'Mascarilla de oxígeno con reservorio adulto', 'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', true, true),
    ('VIA-003', 'Mascarilla de oxígeno con reservorio pediátrica', 'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', true, true),
    ('VIA-004', 'Cánula nasal adulto',                'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', true, true),
    ('VIA-005', 'Bolsa-válvula-mascarilla (BVM) adulto', 'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', false, false),
    ('VIA-006', 'Bolsa-válvula-mascarilla (BVM) pediátrica', 'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', false, false),
    ('VIA-007', 'Sonda de aspiración No. 14',         'Vía aérea y oxigenoterapia', 'unidad', 'Unidad', true, true),
    ('VIA-008', 'Nebulizador adulto (kit)',           'Vía aérea y oxigenoterapia', 'unidad', 'Kit', true, true),
    ('SOL-001', 'Lactato de Ringer 1000 ml',          'Soluciones e infusión', 'funda', 'Funda 1000 ml', true, true),
    ('SOL-002', 'Cloruro de sodio 0.9% 1000 ml',      'Soluciones e infusión', 'funda', 'Funda 1000 ml', true, true),
    ('SOL-003', 'Equipo de venoclisis (macrogotero)', 'Soluciones e infusión', 'unidad', 'Unidad', true, true),
    ('SOL-004', 'Catéter IV No. 18',                  'Soluciones e infusión', 'unidad', 'Unidad', true, true),
    ('SOL-005', 'Catéter IV No. 20',                  'Soluciones e infusión', 'unidad', 'Unidad', true, true),
    ('SOL-006', 'Jeringa 5 ml',                       'Soluciones e infusión', 'unidad', 'Unidad', true, true),
    ('SOL-007', 'Jeringa 10 ml',                      'Soluciones e infusión', 'unidad', 'Unidad', true, true),
    ('SOL-008', 'Torundas con alcohol',               'Soluciones e infusión', 'sobre', 'Sobre', true, true),
    ('MED-001', 'Ácido acetilsalicílico 100 mg',      'Medicamentos', 'tableta', 'Blíster', true, true),
    ('MED-002', 'Salbutamol inhalador 100 mcg',       'Medicamentos', 'frasco', 'Inhalador', true, true),
    ('MED-003', 'Glucosa oral / dextrosa gel',        'Medicamentos', 'unidad', 'Sobre', true, true),
    ('MED-004', 'Epinefrina 1 mg/ml',                 'Medicamentos', 'ampolla', 'Ampolla 1 ml', true, true),
    ('EPP-001', 'Guantes de nitrilo talla M',         'Protección personal (EPP)', 'caja', 'Caja x 100', true, true),
    ('EPP-002', 'Guantes de nitrilo talla L',         'Protección personal (EPP)', 'caja', 'Caja x 100', true, true),
    ('EPP-003', 'Mascarilla N95',                     'Protección personal (EPP)', 'unidad', 'Unidad', true, true),
    ('EPP-004', 'Mascarilla quirúrgica',              'Protección personal (EPP)', 'caja', 'Caja x 50', true, true),
    ('EPP-005', 'Gafas de protección',                'Protección personal (EPP)', 'unidad', 'Unidad', false, false),
    ('EPP-006', 'Bata desechable',                    'Protección personal (EPP)', 'unidad', 'Unidad', true, true),
    ('EPP-007', 'Funda roja para desechos biológicos', 'Protección personal (EPP)', 'unidad', 'Unidad', false, false),
    ('DIA-001', 'Tiras reactivas de glucosa',         'Diagnóstico y monitoreo', 'caja', 'Caja x 50', true, true),
    ('DIA-002', 'Lancetas',                           'Diagnóstico y monitoreo', 'caja', 'Caja x 100', true, true),
    ('DIA-003', 'Electrodos para monitor/DEA adulto', 'Diagnóstico y monitoreo', 'par', 'Par', true, true),
    ('DIA-004', 'Electrodos para DEA pediátrico',     'Diagnóstico y monitoreo', 'par', 'Par', true, true)
  ), cats as (
    insert into categorias (institucion_id, nombre)
    select distinct v_inst, b.categoria from base b
    on conflict (institucion_id, nombre) do nothing
    returning id, nombre
  ), todas as (
    select id, nombre from cats
    union select id, nombre from categorias where institucion_id = v_inst
  ), ins as (
    insert into insumos (institucion_id, codigo, nombre, categoria_id, unidad, presentacion, controla_lote, controla_vencimiento)
    select v_inst, b.codigo, b.nombre, t.id, b.unidad, b.presentacion, b.lote, b.venc
    from base b join todas t on t.nombre = b.categoria
    on conflict (institucion_id, codigo) do nothing
    returning 1
  )
  select count(*) into v_n from ins;
  return v_n;
end $$;
revoke execute on function public.cargar_catalogo_base() from anon;

-- ---------------------------------------------------------------------
-- Revisión diaria de alertas (vencimientos avanzan aunque no haya movimientos)
-- Requiere habilitar la extensión pg_cron: Supabase > Database > Extensions > pg_cron
-- Hora en UTC: '0 11 * * *' = 06:00 en Ecuador/Colombia/Perú (UTC-5)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('kardex-alertas-diarias', '0 11 * * *', $$select public.generar_alertas()$$);

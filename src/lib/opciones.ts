import type { Opcion } from '../components/Selector'
import { TIPOS_UBIC } from './format'
import type { Categoria, Insumo, Ubicacion } from './types'

/** Insumos para el Selector, agrupados y ordenados por categoría */
export function opcionesInsumos(insumos: Insumo[], categorias: Categoria[] = [], derecha?: (i: Insumo) => string | undefined): Opcion[] {
  const nombreCat = new Map(categorias.map((c) => [c.id, c.nombre]))
  const orden = new Map(categorias.map((c, i) => [c.id, i]))
  return [...insumos]
    .sort(
      (a, b) =>
        (orden.get(a.categoria_id ?? '') ?? 9999) - (orden.get(b.categoria_id ?? '') ?? 9999) || a.nombre.localeCompare(b.nombre, 'es'),
    )
    .map((i) => ({
      value: i.id,
      codigo: i.codigo,
      label: i.nombre,
      grupo: (i.categoria_id && nombreCat.get(i.categoria_id)) || 'Sin categoría',
      derecha: derecha?.(i),
    }))
}

const PLURAL: Record<string, string> = { bodega: 'Bodegas', ambulancia: 'Ambulancias', botiquin: 'Botiquines' }

/** Ubicaciones agrupadas por tipo (Bodega, Ambulancia…) */
export function opcionesUbicaciones(ubicaciones: Ubicacion[], excluir?: string): Opcion[] {
  const orden = ['bodega', 'ambulancia', 'botiquin']
  return ubicaciones
    .filter((u) => u.id !== excluir)
    .sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || a.nombre.localeCompare(b.nombre, 'es'))
    .map((u) => ({ value: u.id, label: u.nombre, grupo: PLURAL[u.tipo] ?? TIPOS_UBIC[u.tipo], sub: u.descripcion || undefined }))
}

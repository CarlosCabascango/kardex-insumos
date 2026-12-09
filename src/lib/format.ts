import type { EstadoStock, EstadoVencimiento, Rol, TipoMovimiento, TipoUbicacion } from './types'

export const fmtNum = (n: number | null | undefined) =>
  n == null ? '—' : Number(n).toLocaleString('es', { maximumFractionDigits: 2 })

/** Fecha 'YYYY-MM-DD' (sin zona horaria) -> 'DD/MM/AAAA' */
export const fmtFecha = (f: string | null | undefined) => {
  if (!f) return '—'
  const [y, m, d] = f.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export const fmtFechaHora = (f: string | null | undefined) =>
  f ? new Date(f).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' }) : '—'

export const hoyISO = () => {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

// ---------- Doble unidad ----------
type ConUnidades = { unidad: string; unidad_compra?: string | null; factor_compra?: number | null }

export const tieneDoble = (i?: ConUnidades | null): i is ConUnidades & { unidad_compra: string; factor_compra: number } =>
  !!(i?.unidad_compra && Number(i.factor_compra) > 0)

/** 260 guantes con caja×100 -> "2 caja + 60 unidad". Vacío si no aplica o no completa 1 unidad de compra. */
export function equivalencia(cant: number | null | undefined, i?: ConUnidades | null): string {
  if (cant == null || !tieneDoble(i)) return ''
  const f = Number(i.factor_compra)
  const enteras = Math.floor(Number(cant) / f + 1e-9)
  if (enteras < 1) return ''
  const resto = Math.round((Number(cant) - enteras * f) * 100) / 100
  return `${fmtNum(enteras)} ${i.unidad_compra}${resto > 0 ? ` + ${fmtNum(resto)} ${i.unidad}` : ''}`
}

/** Timestamp UTC -> fecha local 'YYYY-MM-DD' */
export const diaLocal = (ts: string) => {
  const d = new Date(ts)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

/** 'YYYY-MM-DD' local -> instante ISO de inicio / fin de ese día */
export const inicioDia = (f: string) => new Date(f + 'T00:00:00').toISOString()
export const finDia = (f: string) => new Date(f + 'T23:59:59.999').toISOString()

export const TIPOS_MOV: Record<TipoMovimiento, { label: string; corto: string; icono: string; signo: '+' | '-' | '±'; ayuda: string }> = {
  entrada: { label: 'Entrada', corto: 'Entrada', icono: '↓', signo: '+', ayuda: 'Compra, donación o recepción de insumos' },
  transferencia: { label: 'Transferencia', corto: 'Transferencia', icono: '⇄', signo: '±', ayuda: 'Mover insumos entre bodegas y ambulancias' },
  salida: { label: 'Salida / consumo', corto: 'Consumo', icono: '↑', signo: '-', ayuda: 'Uso en atención o emergencia' },
  ajuste_positivo: { label: 'Ajuste (+)', corto: 'Ajuste +', icono: '+', signo: '+', ayuda: 'Corrección por conteo físico (sobrante)' },
  ajuste_negativo: { label: 'Ajuste (−)', corto: 'Ajuste −', icono: '−', signo: '-', ayuda: 'Corrección por conteo físico (faltante)' },
  baja: { label: 'Baja', corto: 'Baja', icono: '✕', signo: '-', ayuda: 'Insumo vencido, dañado o contaminado' },
}

export const TIPOS_UBIC: Record<TipoUbicacion, string> = {
  bodega: 'Bodega',
  ambulancia: 'Ambulancia',
  botiquin: 'Botiquín',
}

export const ROLES: Record<Rol, { label: string; ayuda: string }> = {
  admin: { label: 'Administrador', ayuda: 'Todo, incluidos usuarios y parámetros' },
  bodeguero: { label: 'Bodeguero', ayuda: 'Catálogo, mínimos y todos los movimientos' },
  paramedico: { label: 'Paramédico', ayuda: 'Consulta y registra salidas (consumos)' },
  consulta: { label: 'Consulta', ayuda: 'Solo lectura' },
}

export const ESTADO_STOCK: Record<EstadoStock, { label: string; clase: string }> = {
  sin_stock: { label: 'Sin stock', clase: 'b-critica' },
  bajo: { label: 'Stock bajo', clase: 'b-alta' },
  exceso: { label: 'Sobre máximo', clase: 'b-info' },
  ok: { label: 'OK', clase: 'b-ok' },
}

export const ESTADO_VENC: Record<EstadoVencimiento, { label: string; clase: string }> = {
  vencido: { label: 'Vencido', clase: 'b-critica' },
  critico: { label: 'Vence pronto', clase: 'b-alta' },
  por_vencer: { label: 'Por vencer', clase: 'b-media' },
  vigente: { label: 'Vigente', clase: 'b-ok' },
  sin_vencimiento: { label: 'No vence', clase: 'b-gris' },
}


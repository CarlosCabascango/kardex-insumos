import { useMemo, useState } from 'react'
import { q, supabase } from '../lib/supabase'
import { useData } from '../lib/hooks'
import { diaLocal, tieneDoble, ESTADO_STOCK, ESTADO_VENC, finDia, fmtFecha, fmtNum, hoyISO, inicioDia, TIPOS_UBIC } from '../lib/format'
import type { ReporteDatos } from '../lib/exportar'
import MenuExportar from '../components/MenuExportar'
import type { Existencia, Insumo, StockResumen, TipoMovimiento, Ubicacion } from '../lib/types'

type TipoReporte = 'consumo' | 'consumo_ubicacion' | 'vencimientos' | 'reposicion'

const REPORTES: { id: TipoReporte; titulo: string; ayuda: string }[] = [
  { id: 'consumo', titulo: '📉 Consumo por insumo', ayuda: 'Cuánto se usó de cada insumo en un período' },
  { id: 'consumo_ubicacion', titulo: '🚑 Consumo por ubicación', ayuda: 'Consumo de cada ambulancia o bodega' },
  { id: 'vencimientos', titulo: '⏰ Próximos vencimientos', ayuda: 'Lotes vencidos o que vencen pronto' },
  { id: 'reposicion', titulo: '🛒 Necesidad de reposición', ayuda: 'Qué falta para llegar al máximo' },
]

interface LineaConsumo {
  tipo: TipoMovimiento
  fecha: string
  ubicacion_origen_id: string | null
  movimiento_detalle: { cantidad: number; insumo_id: string; insumos: { codigo: string; nombre: string; unidad: string } | null }[]
}

/** Cantidad a pedir redondeada hacia arriba en la unidad de compra: 130 guantes (caja×100) -> '2 caja' */
const pedidoEnCompra = (cant: number, i?: Insumo) =>
  cant > 0 && tieneDoble(i) ? `${Math.ceil(cant / Number(i.factor_compra) - 1e-9)} ${i.unidad_compra}` : ''

const haceDias = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return diaLocal(d.toISOString())
}

export default function Reportes() {
  const [tipo, setTipo] = useState<TipoReporte>('consumo')
  const [desde, setDesde] = useState(haceDias(30))
  const [hasta, setHasta] = useState(hoyISO())
  const [ubic, setUbic] = useState('')
  const [dias, setDias] = useState(90)

  const { data: ubicaciones } = useData(() => q<Ubicacion[]>(supabase.from('ubicaciones').select('*').order('tipo').order('nombre')))
  const nombreUbic = (id: string | null) => ubicaciones?.find((u) => u.id === id)?.nombre ?? '—'
  const textoUbic = ubic ? nombreUbic(ubic) : 'Todas las ubicaciones'
  const esConsumo = tipo === 'consumo' || tipo === 'consumo_ubicacion'

  const { data, loading, error } = useData(async () => {
    if (esConsumo) {
      let c = supabase
        .from('movimientos')
        .select('tipo, fecha, ubicacion_origen_id, movimiento_detalle(cantidad, insumo_id, insumos(codigo, nombre, unidad))')
        .in('tipo', ['salida', 'baja', 'ajuste_negativo'])
        .gte('fecha', inicioDia(desde))
        .lte('fecha', finDia(hasta))
        .limit(10000)
      if (ubic) c = c.eq('ubicacion_origen_id', ubic)
      return { consumo: await q<LineaConsumo[]>(c) }
    }
    if (tipo === 'vencimientos') {
      const limite = new Date()
      limite.setDate(limite.getDate() + dias)
      let c = supabase
        .from('v_existencias')
        .select('*')
        .gt('cantidad', 0)
        .not('fecha_vencimiento', 'is', null)
        .lte('fecha_vencimiento', diaLocal(limite.toISOString()))
        .order('fecha_vencimiento')
      if (ubic) c = c.eq('ubicacion_id', ubic)
      return { vencimientos: await q<Existencia[]>(c) }
    }
    let c = supabase.from('v_stock_resumen').select('*').in('estado', ['sin_stock', 'bajo']).order('ubicacion_nombre').order('insumo_nombre')
    if (ubic) c = c.eq('ubicacion_id', ubic)
    const [reposicion, insumos] = await Promise.all([
      q<StockResumen[]>(c),
      q<Insumo[]>(supabase.from('insumos').select('id, unidad, unidad_compra, factor_compra')),
    ])
    return { reposicion, insumos: new Map(insumos.map((i) => [i.id, i])) }
  }, [tipo, desde, hasta, ubic, dias])

  const reporte: ReporteDatos | null = useMemo(() => {
    if (!data) return null
    const periodo = `Del ${fmtFecha(desde)} al ${fmtFecha(hasta)}`
    const nDias = Math.max(1, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 86400000) + 1)

    if (esConsumo && data.consumo) {
      type Acum = { codigo: string; nombre: string; unidad: string; ubicacion: string; consumo: number; bajas: number; ajustes: number; atenciones: Set<string> }
      const mapa = new Map<string, Acum>()
      data.consumo.forEach((m, idx) => {
        for (const d of m.movimiento_detalle) {
          const clave = tipo === 'consumo_ubicacion' ? `${m.ubicacion_origen_id}|${d.insumo_id}` : d.insumo_id
          let a = mapa.get(clave)
          if (!a) {
            a = {
              codigo: d.insumos?.codigo ?? '',
              nombre: d.insumos?.nombre ?? '',
              unidad: d.insumos?.unidad ?? '',
              ubicacion: nombreUbic(m.ubicacion_origen_id),
              consumo: 0,
              bajas: 0,
              ajustes: 0,
              atenciones: new Set(),
            }
            mapa.set(clave, a)
          }
          const cant = Number(d.cantidad)
          if (m.tipo === 'salida') {
            a.consumo += cant
            a.atenciones.add(String(idx))
          } else if (m.tipo === 'baja') a.bajas += cant
          else a.ajustes += cant
        }
      })
      const lista = [...mapa.values()].sort((x, y) =>
        tipo === 'consumo_ubicacion' ? x.ubicacion.localeCompare(y.ubicacion) || y.consumo - x.consumo : y.consumo - x.consumo,
      )
      const filas = lista.map((a) => ({
        ...(tipo === 'consumo_ubicacion' ? { Ubicación: a.ubicacion } : {}),
        Código: a.codigo,
        Insumo: a.nombre,
        Unidad: a.unidad,
        Consumo: a.consumo,
        'Salidas registradas': a.atenciones.size,
        'Promedio diario': Math.round((a.consumo / nDias) * 100) / 100,
        Bajas: a.bajas,
        'Ajustes (−)': a.ajustes,
        'Total egresos': a.consumo + a.bajas + a.ajustes,
      }))
      const suma = (k: 'consumo' | 'bajas' | 'ajustes') => lista.reduce((s, a) => s + a[k], 0)
      return {
        archivo: tipo === 'consumo' ? 'consumo_por_insumo' : 'consumo_por_ubicacion',
        titulo: tipo === 'consumo' ? 'Consumo por insumo' : 'Consumo por ubicación',
        subtitulo: `${periodo} (${nDias} días) · ${textoUbic}`,
        filas,
        totales: filas.length
          ? {
              [tipo === 'consumo_ubicacion' ? 'Ubicación' : 'Código']: 'TOTALES',
              Consumo: suma('consumo'),
              Bajas: suma('bajas'),
              'Ajustes (−)': suma('ajustes'),
              'Total egresos': suma('consumo') + suma('bajas') + suma('ajustes'),
            }
          : undefined,
      }
    }

    if (tipo === 'vencimientos' && data.vencimientos) {
      return {
        archivo: 'proximos_vencimientos',
        titulo: 'Lotes vencidos y próximos a vencer',
        subtitulo: `Vencen hasta en ${dias} días (incluye vencidos) · ${textoUbic}`,
        filas: data.vencimientos.map((e) => ({
          Vence: fmtFecha(e.fecha_vencimiento),
          Días: e.dias_para_vencer,
          Estado: ESTADO_VENC[e.estado_vencimiento].label,
          Código: e.insumo_codigo,
          Insumo: e.insumo_nombre,
          Lote: e.numero_lote,
          Ubicación: e.ubicacion_nombre,
          Cantidad: Number(e.cantidad),
          Unidad: e.unidad,
        })),
      }
    }

    if (tipo === 'reposicion' && data.reposicion) {
      return {
        archivo: 'necesidad_reposicion',
        titulo: 'Necesidad de reposición',
        subtitulo: `Insumos bajo el mínimo · ${textoUbic} · Sugerido = máximo (o mínimo si no hay máximo) − stock actual`,
        filas: data.reposicion.map((r) => {
          const objetivo = Number(r.maximo ?? r.minimo ?? 0)
          return {
            Ubicación: r.ubicacion_nombre,
            Código: r.insumo_codigo,
            Insumo: r.insumo_nombre,
            Estado: ESTADO_STOCK[r.estado].label,
            Actual: Number(r.cantidad),
            Mínimo: r.minimo == null ? null : Number(r.minimo),
            Máximo: r.maximo == null ? null : Number(r.maximo),
            'Cantidad sugerida': Math.max(0, objetivo - Number(r.cantidad)),
            'Pedir (compra)': pedidoEnCompra(Math.max(0, objetivo - Number(r.cantidad)), data.insumos?.get(r.insumo_id)),
            Unidad: r.unidad,
          }
        }),
      }
    }
    return null
  }, [data, tipo, desde, hasta, ubic, dias, ubicaciones])

  const cols = reporte?.filas.length ? Object.keys(reporte.filas[0]) : []
  const esNum = (c: string) => reporte!.filas.some((f) => typeof f[c] === 'number')

  return (
    <div className="pagina">
      <div className="reportes-tipos">
        {REPORTES.map((r) => (
          <button key={r.id} className={`reporte-tipo ${tipo === r.id ? 'activo' : ''}`} onClick={() => setTipo(r.id)}>
            <strong>{r.titulo}</strong>
            <span>{r.ayuda}</span>
          </button>
        ))}
      </div>

      <div className="filtros">
        <select value={ubic} onChange={(e) => setUbic(e.target.value)}>
          <option value="">Todas las ubicaciones</option>
          {ubicaciones?.map((u) => (
            <option key={u.id} value={u.id}>
              {TIPOS_UBIC[u.tipo]}: {u.nombre}
            </option>
          ))}
        </select>
        {esConsumo && (
          <>
            <label className="en-linea">
              Desde <input type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
            </label>
            <label className="en-linea">
              Hasta <input type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
            </label>
          </>
        )}
        {tipo === 'vencimientos' && (
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            {[30, 60, 90, 180, 365].map((d) => (
              <option key={d} value={d}>
                Vencen en los próximos {d} días
              </option>
            ))}
          </select>
        )}
        <MenuExportar reporte={() => reporte!} disabled={loading || !reporte?.filas.length} />
      </div>

      {error && <div className="alerta-caja error">{error}</div>}

      <div className="tarjeta">
        <div className="tarjeta-cab">
          <div>
            <h3>{reporte?.titulo ?? REPORTES.find((r) => r.id === tipo)?.titulo}</h3>
            {reporte?.subtitulo && <div className="celda-sec">{reporte.subtitulo}</div>}
          </div>
          {reporte && <span className="celda-sec">{reporte.filas.length} filas</span>}
        </div>
        {loading && <p className="vacio">Cargando…</p>}
        {!loading && reporte && reporte.filas.length === 0 && <p className="vacio">Sin datos para los filtros seleccionados.</p>}
        {!loading && reporte && reporte.filas.length > 0 && (
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th key={c} className={esNum(c) ? 'num' : ''}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reporte.filas.map((f, i) => (
                  <tr key={i}>
                    {cols.map((c) => (
                      <td key={c} className={esNum(c) ? 'num' : ''}>
                        {typeof f[c] === 'number' ? fmtNum(f[c] as number) : String(f[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {reporte.totales && (
                <tfoot>
                  <tr>
                    {cols.map((c) => (
                      <td key={c} className={esNum(c) ? 'num' : ''}>
                        {typeof reporte.totales![c] === 'number' ? fmtNum(reporte.totales![c] as number) : String(reporte.totales![c] ?? '')}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

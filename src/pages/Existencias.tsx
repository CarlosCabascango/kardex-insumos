import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { q, supabase } from '../lib/supabase'
import { useData } from '../lib/hooks'
import { equivalencia, ESTADO_STOCK, ESTADO_VENC, fmtFecha, fmtNum, TIPOS_UBIC } from '../lib/format'
import type { ReporteDatos } from '../lib/exportar'
import MenuExportar from '../components/MenuExportar'
import type { EstadoStock, EstadoVencimiento, Existencia, Insumo, StockResumen, Ubicacion } from '../lib/types'

type Vista = 'resumen' | 'lotes'

export default function Existencias() {
  const [vista, setVista] = useState<Vista>('resumen')
  const [ubic, setUbic] = useState('')
  const [estado, setEstado] = useState('')
  const [texto, setTexto] = useState('')

  const { data, loading, error } = useData(async () => {
    const [resumen, lotes, ubicaciones, insumos] = await Promise.all([
      q<StockResumen[]>(supabase.from('v_stock_resumen').select('*').order('insumo_nombre')),
      q<Existencia[]>(supabase.from('v_existencias').select('*').gt('cantidad', 0).order('fecha_vencimiento', { nullsFirst: false })),
      q<Ubicacion[]>(supabase.from('ubicaciones').select('*').eq('activa', true).order('nombre')),
      q<Insumo[]>(supabase.from('insumos').select('id, unidad, unidad_compra, factor_compra')),
    ])
    return { resumen, lotes, ubicaciones, insumos: new Map(insumos.map((i) => [i.id, i])) }
  })

  const t = texto.trim().toLowerCase()
  const coincide = (x: { insumo_nombre: string; insumo_codigo: string; categoria_nombre: string | null }) =>
    !t || x.insumo_nombre.toLowerCase().includes(t) || x.insumo_codigo.toLowerCase().includes(t) || (x.categoria_nombre ?? '').toLowerCase().includes(t)

  const resumen = useMemo(
    () =>
      (data?.resumen ?? []).filter(
        (r) => (!ubic || r.ubicacion_id === ubic) && (!estado || r.estado === estado) && coincide(r) && (r.cantidad > 0 || r.minimo != null),
      ),
    [data, ubic, estado, t],
  )
  const lotes = useMemo(
    () => (data?.lotes ?? []).filter((r) => (!ubic || r.ubicacion_id === ubic) && (!estado || r.estado_vencimiento === estado) && coincide(r)),
    [data, ubic, estado, t],
  )

  function reporte(): ReporteDatos {
    const etiquetaEstado = estado
      ? vista === 'resumen'
        ? ESTADO_STOCK[estado as EstadoStock]?.label
        : ESTADO_VENC[estado as EstadoVencimiento]?.label
      : ''
    const subtitulo = [
      ubic ? data?.ubicaciones.find((u) => u.id === ubic)?.nombre : 'Todas las ubicaciones',
      etiquetaEstado && `Estado: ${etiquetaEstado}`,
      texto && `Búsqueda: "${texto}"`,
    ]
      .filter(Boolean)
      .join(' · ')
    if (vista === 'resumen')
      return {
        archivo: 'existencias',
        titulo: 'Existencias por insumo y ubicación',
        subtitulo,
        filas: resumen.map((r) => ({
          Código: r.insumo_codigo,
          Insumo: r.insumo_nombre,
          Categoría: r.categoria_nombre,
          Ubicación: r.ubicacion_nombre,
          Cantidad: Number(r.cantidad),
          Unidad: r.unidad,
          Equivale: equivalencia(r.cantidad, data?.insumos.get(r.insumo_id)),
          Mínimo: r.minimo == null ? null : Number(r.minimo),
          Máximo: r.maximo == null ? null : Number(r.maximo),
          Estado: ESTADO_STOCK[r.estado].label,
        })),
      }
    return {
      archivo: 'existencias_por_lote',
      titulo: 'Existencias por lote y vencimiento',
      subtitulo,
      filas: lotes.map((r) => ({
        Código: r.insumo_codigo,
        Insumo: r.insumo_nombre,
        Ubicación: r.ubicacion_nombre,
        Lote: r.numero_lote,
        Vencimiento: fmtFecha(r.fecha_vencimiento),
        'Días para vencer': r.dias_para_vencer,
        Cantidad: Number(r.cantidad),
        Unidad: r.unidad,
        Equivale: equivalencia(r.cantidad, data?.insumos.get(r.insumo_id)),
        Estado: ESTADO_VENC[r.estado_vencimiento].label,
      })),
    }
  }

  return (
    <div className="pagina">
      <div className="pestanas pestanas-pagina">
        <button className={vista === 'resumen' ? 'activa' : ''} onClick={() => { setVista('resumen'); setEstado('') }}>
          Por insumo y ubicación
        </button>
        <button className={vista === 'lotes' ? 'activa' : ''} onClick={() => { setVista('lotes'); setEstado('') }}>
          Por lote y vencimiento
        </button>
      </div>

      <div className="filtros">
        <input placeholder="🔎 Buscar insumo, código o categoría" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select value={ubic} onChange={(e) => setUbic(e.target.value)}>
          <option value="">Todas las ubicaciones</option>
          {data?.ubicaciones.map((u) => (
            <option key={u.id} value={u.id}>
              {TIPOS_UBIC[u.tipo]}: {u.nombre}
            </option>
          ))}
        </select>
        <select value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(vista === 'resumen' ? ESTADO_STOCK : ESTADO_VENC).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <MenuExportar reporte={reporte} disabled={loading} />
      </div>

      {error && <div className="alerta-caja error">{error}</div>}
      {loading && <p className="vacio">Cargando…</p>}

      {!loading && vista === 'resumen' && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Insumo</th>
                <th>Ubicación</th>
                <th className="num">Cantidad</th>
                <th className="num">Mín.</th>
                <th className="num">Máx.</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {resumen.map((r) => (
                <tr key={r.insumo_id + r.ubicacion_id}>
                  <td>
                    <div className="celda-principal">{r.insumo_nombre}</div>
                    <div className="celda-sec">
                      {r.insumo_codigo} · {r.categoria_nombre ?? 'Sin categoría'}
                    </div>
                  </td>
                  <td>{r.ubicacion_nombre}</td>
                  <td className="num fuerte">
                    {fmtNum(r.cantidad)} <span className="celda-sec">{r.unidad}</span>
                    {equivalencia(r.cantidad, data?.insumos.get(r.insumo_id)) && (
                      <div className="celda-sec">= {equivalencia(r.cantidad, data?.insumos.get(r.insumo_id))}</div>
                    )}
                  </td>
                  <td className="num">{fmtNum(r.minimo)}</td>
                  <td className="num">{fmtNum(r.maximo)}</td>
                  <td>
                    <span className={`badge ${ESTADO_STOCK[r.estado].clase}`}>{ESTADO_STOCK[r.estado].label}</span>
                  </td>
                  <td>
                    <Link className="btn-link" to={`/kardex?insumo=${r.insumo_id}&ubicacion=${r.ubicacion_id}`}>
                      Kardex
                    </Link>
                  </td>
                </tr>
              ))}
              {resumen.length === 0 && (
                <tr>
                  <td colSpan={7} className="vacio">
                    Sin resultados
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!loading && vista === 'lotes' && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Insumo</th>
                <th>Ubicación</th>
                <th>Lote</th>
                <th>Vence</th>
                <th className="num">Cantidad</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lotes.map((r) => (
                <tr key={r.lote_id + r.ubicacion_id}>
                  <td>
                    <div className="celda-principal">{r.insumo_nombre}</div>
                    <div className="celda-sec">{r.insumo_codigo}</div>
                  </td>
                  <td>{r.ubicacion_nombre}</td>
                  <td>{r.numero_lote}</td>
                  <td>
                    {fmtFecha(r.fecha_vencimiento)}
                    {r.dias_para_vencer != null && (
                      <div className="celda-sec">
                        {r.dias_para_vencer < 0 ? `hace ${-r.dias_para_vencer} días` : `en ${r.dias_para_vencer} días`}
                      </div>
                    )}
                  </td>
                  <td className="num fuerte">
                    {fmtNum(r.cantidad)} <span className="celda-sec">{r.unidad}</span>
                    {equivalencia(r.cantidad, data?.insumos.get(r.insumo_id)) && (
                      <div className="celda-sec">= {equivalencia(r.cantidad, data?.insumos.get(r.insumo_id))}</div>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${ESTADO_VENC[r.estado_vencimiento].clase}`}>{ESTADO_VENC[r.estado_vencimiento].label}</span>
                  </td>
                </tr>
              ))}
              {lotes.length === 0 && (
                <tr>
                  <td colSpan={6} className="vacio">
                    Sin resultados
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

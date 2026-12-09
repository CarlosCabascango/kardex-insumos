import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { q, supabase } from '../lib/supabase'
import { useData } from '../lib/hooks'
import { diaLocal, fmtFecha, fmtFechaHora, fmtNum, TIPOS_MOV } from '../lib/format'
import type { Categoria, Insumo, KardexFila, Ubicacion } from '../lib/types'
import type { ReporteDatos } from '../lib/exportar'
import MenuExportar from '../components/MenuExportar'
import Selector from '../components/Selector'
import { opcionesInsumos, opcionesUbicaciones } from '../lib/opciones'

const esTransf = (f: KardexFila) => f.tipo === 'transferencia'
const envia = (f: KardexFila) => Number(f.salida) > 0

const etiquetaTipo = (f: KardexFila) =>
  esTransf(f) ? (envia(f) ? '↗ Transferencia enviada' : '↘ Transferencia recibida') : TIPOS_MOV[f.tipo].label

/** "hacia Ambulancia A-01" / "desde Bodega central" (solo transferencias) */
const desdeHacia = (f: KardexFila) =>
  esTransf(f) && f.contraparte_nombre ? `${envia(f) ? 'hacia' : 'desde'} ${f.contraparte_nombre}` : ''

export default function Kardex() {
  const [params, setParams] = useSearchParams()
  const insumoId = params.get('insumo') ?? ''
  const ubicacionId = params.get('ubicacion') ?? ''
  const desde = params.get('desde') ?? ''
  const hasta = params.get('hasta') ?? ''
  const consolidado = !ubicacionId

  const cambiar = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }

  const { data: cat } = useData(async () => {
    const [insumos, ubicaciones, categorias] = await Promise.all([
      q<Insumo[]>(supabase.from('insumos').select('*').order('nombre')),
      q<Ubicacion[]>(supabase.from('ubicaciones').select('*').order('nombre')),
      q<Categoria[]>(supabase.from('categorias').select('*').order('nombre')),
    ])
    return { insumos, ubicaciones, categorias }
  })

  // Se trae el historial completo del insumo (el saldo se calcula en la base) y se filtra por fecha en pantalla.
  // Dentro de un mismo movimiento se muestra primero la línea que sale y luego la que entra.
  const { data: filas, loading, error } = useData(async () => {
    if (!insumoId) return [] as KardexFila[]
    let c = supabase.from('v_kardex').select('*').eq('insumo_id', insumoId)
    if (ubicacionId) c = c.eq('ubicacion_id', ubicacionId)
    const datos = await q<KardexFila[]>(c.order('fecha').order('numero').limit(5000))
    return datos.sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) ||
        a.numero - b.numero ||
        a.lote_id.localeCompare(b.lote_id) ||
        Number(b.salida) - Number(a.salida),
    )
  }, [insumoId, ubicacionId])

  const insumo = cat?.insumos.find((i) => i.id === insumoId)
  const saldoDe = (f: KardexFila) => (ubicacionId ? f.saldo_ubicacion : f.saldo_total)

  const visibles = useMemo(() => {
    const todas = filas ?? []
    return todas.filter((f) => {
      const d = diaLocal(f.fecha)
      return (!desde || d >= desde) && (!hasta || d <= hasta)
    })
  }, [filas, desde, hasta])

  const saldoInicial = useMemo(() => {
    if (!desde || !filas) return null
    const previas = filas.filter((f) => diaLocal(f.fecha) < desde)
    return previas.length ? saldoDe(previas[previas.length - 1]) : 0
  }, [filas, desde, ubicacionId])

  // En consolidado las transferencias son internas: no suman a entradas ni salidas de la institución
  const cuentaComoMovimiento = (f: KardexFila) => !(consolidado && esTransf(f))
  const totEntradas = visibles.filter(cuentaComoMovimiento).reduce((s, f) => s + Number(f.entrada), 0)
  const totSalidas = visibles.filter(cuentaComoMovimiento).reduce((s, f) => s + Number(f.salida), 0)
  const totTransferido = visibles.filter((f) => esTransf(f)).reduce((s, f) => s + Number(f.salida), 0)
  const ultimaHastaFin = (filas ?? []).filter((f) => !hasta || diaLocal(f.fecha) <= hasta).at(-1)
  const saldoFinal = ultimaHastaFin ? saldoDe(ultimaHastaFin) : 0

  function reporte(): ReporteDatos {
    const ubic = cat?.ubicaciones.find((u) => u.id === ubicacionId)?.nombre ?? 'Todas las ubicaciones (consolidado)'
    const periodo = desde || hasta ? ` · Del ${desde ? fmtFecha(desde) : 'inicio'} al ${hasta ? fmtFecha(hasta) : 'hoy'}` : ''
    const filasRep: Record<string, unknown>[] = visibles.map((f) => ({
      Fecha: fmtFechaHora(f.fecha),
      'N.º': f.numero,
      Tipo: etiquetaTipo(f).replace(/^[↗↘]\s*/, ''),
      Ubicación: f.ubicacion_nombre,
      'Desde / Hacia': desdeHacia(f),
      Lote: f.numero_lote,
      Vence: fmtFecha(f.fecha_vencimiento),
      Entrada: Number(f.entrada) || null,
      Salida: Number(f.salida) || null,
      Saldo: Number(saldoDe(f)),
      Motivo: f.motivo,
      Usuario: f.usuario_nombre,
    }))
    if (saldoInicial != null)
      filasRep.unshift({
        Fecha: fmtFecha(desde),
        'N.º': null,
        Tipo: 'Saldo inicial',
        Ubicación: '',
        'Desde / Hacia': '',
        Lote: '',
        Vence: '',
        Entrada: null,
        Salida: null,
        Saldo: Number(saldoInicial),
        Motivo: '',
        Usuario: '',
      })
    const notaTransf =
      consolidado && totTransferido ? ` · Transferencias internas: ${fmtNum(totTransferido)} (no alteran el total)` : ''
    return {
      archivo: `kardex_${insumo?.codigo ?? ''}`,
      titulo: `Kardex: ${insumo?.codigo} — ${insumo?.nombre}`,
      subtitulo: `${ubic}${periodo} · Unidad: ${insumo?.unidad}${notaTransf}`,
      filas: filasRep,
      totales: {
        Fecha: consolidado ? 'TOTALES (sin transferencias)' : 'TOTALES',
        Entrada: totEntradas,
        Salida: totSalidas,
        Saldo: Number(saldoFinal),
      },
    }
  }

  /** Clase visual para agrupar las dos líneas de una misma transferencia en el consolidado */
  const clasePar = (f: KardexFila, i: number) => {
    if (!esTransf(f)) return ''
    if (!consolidado) return 'fila-transf'
    const sig = visibles[i + 1]
    const mismoMovSig = sig && sig.movimiento_id === f.movimiento_id && sig.lote_id === f.lote_id && esTransf(sig)
    return `fila-transf ${mismoMovSig ? 'par-inicio' : 'par-fin'}`
  }

  return (
    <div className="pagina">
      <div className="filtros">
        <Selector
          className="sel-ancho"
          titulo="Insumo"
          placeholder="Buscar insumo…"
          buscar
          recientes="insumos"
          value={insumoId}
          onChange={(v) => cambiar('insumo', v)}
          opciones={opcionesInsumos(cat?.insumos ?? [], cat?.categorias ?? [])}
        />
        <Selector
          titulo="Ubicación"
          value={ubicacionId}
          onChange={(v) => cambiar('ubicacion', v)}
          opcionVacia="Todas las ubicaciones (consolidado)"
          opciones={opcionesUbicaciones(cat?.ubicaciones ?? [])}
        />
        <label className="en-linea">
          Desde <input type="date" value={desde} onChange={(e) => cambiar('desde', e.target.value)} />
        </label>
        <label className="en-linea">
          Hasta <input type="date" value={hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
        </label>
        <MenuExportar reporte={reporte} disabled={!visibles.length} />
      </div>

      {!insumoId && <p className="vacio">Seleccione un insumo para ver su tarjeta kardex.</p>}
      {error && <div className="alerta-caja error">{error}</div>}
      {insumoId && loading && <p className="vacio">Cargando…</p>}

      {insumoId && !loading && insumo && (
        <>
          <div className="kpis kpis-chicos">
            {saldoInicial != null && (
              <div className="kpi kpi-ok">
                <span className="kpi-num">{fmtNum(saldoInicial)}</span>
                <span className="kpi-lbl">Saldo inicial</span>
              </div>
            )}
            <div className="kpi kpi-ok">
              <span className="kpi-num">+{fmtNum(totEntradas)}</span>
              <span className="kpi-lbl">{consolidado ? 'Entradas a la institución' : 'Entradas'}</span>
            </div>
            <div className="kpi kpi-ok">
              <span className="kpi-num">−{fmtNum(totSalidas)}</span>
              <span className="kpi-lbl">{consolidado ? 'Salidas de la institución' : 'Salidas'}</span>
            </div>
            {consolidado && totTransferido > 0 && (
              <div className="kpi kpi-info">
                <span className="kpi-num">⇄ {fmtNum(totTransferido)}</span>
                <span className="kpi-lbl">Transferido entre ubicaciones</span>
              </div>
            )}
            <div className="kpi kpi-media">
              <span className="kpi-num">{fmtNum(saldoFinal)}</span>
              <span className="kpi-lbl">Saldo ({insumo.unidad})</span>
            </div>
          </div>

          {consolidado && totTransferido > 0 && (
            <p className="nota">
              ⇄ Las transferencias aparecen en dos líneas unidas (sale de una ubicación y entra en otra). Como el insumo
              solo cambia de lugar, el saldo total no varía.
            </p>
          )}

          <div className="tabla-envoltura">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>N.º</th>
                  <th>Tipo</th>
                  <th>Ubicación</th>
                  <th>Lote / vence</th>
                  <th className="num">Entrada</th>
                  <th className="num">Salida</th>
                  <th className="num">Saldo</th>
                  <th>Motivo / usuario</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f, i) => (
                  <tr key={f.movimiento_id + f.lote_id + f.ubicacion_id + i} className={clasePar(f, i)}>
                    <td>{fmtFechaHora(f.fecha)}</td>
                    <td className="mono">{f.numero}</td>
                    <td>
                      <span className={`badge tipo-${f.tipo}`}>{etiquetaTipo(f)}</span>
                    </td>
                    <td>
                      <div className={esTransf(f) ? 'celda-principal' : ''}>{f.ubicacion_nombre}</div>
                      {desdeHacia(f) && (
                        <div className="celda-sec">
                          {envia(f) ? 'hacia ' : 'desde '}
                          {f.contraparte_id ? (
                            <button
                              type="button"
                              className="btn-link enlace-ubic"
                              title="Ver el kardex de esa ubicación"
                              onClick={() => cambiar('ubicacion', f.contraparte_id!)}
                            >
                              {f.contraparte_nombre}
                            </button>
                          ) : (
                            f.contraparte_nombre
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      {f.numero_lote}
                      <div className="celda-sec">{fmtFecha(f.fecha_vencimiento)}</div>
                    </td>
                    <td className="num entrada">{Number(f.entrada) ? fmtNum(f.entrada) : ''}</td>
                    <td className="num salida">{Number(f.salida) ? fmtNum(f.salida) : ''}</td>
                    <td className="num fuerte">
                      {fmtNum(saldoDe(f))}
                      {consolidado && esTransf(f) && <div className="celda-sec">sin cambio</div>}
                    </td>
                    <td>
                      {f.motivo}
                      <div className="celda-sec">
                        {f.usuario_nombre}
                        {f.documento ? ` · Doc: ${f.documento}` : ''}
                      </div>
                    </td>
                  </tr>
                ))}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={9} className="vacio">
                      Sin movimientos
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

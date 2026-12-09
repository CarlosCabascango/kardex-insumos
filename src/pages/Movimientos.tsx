import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { useData } from '../lib/hooks'
import { finDia, fmtFecha, fmtFechaHora, fmtNum, hoyISO, inicioDia, diaLocal, TIPOS_MOV } from '../lib/format'
import type { Movimiento, TipoMovimiento, Ubicacion } from '../lib/types'
import type { ReporteDatos } from '../lib/exportar'
import MenuExportar from '../components/MenuExportar'
import Selector from '../components/Selector'

interface MovDetallado extends Movimiento {
  perfiles: { nombre: string | null } | null
  movimiento_detalle: {
    cantidad: number
    insumos: { codigo: string; nombre: string; unidad: string } | null
    lotes: { numero_lote: string; fecha_vencimiento: string | null } | null
  }[]
}

const hace30 = () => {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return diaLocal(d.toISOString())
}

export default function Movimientos() {
  const { soloLectura } = useAuth()
  const [tipo, setTipo] = useState('')
  const [desde, setDesde] = useState(hace30())
  const [hasta, setHasta] = useState(hoyISO())
  const [abierto, setAbierto] = useState<string | null>(null)

  const { data, loading, error } = useData(async () => {
    let consulta = supabase
      .from('movimientos')
      .select('*, perfiles(nombre), movimiento_detalle(cantidad, insumos(codigo, nombre, unidad), lotes(numero_lote, fecha_vencimiento))')
      .gte('fecha', inicioDia(desde))
      .lte('fecha', finDia(hasta))
      .order('fecha', { ascending: false })
      .limit(500)
    if (tipo) consulta = consulta.eq('tipo', tipo)
    const [movs, ubic] = await Promise.all([
      q<MovDetallado[]>(consulta),
      q<Ubicacion[]>(supabase.from('ubicaciones').select('id, nombre, tipo')),
    ])
    return { movs, ubic: new Map(ubic.map((u) => [u.id, u.nombre])) }
  }, [tipo, desde, hasta])

  const nombreUbic = (id: string | null) => (id ? data?.ubic.get(id) ?? '—' : '')

  function reporte(): ReporteDatos {
    const filas = (data?.movs ?? []).flatMap((m) =>
      m.movimiento_detalle.map((d) => ({
        'N.º': m.numero,
        Fecha: fmtFechaHora(m.fecha),
        Tipo: TIPOS_MOV[m.tipo].label,
        Origen: nombreUbic(m.ubicacion_origen_id),
        Destino: nombreUbic(m.ubicacion_destino_id),
        Código: d.insumos?.codigo,
        Insumo: d.insumos?.nombre,
        Lote: d.lotes?.numero_lote,
        Vence: fmtFecha(d.lotes?.fecha_vencimiento),
        Cantidad: Number(d.cantidad),
        Unidad: d.insumos?.unidad,
        Motivo: m.motivo,
        Documento: m.documento,
        Usuario: m.perfiles?.nombre,
      })),
    )
    return {
      archivo: 'movimientos',
      titulo: 'Movimientos de inventario',
      subtitulo: `Del ${fmtFecha(desde)} al ${fmtFecha(hasta)} · ${tipo ? TIPOS_MOV[tipo as TipoMovimiento].label : 'Todos los tipos'}`,
      filas,
    }
  }
  return (
    <div className="pagina">
      <div className="filtros">
        <Selector
          titulo="Tipo de movimiento"
          value={tipo}
          onChange={setTipo}
          opcionVacia="Todos los tipos"
          opciones={Object.entries(TIPOS_MOV).map(([k, v]) => ({ value: k, label: v.label }))}
        />
        <label className="en-linea">
          Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="en-linea">
          Hasta <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <MenuExportar reporte={reporte} disabled={loading} />
        {!soloLectura && (
          <Link to="/movimientos/nuevo" className="btn btn-pri">
            + Registrar
          </Link>
        )}
      </div>

      {error && <div className="alerta-caja error">{error}</div>}
      {loading && <p className="vacio">Cargando…</p>}

      {!loading && data && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>N.º</th>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Ubicación</th>
                <th className="num">Ítems</th>
                <th>Motivo</th>
                <th>Usuario</th>
              </tr>
            </thead>
            <tbody>
              {data.movs.map((m) => (
                <Fragment key={m.id}>
                  <tr className="clicable" onClick={() => setAbierto(abierto === m.id ? null : m.id)}>
                    <td className="mono">{m.numero}</td>
                    <td>{fmtFechaHora(m.fecha)}</td>
                    <td>
                      <span className={`badge tipo-${m.tipo}`}>{TIPOS_MOV[m.tipo as TipoMovimiento].label}</span>
                    </td>
                    <td>
                      {m.tipo === 'transferencia'
                        ? `${nombreUbic(m.ubicacion_origen_id)} → ${nombreUbic(m.ubicacion_destino_id)}`
                        : nombreUbic(m.ubicacion_origen_id ?? m.ubicacion_destino_id)}
                    </td>
                    <td className="num">{m.movimiento_detalle.length}</td>
                    <td>
                      {m.motivo}
                      {m.documento && <div className="celda-sec">Doc: {m.documento}</div>}
                    </td>
                    <td>{m.perfiles?.nombre}</td>
                  </tr>
                  {abierto === m.id && (
                    <tr className="detalle">
                      <td colSpan={7}>
                        <table className="tabla tabla-mini">
                          <thead>
                            <tr>
                              <th>Insumo</th>
                              <th>Lote</th>
                              <th>Vence</th>
                              <th className="num">Cantidad</th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.movimiento_detalle.map((d, i) => (
                              <tr key={i}>
                                <td>
                                  {d.insumos?.codigo} — {d.insumos?.nombre}
                                </td>
                                <td>{d.lotes?.numero_lote}</td>
                                <td>{fmtFecha(d.lotes?.fecha_vencimiento)}</td>
                                <td className="num">
                                  {TIPOS_MOV[m.tipo].signo === '-' ? '−' : TIPOS_MOV[m.tipo].signo === '+' ? '+' : ''}
                                  {fmtNum(d.cantidad)} {d.insumos?.unidad}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {m.observacion && <p className="celda-sec">Obs.: {m.observacion}</p>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {data.movs.length === 0 && (
                <tr>
                  <td colSpan={7} className="vacio">
                    No hay movimientos en el período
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

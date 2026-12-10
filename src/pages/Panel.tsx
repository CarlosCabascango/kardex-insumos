import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { toast, useData } from '../lib/hooks'
import type { Alerta, Severidad } from '../lib/types'
import { AvisoPush } from '../components/Push'

const GRUPOS: { tipo: Alerta['tipo']; titulo: string; icono: string; clase: string }[] = [
  { tipo: 'sin_stock', titulo: 'Sin stock', icono: '⛔', clase: 'kpi-critica' },
  { tipo: 'stock_bajo', titulo: 'Stock bajo el mínimo', icono: '📉', clase: 'kpi-alta' },
  { tipo: 'vencido', titulo: 'Lotes vencidos', icono: '☠️', clase: 'kpi-critica' },
  { tipo: 'por_vencer', titulo: 'Por vencer', icono: '⏰', clase: 'kpi-media' },
]

const ORDEN_SEV: Record<Severidad, number> = { critica: 0, alta: 1, media: 2, info: 3 }

export default function Panel() {
  const { perfil, soloLectura, puedeEditar, institucion } = useAuth()
  const [filtro, setFiltro] = useState<Alerta['tipo'] | null>(null)

  const { data, loading, error, reload } = useData(async () => {
    const [alertas, ubic, ins] = await Promise.all([
      q<Alerta[]>(supabase.from('v_alertas_actuales').select('*')),
      q<{ id: string }[]>(supabase.from('ubicaciones').select('id').eq('activa', true)),
      q<{ id: string }[]>(supabase.from('insumos').select('id').eq('activo', true)),
    ])
    return { alertas, nUbic: ubic.length, nIns: ins.length }
  })

  const alertas = useMemo(
    () =>
      (data?.alertas ?? [])
        .filter((a) => !filtro || a.tipo === filtro)
        .sort((a, b) => ORDEN_SEV[a.severidad] - ORDEN_SEV[b.severidad] || a.titulo.localeCompare(b.titulo)),
    [data, filtro],
  )

  async function refrescar() {
    try {
      await q(supabase.rpc('refrescar_alertas'))
      await reload()
      toast('Alertas actualizadas')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <div className="pagina">
      <div className="saludo">
        <div>
          <h2>Hola, {perfil?.nombre?.split(' ')[0]} 👋</h2>
          <p className="texto-suave">
            {institucion?.nombre} · {data?.nIns ?? '…'} insumos · {data?.nUbic ?? '…'} ubicaciones
          </p>
        </div>
        <div className="fila-botones">
          {!soloLectura && (
            <Link to="/movimientos/nuevo?tipo=salida" className="btn btn-pri">
              ➖ Registrar consumo
            </Link>
          )}
          <button className="btn btn-sec" onClick={refrescar}>
            ⟳ Recalcular alertas
          </button>
        </div>
      </div>

      {puedeEditar && <AvisoPush />}

      {error && <div className="alerta-caja error">{error}</div>}

      <div className="kpis">
        {GRUPOS.map((g) => {
          const n = data?.alertas.filter((a) => a.tipo === g.tipo).length ?? 0
          return (
            <button
              key={g.tipo}
              className={`kpi ${n ? g.clase : 'kpi-ok'} ${filtro === g.tipo ? 'kpi-sel' : ''}`}
              onClick={() => setFiltro(filtro === g.tipo ? null : g.tipo)}
            >
              <span className="kpi-ico">{g.icono}</span>
              <span className="kpi-num">{loading ? '…' : n}</span>
              <span className="kpi-lbl">{g.titulo}</span>
            </button>
          )
        })}
      </div>

      <div className="tarjeta">
        <div className="tarjeta-cab">
          <h3>
            {filtro ? GRUPOS.find((g) => g.tipo === filtro)?.titulo : 'Todas las alertas'} ({alertas.length})
          </h3>
          {filtro && (
            <button className="btn-link" onClick={() => setFiltro(null)}>
              Ver todas
            </button>
          )}
        </div>
        {loading && <p className="vacio">Cargando…</p>}
        {!loading && alertas.length === 0 && (
          <p className="vacio">
            {data?.nIns ? '✅ Sin alertas. Todo el stock está en orden.' : 'Aún no hay insumos. Comience en la sección Insumos.'}
          </p>
        )}
        <ul className="lista-alertas">
          {alertas.map((a) => (
            <li key={a.clave} className={`sev-${a.severidad}`}>
              <div>
                <div className="notif-titulo">{a.titulo}</div>
                <div className="notif-msg">{a.mensaje}</div>
              </div>
              <div className="lista-acciones">
                <Link className="btn btn-sec btn-sm" to={`/kardex?insumo=${a.insumo_id}&ubicacion=${a.ubicacion_id}`}>
                  Kardex
                </Link>
                {puedeEditar && a.tipo === 'vencido' && (
                  <Link
                    className="btn btn-pel btn-sm"
                    to={`/movimientos/nuevo?tipo=baja&origen=${a.ubicacion_id}&insumo=${a.insumo_id}&lote=${a.lote_id}`}
                  >
                    Dar de baja
                  </Link>
                )}
                {puedeEditar && (a.tipo === 'sin_stock' || a.tipo === 'stock_bajo') && (
                  <Link className="btn btn-pri btn-sm" to={`/movimientos/nuevo?tipo=transferencia&destino=${a.ubicacion_id}&insumo=${a.insumo_id}`}>
                    Reponer
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

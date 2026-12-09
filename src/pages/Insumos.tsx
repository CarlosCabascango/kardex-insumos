import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { toast, useData } from '../lib/hooks'
import { equivalencia, fmtNum, tieneDoble, TIPOS_UBIC } from '../lib/format'
import MenuExportar from '../components/MenuExportar'
import Modal from '../components/Modal'
import CampoCantidad from '../components/CampoCantidad'
import type { Categoria, Insumo, StockParametro, Ubicacion } from '../lib/types'

const UNIDADES = ['unidad', 'caja', 'sobre', 'frasco', 'funda', 'ampolla', 'tableta', 'par', 'set', 'rollo', 'ml', 'litro']

export default function Insumos() {
  const { puedeEditar, esAdmin } = useAuth()
  const [texto, setTexto] = useState('')
  const [cat, setCat] = useState('')
  const [verInactivos, setVerInactivos] = useState(false)
  const [editando, setEditando] = useState<Partial<Insumo> | null>(null)
  const [minimos, setMinimos] = useState<Insumo | null>(null)

  const { data, loading, error, reload } = useData(async () => {
    const [insumos, categorias] = await Promise.all([
      q<Insumo[]>(supabase.from('insumos').select('*').order('codigo')),
      q<Categoria[]>(supabase.from('categorias').select('*').order('nombre')),
    ])
    return { insumos, categorias }
  })

  const nombreCat = (id: string | null) => data?.categorias.find((c) => c.id === id)?.nombre ?? 'Sin categoría'
  const t = texto.trim().toLowerCase()
  const lista = useMemo(
    () =>
      (data?.insumos ?? []).filter(
        (i) =>
          (verInactivos || i.activo) &&
          (!cat || i.categoria_id === cat) &&
          (!t || i.nombre.toLowerCase().includes(t) || i.codigo.toLowerCase().includes(t)),
      ),
    [data, cat, t, verInactivos],
  )

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!editando) return
    const unidadCompra = editando.unidad_compra?.trim() || null
    if (unidadCompra && !(Number(editando.factor_compra) > 0))
      return toast(`Indique cuántas ${editando.unidad || 'unidades'} trae cada ${unidadCompra}`, 'error')
    const fila = {
      unidad_compra: unidadCompra,
      factor_compra: unidadCompra ? Number(editando.factor_compra) : null,
      codigo: editando.codigo?.trim().toUpperCase(),
      nombre: editando.nombre?.trim(),
      categoria_id: editando.categoria_id || null,
      unidad: editando.unidad || 'unidad',
      presentacion: editando.presentacion?.trim() || null,
      controla_lote: editando.controla_lote ?? true,
      controla_vencimiento: editando.controla_vencimiento ?? true,
      activo: editando.activo ?? true,
    }
    try {
      if (editando.id) await q(supabase.from('insumos').update(fila).eq('id', editando.id))
      else await q(supabase.from('insumos').insert(fila))
      toast('Insumo guardado')
      setEditando(null)
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  async function cargarCatalogo() {
    if (!confirm('¿Cargar el catálogo base de insumos prehospitalarios (~48 ítems)? No duplica códigos existentes.')) return
    try {
      const n = await q<number>(supabase.rpc('cargar_catalogo_base'))
      toast(`Se agregaron ${n} insumos`)
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="pagina">
      <div className="filtros">
        <input placeholder="🔎 Buscar por nombre o código" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Todas las categorías</option>
          {data?.categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} /> Ver inactivos
        </label>
        <MenuExportar
          disabled={loading}
          reporte={() => ({
            archivo: 'insumos',
            titulo: 'Catálogo de insumos',
            subtitulo: [cat ? nombreCat(cat) : 'Todas las categorías', verInactivos ? 'Incluye inactivos' : 'Solo activos', texto && `Búsqueda: "${texto}"`]
              .filter(Boolean)
              .join(' · '),
            filas: lista.map((i) => ({
              Código: i.codigo,
              Nombre: i.nombre,
              Categoría: nombreCat(i.categoria_id),
              Unidad: i.unidad,
              'Unidad de compra': tieneDoble(i) ? `1 ${i.unidad_compra} = ${i.factor_compra} ${i.unidad}` : '',
              Presentación: i.presentacion,
              Lote: i.controla_lote ? 'Sí' : 'No',
              Vencimiento: i.controla_vencimiento ? 'Sí' : 'No',
              Activo: i.activo ? 'Sí' : 'No',
            })),
          })}
        />
        {esAdmin && (
          <button className="btn btn-sec" onClick={cargarCatalogo}>
            📋 Catálogo base
          </button>
        )}
        {puedeEditar && (
          <button
            className="btn btn-pri"
            onClick={() => setEditando({ unidad: 'unidad', controla_lote: true, controla_vencimiento: true, activo: true })}
          >
            + Nuevo insumo
          </button>
        )}
      </div>

      {error && <div className="alerta-caja error">{error}</div>}
      {loading && <p className="vacio">Cargando…</p>}

      {!loading && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Código</th>
                <th>Insumo</th>
                <th>Categoría</th>
                <th>Unidad</th>
                <th>Control</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id} className={i.activo ? '' : 'inactiva'}>
                  <td className="mono">{i.codigo}</td>
                  <td>
                    <div className="celda-principal">{i.nombre}</div>
                    {i.presentacion && <div className="celda-sec">{i.presentacion}</div>}
                  </td>
                  <td>{nombreCat(i.categoria_id)}</td>
                  <td>
                    {i.unidad}
                    {tieneDoble(i) && (
                      <div className="celda-sec">
                        1 {i.unidad_compra} = {fmtNum(i.factor_compra)} {i.unidad}
                      </div>
                    )}
                  </td>
                  <td className="celda-sec">
                    {i.controla_lote ? 'Lote' : ''}
                    {i.controla_lote && i.controla_vencimiento ? ' · ' : ''}
                    {i.controla_vencimiento ? 'Vencimiento' : ''}
                    {!i.activo && ' · Inactivo'}
                  </td>
                  <td className="acciones">
                    <Link className="btn-link" to={`/kardex?insumo=${i.id}`}>
                      Kardex
                    </Link>
                    {puedeEditar && (
                      <>
                        <button className="btn-link" onClick={() => setMinimos(i)}>
                          Mín/Máx
                        </button>
                        <button className="btn-link" onClick={() => setEditando(i)}>
                          Editar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr>
                  <td colSpan={6} className="vacio">
                    {data?.insumos.length ? 'Sin resultados' : 'No hay insumos. Cree uno o cargue el catálogo base.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editando && (
        <Modal titulo={editando.id ? 'Editar insumo' : 'Nuevo insumo'} onClose={() => setEditando(null)}>
          <form onSubmit={guardar} className="formulario">
            <div className="fila">
              <label style={{ flex: 1 }}>
                Código
                <input required value={editando.codigo ?? ''} onChange={(e) => setEditando({ ...editando, codigo: e.target.value })} />
              </label>
              <label style={{ flex: 3 }}>
                Nombre
                <input required value={editando.nombre ?? ''} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} />
              </label>
            </div>
            <div className="fila">
              <label style={{ flex: 1 }}>
                Categoría
                <select value={editando.categoria_id ?? ''} onChange={(e) => setEditando({ ...editando, categoria_id: e.target.value })}>
                  <option value="">Sin categoría</option>
                  {data?.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ flex: 1 }}>
                Unidad de consumo
                <input
                  list="unidades"
                  required
                  placeholder="Ej. unidad"
                  value={editando.unidad ?? ''}
                  onChange={(e) => setEditando({ ...editando, unidad: e.target.value })}
                />
                <datalist id="unidades">
                  {UNIDADES.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </label>
            </div>
            <fieldset className="doble-unidad">
              <legend>Doble unidad (opcional): cómo se compra o recibe</legend>
              <div className="fila">
                <label style={{ flex: 1 }}>
                  Se compra en
                  <input
                    list="unidades"
                    placeholder="Ej. caja"
                    value={editando.unidad_compra ?? ''}
                    onChange={(e) => setEditando({ ...editando, unidad_compra: e.target.value })}
                  />
                </label>
                <label style={{ flex: 1 }}>
                  Cada {editando.unidad_compra?.trim() || 'una'} contiene
                  <div className="input-sufijo">
                    <input
                      type="number"
                      min={0.0001}
                      step="any"
                      inputMode="decimal"
                      placeholder="Ej. 100"
                      disabled={!editando.unidad_compra?.trim()}
                      value={editando.factor_compra ?? ''}
                      onChange={(e) => setEditando({ ...editando, factor_compra: e.target.value === '' ? null : Number(e.target.value) })}
                    />
                    <span>{editando.unidad || 'unidad'}</span>
                  </div>
                </label>
              </div>
              <p className="celda-sec">
                {editando.unidad_compra?.trim() && Number(editando.factor_compra) > 0
                  ? `Ej.: al recibir 3 ${editando.unidad_compra.trim()} se registran ${fmtNum(3 * Number(editando.factor_compra))} ${editando.unidad || 'unidad'}. El stock siempre se guarda en ${editando.unidad || 'unidad'}.`
                  : 'Úselo cuando se compra en cajas o paquetes pero se consume por unidad. Déjelo vacío si se compra y usa igual.'}
              </p>
            </fieldset>
            <label>
              Presentación
              <input
                placeholder="Ej. Caja x 100"
                value={editando.presentacion ?? ''}
                onChange={(e) => setEditando({ ...editando, presentacion: e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={editando.controla_lote ?? true}
                onChange={(e) => setEditando({ ...editando, controla_lote: e.target.checked })}
              />
              Controla número de lote
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={editando.controla_vencimiento ?? true}
                onChange={(e) => setEditando({ ...editando, controla_vencimiento: e.target.checked })}
              />
              Controla fecha de vencimiento
            </label>
            <label className="check">
              <input type="checkbox" checked={editando.activo ?? true} onChange={(e) => setEditando({ ...editando, activo: e.target.checked })} />
              Activo
            </label>
            <div className="fila-botones fin">
              <button type="button" className="btn btn-sec" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button className="btn btn-pri">Guardar</button>
            </div>
          </form>
        </Modal>
      )}

      {minimos && <MinimosModal insumo={minimos} onClose={() => setMinimos(null)} />}
    </div>
  )
}

/** Edita stock mínimo y máximo del insumo en cada ubicación. */
function MinimosModal({ insumo, onClose }: { insumo: Insumo; onClose: () => void }) {
  const [valores, setValores] = useState<Record<string, { minimo: string; maximo: string }>>({})
  const [guardando, setGuardando] = useState(false)
  const { data } = useData(async () => {
    const [ubic, params] = await Promise.all([
      q<Ubicacion[]>(supabase.from('ubicaciones').select('*').eq('activa', true).order('tipo').order('nombre')),
      q<StockParametro[]>(supabase.from('stock_parametros').select('*').eq('insumo_id', insumo.id)),
    ])
    const v: Record<string, { minimo: string; maximo: string }> = {}
    for (const u of ubic) {
      const p = params.find((x) => x.ubicacion_id === u.id)
      v[u.id] = { minimo: p ? String(p.minimo) : '', maximo: p?.maximo != null ? String(p.maximo) : '' }
    }
    setValores(v)
    return ubic
  }, [insumo.id])

  async function guardar() {
    setGuardando(true)
    try {
      const conValor = Object.entries(valores).filter(([, v]) => v.minimo !== '' || v.maximo !== '')
      const sinValor = Object.entries(valores).filter(([, v]) => v.minimo === '' && v.maximo === '').map(([id]) => id)
      if (conValor.length)
        await q(
          supabase.from('stock_parametros').upsert(
            conValor.map(([ubicacion_id, v]) => ({
              insumo_id: insumo.id,
              ubicacion_id,
              minimo: Number(v.minimo || 0),
              maximo: v.maximo === '' ? null : Number(v.maximo),
            })),
          ),
        )
      if (sinValor.length)
        await q(supabase.from('stock_parametros').delete().eq('insumo_id', insumo.id).in('ubicacion_id', sinValor))
      await q(supabase.rpc('refrescar_alertas'))
      toast('Mínimos y máximos guardados')
      onClose()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={`Stock mínimo / máximo — ${insumo.nombre}`} onClose={onClose} ancho={620}>
      <p className="texto-suave">
        Defina cuánto debe haber en cada ubicación. Si el stock baja del mínimo se genera una alerta. Deje vacío donde no aplique.
      </p>
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th>Ubicación</th>
              <th className="num">Mínimo ({insumo.unidad})</th>
              <th className="num">Máximo</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((u) => (
              <tr key={u.id}>
                <td>
                  {u.nombre} <span className="celda-sec">{TIPOS_UBIC[u.tipo]}</span>
                </td>
                <td className="num">
                  <CampoCantidad
                    className="input-num"
                    permitirCero
                    placeholder="—"
                    titulo={`Mínimo en ${u.nombre}`}
                    unidad={insumo.unidad}
                    value={valores[u.id]?.minimo ?? ''}
                    onChange={(v) => setValores({ ...valores, [u.id]: { ...valores[u.id], minimo: v } })}
                  />
                  {equivalencia(Number(valores[u.id]?.minimo || 0), insumo) && (
                    <div className="celda-sec">= {equivalencia(Number(valores[u.id]?.minimo), insumo)}</div>
                  )}
                </td>
                <td className="num">
                  <CampoCantidad
                    className="input-num"
                    permitirCero
                    placeholder="—"
                    titulo={`Máximo en ${u.nombre}`}
                    unidad={insumo.unidad}
                    value={valores[u.id]?.maximo ?? ''}
                    onChange={(v) => setValores({ ...valores, [u.id]: { ...valores[u.id], maximo: v } })}
                  />
                  {equivalencia(Number(valores[u.id]?.maximo || 0), insumo) && (
                    <div className="celda-sec">= {equivalencia(Number(valores[u.id]?.maximo), insumo)}</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="fila-botones fin">
        <button className="btn btn-sec" onClick={onClose}>
          Cancelar
        </button>
        <button className="btn btn-pri" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </Modal>
  )
}

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { toast, useData } from '../lib/hooks'
import { equivalencia, fmtFecha, fmtNum, tieneDoble, TIPOS_MOV, TIPOS_UBIC } from '../lib/format'
import CampoCantidad from '../components/CampoCantidad'
import type { Categoria, Existencia, Insumo, TipoMovimiento, Ubicacion } from '../lib/types'

interface Linea {
  key: number
  insumo_id: string
  cantidad: string
  lote_id: string // '' = automático FEFO
  numero_lote: string
  fecha_vencimiento: string
  /** Doble unidad: true = cantidad en unidad de compra (caja…); null = según el tipo de movimiento */
  en_compra: boolean | null
}

const MOTIVOS: Record<TipoMovimiento, string[]> = {
  entrada: ['Compra', 'Donación', 'Inventario inicial', 'Devolución'],
  salida: ['Atención prehospitalaria', 'Emergencia', 'Traslado de paciente', 'Capacitación / simulacro'],
  transferencia: ['Reposición de ambulancia', 'Redistribución entre bodegas', 'Devolución a bodega'],
  ajuste_positivo: ['Conteo físico (sobrante)', 'Corrección de registro'],
  ajuste_negativo: ['Conteo físico (faltante)', 'Corrección de registro', 'Pérdida'],
  baja: ['Vencido', 'Dañado', 'Contaminado'],
}

let contador = 1
const nuevaLinea = (insumo_id = '', lote_id = ''): Linea => ({
  key: contador++,
  insumo_id,
  cantidad: '',
  lote_id,
  numero_lote: '',
  fecha_vencimiento: '',
  en_compra: null,
})

export default function NuevoMovimiento() {
  const { perfil, soloLectura } = useAuth()
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const esParamedico = perfil?.rol === 'paramedico'

  const tipoInicial = (params.get('tipo') as TipoMovimiento) || 'salida'
  const [tipo, setTipo] = useState<TipoMovimiento>(esParamedico ? 'salida' : tipoInicial)
  const [origen, setOrigen] = useState(params.get('origen') ?? '')
  const [destino, setDestino] = useState(params.get('destino') ?? '')
  const [motivo, setMotivo] = useState('')
  const [documento, setDocumento] = useState('')
  const [observacion, setObservacion] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([nuevaLinea(params.get('insumo') ?? '', params.get('lote') ?? '')])
  const [enviando, setEnviando] = useState(false)

  const sale = ['salida', 'transferencia', 'ajuste_negativo', 'baja'].includes(tipo)
  const entra = ['entrada', 'transferencia', 'ajuste_positivo'].includes(tipo)
  const creaLote = tipo === 'entrada' || tipo === 'ajuste_positivo'

  const { data: cat } = useData(async () => {
    const [insumos, ubicaciones, categorias] = await Promise.all([
      q<Insumo[]>(supabase.from('insumos').select('*').eq('activo', true).order('nombre')),
      q<Ubicacion[]>(supabase.from('ubicaciones').select('*').eq('activa', true).order('tipo').order('nombre')),
      q<Categoria[]>(supabase.from('categorias').select('*').order('nombre')),
    ])
    return { insumos, ubicaciones, categorias }
  })

  // Existencias del origen (para salidas)
  const { data: stockOrigen } = useData(
    async () =>
      origen && sale
        ? q<Existencia[]>(
            supabase.from('v_existencias').select('*').eq('ubicacion_id', origen).gt('cantidad', 0).order('fecha_vencimiento', { nullsFirst: false }),
          )
        : [],
    [origen, sale],
  )

  // Una sola ubicación: seleccionarla automáticamente
  useEffect(() => {
    if (cat?.ubicaciones.length === 1) {
      if (sale && !origen) setOrigen(cat.ubicaciones[0].id)
      if (entra && !destino) setDestino(cat.ubicaciones[0].id)
    }
  }, [cat, sale, entra])

  const insumoPorId = useMemo(() => new Map((cat?.insumos ?? []).map((i) => [i.id, i])), [cat])

  const lotesDe = (insumoId: string) => (stockOrigen ?? []).filter((e) => e.insumo_id === insumoId)
  const disponible = (insumoId: string) =>
    lotesDe(insumoId)
      .filter((e) => tipo === 'baja' || e.estado_vencimiento !== 'vencido')
      .reduce((s, e) => s + Number(e.cantidad), 0)

  // Insumos elegibles: en salidas, solo los que tienen stock en el origen
  const insumosElegibles = useMemo(() => {
    const todos = cat?.insumos ?? []
    if (!sale) return todos
    const conStock = new Set((stockOrigen ?? []).map((e) => e.insumo_id))
    return todos.filter((i) => conStock.has(i.id))
  }, [cat, stockOrigen, sale])

  /** ¿La línea está expresada en unidad de compra? Por defecto: sí en entradas, no en salidas. */
  const enCompra = (l: Linea) => {
    const i = insumoPorId.get(l.insumo_id)
    return tieneDoble(i) ? (l.en_compra ?? creaLote) : false
  }
  /** Cantidad convertida a la unidad de consumo (la que guarda el inventario) */
  const cantBase = (l: Linea) => {
    const i = insumoPorId.get(l.insumo_id)
    const n = Number(l.cantidad)
    return enCompra(l) && tieneDoble(i) ? Math.round(n * Number(i.factor_compra) * 100) / 100 : n
  }

  function actualizar(key: number, cambios: Partial<Linea>) {
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, ...cambios } : l)))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const sinCantidad = lineas.find((l) => l.insumo_id && !(Number(l.cantidad) > 0))
    if (sinCantidad) return toast(`Ingrese la cantidad de ${insumoPorId.get(sinCantidad.insumo_id)?.nombre ?? 'cada insumo'}`, 'error')
    const validas = lineas.filter((l) => l.insumo_id && Number(l.cantidad) > 0)
    if (!validas.length) return toast('Agregue al menos un insumo con cantidad', 'error')
    for (const l of validas) {
      if (sale && !l.lote_id && cantBase(l) > disponible(l.insumo_id)) {
        const i = insumoPorId.get(l.insumo_id)
        return toast(`Stock insuficiente de ${i?.nombre}: disponible ${fmtNum(disponible(l.insumo_id))} ${i?.unidad}`, 'error')
      }
    }
    setEnviando(true)
    try {
      await q(
        supabase.rpc('registrar_movimiento', {
          p_tipo: tipo,
          p_origen: sale ? origen || null : null,
          p_destino: entra ? destino || null : null,
          p_motivo: motivo,
          p_documento: documento,
          p_observacion: observacion,
          p_items: validas.map((l) => ({
            insumo_id: l.insumo_id,
            cantidad: cantBase(l),
            lote_id: l.lote_id || null,
            numero_lote: l.numero_lote || null,
            fecha_vencimiento: l.fecha_vencimiento || null,
          })),
        }),
      )
      toast(`${TIPOS_MOV[tipo].label} registrada correctamente`)
      navegar('/movimientos')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setEnviando(false)
    }
  }

  if (soloLectura) return <div className="alerta-caja error">Su rol es de solo consulta.</div>

  const tiposPermitidos = (Object.keys(TIPOS_MOV) as TipoMovimiento[]).filter((t) => !esParamedico || t === 'salida')
  const opcionesUbic = (excluir?: string) =>
    (cat?.ubicaciones ?? [])
      .filter((u) => u.id !== excluir)
      .map((u) => (
        <option key={u.id} value={u.id}>
          {TIPOS_UBIC[u.tipo]}: {u.nombre}
        </option>
      ))

  return (
    <form className="pagina" onSubmit={enviar}>
      <div className="tarjeta">
        <h3>Tipo de movimiento</h3>
        <div className="tipos-mov">
          {tiposPermitidos.map((t) => (
            <button
              type="button"
              key={t}
              className={`tipo-mov ${tipo === t ? 'activo' : ''} signo-${TIPOS_MOV[t].signo === '+' ? 'mas' : TIPOS_MOV[t].signo === '-' ? 'menos' : 'trans'}`}
              onClick={() => {
                setTipo(t)
                setMotivo('')
              }}
            >
              <strong>{TIPOS_MOV[t].label}</strong>
              <span>{TIPOS_MOV[t].ayuda}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="tarjeta formulario">
        <div className="fila">
          {sale && (
            <label style={{ flex: 1 }}>
              {tipo === 'transferencia' ? 'Desde (origen)' : 'Ubicación'}
              <select required value={origen} onChange={(e) => setOrigen(e.target.value)}>
                <option value="">Seleccione…</option>
                {opcionesUbic()}
              </select>
            </label>
          )}
          {entra && (
            <label style={{ flex: 1 }}>
              {tipo === 'transferencia' ? 'Hacia (destino)' : 'Ubicación que recibe'}
              <select required value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Seleccione…</option>
                {opcionesUbic(tipo === 'transferencia' ? origen : undefined)}
              </select>
            </label>
          )}
        </div>
        <div className="fila">
          <label style={{ flex: 2 }}>
            Motivo
            <input list="motivos" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Seleccione o escriba" />
            <datalist id="motivos">
              {MOTIVOS[tipo].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
          <label style={{ flex: 1 }}>
            {tipo === 'salida' ? 'N.º de parte / atención' : 'Documento (factura, acta…)'}
            <input value={documento} onChange={(e) => setDocumento(e.target.value)} />
          </label>
        </div>
      </div>

      <div className="tarjeta">
        <div className="tarjeta-cab">
          <h3>Insumos</h3>
          {sale && origen && stockOrigen && <span className="celda-sec">{insumosElegibles.length} insumos con stock en el origen</span>}
        </div>
        {sale && !origen && <p className="vacio">Seleccione primero la ubicación de origen.</p>}

        {(!sale || origen) &&
          lineas.map((l, idx) => {
            const ins = insumoPorId.get(l.insumo_id)
            const lotes = lotesDe(l.insumo_id)
            return (
              <div key={l.key} className="linea-mov">
                <span className="linea-num">{idx + 1}</span>
                <label className="linea-insumo">
                  Insumo
                  <select
                    required={idx === 0}
                    value={l.insumo_id}
                    onChange={(e) => actualizar(l.key, { insumo_id: e.target.value, lote_id: '', numero_lote: '', fecha_vencimiento: '', en_compra: null })}
                  >
                    <option value="">Seleccione…</option>
                    {(cat?.categorias ?? []).map((c) => {
                      const items = insumosElegibles.filter((i) => i.categoria_id === c.id)
                      return items.length ? (
                        <optgroup key={c.id} label={c.nombre}>
                          {items.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.codigo} — {i.nombre}
                            </option>
                          ))}
                        </optgroup>
                      ) : null
                    })}
                    {insumosElegibles.some((i) => !i.categoria_id) && (
                      <optgroup label="Sin categoría">
                        {insumosElegibles
                          .filter((i) => !i.categoria_id)
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.codigo} — {i.nombre}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                  {sale && ins && (
                    <span className="celda-sec">
                      Disponible: {fmtNum(disponible(ins.id))} {ins.unidad}
                      {equivalencia(disponible(ins.id), ins) && ` (${equivalencia(disponible(ins.id), ins)})`}
                    </span>
                  )}
                </label>

                {sale && ins && (
                  <label className="linea-lote">
                    Lote
                    <select value={l.lote_id} onChange={(e) => actualizar(l.key, { lote_id: e.target.value })}>
                      <option value="">Automático (vence primero)</option>
                      {lotes.map((e) => (
                        <option key={e.lote_id} value={e.lote_id} disabled={tipo !== 'baja' && e.estado_vencimiento === 'vencido'}>
                          {e.numero_lote} · vence {fmtFecha(e.fecha_vencimiento)} · {fmtNum(e.cantidad)}
                          {e.estado_vencimiento === 'vencido' ? ' (VENCIDO)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {creaLote && ins?.controla_lote && (
                  <label className="linea-lote">
                    N.º de lote
                    <input required value={l.numero_lote} onChange={(e) => actualizar(l.key, { numero_lote: e.target.value })} />
                  </label>
                )}
                {creaLote && ins?.controla_vencimiento && (
                  <label className="linea-lote">
                    Vencimiento
                    <input type="date" required value={l.fecha_vencimiento} onChange={(e) => actualizar(l.key, { fecha_vencimiento: e.target.value })} />
                  </label>
                )}

                {(() => {
                  const doble = tieneDoble(ins)
                  const compra = enCompra(l)
                  const factor = doble ? Number(ins.factor_compra) : 1
                  const unidadActual = compra && doble ? ins.unidad_compra : ins?.unidad
                  const maxBase =
                    sale && ins
                      ? l.lote_id
                        ? Number(lotes.find((e) => e.lote_id === l.lote_id)?.cantidad ?? 0)
                        : disponible(ins.id)
                      : undefined
                  const maxActual = maxBase == null ? undefined : compra ? Math.floor((maxBase / factor) * 100) / 100 : maxBase
                  const n = Number(l.cantidad)
                  return (
                    <label className="linea-cant">
                      Cantidad {ins && !doble ? `(${ins.unidad})` : ''}
                      <div className="cant-unidad">
                        <CampoCantidad
                          value={l.cantidad}
                          onChange={(v) => actualizar(l.key, { cantidad: v })}
                          titulo={ins ? ins.nombre : 'Cantidad'}
                          unidad={unidadActual ?? undefined}
                          maximo={maxActual}
                        />
                        {doble && (
                          <select
                            aria-label="Unidad"
                            value={compra ? 'compra' : 'consumo'}
                            onChange={(e) => actualizar(l.key, { en_compra: e.target.value === 'compra' })}
                          >
                            <option value="consumo">{ins.unidad}</option>
                            <option value="compra">
                              {ins.unidad_compra} ×{fmtNum(factor)}
                            </option>
                          </select>
                        )}
                      </div>
                      {doble && n > 0 && (
                        <span className="celda-sec conversion">
                          {compra
                            ? `= ${fmtNum(cantBase(l))} ${ins.unidad}`
                            : equivalencia(n, ins) && `= ${equivalencia(n, ins)}`}
                        </span>
                      )}
                    </label>
                  )
                })()}
                <button
                  type="button"
                  className="btn-icono"
                  title="Quitar"
                  onClick={() => setLineas((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [nuevaLinea()]))}
                >
                  🗑
                </button>
              </div>
            )
          })}

        {(!sale || origen) && (
          <button type="button" className="btn btn-sec" onClick={() => setLineas([...lineas, nuevaLinea()])}>
            + Agregar otro insumo
          </button>
        )}
      </div>

      <div className="tarjeta formulario">
        <label>
          Observación
          <textarea rows={2} value={observacion} onChange={(e) => setObservacion(e.target.value)} />
        </label>
        <div className="fila-botones fin">
          <button type="button" className="btn btn-sec" onClick={() => navegar(-1)}>
            Cancelar
          </button>
          <button className="btn btn-pri" disabled={enviando}>
            {enviando ? 'Registrando…' : `Registrar ${TIPOS_MOV[tipo].label.toLowerCase()}`}
          </button>
        </div>
      </div>
    </form>
  )
}

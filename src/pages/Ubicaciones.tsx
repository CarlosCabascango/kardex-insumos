import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { toast, useData } from '../lib/hooks'
import { TIPOS_UBIC } from '../lib/format'
import Modal from '../components/Modal'
import type { TipoUbicacion, Ubicacion } from '../lib/types'
import { Segmentado } from '../components/Selector'

const ICONO: Record<TipoUbicacion, string> = { bodega: '🏬', ambulancia: '🚑', botiquin: '🧰' }

export default function Ubicaciones() {
  const { esAdmin } = useAuth()
  const [editando, setEditando] = useState<Partial<Ubicacion> | null>(null)
  const { data, loading, error, reload } = useData(() =>
    q<Ubicacion[]>(supabase.from('ubicaciones').select('*').order('tipo').order('nombre')),
  )

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!editando) return
    const fila = {
      nombre: editando.nombre?.trim(),
      tipo: editando.tipo ?? 'ambulancia',
      descripcion: editando.descripcion?.trim() || null,
      activa: editando.activa ?? true,
    }
    try {
      if (editando.id) await q(supabase.from('ubicaciones').update(fila).eq('id', editando.id))
      else await q(supabase.from('ubicaciones').insert(fila))
      toast('Ubicación guardada')
      setEditando(null)
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="pagina">
      <div className="saludo">
        <p className="texto-suave">Bodegas, ambulancias y botiquines donde se guarda stock.</p>
        {esAdmin && (
          <button className="btn btn-pri" onClick={() => setEditando({ tipo: 'ambulancia', activa: true })}>
            + Nueva ubicación
          </button>
        )}
      </div>
      {error && <div className="alerta-caja error">{error}</div>}
      {loading && <p className="vacio">Cargando…</p>}
      <div className="rejilla">
        {data?.map((u) => (
          <div key={u.id} className={`tarjeta ubic ${u.activa ? '' : 'inactiva'}`}>
            <div className="ubic-ico">{ICONO[u.tipo]}</div>
            <div className="ubic-info">
              <div className="celda-principal">{u.nombre}</div>
              <div className="celda-sec">
                {TIPOS_UBIC[u.tipo]}
                {!u.activa && ' · Inactiva'}
              </div>
              {u.descripcion && <div className="celda-sec">{u.descripcion}</div>}
            </div>
            {esAdmin && (
              <button className="btn btn-sec btn-sm" onClick={() => setEditando(u)}>
                Editar
              </button>
            )}
          </div>
        ))}
      </div>

      {editando && (
        <Modal titulo={editando.id ? 'Editar ubicación' : 'Nueva ubicación'} onClose={() => setEditando(null)}>
          <form onSubmit={guardar} className="formulario">
            <label>
              Nombre
              <input
                required
                autoFocus
                placeholder="Ej. Ambulancia A-01"
                value={editando.nombre ?? ''}
                onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
              />
            </label>
            <label>
              Tipo
              <Segmentado<TipoUbicacion>
                value={editando.tipo ?? 'bodega'}
                onChange={(v) => setEditando({ ...editando, tipo: v })}
                opciones={Object.entries(TIPOS_UBIC).map(([k, v]) => ({ value: k as TipoUbicacion, label: v }))}
              />
            </label>
            <label>
              Descripción (placa, estación, responsable…)
              <input value={editando.descripcion ?? ''} onChange={(e) => setEditando({ ...editando, descripcion: e.target.value })} />
            </label>
            <label className="check">
              <input type="checkbox" checked={editando.activa ?? true} onChange={(e) => setEditando({ ...editando, activa: e.target.checked })} />
              Activa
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
    </div>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'
import { toast, useData } from '../lib/hooks'
import { fmtFechaHora, ROLES } from '../lib/format'
import type { Categoria, Perfil, Rol } from '../lib/types'
import Selector from '../components/Selector'

export default function Admin() {
  return (
    <div className="pagina">
      <ParametrosInstitucion />
      <Usuarios />
      <Categorias />
    </div>
  )
}

function ParametrosInstitucion() {
  const { institucion, recargar } = useAuth()
  const [f, setF] = useState({ nombre: '', dias_aviso: 90, dias_critico: 30, correos: '' })

  useEffect(() => {
    if (institucion)
      setF({
        nombre: institucion.nombre,
        dias_aviso: institucion.dias_aviso,
        dias_critico: institucion.dias_critico,
        correos: institucion.correos_alerta.join(', '),
      })
  }, [institucion])

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!institucion) return
    if (f.dias_critico > f.dias_aviso) return toast('Los días críticos deben ser menores que los días de aviso', 'error')
    try {
      await q(
        supabase
          .from('instituciones')
          .update({
            nombre: f.nombre.trim(),
            dias_aviso: f.dias_aviso,
            dias_critico: f.dias_critico,
            correos_alerta: f.correos
              .split(/[,;\s]+/)
              .map((c) => c.trim())
              .filter(Boolean),
          })
          .eq('id', institucion.id),
      )
      await q(supabase.rpc('refrescar_alertas'))
      await recargar()
      toast('Parámetros guardados')
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="tarjeta">
      <h3>Institución y alertas</h3>
      <form onSubmit={guardar} className="formulario">
        <label>
          Nombre de la institución
          <input required value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        </label>
        <div className="fila">
          <label style={{ flex: 1 }}>
            Avisar “por vencer” con (días)
            <input type="number" min={1} required value={f.dias_aviso} onChange={(e) => setF({ ...f, dias_aviso: Number(e.target.value) })} />
          </label>
          <label style={{ flex: 1 }}>
            Marcar “vence pronto” con (días)
            <input
              type="number"
              min={1}
              required
              value={f.dias_critico}
              onChange={(e) => setF({ ...f, dias_critico: Number(e.target.value) })}
            />
          </label>
        </div>
        <label>
          Correos que recibirán el resumen diario de alertas (separados por coma)
          <input value={f.correos} onChange={(e) => setF({ ...f, correos: e.target.value })} placeholder="jefe@ejemplo.com, bodega@ejemplo.com" />
        </label>
        <div className="codigo-inv">
          <div>
            <div className="celda-sec">Código de invitación para nuevos usuarios</div>
            <div className="codigo">{institucion?.codigo_invitacion}</div>
          </div>
          <button
            type="button"
            className="btn btn-sec btn-sm"
            onClick={() => {
              navigator.clipboard?.writeText(institucion?.codigo_invitacion ?? '')
              toast('Código copiado')
            }}
          >
            Copiar
          </button>
        </div>
        <p className="celda-sec">
          Los nuevos usuarios crean su cuenta, ingresan este código y aparecen abajo como pendientes para que usted los active.
        </p>
        <div className="fila-botones fin">
          <button className="btn btn-pri">Guardar parámetros</button>
        </div>
      </form>
    </div>
  )
}

function Usuarios() {
  const { perfil } = useAuth()
  const { data, reload } = useData(() => q<Perfil[]>(supabase.from('perfiles').select('*').order('activo').order('nombre')))

  async function actualizar(u: Perfil, rol: Rol, activo: boolean) {
    try {
      await q(supabase.rpc('actualizar_usuario', { p_usuario: u.id, p_rol: rol, p_activo: activo }))
      toast('Usuario actualizado')
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="tarjeta">
      <h3>Usuarios</h3>
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data?.map((u) => {
              const yo = u.id === perfil?.id
              return (
                <tr key={u.id} className={u.activo ? '' : 'pendiente'}>
                  <td>
                    <div className="celda-principal">
                      {u.nombre} {yo && <span className="celda-sec">(usted)</span>}
                    </div>
                    <div className="celda-sec">
                      {u.email} · desde {fmtFechaHora(u.creado_en)}
                    </div>
                  </td>
                  <td>
                    <Selector
                      titulo="Rol"
                      disabled={yo}
                      value={u.rol ?? 'paramedico'}
                      onChange={(v) => actualizar(u, v as Rol, u.activo)}
                      opciones={Object.entries(ROLES).map(([k, v]) => ({ value: k, label: v.label, sub: v.ayuda }))}
                    />
                  </td>
                  <td>
                    <span className={`badge ${u.activo ? 'b-ok' : 'b-alta'}`}>{u.activo ? 'Activo' : 'Pendiente / inactivo'}</span>
                  </td>
                  <td>
                    {!yo && (
                      <button
                        className={`btn btn-sm ${u.activo ? 'btn-sec' : 'btn-pri'}`}
                        onClick={() => actualizar(u, u.rol ?? 'paramedico', !u.activo)}
                      >
                        {u.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ul className="leyenda-roles">
        {Object.values(ROLES).map((r) => (
          <li key={r.label}>
            <strong>{r.label}:</strong> {r.ayuda}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Categorias() {
  const [nueva, setNueva] = useState('')
  const { data, reload } = useData(() => q<Categoria[]>(supabase.from('categorias').select('*').order('nombre')))

  async function agregar(e: FormEvent) {
    e.preventDefault()
    try {
      await q(supabase.from('categorias').insert({ nombre: nueva.trim() }))
      setNueva('')
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
  async function renombrar(c: Categoria) {
    const nombre = prompt('Nuevo nombre de la categoría', c.nombre)?.trim()
    if (!nombre || nombre === c.nombre) return
    try {
      await q(supabase.from('categorias').update({ nombre }).eq('id', c.id))
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
  async function eliminar(c: Categoria) {
    if (!confirm(`¿Eliminar la categoría "${c.nombre}"?`)) return
    try {
      await q(supabase.from('categorias').delete().eq('id', c.id))
      reload()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="tarjeta">
      <h3>Categorías de insumos</h3>
      <form onSubmit={agregar} className="fila">
        <input required placeholder="Nueva categoría" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        <button className="btn btn-pri">Agregar</button>
      </form>
      <ul className="chips">
        {data?.map((c) => (
          <li key={c.id} className="chip">
            <span onClick={() => renombrar(c)} title="Renombrar">
              {c.nombre}
            </span>
            <button className="btn-icono" onClick={() => eliminar(c)} aria-label="Eliminar">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

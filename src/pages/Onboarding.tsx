import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { q, supabase } from '../lib/supabase'

/** Usuario sin institución: crear una nueva o unirse con código. Usuario pendiente: esperar aprobación. */
export default function Onboarding() {
  const { perfil, recargar, salir } = useAuth()
  const [nombreInst, setNombreInst] = useState('')
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function ejecutar(fn: () => Promise<unknown>) {
    setError(null)
    setEnviando(true)
    try {
      await fn()
      await recargar()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setEnviando(false)
    }
  }

  const crear = (e: FormEvent) => {
    e.preventDefault()
    ejecutar(() => q(supabase.rpc('crear_institucion', { p_nombre: nombreInst })))
  }
  const unirse = (e: FormEvent) => {
    e.preventDefault()
    ejecutar(() => q(supabase.rpc('unirse_institucion', { p_codigo: codigo })))
  }

  if (perfil?.institucion_id && !perfil.activo) {
    return (
      <div className="centro fondo-login">
        <div className="tarjeta login">
          <h2>⏳ Acceso pendiente de aprobación</h2>
          <p>
            Su solicitud fue enviada. Un administrador de la institución debe activar su usuario y asignarle un rol.
          </p>
          <div className="fila-botones">
            <button className="btn btn-pri" onClick={recargar}>
              Volver a verificar
            </button>
            <button className="btn btn-sec" onClick={salir}>
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="centro fondo-login">
      <div className="tarjeta login" style={{ maxWidth: 560 }}>
        <h2>Bienvenido/a, {perfil?.nombre}</h2>
        <p className="texto-suave">Para comenzar, cree su institución o únase a una existente.</p>

        <form onSubmit={unirse} className="bloque">
          <h3>Unirme a una institución</h3>
          <p className="texto-suave">Pida el código de invitación al administrador.</p>
          <div className="fila">
            <input
              required
              placeholder="Código (ej. A1B2C3D4)"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            />
            <button className="btn btn-pri" disabled={enviando}>
              Unirme
            </button>
          </div>
        </form>

        <div className="separador">o</div>

        <form onSubmit={crear} className="bloque">
          <h3>Crear una nueva institución</h3>
          <p className="texto-suave">Usted quedará como administrador. Se crean categorías y una bodega central.</p>
          <div className="fila">
            <input
              required
              placeholder="Ej. Cuerpo de Bomberos de …"
              value={nombreInst}
              onChange={(e) => setNombreInst(e.target.value)}
            />
            <button className="btn btn-pri" disabled={enviando}>
              Crear
            </button>
          </div>
        </form>

        {error && <div className="alerta-caja error">{error}</div>}
        <button className="btn-link" onClick={salir}>
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

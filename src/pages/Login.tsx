import { useState, type FormEvent } from 'react'
import { supabase, traducirError } from '../lib/supabase'

type Modo = 'ingresar' | 'registrar' | 'recuperar'

export default function Login() {
  const [modo, setModo] = useState<Modo>('ingresar')
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [nombre, setNombre] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setAviso(null)
    setEnviando(true)
    try {
      if (modo === 'ingresar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: clave })
        if (error) throw error
      } else if (modo === 'registrar') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password: clave,
          options: { data: { nombre }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        if (!data.session) setAviso('Cuenta creada. Revise su correo y confirme la dirección para poder ingresar.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
        if (error) throw error
        setAviso('Si el correo está registrado, recibirá un enlace para restablecer la contraseña.')
      }
    } catch (err) {
      setError(traducirError(err instanceof Error ? err.message : String(err)))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="centro fondo-login">
      <form className="tarjeta login" onSubmit={enviar}>
        <div className="login-marca">
          <span className="marca-logo grande">✚</span>
          <h1>Kardex de Insumos Médicos</h1>
          <p className="texto-suave">Control de stock y vencimientos para ambulancias y bodegas</p>
        </div>

        {modo !== 'recuperar' && (
          <div className="pestanas">
            <button type="button" className={modo === 'ingresar' ? 'activa' : ''} onClick={() => setModo('ingresar')}>
              Ingresar
            </button>
            <button type="button" className={modo === 'registrar' ? 'activa' : ''} onClick={() => setModo('registrar')}>
              Crear cuenta
            </button>
          </div>
        )}

        {modo === 'registrar' && (
          <label>
            Nombre completo
            <input required value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label>
          Correo electrónico
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {modo !== 'recuperar' && (
          <label>
            Contraseña
            <input
              type="password"
              required
              minLength={6}
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoComplete={modo === 'registrar' ? 'new-password' : 'current-password'}
            />
          </label>
        )}

        {error && <div className="alerta-caja error">{error}</div>}
        {aviso && <div className="alerta-caja ok">{aviso}</div>}

        <button className="btn btn-pri btn-bloque" disabled={enviando}>
          {enviando ? 'Procesando…' : modo === 'ingresar' ? 'Ingresar' : modo === 'registrar' ? 'Crear cuenta' : 'Enviar enlace'}
        </button>

        <div className="login-pie">
          {modo === 'recuperar' ? (
            <button type="button" className="btn-link" onClick={() => setModo('ingresar')}>
              ← Volver a ingresar
            </button>
          ) : (
            <button type="button" className="btn-link" onClick={() => setModo('recuperar')}>
              ¿Olvidó su contraseña?
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

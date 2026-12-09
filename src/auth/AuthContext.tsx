import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Institucion, Perfil } from '../lib/types'

interface AuthState {
  session: Session | null
  perfil: Perfil | null
  institucion: Institucion | null
  cargando: boolean
  recargar: () => Promise<void>
  salir: () => Promise<void>
  esAdmin: boolean
  puedeEditar: boolean // admin o bodeguero
  soloLectura: boolean
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [institucion, setInstitucion] = useState<Institucion | null>(null)
  const [cargando, setCargando] = useState(true)

  const cargarPerfil = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null)
      setInstitucion(null)
      return
    }
    const { data: p } = await supabase.from('perfiles').select('*').eq('id', s.user.id).maybeSingle()
    setPerfil(p as Perfil | null)
    if (p?.institucion_id && p.activo) {
      const { data: i } = await supabase.from('instituciones').select('*').eq('id', p.institucion_id).maybeSingle()
      setInstitucion(i as Institucion | null)
    } else {
      setInstitucion(null)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await cargarPerfil(data.session)
      setCargando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s)
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED') {
        // fuera del callback para no bloquear el cliente de auth
        setTimeout(() => cargarPerfil(s), 0)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [cargarPerfil])

  const recargar = useCallback(() => cargarPerfil(session), [cargarPerfil, session])
  const salir = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const rol = perfil?.activo ? perfil.rol : null
  return (
    <Ctx.Provider
      value={{
        session,
        perfil,
        institucion,
        cargando,
        recargar,
        salir,
        esAdmin: rol === 'admin',
        puedeEditar: rol === 'admin' || rol === 'bodeguero',
        soloLectura: rol === 'consulta',
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fuera de AuthProvider')
  return c
}

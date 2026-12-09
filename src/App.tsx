import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { supabaseConfigurado } from './lib/supabase'
import Layout from './components/Layout'
import Toasts from './components/Toasts'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import Panel from './pages/Panel'
import Existencias from './pages/Existencias'
import Insumos from './pages/Insumos'
import Ubicaciones from './pages/Ubicaciones'
import Movimientos from './pages/Movimientos'
import NuevoMovimiento from './pages/NuevoMovimiento'
import Kardex from './pages/Kardex'
import Reportes from './pages/Reportes'
import Admin from './pages/Admin'

export default function App() {
  return (
    <>
      <Contenido />
      <Toasts />
    </>
  )
}

function SinPerfil() {
  const { recargar, salir } = useAuth()
  return (
    <div className="centro">
      <div className="tarjeta" style={{ maxWidth: 460 }}>
        <h2>Cargando su perfil…</h2>
        <p className="texto-suave">Si este mensaje no desaparece, revise su conexión o vuelva a ingresar.</p>
        <div className="fila-botones">
          <button className="btn btn-pri" onClick={recargar}>
            Reintentar
          </button>
          <button className="btn btn-sec" onClick={salir}>
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  )
}

function Contenido() {
  const { session, perfil, cargando, esAdmin } = useAuth()

  if (!supabaseConfigurado) {
    return (
      <div className="centro">
        <div className="tarjeta" style={{ maxWidth: 520 }}>
          <h2>Falta configurar Supabase</h2>
          <p>
            Cree el archivo <code>.env</code> (copie <code>.env.example</code>) con <code>VITE_SUPABASE_URL</code> y{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>, y reinicie la aplicación.
          </p>
        </div>
      </div>
    )
  }
  if (cargando) return <div className="centro cargando">Cargando…</div>
  if (!session) return <Login />
  if (!perfil) return <SinPerfil />
  if (!perfil?.institucion_id || !perfil.activo) return <Onboarding />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Panel />} />
        <Route path="existencias" element={<Existencias />} />
        <Route path="movimientos" element={<Movimientos />} />
        <Route path="movimientos/nuevo" element={<NuevoMovimiento />} />
        <Route path="kardex" element={<Kardex />} />
        <Route path="reportes" element={<Reportes />} />
        <Route path="insumos" element={<Insumos />} />
        <Route path="ubicaciones" element={<Ubicaciones />} />
        {esAdmin && <Route path="admin" element={<Admin />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ROLES } from '../lib/format'
import Campanita from './Campanita'

const MENU = [
  { to: '/', icono: '📊', label: 'Panel', fin: true },
  { to: '/existencias', icono: '📦', label: 'Existencias' },
  { to: '/movimientos/nuevo', icono: '➕', label: 'Registrar movimiento' },
  { to: '/movimientos', icono: '🔁', label: 'Movimientos', fin: true },
  { to: '/kardex', icono: '📒', label: 'Kardex' },
  { to: '/reportes', icono: '📑', label: 'Reportes' },
  { to: '/insumos', icono: '💊', label: 'Insumos' },
  { to: '/ubicaciones', icono: '🚑', label: 'Ubicaciones' },
  { to: '/admin', icono: '⚙️', label: 'Administración', soloAdmin: true },
]

export default function Layout() {
  const { perfil, institucion, salir, esAdmin } = useAuth()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const loc = useLocation()
  const actual = MENU.find((m) => (m.fin ? loc.pathname === m.to : loc.pathname.startsWith(m.to)))

  return (
    <div className={`app ${menuAbierto ? 'menu-abierto' : ''}`}>
      <aside className="lateral">
        <div className="marca">
          <span className="marca-logo">✚</span>
          <div>
            <div className="marca-nombre">Kardex Insumos</div>
            <div className="marca-inst">{institucion?.nombre}</div>
          </div>
        </div>
        <nav>
          {MENU.filter((m) => !m.soloAdmin || esAdmin).map((m) => (
            <NavLink key={m.to} to={m.to} end={m.fin} onClick={() => setMenuAbierto(false)}>
              <span className="nav-ico">{m.icono}</span>
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="usuario">
          <div className="usuario-nombre">{perfil?.nombre}</div>
          <div className="usuario-rol">{perfil?.rol ? ROLES[perfil.rol].label : ''}</div>
          <button className="btn btn-sec btn-sm" onClick={salir}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      <div className="velo" onClick={() => setMenuAbierto(false)} />
      <div className="principal">
        <header className="barra">
          <button className="btn-icono hamburguesa" onClick={() => setMenuAbierto(true)} aria-label="Menú">
            ☰
          </button>
          <h1 className="barra-titulo">{actual?.label ?? 'Kardex'}</h1>
          <Campanita />
        </header>
        <main className="contenido">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

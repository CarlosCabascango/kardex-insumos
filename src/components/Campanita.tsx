import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { fmtFechaHora } from '../lib/format'
import type { Notificacion } from '../lib/types'

/** Campana de notificaciones en tiempo real (alertas abiertas de la institución). */
export default function Campanita() {
  const { perfil, institucion } = useAuth()
  const [notifs, setNotifs] = useState<Notificacion[]>([])
  const [leidas, setLeidas] = useState<Set<string>>(new Set())
  const [abierta, setAbierta] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  async function cargar() {
    const [{ data: n }, { data: l }] = await Promise.all([
      supabase.from('notificaciones').select('*').eq('resuelta', false).order('creada_en', { ascending: false }).limit(100),
      supabase.from('notificaciones_leidas').select('notificacion_id'),
    ])
    setNotifs((n as Notificacion[]) ?? [])
    setLeidas(new Set((l ?? []).map((x: { notificacion_id: string }) => x.notificacion_id)))
  }

  useEffect(() => {
    if (!institucion) return
    cargar()
    const canal = supabase
      .channel('notificaciones-' + institucion.id)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notificaciones', filter: `institucion_id=eq.${institucion.id}` },
        (p) => {
          cargar()
          if (p.eventType === 'INSERT') avisarNavegador(p.new as Notificacion)
        },
      )
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [institucion?.id])

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierta(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const noLeidas = notifs.filter((n) => !leidas.has(n.id))

  async function marcarTodas() {
    if (!perfil || !noLeidas.length) return
    await supabase
      .from('notificaciones_leidas')
      .upsert(noLeidas.map((n) => ({ notificacion_id: n.id, usuario_id: perfil.id })), { ignoreDuplicates: true })
    setLeidas(new Set(notifs.map((n) => n.id)))
  }

  function alternar() {
    setAbierta(!abierta)
    if (!abierta && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }

  return (
    <div className="campana" ref={caja}>
      <button className="btn-icono campana-btn" onClick={alternar} aria-label="Notificaciones">
        🔔
        {noLeidas.length > 0 && <span className="campana-num">{noLeidas.length > 99 ? '99+' : noLeidas.length}</span>}
      </button>
      {abierta && (
        <div className="campana-panel">
          <div className="campana-cab">
            <strong>Alertas activas ({notifs.length})</strong>
            {noLeidas.length > 0 && (
              <button className="btn-link" onClick={marcarTodas}>
                Marcar leídas
              </button>
            )}
          </div>
          <div className="campana-lista">
            {notifs.length === 0 && <p className="vacio">Sin alertas. Todo en orden ✅</p>}
            {notifs.map((n) => (
              <div key={n.id} className={`notif sev-${n.severidad} ${leidas.has(n.id) ? 'leida' : ''}`}>
                <div className="notif-titulo">{n.titulo}</div>
                <div className="notif-msg">{n.mensaje}</div>
                <div className="notif-fecha">{fmtFechaHora(n.creada_en)}</div>
              </div>
            ))}
          </div>
          <Link to="/" className="campana-pie" onClick={() => setAbierta(false)}>
            Ver panel de alertas
          </Link>
        </div>
      )}
    </div>
  )
}

function avisarNavegador(n: Notificacion) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  if (n.severidad !== 'critica' && n.severidad !== 'alta') return
  try {
    new Notification('Kardex: ' + n.titulo, { body: n.mensaje ?? '', icon: '/icon-192.png' })
  } catch {
    /* algunos móviles solo permiten notificaciones vía service worker */
  }
}

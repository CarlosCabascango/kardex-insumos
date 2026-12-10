import { useEffect, useState } from 'react'
import { toast } from '../lib/hooks'
import { activarPush, desactivarPush, estadoPush, probarPush, sincronizarPush, type EstadoPush } from '../lib/push'

function usePush() {
  const [estado, setEstado] = useState<EstadoPush>('cargando')
  const [ocupado, setOcupado] = useState(false)

  const actualizar = () => estadoPush().then(setEstado, () => setEstado('no_soportado'))
  useEffect(() => {
    actualizar()
  }, [])

  async function ejecutar(fn: () => Promise<void>, ok?: string) {
    setOcupado(true)
    try {
      await fn()
      if (ok) toast(ok)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setOcupado(false)
      actualizar()
    }
  }

  return {
    estado,
    ocupado,
    activar: () => ejecutar(activarPush, 'Notificaciones activadas en este equipo'),
    desactivar: () => ejecutar(desactivarPush, 'Notificaciones desactivadas en este equipo'),
    probar: () => ejecutar(probarPush, 'Notificación de prueba enviada'),
  }
}

/** Sección de la campanita para activar las notificaciones push en este equipo. */
export function PushCaja() {
  const { estado, ocupado, activar, desactivar, probar } = usePush()
  if (estado === 'cargando') return null
  return (
    <div className={`push-caja push-${estado}`}>
      {estado === 'activo' && (
        <>
          <span>📲 Avisos activos en este equipo</span>
          <span className="push-botones">
            <button className="btn-link" disabled={ocupado} onClick={probar}>
              Probar
            </button>
            <button className="btn-link" disabled={ocupado} onClick={desactivar}>
              Desactivar
            </button>
          </span>
        </>
      )}
      {estado === 'inactivo' && (
        <>
          <span>Recibe en este equipo los avisos de stock bajo, aunque la app esté cerrada.</span>
          <button className="btn btn-pri btn-chico" disabled={ocupado} onClick={activar}>
            🔔 Activar avisos
          </button>
        </>
      )}
      {estado === 'ios_instalar' && (
        <span>
          En iPhone: toque <b>Compartir</b> → <b>Agregar a inicio</b> y abra la app desde ese ícono para activar los avisos.
        </span>
      )}
      {estado === 'bloqueado' && (
        <span>Los avisos están bloqueados en este navegador. Habilítelos en la configuración del sitio (candado junto a la dirección).</span>
      )}
      {estado === 'no_soportado' && <span>Este navegador no permite avisos push.</span>}
    </div>
  )
}

const CLAVE_OCULTO = 'aviso-push-oculto'

/** Franja en el panel que invita a activar los avisos (solo a quien gestiona stock). */
export function AvisoPush() {
  const { estado, ocupado, activar } = usePush()
  const [oculto, setOculto] = useState(() => localStorage.getItem(CLAVE_OCULTO) === '1')
  if (oculto || (estado !== 'inactivo' && estado !== 'ios_instalar')) return null
  const ocultar = () => {
    localStorage.setItem(CLAVE_OCULTO, '1')
    setOculto(true)
  }
  return (
    <div className="aviso-push">
      <span className="aviso-push-icono">📲</span>
      <div className="aviso-push-texto">
        <strong>Reciba los avisos de stock bajo en este equipo</strong>
        <span>
          {estado === 'ios_instalar'
            ? 'En iPhone: Compartir → Agregar a inicio, y abra la app desde ese ícono.'
            : 'Le llegará una notificación aunque la app esté cerrada.'}
        </span>
      </div>
      {estado === 'inactivo' && (
        <button className="btn btn-pri" disabled={ocupado} onClick={activar}>
          Activar
        </button>
      )}
      <button className="btn-icono" onClick={ocultar} aria-label="Ocultar">
        ✕
      </button>
    </div>
  )
}

/** Al iniciar sesión, deja este equipo a nombre del usuario actual. */
export function useSincronizarPush(usuarioId: string | undefined) {
  useEffect(() => {
    if (usuarioId) sincronizarPush().catch(() => {})
  }, [usuarioId])
}

import { q, supabase } from './supabase'

/** Clave pública VAPID (la privada vive solo en Vercel). */
export const VAPID_PUBLICA = 'BIBV9CZIubp8abG5wiYvx-dDPwH5H9PWNeQJE3NPjb9r1bB7Wcwa5wWib6hE9UQSensusliYkb04hTgNKfR_eCA'

export type EstadoPush = 'cargando' | 'no_soportado' | 'ios_instalar' | 'bloqueado' | 'inactivo' | 'activo'

export function esIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function appInstalada() {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

function soportado() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function suscripcionActual(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!soportado()) return esIOS() && !appInstalada() ? 'ios_instalar' : 'no_soportado'
  if (Notification.permission === 'denied') return 'bloqueado'
  const sub = await suscripcionActual()
  return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo'
}

function base64aBytes(b64: string) {
  const relleno = '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob((b64 + relleno).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function guardar(sub: PushSubscription) {
  const j = sub.toJSON()
  await q(
    supabase.rpc('push_registrar', {
      p_endpoint: j.endpoint,
      p_p256dh: j.keys?.p256dh,
      p_auth: j.keys?.auth,
      p_agente: navigator.userAgent,
    }),
  )
}

/** Pide permiso, suscribe este equipo y lo guarda a nombre del usuario actual. */
export async function activarPush() {
  const permiso = await Notification.requestPermission()
  if (permiso !== 'granted') {
    throw new Error(
      permiso === 'denied'
        ? 'Bloqueó las notificaciones. Habilítelas en la configuración del sitio (candado junto a la dirección).'
        : 'No se concedió el permiso de notificaciones.',
    )
  }
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64aBytes(VAPID_PUBLICA) }))
  await guardar(sub)
}

export async function desactivarPush() {
  const sub = await suscripcionActual()
  if (!sub) return
  await q(supabase.rpc('push_baja', { p_endpoint: sub.endpoint }))
  await sub.unsubscribe()
}

/** Si el equipo ya tiene notificaciones, se asegura de que estén a nombre del usuario actual. */
export async function sincronizarPush() {
  if (!soportado() || Notification.permission !== 'granted') return
  const sub = await suscripcionActual()
  if (sub) await guardar(sub)
}

export async function probarPush() {
  await q(supabase.rpc('push_probar'))
}

// Función de Vercel: recibe desde Supabase (pg_net) una alerta y la lista de
// equipos suscritos, y envía la notificación push a cada uno.
// Variables de entorno en Vercel: VAPID_PRIVADA, PUSH_SECRETO
// (opcionales para limpiar suscripciones caducadas: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
import { setVapidDetails, sendNotification } from 'web-push'
import { timingSafeEqual } from 'node:crypto'

const VAPID_PUBLICA = 'BIBV9CZIubp8abG5wiYvx-dDPwH5H9PWNeQJE3NPjb9r1bB7Wcwa5wWib6hE9UQSensusliYkb04hTgNKfR_eCA'

function secretoValido(recibido) {
  const esperado = process.env.PUSH_SECRETO
  if (!esperado || typeof recibido !== 'string') return false
  const a = Buffer.from(recibido)
  const b = Buffer.from(esperado)
  return a.length === b.length && timingSafeEqual(a, b)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' })
  if (!secretoValido(req.headers['x-push-secreto'])) return res.status(401).json({ error: 'No autorizado' })
  if (!process.env.VAPID_PRIVADA) return res.status(500).json({ error: 'Falta VAPID_PRIVADA' })

  const cuerpo = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {}
  const subs = Array.isArray(cuerpo.subs) ? cuerpo.subs : []
  const payload = JSON.stringify({
    titulo: String(cuerpo.titulo ?? 'Kardex'),
    cuerpo: String(cuerpo.cuerpo ?? ''),
    tag: cuerpo.tag ? String(cuerpo.tag) : undefined,
    url: typeof cuerpo.url === 'string' && cuerpo.url.startsWith('/') ? cuerpo.url : '/',
  })

  setVapidDetails('https://kardex-insumos-six.vercel.app', VAPID_PUBLICA, process.env.VAPID_PRIVADA)

  const caducadas = []
  let enviadas = 0
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 60 * 60 * 24, urgency: 'high' },
        )
        enviadas++
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) caducadas.push(s.endpoint)
        else console.error('push falló', e?.statusCode, e?.body || e?.message)
      }
    }),
  )

  // Quitar de la base las suscripciones que ya no existen
  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  if (caducadas.length && url && anon) {
    try {
      await fetch(`${url}/rest/v1/rpc/push_quitar`, {
        method: 'POST',
        headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_secreto: process.env.PUSH_SECRETO, p_endpoints: caducadas }),
      })
    } catch (e) {
      console.error('no se pudo limpiar', e?.message)
    }
  }

  return res.status(200).json({ enviadas, caducadas: caducadas.length })
}

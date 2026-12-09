import { useEffect, useState } from 'react'
import type { TipoToast } from '../lib/hooks'

interface T {
  id: number
  mensaje: string
  tipo: TipoToast
}

export default function Toasts() {
  const [items, setItems] = useState<T[]>([])
  useEffect(() => {
    const h = (e: Event) => {
      const { mensaje, tipo } = (e as CustomEvent).detail
      const id = Date.now() + Math.random()
      setItems((xs) => [...xs, { id, mensaje, tipo }])
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), tipo === 'error' ? 7000 : 3500)
    }
    window.addEventListener('kardex-toast', h)
    return () => window.removeEventListener('kardex-toast', h)
  }, [])
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.tipo}`} onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>
          {t.mensaje}
        </div>
      ))}
    </div>
  )
}

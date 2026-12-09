import { useCallback, useEffect, useRef, useState } from 'react'

/** Carga datos asíncronos y expone recarga. */
export function useData<T>(cargar: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef(cargar)
  ref.current = cargar

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await ref.current())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return { data, loading, error, reload, setData }
}

// ---------- Avisos (toasts) globales ----------
export type TipoToast = 'ok' | 'error' | 'info'
export function toast(mensaje: string, tipo: TipoToast = 'ok') {
  window.dispatchEvent(new CustomEvent('kardex-toast', { detail: { mensaje, tipo } }))
}

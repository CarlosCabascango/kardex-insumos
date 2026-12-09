import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { exportar, FORMATOS, type Formato, type ReporteDatos } from '../lib/exportar'
import { toast } from '../lib/hooks'

/** Botón "Exportar" con opciones Excel / PDF / CSV. `reporte` se arma recién al elegir el formato. */
export default function MenuExportar({ reporte, disabled }: { reporte: () => ReporteDatos; disabled?: boolean }) {
  const { institucion, perfil } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const [generando, setGenerando] = useState<Formato | null>(null)
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const h = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  async function elegir(f: Formato) {
    setAbierto(false)
    setGenerando(f)
    try {
      await exportar(f, reporte(), { institucion: institucion?.nombre, usuario: perfil?.nombre ?? undefined })
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setGenerando(null)
    }
  }

  return (
    <div className="menu-exportar" ref={caja}>
      <button type="button" className="btn btn-sec" disabled={disabled || !!generando} onClick={() => setAbierto(!abierto)}>
        {generando ? 'Generando…' : '⬇ Exportar ▾'}
      </button>
      {abierto && (
        <div className="menu-exportar-lista">
          {FORMATOS.map((f) => (
            <button type="button" key={f.id} onClick={() => elegir(f.id)}>
              <span>{f.icono}</span> {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtNum } from '../lib/format'

/** true en celulares y tablets (pantalla táctil como puntero principal) */
export function esTactil() {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
}

interface Props {
  value: string
  onChange: (v: string) => void
  /** Texto que se muestra en el teclado, p. ej. el nombre del insumo */
  titulo?: string
  unidad?: string
  /** Cantidad disponible: avisa si se supera */
  maximo?: number
  className?: string
  placeholder?: string
  /** Permite decimales (por defecto sí) */
  decimales?: boolean
  /** Acepta 0 como valor válido (p. ej. stock mínimo) */
  permitirCero?: boolean
}

/**
 * Campo de cantidad. En computadora es un input numérico normal; en celular abre un
 * teclado propio de botones grandes (sin el teclado del sistema).
 */
export default function CampoCantidad({ value, onChange, titulo, unidad, maximo, className, placeholder, decimales = true, permitirCero = false }: Props) {
  const [tactil] = useState(esTactil)
  const [abierto, setAbierto] = useState(false)
  // iPhone: tras cerrar llega un "clic fantasma" sobre el campo que lo reabría
  const cerradoEn = useRef(0)
  const abrir = () => {
    if (Date.now() - cerradoEn.current > 500) setAbierto(true)
  }
  const cerrar = () => {
    cerradoEn.current = Date.now()
    setAbierto(false)
  }

  if (!tactil)
    return (
      <input
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )

  return (
    <>
      <input
        readOnly
        inputMode="none"
        className={`${className ?? ''} campo-teclado`}
        placeholder={placeholder ?? 'Tocar…'}
        value={value}
        onClick={abrir}
        onFocus={(e) => {
          e.currentTarget.blur()
          abrir()
        }}
      />
      {abierto &&
        // Portal: fuera del <label> del campo; si no, en iPhone cada toque en el teclado
        // cuenta como toque en el campo y el teclado se vuelve a abrir.
        createPortal(
        <TecladoNumerico
          inicial={value}
          titulo={titulo}
          unidad={unidad}
          maximo={maximo}
          decimales={decimales}
          permitirCero={permitirCero}
          onCancelar={cerrar}
          onAceptar={(v) => {
            onChange(v)
            cerrar()
          }}
        />,
          document.body,
        )}
    </>
  )
}

function TecladoNumerico({
  inicial,
  titulo,
  unidad,
  maximo,
  decimales,
  permitirCero,
  onAceptar,
  onCancelar,
}: {
  inicial: string
  titulo?: string
  unidad?: string
  maximo?: number
  decimales: boolean
  permitirCero: boolean
  onAceptar: (v: string) => void
  onCancelar: () => void
}) {
  const [v, setV] = useState(inicial)
  const [primeraTecla, setPrimeraTecla] = useState(true) // la primera tecla reemplaza el valor anterior

  // Evita que la página de fondo se desplace mientras el teclado está abierto
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  function tecla(t: string) {
    navigator.vibrate?.(8)
    setPrimeraTecla(false)
    setV((actual) => {
      const base = primeraTecla ? '' : actual
      if (t === '⌫') return base.slice(0, -1)
      if (t === 'C') return ''
      if (t === '.') {
        if (!decimales || base.includes('.')) return base
        return base === '' ? '0.' : base + '.'
      }
      if (t.startsWith('+')) return String(Math.round((Number(base || 0) + Number(t.slice(1))) * 100) / 100)
      // dígito
      const nuevo = base === '0' ? t : base + t
      const [ent, dec] = nuevo.split('.')
      if (ent.length > 7 || (dec && dec.length > 2)) return base
      return nuevo
    })
  }

  const num = Number(v)
  const excede = maximo != null && num > maximo
  const valido = v !== '' && !isNaN(num) && (permitirCero ? num >= 0 : num > 0)

  return (
    <div className="teclado-fondo" onClick={(e) => e.target === e.currentTarget && onCancelar()}>
      <div className="teclado" role="dialog" aria-label="Teclado numérico">
        <div className="teclado-cab">
          <div className="teclado-titulo">{titulo ?? 'Cantidad'}</div>
          {maximo != null && (
            <div className="teclado-disp">
              Disponible: {fmtNum(maximo)} {unidad}
            </div>
          )}
        </div>
        <div className={`teclado-pantalla ${excede ? 'excede' : ''}`}>
          <span className={primeraTecla && v ? 'seleccionado' : ''}>{(v || '0').replace('.', ',')}</span>
          {unidad && <small>{unidad}</small>}
        </div>
        {excede && <div className="teclado-aviso">Supera lo disponible</div>}
        <div className="teclado-rapidos">
          {['+1', '+5', '+10'].map((t) => (
            <button type="button" key={t} onClick={() => tecla(t)}>
              {t}
            </button>
          ))}
          {maximo != null && maximo > 0 && (
            <button
              type="button"
              onClick={() => {
                setPrimeraTecla(false)
                setV(String(maximo))
              }}
            >
              Todo
            </button>
          )}
        </div>
        <div className="teclado-grilla">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((t) => (
            <button type="button" key={t} onClick={() => tecla(t)}>
              {t}
            </button>
          ))}
          <button type="button" onClick={() => tecla('.')} disabled={!decimales} className="tecla-sec">
            {decimales ? ',' : ''}
          </button>
          <button type="button" onClick={() => tecla('0')}>
            0
          </button>
          <button type="button" onClick={() => tecla('⌫')} className="tecla-sec" aria-label="Borrar">
            ⌫
          </button>
        </div>
        <div className="teclado-acciones">
          <button type="button" className="btn btn-sec" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className="btn btn-sec" onClick={() => tecla('C')}>
            Limpiar
          </button>
          <button type="button" className="btn btn-pri" disabled={!valido && v !== ''} onClick={() => onAceptar(v.replace(/\.$/, ''))}>
            Listo
          </button>
        </div>
      </div>
    </div>
  )
}

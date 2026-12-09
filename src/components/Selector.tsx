import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface Opcion {
  value: string
  /** Texto principal (también se busca en él) */
  label: string
  /** Código o prefijo que se muestra antes del nombre, p. ej. CUR-001 */
  codigo?: string
  /** Texto secundario (lote, vencimiento…) */
  sub?: string
  /** Dato a la derecha, p. ej. stock disponible */
  derecha?: string
  /** Agrupa las opciones bajo un título (categoría, tipo de ubicación…) */
  grupo?: string
  disabled?: boolean
  /** Resalta la opción (p. ej. lote vencido) */
  aviso?: boolean
}

interface Props {
  value: string
  onChange: (v: string) => void
  opciones: Opcion[]
  /** Título del panel en celular y aria-label */
  titulo?: string
  placeholder?: string
  /** Opción "vacía" seleccionable, p. ej. "Todas las ubicaciones". Sin esto, no se puede volver a vacío. */
  opcionVacia?: string
  required?: boolean
  disabled?: boolean
  /** Clave de localStorage para recordar los últimos elegidos y mostrarlos primero */
  recientes?: string
  className?: string
  /** Fuerza mostrar u ocultar la caja de búsqueda (por defecto: si hay más de 7 opciones) */
  buscar?: boolean
  /** Permite usar un texto escrito que no está en la lista (p. ej. una unidad nueva) */
  crear?: boolean
}

const LIMITE = 60
const MAX_RECIENTES = 12

export const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

function leerRecientes(clave?: string): string[] {
  if (!clave) return []
  try {
    return JSON.parse(localStorage.getItem('rec:' + clave) ?? '[]')
  } catch {
    return []
  }
}
function guardarReciente(clave: string | undefined, id: string) {
  if (!clave || !id) return
  const lista = [id, ...leerRecientes(clave).filter((x) => x !== id)].slice(0, MAX_RECIENTES)
  localStorage.setItem('rec:' + clave, JSON.stringify(lista))
}

const esMovil = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 640)

/**
 * Lista desplegable con búsqueda escribiendo (ignora tildes y mayúsculas, varias palabras en cualquier orden).
 * En computadora se abre bajo el campo y se maneja con ↑ ↓ Enter; en celular ocupa la pantalla completa.
 */
export default function Selector({
  value,
  onChange,
  opciones,
  titulo,
  placeholder = 'Seleccione…',
  opcionVacia,
  required,
  disabled,
  recientes,
  className,
  buscar,
  crear,
}: Props) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [activo, setActivo] = useState(0)
  const [movil, setMovil] = useState(false)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxH: number }>()
  const boton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)

  const elegida = opciones.find((o) => o.value === value) ?? (crear && value ? { value, label: value } : undefined)
  const conBusqueda = buscar ?? opciones.length > 7

  // Índice de búsqueda
  const indice = useMemo(() => opciones.map((o) => normalizar(`${o.codigo ?? ''} ${o.label} ${o.sub ?? ''} ${o.grupo ?? ''}`)), [opciones])

  type Item = { tipo: 'grupo'; titulo: string } | { tipo: 'op'; op: Opcion; vacia?: boolean }

  const { items, total } = useMemo(() => {
    if (!abierto) return { items: [] as Item[], total: 0 }
    const palabras = normalizar(texto).split(/\s+/).filter(Boolean)
    const res: Item[] = []
    let encontrados = opciones.filter((_, i) => palabras.every((p) => indice[i].includes(p)))
    const total = encontrados.length
    const escrito = texto.trim()
    if (crear && escrito && !opciones.some((o) => normalizar(o.label) === normalizar(escrito)))
      res.push({ tipo: 'op', op: { value: escrito, label: `Usar «${escrito}»` } })
    if (!palabras.length && opcionVacia) res.push({ tipo: 'op', op: { value: '', label: opcionVacia }, vacia: true })
    // Sin búsqueda: primero los recientes
    if (!palabras.length && recientes) {
      const ids = leerRecientes(recientes)
      const rec = ids.map((id) => opciones.find((o) => o.value === id && !o.disabled)).filter(Boolean) as Opcion[]
      if (rec.length >= 1 && opciones.length > 10) {
        res.push({ tipo: 'grupo', titulo: 'Usados recientemente' })
        rec.forEach((op) => res.push({ tipo: 'op', op }))
        const set = new Set(rec.map((r) => r.value))
        encontrados = encontrados.filter((o) => !set.has(o.value))
      }
    }
    // Si se busca por código exacto o por inicio, que aparezca primero
    if (palabras.length) {
      const q = palabras.join(' ')
      const pesa = (o: Opcion) => {
        const c = normalizar(o.codigo ?? '')
        const l = normalizar(o.label)
        return c === q ? 0 : c.startsWith(q) || l.startsWith(q) ? 1 : 2
      }
      encontrados = [...encontrados].sort((a, b) => pesa(a) - pesa(b))
    }
    let grupoActual: string | undefined = undefined
    for (const op of encontrados.slice(0, LIMITE)) {
      if (op.grupo && op.grupo !== grupoActual && !palabras.length) res.push({ tipo: 'grupo', titulo: op.grupo })
      grupoActual = op.grupo
      res.push({ tipo: 'op', op })
    }
    return { items: res, total }
  }, [abierto, texto, opciones, indice, opcionVacia, recientes, crear])

  const elegibles = items.flatMap((it, i) => (it.tipo === 'op' && !it.op.disabled ? [i] : []))

  function abrir() {
    if (disabled) return
    const m = esMovil()
    setMovil(m)
    setTexto('')
    setAbierto(true)
  }
  function cerrar(devolverFoco = true) {
    setAbierto(false)
    if (devolverFoco && !movil) boton.current?.focus()
  }
  function elegir(op: Opcion) {
    if (op.disabled) return
    onChange(op.value)
    guardarReciente(recientes, op.value)
    cerrar()
  }

  // Al abrir o cambiar el filtro: marcar la opción elegida o la primera
  useEffect(() => {
    if (!abierto) return
    const iSel = items.findIndex((it) => it.tipo === 'op' && it.op.value === value && !texto)
    setActivo(iSel >= 0 ? iSel : (elegibles[0] ?? 0))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, texto])

  // Foco en la búsqueda al abrir
  useEffect(() => {
    if (!abierto) return
    const t = setTimeout(() => (conBusqueda ? entrada.current?.focus() : lista.current?.focus()), 30)
    return () => clearTimeout(t)
  }, [abierto, conBusqueda])

  // Posición del panel en computadora (fijo, para que no lo recorte un modal)
  useLayoutEffect(() => {
    if (!abierto || movil) return
    const calcular = () => {
      const r = boton.current?.getBoundingClientRect()
      if (!r) return
      const abajo = window.innerHeight - r.bottom - 8
      const arriba = r.top - 8
      const width = Math.max(r.width, Math.min(380, window.innerWidth - 16))
      const left = Math.min(r.left, window.innerWidth - width - 8)
      if (abajo >= 260 || abajo >= arriba) setPos({ top: r.bottom + 4, left, width, maxH: Math.min(380, abajo) })
      else setPos({ bottom: window.innerHeight - r.top + 4, left, width, maxH: Math.min(380, arriba) })
    }
    calcular()
    window.addEventListener('resize', calcular)
    window.addEventListener('scroll', calcular, true)
    return () => {
      window.removeEventListener('resize', calcular)
      window.removeEventListener('scroll', calcular, true)
    }
  }, [abierto, movil])

  // Cerrar al hacer clic fuera (computadora)
  useEffect(() => {
    if (!abierto || movil) return
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !boton.current?.contains(t)) cerrar(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, movil])

  // Mantener visible la opción activa
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [activo])

  function teclas(e: KeyboardEvent) {
    const pos = elegibles.indexOf(activo)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActivo(elegibles[Math.min(pos + 1, elegibles.length - 1)] ?? activo)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActivo(elegibles[Math.max(pos - 1, 0)] ?? activo)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const it = items[activo]
      if (it?.tipo === 'op') elegir(it.op)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cerrar()
    } else if (e.key === 'Tab') cerrar(false)
  }

  const resultado: ReactNode = (
    <div
      ref={panel}
      className={movil ? 'sel-panel sel-movil' : 'sel-panel'}
      style={movil ? undefined : { ...pos, maxHeight: pos?.maxH, visibility: pos ? 'visible' : 'hidden' }}
      role="dialog"
      aria-label={titulo}
      onKeyDown={teclas}
    >
      {movil && (
        <div className="sel-cab">
          <strong>{titulo ?? 'Seleccione'}</strong>
          <button type="button" className="btn-icono" onClick={() => cerrar()} aria-label="Cerrar">
            ✕
          </button>
        </div>
      )}
      {conBusqueda && (
        <div className="sel-buscar">
          <input
            ref={entrada}
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar por nombre o código…"
            autoComplete="off"
            enterKeyHint="search"
          />
        </div>
      )}
      <div className="sel-lista" ref={lista} role="listbox" tabIndex={-1}>
        {items.map((it, i) =>
          it.tipo === 'grupo' ? (
            <div key={'g' + i} className="sel-grupo">
              {it.titulo}
            </div>
          ) : (
            <div
              key={it.op.value + ':' + i}
              data-i={i}
              role="option"
              aria-selected={it.op.value === value}
              aria-disabled={it.op.disabled}
              className={[
                'sel-op',
                i === activo && 'activa',
                it.op.value === value && 'elegida',
                it.op.disabled && 'deshab',
                it.vacia && 'vacia',
                it.op.aviso && 'aviso',
              ]
                .filter(Boolean)
                .join(' ')}
              onPointerMove={() => !it.op.disabled && setActivo(i)}
              onClick={() => elegir(it.op)}
            >
              <span className="sel-txt">
                <span className="sel-label">
                  {it.op.codigo && <code>{it.op.codigo}</code>} {it.op.label}
                </span>
                {it.op.sub && <small>{it.op.sub}</small>}
              </span>
              {it.op.derecha && <span className="sel-der">{it.op.derecha}</span>}
            </div>
          ),
        )}
        {!items.some((it) => it.tipo === 'op') && (
          <div className="sel-nada">{texto ? `Sin resultados para “${texto}”` : 'No hay opciones'}</div>
        )}
        {total > LIMITE && <div className="sel-nada">Mostrando {LIMITE} de {total}. Escriba más para afinar la búsqueda.</div>}
      </div>
    </div>
  )

  return (
    <div className={`sel ${className ?? ''}`}>
      <button
        ref={boton}
        type="button"
        className={`sel-boton ${elegida ? '' : 'vacio'}`}
        disabled={disabled}
        onClick={() => (abierto ? cerrar() : abrir())}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp'].includes(e.key) || (e.key.length === 1 && /\S/.test(e.key))) {
            e.preventDefault()
            abrir()
            if (e.key.length === 1) setTexto(e.key)
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={titulo}
      >
        <span className="sel-valor">
          {elegida ? (
            <>
              {elegida.codigo && <code>{elegida.codigo}</code>} {elegida.label}
            </>
          ) : value === '' && opcionVacia ? (
            opcionVacia
          ) : (
            placeholder
          )}
        </span>
        <span className="sel-flecha" aria-hidden>
          ▾
        </span>
      </button>
      {required && (
        // Campo oculto para que el formulario exija una selección
        <input className="sel-req" tabIndex={-1} aria-hidden required value={value} onChange={() => {}} />
      )}
      {abierto && createPortal(movil ? <div className="sel-fondo">{resultado}</div> : resultado, document.body)}
    </div>
  )
}

/** Botones de opción directa para listas cortas y fijas (2 a 6 opciones). */
export function Segmentado<T extends string | number>({
  value,
  onChange,
  opciones,
  className,
}: {
  value: T
  onChange: (v: T) => void
  opciones: { value: T; label: string; title?: string }[]
  className?: string
}) {
  return (
    <div className={`segmentado ${className ?? ''}`} role="radiogroup">
      {opciones.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          className={o.value === value ? 'activo' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

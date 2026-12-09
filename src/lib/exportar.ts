import { fmtFechaHora, hoyISO } from './format'

export type Formato = 'csv' | 'xlsx' | 'pdf'

export interface ReporteDatos {
  /** Nombre base del archivo (sin extensión ni fecha) */
  archivo: string
  /** Título visible en Excel y PDF */
  titulo: string
  /** Filtros o período aplicados, p. ej. "Del 01/12/2026 al 09/12/2026 · Ambulancia A-01" */
  subtitulo?: string
  /** Cada fila es un objeto { 'Encabezado': valor }. Todas deben tener las mismas claves. */
  filas: Record<string, unknown>[]
  /** Fila de totales opcional (mismas claves; las vacías se dejan en blanco) */
  totales?: Record<string, unknown>
}

export interface ContextoReporte {
  institucion?: string
  usuario?: string
}

export const FORMATOS: { id: Formato; label: string; icono: string }[] = [
  { id: 'xlsx', label: 'Excel (.xlsx)', icono: '📗' },
  { id: 'pdf', label: 'PDF', icono: '📕' },
  { id: 'csv', label: 'CSV', icono: '📄' },
]

const nombreArchivo = (r: ReporteDatos, ext: string) =>
  `${r.archivo.replace(/[^\w\-]+/g, '_')}_${hoyISO()}.${ext}`

const columnasDe = (r: ReporteDatos) => (r.filas.length ? Object.keys(r.filas[0]) : [])

/** Una columna es numérica si todos sus valores no vacíos son números */
const esNumerica = (r: ReporteDatos, col: string) => {
  const vals = r.filas.map((f) => f[col]).filter((v) => v !== null && v !== undefined && v !== '')
  return vals.length > 0 && vals.every((v) => typeof v === 'number')
}

const texto = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? v.toLocaleString('es', { maximumFractionDigits: 2 }) : String(v))

function descargar(blob: Blob, nombre: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export async function exportar(formato: Formato, r: ReporteDatos, ctx: ContextoReporte = {}) {
  if (!r.filas.length) throw new Error('No hay datos para exportar con los filtros actuales')
  if (formato === 'csv') return exportarCSV(r)
  if (formato === 'xlsx') return exportarExcel(r, ctx)
  return exportarPDF(r, ctx)
}

// ---------------------------------------------------------------- CSV
function exportarCSV(r: ReporteDatos) {
  const cols = columnasDe(r)
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const filas = r.totales ? [...r.filas, r.totales] : r.filas
  const csv = [cols.join(';'), ...filas.map((f) => cols.map((c) => esc(f[c])).join(';'))].join('\r\n')
  descargar(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), nombreArchivo(r, 'csv'))
}

// ---------------------------------------------------------------- Excel
async function exportarExcel(r: ReporteDatos, ctx: ContextoReporte) {
  const { default: ExcelJS } = await import('exceljs')
  const cols = columnasDe(r)
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Kardex de Insumos Médicos'
  wb.created = new Date()
  const ws = wb.addWorksheet(r.titulo.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))

  // Encabezado del reporte
  const cab: string[] = [ctx.institucion ?? '', r.titulo]
  if (r.subtitulo) cab.push(r.subtitulo)
  cab.push(`Generado: ${fmtFechaHora(new Date().toISOString())}${ctx.usuario ? ' por ' + ctx.usuario : ''}`)
  cab.forEach((t, i) => {
    const fila = ws.addRow([t])
    ws.mergeCells(fila.number, 1, fila.number, Math.max(cols.length, 1))
    fila.font = i === 0 ? { bold: true, size: 14, color: { argb: 'FFB91C1C' } } : i === 1 ? { bold: true, size: 12 } : { size: 10, color: { argb: 'FF64748B' } }
  })
  ws.addRow([])

  // Tabla
  const filaEnc = ws.addRow(cols)
  filaEnc.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB91C1C' } }
    c.alignment = { vertical: 'middle', wrapText: true }
    c.border = { bottom: { style: 'thin', color: { argb: 'FF991B1B' } } }
  })
  const numericas = cols.map((c) => esNumerica(r, c))
  for (const f of r.filas) ws.addRow(cols.map((c) => (f[c] === undefined ? null : f[c])))
  if (r.totales) {
    const ft = ws.addRow(cols.map((c) => r.totales![c] ?? null))
    ft.font = { bold: true }
    ft.eachCell((c) => (c.border = { top: { style: 'thin' } }))
  }

  // Formatos y anchos
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1)
    const largo = Math.max(c.length, ...r.filas.map((f) => texto(f[c]).length))
    col.width = Math.min(Math.max(largo + 2, 8), 50)
    if (numericas[i]) col.numFmt = '#,##0.##'
  })
  ws.autoFilter = { from: { row: filaEnc.number, column: 1 }, to: { row: filaEnc.number, column: cols.length } }
  ws.views = [{ state: 'frozen', ySplit: filaEnc.number }]

  const buf = await wb.xlsx.writeBuffer()
  descargar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombreArchivo(r, 'xlsx'))
}

// ---------------------------------------------------------------- PDF
/** La fuente estándar del PDF solo cubre Latin-1/Windows-1252: reemplaza símbolos fuera de ese rango */
const pdfSeguro = (s: string) =>
  s
    .replace(/[\u202f\u2009\u200a]/g, ' ')
    .replace(/[\u2212\u2012\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '\u00B7')
    .replace(/[^\x00-\xFF]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()

async function exportarPDF(r: ReporteDatos, ctx: ContextoReporte) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const cols = columnasDe(r)
  const horizontal = cols.length > 6
  const doc = new jsPDF({ orientation: horizontal ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const margen = 12

  // Encabezado
  doc.setFillColor(185, 28, 28)
  doc.rect(0, 0, ancho, 4, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(185, 28, 28)
  doc.text(pdfSeguro(ctx.institucion ?? '').toUpperCase(), margen, 12)
  doc.setFontSize(15)
  doc.setTextColor(15, 23, 42)
  doc.text(pdfSeguro(r.titulo), margen, 20)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  let y = 26
  if (r.subtitulo) {
    const lineas = doc.splitTextToSize(pdfSeguro(r.subtitulo), ancho - margen * 2)
    doc.text(lineas, margen, y)
    y += lineas.length * 4.5
  }
  doc.text(pdfSeguro(`Generado: ${fmtFechaHora(new Date().toISOString())}${ctx.usuario ? ' por ' + ctx.usuario : ''}`), margen, y)
  y += 4

  const numericas = cols.map((c) => esNumerica(r, c))
  const columnStyles: Record<number, { halign: 'right' }> = {}
  numericas.forEach((n, i) => n && (columnStyles[i] = { halign: 'right' }))

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margen, right: margen, bottom: 14 },
    head: [cols.map(pdfSeguro)],
    body: r.filas.map((f) => cols.map((c) => pdfSeguro(texto(f[c])))),
    foot: r.totales ? [cols.map((c) => pdfSeguro(texto(r.totales![c])))] : undefined,
    showFoot: 'lastPage',
    theme: 'striped',
    styles: { fontSize: cols.length > 9 ? 7 : 8, cellPadding: 1.6, overflow: 'linebreak', textColor: [15, 23, 42] },
    headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles,
  })

  // Pie con numeración
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text('Kardex de Insumos Médicos', margen, alto - 6)
    doc.text(`Página ${i} de ${total}`, ancho - margen, alto - 6, { align: 'right' })
  }

  doc.save(nombreArchivo(r, 'pdf'))
}

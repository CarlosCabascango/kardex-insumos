export type Rol = 'admin' | 'bodeguero' | 'paramedico' | 'consulta'
export type TipoUbicacion = 'bodega' | 'ambulancia' | 'botiquin'
export type TipoMovimiento = 'entrada' | 'salida' | 'transferencia' | 'ajuste_positivo' | 'ajuste_negativo' | 'baja'
export type Severidad = 'critica' | 'alta' | 'media' | 'info'

export interface Institucion {
  id: string
  nombre: string
  codigo_invitacion: string
  dias_aviso: number
  dias_critico: number
  correos_alerta: string[]
}

export interface Perfil {
  id: string
  institucion_id: string | null
  email: string | null
  nombre: string | null
  rol: Rol | null
  activo: boolean
  creado_en?: string
}

export interface Ubicacion {
  id: string
  nombre: string
  tipo: TipoUbicacion
  descripcion: string | null
  activa: boolean
}

export interface Categoria {
  id: string
  nombre: string
}

export interface Insumo {
  id: string
  codigo: string
  nombre: string
  categoria_id: string | null
  unidad: string
  presentacion: string | null
  controla_lote: boolean
  controla_vencimiento: boolean
  activo: boolean
  /** Doble unidad (opcional): 1 unidad_compra = factor_compra × unidad */
  unidad_compra?: string | null
  factor_compra?: number | null
}

export interface StockParametro {
  insumo_id: string
  ubicacion_id: string
  minimo: number
  maximo: number | null
}

export type EstadoVencimiento = 'sin_vencimiento' | 'vencido' | 'critico' | 'por_vencer' | 'vigente'

export interface Existencia {
  ubicacion_id: string
  ubicacion_nombre: string
  ubicacion_tipo: TipoUbicacion
  insumo_id: string
  insumo_codigo: string
  insumo_nombre: string
  unidad: string
  categoria_nombre: string | null
  lote_id: string
  numero_lote: string
  fecha_vencimiento: string | null
  cantidad: number
  dias_para_vencer: number | null
  estado_vencimiento: EstadoVencimiento
}

export type EstadoStock = 'sin_stock' | 'bajo' | 'exceso' | 'ok'

export interface StockResumen {
  insumo_id: string
  ubicacion_id: string
  cantidad: number
  minimo: number | null
  maximo: number | null
  insumo_codigo: string
  insumo_nombre: string
  unidad: string
  categoria_nombre: string | null
  ubicacion_nombre: string
  ubicacion_tipo: TipoUbicacion
  estado: EstadoStock
}

export interface Alerta {
  tipo: 'sin_stock' | 'stock_bajo' | 'vencido' | 'por_vencer'
  severidad: Severidad
  clave: string
  titulo: string
  mensaje: string
  insumo_id: string
  ubicacion_id: string
  lote_id: string | null
}

export interface Notificacion {
  id: string
  tipo: string
  severidad: Severidad
  titulo: string
  mensaje: string | null
  resuelta: boolean
  creada_en: string
}

export interface Movimiento {
  id: string
  numero: number
  tipo: TipoMovimiento
  fecha: string
  motivo: string | null
  documento: string | null
  observacion: string | null
  ubicacion_origen_id: string | null
  ubicacion_destino_id: string | null
  usuario_id: string | null
}

export interface KardexFila {
  movimiento_id: string
  numero: number
  fecha: string
  tipo: TipoMovimiento
  motivo: string | null
  documento: string | null
  insumo_id: string
  lote_id: string
  ubicacion_id: string
  ubicacion_nombre: string
  numero_lote: string
  fecha_vencimiento: string | null
  entrada: number
  salida: number
  saldo_ubicacion: number
  saldo_total: number
  usuario_nombre: string | null
  unidad: string
  /** En transferencias: la otra ubicación (hacia dónde salió / desde dónde llegó) */
  contraparte_id: string | null
  contraparte_nombre: string | null
}

import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigurado = Boolean(url && key)

export const supabase = createClient(url ?? 'http://localhost', key ?? 'sin-configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** Espera una consulta de Supabase y lanza un Error legible si falló. */
export async function q<T>(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await consulta
  if (error) throw new Error(traducirError(error.message))
  return data as T
}

function traducirError(msg: string): string {
  if (msg.includes('duplicate key')) return 'Ya existe un registro con esos datos (código o nombre repetido).'
  if (msg.includes('violates foreign key')) return 'No se puede eliminar: el registro está en uso. Desactívelo en su lugar.'
  if (msg.includes('row-level security')) return 'No tiene permisos para realizar esta acción.'
  if (msg.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos.'
  if (msg.includes('Email not confirmed')) return 'Debe confirmar su correo antes de ingresar (revise su bandeja de entrada).'
  return msg
}

export { traducirError }

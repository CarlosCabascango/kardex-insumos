# Kardex de Insumos Médicos

Sistema web (instalable en el celular como app) para controlar insumos médicos de ambulancias,
bodegas y botiquines: stock por ubicación, lotes, vencimientos, kardex y alertas.

**Tecnología:** React + Vite (PWA) · Supabase (PostgreSQL, Auth, Realtime) · Vercel (hosting gratuito)

## Funciones (versión 0.1)

- Varias instituciones, aisladas por seguridad a nivel de fila (RLS)
- Usuarios con roles: Administrador, Bodeguero, Paramédico (solo consumos), Consulta
- Ubicaciones: bodegas, ambulancias y botiquines
- Catálogo de insumos con categorías, control de lote y vencimiento (+ catálogo base prehospitalario)
- Movimientos inmutables: entrada, salida/consumo, transferencia, ajustes (+/−) y baja
- Salidas con FEFO automático (sale primero lo que vence antes); bloquea uso de lotes vencidos
- Stock mínimo/máximo por insumo y ubicación
- Alertas: sin stock, stock bajo, por vencer, vencido. Panel con semáforo, campana en tiempo real
  y notificación del navegador. Revisión diaria automática (pg_cron).
- Kardex por insumo (consolidado o por ubicación) con saldo, filtros por fecha
- Transferencias con origen/destino visibles en el kardex
- Doble unidad por insumo (se compra en cajas, se consume por unidad) con conversión automática
- Reportes: consumo por insumo/ubicación, próximos vencimientos, necesidad de reposición
- Exportación a Excel (.xlsx), PDF y CSV
- Teclado numérico propio en celulares para ingresar cantidades

## Puesta en marcha

### 1. Base de datos (Supabase)
1. Crear proyecto en https://supabase.com (Data API + RLS automático activados).
2. **SQL Editor → New query**: pegar y ejecutar `supabase/01_schema.sql`.
3. **Database → Extensions**: activar `pg_cron`.
4. **SQL Editor**: ejecutar, en orden, `supabase/02_catalogo_y_alertas.sql`,
   `supabase/03_kardex_transferencias.sql` y `supabase/04_doble_unidad.sql`.
5. **Authentication → URL Configuration**: en *Site URL* poner la URL de la app
   (`http://localhost:5173` mientras se prueba; luego la de Vercel).

### 2. Ejecutar en el PC
```powershell
copy .env.example .env   # y completar URL y anon key (Project Settings → API)
npm install
npm run dev              # abre http://localhost:5173
```

### 3. Primer uso
1. *Crear cuenta* → confirmar el correo → ingresar.
2. *Crear una nueva institución* (usted queda como administrador).
3. **Insumos → 📋 Catálogo base** (opcional), crear ubicaciones (ambulancias), definir Mín/Máx.
4. **Registrar movimiento → Entrada** con motivo *Inventario inicial*.
5. Para más usuarios: compartir el **código de invitación** (Administración) y activarlos.

### 4. Publicar (Vercel)
1. Subir el proyecto a GitHub.
2. En https://vercel.com → *Add New Project* → importar el repositorio.
3. Variables de entorno: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Deploy.
4. Poner la URL de Vercel como *Site URL* en Supabase.

## Próximas fases
- Resumen diario de alertas por correo (Brevo + Edge Function), usando los correos configurados
- Checklist de ambulancia por turno
- Lectura de código de barras con la cámara
- Kardex valorizado (campo `costo_unitario` ya reservado)

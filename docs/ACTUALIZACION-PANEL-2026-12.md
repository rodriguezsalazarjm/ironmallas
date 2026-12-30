# Actualización del panel · 30-12-2026

Rama: `feat/admin-panel-upgrade` (sale de `feat/ironmallas-complete`). **Nada de esto está en producción**: no se desplegó código, no se aplicaron migraciones, no se tocó el DNS y no se enviaron correos reales.

## Qué cambia

| Área | Cambio |
|---|---|
| Correos | El aviso de un lead nuevo sale al guardarlo, sin esperar al programador. Si el envío falla, el lead queda guardado y el aviso se reintenta. `/admin/notificaciones` indica qué falta configurar. |
| Rendimiento | La sesión se verifica localmente, no hay precarga masiva de enlaces y las consultas van en paralelo. |
| Instaladores | Rol `INSTALADOR`, gestión en `/admin/instaladores` y agenda propia en `/admin/mi-agenda`. La base de datos impone el aislamiento. |
| Agenda | Vista "Instalaciones del mes" con resumen y filtros. |
| Búsqueda | Búsqueda en vivo en Leads y Clientes: sin distinguir tildes, con cualquier formato de teléfono, por dirección, comuna, etc. |
| CSV | `/admin/leads/exportar`: todos los leads o solo los filtrados. |

## Migraciones (en este orden)

1. `20261230120000_installer_role.sql`
   - Agrega el rol y las funciones de instalador, con dos índices.
   - `private.is_admin()` ahora exige rol ADMIN o SUPERADMIN. Antes aceptaba cualquier perfil activo.
   - Corrige un error previo: faltaba el permiso para actualizar `duration_minutes`, `building`, `unit`, `floor` y `access_notes` en `installations`. Sin él, programar o asignar una instalación desde el panel falla siempre.
2. `20261230121000_lead_search.sql`: extensión `pg_trgm`, funciones de búsqueda e índices.
3. `20261230122000_lead_export.sql`: exportación por lotes, con registro de auditoría.

Son incrementales: no borran ni reescriben registros. Las instalaciones sin instalador siguen sin asignar.

## Despliegue

1. Respaldar la base de datos.
2. Aplicar las tres migraciones **antes** que el código. Los cambios son aditivos, así que la versión actual del panel debería seguir funcionando con la base migrada (revisado en el código, no ensayado); la versión nueva no funciona sin ellas. Si se aplican con el MCP de Supabase, la versión remota toma otra marca de tiempo: renombrar los archivos locales para que coincidan.
3. Desplegar la rama y probar: ingreso de administrador, Leads (buscar y exportar), Agenda → Instalaciones del mes, crear un instalador e ingresar con su cuenta.
4. Activar el correo (sección siguiente).

No hay variables de entorno nuevas.

## Activar el correo

La dirección real es `contacto@ironmallas.cl`. El dominio `ironmayas.cl` no existe.

1. En Resend: verificar `ironmallas.cl` y crear la clave.
2. En Vercel: cargar `RESEND_API_KEY`, `RESEND_FROM_EMAIL` y `LEADS_NOTIFY_EMAIL`, y volver a desplegar.
3. En `/admin/notificaciones`, como SUPERADMIN: fijar el destinatario y habilitar.
4. Crear la tarea de cron-job.org ([CRON-NOTIFICACIONES.md](CRON-NOTIFICACIONES.md)). Se necesita para los reintentos y los recordatorios.
5. Enviar un formulario de prueba y confirmar que llega a la casilla de Titan.

**Atención:** al 30-12-2026 había 6 avisos de leads antiguos en cola. Al procesarse la cola por primera vez se enviarán al destinatario interno.

## Reversión

1. Volver a desplegar la versión anterior en Vercel. Los cambios de la base son aditivos, así que no hace falta revertirla. Si ya hay instaladores, desactivarlos antes.
2. Solo si además se quiere limpiar la base: ejecutar `supabase/rollback/20261230_admin_panel_upgrade.sql`. No borra registros; desactiva las cuentas de instalador y conserva la regla estricta de `is_admin()`. Probado en `tests/rollback.test.ts`. Para volver a migrar después, quitar antes esas tres versiones del historial de migraciones.

## Pruebas

- `npm test`: unitarias y de integración, con las migraciones reales en una base local.
- `npm run qa`: levanta el panel contra un backend local con datos ficticios. `.env.local` apunta a **producción**, así que no se deben hacer pruebas de escritura con `npm run dev`.
- `npm run test:http`: exige un build **sin** Supabase, porque `NEXT_PUBLIC_*` se graba al compilar. En Git Bash: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= npm run build`.

### Rendimiento (5.000 leads ficticios, 30 ms de latencia simulada)

| Página | Antes | Después | Consultas |
|---|---|---|---|
| Inicio | 326 ms | 216 ms | 12 → 10 |
| Leads | 318 ms | 127 ms | 7 → 4 |
| Leads, búsqueda amplia | 401 ms | 369 ms | 8 → 4 |
| Clientes | 224 ms | 109 ms | 4 → 2 |
| Agenda del mes | 254 ms | 162 ms | 7 → 5 |
| Nueva visita | 229 ms | 131 ms | 6 → 4 |
| Detalle de lead | 263 ms | 162 ms | 9 → 7 |
| Detalle de instalación | 289 ms | 204 ms | 12 → 10 |

Son mediciones locales; en producción los valores serán otros.

## Límites conocidos

- Los contactos guardan un solo campo de nombre, por lo que el CSV trae "Nombre completo".
- Un instalador desactivado conserva sus trabajos hasta que se reasignen.
- El límite de intentos de ingreso es por instancia del servidor.

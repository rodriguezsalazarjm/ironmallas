# Actualización del panel · 30-12-2026

Rama: `feat/admin-panel-upgrade` (sale de `feat/ironmallas-complete`). **En producción desde el 30-12-2026, con autorización del propietario:** migraciones aplicadas y código desplegado en https://ironmallas.cl (`dpl_DPQ2uefoBWhfGyfT5BrRj5jrGiK2`, CLI, desde esta rama). Versión anterior, para revertir: `dpl_7q72usepT7oKVNpZzLAHCcdMqxTQ`. No se tocó el DNS.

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

1. `20261230134711_installer_role.sql`
   - Agrega el rol y las funciones de instalador, con dos índices.
   - `private.is_admin()` ahora exige rol ADMIN o SUPERADMIN. Antes aceptaba cualquier perfil activo.
   - Corrige un error previo: faltaba el permiso para actualizar `duration_minutes`, `building`, `unit`, `floor` y `access_notes` en `installations`. Sin él, programar o asignar una instalación desde el panel falla siempre.
2. `20261230134738_lead_search.sql`: extensión `pg_trgm`, funciones de búsqueda e índices.
3. `20261230134747_lead_export.sql`: exportación por lotes, con registro de auditoría.

Son incrementales: no borran ni reescriben registros. Las instalaciones sin instalador siguen sin asignar.

## Despliegue

1. Respaldar la base de datos.
2. ~~Aplicar las tres migraciones.~~ Hecho el 30-12-2026. Los datos quedaron idénticos (huella de todas las tablas) y los permisos se probaron en un bloque revertido. Respaldo parcial en `.local/backups/20261230-pre-admin-panel-upgrade/`: no incluye `lead_activities`, `audit_logs` ni `privacy_requests`, que la clave de la app no puede leer.
3. ~~Desplegar la rama~~ (hecho). Probar con cuentas reales: ingreso de administrador, Leads (buscar y exportar), Agenda → Instalaciones del mes, crear un instalador e ingresar con su cuenta.
4. Comprobar el correo (sección siguiente).

No hay variables de entorno nuevas.

## Correo

La dirección real es `contacto@ironmallas.cl`. El dominio `ironmayas.cl` no existe.

- **Causa:** las variables de Resend ya estaban en Vercel, pero el código anterior exigía además preferencias guardadas en `/admin/notificaciones` y nunca se guardaron. Los avisos quedaban en cola sin intentos.
- **Ahora:** sin preferencias guardadas, basta `LEADS_NOTIFY_EMAIL` para enviar el aviso de cada lead nuevo. Las preferencias que se guarden en el panel tienen prioridad.
- **Por comprobar:** dominio verificado en Resend y recepción real en Titan.
- **Cola antigua:** al 30-12-2026 hay 6 avisos pendientes. Se envían al pulsar "Procesar avisos pendientes" o cuando corra la tarea programada.
- **Reintentos y recordatorios:** necesitan la tarea de cron-job.org ([CRON-NOTIFICACIONES.md](CRON-NOTIFICACIONES.md)).

## Reversión

1. Volver a la versión anterior: `npx vercel rollback dpl_7q72usepT7oKVNpZzLAHCcdMqxTQ`. Los cambios de la base son aditivos, así que no hace falta revertirla. Si ya hay instaladores, desactivarlos antes.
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

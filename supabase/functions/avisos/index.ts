/**
 * Edge Function de los avisos en el móvil (F14). La llama pg_cron cada 15
 * minutos (supabase/migrations/20261227_avisos_programador.sql) y la publica
 * el workflow avisos.yml. Lo que hace está en enviar.js, que también se
 * prueba con Node (tests/avisosEnvio.spec.js).
 *
 * Se publica sin verify_jwt: la clave pública de la app pasaría ese control.
 * En su lugar solo atiende a quien trae la clave que guarda Vault.
 */
import * as webpush from 'web-push'
import { atender } from './enviar.js'

Deno.serve((req: Request) => atender(req, { env: Deno.env.toObject(), webpush }))

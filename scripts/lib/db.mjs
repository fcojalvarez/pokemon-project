/**
 * La conexión a la base de datos de Supabase, para todos los scripts.
 *
 * Con SUPABASE_CA_CERT (el certificado raíz que da Supabase en *Project
 * Settings → Database → SSL Configuration*, el texto del .crt tal cual) se
 * comprueba que al otro lado está Supabase. Sin él, la conexión va cifrada
 * pero no se sabe con quién: alguien en medio podría hacerse pasar por el
 * servidor. Node no lo valida solo porque ese certificado no lo firma una
 * autoridad pública.
 */
export function opcionesSsl(certificado = process.env.SUPABASE_CA_CERT) {
  const ca = certificado?.trim()
  return ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false }
}

/** Un cliente sin conectar todavía: quien lo pide hace connect() y end(). */
export async function clienteSupabase(url = process.env.SUPABASE_DB_URL) {
  const { default: pg } = await import('pg')
  return new pg.Client({ connectionString: url, ssl: opcionesSsl() })
}

/**
 * Manda los avisos en el móvil (F14): a cada suscripción activa, los eventos
 * de sus categorías que empiezan dentro de una hora a la hora de su zona.
 *
 * Lo enviado se apunta en `push_enviados` antes de mandarlo, así que un
 * evento no llega dos veces aunque dos pasadas se solapen o se repitan.
 *
 * Nunca borra nada: una suscripción que el servicio de push da por caducada
 * (404 o 410: el navegador la ha retirado) se marca con `baja_at`.
 *
 * Aquí no hay nada propio de Deno: así se prueba también con Node.
 */
import { bajarJson } from '../../../scripts/lib/bajar.mjs'
import { eventosPorAvisar } from '../../../src/utils/avisos.js'
import { FEEDS } from '../../../src/utils/liveFeed.js'

/** Suscripciones por lectura: PostgREST no da más de 1000 filas de una vez. */
const PAGINA = 500
/** Cuántas suscripciones se atienden a la vez. */
const A_LA_VEZ = 20

/**
 * Los servicios de push de los navegadores: Chrome y Edge en Android, Firefox,
 * Safari y Edge en Windows. El alta de suscripciones es pública y acepta
 * cualquier https: sin esta lista, cualquiera podía apuntar una dirección suya
 * y hacer que se le mandaran peticiones.
 */
const SERVICIOS_PUSH = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/
]
export function esServicioPush(endpoint) {
  try {
    const { protocol, hostname, port } = new URL(endpoint)
    return protocol === 'https:' && !port && SERVICIOS_PUSH.some((uno) => uno.test(hostname))
  } catch {
    return false
  }
}

/** El texto del aviso, en el idioma de cada uno. */
export function textoAviso(evento, idioma, traducciones = {}) {
  const nombre =
    idioma === 'en' ? evento.name : traducciones[evento.name?.trim()]?.texto ?? evento.name
  return {
    title: idioma === 'en' ? 'Starts in 1 hour' : 'Empieza en 1 hora',
    body: nombre,
    url: '/events',
    tag: evento.eventID
  }
}

/** La clave de servicio que Supabase pone en la función: la de siempre o las nuevas. */
function claveDeServicio(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY
  return env.SUPABASE_SECRET_KEYS ? JSON.parse(env.SUPABASE_SECRET_KEYS).default : undefined
}

/** Las lecturas y escrituras en la base de datos, por la API REST de Supabase. */
export function baseDeDatos(url, clave) {
  const headers = { apikey: clave, 'Content-Type': 'application/json' }
  // Las claves nuevas (sb_secret_…) no son un JWT: van solo en `apikey`.
  if (!clave.startsWith('sb_')) headers.Authorization = `Bearer ${clave}`

  async function pedir(ruta, { method = 'GET', cuerpo, prefer } = {}) {
    const res = await fetch(`${url}/rest/v1/${ruta}`, {
      method,
      headers: prefer ? { ...headers, Prefer: prefer } : headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15_000)
    })
    const texto = await res.text()
    if (!res.ok) throw new Error(`Base de datos: HTTP ${res.status} ${texto.slice(0, 200)}`)
    return texto ? JSON.parse(texto) : null
  }

  return {
    claveValida: (p_clave) =>
      pedir('rpc/avisos_clave_valida', { method: 'POST', cuerpo: { p_clave } }),

    async suscripciones() {
      const todas = []
      for (let ultima = null; ; ) {
        const filas = await pedir(
          'push_subscriptions?select=id,endpoint,p256dh,auth,zona,idioma,categorias' +
            `&baja_at=is.null&categorias=neq.{}&order=id&limit=${PAGINA}` +
            (ultima ? `&id=gt.${ultima}` : '')
        )
        todas.push(...filas)
        if (filas.length < PAGINA) return todas
        ultima = filas.at(-1).id
      }
    },

    async traducciones() {
      const filas = await pedir('game_data?select=es:payload->es&name=eq.traducciones')
      return filas[0]?.es ?? {}
    },

    /** Apunta el aviso; false si ya estaba, que es que otra pasada lo mandó. */
    async apuntar(subscription_id, event_id) {
      const filas = await pedir('push_enviados?on_conflict=subscription_id,event_id', {
        method: 'POST',
        cuerpo: { subscription_id, event_id },
        prefer: 'resolution=ignore-duplicates,return=representation'
      })
      return filas.length > 0
    },

    marcarBaja(id) {
      const ahora = new Date().toISOString()
      return pedir(`push_subscriptions?id=eq.${id}`, {
        method: 'PATCH',
        cuerpo: { baja_at: ahora, updated_at: ahora },
        prefer: 'return=minimal'
      })
    }
  }
}

/** Una pasada. `mandar(sub, texto)` devuelve el estado HTTP del servicio de push. */
export async function enviarAvisos({ db, eventos, mandar, ahora = new Date() }) {
  const suscripciones = await db.suscripciones()
  const cuenta = {
    suscripciones: suscripciones.length,
    enviados: 0,
    caducadas: 0,
    ajenas: 0,
    fallidos: 0
  }

  const trabajo = []
  for (const sub of suscripciones) {
    if (!esServicioPush(sub.endpoint)) {
      cuenta.ajenas++
      continue
    }
    try {
      const tocan = eventosPorAvisar(eventos, {
        ahora,
        zona: sub.zona,
        categorias: sub.categorias
      })
      if (tocan.length) trabajo.push({ sub, tocan })
    } catch {
      // Una zona que este motor no conoce: esa suscripción se salta.
    }
  }
  // Casi todas las pasadas acaban aquí, sin leer las traducciones.
  if (!trabajo.length) return cuenta

  const traducciones = await db.traducciones()

  async function atenderSuscripcion({ sub, tocan }) {
    for (const evento of tocan) {
      try {
        // Primero se apunta; si ya estaba, otra pasada lo mandó.
        if (!(await db.apuntar(sub.id, evento.eventID))) continue
        const estado = await mandar(sub, textoAviso(evento, sub.idioma, traducciones))
        if (estado === 404 || estado === 410) {
          await db.marcarBaja(sub.id)
          cuenta.caducadas++
          return
        }
        if (estado < 200 || estado > 299) throw new Error(`HTTP ${estado}`)
        cuenta.enviados++
      } catch (err) {
        cuenta.fallidos++
        console.warn(`No se pudo mandar el aviso de ${evento.eventID}: ${err.message}`)
      }
    }
  }

  for (let i = 0; i < trabajo.length; i += A_LA_VEZ) {
    await Promise.all(trabajo.slice(i, i + A_LA_VEZ).map(atenderSuscripcion))
  }
  return cuenta
}

/** Cifra el aviso con web-push y lo manda. */
export function mandarCon(webpush, vapidDetails) {
  return async (sub, texto) => {
    const { endpoint, method, headers, body } = webpush.generateRequestDetails(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(texto),
      { TTL: 3600, vapidDetails }
    )
    // Content-Length lo pone fetch.
    delete headers['Content-Length']
    const res = await fetch(endpoint, {
      method,
      headers,
      body,
      // Sin seguir redirecciones: se saldría de la lista de servicios.
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000)
    })
    await res.body?.cancel()
    return res.status
  }
}

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })

/** La petición de pg_cron: comprueba su clave y hace una pasada. */
export async function atender(req, { env, webpush }) {
  if (req.method !== 'POST') return responder(405, { error: 'solo POST' })
  const clave = req.headers.get('x-avisos-clave')
  if (!clave) return responder(401, { error: 'falta la clave' })
  try {
    const db = baseDeDatos(env.SUPABASE_URL, claveDeServicio(env))
    if ((await db.claveValida(clave)) !== true) return responder(401, { error: 'clave incorrecta' })

    const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env
    if (!publicKey || !privateKey) throw new Error('Faltan las claves VAPID en la función')
    const subject = env.VAPID_SUBJECT || 'mailto:avisos@pogodex.app'

    const eventos = await bajarJson(FEEDS.events, { plazoMs: 15_000 })
    const cuenta = await enviarAvisos({
      db,
      eventos,
      mandar: mandarCon(webpush, { subject, publicKey, privateKey })
    })
    console.log(JSON.stringify(cuenta))
    return responder(200, cuenta)
  } catch (err) {
    console.error(err)
    return responder(500, { error: err.message })
  }
}

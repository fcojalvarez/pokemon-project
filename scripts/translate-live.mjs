/**
 * Traduce lo que LeekDuck publica en inglés y la app no sabe traducir sola, y
 * lo guarda en la tabla `game_data` de Supabase, fila `traducciones`, que la
 * app lee con el resto.
 *
 * La IA es el último recurso. Antes, sin red ni coste:
 *
 *   1. Las frases del juego y las reglas de src/utils/traduccionReglas.js: eso
 *      lo traduce la app al vuelo y aquí ni se mira.
 *   2. Los eventos con noticia oficial: la app enseña los bonus de la noticia,
 *      así que los de LeekDuck no hacen falta.
 *   3. Las frases oficiales de pokemongo.com en inglés y español (fila
 *      `oficiales`, de `pnpm noticias`): se guardan con `origen: 'oficial'`.
 *
 * Solo lo que queda (títulos con nombre propio nuevos, notas largas) va a
 * Gemini.
 *
 *   pnpm traducir            traduce lo que falte y lo sube
 *   pnpm traducir --dry-run  dice qué traduciría; ni llama a Gemini ni escribe
 *
 * Cada texto se traduce una sola vez: lo que ya está en la memoria no se
 * vuelve a pedir. Por eso cada pasada manda, como mucho, un puñado de textos.
 *
 * Una traducción mala se corrige a mano en la fila `traducciones`, poniendo
 * `origen: 'manual'`: esto nunca pisa una que ya exista.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from './lib/env.mjs'
import { FEEDS } from '../src/utils/liveFeed.js'
import {
  fusionar,
  glosario,
  indiceOficial,
  leerRespuesta,
  lotes,
  peticionGemini,
  textosPendientes,
  traduccionOficial
} from './lib/traducciones.mjs'
import { traducirPorReglas } from '../src/utils/traduccionReglas.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SECO = process.argv.includes('--dry-run')

// Los dos feeds con texto en inglés que la app enseña.
const FUENTES = { events: FEEDS.events, research: FEEDS.research }

/**
 * Tope de textos por pasada. Normalmente llegan unos pocos, pero la primera
 * vez son todos: con esto nunca se dispara el gasto ni la cuota, y lo que
 * quede se traduce en las siguientes pasadas.
 */
const MAXIMO = 200
const POR_LOTE = 40

/**
 * El alias que Google mantiene apuntando a su último Flash estable. Un nombre
 * fijo deja de existir cuando lo retiran (y la API responde 404), así que el
 * workflow se rompía solo cada pocos meses. GEMINI_MODEL lo cambia si hace falta.
 */
const MODELO = process.env.GEMINI_MODEL || 'gemini-flash-latest'

const leerJson = async (relativa) => JSON.parse(await fs.readFile(path.join(ROOT, relativa), 'utf8'))

async function bajarJson(url) {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status} al pedir ${url}`)
  return res.json()
}

/**
 * Una llamada a Gemini, con reintentos si el fallo es pasajero (cuota por
 * minuto, 5xx). Un 4xx de otro tipo es de configuración y no se arregla
 * reintentando. Los 503 por saturación del modelo duran a veces minutos, así
 * que las esperas crecen hasta un minuto (unos 4 minutos en total, dentro de
 * los 10 del workflow).
 */
async function llamarGemini(cuerpo, intentos = 5) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`
  let ultimo
  for (let i = 1; i <= intentos; i++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(cuerpo)
    })
    if (res.ok) return res.json()

    const detalle = (await res.text()).slice(0, 400)
    ultimo = new Error(`Gemini respondió HTTP ${res.status}: ${detalle}`)
    const pasajero = res.status === 429 || res.status >= 500
    ultimo.pasajero = pasajero
    if (!pasajero || i === intentos) throw ultimo
    const espera = Math.min(i * 15, 60)
    console.log(`  intento ${i}: HTTP ${res.status}, reintento en ${espera} s`)
    await new Promise((r) => setTimeout(r, espera * 1000))
  }
  throw ultimo
}

async function main() {
  await loadEnv()

  if (!SECO) {
    // GEMINI_API_KEY ya no es imprescindible: sin ella se guarda lo oficial.
    if (!process.env.SUPABASE_DB_URL) {
      throw new Error(
        'falta SUPABASE_DB_URL. En CI viene de los secretos del repositorio; ' +
          'comprueba que está puesto y que el workflow se lo pasa al paso.'
      )
    }
  }

  const [en, es] = await Promise.all([leerJson('src/locales/en.json'), leerJson('src/locales/es.json')])

  console.log('Bajando eventos y tareas de ScrapedDuck')
  const [events, research] = await Promise.all([bajarJson(FUENTES.events), bajarJson(FUENTES.research)])
  console.log(`  ${events.length} eventos, ${research.length} tareas`)

  // Las frases del juego y la memoria, de donde las lee la app. En seco y sin
  // base de datos, las frases del último despliegue y la memoria vacía.
  let client = null
  let texts
  let memoria = {}
  let oficiales = new Map()
  let conBonusOficial = new Set()
  if (process.env.SUPABASE_DB_URL) {
    const { default: pg } = await import('pg')
    client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })
    await client.connect()
    const { rows } = await client.query(
      `SELECT name, payload FROM public.game_data
        WHERE name IN ('texts', 'traducciones', 'oficiales', 'noticias')`
    )
    const fila = Object.fromEntries(rows.map((uno) => [uno.name, uno.payload]))
    texts = fila.texts
    memoria = fila.traducciones?.es ?? {}
    oficiales = indiceOficial(fila.oficiales?.pares)
    conBonusOficial = new Set(Object.keys(fila.noticias?.bonus ?? {}))
  }
  if (!texts) texts = await leerJson('public/data/texts.json')

  try {
    const pendientes = textosPendientes(
      { events, research },
      {
        texts,
        memoria,
        tiposConocidos: new Set(Object.keys(es.events?.types ?? {})),
        nombresConocidos: new Set(Object.keys(es.events?.names ?? {})),
        reglas: (texto) => traducirPorReglas(texto, { texts, tipo: (en) => es.types?.[en.toLowerCase()] }),
        conBonusOficial
      }
    )
    console.log(`  ${Object.keys(memoria).length} ya en la memoria, ${pendientes.length} por traducir`)
    if (!pendientes.length) return

    // Primero lo que tiene traducción oficial; a Gemini, solo el resto.
    const deNoticias = new Map()
    for (const texto of pendientes) {
      const oficial = traduccionOficial(texto, oficiales)
      if (oficial) deNoticias.set(texto, { texto: oficial, origen: 'oficial' })
    }
    const paraGemini = pendientes.filter((texto) => !deNoticias.has(texto))
    console.log(`  ${deNoticias.size} con traducción oficial, ${paraGemini.length} para Gemini`)
    for (const [original, { texto }] of deNoticias) console.log(`    · ${original}  →  ${texto}`)

    const guardar = async (nuevas) => {
      const payload = { es: fusionar(memoria, nuevas, { modelo: MODELO, fecha: new Date().toISOString() }) }
      const json = JSON.stringify(payload)
      await client.query(
        `INSERT INTO public.game_data (name, payload, bytes, generated_at, updated_at)
              VALUES ('traducciones', $1::jsonb, $2, now(), now())
         ON CONFLICT (name) DO UPDATE
                SET payload = EXCLUDED.payload,
                    bytes = EXCLUDED.bytes,
                    generated_at = EXCLUDED.generated_at,
                    updated_at = now()`,
        [json, json.length]
      )
      console.log(`  traducciones  ${Object.keys(payload.es).length} en total, ${(json.length / 1024).toFixed(1)} KB subidos a Supabase`)
    }

    if (!paraGemini.length) {
      if (!SECO && deNoticias.size) await guardar(deNoticias)
      return
    }
    const ahora = paraGemini.slice(0, MAXIMO)
    if (paraGemini.length > MAXIMO) {
      console.log(`  se traducen ${MAXIMO}; el resto, en las siguientes pasadas`)
    }

    if (SECO) {
      for (const texto of ahora) console.log(`    · ${texto}`)
      return
    }
    // Sin clave de Gemini se guarda lo oficial y el resto espera: mejor que
    // no guardar nada.
    if (!process.env.GEMINI_API_KEY) {
      console.log('  GEMINI_API_KEY sin definir: se guarda solo lo oficial')
      if (deNoticias.size) await guardar(deNoticias)
      return
    }

    const pares = glosario(en, es)
    const nuevas = new Map(deNoticias)
    let soloPasajeros = true
    for (const [indice, lote] of lotes(ahora, POR_LOTE).entries()) {
      try {
        const respuesta = await llamarGemini(peticionGemini(lote, pares))
        const leidas = leerRespuesta(respuesta, lote)
        for (const [original, texto] of leidas) nuevas.set(original, texto)
        // Respondió pero sin nada aprovechable: eso no es saturación.
        if (!leidas.size) soloPasajeros = false
        console.log(`  lote ${indice + 1}: ${leidas.size} de ${lote.length} traducidos`)
      } catch (err) {
        // Un lote fallido no tira lo que ya se ha traducido: se guarda lo que
        // haya y lo demás se reintenta en la próxima pasada.
        console.log(`  lote ${indice + 1}: ${err.message}`)
        if (!err.pasajero) soloPasajeros = false
      }
    }

    const deGemini = nuevas.size - deNoticias.size
    if (!deGemini && soloPasajeros) {
      if (deNoticias.size) await guardar(deNoticias)
      // Gemini saturado o con la cuota agotada: no es un fallo nuestro y no se
      // pierde nada, los textos siguen pendientes para la próxima pasada.
      const aviso = 'Gemini no está disponible ahora mismo; se reintenta en la próxima pasada'
      console.log(`
${aviso}`)
      console.log(`::warning title=pnpm traducir::${aviso}`)
      return
    }
    if (!deGemini) {
      if (deNoticias.size) await guardar(deNoticias)
      throw new Error('Gemini no ha devuelto ninguna traducción válida')
    }

    for (const [original, texto] of nuevas) {
      if (typeof texto === 'string') console.log(`    · ${original}  →  ${texto}`)
    }
    await guardar(nuevas)
  } finally {
    await client?.end()
  }
}

main().catch((err) => {
  const detalle = err?.message || String(err)
  console.error(`\n${detalle}`)
  // Como anotación de Actions, que se lee desde la API sin sesión.
  console.log(`::error title=pnpm traducir::${detalle.replace(/\n/g, '%0A')}`)
  process.exitCode = 1
})

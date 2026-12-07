/**
 * Lógica de las traducciones automáticas, sin red ni base de datos: qué textos
 * faltan, cómo se le piden a Gemini y cómo se guardan. Va aparte del script
 * para poder probarla (tests/traducciones.spec.js).
 *
 * El orden en que la app traduce un texto de LeekDuck es:
 *
 *   1. Las frases del propio juego (texts.json): tareas y bonificaciones.
 *   2. Los patrones de título («Spotlight Hour: X» → «Hora destacada: X»).
 *   3. La memoria de traducciones que rellena esto.
 *   4. El inglés, si no hay nada.
 *
 * Así que aquí solo se recoge lo que no cubren ni 1 ni 2: cada texto se
 * traduce una vez y se queda en la memoria para siempre.
 */
import { plainText, translateGameText } from '../../src/utils/gameText.js'
import { parseEventName } from '../../src/utils/eventName.js'
import { TEMPORADAS } from '../../src/utils/traduccionReglas.js'

/** Ni números sueltos ni símbolos: eso no hay que mandarlo a traducir. */
const tieneLetras = (texto) => /\p{L}{2,}/u.test(texto)

/**
 * Textos de LeekDuck que la app enseñaría en inglés.
 *
 * Tiene que mirar lo mismo que la app y con la misma clave (el texto tal cual
 * llega, o sin etiquetas en las tareas): si no, se traduciría algo que la app
 * nunca busca.
 *
 * @param {{events?: object[], research?: object[]}} fuentes
 * @param {{texts: object, memoria: object, tiposConocidos: Set<string>,
 *          nombresConocidos: Set<string>}} contexto
 * @returns {string[]} sin repetir, en el orden en que aparecen
 */
export function textosPendientes({ events = [], research = [] }, contexto) {
  const {
    texts,
    memoria,
    tiposConocidos,
    nombresConocidos,
    reglas = () => null,
    conBonusOficial = new Set()
  } = contexto
  const vistos = new Set()
  const salida = []

  const anadir = (texto, { frasesDelJuego = false } = {}) => {
    if (typeof texto !== 'string') return
    const limpio = texto.trim()
    if (!limpio || !tieneLetras(limpio) || vistos.has(limpio)) return
    vistos.add(limpio)
    if (memoria[limpio]) return
    if (frasesDelJuego && translateGameText(limpio, texts) !== limpio) return
    // Lo que traducen las reglas lo traduce la app sola, al vuelo.
    if (reglas(limpio)) return
    salida.push(limpio)
  }

  for (const evento of events) {
    // Título: solo si no lo arma ya un patrón con su plantilla traducida.
    const partes = parseEventName(evento.name)
    if (!partes || !nombresConocidos.has(partes.key)) anadir(evento.name)

    // El encabezado solo se ve cuando el tipo es nuevo y no lo tenemos.
    if (evento.heading && !tiposConocidos.has(evento.eventType)) anadir(evento.heading)

    const extra = evento.extraData ?? {}
    anadir(extra.spotlight?.bonus, { frasesDelJuego: true })
    // Con la noticia oficial, la app enseña sus bonus (ya en español) y no los
    // de LeekDuck, ni sus notas: no hay nada que traducir.
    if (conBonusOficial.has(evento.eventID)) continue
    for (const bonus of extra.communityday?.bonuses ?? []) anadir(bonus?.text, { frasesDelJuego: true })
    for (const nota of extra.communityday?.bonusDisclaimers ?? []) anadir(nota, { frasesDelJuego: true })
  }

  for (const tarea of research) {
    if (tarea?.text) anadir(plainText(tarea.text), { frasesDelJuego: true })
  }

  return salida
}

/**
 * Términos que tienen que salir como en el juego en español.
 *
 * Casi todo sale de nuestros propios ficheros de idioma (tipos de evento,
 * niveles de incursión, climas), así que crece solo cuando se añade uno. Lo de
 * abajo es lo que no está en ellos y se cuela en los títulos.
 */
const FIJOS = {
  'Community Day': 'Día de la Comunidad',
  'Spotlight Hour': 'Hora del Pokémon Destacado',
  'Raid Hour': 'Hora de Incursiones',
  'Raid Day': 'Día de Incursiones',
  'Max Battle': 'Combate Max',
  'Max Battles': 'Combates Max',
  'Max Monday': 'Lunes Max',
  'GO Battle League': 'Liga Combates GO',
  'Great League': 'Liga Super Ball',
  'Ultra League': 'Liga Ultra Ball',
  'Master League': 'Liga Master Ball',
  'Little Cup': 'Copa Chica',
  // Temporadas: el nombre oficial, que no siempre es la traducción literal.
  ...TEMPORADAS,
  'Field Research': 'Investigación de campo',
  'Special Research': 'Investigación especial',
  'Timed Research': 'Investigación temporal',
  'Collection Challenge': 'Desafío de colección',
  'GO Pass': 'Pase de GO',
  Stardust: 'Polvos estelares',
  Candy: 'Caramelos',
  'Candy XL': 'Caramelos XL',
  'Lure Module': 'Módulo Cebo',
  Incense: 'Incienso',
  'Poké Ball': 'Poké Ball',
  Shiny: 'shiny',
  Shadow: 'oscuro',
  Dynamax: 'Dinamax',
  Gigantamax: 'Gigamax',
  'Mega Evolution': 'Megaevolución',
  PokéStop: 'Poképarada',
  Gym: 'Gimnasio',
  Egg: 'Huevo',
  'Trainer Battle': 'Combate de Entrenador'
}

/**
 * Pares inglés → español para el glosario.
 *
 * @param {object} en fichero de idioma inglés (src/locales/en.json)
 * @param {object} es fichero de idioma español
 */
export function glosario(en, es) {
  const pares = { ...FIJOS }
  const cruzar = (a, b) => {
    for (const [clave, ingles] of Object.entries(a ?? {})) {
      const espanol = b?.[clave]
      if (typeof ingles === 'string' && typeof espanol === 'string' && ingles !== espanol) {
        pares[ingles] = espanol
      }
    }
  }
  cruzar(en.events?.types, es.events?.types)
  cruzar(en.raids?.tiers, es.raids?.tiers)
  cruzar(en.raids?.weather, es.raids?.weather)
  return pares
}

const INSTRUCCIONES = `Traduces al español de España textos de Pokémon GO publicados en inglés por LeekDuck: títulos de eventos, bonificaciones, notas y tareas de investigación. Se leen en una app de ayuda para jugadores.

Reglas:
- Usa la terminología oficial de Pokémon GO en español. Cuando un término esté en el glosario, usa exactamente esa traducción.
- «Shiny» se queda como «shiny» (en minúscula salvo a principio de frase), nunca «variocolor».
- No traduzcas nombres de Pokémon, de movimientos, de ciudades o países, de marcas (LEGO, Pokémon GO) ni de eventos con nombre propio que el juego no traduce («City Safari», «GO Fest», «GO Tour»).
- Conserva números, fechas, símbolos (×, *, |, :) y el orden de las partes del título.
- Frases cortas y naturales, como las del juego. Sin comillas ni explicaciones.
- Si un texto no se debe traducir, devuélvelo igual.

Devuelve un objeto por texto, con el original en "en" exactamente como llegó y la traducción en "es".`

/** Esquema de la respuesta: un par por texto. */
const ESQUEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: { en: { type: 'STRING' }, es: { type: 'STRING' } },
    required: ['en', 'es']
  }
}

/**
 * Cuerpo de la petición a `generateContent`.
 *
 * Solo va la parte del glosario que aparece en los textos del lote: el
 * glosario entero no hace falta y cada término de más es ruido.
 */
export function peticionGemini(textos, pares) {
  const juntos = textos.join('\n').toLowerCase()
  const utiles = Object.entries(pares).filter(([ingles]) => juntos.includes(ingles.toLowerCase()))
  const bloqueGlosario = utiles.length
    ? `Glosario:\n${utiles.map(([ingles, espanol]) => `- ${ingles} → ${espanol}`).join('\n')}\n\n`
    : ''

  return {
    systemInstruction: { parts: [{ text: INSTRUCCIONES }] },
    contents: [
      {
        role: 'user',
        parts: [{ text: `${bloqueGlosario}Textos:\n${JSON.stringify(textos, null, 1)}` }]
      }
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: ESQUEMA
    }
  }
}

/**
 * Traducciones válidas de una respuesta de Gemini.
 *
 * Nada de fiarse a ciegas: solo se aceptan pares cuyo original sea uno de los
 * que se pidieron, con traducción no vacía y de un largo razonable (una
 * traducción cinco veces más larga que el original es una explicación, no una
 * traducción). Lo que no pasa se queda sin traducir y se reintenta la próxima
 * vez.
 *
 * @returns {Map<string, string>} original → traducción
 */
export function leerRespuesta(respuesta, pedidos) {
  const salida = new Map()
  const texto = respuesta?.candidates?.[0]?.content?.parts?.map((parte) => parte.text ?? '').join('')
  if (!texto) return salida

  let pares
  try {
    pares = JSON.parse(texto)
  } catch {
    return salida
  }
  if (!Array.isArray(pares)) return salida

  const pedidosSet = new Set(pedidos)
  for (const par of pares) {
    const original = typeof par?.en === 'string' ? par.en.trim() : ''
    const traduccion = typeof par?.es === 'string' ? par.es.trim() : ''
    if (!pedidosSet.has(original) || !traduccion) continue
    if (traduccion.length > Math.max(40, original.length * 5)) continue
    salida.set(original, traduccion)
  }
  return salida
}

/**
 * Clave con la que se comparan las frases oficiales y los textos de LeekDuck,
 * que las copia casi tal cual: sin mayúsculas, «2x» igual que «2×», comillas
 * rectas y sin el punto ni los asteriscos del final.
 */
export function claveOficial(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/(\d)\s*[x×](?=\s)/g, '$1×')
    .replace(/\s+/g, ' ')
    .replace(/[\s.*†]+$/, '')
    .trim()
}

/** Índice clave → español de las frases oficiales (ver paresOficiales). */
export function indiceOficial(pares = {}) {
  const indice = new Map()
  for (const [ingles, espanol] of Object.entries(pares)) {
    indice.set(claveOficial(ingles), String(espanol).replace(/[\s*†]+$/, ''))
  }
  return indice
}

/**
 * La traducción oficial de un texto de LeekDuck, sacada de las noticias de
 * pokemongo.com en los dos idiomas, o null si no la hay.
 *
 *   - La frase entera, si la noticia la trae («Trades made will require 50%
 *     less Stardust*»). Los asteriscos del original se conservan.
 *   - Los títulos de la Liga Combates GO, pieza a pieza: «Great League: Mega
 *     Edition and Holiday Cup: Great League Edition | Daydream Destinations»
 *     sale de las copas que la noticia de la temporada lista una por una.
 *     O todas las piezas tienen traducción oficial, o no se traduce.
 *
 * @param {string} texto
 * @param {Map<string, string>} indice lo que devuelve indiceOficial
 */
export function traduccionOficial(texto, indice) {
  if (!indice?.size || typeof texto !== 'string') return null
  const marcas = /[*†]*$/.exec(texto.trim())[0]
  const entera = indice.get(claveOficial(texto))
  if (entera) return `${entera}${marcas}`

  const liga = /^(.+?)\s*\|\s*(.+)$/.exec(texto.trim())
  if (!liga) return null
  const [, copas, temporada] = liga
  const temporadaEs =
    TEMPORADAS[temporada] ??
    indice.get(claveOficial(`GO Battle League: ${temporada}`))?.replace(/^Liga Combates GO:\s*/, '')
  if (!temporadaEs) return null
  const piezas = copas.split(/\s*,\s*and\s+|\s*,\s*|\s+and\s+/).filter(Boolean)
  const piezasEs = piezas.map((pieza) => indice.get(claveOficial(pieza)) ?? FIJOS[pieza] ?? null)
  if (!piezasEs.length || piezasEs.some((pieza) => !pieza)) return null
  const lista =
    piezasEs.length > 1 ? `${piezasEs.slice(0, -1).join(', ')} y ${piezasEs.at(-1)}` : piezasEs[0]
  return `${lista} | ${temporadaEs}`
}

/**
 * Memoria con las traducciones nuevas añadidas.
 *
 * Nunca pisa una que ya estuviera: las corregidas a mano (`origen: 'manual'`)
 * mandan, y las automáticas no se rehacen para no gastar ni cambiar lo que ya
 * se ha visto.
 */
export function fusionar(memoria, nuevas, { modelo, fecha }) {
  const salida = { ...memoria }
  for (const [original, nueva] of nuevas) {
    if (salida[original]) continue
    // Las oficiales llegan como { texto, origen: 'oficial' }; las de Gemini,
    // como texto suelto.
    salida[original] =
      typeof nueva === 'string'
        ? { texto: nueva, origen: 'gemini', modelo, fecha }
        : { texto: nueva.texto, origen: nueva.origen, fecha }
  }
  return salida
}

/** Parte una lista en trozos de `tamano`. */
export function lotes(lista, tamano) {
  const salida = []
  for (let i = 0; i < lista.length; i += tamano) salida.push(lista.slice(i, i + tamano))
  return salida
}

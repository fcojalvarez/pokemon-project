/**
 * Traducción por reglas de lo que LeekDuck publica en inglés y no está tal
 * cual entre las frases del juego: bonificaciones escritas «a lo largo»
 * («2x XP for catching Pokémon»), títulos con mes y año («December Community
 * Day 2026») y unas pocas tareas.
 *
 * Sin red y sin IA: o la regla encaja entera, o devuelve null y el texto sigue
 * su camino (traducción guardada o inglés). Mejor el inglés que media frase
 * mal traducida, así que ninguna regla traduce «lo que puede».
 *
 * Lo usan la app (gameData.translateText y autoTranslate) y `pnpm traducir`,
 * que así no manda a Gemini nada de lo que esto ya resuelve.
 */
import { translateGameText } from './gameText.js'

export const MESES = {
  January: 'enero',
  February: 'febrero',
  March: 'marzo',
  April: 'abril',
  May: 'mayo',
  June: 'junio',
  July: 'julio',
  August: 'agosto',
  September: 'septiembre',
  October: 'octubre',
  November: 'noviembre',
  December: 'diciembre'
}
const MES = `(${Object.keys(MESES).join('|')})`

/**
 * Nombres oficiales en español de temporadas y eventos con nombre propio que
 * vuelven cada año. Sacados de las noticias de pokemongo.com/es: no se
 * inventa ninguno. Lo que no está aquí no se traduce por reglas.
 */
export const TEMPORADAS = {
  'Daydream Destinations': 'Destinos de Ensueño',
  'Twilight Trails': 'Caminos crepusculares'
}

const EVENTOS = {
  'Winter Holiday': 'Fiestas invernales',
  'Tropical Paradise': 'Paraíso tropical',
  'Pokémon Champions Celebration Event': 'Evento de celebración de Pokémon Champions',
  "New Year's": 'Año Nuevo',
  'Raid Day': 'Día de Incursiones',
  'Max Battle Day': 'Día de Combates Max',
  'Timed Research': 'Investigación temporal',
  'Field Research': 'Investigación de campo',
  'Special Research': 'Investigación especial',
  ...TEMPORADAS
}

/** Las ciudades que en español se escriben distinto; el resto, igual. */
const CIUDADES = { 'Los Angeles': 'Los Ángeles', 'New York': 'Nueva York', London: 'Londres', 'Mexico City': 'Ciudad de México' }

const NUMEROS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const NUMEROS_ES = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez']
const numero = (texto) => NUMEROS[String(texto).toLowerCase()] ?? Number(texto)
const plural = (n, uno, varios) => (Number(n) === 1 ? uno : varios)

/** Recurso de un bonus, en la forma corta del juego («Catch XP»). */
const RECURSOS = { xp: 'XP', stardust: 'Stardust', candy: 'Candy' }
/** Acción del bonus largo de LeekDuck → la del juego. */
const ACCIONES = {
  'catching pokémon': 'Catch',
  'catching pokemon': 'Catch',
  'hatching eggs': 'Hatch',
  'evolving pokémon': 'Evolve',
  'evolving pokemon': 'Evolve',
  'transferring pokémon': 'Transfer',
  'transferring pokemon': 'Transfer',
  'trading pokémon': 'Trade',
  'trading pokemon': 'Trade'
}
/** Lo mismo cuando el juego no tiene la frase: «Doble de PX por captura». */
const RECURSOS_ES = { XP: 'PX', Stardust: 'Polvos Estelares', Candy: 'Caramelos' }
const ACCIONES_ES = {
  Catch: 'por captura',
  Hatch: 'por eclosionar Huevos',
  Evolve: 'por evolución',
  Evolution: 'por evolución',
  Transfer: 'por transferencia',
  Trade: 'por intercambio',
  Raid: 'por incursión'
}
const MULTIPLICADOR = { 2: 'Doble', 3: 'Triple', 4: 'Cuádruple' }

/** «Doble de PX por evolución», si el juego no trae la frase. */
function bonusPropio(n, recurso, accion) {
  const veces = MULTIPLICADOR[n] ?? `${n} veces más`
  const de = MULTIPLICADOR[n] ? 'de ' : ''
  return `${veces} ${de}${RECURSOS_ES[recurso]} ${ACCIONES_ES[accion]}`
}

/** Primero la frase del juego; si no la hay, la nuestra. */
function bonus(n, recurso, accion, texts) {
  const corto = `${n}× ${accion === 'Evolution' ? 'Evolve' : accion} ${recurso}`
  const delJuego = translateGameText(corto, texts)
  return delJuego !== corto ? delJuego : bonusPropio(n, recurso, accion)
}

/**
 * Cada regla: expresión y función que arma el español con lo capturado. Si
 * la función devuelve null (falta una pieza), la regla no vale.
 */
const REGLAS = [
  // —— Bonificaciones ——
  {
    re: /^(\d+)\s*[x×]\s+(XP|Stardust|Candy) (?:for|from|when) (catching Pokémon|catching Pokemon|hatching Eggs|evolving Pokémon|evolving Pokemon|transferring Pokémon|transferring Pokemon|trading Pokémon|trading Pokemon)$/i,
    es: ([, n, recurso, accion], { texts }) =>
      bonus(n, RECURSOS[recurso.toLowerCase()], ACCIONES[accion.toLowerCase()], texts)
  },
  {
    re: /^(\d+)\s*[x×]\s+(Catch|Hatch|Evolution|Evolve|Transfer|Trade|Raid) (XP|Stardust|Candy)$/i,
    es: ([, n, accion, recurso], { texts }) => {
      const a = accion[0].toUpperCase() + accion.slice(1).toLowerCase()
      return bonus(n, RECURSOS[recurso.toLowerCase()], a === 'Evolve' ? 'Evolution' : a, texts)
    }
  },
  {
    re: /^(\d+)\s*[x×]\s+Chance (?:for Trainers level 31 and up )?to (?:receive|get) Candy XL from catching Pokémon$/i,
    es: ([, n], { texts }) => {
      const corto = `${n}× Chance to get Candy XL from catching Pokémon`
      const delJuego = translateGameText(corto, texts)
      if (delJuego !== corto) return delJuego
      const veces = MULTIPLICADOR[n]
      return veces ? `${veces} de probabilidades de conseguir Caramelos ++ por capturar Pokémon` : null
    }
  },
  {
    re: /^1\/2 (?:Egg )?Hatch Distance(?: when Eggs are placed into Incubators during the event(?: period)?)?$/i,
    es: () => 'Mitad de la distancia para eclosionar Huevos'
  },
  {
    re: /^1\/4 (?:Egg )?Hatch Distance(?: when Eggs are placed into Incubators during the event(?: period)?)?$/i,
    es: () => 'Un cuarto de la distancia para eclosionar Huevos'
  },
  { re: /^Increased (?:wild )?spawns$/i, es: () => 'Aparecen más Pokémon salvajes' },
  {
    re: /^(\d+)-hour Incense(?: duration)?$/i,
    es: ([, h]) => `El Incienso dura ${h} ${plural(h, 'hora', 'horas')}`
  },
  {
    re: /^(\d+)-hour (?:Lures|Lure Modules)(?: duration)?$/i,
    es: ([, h]) => `${h} ${plural(h, 'hora', 'horas')} de duración de los Módulos Cebo`
  },
  {
    re: /^Up to (\w+) Special Trades? (?:can be made per day|per day|for the day)$/i,
    es: ([, n]) => {
      const valor = numero(n)
      if (!Number.isInteger(valor) || valor < 1) return null
      return `Hasta ${NUMEROS_ES[valor] ?? valor} ${plural(valor, 'intercambio especial', 'intercambios especiales')} al día`
    }
  },
  {
    re: /^Trades(?: made)? will require (\d+)% less Stardust$/i,
    es: ([, p]) => `Los intercambios cuestan un ${p} % menos de Polvos Estelares`
  },

  // —— Tareas de investigación ——
  {
    re: /^Catch (\d+) (\w+)- or (\w+)-type Pokémon$/i,
    es: ([, n, a, b], { tipo }) => {
      const [ta, tb] = [tipo(a), tipo(b)]
      return ta && tb ? `Captura ${n} Pokémon de tipo ${ta} o ${tb}.` : null
    }
  },
  {
    re: /^Spin (\d+) PokéStops or Gyms$/i,
    es: ([, n]) => `Da vueltas a ${n} fotodiscos en Poképaradas o Gimnasios`
  },
  {
    re: /^Spin a PokéStop or Gym$/i,
    es: () => 'Da vueltas a un fotodisco en una Poképarada o Gimnasio'
  },

  // —— Títulos de evento ——
  {
    re: new RegExp(`^${MES} Community Day( Classic)? (\\d{4})$`),
    es: ([, mes, clasico, anio]) =>
      `Día de la Comunidad${clasico ? ' Clásico' : ''} de ${MESES[mes]} ${anio}`
  },
  { re: new RegExp(`^GO Pass: ${MES}$`), es: ([, mes]) => `Pase de GO de ${MESES[mes]}` },
  {
    re: new RegExp(`^Choose Your Path: (.+) \\(${MES} (\\d{1,2}), (\\d{4})\\)$`),
    es: ([, temporada, mes, dia, anio]) =>
      TEMPORADAS[temporada]
        ? `Escoge tu camino: ${TEMPORADAS[temporada]} (${dia} de ${MESES[mes]} de ${anio})`
        : null
  },
  {
    re: /^Pokémon GO Tour: (\w+) - (Global|[\p{L} ]+?) (\d{4})$/u,
    es: ([, region, sitio, anio]) => `Tour de Pokémon GO: ${region} - ${CIUDADES[sitio] ?? sitio} ${anio}`
  },
  {
    // «Winter Holiday 2026», «Raid Day», «Tropical Paradise».
    re: /^(.+?)(?: (\d{4}))?$/,
    es: ([, nombre, anio]) => (EVENTOS[nombre] ? `${EVENTOS[nombre]}${anio ? ` ${anio}` : ''}` : null)
  }
]

/**
 * El español de un texto de LeekDuck por reglas, o null si ninguna encaja.
 *
 * Los asteriscos del final («3-hour Incense**») remiten a una nota: se quitan
 * para buscar y se devuelven tal cual detrás de la traducción.
 *
 * @param {string} texto
 * @param {{texts?: object, tipo?: (ingles: string) => string|null}} contexto
 *   `texts`, las frases del juego (texts.json); `tipo`, el nombre en español
 *   de un tipo dado en inglés («Grass» → «Planta»).
 */
export function traducirPorReglas(texto, { texts = null, tipo = () => null } = {}) {
  if (typeof texto !== 'string') return null
  const [, cuerpo, marcas] = /^(.*?)([*†]*)$/s.exec(texto.trim().replace(/\s+/g, ' '))
  const limpio = cuerpo.replace(/[.\s]+$/, '')
  if (!limpio) return null
  for (const regla of REGLAS) {
    const m = regla.re.exec(limpio)
    if (!m) continue
    const es = regla.es(m, { texts, tipo })
    if (es) return `${es}${marcas}`
  }
  return null
}

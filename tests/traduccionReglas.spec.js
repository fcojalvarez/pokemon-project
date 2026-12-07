import { describe, expect, it } from 'vitest'
import { normalizeText } from '../src/utils/gameText'
import { traducirPorReglas } from '../src/utils/traduccionReglas'
import { paresOficiales } from '../scripts/lib/noticias.mjs'
import {
  claveOficial,
  fusionar,
  indiceOficial,
  textosPendientes,
  traduccionOficial
} from '../scripts/lib/traducciones.mjs'

/**
 * Lo que se traduce sin IA: las reglas (en la app, al vuelo) y las frases
 * oficiales de las noticias (en `pnpm traducir`, antes que Gemini).
 */

const texts = {
  [normalizeText('2× Catch XP', { keepNumbers: true })]: 'Doble de PX por captura',
  [normalizeText('2× Catch Stardust', { keepNumbers: true })]: 'Doble de Polvos Estelares por captura'
}
const TIPOS = { grass: 'Planta', water: 'Agua' }
const tipo = (en) => TIPOS[en.toLowerCase()] ?? null
const reglas = (texto) => traducirPorReglas(texto, { texts, tipo })

describe('traducción por reglas', () => {
  it.each([
    ['2x XP for catching Pokémon', 'Doble de PX por captura'],
    ['2x Stardust for catching Pokémon', 'Doble de Polvos Estelares por captura'],
    // Sin la frase en el juego, la nuestra con la misma forma.
    ['2× Evolution XP', 'Doble de PX por evolución'],
    ['3x Candy for hatching Eggs', 'Triple de Caramelos por eclosionar Huevos'],
    ['3-hour Incense**', 'El Incienso dura 3 horas**'],
    ['1-hour Lures*', '1 hora de duración de los Módulos Cebo*'],
    ['Up to two Special Trades can be made per day*', 'Hasta dos intercambios especiales al día*'],
    ['Trades made will require 50% less Stardust*', 'Los intercambios cuestan un 50 % menos de Polvos Estelares*'],
    ['1/2 Hatch Distance when Eggs are placed into Incubators during the event period', 'Mitad de la distancia para eclosionar Huevos'],
    ['Catch 20 Grass- or Water-type Pokémon', 'Captura 20 Pokémon de tipo Planta o Agua.'],
    ['Spin 3 PokéStops or Gyms', 'Da vueltas a 3 fotodiscos en Poképaradas o Gimnasios'],
    ['December Community Day 2026', 'Día de la Comunidad de diciembre 2026'],
    ['GO Pass: December', 'Pase de GO de diciembre'],
    ['Choose Your Path: Daydream Destinations (January 12, 2027)', 'Escoge tu camino: Destinos de Ensueño (12 de enero de 2027)'],
    ['Winter Holiday 2026', 'Fiestas invernales 2026'],
    ['Pokémon GO Tour: Alola - Los Angeles 2027', 'Tour de Pokémon GO: Alola - Los Ángeles 2027']
  ])('«%s»', (ingles, espanol) => {
    expect(reglas(ingles)).toBe(espanol)
  })

  it('no traduce a medias: si falta una pieza, nada', () => {
    // Tipo desconocido, temporada desconocida, evento con nombre propio.
    expect(reglas('Catch 20 Grass- or Sound-type Pokémon')).toBeNull()
    expect(reglas('Choose Your Path: Unknown Season (January 12, 2027)')).toBeNull()
    expect(reglas('Minior Showers: Geminids 2026')).toBeNull()
    expect(reglas('')).toBeNull()
    expect(reglas(null)).toBeNull()
  })
})

describe('frases oficiales de las noticias', () => {
  const seccion = (titulo, ...items) => ({ titulo, bloques: items.map((x) => ({ t: 'li', x })) })
  const en = {
    secciones: [
      seccion('Cups', 'Great League: Mega Edition', 'Holiday Cup: Great League Edition'),
      seccion('Event Bonuses', '2× Candy for catching Pokémon.*'),
      seccion('GO Battle League: Daydream Destinations'),
      // Distinta forma en cada idioma: no se usa.
      seccion('Extra', 'a', 'b')
    ]
  }
  const es = {
    secciones: [
      seccion('Copas', 'Liga Super Ball: Edición Mega', 'Copa Festividades: Edición Liga Super Ball'),
      seccion('Bonus del evento', 'El doble de Caramelos por capturar Pokémon.*'),
      seccion('Liga Combates GO: Destinos de Ensueño'),
      seccion('Extra', 'a')
    ]
  }
  const pares = Object.fromEntries(paresOficiales(es, en))
  const indice = indiceOficial(pares)

  it('empareja solo las secciones con la misma forma', () => {
    expect(pares['Holiday Cup: Great League Edition']).toBe('Copa Festividades: Edición Liga Super Ball')
    expect(pares.Extra).toBeUndefined()
    expect(pares.a).toBeUndefined()
  })

  it('encuentra la frase aunque LeekDuck cambie el × o los asteriscos', () => {
    expect(claveOficial('2x Candy for catching Pokémon*')).toBe(claveOficial('2× Candy for catching Pokémon.*'))
    expect(traduccionOficial('2x Candy for catching Pokémon**', indice)).toBe(
      'El doble de Caramelos por capturar Pokémon.**'
    )
  })

  it('arma los títulos de la Liga pieza a pieza, o ninguno', () => {
    expect(
      traduccionOficial('Great League: Mega Edition and Holiday Cup: Great League Edition | Daydream Destinations', indice)
    ).toBe('Liga Super Ball: Edición Mega y Copa Festividades: Edición Liga Super Ball | Destinos de Ensueño')
    expect(traduccionOficial('Great League: Mega Edition and Love Cup: Great League Edition | Daydream Destinations', indice)).toBeNull()
  })

  it('se guardan como oficiales, sin pisar lo que ya había', () => {
    const memoria = { viejo: { texto: 'manual', origen: 'manual' } }
    const nuevas = new Map([
      ['viejo', { texto: 'otro', origen: 'oficial' }],
      ['nuevo', { texto: 'oficial', origen: 'oficial' }],
      ['ia', 'de Gemini']
    ])
    const salida = fusionar(memoria, nuevas, { modelo: 'm', fecha: 'f' })
    expect(salida.viejo.texto).toBe('manual')
    expect(salida.nuevo).toEqual({ texto: 'oficial', origen: 'oficial', fecha: 'f' })
    expect(salida.ia).toEqual({ texto: 'de Gemini', origen: 'gemini', modelo: 'm', fecha: 'f' })
  })
})

describe('qué se manda a traducir', () => {
  const contexto = {
    texts,
    memoria: {},
    tiposConocidos: new Set(),
    nombresConocidos: new Set(),
    reglas,
    conBonusOficial: new Set(['con-noticia'])
  }
  const evento = (eventID, name, bonuses) => ({
    eventID,
    name,
    extraData: { communityday: { bonuses: bonuses.map((text) => ({ text })), bonusDisclaimers: ['* A note.'] } }
  })

  it('no manda lo que traducen las reglas ni los bonus de eventos con noticia', () => {
    const pendientes = textosPendientes(
      {
        events: [
          evento('con-noticia', 'Some Named Event', ['Weird bonus']),
          evento('sin-noticia', 'December Community Day 2026', ['2x XP for catching Pokémon', 'Weird bonus 2'])
        ]
      },
      contexto
    )
    expect(pendientes).toEqual(['Some Named Event', 'Weird bonus 2', '* A note.'])
  })
})

import { describe, expect, it } from 'vitest'
import {
  parseEventName,
  parseMaxBattle,
  quitarTipo,
  splitPokemonList,
  stripFormPrefix,
  translatePokemonName
} from '../src/utils/eventName'

describe('parseEventName', () => {
  it('reconoce los patrones que publica LeekDuck', () => {
    expect(parseEventName('Rattata Spotlight Hour')).toMatchObject({
      key: 'spotlightHour',
      pokemon: 'Rattata'
    })
    expect(parseEventName('Mega Malamar in Mega Raids')).toMatchObject({
      key: 'megaRaids',
      pokemon: 'Mega Malamar'
    })
    expect(parseEventName('Dynamax Sobble during Max Monday')).toMatchObject({
      key: 'maxMonday',
      pokemon: 'Dynamax Sobble'
    })
    expect(parseEventName('Shadow Thundurus (Incarnate Forme) in Shadow Raids')).toMatchObject({
      key: 'shadowRaids',
      pokemon: 'Shadow Thundurus (Incarnate Forme)'
    })
  })

  it('saca el nivel de las incursiones de estrellas', () => {
    expect(parseEventName('Xurkitree in 5-star Raid Battles')).toMatchObject({
      key: 'starRaids',
      pokemon: 'Xurkitree',
      tier: '5'
    })
    expect(parseEventName('Altaria in 3-star Raid Battles')).toMatchObject({ tier: '3' })
  })

  /**
   * "Community Day Classic" tiene que ganarle a "Community Day": si se
   * comprobara al revés, el Clásico saldría como un Día de la Comunidad
   * normal llamado "Pikachu Classic".
   */
  it('distingue el Día de la Comunidad Clásico del normal', () => {
    expect(parseEventName('Charmander Community Day Classic')).toMatchObject({
      key: 'communityDayClassic',
      pokemon: 'Charmander'
    })
    expect(parseEventName('Charmander Community Day')).toMatchObject({
      key: 'communityDay'
    })
  })

  /**
   * Lo más importante: no tocar los eventos con nombre propio. Traducir
   * "LEGO Stores and Pokémon GO" sería peor que dejarlo en inglés.
   */
  it('deja en paz los eventos con nombre propio', () => {
    for (const nombre of [
      'LEGO Stores and Pokémon GO',
      'Pokémon GO Tour: Unova – Global',
      'Harvest Festival 2026',
      'Patterns of the Wild',
      'GO Pass: September',
      'Choose Your Path: Twilight Trails'
    ]) {
      expect(parseEventName(nombre), nombre).toBeNull()
    }
  })

  it('aguanta entradas vacías', () => {
    expect(parseEventName('')).toBeNull()
    expect(parseEventName(null)).toBeNull()
    expect(parseEventName(undefined)).toBeNull()
  })
})

describe('translatePokemonName', () => {
  const namesEs = new Map([
    ['Bulbasaur', 'Bulbasaur'],
    ['Charmander', 'Charmander'],
    ['Farfetch’d', 'Sirfetch’d']
  ])
  const forma = (form, pokemon) =>
    ({ mega: `Mega ${pokemon}`, shadow: `${pokemon} Oscuro`, dynamax: `${pokemon} Dinamax`, alola: `${pokemon} de Alola` })[form]

  it('traduce también un segundo prefijo', () => {
    expect(translatePokemonName('Shadow Alolan Bulbasaur', namesEs, forma)).toBe('Bulbasaur de Alola Oscuro')
  })

  it('traduce el nombre base', () => {
    expect(translatePokemonName('Farfetch’d', namesEs, forma)).toBe('Sirfetch’d')
  })

  it('mueve el prefijo de forma al español', () => {
    expect(translatePokemonName('Mega Charmander', namesEs, forma)).toBe('Mega Charmander')
    expect(translatePokemonName('Dynamax Bulbasaur', namesEs, forma)).toBe('Bulbasaur Dinamax')
  })

  it('traduce los disfrazados, con el disfraz detrás', () => {
    const conDisfraz = (form, pokemon) =>
      ({ holidayAttire: `${pokemon} con disfraz navideño`, costume: `${pokemon} con disfraz` })[form] ??
      forma(form, pokemon)
    expect(translatePokemonName('Bulbasaur wearing Holiday Attire', namesEs, conDisfraz)).toBe(
      'Bulbasaur con disfraz navideño'
    )
    expect(translatePokemonName('Shadow Bulbasaur wearing a party hat', namesEs, conDisfraz)).toBe(
      'Bulbasaur Oscuro con disfraz'
    )
    // En inglés, tal como lo publica LeekDuck.
    expect(translatePokemonName('Bulbasaur wearing Holiday Attire', null, conDisfraz)).toBe(
      'Bulbasaur wearing Holiday Attire'
    )
    expect(stripFormPrefix('Dedenne wearing Holiday Attire')).toBe('Dedenne')
  })

  it('deja el original cuando no conoce el nombre', () => {
    // Mejor el inglés que inventarse una traducción.
    expect(translatePokemonName('Xurkitree', namesEs, forma)).toBe('Xurkitree')
    expect(translatePokemonName('Mega Xurkitree', namesEs, forma)).toBe('Mega Xurkitree')
  })
})

describe('splitPokemonList', () => {
  it('separa los eventos con varios protagonistas', () => {
    expect(splitPokemonList('Xurkitree, Pheromosa, and Buzzwole')).toEqual([
      'Xurkitree',
      'Pheromosa',
      'Buzzwole'
    ])
    expect(splitPokemonList('Latias and Latios')).toEqual(['Latias', 'Latios'])
  })

  it('devuelve un solo nombre tal cual', () => {
    expect(splitPokemonList('Mega Malamar')).toEqual(['Mega Malamar'])
    expect(splitPokemonList('')).toEqual([])
  })
})

describe('parseMaxBattle', () => {
  it('saca el Pokémon y el tipo de los dos formatos de título', () => {
    expect(parseMaxBattle('Dynamax Sobble during Max Monday')).toEqual({
      gigantamax: false,
      pokemon: 'Sobble'
    })
    expect(parseMaxBattle('Gigantamax Cinderace Max Battle Day')).toEqual({
      gigantamax: true,
      pokemon: 'Cinderace'
    })
  })

  it('no se inventa un Pokémon cuando el título no nombra a ninguno', () => {
    // Éste es el que rompía un parseo ingenuo: sin quitar antes el sufijo,
    // "Max Battle Day" se colaba como si fuera el nombre del Pokémon.
    expect(parseMaxBattle('Dynamax Max Battle Day')).toEqual({
      gigantamax: false,
      pokemon: null
    })
  })

  it('devuelve null si no es un combate Max', () => {
    expect(parseMaxBattle('Rattata Spotlight Hour')).toBeNull()
    expect(parseMaxBattle('')).toBeNull()
    expect(parseMaxBattle(null)).toBeNull()
  })

  it('aguanta nombres con forma y mayúsculas raras', () => {
    expect(parseMaxBattle('GIGANTAMAX Toxtricity Max Battle Day')).toMatchObject({
      gigantamax: true,
      pokemon: 'Toxtricity'
    })
  })
})

describe('formas regionales en los nombres', () => {
  const nombres = new Map([['Samurott', 'Samurott'], ['Machop', 'Machop']])
  const forma = (form, pokemon) =>
    ({ hisui: `${pokemon} de Hisui`, shadow: `${pokemon} Oscuro` })[form] ?? pokemon

  it('pasa el prefijo regional inglés a la forma española', () => {
    // LeekDuck escribe "Hisuian Samurott"; en español va detrás y con "de".
    expect(translatePokemonName('Hisuian Samurott', nombres, forma)).toBe('Samurott de Hisui')
  })

  it('sigue tratando los oscuros como antes', () => {
    expect(translatePokemonName('Shadow Machop', nombres, forma)).toBe('Machop Oscuro')
  })
})

describe('quitarTipo', () => {
  it('quita el tipo del principio cuando la etiqueta ya lo dice', () => {
    expect(quitarTipo('Lunes MAX: Sobble Dinamax', 'Lunes MAX')).toBe('Sobble Dinamax')
    expect(quitarTipo('Elige tu camino: Caminos crepusculares', 'ELIGE TU CAMINO')).toBe('Caminos crepusculares')
  })

  it('no distingue tildes ni mayúsculas', () => {
    expect(quitarTipo('Sesión de raids: Mega Malamar', 'Sesion de Raids')).toBe('Mega Malamar')
  })

  it('deja el título entero si no empieza por el tipo o no queda nada detrás', () => {
    expect(quitarTipo('Liga Ultra Ball: Edición Mega', 'Liga Combates GO')).toBe('Liga Ultra Ball: Edición Mega')
    expect(quitarTipo('Mega Malamar en megaincursiones', 'Incursiones')).toBe('Mega Malamar en megaincursiones')
    expect(quitarTipo('Lunes MAX:', 'Lunes MAX')).toBe('Lunes MAX:')
    expect(quitarTipo('Lunes MAX: Sobble', null)).toBe('Lunes MAX: Sobble')
  })
})

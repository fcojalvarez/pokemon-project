// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PostgrestClient } from '@supabase/postgrest-js'
import { crearServidor } from '../e2e/supabase/servidor.mjs'

/** El Supabase de mentira de los e2e, preguntado con el cliente de verdad. */
describe('el Supabase de los e2e', () => {
  const servidor = crearServidor()
  let db
  beforeAll(async () => {
    await new Promise((listo) => servidor.listen(0, listo))
    db = new PostgrestClient(`http://localhost:${servidor.address().port}/rest/v1`)
  })
  afterAll(() => servidor.close())

  it('pagina, ordena y cuenta como el de verdad', async () => {
    const { data, count } = await db
      .from('pokemons')
      .select('pokemon_id,name,sprite:sprites->>male', { count: 'exact' })
      .order('pokemon_id', { ascending: true })
      .range(3, 5)
    expect(data.map((p) => p.name)).toEqual(['Charmander', 'Charmeleon', 'Charizard'])
    expect(data[0].sprite).toMatch(/^https:.*4\.png$/)
    expect(count).toBe(1025)
  })

  it('filtra por tipos, igualdad y lista', async () => {
    const { data } = await db
      .from('pokemons')
      .select('pokemon_id')
      .contains('types', JSON.stringify(['grass', 'poison']))
      .eq('generation', 1)
      .in('pokemon_id', [1, 2, 4])
      .order('pokemon_id')
    expect(data.map((p) => p.pokemon_id)).toEqual([1, 2])
  })

  it('da las filas de game_data y los errores de un número que no lo es', async () => {
    const { data } = await db.from('game_data').select('name,updated_at').in('name', ['roster', 'noticias'])
    expect(data).toHaveLength(2)
    const pedir = (id) => db.from('pokemons').select('*').eq('pokemon_id', id)
    expect((await pedir('abc')).error.code).toBe('22P02')
    expect((await pedir('99999')).error.code).toBe('22003')
  })

  it('lo que no entiende es un error, no una lista cualquiera', async () => {
    expect((await db.from('pokemons').select('*').gt('pokemon_id', 3)).error).toBeTruthy()
    expect((await db.from('pokemons').select('inventada')).error).toBeTruthy()
    expect((await db.from('suggestions').select('*')).error).toBeTruthy()
  })
})

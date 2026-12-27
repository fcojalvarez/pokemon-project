/**
 * Renueva la copia de Supabase que usan los e2e (`pnpm test:e2e:datos`).
 *
 * Es lo único de los e2e que lee el Supabase de verdad, y se lanza a mano:
 * hace falta cuando cambia la tabla `pokemons` o las filas de `game_data` que
 * no están en public/data. Son unos cientos de KB cada vez.
 */
import { writeFile } from 'node:fs/promises'
import { bajarJson } from '../../scripts/lib/bajar.mjs'
import { loadEnv } from '../../scripts/lib/env.mjs'

await loadEnv()
const { VITE_BASE_SUPABASE_URL: url, VITE_BASE_SUPABASE_KEY: apikey } = process.env
if (!url || !apikey) throw new Error('Faltan VITE_BASE_SUPABASE_URL y VITE_BASE_SUPABASE_KEY en .env')

const pedir = (ruta) => bajarJson(`${url}/rest/v1/${ruta}`, { headers: { apikey } })
// Una fila por línea: así se ve en el diff qué Pokémon ha cambiado.
const porLineas = (filas) => `[\n${filas.map((fila) => JSON.stringify(fila)).join(',\n')}\n]\n`
const guardar = (nombre, filas) => writeFile(new URL(nombre, import.meta.url), porLineas(filas))

// De 1000 en 1000, que es lo más que da Supabase de una vez.
const pokemons = []
for (let desde = 0; ; desde += 1000) {
  const tramo = await pedir(`pokemons?select=*&order=pokemon_id&limit=1000&offset=${desde}`)
  for (const fila of tramo) {
    // La app no los usa, y las fechas cambiarían el diff entero.
    for (const columna of ['id', 'created_at', 'updated_at']) delete fila[columna]
    pokemons.push(fila)
  }
  if (tramo.length < 1000) break
}
await guardar('pokemons.json', pokemons)

const EN_VIVO = 'maxlive,traducciones,oficiales,noticias,maxliberados'
const filas = await pedir(`game_data?select=name,payload&name=in.(${EN_VIVO})&order=name`)
await guardar('game_data.json', filas)
console.log(`${pokemons.length} Pokémon y ${filas.length} filas de game_data guardados.`)

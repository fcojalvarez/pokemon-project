/**
 * Un Supabase de mentira para los e2e: contesta a lo que la app lee, con los
 * JSON de public/data y la copia de esta carpeta (ver actualizar.mjs).
 *
 * Antes los e2e leían el Supabase de verdad. Cada test es un navegador nuevo,
 * sin nada guardado, y se lo bajaba todo: una pasada gastaba decenas de MB de
 * los 5 GB al mes de tráfico que da el plan gratuito.
 *
 * Entiende solo lo que pide la app. Ante otra cosa contesta con un error que
 * lo dice, en vez de dar unos datos que no son.
 */
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export const PUERTO = 54329

const leer = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'))
const FICHEROS = ['formas', 'maxbattles', 'meta', 'moves', 'pvp', 'roster', 'texts', 'typechart']

function cargarTablas() {
  const filas = [
    ...FICHEROS.map((name) => ({ name, payload: leer(`../../public/data/${name}.json`) })),
    ...leer('./game_data.json')
  ]
  return {
    pokemons: leer('./pokemons.json'),
    game_data: filas.map((fila) => ({ ...fila, updated_at: '2026-01-01T00:00:00+00:00' }))
  }
}

class ErrorDePeticion extends Error {
  constructor(message, code = 'E2E') {
    super(message)
    this.code = code
  }
}

const RESERVADOS = new Set(['select', 'order', 'offset', 'limit'])

/** Una condición de PostgREST (`eq.6`, `in.(1,2)`, `cs.["grass"]`) como función. */
function condicion(columna, texto) {
  const [, operador, valor] = /^(\w+)\.(.*)$/s.exec(texto) ?? []
  if (operador === 'eq') {
    if (columna === 'pokemon_id') {
      // Los mismos códigos que Postgres con un smallint.
      if (!/^-?\d+$/.test(valor)) throw new ErrorDePeticion('no es un número', '22P02')
      if (Math.abs(Number(valor)) > 32767) throw new ErrorDePeticion('fuera de rango', '22003')
    }
    return (fila) => String(fila[columna]) === valor
  }
  if (operador === 'in') {
    const valores = new Set(
      valor
        .slice(1, -1)
        .split(',')
        .map((uno) => uno.replace(/^"|"$/g, ''))
    )
    return (fila) => valores.has(String(fila[columna]))
  }
  if (operador === 'cs') {
    const todos = JSON.parse(valor)
    return (fila) => todos.every((uno) => fila[columna]?.includes(uno))
  }
  throw new ErrorDePeticion(`el Supabase de los e2e no entiende ${columna}=${texto}`)
}

/** Las columnas del `select`: `*`, `name` o `sprite:sprites->>male`. */
function proyeccion(select, muestra) {
  if (!select || select === '*') return (fila) => fila
  const columnas = select.split(',').map((una) => {
    const [, alias, columna, clave] = /^(?:(\w+):)?(\w+)(?:->>?(\w+))?$/.exec(una) ?? []
    if (!columna || (muestra && !(columna in muestra)))
      throw new ErrorDePeticion(`no existe la columna ${una}`, '42703')
    return [alias ?? clave ?? columna, columna, clave]
  })
  return (fila) =>
    Object.fromEntries(
      columnas.map(([nombre, columna, clave]) => [
        nombre,
        clave ? fila[columna]?.[clave] ?? null : fila[columna]
      ])
    )
}

/** Una lectura: las filas que tocan y cuántas hay en total sin paginar. */
export function consultar(tablas, tabla, parametros) {
  const todas = tablas[tabla]
  if (!todas) throw new ErrorDePeticion(`el Supabase de los e2e no tiene ${tabla}`, '42P01')
  let filas = todas
  for (const [columna, texto] of parametros)
    if (!RESERVADOS.has(columna)) filas = filas.filter(condicion(columna, texto))

  const orden = parametros.get('order')
  if (orden) {
    const [columna, sentido] = orden.split('.')
    const signo = sentido === 'desc' ? -1 : 1
    filas = [...filas].sort((a, b) => signo * (a[columna] > b[columna] ? 1 : -1))
  }
  const desde = Number(parametros.get('offset') ?? 0)
  // El de verdad tampoco da más de 1000 filas de una vez.
  const cuantas = Math.min(Number(parametros.get('limit') ?? 1000), 1000)
  return {
    total: filas.length,
    desde,
    filas: filas
      .slice(desde, desde + cuantas)
      .map(proyeccion(parametros.get('select'), todas[0]))
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*, authorization',
  'Access-Control-Allow-Methods': '*',
  'Access-Control-Expose-Headers': 'Content-Range'
}

export function crearServidor(tablas = cargarTablas()) {
  const servidor = createServer((req, res) => {
    const responder = (estado, cuerpo, cabeceras = {}) => {
      res.writeHead(estado, { ...CORS, 'Content-Type': 'application/json', ...cabeceras })
      res.end(cuerpo === undefined ? undefined : JSON.stringify(cuerpo))
    }
    const url = new URL(req.url, 'http://localhost')
    if (req.method === 'OPTIONS') return responder(204)
    if (url.pathname === '/') return responder(200, { listo: true })
    const tabla = /^\/rest\/v1\/(\w+)$/.exec(url.pathname)?.[1]
    if (req.method !== 'GET' || !tabla)
      return responder(404, { message: `sin respuesta para ${req.method} ${url.pathname}` })
    try {
      const { filas, total, desde } = consultar(tablas, tabla, url.searchParams)
      const cuenta = /count=exact/.test(req.headers.prefer ?? '') ? total : '*'
      const rango = filas.length ? `${desde}-${desde + filas.length - 1}` : '*'
      responder(200, filas, { 'Content-Range': `${rango}/${cuenta}` })
    } catch (err) {
      responder(400, { message: err.message, code: err.code })
    }
  })

  // El canal de «hay versión nueva»: se acepta la conexión y no se dice nada.
  servidor.on('upgrade', (req, socket) => {
    const firma = createHash('sha1')
      .update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64')
    socket.on('error', () => {})
    socket.resume()
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${firma}\r\n\r\n`
    )
  })
  return servidor
}

// Solo al lanzarlo, no al importarlo.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  crearServidor().listen(PUERTO, () => console.log(`Supabase de los e2e en el puerto ${PUERTO}`))
}

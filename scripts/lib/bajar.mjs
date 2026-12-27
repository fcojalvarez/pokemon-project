/**
 * Descarga con plazo y reintentos, para todas las fuentes de los scripts.
 *
 * Un corte de un segundo tiraba la pasada entera: el 25 de diciembre de 2026
 * un único 503 de raw.githubusercontent.com dejó el día sin datos nuevos. Y
 * `fetch` no tiene plazo propio: una fuente que acepta la conexión y no
 * contesta colgaba el workflow hasta su límite.
 *
 * Solo se reintenta lo que puede arreglarse solo: fallos de red, plazo
 * agotado, 408, 429 y 5xx. Un 404 o un 403 van a seguir igual.
 */
const PASAJEROS = new Set([408, 429])
const esPasajero = (estado) => PASAJEROS.has(estado) || estado >= 500

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

/** Lo que pide el servidor con Retry-After (en segundos), con un tope de 30 s. */
function esperaPedida(res) {
  const segundos = Number(res.headers?.get?.('retry-after'))
  return Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos, 30) * 1000 : 0
}

/**
 * El cuerpo de `url`, como texto. Lanza un error si no se consigue.
 *
 * El cuerpo se lee aquí dentro, y no fuera, para que el plazo y los
 * reintentos cubran también una descarga que se corta a medias.
 */
export async function bajarTexto(url, { intentos = 3, plazoMs = 60_000, pausaMs = 2000, ...opciones } = {}) {
  let ultimo
  for (let i = 1; i <= intentos; i++) {
    let pausa = pausaMs * 2 ** (i - 1)
    try {
      const res = await fetch(url, { ...opciones, signal: AbortSignal.timeout(plazoMs) })
      if (res.ok) return await res.text()
      ultimo = new Error(`HTTP ${res.status} en ${new URL(url).host}`)
      if (!esPasajero(res.status)) throw Object.assign(ultimo, { definitivo: true })
      pausa = Math.max(pausa, esperaPedida(res))
    } catch (err) {
      if (err.definitivo) throw err
      if (err !== ultimo) ultimo = new Error(`${err.message} en ${new URL(url).host}`, { cause: err })
    }
    if (i < intentos) await esperar(pausa)
  }
  throw ultimo
}

/** Lo mismo, leído como JSON. */
export const bajarJson = async (url, opciones) => JSON.parse(await bajarTexto(url, opciones))

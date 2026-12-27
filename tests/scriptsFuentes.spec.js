// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bajarJson, bajarTexto } from '../scripts/lib/bajar.mjs'
import { opcionesSsl } from '../scripts/lib/db.mjs'
import { esServicioPush } from '../scripts/send-push.mjs'

/** Lo que piden los scripts a otras fuentes: reintentos, TLS y a quién se manda. */
const URL_DE_PRUEBA = 'https://ejemplo.test/datos.json'
const respuesta = (status, cuerpo = '', headers = {}) => new Response(cuerpo, { status, headers })

describe('bajar una fuente', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('un 503 suelto no tira la pasada', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(respuesta(503)).mockResolvedValueOnce(respuesta(200, '[1]'))
    vi.stubGlobal('fetch', fetch)
    await expect(bajarJson(URL_DE_PRUEBA, { pausaMs: 1 })).resolves.toEqual([1])
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('un corte de red se reintenta, y si sigue dice de dónde era', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    vi.stubGlobal('fetch', fetch)
    await expect(bajarTexto(URL_DE_PRUEBA, { pausaMs: 1 })).rejects.toThrow('fetch failed en ejemplo.test')
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('un 404 no se reintenta', async () => {
    const fetch = vi.fn().mockResolvedValue(respuesta(404))
    vi.stubGlobal('fetch', fetch)
    await expect(bajarTexto(URL_DE_PRUEBA, { pausaMs: 1 })).rejects.toThrow('HTTP 404 en ejemplo.test')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('conexión a Supabase', () => {
  it('con el certificado comprueba el servidor; sin él, solo cifra', () => {
    expect(opcionesSsl('-----BEGIN CERTIFICATE-----\n…')).toMatchObject({ rejectUnauthorized: true })
    expect(opcionesSsl('')).toEqual({ rejectUnauthorized: false })
  })
})

describe('a quién se mandan los avisos', () => {
  it('solo a los servicios de push de los navegadores', () => {
    expect(esServicioPush('https://fcm.googleapis.com/fcm/send/abc')).toBe(true)
    expect(esServicioPush('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true)
    expect(esServicioPush('https://web.push.apple.com/abc')).toBe(true)
    expect(esServicioPush('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(true)
    expect(esServicioPush('https://malo.example/fcm.googleapis.com')).toBe(false)
    expect(esServicioPush('https://fcm.googleapis.com.malo.example/x')).toBe(false)
    expect(esServicioPush('http://fcm.googleapis.com/x')).toBe(false)
    expect(esServicioPush('https://fcm.googleapis.com:8443/x')).toBe(false)
    expect(esServicioPush('nada')).toBe(false)
  })
})

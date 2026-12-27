// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  atender,
  baseDeDatos,
  enviarAvisos,
  esServicioPush,
  mandarCon
} from '../supabase/functions/avisos/enviar.js'

/** La Edge Function que manda los avisos, con la base de datos en memoria. */
const EVENTOS = [
  { eventID: 'cd', eventType: 'community-day', name: 'Community Day', start: '2026-10-10T14:00:00.000' },
  { eventID: 'luego', eventType: 'community-day', name: 'Otro', start: '2026-10-11T14:00:00.000' }
]
// Las 13:00 en Madrid: falta una hora justa.
const AHORA = new Date('2026-10-10T11:00:00.000Z')

const suscripcion = (id, cambios = {}) => ({
  id,
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  p256dh: 'p',
  auth: 'a',
  zona: 'Europe/Madrid',
  idioma: 'es',
  categorias: ['community'],
  ...cambios
})

function dbEnMemoria(suscripciones) {
  const apuntados = new Set()
  return {
    apuntados,
    suscripciones: async () => suscripciones,
    traducciones: vi.fn(async () => ({ 'Community Day': { texto: 'Día de la Comunidad' } })),
    apuntar: async (id, evento) => {
      const clave = `${id}/${evento}`
      if (apuntados.has(clave)) return false
      apuntados.add(clave)
      return true
    },
    marcarBaja: vi.fn(async () => {})
  }
}

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('una pasada de avisos', () => {
  it('manda lo que toca una sola vez, aunque se repita la pasada', async () => {
    const db = dbEnMemoria([suscripcion('uno'), suscripcion('mex', { zona: 'America/Mexico_City' })])
    const mandar = vi.fn(async () => 201)
    const pasada = () => enviarAvisos({ db, eventos: EVENTOS, mandar, ahora: AHORA })
    expect(await pasada()).toMatchObject({ suscripciones: 2, enviados: 1, fallidos: 0 })
    expect(mandar.mock.calls[0][0].id).toBe('uno')
    expect(mandar.mock.calls[0][1]).toMatchObject({ body: 'Día de la Comunidad', tag: 'cd' })
    expect(await pasada()).toMatchObject({ enviados: 0 })
    expect(mandar).toHaveBeenCalledTimes(1)
  })

  it('sin nada que mandar no lee las traducciones', async () => {
    const db = dbEnMemoria([suscripcion('uno')])
    await enviarAvisos({ db, eventos: [], mandar: vi.fn(), ahora: AHORA })
    expect(db.traducciones).not.toHaveBeenCalled()
  })

  it('marca las caducadas, salta las ajenas y un fallo no para a los demás', async () => {
    const db = dbEnMemoria([
      suscripcion('caducada'),
      suscripcion('ajena', { endpoint: 'https://malo.example/x' }),
      suscripcion('rara', { zona: 'No/Existe' }),
      suscripcion('rota'),
      suscripcion('buena')
    ])
    const mandar = vi.fn(async (sub) => ({ caducada: 410, rota: 500, buena: 201 })[sub.id])
    expect(await enviarAvisos({ db, eventos: EVENTOS, mandar, ahora: AHORA })).toEqual({
      suscripciones: 5,
      enviados: 1,
      caducadas: 1,
      ajenas: 1,
      fallidos: 1
    })
    expect(db.marcarBaja.mock.calls).toEqual([['caducada']])
  })
})

describe('la petición del programador', () => {
  const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'ey.servicio' }
  const peticion = (headers) => new Request('https://x/avisos', { method: 'POST', headers })

  it('sin la clave no toca ni la base de datos; con una falsa, no pasa de ahí', async () => {
    const fetch = vi.fn(async () => new Response('false'))
    vi.stubGlobal('fetch', fetch)
    expect((await atender(peticion({}), { env })).status).toBe(401)
    expect(fetch).not.toHaveBeenCalled()
    expect((await atender(peticion({ 'x-avisos-clave': 'mala' }), { env })).status).toBe(401)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('sin las claves VAPID contesta con un error que lo dice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response('true')))
    const res = await atender(peticion({ 'x-avisos-clave': 'buena' }), { env })
    expect(res.status).toBe(500)
    expect((await res.json()).error).toContain('VAPID')
  })
})

describe('lo que sale por la red', () => {
  it('las suscripciones se leen por páginas', async () => {
    const llena = Array.from({ length: 500 }, (_, i) => ({ id: `id${i}` }))
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json(llena))
      .mockResolvedValueOnce(Response.json([{ id: 'ultima' }]))
    vi.stubGlobal('fetch', fetch)
    expect(await baseDeDatos('https://x', 'sb_secret_1').suscripciones()).toHaveLength(501)
    expect(fetch.mock.calls[1][0]).toContain('id=gt.id499')
    // Una clave nueva no es un JWT.
    expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined()
  })

  it('no sigue redirecciones fuera del servicio de push', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 302 }))
    vi.stubGlobal('fetch', fetch)
    const webpush = {
      generateRequestDetails: ({ endpoint }) => ({ endpoint, method: 'POST', headers: {}, body: '' })
    }
    expect(await mandarCon(webpush, {})(suscripcion('uno'), {})).toBe(302)
    expect(fetch.mock.calls[0][1].redirect).toBe('manual')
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

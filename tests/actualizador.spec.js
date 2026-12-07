import { describe, expect, it } from 'vitest'
import { esActualizable, esApp, leerRelease } from '../src/lib/actualizador'

const release = (cambios = {}) => ({
  tag_name: 'apk-1.0.35-build12',
  html_url: 'https://github.com/fcojalvarez/pokemon-project/releases/tag/apk-1.0.35-build12',
  assets: [
    {
      name: 'PoGoDex-1.0.35-build12.apk',
      browser_download_url:
        'https://github.com/fcojalvarez/pokemon-project/releases/download/apk-1.0.35-build12/PoGoDex-1.0.35-build12.apk',
      size: 40_000_000,
      digest: `sha256:${'ab'.repeat(32)}`
    }
  ],
  ...cambios
})

describe('actualizador de la app de Android', () => {
  it('en la web no es la app', () => {
    expect(esApp).toBe(false)
  })

  it('lee versión, build, APK y su SHA-256 de la Release', () => {
    expect(leerRelease(release())).toEqual({
      version: '1.0.35',
      build: 12,
      url: 'https://github.com/fcojalvarez/pokemon-project/releases/download/apk-1.0.35-build12/PoGoDex-1.0.35-build12.apk',
      tamano: 40_000_000,
      sha256: 'ab'.repeat(32),
      minSdk: null,
      pagina: 'https://github.com/fcojalvarez/pokemon-project/releases/tag/apk-1.0.35-build12'
    })
  })

  it('sin digest, la descarga va sin comprobar el hash', () => {
    const r = release()
    delete r.assets[0].digest
    expect(leerRelease(r).sha256).toBeNull()
  })

  it('ignora Releases que no son de un APK', () => {
    expect(leerRelease(release({ tag_name: 'v1.0.0' }))).toBeNull()
    expect(leerRelease(release({ assets: [{ name: 'notas.txt' }] }))).toBeNull()
    expect(leerRelease(null)).toBeNull()
  })

  it('lee el Android mínimo de las notas de la Release', () => {
    const r = release({ body: 'Novedades…\n\nRequiere Android 8.0 o superior. minSdk: 26' })
    expect(leerRelease(r).minSdk).toBe(26)
  })

  it('no ofrece un APK que el móvil no puede instalar', () => {
    const nueva = { build: 13, minSdk: 26 }
    expect(esActualizable(nueva, { build: 12, sdk: 34 })).toBe(true)
    // Android 7 (SDK 25): el instalador lo rechazaría.
    expect(esActualizable(nueva, { build: 12, sdk: 25 })).toBe(false)
    // Sin saber el SDK (app vieja) o sin mínimo en las notas, se ofrece.
    expect(esActualizable(nueva, { build: 12, sdk: null })).toBe(true)
    expect(esActualizable({ build: 13, minSdk: null }, { build: 12, sdk: 25 })).toBe(true)
    expect(esActualizable(nueva, { build: 13, sdk: 34 })).toBe(false)
    expect(esActualizable(null, { build: 12, sdk: 34 })).toBe(false)
  })
})

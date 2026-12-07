/**
 * Actualización de la app de Android desde las Releases de GitHub.
 *
 * El workflow .github/workflows/apk.yml compila el APK, le pone como número de
 * build (versionCode) el de la ejecución y lo publica en una Release con la
 * etiqueta `apk-<versión>-build<N>`. La app compara ese número con el suyo; si
 * el de la Release es mayor, hay versión nueva. Al actualizar, el plugin nativo
 * (android/…/ActualizadorPlugin.java) descarga el APK y abre el instalador de
 * Android. Todos van firmados con la misma clave: se instala encima y se
 * conservan los datos.
 *
 * En la web no se usa: allí manda el service worker (usePwaUpdate).
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

export const REPO = 'fcojalvarez/pokemon-project'
const ULTIMA = `https://api.github.com/repos/${REPO}/releases/latest`
export const PAGINA_VERSIONES = `https://github.com/${REPO}/releases/latest`

/** Si esto es la app de Android (y no la web o la app instalada desde el navegador). */
export const esApp = Capacitor.isNativePlatform()

const Actualizador = registerPlugin('Actualizador')

/**
 * Lo que hay instalado: { build, version, sdk }. build 0 si no se sabe; sdk,
 * la versión de Android (null en apps anteriores a que el plugin la diera).
 */
export async function instalada() {
  try {
    const { build, version, sdk } = await Actualizador.info()
    return { build: Number(build) || 0, version: version ?? null, sdk: Number(sdk) || null }
  } catch {
    return { build: 0, version: null, sdk: null }
  }
}

/**
 * La Release de la etiqueta `apk-1.0.35-build12`, en lo que usa la app; null
 * si no es de un APK.
 *
 * @param {object} release la respuesta de la API de GitHub
 */
export function leerRelease(release) {
  const etiqueta = release?.tag_name?.match(/^apk-(.+)-build(\d+)$/)
  const apk = release?.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk'))
  if (!etiqueta || !apk) return null
  const digest = typeof apk.digest === 'string' ? apk.digest.match(/^sha256:([0-9a-f]{64})$/i) : null
  // El Android mínimo que pide el APK, que apk.yml escribe en las notas.
  const minSdk = typeof release.body === 'string' ? release.body.match(/minSdk:\s*(\d+)/) : null
  return {
    version: etiqueta[1],
    build: Number(etiqueta[2]),
    url: apk.browser_download_url,
    tamano: apk.size ?? 0,
    sha256: digest ? digest[1] : null,
    minSdk: minSdk ? Number(minSdk[1]) : null,
    pagina: release.html_url ?? PAGINA_VERSIONES
  }
}

/** La última Release publicada, o null si aún no hay ninguna de un APK. */
export async function ultimaRelease() {
  const control = new AbortController()
  const plazo = setTimeout(() => control.abort(), 20000)
  try {
    const res = await fetch(ULTIMA, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: control.signal
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`GitHub respondió ${res.status}`)
    return leerRelease(await res.json())
  } finally {
    clearTimeout(plazo)
  }
}

/**
 * ¿Hay que ofrecer esta Release? Si es más nueva y el móvil la puede
 * instalar: con Capacitor 9 el mínimo pasó a Android 8 (SDK 26), y ofrecerle
 * a un Android 7 un APK que el instalador rechaza no sirve de nada.
 */
export function esActualizable(ultima, actual) {
  if (!ultima || ultima.build <= actual.build) return false
  return !(ultima.minSdk && actual.sdk && actual.sdk < ultima.minSdk)
}

/** La Release si es más nueva que lo instalado y se puede instalar; si no, null. */
export async function buscarNueva() {
  const [ultima, actual] = await Promise.all([ultimaRelease(), instalada()])
  return esActualizable(ultima, actual) ? ultima : null
}

/**
 * Descarga el APK y abre el instalador de Android.
 *
 * @param {ReturnType<typeof leerRelease>} release
 * @param {(fraccion: number) => void} alAvanzar de 0 a 1
 */
export async function descargarEInstalar(release, alAvanzar) {
  const escucha = await Actualizador.addListener('progreso', ({ fraccion }) => alAvanzar(fraccion))
  try {
    await Actualizador.descargarEInstalar({
      url: release.url,
      sha256: release.sha256,
      tamano: release.tamano
    })
    alAvanzar(1)
  } finally {
    escucha.remove()
  }
}

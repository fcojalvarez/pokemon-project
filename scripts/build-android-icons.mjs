/**
 * Iconos y pantalla de carga de la app de Android, desde public/icons/favicon.svg.
 *
 *   node scripts/build-android-icons.mjs
 *
 * - Icono adaptativo (Android 8+): el logo como vector (nítido a cualquier
 *   tamaño) sobre el gris del fondo de la app. Va al 60 % y centrado: Android
 *   lo recorta con la forma que quiera y puede comerse los bordes.
 * - Iconos PNG de siempre, para Android 7 (minSdk 24), con sharp.
 * - Pantalla de carga: el mismo logo sobre el fondo de la app, claro u oscuro
 *   según el tema del móvil.
 *
 * Si cambia el logo, se toca el SVG y se vuelve a lanzar.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
const SVG = path.join(ROOT, 'public', 'icons', 'favicon.svg')
const FONDO = { claro: '#f3f4f6', oscuro: '#374151' }

const origen = await fs.readFile(SVG, 'utf8')

/** Las figuras del SVG, como trazos de un vector de Android. */
function trazos(svg) {
  const attr = (tag, nombre) => tag.match(new RegExp(`\\s${nombre}="([^"]+)"`))?.[1]
  const color = (c) => (c && c !== 'none' ? (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c) : null)
  const salida = []
  for (const [tag] of svg.matchAll(/<(path|circle)\b[^>]*\/>/g)) {
    let d = attr(tag, 'd')
    if (tag.startsWith('<circle')) {
      const [cx, cy, r] = ['cx', 'cy', 'r'].map((n) => Number(attr(tag, n)))
      d = `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0z`
    }
    const relleno = color(attr(tag, 'fill'))
    const trazo = color(attr(tag, 'stroke'))
    const grosor = attr(tag, 'stroke-width')
    salida.push(
      [
        '        <path',
        `            android:pathData="${d}"`,
        `            android:fillColor="${relleno ?? '#00000000'}"`,
        trazo ? `            android:strokeColor="${trazo}"` : null,
        trazo && grosor ? `            android:strokeWidth="${grosor}"` : null,
        '            />'
      ]
        .filter(Boolean)
        .join('\n')
    )
  }
  return salida.join('\n')
}

/** Vector de `lado` dp con el logo (viewBox 100) a `escala` y centrado. */
const vector = (lado, escala) => {
  const desplazamiento = (lado - 100 * escala) / 2
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por scripts/build-android-icons.mjs desde public/icons/favicon.svg -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${lado}dp"
    android:height="${lado}dp"
    android:viewportWidth="${lado}"
    android:viewportHeight="${lado}">
    <group
        android:translateX="${desplazamiento}"
        android:translateY="${desplazamiento}"
        android:scaleX="${escala}"
        android:scaleY="${escala}">
${trazos(origen)}
    </group>
</vector>
`
}

const escribir = async (ruta, contenido) => {
  await fs.mkdir(path.dirname(ruta), { recursive: true })
  await fs.writeFile(ruta, contenido)
  console.log(`  ${path.relative(ROOT, ruta)}`)
}

console.log('Iconos de Android desde public/icons/favicon.svg')

// Lo que trae la plantilla de Capacitor y se sustituye.
for (const viejo of ['drawable-v24/ic_launcher_foreground.xml', 'drawable/ic_launcher_background.xml', 'drawable/splash.png']) {
  await fs.rm(path.join(RES, viejo), { force: true })
}
for (const carpeta of await fs.readdir(RES)) {
  if (/^drawable-(port|land)-/.test(carpeta)) await fs.rm(path.join(RES, carpeta), { recursive: true, force: true })
  if (carpeta.startsWith('mipmap-') && carpeta !== 'mipmap-anydpi-v26') {
    await fs.rm(path.join(RES, carpeta, 'ic_launcher_foreground.png'), { force: true })
  }
}

await escribir(path.join(RES, 'drawable', 'ic_launcher_foreground.xml'), vector(108, 0.6))
await escribir(path.join(RES, 'drawable', 'splash_logo.xml'), vector(144, 1.2))

const adaptativo = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`
await escribir(path.join(RES, 'mipmap-anydpi-v26', 'ic_launcher.xml'), adaptativo)
await escribir(path.join(RES, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), adaptativo)

await escribir(
  path.join(RES, 'values', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${FONDO.claro}</color>
    <!-- El fondo de la pantalla de carga: el de la app (gray-100 / gray-700). -->
    <color name="fondo_app">${FONDO.claro}</color>
</resources>
`
)
await escribir(
  path.join(RES, 'values-night', 'colores.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="fondo_app">${FONDO.oscuro}</color>
</resources>
`
)
await escribir(
  path.join(RES, 'drawable', 'splash.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Pantalla de carga (Android 7 a 11): el logo sobre el fondo de la app. -->
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/fondo_app" />
    <item
        android:width="144dp"
        android:height="144dp"
        android:gravity="center"
        android:drawable="@drawable/splash_logo" />
</layer-list>
`
)

// Android 7: PNG cuadrado y redondo, con el logo al 80 % sobre el fondo.
const DENSIDADES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
for (const [densidad, lado] of Object.entries(DENSIDADES)) {
  const logo = await sharp(Buffer.from(origen), { density: 300 })
    .resize(Math.round(lado * 0.8), Math.round(lado * 0.8))
    .png()
    .toBuffer()
  const radio = lado / 2
  const formas = {
    ic_launcher: `<rect width="${lado}" height="${lado}" rx="${lado * 0.18}" fill="${FONDO.claro}"/>`,
    ic_launcher_round: `<circle cx="${radio}" cy="${radio}" r="${radio}" fill="${FONDO.claro}"/>`
  }
  for (const [nombre, forma] of Object.entries(formas)) {
    const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}">${forma}</svg>`)
    const ruta = path.join(RES, `mipmap-${densidad}`, `${nombre}.png`)
    await fs.mkdir(path.dirname(ruta), { recursive: true })
    await sharp(base).composite([{ input: logo, gravity: 'center' }]).png().toFile(ruta)
    console.log(`  ${path.relative(ROOT, ruta)}`)
  }
}

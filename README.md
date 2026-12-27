# PoGoDex

Pokédex de Pokémon GO construida con Vue 3 + Vite + Tailwind, con los datos servidos desde Supabase
y una capa de datos de juego propia para rankings, eventos e incursiones.

Es una PWA: se puede instalar en el móvil y sigue siendo útil sin cobertura.

## Requisitos

- Node 24+ y `pnpm` (la versión la fija `packageManager` en `package.json`)
- Un proyecto de Supabase con la tabla `pokemons`

## Configuración

```sh
pnpm install
cp .env.example .env   # y rellena VITE_BASE_SUPABASE_URL / VITE_BASE_SUPABASE_KEY
pnpm data              # genera public/data/ (la primera vez descarga ~25 MB)
pnpm dev
```

Las credenciales están en el panel de Supabase: *Project Settings → API* (URL del proyecto y clave `anon`).

## Scripts

| Comando           | Descripción                                            |
| ----------------- | ------------------------------------------------------ |
| `pnpm dev`        | Servidor de desarrollo con hot-reload                  |
| `pnpm dev-host`   | Igual, accesible desde la red local                    |
| `pnpm build`      | Build de producción en `dist/` (con service worker)    |
| `pnpm preview`    | Sirve el build de producción                           |
| `pnpm lint`       | ESLint con autofix                                     |
| `pnpm test`       | Tests con Vitest                                       |
| `pnpm test:e2e`   | Tests e2e con Playwright en móvil, tablet y escritorio  |
| `pnpm data`       | Regenera `public/data/` y lo sube a Supabase            |
| `pnpm data:fresh` | Igual, pero vuelve a descargar las fuentes             |
| `pnpm android`    | Build web y copia a `android/` (Capacitor)             |
| `pnpm android:iconos` | Iconos y pantalla de carga de Android desde el logo |

## App de Android

La misma app, empaquetada con [Capacitor](https://capacitorjs.com) (`capacitor.config.json`,
carpeta `android/`). Lleva la web dentro, así que arranca sin red; los datos siguen llegando de
Supabase.

- **Compilación:** la hace GitHub Actions (`.github/workflows/apk.yml`) después de cada subida de
  versión, si cambió algo de la app (los respaldos de datos no cuentan), o a mano desde Actions.
  Publica una Release `apk-<versión>-build<N>` con el APK; N es el `versionCode`.
- **Actualización desde la propia app:** al arrancar (y al volver a ella cada 6 h) mira la última
  Release; si su build es mayor que el instalado, sale el aviso de siempre. «Actualizar» descarga el
  APK con su barra, comprueba su SHA-256 y abre el instalador de Android (la primera vez pide permitir
  instalar apps de esta fuente). También en Ajustes → «Buscar actualizaciones». Se instala encima y
  se conservan los datos. Código: `src/lib/actualizador.js` y
  `android/app/src/main/java/com/pogodex/app/ActualizadorPlugin.java`.
- **Firma:** siempre con la misma clave, en los secretos `ANDROID_KEYSTORE_BASE64` (el `.p12` en
  base64) y `ANDROID_KEYSTORE_PASSWORD`. **No se puede perder:** con otra clave Android no deja
  instalar encima y hay que desinstalar. Guarda una copia fuera del ordenador.
- **Requisitos:** Android 8.0 o superior (minSdk 26, desde Capacitor 9) y SDK 37. Las notas de
  cada Release llevan `minSdk: N`, y la app no ofrece un APK que el móvil no pueda instalar.
  `tests.yml` compila el APK (debug, sin firmar) en cada subida y PR.
- **En local** (con Android Studio): `pnpm android` y luego abrir `android/` en Android Studio. Sin
  la clave, la versión release se firma con la de depuración.
- **Diferencias con la web:** no hay service worker ni avisos push (el WebView de Android no los
  tiene); la cabecera deja el hueco de la barra de estado (`html.app-nativa` en `src/index.css`).

## Páginas

| Ruta             | Qué hay                                                                |
| ---------------- | ---------------------------------------------------------------------- |
| `/`              | Pokédex con buscador                                                   |
| `/pokemon/:id`   | Toda la información de un Pokémon (ver abajo)                          |
| `/pokemon/:id?form=` | Una forma concreta: megas y supermegas tienen su propia pantalla   |
| `/top`           | Mejores Pokémon, con un select para PvE (por defecto) o PvP            |
| `/events`        | Eventos con cuenta atrás en hora local                                 |
| `/live`          | Jefes actuales con sus counters, huevos y tareas de campo              |
| `/suggestions`   | Panel de las sugerencias recibidas (pide contraseña; no está enlazado) |

Las URL van en inglés. Las rutas antiguas en español (`/eventos`, `/ahora`, `/incursiones`,
`/sugerencias`) redirigen a las nuevas con su query. Los filtros de la Pokédex, el Top, los eventos
y «Ahora en juego» también van en la URL (`/top?kind=fire&without=legacy`, `/?kinds=fire&only=shiny`):
al volver atrás o al recargar se mantiene la selección.

La ficha de cada Pokémon reúne evoluciones, megaevoluciones, PC de un 100 %, dónde sale ahora
mismo (incursión, huevo o tarea), variocolor, debilidades y resistencias, mejores ataques, y su
puesto en los rankings de PvE y PvP.

## Sugerencias

En el menú lateral, abajo a la derecha, hay un botón que abre un formulario: categoría, texto y
un email opcional. Lo que se envía va a la tabla `suggestions` de Supabase, y se gestiona desde
`/suggestions` (filtrar por estado, anotar, marcar como hecha o descartada, borrar).

Antes de que funcione hay que crear la tabla una vez: pegar `supabase/suggestions.sql` en el SQL
Editor de Supabase y ejecutarlo. Ese fichero crea también las políticas RLS, que son lo que de
verdad protege el panel:

- Cualquiera puede **insertar** una sugerencia, y nada más. No puede leer ni modificar ninguna,
  ni siquiera la suya.
- **Leer, cambiar y borrar** solo lo puede hacer el administrador, que se decide por el email del
  token en la función `es_admin_sugerencias()`. Para cambiar de administrador, se reescribe esa
  función.

El usuario del panel se crea a mano en *Authentication → Users* del panel de Supabase, con el
mismo email que tenga la función. En `/suggestions` no hay registro a propósito.

Que la URL no esté enlazada no protege nada: la clave `anon` va en el bundle y cualquiera puede
preguntar por la tabla. Lo que hace que la respuesta llegue vacía es la RLS.

El formulario espera un minuto entre envíos, pero es un freno de cortesía guardado en
`localStorage`: frena los dobles clics, no a quien quiera hacer spam a propósito. Pararlo de
verdad pediría un límite por IP en una Edge Function.

## Datos

**Desde Supabase** (como hasta ahora): la Pokédex, las evoluciones y sus requisitos.

**En vivo, en cada arranque** (no hay que regenerar nada): eventos, incursiones, huevos e
investigaciones desde [ScrapedDuck](https://github.com/bigfoott/ScrapedDuck), que scrapea
[LeekDuck](https://leekduck.com). Se cachean en `localStorage` y en el service worker para que la
app siga siendo útil sin conexión.

**Generados por `pnpm data`** en `public/data/`:

| Fichero           | Contenido                                                       | Fuente              |
| ----------------- | --------------------------------------------------------------- | ------------------- |
| `roster.json`     | Formas jugables con megas, supermegas y oscuros; stats y ataques | PvPoke + PokeAPI    |
| `moves.json`      | Movimientos con stats **de PvE y de PvP por separado**            | PokeMiners + PvPoke |
| `typechart.json`  | Tabla de efectividades                                            | GAME_MASTER         |
| `pvp.json`        | Top 400 de Súper, Hiper y Master                                  | PvPoke              |

Ojo con una diferencia que mucha gente pasa por alto: **un movimiento no pega igual en
incursiones que en PvP**. Anillo Ígneo hace 120 en PvE y 110 en PvP. Por eso se guardan los dos
juegos de valores y cada ranking usa el suyo.

Los sprites siguen viniendo de PokeAPI. Para megas y formas regionales hace falta el id de forma
(≥ 10000), que el script resuelve con una única llamada a PokeAPI y guarda como `spriteId`.

`src/utils/PokemonDDBB.js` sigue siendo el script que repuebla la tabla `pokemons` de Supabase a
partir de los JSON de `src/utils/`. No forma parte del bundle.

## Traducción de lo que publica LeekDuck

LeekDuck publica en inglés. Cada texto (título de evento, bonus, tarea) se traduce con lo primero
que encaje, y la IA es solo el último recurso:

1. **Frases del propio juego** (`texts.json`, de los ficheros de idioma de Pokémon GO).
2. **Patrones de título** (`src/utils/eventName.js`: «X Spotlight Hour», «X in Mega Raids»…).
3. **Reglas** (`src/utils/traduccionReglas.js`): bonus escritos a lo largo, títulos con mes y
   año, «Escoge tu camino», tareas «A- or B-type». O la regla encaja entera o no traduce nada.
4. **Frases oficiales de las noticias**: `pnpm noticias` lee cada noticia de pokemongo.com en
   inglés y en español y empareja sus listas (fila `oficiales` de `game_data`). De ahí salen,
   por ejemplo, los nombres reales de las copas («Holiday Cup» → «Copa Festividades»).
5. **Gemini**, en `pnpm traducir`, solo para lo que no cubre nada de lo anterior (títulos con
   nombre propio nuevos, notas largas). Cada texto se traduce una vez y se guarda. Usa el alias
   `gemini-flash-latest` (cámbialo con `GEMINI_MODEL`); sin `GEMINI_API_KEY` se guarda solo lo
   oficial.

Los eventos con noticia oficial enseñan los bonus de la noticia, ya en español, así que sus bonus
de LeekDuck no se traducen. Una traducción mala se corrige a mano en la fila `traducciones` con
`origen: 'manual'`, que manda sobre todo lo demás.

## Cómo se calculan los rankings PvE

No hay tabla precocinada: se calcula en el navegador desde `roster.json` + `moves.json` con las
fórmulas de `src/utils/formulas.js` (~70 ms para todo el roster), y se memoriza por combinación de
filtros.

- Nivel 40, IVs 15/15/15, contra un objetivo genérico de 180 de defensa.
- El ritmo de ataques cargados sale de resolver el balance de energía del ciclo, contando la
  energía que genera el daño recibido.
- `TDO` asume un DPS entrante de `900 / defensa`; `ER = (DPS³ · TDO)^(1/4)`.
- Frustración y Retroceso quedan fuera: no son opciones reales.

No modela esquivar, relevos ni ventanas de daño exactas: sirve para **ordenar atacantes entre sí**,
no para cronometrar un combate. Para un jefe concreto están los counters de `/live`, que sí
aplican la efectividad real.

## Créditos

Datos de [PokeMiners](https://github.com/PokeMiners), [PogoApi](https://pogoapi.net/),
[PvPoke](https://pvpoke.com) y [LeekDuck](https://leekduck.com) vía ScrapedDuck.
Sprites de [PokeAPI](https://github.com/PokeAPI/sprites).

## Tests

`pnpm test` cubre las fórmulas de combate, el pipeline de datos (incluidos los
movimientos exclusivos de supermega), la caducidad de la caché de datos en vivo
y la traducción de los títulos de evento. No necesita `.env` ni red, y lo pasa
el workflow `tests.yml` (junto con el lint y el build) en cada subida y PR.

`tests/gameData.spec.js` corre contra los datos reales de `public/data/`: comprueba que el
pipeline no se ha roto y que Mega Rayquaza sigue liderando dragón, Mega Lucario lucha, etc. Los PC
están contrastados con valores conocidos del juego (Mewtwo 4178 a nivel 40, Charizard 2889,
Bulbasaur 637 a nivel 20).

`pnpm test:e2e` levanta la app en el puerto 5175 y la recorre en tres tamaños
—móvil, tablet y escritorio— comprobando que ninguna vista desborda a lo ancho,
que no hay errores de consola y que funcionan los recorridos principales. La
primera vez hay que bajar el navegador:

```sh
npx playwright install chromium
```

## De dónde salen los datos del juego

`pnpm data` los descarga, escribe `public/data/` y sube cada fichero a la tabla
`game_data` de Supabase (una fila por fichero, el JSON entero en una columna
`jsonb`).

**La app lee de `game_data`**, no de los ficheros. Por eso actualizar los datos
no obliga a redesplegar: en cuanto la tabla cambia, la app lo ve. Los JSON de
`public/data/` viajan igualmente con el despliegue y actúan de respaldo si
Supabase no responde o la tabla está vacía.

Lo mantiene al día el workflow `.github/workflows/datos.yml`, que corre a
diario y se puede lanzar a mano desde la pestaña Actions. Necesita el secreto
`SUPABASE_DB_URL` en el repositorio; se lanza con `--must-upload` para que
falle en vez de acabar en verde sin haber subido nada.

La subida va en una transacción: entran los seis ficheros o no entra ninguno,
para que nadie lea un roster nuevo con unos movimientos viejos. La tabla tiene
RLS con lectura pública y escritura solo para el rol `pogodex_pipeline`, que es
el que usan los workflows y no puede tocar nada más (ver
`supabase/migrations/20260928_rls_datos_y_rol_pipeline.sql`).

`updated_at` de cada fila solo cambia si cambia su contenido: es la versión que
mira la app para saber si tiene que volver a bajarla. `generated_at` dice cuándo
pasó el script por última vez.

Para que los scripts comprueben que hablan con Supabase y no con un impostor,
pon en `SUPABASE_CA_CERT` (secreto del repositorio) el certificado de *Project
Settings → Database → SSL Configuration*. Sin él, la conexión va cifrada pero
sin verificar.

Necesita `SUPABASE_DB_URL` en `.env` (ver `.env.example`). Sin esa variable el
script genera los ficheros igual y avisa de que no ha subido nada, así que
sigue funcionando para quien solo quiera levantar el proyecto.

## Avisos en el móvil

`pg_cron`, dentro de Supabase, llama cada 15 minutos a la Edge Function `avisos`
(`supabase/functions/avisos`), que manda a cada suscripción los eventos de sus
categorías que empiezan dentro de una hora a la hora de su zona. No lo hace
GitHub Actions porque retrasa horas los workflows programados.

Para ponerlo en marcha, una vez:

1. Guardar en el repositorio el secreto `SUPABASE_ACCESS_TOKEN` (en Supabase,
   _Account → Access Tokens_), con permiso para las Edge Functions y sus
   secretos. `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` también tienen que estar.
2. Lanzar el workflow **Avisos** (`avisos.yml`), que publica la función. Después
   se lanza solo cada vez que la función cambia en `main`.
3. Pegar `supabase/migrations/20261227_avisos_programador.sql` en el SQL Editor
   y ejecutarlo.

Ese fichero trae también la consulta para ver qué ha contestado la función y la
orden para pararla.
